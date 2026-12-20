import { Career, CoachProfile, InitialContext } from "@/types/career";
import { ClubEntry } from "@/types/club";
import { getCurrentSeason } from "@/lib/api";
import { createSeason } from "@/lib/seasonStorage";

import { getEffectiveToken } from "@/lib/authToken";
import { safeSetJson } from "@/lib/safeLocalStorage";

export { getEffectiveToken };

const CAREERS_KEY = "fc-career-manager-careers";
const LEGACY_CLUB_KEY = "fc-career-manager-club";
const SYNCED_KEY = "fc-career-manager-synced-ids";

export function getAuthHeaders(): HeadersInit {
  const token = getEffectiveToken();
  return token ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` } : { "Content-Type": "application/json" };
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function getSyncedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SYNCED_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function markSynced(id: string): void {
  const synced = getSyncedIds();
  synced.add(id);
  try {
    localStorage.setItem(SYNCED_KEY, JSON.stringify([...synced]));
  } catch {}
}

export function listCareers(): Career[] {
  try {
    const raw = localStorage.getItem(CAREERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Career[];
  } catch {
    return [];
  }
}

export class AuthExpiredError extends Error {
  constructor() { super("AUTH_EXPIRED"); }
}

export async function fetchCareersFromApi(): Promise<Career[]> {
  const token = getEffectiveToken();
  if (!token) return listCareers();
  const res = await fetch("/api/careers", { headers: getAuthHeaders() });
  if (res.status === 401) throw new AuthExpiredError();
  if (!res.ok) return listCareers();
  const data = await res.json() as Career[];
  if (!Array.isArray(data)) return listCareers();
  safeSetJson(CAREERS_KEY, data);
  return data;
}

export function saveCareer(career: Career): void {
  const careers = listCareers();
  const idx = careers.findIndex((c) => c.id === career.id);
  if (idx >= 0) {
    careers[idx] = { ...career, updatedAt: Date.now() };
  } else {
    careers.push(career);
  }
  safeSetJson(CAREERS_KEY, careers);
  syncCareerToDb(career).catch(() => {});
}

export function deleteCareer(id: string): void {
  const careers = listCareers().filter((c) => c.id !== id);
  safeSetJson(CAREERS_KEY, careers);
  fetch(`/api/careers/${id}`, { method: "DELETE", headers: getAuthHeaders() }).catch(() => {});
}

export interface CareerExtras {
  projeto?: string;
  competitions?: string[];
  clubDescription?: string;
  clubTitles?: import("@/types/career").ClubTitle[];
  backstory?: string;
  initialBoardMood?: number;
  initialFanMood?: number;
  initialContext?: InitialContext;
  game?: import("@/types/career").CareerGame;
}

export function createCareer(coach: CoachProfile, club: ClubEntry, extras?: CareerExtras): Career {
  return {
    id: generateId(),
    coach,
    clubId: club.id,
    clubName: club.name,
    clubLogo: club.logo,
    clubLeague: club.league,
    clubCountry: club.country,
    ...(club.stadium ? { clubStadium: club.stadium } : {}),
    ...(club.founded ? { clubFounded: club.founded } : {}),
    season: getCurrentSeason(),
    ...(extras?.projeto ? { projeto: extras.projeto } : {}),
    ...(extras?.competitions?.length ? { competitions: extras.competitions } : {}),
    ...(extras?.clubDescription ? { clubDescription: extras.clubDescription } : {}),
    ...(extras?.clubTitles?.length ? { clubTitles: extras.clubTitles } : {}),
    ...(extras?.backstory ? { backstory: extras.backstory } : {}),
    ...(extras?.initialBoardMood != null ? { initialBoardMood: extras.initialBoardMood } : {}),
    ...(extras?.initialFanMood != null ? { initialFanMood: extras.initialFanMood } : {}),
    ...(extras?.initialContext ? { initialContext: extras.initialContext } : {}),
    game: extras?.game === "pes" ? "pes" : "eafc",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function updateCareerSeason(id: string, season: string): void {
  const careers = listCareers();
  const idx = careers.findIndex((c) => c.id === id);
  if (idx >= 0) {
    careers[idx] = { ...careers[idx], season, updatedAt: Date.now() };
    safeSetJson(CAREERS_KEY, careers);
  }
  // The server is told either way: a local list that has lost the career (a
  // cleared or full storage) must not silently swallow the change.
  fetch(`/api/careers/${id}`, {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({ season }),
  }).catch(() => {});
}

export function updateCareerLeague(id: string, clubLeague: string, competitions: string[]): void {
  const careers = listCareers();
  const idx = careers.findIndex((c) => c.id === id);
  if (idx >= 0) {
    careers[idx] = { ...careers[idx], clubLeague, competitions, updatedAt: Date.now() };
    safeSetJson(CAREERS_KEY, careers);
  }
  fetch(`/api/careers/${id}`, {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({ clubLeague, competitions }),
  }).catch(() => {});
}

/**
 * Takes over (or leaves) a national-team job.
 *
 * This used to read the careers list out of localStorage, refuse outright when
 * the career was not in it, and fire the API call without looking at the
 * answer. Both halves failed on a full quota: the mirror never gets written
 * (the setItem was wrapped in a bare catch), so the career goes missing from
 * the local list and the save is rejected forever — reloading changes nothing,
 * because the storage is still full. Meanwhile the server, which accepts these
 * fields perfectly well, was never consulted about whether it worked.
 *
 * So the server is the authority now, the local list is a mirror that gets
 * repaired rather than trusted, and the call only reports failure when neither
 * one accepted the change.
 */
export async function updateCareerNationalTeam(
  career: Career,
  nationalTeamName: string,
  nationalTeamLogo: string,
  nationalTeamId: number,
): Promise<Career | null> {
  const updated: Career = { ...career, nationalTeamName, nationalTeamLogo, nationalTeamId, updatedAt: Date.now() };

  // Mirror locally, inserting the career when the list has lost it.
  const careers = listCareers();
  const idx = careers.findIndex((c) => c.id === career.id);
  if (idx >= 0) careers[idx] = updated; else careers.push(updated);
  const storedLocally = safeSetJson(CAREERS_KEY, careers);

  // Signed out: local is all there is, and it either worked or it didn't.
  if (!getEffectiveToken()) return storedLocally ? updated : null;

  try {
    const res = await fetch(`/api/careers/${career.id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ nationalTeamName, nationalTeamLogo, nationalTeamId }),
    });
    if (res.ok) return updated;
  } catch { /* offline — the local mirror may still have taken it */ }

  return storedLocally ? updated : null;
}

export function getActiveCareer(id?: string): Career | null {
  const careers = listCareers();
  if (!careers.length) return null;
  if (id) return careers.find((c) => c.id === id) ?? null;
  return careers[careers.length - 1];
}

export function migrateFromLegacy(): void {
  try {
    const raw = localStorage.getItem(LEGACY_CLUB_KEY);
    if (!raw) return;
    const data = JSON.parse(raw) as {
      club: { name: string; league: string; apiFootballId?: number; logo?: string };
      season: string;
      selectedAt: number;
    };
    if (!data.club?.name) return;

    const existing = listCareers();
    if (existing.length > 0) {
      localStorage.removeItem(LEGACY_CLUB_KEY);
      return;
    }

    const career: Career = {
      id: generateId(),
      coach: { name: "Técnico", nationality: "Brasil", nationalityFlag: "🇧🇷", age: 40 },
      clubId: data.club.apiFootballId ?? 0,
      clubName: data.club.name,
      clubLogo: data.club.logo ?? "",
      clubLeague: data.club.league,
      season: data.season,
      createdAt: data.selectedAt,
      updatedAt: data.selectedAt,
    };
    saveCareer(career);
    localStorage.removeItem(LEGACY_CLUB_KEY);
  } catch {}
}

async function syncCareerToDb(career: Career): Promise<void> {
  const headers = { ...getAuthHeaders(), "Content-Type": "application/json" };
  const payload = {
    id: career.id,
    coach: career.coach,
    clubId: career.clubId,
    clubName: career.clubName,
    clubLogo: career.clubLogo,
    clubLeague: career.clubLeague,
    clubCountry: career.clubCountry,
    clubStadium: career.clubStadium,
    clubFounded: career.clubFounded,
    clubPrimary: career.clubPrimary,
    clubSecondary: career.clubSecondary,
    clubDescription: career.clubDescription,
    clubTitles: career.clubTitles,
    season: career.season,
    projeto: career.projeto,
    competitions: career.competitions,
    currentSeasonId: career.currentSeasonId,
    backstory: career.backstory,
    initialContext: career.initialContext,
    game: career.game,
    createdAt: career.createdAt,
    updatedAt: career.updatedAt,
  };
  try {
    // Try PUT first (update existing career)
    const putResp = await fetch(`/api/careers/${career.id}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(payload),
    });
    if (putResp.status === 404) {
      // Career not in DB yet — create it
      await fetch("/api/careers", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
    }
  } catch {}
}

export async function ensureCareerAndSeason1(career: Career): Promise<string> {
  const synced = getSyncedIds();
  if (synced.has(career.id)) {
    return career.currentSeasonId ?? career.id;
  }

  await syncCareerToDb(career);

  const existingSeasons = await fetch(`/api/careers/${career.id}/seasons`, { headers: getAuthHeaders() })
    .then((r) => r.json())
    .catch(() => []) as Array<{ id: string }>;

  if (!existingSeasons.length) {
    await createSeason(
      career.id,
      career.season || getCurrentSeason(),
      career.competitions,
      true,
      career.id,
    );
  }

  markSynced(career.id);
  return career.currentSeasonId ?? career.id;
}
