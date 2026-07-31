import { putCareerData } from "@/lib/apiStorage";
import { proxyImageUrl } from "@/lib/proxyImage";
import { getEffectiveToken } from "@/lib/authToken";
import { safeSetItem, STORAGE_RECLAIMED_EVENT } from "@/lib/safeLocalStorage";

function proxyPlayers<T extends { id: number; photo: string }>(players: T[]): T[] {
  return players.map((p) => {
    const photo = p.photo || (p.id > 0 ? `https://media.api-sports.io/football/players/${p.id}.png` : "");
    return { ...p, photo: proxyImageUrl(photo) };
  });
}

/**
 * "lastname|firstinitial" key — same algorithm as the backend backfill.
 * Handles abbreviated names: "V. Mykolenko" matches "Vitaliy Mykolenko".
 */
export function nameKey(name: string): string {
  const norm = name
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\./g, "")
    .trim();
  const parts = norm.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return name.toLowerCase();
  const last = parts[parts.length - 1];
  const firstInitial = parts[0]?.[0] ?? "";
  return `${last}|${firstInitial}`;
}

/** Read the raw JSON from localStorage without applying proxyPlayers. */
function readRawLocalCache(teamId: number, clubName: string): SquadResult | null {
  try {
    const raw = localStorage.getItem(getCacheKey(teamId, clubName));
    if (!raw) return null;
    return JSON.parse(raw) as SquadResult;
  } catch {
    return null;
  }
}

/**
 * One-time-per-session flag so we don't spam the backend when the team simply
 * has players not present in the api-football squad (e.g. transfers, custom).
 */
const _photoRefreshed = new Set<string>();

/**
 * Fetches the api-football squad for a team and backfills missing photos in
 * the consolidated localStorage squad by matching on nameKey.
 * Only touches the `photo` field — roster (names, ages, numbers) is unchanged.
 */
async function refreshConsolidatedPhotos(
  teamId: number,
  clubName: string,
  rawData: SquadResult,
): Promise<void> {
  const sessionKey = getCacheKey(teamId, clubName);
  if (_photoRefreshed.has(sessionKey)) return;
  _photoRefreshed.add(sessionKey);

  try {
    const res = await fetch(`/api/squad/${teamId}`);
    if (!res.ok) return;
    const fetched = await res.json() as { players: { id: number; name: string; photo: string }[] };
    if (!Array.isArray(fetched.players) || fetched.players.length === 0) return;

    // Build nameKey → raw CDN photo URL
    const photoMap = new Map<string, string>();
    for (const p of fetched.players) {
      if (p.photo) photoMap.set(nameKey(p.name), p.photo);
    }
    if (photoMap.size === 0) return;

    let updated = false;
    const updatedPlayers = rawData.players.map((p) => {
      if (p.photo) return p;
      const photo = photoMap.get(nameKey(p.name));
      if (!photo) return p;
      updated = true;
      return { ...p, photo };
    });

    if (updated) {
      safeSetItem(sessionKey, JSON.stringify({ ...rawData, players: updatedPlayers }));
      invalidateAllCachedPlayers();
    }
  } catch {
    // non-fatal — photos stay empty, UI shows initials fallback
  }
}

const CACHE_VERSION = "v3";
const BASE_CACHE_PREFIX = "fc-career-manager-squad-";
const CACHE_PREFIX = `${BASE_CACHE_PREFIX}${CACHE_VERSION}-`;
// No TTL, but bounded: squads are re-fetchable from the server, and an
// unbounded permanent cache was filling the localStorage quota (which then
// silently broke unrelated writes, e.g. the match log).
const MAX_CACHED_SQUADS = 120;
const LRU_KEY = `${BASE_CACHE_PREFIX}lru`;

function touchLru(key: string): void {
  let order: string[] = [];
  try { order = JSON.parse(localStorage.getItem(LRU_KEY) ?? "[]") as string[]; } catch { order = []; }
  order = order.filter((k) => k !== key);
  order.push(key);
  while (order.length > MAX_CACHED_SQUADS) {
    const evicted = order.shift();
    if (evicted) { try { localStorage.removeItem(evicted); } catch { /* no-op */ } }
  }
  try { localStorage.setItem(LRU_KEY, JSON.stringify(order)); } catch { /* no-op */ }
}

function consolidatedSquadCareerKey(careerId: string): string {
  return `fc-career-manager-consolidated-squad-${careerId}`;
}

let _allCachedPlayersMemCache: SquadPlayer[] | null = null;

function invalidateAllCachedPlayers(): void {
  _allCachedPlayersMemCache = null;
}

// A quota reclaim can drop squad entries from under us — drop the memo too.
if (typeof window !== "undefined") {
  window.addEventListener(STORAGE_RECLAIMED_EVENT, () => { _allCachedPlayersMemCache = null; });
}

/** Force the next getAllCachedPlayers() call to re-read localStorage. */
export function refreshPlayerCache(): void {
  _allCachedPlayersMemCache = null;
}

/**
 * Adds players returned from the global API search directly into the in-memory
 * cache so that buildPlayerSnapshot() can resolve their photo immediately,
 * without waiting for a full localStorage write.
 * Only adds players not already present by ID.
 */
export function injectPlayersIntoCache(players: SquadPlayer[]): void {
  const current = _allCachedPlayersMemCache ?? getAllCachedPlayers();
  const existingIds = new Set(current.map((p) => p.id));
  const newPlayers = players.filter((p) => !existingIds.has(p.id));
  if (newPlayers.length > 0) {
    _allCachedPlayersMemCache = [...current, ...newPlayers];
  }
}

export type PositionGroup = "Goalkeeper" | "Defender" | "Midfielder" | "Attacker";

export type PositionPtBr = "GOL" | "DEF" | "MID" | "ATA";

export type FormationGroup = "GOL" | "DEF" | "MID" | "ATA";

export type SquadSource = "api-football" | "fc26";

export interface SquadPlayer {
  id: number;
  name: string;
  age: number;
  position: PositionGroup;
  positionPtBr: PositionPtBr;
  photo: string;
  number?: number;
}

export interface SquadResult {
  players: SquadPlayer[];
  source: SquadSource;
  cachedAt: number;
  consolidated?: boolean;
}

const POSITION_PT_BR: Record<PositionGroup, PositionPtBr> = {
  Goalkeeper: "GOL",
  Defender:   "DEF",
  Midfielder: "MID",
  Attacker:   "ATA",
};

export const PT_BR_TO_POSITION: Record<PositionPtBr, PositionGroup> = {
  GOL: "Goalkeeper",
  DEF: "Defender",
  MID: "Midfielder",
  ATA: "Attacker",
};

export const FORMATION_GROUP: Record<PositionPtBr, FormationGroup> = {
  GOL: "GOL",
  DEF: "DEF",
  MID: "MID",
  ATA: "ATA",
};

const POSITION_SORT: Record<PositionGroup, number> = {
  Goalkeeper: 0,
  Defender:   1,
  Midfielder: 2,
  Attacker:   3,
};

/** Migrate a position override from old 11-code system to new 4-category system. */
export function migratePositionOverride(pos: string | undefined): PositionPtBr | undefined {
  if (!pos) return undefined;
  const VALID: PositionPtBr[] = ["GOL", "DEF", "MID", "ATA"];
  if ((VALID as string[]).includes(pos)) return pos as PositionPtBr;
  if (["ZAG", "LAT"].includes(pos)) return "DEF";
  if (["VOL", "MC", "MEI", "PE", "PD", "SA", "CA"].includes(pos)) return "MID";
  return undefined;
}

function normalizePosToGroup(pos: string): PositionGroup {
  const p = (pos ?? "").toUpperCase().trim();
  if (["GOALKEEPER", "GK", "GOL"].includes(p)) return "Goalkeeper";
  if (["DEFENDER", "CB", "SW", "LB", "RB", "LWB", "RWB", "WB", "ZAG", "LAT",
       "CENTREBACK", "FULLBACK"].includes(p)) return "Defender";
  if (["ATTACKER", "FORWARD", "ST", "FW", "WF", "CA", "ATA", "STRIKER", "BROADFORWARD"].includes(p)) return "Attacker";
  return "Midfielder";
}

function sortSquad(players: SquadPlayer[]): SquadPlayer[] {
  return [...players].sort((a, b) => {
    const orderDiff = POSITION_SORT[a.position] - POSITION_SORT[b.position];
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

function getCacheKey(teamId: number, clubName: string): string {
  if (teamId > 0) return `${CACHE_PREFIX}${teamId}`;
  return `${CACHE_PREFIX}name-${clubName.toLowerCase().replace(/\s+/g, "_")}`;
}

function reNormalizePlayers(players: SquadPlayer[]): SquadPlayer[] {
  return players.map((p) => {
    const pos = normalizePosToGroup(p.position);
    return { ...p, position: pos, positionPtBr: POSITION_PT_BR[pos] };
  });
}

function readLocalCache(teamId: number, clubName: string, _ignoreTtl = false): SquadResult | null {
  try {
    const raw = localStorage.getItem(getCacheKey(teamId, clubName));
    if (!raw) return null;
    const data = JSON.parse(raw) as SquadResult;
    // All squads are permanent — no TTL expiration.
    data.players = proxyPlayers(reNormalizePlayers(data.players));
    return data;
  } catch {
    return null;
  }
}

function writeLocalCache(teamId: number, clubName: string, result: SquadResult): void {
  const key = getCacheKey(teamId, clubName);
  if (!safeSetItem(key, JSON.stringify(result))) return;
  touchLru(key);
  invalidateAllCachedPlayers();
}

type DbSquadOutcome =
  | { status: "ok"; data: SquadResult }
  | { status: "empty" }
  | { status: "unavailable" };

async function readDbSquad(teamId: number): Promise<DbSquadOutcome> {
  if (teamId <= 0) return { status: "empty" };
  try {
    const res = await fetch(`/api/squad/${teamId}`);
    if (res.status === 204) return { status: "empty" };
    if (!res.ok) return { status: "unavailable" };
    const data = await res.json() as {
      players: SquadPlayer[];
      source: string;
      cachedAt: number;
      schemaVersion?: string;
    };
    if (!Array.isArray(data.players) || data.players.length === 0) return { status: "empty" };
    return {
      status: "ok",
      data: {
        players: proxyPlayers(reNormalizePlayers(data.players as SquadPlayer[])),
        source: data.source as SquadSource,
        cachedAt: data.cachedAt,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export function clearSquadCache(teamId: number, clubName = ""): void {
  localStorage.removeItem(getCacheKey(teamId, clubName));
  invalidateAllCachedPlayers();
}

export function clearAllSquadCaches(): void {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(BASE_CACHE_PREFIX)) keys.push(k);
  }
  for (const k of keys) localStorage.removeItem(k);
  invalidateAllCachedPlayers();
}

export async function fetchSquadFromBackend(teamId: number): Promise<SquadResult | null> {
  if (teamId <= 0) return null;
  try {
    const res = await fetch(`/api/squad/${teamId}/fetch`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) },
      body: JSON.stringify({}),
    });
    if (!res.ok) return null;
    const data = await res.json() as {
      players: SquadPlayer[];
      source: string;
      cachedAt: number;
    };
    if (!Array.isArray(data.players) || data.players.length === 0) return null;
    return {
      players: proxyPlayers(sortSquad(reNormalizePlayers(data.players as SquadPlayer[]))),
      source: "api-football",
      cachedAt: data.cachedAt ?? Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getSquad(teamId: number, clubName: string): Promise<SquadResult> {
  const localCached = readLocalCache(teamId, clubName);

  // Career squads consolidated at season transition are always authoritative.
  // Skip the network call entirely — no real-world API data should overwrite them.
  // Exception: if any player is missing a photo, fire a one-time background refresh
  // that fetches photos from api-football by name-matching and patches localStorage.
  if (localCached?.consolidated) {
    const rawData = readRawLocalCache(teamId, clubName);
    if (teamId > 0 && rawData && rawData.players.some((p) => !p.photo)) {
      // Await so the caller gets photos on first load, not just after a re-render.
      await refreshConsolidatedPhotos(teamId, clubName, rawData);
      // Re-read so proxyPlayers is applied to the freshly-patched raw data.
      return readLocalCache(teamId, clubName) ?? localCached;
    }
    return localCached;
  }

  const dbOutcome = await readDbSquad(teamId);

  // Re-read the local cache after the async DB call. A season transition may have
  // run consolidateSquadForNewSeason() while the network request was in-flight,
  // writing consolidated=true to localStorage. We must honour that change rather
  // than returning stale DB data that would overwrite the user's career squad.
  const freshLocal = readLocalCache(teamId, clubName);
  if (freshLocal?.consolidated) return freshLocal;

  if (dbOutcome.status === "unavailable") {
    return freshLocal ?? localCached ?? readLocalCache(teamId, clubName, true) ?? { players: [], source: "api-football", cachedAt: Date.now() };
  }

  if (dbOutcome.status === "empty") {
    if (freshLocal) return freshLocal;
    if (localCached) return localCached;
    return { players: [], source: "api-football", cachedAt: Date.now() };
  }

  const dbData = dbOutcome.data;
  const effectiveLocal = freshLocal ?? localCached;

  if (effectiveLocal) {
    if (dbData.cachedAt > effectiveLocal.cachedAt) {
      writeLocalCache(teamId, clubName, dbData);
      return dbData;
    }
    return effectiveLocal;
  }

  writeLocalCache(teamId, clubName, dbData);
  return dbData;
}

/**
 * Increments every player's age by 1 in the localStorage squad cache.
 * Called when a new season starts. Does not affect the server DB —
 * real ages are restored on the next manual squad refresh from the API.
 */
export function ageSquadInCache(teamId: number, clubName: string): void {
  try {
    const key = getCacheKey(teamId, clubName);
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const data = JSON.parse(raw) as SquadResult;
    if (!Array.isArray(data.players)) return;
    data.players = data.players.map((p) => ({ ...p, age: p.age + 1 }));
    localStorage.setItem(key, JSON.stringify(data));
    invalidateAllCachedPlayers();
  } catch {}
}

/**
 * Consolidates the effective squad (as it stands at season end) into the
 * localStorage cache so the next season starts with the exact same players.
 *
 * This must be called BEFORE clearing the transfers list on a new season,
 * passing the already-computed `allPlayers` list from the Dashboard.
 * Sold / loaned-out players will have already been excluded from that list.
 *
 * When `careerId` is provided the consolidated squad is also persisted to
 * PostgreSQL via the career data system, making it survive browser-data
 * clears and cross-device sessions.
 */
export async function consolidateSquadForNewSeason(
  teamId: number,
  clubName: string,
  effectivePlayers: SquadPlayer[],
  careerId?: string,
): Promise<void> {
  try {
    const key = getCacheKey(teamId, clubName);
    const raw = localStorage.getItem(key);
    const source: SquadSource = raw
      ? ((JSON.parse(raw) as SquadResult).source ?? "api-football")
      : "api-football";

    const consolidated: SquadResult = {
      players: sortSquad(reNormalizePlayers(effectivePlayers)),
      source,
      cachedAt: Date.now(),
      consolidated: true,
    };
    localStorage.setItem(key, JSON.stringify(consolidated));
    invalidateAllCachedPlayers();

    // Also persist to career-specific PostgreSQL storage so the squad survives
    // browser-data clears and cross-device / Railway deployments.
    // Awaited (not fire-and-forget) so that a network failure is surfaced rather
    // than silently dropped — which would cause bought/custom players to disappear
    // on the next page load when the squad falls back to the API-Football data.
    if (careerId) {
      const careerKey = consolidatedSquadCareerKey(careerId);
      try {
        sessionStorage.setItem(careerKey, JSON.stringify(consolidated));
        localStorage.setItem(careerKey, JSON.stringify(consolidated));
      } catch {}
      await putCareerData(careerId, "consolidatedSquad", consolidated);
    }
  } catch {}
}

/**
 * Applies the consolidated squad stored under the career key to the team-based
 * localStorage cache. Called after DB sync on career load so that a squad
 * consolidated in a previous session (or on another device) is restored before
 * the first `getSquad` call can run.
 */
export function applyConsolidatedSquadToCache(
  careerId: string,
  teamId: number,
  clubName: string,
): void {
  try {
    const careerKey = consolidatedSquadCareerKey(careerId);
    const raw =
      sessionStorage.getItem(careerKey) ?? localStorage.getItem(careerKey);
    if (!raw) return;
    const data = JSON.parse(raw) as SquadResult;
    if (!data.consolidated || !Array.isArray(data.players) || data.players.length === 0) return;
    // Only write to the team cache if it is not already consolidated — never
    // downgrade a more-recent consolidated squad with an older one.
    const existing = readLocalCache(teamId, clubName);
    if (existing?.consolidated && existing.cachedAt >= data.cachedAt) return;
    writeLocalCache(teamId, clubName, data);
  } catch {}
}

/**
 * Returns all players from every squad cached in localStorage,
 * deduplicated by player ID and sorted by name.
 *
 * Result is cached in memory and only re-read from localStorage when
 * squad data is actually written/changed, preventing expensive repeated
 * full localStorage scans on every React render cycle.
 */
export function getAllCachedPlayers(): SquadPlayer[] {
  if (_allCachedPlayersMemCache !== null) return _allCachedPlayersMemCache;

  const seenById = new Set<number>();
  const seenByName = new Set<string>(); // nameKey(name):position — catches same player with different IDs across team caches
  const all: SquadPlayer[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(CACHE_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw) as SquadResult;
      if (!Array.isArray(data.players)) continue;
      const players = reNormalizePlayers(data.players);
      for (const p of players) {
        const nk = `${nameKey(p.name)}:${p.position}`;
        if (!seenById.has(p.id) && !seenByName.has(nk)) {
          seenById.add(p.id);
          seenByName.add(nk);
          all.push(p);
        }
      }
    }
  } catch {}

  _allCachedPlayersMemCache = all.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return _allCachedPlayersMemCache;
}

/**
 * Background pre-fetches squads for a list of teams so their players are
 * immediately available in goal / MOTM / assist autocomplete without the
 * user having to manually open each team's page first.
 *
 * - Skips teams already cached and still within TTL (instant, no network call).
 * - Staggered 150 ms between each real fetch to avoid hammering the server.
 * - Completely silent: all errors are swallowed.
 * - Each successful fetch writes to localStorage so `getAllCachedPlayers()`
 *   picks up the new players immediately on the next call.
 *
 * @param teams  Array of { id, name } objects (id must be > 0).
 */
export async function prefetchLeagueSquadsInBackground(
  teams: Array<{ id: number; name: string }>,
): Promise<void> {
  const DELAY_MS = 150;
  for (const team of teams) {
    if (team.id <= 0) continue;
    // Skip if we already have a fresh (non-expired) entry in localStorage
    if (readLocalCache(team.id, team.name) !== null) continue;
    try {
      const outcome = await readDbSquad(team.id);
      if (outcome.status === "ok") {
        writeLocalCache(team.id, team.name, outcome.data);
      }
    } catch {
      // Non-fatal — a missing squad never breaks the UI
    }
    // Only stagger after an actual network call
    await new Promise<void>((resolve) => setTimeout(resolve, DELAY_MS));
  }
}

const GLOBAL_PREFETCH_KEY = "fc-squad-global-prefetch-v1";
const GLOBAL_PREFETCH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Trigger a server-side bulk prefetch of all provided team IDs.
 * The server checks the DB for each team and only calls API Football for
 * stale/missing ones, then saves results to the shared DB so ALL users benefit.
 *
 * Guarded by a localStorage key so it fires at most once per 7 days per browser.
 */
export async function triggerGlobalSquadPrefetch(
  teamIds: number[],
): Promise<void> {
  if (teamIds.length === 0) return;

  // Check if already triggered recently
  try {
    const raw = localStorage.getItem(GLOBAL_PREFETCH_KEY);
    if (raw) {
      const { triggeredAt } = JSON.parse(raw) as { triggeredAt: number };
      if (Date.now() - triggeredAt < GLOBAL_PREFETCH_TTL_MS) return;
    }
  } catch {
    // ignore parse errors
  }

  try {
    const res = await fetch("/api/squad/prefetch-all", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamIds }),
    });
    // 202 = accepted, 204 = no API key configured (skip silently)
    if (res.status === 202 || res.status === 204) {
      localStorage.setItem(
        GLOBAL_PREFETCH_KEY,
        JSON.stringify({ triggeredAt: Date.now() }),
      );
    }
  } catch {
    // network error — will retry on next session
  }
}
