import { putCareerData } from "@/lib/apiStorage";
import { proxyImageUrl } from "@/lib/proxyImage";

function proxyPlayers<T extends { id: number; photo: string }>(players: T[]): T[] {
  return players.map((p) => {
    // If no photo is stored, try the api-football CDN as a best-effort fallback.
    // Mirrors the backfillMissingPhotos logic in the backend.
    // The proxy will fetch it; onError in the UI handles 404s gracefully.
    const rawUrl = p.photo || (p.id > 0
      ? `https://media.api-sports.io/football/players/${p.id}.png`
      : "");
    return { ...p, photo: proxyImageUrl(rawUrl) };
  });
}

const CACHE_VERSION = "v3";
const BASE_CACHE_PREFIX = "fc-career-manager-squad-";
const CACHE_PREFIX = `${BASE_CACHE_PREFIX}${CACHE_VERSION}-`;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function consolidatedSquadCareerKey(careerId: string): string {
  return `fc-career-manager-consolidated-squad-${careerId}`;
}

let _allCachedPlayersMemCache: SquadPlayer[] | null = null;

function invalidateAllCachedPlayers(): void {
  _allCachedPlayersMemCache = null;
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

function readLocalCache(teamId: number, clubName: string, ignoreTtl = false): SquadResult | null {
  try {
    const raw = localStorage.getItem(getCacheKey(teamId, clubName));
    if (!raw) return null;
    const data = JSON.parse(raw) as SquadResult;
    // Consolidated squads (saved at season transition) are never expired by TTL —
    // they represent the user's career squad, not the real-world club squad.
    if (!ignoreTtl && !data.consolidated && Date.now() - data.cachedAt >= CACHE_TTL_MS) return null;
    data.players = proxyPlayers(reNormalizePlayers(data.players));
    return data;
  } catch {
    return null;
  }
}

function writeLocalCache(teamId: number, clubName: string, result: SquadResult): void {
  try {
    localStorage.setItem(getCacheKey(teamId, clubName), JSON.stringify(result));
    invalidateAllCachedPlayers();
  } catch {}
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
      headers: { "content-type": "application/json" },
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
  if (localCached?.consolidated) return localCached;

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

  const seen = new Set<number>();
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
        if (!seen.has(p.id)) {
          seen.add(p.id);
          all.push(p);
        }
      }
    }
  } catch {}

  _allCachedPlayersMemCache = all.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return _allCachedPlayersMemCache;
}
