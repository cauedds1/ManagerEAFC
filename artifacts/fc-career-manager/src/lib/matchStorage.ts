import type { MatchRecord, PlayerMatchStats } from "@/types/match";
import { recoverStarterIds } from "@/lib/matchStarters";
import { applyPesOverall } from "@/lib/pesOverall";
import { getPlayerStats, setPlayerStats, syncAllPlayerStats } from "@/lib/playerStatsStorage";
import type { PlayerSeasonStats } from "@/types/playerStats";
import { putSeasonData } from "@/lib/apiStorage";
import { sessionGet, sessionSet, sessionKeys } from "@/lib/sessionStore";
import { safeSetJson, safeSetJsonWithTs } from "@/lib/safeLocalStorage";
import { recordMatchInAgg, adjustCareerAgg, removeMatchFromAgg } from "@/lib/careerAggregateStats";
import { getEffectiveToken } from "@/lib/authToken";

function lsGet<T>(key: string): T | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; }
  catch { return null; }
}
function lsSet(key: string, value: unknown): boolean {
  return safeSetJson(key, value);
}
/** Persists the list AND its freshness marker together: the marker is only
 *  written when the data write actually landed, so a copy frozen by a full
 *  quota can never claim to be newer than the server's. */
function lsSetFresh(key: string, value: unknown): boolean {
  return safeSetJsonWithTs(key, value);
}

function matchesKey(seasonId: string): string {
  return `fc-career-manager-matches-${seasonId}`;
}

function getAuthHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Server writes, one match at a time.
 *
 * The whole-season replace these calls used to make is gone. It could drop a
 * match the caller had simply never seen, which was already a hazard with one
 * writer and becomes a certainty with two: the desktop capture client
 * registers a match the open browser tab knows nothing about, and the tab's
 * next save would erase it.
 *
 * The legacy season_data blob is still mirrored alongside, so a client running
 * older code keeps working while the table fills up. It is a mirror, not the
 * record: nothing reads it once the table has rows.
 */
async function pushMatch(seasonId: string, match: MatchRecord): Promise<void> {
  try {
    await fetch(`/api/matches/${encodeURIComponent(seasonId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify({ match }),
    });
  } catch { /* offline — localStorage keeps it until the next save */ }
}

/** Upserts several matches. Matches absent from `list` are left alone on the
 *  server; only deleteMatch() takes one out. */
async function pushMatches(seasonId: string, list: MatchRecord[]): Promise<void> {
  if (list.length === 0) return;
  try {
    await fetch(`/api/matches/${encodeURIComponent(seasonId)}/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify({ matches: list }),
    });
  } catch { /* offline */ }
}

/** The only call that removes a match from the season. The soft delete doubles
 *  as a synced tombstone, so another device cannot resurrect it. */
async function deleteMatchRemote(seasonId: string, matchId: string): Promise<void> {
  try {
    await fetch(`/api/matches/${encodeURIComponent(seasonId)}/${encodeURIComponent(matchId)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
  } catch { /* offline */ }
}

export async function fetchMatchesFromDb(
  seasonId: string,
): Promise<{ matches: MatchRecord[]; deleted: string[] } | null> {
  try {
    const res = await fetch(`/api/matches/${encodeURIComponent(seasonId)}`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) return null;
    const json = await res.json() as { matches?: MatchRecord[]; deleted?: string[] };
    return { matches: json.matches ?? [], deleted: json.deleted ?? [] };
  } catch {
    return null;
  }
}

/** Every record in the season, drafts included. The mutators work on this, so
 *  that rewriting the list never drops a draft that only the editor can see. */
export function getMatchesWithDrafts(seasonId: string): MatchRecord[] {
  return (
    sessionGet<MatchRecord[]>(matchesKey(seasonId)) ??
    lsGet<MatchRecord[]>(matchesKey(seasonId)) ??
    []
  );
}

/** The season's matches as every count and list sees them: drafts left out. */
export function getMatches(seasonId: string): MatchRecord[] {
  return getMatchesWithDrafts(seasonId).filter((m) => !m.isDraft);
}

/** Whether a match was never counted into the totals, so there is nothing to
 *  take back when it is edited or deleted. */
function neverCounted(m: MatchRecord | undefined): boolean {
  return !!m && (m.isDraft === true || (m.source === "capture" && !m.statsApplied));
}

/** Union of both caches. getMatches() prefers the in-memory map, which is
 *  empty right after a page load, so an add that runs before the season sync
 *  finished would rebuild the log from nothing and push that as the complete
 *  list — the same shape that cost a user their news feed. */
function knownMatches(seasonId: string): MatchRecord[] {
  const session = sessionGet<MatchRecord[]>(matchesKey(seasonId)) ?? [];
  const stored = lsGet<MatchRecord[]>(matchesKey(seasonId)) ?? [];
  const byId = new Map<string, MatchRecord>();
  for (const m of [...stored, ...session]) if (m?.id) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
}

export function addMatch(seasonId: string, match: MatchRecord): void {
  const list = [...knownMatches(seasonId).filter((m) => m.id !== match.id), match];
  sessionSet(matchesKey(seasonId), list);
  lsSetFresh(matchesKey(seasonId), list);
  void pushMatch(seasonId, match);
  void putSeasonData(seasonId, "matches", list); // legacy mirror
  if (match.careerId) {
    recordMatchInAgg(match.careerId, match.myScore, match.opponentScore);
  }
}

export async function saveMatches(seasonId: string, list: MatchRecord[]): Promise<void> {
  sessionSet(matchesKey(seasonId), list);
  lsSetFresh(matchesKey(seasonId), list);
  await pushMatches(seasonId, list);
  await putSeasonData(seasonId, "matches", list); // legacy mirror
}

/**
 * "Counted" marks only ever go from false to true.
 *
 * A captured match is added to the season totals once, and statsApplied is
 * what says it was. Screens hold their own copy of the match list, and saving
 * from a copy taken BEFORE the count (marking the news as done, for one) wrote
 * statsApplied: false back over the stored true, so the next pass counted the
 * match again. The first three rounds of a PES career were counted twice that
 * way. No save may undo a count: only deleting the match reverses it.
 */
function keepCountedFlags(old: MatchRecord | undefined, incoming: MatchRecord): MatchRecord {
  if (!old) return incoming;
  const keepStats = old.statsApplied === true && incoming.statsApplied !== true;
  const keepEffects = old.effectsApplied === true && incoming.effectsApplied !== true;
  if (!keepStats && !keepEffects) return incoming;
  return {
    ...incoming,
    ...(keepStats ? { statsApplied: true } : {}),
    ...(keepEffects ? { effectsApplied: true } : {}),
  };
}

export function updateMatch(seasonId: string, incoming: MatchRecord): void {
  const existing = getMatchesWithDrafts(seasonId);
  const old = existing.find((m) => m.id === incoming.id);
  const updated = keepCountedFlags(old, incoming);
  const list = existing.map((m) => m.id === updated.id ? updated : m);
  sessionSet(matchesKey(seasonId), list);
  lsSetFresh(matchesKey(seasonId), list);
  void pushMatch(seasonId, updated);
  void putSeasonData(seasonId, "matches", list); // legacy mirror
  if (updated.careerId && old && !neverCounted(old)) {
    adjustCareerAgg(updated.careerId, old.myScore, old.opponentScore, updated.myScore, updated.opponentScore);
  }
  // A draft the user just finished (or any captured match not yet counted) is
  // counted now, rather than waiting for the next sync.
  if (updated.source === "capture" && !updated.statsApplied && !updated.isDraft) {
    reconcileCapturedMatches(seasonId);
  }
}

export function generateMatchId(): string {
  return `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function generateGoalId(): string {
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

const MATCHES_KEY_PREFIX = "fc-career-manager-matches-";

// ─── National-team matches (manager coaches a selection alongside the club) ──
// Stored under a DIFFERENT prefix on purpose: every club aggregation
// (records, favorites, player stats, competitions, fan mood) iterates
// MATCHES_KEY_PREFIX keys, so keeping national games out of that namespace
// isolates them with zero filtering required anywhere in the club pipeline.
function natMatchesKey(seasonId: string): string {
  return `fc-career-manager-natmatches-${seasonId}`;
}

export function getNationalMatches(seasonId: string): MatchRecord[] {
  return (
    sessionGet<MatchRecord[]>(natMatchesKey(seasonId)) ??
    lsGet<MatchRecord[]>(natMatchesKey(seasonId)) ??
    []
  );
}

function persistNationalMatches(seasonId: string, list: MatchRecord[]): void {
  sessionSet(natMatchesKey(seasonId), list);
  lsSetFresh(natMatchesKey(seasonId), list);
  // Server mirror under its own key — never merges into the club "matches" blob.
  void putSeasonData(seasonId, "matches_national", list);
}

// No club-side hooks here (career W/D/L agg, player season stats, fan mood):
// national games tell their own story and must not move club numbers.
export function addNationalMatch(seasonId: string, match: MatchRecord): void {
  persistNationalMatches(seasonId, [...getNationalMatches(seasonId), match]);
}

export function updateNationalMatch(seasonId: string, updated: MatchRecord): void {
  persistNationalMatches(seasonId, getNationalMatches(seasonId).map((m) => (m.id === updated.id ? updated : m)));
}

export function deleteNationalMatch(seasonId: string, matchId: string): void {
  persistNationalMatches(seasonId, getNationalMatches(seasonId).filter((m) => m.id !== matchId));
}

export function hydrateNationalMatches(seasonId: string, list: unknown): void {
  if (!Array.isArray(list)) return;
  sessionSet(natMatchesKey(seasonId), list);
  lsSet(natMatchesKey(seasonId), list);
}

export function toggleMatchFavorite(seasonId: string, matchId: string): MatchRecord | null {
  const list = getMatchesWithDrafts(seasonId);
  const match = list.find((m) => m.id === matchId);
  if (!match) return null;
  const updated: MatchRecord = { ...match, favorited: !match.favorited };
  updateMatch(seasonId, updated);
  return updated;
}

export function getAllFavoriteMatchesForCareer(careerId: string): Array<MatchRecord & { _seasonId: string }> {
  const all: Array<MatchRecord & { _seasonId: string }> = [];
  for (const key of sessionKeys()) {
    if (!key.startsWith(MATCHES_KEY_PREFIX)) continue;
    const sid = key.slice(MATCHES_KEY_PREFIX.length);
    const records = sessionGet<MatchRecord[]>(key);
    if (!Array.isArray(records)) continue;
    for (const r of records) {
      if (!r.isDraft && (!r.careerId || r.careerId === careerId) && r.favorited) {
        all.push({ ...r, _seasonId: sid });
      }
    }
  }
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export function getAllMatchesForCareer(careerId: string): MatchRecord[] {
  const all: MatchRecord[] = [];
  for (const key of sessionKeys()) {
    if (!key.startsWith(MATCHES_KEY_PREFIX)) continue;
    const records = sessionGet<MatchRecord[]>(key);
    if (!Array.isArray(records)) continue;
    for (const r of records) {
      if (!r.isDraft && (!r.careerId || r.careerId === careerId)) all.push(r);
    }
  }
  return all;
}

/**
 * Populates the in-memory session store with matches for the given season IDs
 * by reading from localStorage (no network).  Safe to call multiple times —
 * seasons already in session are skipped.  This makes getAllMatchesForCareer()
 * return complete cross-season data without requiring the user to navigate to
 * the Seasons / Clube tab first.
 */
export function preloadMatchesIntoSession(seasonIds: string[]): void {
  for (const id of seasonIds) {
    const key = matchesKey(id);
    if (sessionGet<MatchRecord[]>(key) !== null) continue; // already loaded
    const fromLs = lsGet<MatchRecord[]>(key);
    if (fromLs !== null) sessionSet(key, fromLs);
  }
}

/** Exact inverse of applyMatchToPlayerStats — used when a match is deleted.
 *  Reconstructs the same per-player deltas from the stored match and
 *  subtracts them (clamped at 0). recentRatings drops ONE occurrence of the
 *  match rating (last one, most likely from this match). */
export function revertMatchFromPlayerStats(
  seasonId: string,
  starterIds: number[],
  subIds: number[],
  playerStats: Record<number, PlayerMatchStats>,
  motmPlayerId?: number | null,
): void {
  const allPlayerIds = [...starterIds, ...subIds];

  for (const playerId of allPlayerIds) {
    const current = getPlayerStats(seasonId, playerId);
    const pStats = playerStats[playerId];
    if (!pStats) continue;

    const isStarter = starterIds.includes(playerId);

    let minutes: number;
    if (isStarter) {
      minutes = 90;
      if (pStats.substituted && pStats.substitutedAtMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.substitutedAtMinute));
      } else if (pStats.injured && pStats.injuryMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.injuryMinute));
      }
    } else {
      minutes = 0;
      for (const starterId of starterIds) {
        const sStats = playerStats[starterId];
        if (sStats?.substitutedInPlayerId === playerId && sStats.substitutedAtMinute != null) {
          minutes = Math.min(90, Math.max(0, 90 - sStats.substitutedAtMinute));
          break;
        }
      }
    }

    const goalsScored = pStats.goals.length > 0 ? pStats.goals.length : (pStats.goalsTotal ?? 0);

    let assistsGiven = 0;
    for (const pId of allPlayerIds) {
      const ps = playerStats[pId];
      if (ps) {
        for (const g of ps.goals) {
          if (g.assistPlayerId === playerId) assistsGiven++;
        }
      }
    }

    const newRatings = [...(current.recentRatings ?? [])];
    if (pStats.rating > 0) {
      const idx = newRatings.lastIndexOf(pStats.rating);
      if (idx >= 0) newRatings.splice(idx, 1);
    }

    const isMotm = motmPlayerId != null && motmPlayerId === playerId;
    const sub = (a: number | undefined, b: number) => Math.max(0, (a ?? 0) - b);
    const shotsDelta = pStats.shots != null ? pStats.shots :
      Math.max(
        (pStats.shotsOnTarget ?? 0) + (pStats.shotsErradas ?? 0) + (pStats.shotsBlocked ?? 0),
        (pStats.shotTypeNormal ?? 0) + (pStats.shotTypeColocada ?? 0) + (pStats.shotTypeHeader ?? 0),
      );
    const passesDelta = pStats.passes != null ? pStats.passes :
      (pStats.shortPasses ?? 0) + (pStats.interceptedPasses ?? 0) + (pStats.forwardPasses ?? 0);
    const crossesDelta = pStats.crossAttempts != null ? pStats.crossAttempts :
      (pStats.successfulCrosses ?? 0) + (pStats.blockedCrosses ?? 0);

    const updated: PlayerSeasonStats = {
      ...current,
      matchesAsStarter: sub(current.matchesAsStarter, isStarter ? 1 : 0),
      matchesAsSubstitute: sub(current.matchesAsSubstitute, isStarter ? 0 : 1),
      totalMinutes: sub(current.totalMinutes, Math.max(0, minutes)),
      goals: sub(current.goals, goalsScored),
      assists: sub(current.assists, assistsGiven),
      yellowCards: sub(current.yellowCards, (pStats.yellowCard ? 1 : 0) + (pStats.yellowCard2 ? 1 : 0)),
      redCards: sub(current.redCards, pStats.redCard ? 1 : 0),
      totalOwnGoals: sub(current.totalOwnGoals, pStats.ownGoal ? 1 : 0),
      totalMissedPenalties: sub(current.totalMissedPenalties, pStats.missedPenalty ? 1 : 0),
      recentRatings: newRatings,
      motmCount: sub(current.motmCount, isMotm ? 1 : 0),
      totalShots: sub(current.totalShots, shotsDelta),
      totalShotsOnTarget: sub(current.totalShotsOnTarget, pStats.accurateSaves ?? 0),
      totalPasses: sub(current.totalPasses, passesDelta),
      totalKeyPasses: sub(current.totalKeyPasses, pStats.keyPasses ?? 0),
      totalDribbles: sub(current.totalDribbles, pStats.dribbles ?? 0),
      totalDribblesSuccess: sub(current.totalDribblesSuccess, pStats.dribblesShort ?? pStats.dribblesCompleted ?? 0),
      totalRecoveries: sub(current.totalRecoveries, pStats.ballRecoveries ?? 0),
      totalLosses: sub(current.totalLosses, pStats.ballLosses ?? 0),
      totalSaves: sub(current.totalSaves, pStats.accurateSaves ?? pStats.saves ?? 0),
      totalGoalsConceded: sub(current.totalGoalsConceded, pStats.goalsConceded ?? 0),
      totalInterceptions: sub(current.totalInterceptions, pStats.interceptions ?? 0),
      totalSlidingTackles: sub(current.totalSlidingTackles, pStats.slidingTackles ?? 0),
      totalCrosses: sub(current.totalCrosses, crossesDelta),
    };

    setPlayerStats(seasonId, playerId, updated, false);
  }

  void syncAllPlayerStats(seasonId);
}

/** Deletes a registered match: removes it from the season list, reverts the
 *  career W/D/L aggregate and undoes every player's stats from that match. */
export function deleteMatch(seasonId: string, matchId: string): void {
  const existing = getMatchesWithDrafts(seasonId);
  const match = existing.find((m) => m.id === matchId);
  if (!match) return;

  const list = existing.filter((m) => m.id !== matchId);
  sessionSet(matchesKey(seasonId), list);
  lsSetFresh(matchesKey(seasonId), list);
  void deleteMatchRemote(seasonId, matchId);
  void putSeasonData(seasonId, "matches", list); // legacy mirror

  // A draft, or a captured match nobody has counted yet, was never added to the
  // totals — taking it back would subtract other matches' numbers.
  if (neverCounted(match)) return;

  if (match.careerId) removeMatchFromAgg(match.careerId, match.myScore, match.opponentScore);

  const denseStarters = (match.starterIds ?? []).filter((id) => id !== 0);
  revertMatchFromPlayerStats(seasonId, denseStarters, match.subIds ?? [], match.playerStats ?? {}, match.motmPlayerId);
}

export function applyMatchToPlayerStats(
  seasonId: string,
  starterIds: number[],
  subIds: number[],
  playerStats: Record<number, PlayerMatchStats>,
  motmPlayerId?: number | null,
): void {
  const allPlayerIds = [...starterIds, ...subIds];

  for (const playerId of allPlayerIds) {
    const current = getPlayerStats(seasonId, playerId);
    const pStats = playerStats[playerId];
    if (!pStats) continue;

    const isStarter = starterIds.includes(playerId);

    let minutes: number;
    if (isStarter) {
      minutes = 90;
      if (pStats.substituted && pStats.substitutedAtMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.substitutedAtMinute));
      } else if (pStats.injured && pStats.injuryMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.injuryMinute));
      }
    } else {
      minutes = 0;
      for (const starterId of starterIds) {
        const sStats = playerStats[starterId];
        if (
          sStats?.substitutedInPlayerId === playerId &&
          sStats.substitutedAtMinute != null
        ) {
          minutes = Math.min(90, Math.max(0, 90 - sStats.substitutedAtMinute));
          break;
        }
      }
    }

    const goalsScored = pStats.goals.length > 0 ? pStats.goals.length : (pStats.goalsTotal ?? 0);

    let assistsGiven = 0;
    for (const pId of allPlayerIds) {
      const ps = playerStats[pId];
      if (ps) {
        for (const g of ps.goals) {
          if (g.assistPlayerId === playerId) assistsGiven++;
        }
      }
    }

    const newRatings = [
      ...(current.recentRatings ?? []),
      ...(pStats.rating > 0 ? [pStats.rating] : []),
    ];

    const isMotm = motmPlayerId != null && motmPlayerId === playerId;
    const updated: PlayerSeasonStats = {
      ...current,
      matchesAsStarter: current.matchesAsStarter + (isStarter ? 1 : 0),
      matchesAsSubstitute: current.matchesAsSubstitute + (isStarter ? 0 : 1),
      totalMinutes: current.totalMinutes + Math.max(0, minutes),
      goals: current.goals + goalsScored,
      assists: current.assists + assistsGiven,
      yellowCards: current.yellowCards + (pStats.yellowCard ? 1 : 0) + (pStats.yellowCard2 ? 1 : 0),
      redCards: current.redCards + (pStats.redCard ? 1 : 0),
      totalOwnGoals: (current.totalOwnGoals ?? 0) + (pStats.ownGoal ? 1 : 0),
      totalMissedPenalties: (current.totalMissedPenalties ?? 0) + (pStats.missedPenalty ? 1 : 0),
      recentRatings: newRatings,
      motmCount: (current.motmCount ?? 0) + (isMotm ? 1 : 0),
      // Registro Completo accumulators
      totalShots: (current.totalShots ?? 0) + (
        pStats.shots != null ? pStats.shots :
        Math.max(
          (pStats.shotsOnTarget ?? 0) + (pStats.shotsErradas ?? 0) + (pStats.shotsBlocked ?? 0),
          (pStats.shotTypeNormal ?? 0) + (pStats.shotTypeColocada ?? 0) + (pStats.shotTypeHeader ?? 0),
        )
      ),
      totalShotsOnTarget:  (current.totalShotsOnTarget ?? 0) + (pStats.accurateSaves ?? 0),
      totalPasses: (current.totalPasses ?? 0) + (
        pStats.passes != null ? pStats.passes :
        (pStats.shortPasses ?? 0) + (pStats.interceptedPasses ?? 0) + (pStats.forwardPasses ?? 0)
      ),
      totalKeyPasses:      (current.totalKeyPasses ?? 0) + (pStats.keyPasses ?? 0),
      totalDribbles:       (current.totalDribbles ?? 0) + (pStats.dribbles ?? 0),
      totalDribblesSuccess:(current.totalDribblesSuccess ?? 0) + (pStats.dribblesShort ?? pStats.dribblesCompleted ?? 0),
      totalRecoveries:     (current.totalRecoveries ?? 0) + (pStats.ballRecoveries ?? 0),
      totalLosses:         (current.totalLosses ?? 0) + (pStats.ballLosses ?? 0),
      totalSaves:          (current.totalSaves ?? 0) + (pStats.accurateSaves ?? pStats.saves ?? 0),
      totalGoalsConceded:  (current.totalGoalsConceded ?? 0) + (pStats.goalsConceded ?? 0),
      totalInterceptions:  (current.totalInterceptions ?? 0) + (pStats.interceptions ?? 0),
      totalSlidingTackles: (current.totalSlidingTackles ?? 0) + (pStats.slidingTackles ?? 0),
      totalCrosses: (current.totalCrosses ?? 0) + (
        pStats.crossAttempts != null ? pStats.crossAttempts :
        (pStats.successfulCrosses ?? 0) + (pStats.blockedCrosses ?? 0)
      ),
    };

    setPlayerStats(seasonId, playerId, updated, false);
  }

  void syncAllPlayerStats(seasonId);
}

/**
 * Counts matches the desktop client filed that nobody has counted yet.
 *
 * The season's player totals and the career W/D/L live on the client and are
 * updated when a match is saved in the editor. A match registered from the
 * capture client goes straight to the server and never passes through that
 * step, so the club's statistics tab stayed empty after a registered match.
 * This runs after a season syncs and counts each such match exactly once,
 * marking it so no other device (or the next sync) counts it again.
 *
 * @returns how many matches were counted.
 */
export function reconcileCapturedMatches(seasonId: string): number {
  const pending = getMatchesWithDrafts(seasonId).filter((m) => m.source === "capture" && !m.statsApplied && !m.isDraft);
  for (const m of pending) {
    // A match saved without its eleven (the editor used to lose them) still
    // has them in the players' own records.
    const starters = recoverStarterIds(m);
    applyMatchToPlayerStats(seasonId, starters, m.subIds ?? [], m.playerStats ?? {}, m.motmPlayerId);
    if (m.careerId) recordMatchInAgg(m.careerId, m.myScore, m.opponentScore);
    // PES: the overalls the game plan showed, once per match, guarded against
    // players fielded out of position.
    if (m.careerId && m.pesLineups) applyPesOverall(m.careerId, m);
    // Same scores in and out, so updateMatch's career adjustment is a no-op.
    updateMatch(seasonId, { ...m, statsApplied: true });
  }
  return pending.length;
}
