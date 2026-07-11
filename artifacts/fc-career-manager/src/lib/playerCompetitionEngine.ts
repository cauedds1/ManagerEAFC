// ─────────────────────────────────────────────────────────────────────────────
// Player-mode competition engine — derives a cup RUN (bracket) and league record
// straight from the registered matches, so the Competitions tab fills in
// automatically as the user logs games. Reuses the SAME advance/eliminate rules
// as the manager-mode competitionMatchEngine (aggregate over two legs, penalties
// as the tiebreak) — adapted to PlayerMatch, which carries an explicit `result`.
// ─────────────────────────────────────────────────────────────────────────────
import type { PlayerMatch } from "@/types/player";

// Canonical knockout order (used to sort/label; raw stages fall back to date order).
export const CANON_ORDER = [
  "Fase de Grupos", "Playoff de Acesso", "Oitavas de Final", "Quartas de Final", "Semifinal", "Final", "Campeão 🏆",
] as const;

const PHASE_NEXT: Record<string, string> = {
  "Fase de Grupos": "Oitavas de Final",
  "Playoff de Acesso": "Oitavas de Final",
  "Oitavas de Final": "Quartas de Final",
  "Quartas de Final": "Semifinal",
  "Semifinal": "Final",
  "Final": "Campeão 🏆",
};

// Same keyword extraction as the manager engine.
export function extractPhase(raw: string): string | null {
  const t = (raw || "").toLowerCase().trim();
  if (!t) return null;
  if (t === "semi" || t.includes("semifinal") || t.includes("semi-final") || (t.includes("semi") && t.includes("final"))) return "Semifinal";
  if (t.includes("oitav") || t.includes("round of 16") || t.includes("r16") || t.includes("last 16") || t.includes("16avos") || t.includes("16 avos") || t.includes("round 16") || t.includes("eighth")) return "Oitavas de Final";
  if (t.includes("quart") || t.includes("quarter")) return "Quartas de Final";
  if (t === "final" || t.includes("final")) return "Final";
  if (t.includes("grupo") || t.includes("group") || t.includes("fase de liga") || t.includes("liga phase") || t.includes("league phase")) return "Fase de Grupos";
  if (t.includes("playoff") || t.includes("play-off") || t.includes("play off") || t.includes("qualifying") || t.includes("classif") || t.includes("qualif")) return "Playoff de Acesso";
  return null;
}

function hasPenalties(m: PlayerMatch): boolean {
  try { return !!(JSON.parse(m.eventsJson || "{}") as { penalties?: boolean }).penalties; }
  catch { return false; }
}

export type Outcome = "won" | "lost" | "draw" | "undecided";

export interface CupRound {
  key: string;             // tieId or `m${id}`
  stage: string;           // raw stage label exactly as registered
  canonicalPhase: string | null;
  opponent: string;
  opponentLogo?: string;
  myScore: number;         // aggregate across legs
  oppScore: number;        // aggregate across legs
  twoLeg: boolean;
  penalties: boolean;
  outcome: Outcome;
  date: string;            // earliest leg date (for ordering)
  createdOrder: number;    // tie-break for same date
}

export interface CupRun {
  rounds: CupRound[];
  status: "champion" | "eliminated" | "running" | "empty";
  currentStage: string;    // localized-agnostic display key (raw stage or "Campeão 🏆")
  eliminatedStage: string | null;
  championName: string | null; // competition trophy holder = the player's club, when champion
}

// Resolve a single tie's outcome using aggregate + the explicit result as the
// penalty/level tiebreak (player matches store result the user selected).
function tieOutcome(myAgg: number, oppAgg: number, deciderResult: PlayerMatch["result"]): Outcome {
  if (myAgg > oppAgg) return "won";
  if (myAgg < oppAgg) return "lost";
  // Level on aggregate → the decider match's result breaks it (penalties / away goals).
  if (deciderResult === "vitoria") return "won";
  if (deciderResult === "derrota") return "lost";
  return "undecided";
}

/**
 * Build the player's run through a knockout competition from its matches.
 * Two-legged ties (legType first_leg/second_leg, linked by tieId) collapse into
 * one round with the aggregate score.
 */
export function buildCupRun(compMatches: PlayerMatch[], clubName: string): CupRun {
  if (compMatches.length === 0) return { rounds: [], status: "empty", currentStage: "", eliminatedStage: null, championName: null };

  // ── Group into knockout ties (group-stage matches are round-robin, not a bracket) ──
  type Grp = { legs: PlayerMatch[]; twoLeg: boolean };
  const grps = new Map<string, Grp>();
  for (const m of compMatches) {
    const ph = extractPhase(m.stage || "") ?? extractPhase(m.competition);
    if (ph === "Fase de Grupos") continue;
    const two = m.legType === "first_leg" || m.legType === "second_leg";
    const key = two ? (m.tieId?.trim() || `tie_${m.id}`) : `m${m.id}`;
    const g = grps.get(key) ?? { legs: [], twoLeg: two };
    g.legs.push(m); g.twoLeg = g.twoLeg || two;
    grps.set(key, g);
  }

  const rounds: CupRound[] = [];
  for (const [key, g] of grps) {
    const legs = g.legs.slice().sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || a.id - b.id);
    const first = legs[0];
    const decider = legs[legs.length - 1]; // volta (or the only leg)
    const myAgg = legs.reduce((s, m) => s + m.myGoals, 0);
    const oppAgg = legs.reduce((s, m) => s + m.opponentGoals, 0);
    const stage = (first.stage || decider.stage || "").trim();
    const canonicalPhase = extractPhase(stage) ?? extractPhase(first.competition);
    rounds.push({
      key,
      stage: stage || (canonicalPhase ?? ""),
      canonicalPhase,
      opponent: decider.opponentName || first.opponentName || "?",
      opponentLogo: decider.opponentLogo || first.opponentLogo,
      myScore: myAgg,
      oppScore: oppAgg,
      twoLeg: g.twoLeg && legs.length > 1,
      penalties: legs.some(hasPenalties),
      outcome: tieOutcome(myAgg, oppAgg, decider.result),
      date: first.date,
      createdOrder: first.id,
    });
  }

  // ── Order the run: canonical order when known, else chronological ──
  const canonIdx = (r: CupRound) => {
    const i = r.canonicalPhase ? CANON_ORDER.indexOf(r.canonicalPhase as (typeof CANON_ORDER)[number]) : -1;
    return i < 0 ? 999 : i;
  };
  rounds.sort((a, b) => {
    const ci = canonIdx(a) - canonIdx(b);
    if (ci !== 0 && (canonIdx(a) !== 999 || canonIdx(b) !== 999)) return ci;
    return new Date(a.date).getTime() - new Date(b.date).getTime() || a.createdOrder - b.createdOrder;
  });

  // ── Derive status from the run ──
  let status: CupRun["status"] = "running";
  let eliminatedStage: string | null = null;
  let championName: string | null = null;

  const lostRound = rounds.find((r) => r.outcome === "lost");
  if (lostRound) { status = "eliminated"; eliminatedStage = lostRound.stage; }

  const last = rounds[rounds.length - 1];
  if (!lostRound && last && last.outcome === "won" && last.canonicalPhase === "Final") {
    status = "champion"; championName = clubName || null;
  }

  let currentStage: string;
  if (status === "champion") currentStage = "Campeão 🏆";
  else if (status === "eliminated") currentStage = eliminatedStage ?? "";
  else {
    // Furthest reached: if the last won round has a canonical next, we're "in" the next round.
    const lastWon = [...rounds].reverse().find((r) => r.outcome === "won");
    if (lastWon && lastWon.canonicalPhase && PHASE_NEXT[lastWon.canonicalPhase] && lastWon.canonicalPhase !== "Final") {
      currentStage = PHASE_NEXT[lastWon.canonicalPhase];
    } else {
      currentStage = last?.stage ?? "";
    }
  }

  return { rounds, status, currentStage, eliminatedStage, championName };
}

// ── Bracket tree (auto-sized from the run) ───────────────────────────────────
// The player's own path is derived live from `run`; the OTHER slots (the rest of
// the draw) are supplied by `manual`, keyed by "roundFromFinal:slotIndex".
export interface BracketSlot {
  home: string; homeScore: number | null;
  away: string; awayScore: number | null;
  isMine: boolean;
  outcome?: Outcome;
  twoLeg?: boolean;
  penalties?: boolean;
}
export interface BracketTreeRound {
  label: string;
  roundFromFinal: number;
  slots: BracketSlot[];
}
export type ManualSlots = Record<string, { home: string; homeScore: number | null; away: string; awayScore: number | null }>;

export function manualKey(roundFromFinal: number, slot: number): string {
  return `${roundFromFinal}:${slot}`;
}

/** Auto-size a symmetric knockout tree from the player's run (deepest round = final). */
export function buildBracketTree(run: CupRun, clubName: string, manual: ManualSlots): BracketTreeRound[] {
  const R = run.rounds.length;
  if (R === 0) return [];
  const out: BracketTreeRound[] = [];
  for (let i = 0; i < R; i++) {
    const r = run.rounds[i];
    const roundFromFinal = R - 1 - i;
    const matchCount = Math.pow(2, roundFromFinal);
    const slots: BracketSlot[] = [];
    // Slot 0 = the player's own tie (live from matches).
    slots.push({ home: clubName || "?", homeScore: r.myScore, away: r.opponent, awayScore: r.oppScore, isMine: true, outcome: r.outcome, twoLeg: r.twoLeg, penalties: r.penalties });
    for (let s = 1; s < matchCount; s++) {
      const m = manual[manualKey(roundFromFinal, s)];
      slots.push(m
        ? { home: m.home, homeScore: m.homeScore, away: m.away, awayScore: m.awayScore, isMine: false }
        : { home: "", homeScore: null, away: "", awayScore: null, isMine: false });
    }
    out.push({ label: r.stage, roundFromFinal, slots });
  }
  return out;
}

// ── League record derived from a season's league matches ──
export interface LeagueRecord { w: number; d: number; l: number; points: number; gf: number; ga: number; games: number; position: number | null }

export function computeLeagueRecord(leagueMatches: PlayerMatch[]): LeagueRecord {
  let w = 0, d = 0, l = 0, gf = 0, ga = 0;
  let position: number | null = null;
  let latestDate = -1;
  for (const m of leagueMatches) {
    gf += m.myGoals; ga += m.opponentGoals;
    if (m.myGoals > m.opponentGoals) w++; else if (m.myGoals === m.opponentGoals) d++; else l++;
    const pos = parseInt(m.tablePosition ?? "", 10);
    const t = new Date(m.date).getTime();
    if (!isNaN(pos) && pos > 0 && t >= latestDate) { position = pos; latestDate = t; }
  }
  return { w, d, l, points: w * 3 + d, gf, ga, games: leagueMatches.length, position };
}
