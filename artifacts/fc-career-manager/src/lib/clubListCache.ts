import { ClubEntry } from "@/types/club";
import { DOMESTIC_LEAGUES, INTERNATIONAL_LEAGUES } from "./footballApiMap";
import { STATIC_CLUBS } from "./staticClubList";
import { proxyImageUrl } from "./proxyImage";
import { getEffectiveToken } from "./authToken";

function authHeaders(): Record<string, string> {
  const t = getEffectiveToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function proxyClubs(clubs: ClubEntry[]): ClubEntry[] {
  return clubs.map((c) => ({ ...c, logo: proxyImageUrl(c.logo) }));
}

// International league IDs (API-Football):
//   2 = UEFA Champions League  (82 teams in 2025 — 82 is team count, NOT the ID)
//   3 = UEFA Europa League     (77 teams)
//   848 = UEFA Conference League (164 teams)
//   13 = CONMEBOL Libertadores (47 teams)
// ID 14 (CONMEBOL Sudamericana) is SKIPPED — returns European U19 teams (bad data).

export const CACHE_KEY = "fc-career-manager-clubs-v5";

interface CacheData {
  clubs: ClubEntry[];
  cachedAt: number;
}

export class ApiAuthError extends Error {
  constructor(message = "Chave de API inválida ou sem permissão") {
    super(message);
    this.name = "ApiAuthError";
  }
}

export class ApiRateLimitError extends Error {
  constructor(message = "Limite de requisições atingido. Tente novamente em breve.") {
    super(message);
    this.name = "ApiRateLimitError";
  }
}

// ---------------------------------------------------------------------------
// DB cache layer (two-level cache: localStorage → DB → API-Football)
// ---------------------------------------------------------------------------

export async function getDbClubsMeta(): Promise<{ clubs: ClubEntry[]; cachedAt: number } | null> {
  try {
    const res = await fetch("/api/clubs");
    if (res.status === 204 || !res.ok) return null;
    const data = await res.json() as { clubs: ClubEntry[]; cachedAt: number };
    if (!Array.isArray(data.clubs) || data.clubs.length === 0) return null;
    return { clubs: proxyClubs(data.clubs), cachedAt: Number(data.cachedAt) || 0 };
  } catch {
    return null;
  }
}

export async function getDbClubs(): Promise<ClubEntry[] | null> {
  const meta = await getDbClubsMeta();
  return meta?.clubs ?? null;
}

function writeDbClubs(clubs: ClubEntry[], cachedAt: number): void {
  fetch("/api/clubs", {
    method: "PUT",
    headers: { "content-type": "application/json", ...authHeaders() },
    body: JSON.stringify({ clubs, cachedAt }),
  }).catch(() => {});
}

function deleteDbClubs(): void {
  fetch("/api/clubs", { method: "DELETE", headers: authHeaders() }).catch(() => {});
}

export function getCachedClubMeta(): { clubs: ClubEntry[]; cachedAt: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as CacheData;
    if (!Array.isArray(data.clubs) || data.clubs.length === 0) return null;
    return { clubs: proxyClubs(data.clubs), cachedAt: Number(data.cachedAt) || 0 };
  } catch {
    return null;
  }
}

export function getCachedClubList(): ClubEntry[] | null {
  return getCachedClubMeta()?.clubs ?? null;
}

export function isClubListCached(): boolean {
  return getCachedClubList() !== null;
}

export function getClubsByLeague(leagueId: number, clubs: ClubEntry[]): ClubEntry[] {
  const found = clubs.filter((c) => c.leagueId === leagueId);
  if (found.length > 0) return found.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const allLeagues = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];
  const league = allLeagues.find((l) => l.id === leagueId);
  if (!league) return [];
  const matchNames = new Set([league.name, league.displayName].filter(Boolean) as string[]);
  const staticFallback = STATIC_CLUBS
    .filter((sc) => matchNames.has(sc.league))
    .map((sc) => ({ id: sc.id, name: sc.name, logo: sc.logo, league: sc.league, leagueId, country: "" } as ClubEntry));
  return staticFallback.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/**
 * Builds a league name → ID map from all known leagues.
 */
function buildLeagueNameToIdMap(): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES]) {
    // First match wins — prevents leagues with shared names (e.g. "Premier League"
    // for England=39 and Ukraine=333, "Serie A" for Italy=135 and Ecuador=242)
    // from mapping static fallback clubs to the wrong league ID.
    if (!map.has(l.name)) map.set(l.name, l.id);
    if (l.displayName && !map.has(l.displayName)) map.set(l.displayName, l.id);
  }
  return map;
}

/**
 * Supplements a club list with static fallback entries for any leagues
 * that have zero clubs in the loaded set. This ensures leagues added
 * after the DB cache was last populated still appear in the UI.
 */
export function supplementWithStaticFallback(clubs: ClubEntry[]): ClubEntry[] {
  const presentLeagueIds = new Set(clubs.map((c) => c.leagueId));
  const nameToId = buildLeagueNameToIdMap();
  const extras: ClubEntry[] = [];

  for (const sc of STATIC_CLUBS) {
    const leagueId = nameToId.get(sc.league);
    if (!leagueId || presentLeagueIds.has(leagueId)) continue;
    extras.push({ id: sc.id, name: sc.name, logo: sc.logo, league: sc.league, leagueId, country: "" });
  }

  return extras.length > 0 ? [...clubs, ...extras] : clubs;
}

export function searchClubs(query: string, clubs: ClubEntry[]): ClubEntry[] {
  if (!query.trim()) return clubs;
  const q = query.toLowerCase().trim();
  return clubs
    .filter((c) => c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function clearClubCache(): void {
  localStorage.removeItem(CACHE_KEY);
  // Also clear DB cache (fire-and-forget)
  deleteDbClubs();
}

/**
 * Detects leagues that have 0 clubs in the current list and fetches only those
 * from the backend (which calls API-Football only for the missing ones).
 * Returns the merged club list if new clubs were added, or null if nothing changed.
 */
export async function fetchMissingLeagues(currentClubs: ClubEntry[]): Promise<ClubEntry[] | null> {
  try {
    const presentLeagueIds = new Set(currentClubs.map((c) => c.leagueId));
    const all = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];
    const missing = all.filter((l) => !presentLeagueIds.has(l.id));
    if (missing.length === 0) return null;

    const leagues = missing.map((l) => ({ id: l.id, name: l.displayName ?? l.name, country: l.country }));
    const res = await fetch("/api/clubs/fetch-missing", {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders() },
      body: JSON.stringify({ leagues }),
    });
    if (!res.ok) return null;
    const result = await res.json() as { ok: boolean; fetched: number };
    if (!result.ok || result.fetched === 0) return null;

    // Re-fetch the full list from DB to merge new clubs
    const dbClubs = await getDbClubs();
    if (!dbClubs || dbClubs.length === 0) return null;
    return dbClubs;
  } catch {
    return null;
  }
}

export async function fetchBackendClubList(): Promise<ClubEntry[]> {
  const all = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];
  const leagues = all.map((l) => ({ id: l.id, name: l.displayName ?? l.name, country: l.country }));

  const res = await fetch("/api/clubs/fetch", {
    method: "POST",
    headers: { "content-type": "application/json", ...authHeaders() },
    body: JSON.stringify({ leagues }),
  });

  if (res.status === 503) throw new ApiAuthError("API_FOOTBALL_KEY não configurada no servidor");
  if (res.status === 429) throw new ApiRateLimitError();
  if (!res.ok) throw new Error(`clubs/fetch failed: ${res.status}`);

  const dbClubs = await getDbClubs();
  if (dbClubs && dbClubs.length > 0) {
    const cachedAt = Date.now();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ clubs: dbClubs, cachedAt }));
    } catch {}
    return dbClubs;
  }
  return [];
}
