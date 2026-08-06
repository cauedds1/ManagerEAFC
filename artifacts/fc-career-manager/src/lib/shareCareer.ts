import type { Career } from "@/types/career";
import { getEffectiveToken } from "@/lib/authToken";
import { syncSeasonFromDb, syncCareerFromDb } from "@/lib/dbSync";
import { setSharedSeasons } from "@/lib/seasonStorage";
import { applyLangFromServer } from "@/hooks/useLang";
import type { Season } from "@/types/career";

/**
 * Read-only career sharing.
 *
 * The owner mints an unguessable link; anyone opening it gets the whole career
 * — every season, match and news post — without an account and without write
 * access. The viewer hydrates the same local caches the logged-in app uses, so
 * every existing screen renders unchanged; it just never syncs or saves.
 */

export const SHARE_PATH_PREFIX = "/s/";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ── Owner side ───────────────────────────────────────────────────────────────

export async function getShareToken(careerId: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/careers/${encodeURIComponent(careerId)}/share`, {
      headers: authHeader(),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { token: string | null }).token;
  } catch { return null; }
}

export async function createShareLink(careerId: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/careers/${encodeURIComponent(careerId)}/share`, {
      method: "POST",
      headers: authHeader(),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { token: string }).token;
  } catch { return null; }
}

export async function revokeShareLink(careerId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/careers/${encodeURIComponent(careerId)}/share`, {
      method: "DELETE",
      headers: authHeader(),
    });
    return res.ok;
  } catch { return false; }
}

export function shareUrlFor(token: string): string {
  return `${window.location.origin}${SHARE_PATH_PREFIX}${token}`;
}

/** Token from the current URL, when the app was opened through a share link. */
export function shareTokenFromPath(): string | null {
  const path = window.location.pathname;
  if (!path.startsWith(SHARE_PATH_PREFIX)) return null;
  const token = path.slice(SHARE_PATH_PREFIX.length).split("/")[0];
  return token || null;
}

// ── Viewer side ──────────────────────────────────────────────────────────────

interface SharedSeason {
  id: string;
  careerId: string;
  label: string;
  competitionsJson: string | null;
  isActive: boolean;
  finalized: boolean | null;
  createdAt: number;
}

interface SharedPayload {
  lang?: string | null;
  career: Record<string, unknown>;
  seasons: SharedSeason[];
  seasonData: Record<string, Record<string, unknown>>;
  careerData: Record<string, unknown>;
}

export interface SharedCareer {
  career: Career;
  seasons: Season[];
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return (raw as T) ?? fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/**
 * Loads a shared career and fills the local caches so the regular screens can
 * render it. Returns null when the link was revoked or never existed.
 */
export async function loadSharedCareer(token: string): Promise<SharedCareer | null> {
  let payload: SharedPayload;
  try {
    const res = await fetch(`/api/share/${encodeURIComponent(token)}`);
    if (!res.ok) return null;
    payload = (await res.json()) as SharedPayload;
  } catch { return null; }

  // The career reads in the language it was written in. A visitor who already
  // picked a language keeps theirs; one arriving cold gets the owner's instead
  // of whatever their browser defaults to.
  try {
    if (!localStorage.getItem("fc_lang")) applyLangFromServer(payload.lang);
  } catch { /* storage blocked — the browser default still applies */ }

  const raw = payload.career;
  const careerId = String(raw.id);

  // Same caches the logged-in app reads, so no screen needs a shared-mode
  // branch. Both hydrators are told this is read-only, which stops them
  // fetching or pushing anything with a token the viewer does not have.
  await syncCareerFromDb(careerId, payload.careerData);
  for (const season of payload.seasons) {
    await syncSeasonFromDb(season.id, payload.seasonData[season.id] ?? {});
  }

  const seasons: Season[] = payload.seasons.map((s) => ({
    id: s.id,
    careerId,
    label: s.label,
    competitions: parseJson<string[]>(s.competitionsJson, []),
    isActive: s.isActive,
    finalized: !!s.finalized,
    createdAt: s.createdAt,
  }));

  // getSeasons() would hit an authenticated endpoint; feed it locally instead.
  setSharedSeasons(careerId, seasons);

  const career = {
    id: careerId,
    coach: parseJson(raw.coachJson, { name: "", country: "", photo: "" }),
    clubId: Number(raw.clubId ?? 0),
    clubName: String(raw.clubName ?? ""),
    clubLogo: (raw.clubLogo as string) ?? "",
    clubLeague: (raw.clubLeague as string) ?? "",
    clubCountry: (raw.clubCountry as string) ?? "",
    clubStadium: (raw.clubStadium as string) ?? "",
    clubFounded: (raw.clubFounded as string) ?? "",
    clubPrimary: (raw.clubPrimary as string) ?? "",
    clubSecondary: (raw.clubSecondary as string) ?? "",
    clubDescription: (raw.clubDescription as string) ?? "",
    clubTitles: parseJson<unknown[]>(raw.clubTitlesJson, []),
    season: String(raw.season ?? ""),
    projeto: (raw.projeto as string) ?? "",
    competitions: parseJson<string[]>(raw.competitionsJson, []),
    currentSeasonId: (raw.currentSeasonId as string) ?? seasons[0]?.id ?? "",
    backstory: (raw.backstory as string) ?? "",
    nationalTeamName: (raw.nationalTeamName as string) ?? "",
    nationalTeamLogo: (raw.nationalTeamLogo as string) ?? "",
    nationalTeamId: raw.nationalTeamId ?? null,
    createdAt: Number(raw.createdAt ?? Date.now()),
  } as unknown as Career;

  return { career, seasons };
}
