import type { MatchRecord } from "@/types/match";
import type { SeasonObjective, ObjectiveSeverity } from "@/lib/seasonObjectivesStorage";
import { normalizeRound, computeCupFailureSeverity } from "@/lib/seasonObjectivesStorage";
import { normText } from "@/lib/textNormalize";

/**
 * Cup objective status, derived from the whole match list.
 *
 * A knockout round is decided by the TIE, not by either leg on its own. Losing
 * 3-1 away and winning 4-0 at home is a 5-3 aggregate win — the manager went
 * through, and the objective must say so.
 *
 * Two properties make that work reliably:
 *
 *  - Legs are paired by competition + phase + opponent, not by the ida/volta
 *    toggle in the registration form. That toggle is optional and most people
 *    never touch it, so anything that depends on it is wrong by default.
 *
 *  - Status is recomputed from scratch every time rather than latched. The
 *    first leg of a tie genuinely looks like an elimination while it is the
 *    only match on record; the second leg has to be able to take that back.
 *    A one-way "failed" flag can never do that.
 */

export type TieOutcome = "won" | "lost" | "undecided";

export interface CupTie {
  /** Raw stage text, kept for severity and for display. */
  stage: string;
  /** normalizeRound of the stage — group stage and unparseable rounds excluded. */
  phaseIdx: number;
  opponent: string;
  legs: MatchRecord[];
  outcome: TieOutcome;
}

/** The phase of a match: the stage field, falling back to the tournament name
 *  for people who write "Champions League Oitavas" and leave stage empty. */
function phaseOf(match: MatchRecord): number {
  const fromStage = match.stage ? normalizeRound(match.stage) : -1;
  if (fromStage >= 0) return fromStage;
  return normalizeRound(match.tournament);
}

function penaltyWinner(match: MatchRecord): boolean | null {
  const pk = match.penaltyShootout;
  if (!pk) return null;
  if (pk.myScore === pk.opponentScore) return null;
  return pk.myScore > pk.opponentScore;
}

function decideTie(legs: MatchRecord[]): TieOutcome {
  const decider = legs[legs.length - 1];

  if (legs.length === 1) {
    const pk = penaltyWinner(decider);
    if (pk !== null) return pk ? "won" : "lost";
    if (decider.myScore > decider.opponentScore) return "won";
    if (decider.myScore < decider.opponentScore) return "lost";
    // A drawn single leg settles nothing: either the return leg has not been
    // registered yet, or the shootout was left out. Never eliminate on it.
    return "undecided";
  }

  let mine = 0;
  let theirs = 0;
  for (const leg of legs) {
    mine += leg.myScore;
    theirs += leg.opponentScore;
  }
  if (mine > theirs) return "won";
  if (mine < theirs) return "lost";

  const pk = penaltyWinner(decider);
  if (pk !== null) return pk ? "won" : "lost";
  return "undecided";
}

function belongsToCompetition(match: MatchRecord, competition: string): boolean {
  const comp = normText(competition);
  return comp.length > 0 && normText(match.tournament).includes(comp);
}

/**
 * Groups a competition's knockout matches into ties.
 *
 * Group-stage fixtures are left out on purpose — dropping one game in the
 * league phase of the Champions League is not an elimination, and treating it
 * as one used to fail the objective on the spot.
 */
export function buildCupTies(matches: MatchRecord[], competition: string): CupTie[] {
  return groupTies(matches.filter((m) => belongsToCompetition(m, competition)));
}

/** Tie grouping over an already-scoped match list. */
function groupTies(matches: MatchRecord[]): CupTie[] {
  const byTie = new Map<string, CupTie>();

  for (const match of matches) {
    const phaseIdx = phaseOf(match);
    if (phaseIdx <= 0) continue; // 0 = group stage, negative = unparseable

    const key = `${phaseIdx}|${normText(match.opponent)}`;
    const existing = byTie.get(key);
    if (existing) {
      existing.legs.push(match);
    } else {
      byTie.set(key, {
        stage: match.stage || match.tournament,
        phaseIdx,
        opponent: match.opponent,
        legs: [match],
        outcome: "undecided",
      });
    }
  }

  const ties = [...byTie.values()];
  for (const tie of ties) {
    tie.legs.sort((a, b) => {
      const byDate = new Date(a.date).getTime() - new Date(b.date).getTime();
      return byDate !== 0 ? byDate : a.createdAt - b.createdAt;
    });
    // Only the first two legs decide a round; anything beyond is a mis-tagged
    // extra match and must not distort the aggregate.
    tie.outcome = decideTie(tie.legs.slice(0, 2));
  }

  return ties.sort((a, b) => a.phaseIdx - b.phaseIdx);
}

export interface DerivedCupStatus {
  status: "pending" | "achieved" | "failed";
  severity?: ObjectiveSeverity;
  /** Stage the run ended at, when it ended. */
  eliminatedAtStage?: string;
}

export interface CupDerivationContext {
  squadAvgOvr?: number | null;
  opponentOvrEstimate?: number | null;
}

const CHAMPION_TARGET = /campe|t[ií]tulo|champion|title/;

/** The objective's status implied by the matches on record — no history, no latch. */
export function deriveCupObjectiveStatus(
  objective: SeasonObjective,
  matches: MatchRecord[],
  ctx: CupDerivationContext = {},
): DerivedCupStatus {
  if (!objective.competition) return { status: "pending" };

  const ties = buildCupTies(matches, objective.competition);
  if (ties.length === 0) return { status: "pending" };

  const lost = ties.filter((t) => t.outcome === "lost").sort((a, b) => b.phaseIdx - a.phaseIdx)[0] ?? null;
  const deepest = Math.max(...ties.map((t) => t.phaseIdx));
  const severityFor = (target: string) =>
    computeCupFailureSeverity(target, lost?.stage ?? "", ctx.squadAvgOvr, ctx.opponentOvrEstimate);

  // "Campeão" is not a round — it means winning the final. Any elimination
  // fails it, including one in the final itself.
  if (CHAMPION_TARGET.test(objective.target.toLowerCase())) {
    if (ties.some((t) => t.phaseIdx === 4 && t.outcome === "won")) return { status: "achieved" };
    if (lost) return { status: "failed", severity: severityFor("final"), eliminatedAtStage: lost.stage };
    return { status: "pending" };
  }

  const targetIdx = normalizeRound(objective.target);
  if (targetIdx < 0) return { status: "pending" }; // unreadable target — never guess

  // Reaching the target round is the objective, whatever happens there.
  if (deepest >= targetIdx) return { status: "achieved" };

  if (lost) {
    return { status: "failed", severity: severityFor(objective.target), eliminatedAtStage: lost.stage };
  }
  return { status: "pending" };
}

export interface CupReconciliation {
  objectives: SeasonObjective[];
  /** Objectives that moved into "failed" now — the only ones the board reacts to. */
  newlyFailed: SeasonObjective[];
  changed: boolean;
}

/**
 * Recomputes every cup objective against the full match list.
 *
 * Running this on load is what repairs careers that were already marked
 * eliminated by a first-leg defeat: the stored flag loses to the matches.
 */
export function reconcileCupObjectives(
  objectives: SeasonObjective[],
  matches: MatchRecord[],
  ctx: CupDerivationContext = {},
): CupReconciliation {
  const newlyFailed: SeasonObjective[] = [];
  let changed = false;

  const next = objectives.map((obj) => {
    if (obj.type !== "cup_round" || !obj.competition) return obj;

    const derived = deriveCupObjectiveStatus(obj, matches, ctx);
    if (derived.status === obj.status && (derived.status !== "failed" || obj.failSeverity === derived.severity)) {
      return obj;
    }

    changed = true;
    if (derived.status === "failed") {
      const updated: SeasonObjective = {
        ...obj,
        status: "failed",
        failSeverity: derived.severity,
        failedAtMatch: obj.failedAtMatch ?? matches.length,
      };
      if (obj.status !== "failed") newlyFailed.push(updated);
      return updated;
    }

    if (derived.status === "achieved") {
      return { ...obj, status: "achieved" as const, achievedAtMatch: obj.achievedAtMatch ?? matches.length };
    }

    // Back to pending: the tie is still alive after all. Clear the fallout so
    // nothing downstream keeps reading a failure that no longer exists.
    const { failSeverity: _s, failedAtMatch: _f, achievedAtMatch: _a, ...rest } = obj;
    return { ...rest, status: "pending" as const };
  });

  return { objectives: next, newlyFailed, changed };
}

/**
 * The tie a given match belongs to, so callers can tell "lost a leg" from
 * "knocked out".
 *
 * Legs are paired on the match's own tournament text, accepting either
 * direction of containment: people write "Copa do Brasil" on one leg and
 * "Copa do Brasil - Oitavas" on the other, and those are the same cup.
 */
export function tieForMatch(match: MatchRecord, matches: MatchRecord[]): CupTie | null {
  const phaseIdx = phaseOf(match);
  if (phaseIdx <= 0) return null;

  const own = normText(match.tournament);
  const sameCup = matches.filter((m) => {
    const other = normText(m.tournament);
    return other.includes(own) || own.includes(other);
  });

  const opponent = normText(match.opponent);
  return (
    groupTies(sameCup).find(
      (t) => t.phaseIdx === phaseIdx && normText(t.opponent) === opponent,
    ) ?? null
  );
}
