import type { MatchRecord } from "@/types/match";
import type { PlayerMatch } from "@/types/player";
import { getAutoFillForTournament, getMatchAggregateInfo } from "@/lib/matchAutoFill";

/**
 * Player-mode wrapper around the manager's match auto-fill / aggregate logic.
 * The manager helpers operate on `MatchRecord`; player matches use different
 * field names (competition/opponentName/myGoals/...), so we adapt each match to
 * the minimal shape those helpers actually read. The serial `id` doubles as
 * `createdAt` for recency ordering (it grows monotonically per insert).
 */

export interface FirstLegInfo { myScore: number; opponentScore: number; opponent: string; id?: number; tieId?: string }

export interface PlayerAutoFill {
  stage: string;
  legType: "single" | "second_leg";
  tieId: string | null;
  firstLeg: FirstLegInfo | null;
}

function toRecord(m: PlayerMatch): MatchRecord {
  return {
    id: String(m.id),
    tournament: m.competition ?? "",
    stage: m.stage ?? "",
    opponent: m.opponentName ?? "",
    myScore: m.myGoals ?? 0,
    opponentScore: m.opponentGoals ?? 0,
    legType: (m.legType as MatchRecord["legType"]) ?? "single",
    tieId: m.tieId || undefined,
    createdAt: m.id,
  } as unknown as MatchRecord;
}

/**
 * Suggest the next stage for a competition based on the last match registered
 * in it — increments league rounds, advances knockout phases, and detects when
 * the next match should be the second leg of a two-legged tie.
 */
export function playerAutoFillForCompetition(
  allMatches: PlayerMatch[],
  competition: string,
  excludeId?: number,
): PlayerAutoFill {
  const records = allMatches.filter((m) => m.id !== excludeId).map(toRecord);
  const r = getAutoFillForTournament(records, competition);
  if (r.twoLeggedContext.isSecondLeg) {
    const fl = r.twoLeggedContext.firstLeg;
    return {
      stage: r.stage,
      legType: "second_leg",
      tieId: r.twoLeggedContext.tieId,
      firstLeg: { myScore: fl.myScore, opponentScore: fl.opponentScore, opponent: fl.opponent },
    };
  }
  return { stage: r.stage, legType: "single", tieId: null, firstLeg: null };
}

/** Aggregate (first leg + second leg goals) for a saved second-leg match. */
export function playerAggregateInfo(
  match: PlayerMatch,
  allMatches: PlayerMatch[],
): { myTotal: number; opponentTotal: number } | null {
  if (match.legType !== "second_leg") return null;
  return getMatchAggregateInfo(toRecord(match), allMatches.map(toRecord));
}

/**
 * Find the first-leg result for the banner shown on a second-leg form. Used in
 * edit mode and when the user manually flips the leg type (where the tournament
 * auto-fill didn't already populate it). Matches by tieId, then falls back to
 * the most recent first leg in the same competition vs the same opponent.
 */
export function findFirstLegInfo(
  opts: { tieId?: string | null; competition: string; opponent: string; excludeId?: number },
  allMatches: PlayerMatch[],
): FirstLegInfo | null {
  const { tieId, competition, opponent, excludeId } = opts;
  const cNorm = competition.trim().toLowerCase();
  const oNorm = opponent.trim().toLowerCase();
  let first: PlayerMatch | undefined;

  if (tieId) {
    first = allMatches.find(
      (m) => m.id !== excludeId && m.legType === "first_leg" && (m.tieId === tieId || `tie_${m.id}` === tieId),
    );
  }
  if (!first && oNorm) {
    const cands = allMatches.filter(
      (m) =>
        m.id !== excludeId &&
        m.legType === "first_leg" &&
        (m.competition ?? "").trim().toLowerCase() === cNorm &&
        (m.opponentName ?? "").trim().toLowerCase() === oNorm,
    );
    first = cands.sort((a, b) => b.id - a.id)[0];
  }
  return first ? { myScore: first.myGoals, opponentScore: first.opponentGoals, opponent: first.opponentName, id: first.id, tieId: first.tieId || undefined } : null;
}

/** Distinct competitions used in history, most-recent first (for quick chips). */
export function recentCompetitions(allMatches: PlayerMatch[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of [...allMatches].sort((a, b) => b.id - a.id)) {
    const c = (m.competition ?? "").trim();
    if (c && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); out.push(c); }
  }
  return out;
}
