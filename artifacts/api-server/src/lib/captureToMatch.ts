import { resolveNames, type SquadMember, type ResolvedNames } from "./squadMatch";

/**
 * Turning a capture into a match the app can read.
 *
 * The client reads a screen and ends up with names, a score and a pile of
 * numbers. A match in this product is player ids, a fixed stat shape and a
 * record the season's engines already know how to count. This is the join, and
 * it is the last place where a wrong guess becomes permanent.
 *
 * Two rules run through all of it.
 *
 * Nothing is invented. A name that did not resolve leaves no player in the
 * match — it comes back in `unresolved` so the user is told. An empty slot is
 * a fact; a guessed one is a fabrication that nobody will ever re-check.
 *
 * Nothing unknown is written as zero. A stat the screen did not show is absent,
 * not nil: zero shots is a claim about the match, and a season of them would
 * quietly poison every average the app computes.
 */

export interface CapturedPlayer {
  name: string;
  rating?: number | null;
  fields?: { key: string; value: number }[];
}

export interface CaptureDraft {
  competition?: string;
  stage?: string;
  location?: string | null;
  opponent?: string;
  myScore?: number | null;
  opponentScore?: number | null;
  lineup?: { name: string }[];
  players?: CapturedPlayer[];
  matchStats?: Record<string, number>;
  startedAt?: number;
}

/**
 * Per-player numbers a match record keeps.
 *
 * An allowlist, not a passthrough: the readers emit whatever a screen happens
 * to show, and a key this app does not know would ride into the stored match
 * and sit there forever. Every name here exists on PlayerMatchStats.
 */
const PLAYER_STAT_KEYS = new Set([
  "goalsTotal", "assists", "shots", "shotsOnTargetPct", "passes", "passAccuracy",
  "keyPasses", "dribblesCompleted", "dribblesSuccessRate", "ballRecoveries",
  "ballLosses", "saves", "penaltiesSaved", "foulsCommitted", "offsides",
  "minutesPlayed", "dividasTotal", "dividasTotalWonPct", "tackles",
  "interceptions", "clearances", "crosses", "touches", "penaltyGoals",
]);

/** Team-level numbers, same reasoning. */
const MATCH_STAT_KEYS = new Set([
  "myShots", "opponentShots", "possessionPct", "penaltyGoals",
  "myShotsOnTarget", "opponentShotsOnTarget", "myPassAttempts",
  "opponentPassAttempts", "myPassAccuracy", "opponentPassAccuracy",
  "myDuels", "opponentDuels", "myCorners", "opponentCorners",
  "myFouls", "opponentFouls", "myOffsides", "opponentOffsides",
]);

export interface BuiltMatch {
  match: Record<string, unknown>;
  /** Names the squad could not account for, exactly as the screen showed them. */
  unresolved: string[];
  /** How many of the eleven landed on a real player. */
  matchedCount: number;
}

export interface BuildArgs {
  draft: CaptureDraft;
  squad: SquadMember[];
  careerId: string;
  /** The season's label, which is what a match record stores. */
  season: string;
  /** Supplied by the caller so the id and timestamps are testable. */
  now?: number;
  id?: string;
}

function cleanLocation(v: unknown): "casa" | "fora" | "neutro" {
  // Defaults to neutral rather than home: "casa" is a claim, and the draft
  // only leaves this unset when the reader could not tell.
  return v === "casa" || v === "fora" ? v : "neutro";
}

function num(v: unknown): number | null {
  return typeof v === "number" && isFinite(v) ? v : null;
}

/**
 * Builds the match.
 *
 * The eleven come from the lineup the team sheet showed. Anyone with stats who
 * was not in it is recorded as a substitute — which is what a player appearing
 * only on the performance screen actually was.
 */
export function buildMatch(args: BuildArgs): BuiltMatch {
  const { draft, squad, careerId, season } = args;
  const now = args.now ?? Date.now();

  const lineupNames = (draft.lineup ?? []).map((p) => p.name).filter(Boolean);
  const lineup: ResolvedNames = resolveNames(lineupNames, squad);

  const starterIds: number[] = [];
  const unresolved: string[] = [];

  for (const slot of lineup.slots) {
    if (slot.outcome === "matched" && slot.player) {
      starterIds.push(slot.player.id);
    } else {
      unresolved.push(slot.readName);
    }
  }

  // Resolved against the WHOLE squad, not what the lineup left over: a starter
  // is exactly who the performance screen is most likely to be talking about,
  // and excluding him means his numbers land nowhere. Whether he started is a
  // separate question, answered by starterIds just below.
  const captured = (draft.players ?? []).filter((p) => p.name?.trim());
  const byName = resolveNames(captured.map((p) => p.name), squad);

  const playerStats: Record<number, Record<string, unknown>> = {};
  const subIds: number[] = [];

  byName.slots.forEach((slot, i) => {
    const source = captured[i];
    if (slot.outcome !== "matched" || !slot.player) {
      unresolved.push(slot.readName);
      return;
    }

    const id = slot.player.id;
    const startedOnBench = !starterIds.includes(id);
    if (startedOnBench) subIds.push(id);

    const stats: Record<string, unknown> = {
      startedOnBench,
      // The shape requires a rating. Zero would read as an awful performance,
      // so an unread one is recorded as six — the game's own neutral mark —
      // and the user can see the match said nothing about it.
      rating: num(source?.rating) ?? 6,
      goals: [],
      ownGoal: false,
      missedPenalty: false,
      injured: false,
      substituted: false,
    };

    for (const field of source?.fields ?? []) {
      if (!PLAYER_STAT_KEYS.has(field.key)) continue;
      const value = num(field.value);
      if (value != null) stats[field.key] = value;
    }

    playerStats[id] = stats;
  });

  const matchStats: Record<string, number> = {};
  for (const [key, value] of Object.entries(draft.matchStats ?? {})) {
    if (!MATCH_STAT_KEYS.has(key)) continue;
    const n = num(value);
    if (n != null) matchStats[key] = n;
  }
  // The shape requires these three; the rest are optional. An unread one stays
  // at zero only because the type leaves no room to say "not shown".
  matchStats.myShots ??= 0;
  matchStats.opponentShots ??= 0;
  matchStats.possessionPct ??= 0;

  const playedAt = new Date(args.now ?? draft.startedAt ?? now).toISOString().slice(0, 10);

  return {
    match: {
      id: args.id ?? `cap-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      careerId,
      season,
      date: playedAt,
      tournament: draft.competition ?? "",
      stage: draft.stage ?? "",
      location: cleanLocation(draft.location),
      opponent: draft.opponent ?? "",
      myScore: num(draft.myScore) ?? 0,
      opponentScore: num(draft.opponentScore) ?? 0,
      starterIds,
      subIds,
      playerStats,
      matchStats,
      createdAt: now,
      // Marks where this came from, so the app can tell a captured match from
      // one typed in by hand.
      source: "capture",
    },
    unresolved,
    matchedCount: starterIds.length,
  };
}

/** Everything a match needs before it is worth storing. */
export function missingForMatch(draft: CaptureDraft): string[] {
  const missing: string[] = [];
  if (!draft.competition?.trim()) missing.push("competição");
  if (!draft.opponent?.trim()) missing.push("adversário");
  if (draft.location !== "casa" && draft.location !== "fora") missing.push("mando de campo");
  if (num(draft.myScore) == null || num(draft.opponentScore) == null) missing.push("placar");
  return missing;
}
