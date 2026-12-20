import type { FormationKey } from "@/lib/formations";
import type { PesLineups } from "@/lib/pesOverall";
export type { FormationKey };
export type MatchLocation = "casa" | "fora" | "neutro";
export type MatchResult = "vitoria" | "empate" | "derrota";

export const LOCATION_LABELS: Record<MatchLocation, string> = {
  casa:   "Casa",
  fora:   "Fora",
  neutro: "Neutro",
};

export const LOCATION_ICONS: Record<MatchLocation, string> = {
  casa:   "🏠",
  fora:   "✈️",
  neutro: "⚖️",
};

export type GoalType =
  | "normal"
  | "cabeca"
  | "bicicleta"
  | "voleio"
  | "fora_area"
  | "falta"
  | "penalti"
  | "contra_ataque"
  | "rebote"
  | "solo";

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  normal:        "Gol normal",
  cabeca:        "De cabeça",
  bicicleta:     "De bicicleta",
  voleio:        "Voleio",
  fora_area:     "Fora da área",
  falta:         "Falta",
  penalti:       "Pênalti",
  contra_ataque: "Contra-ataque",
  rebote:        "Rebote",
  solo:          "Gol solo",
};

export const GOAL_TYPE_ICONS: Record<GoalType, string> = {
  normal:        "⚽",
  cabeca:        "🤕",
  bicicleta:     "🔄",
  voleio:        "🦵",
  fora_area:     "💥",
  falta:         "🎯",
  penalti:       "🥅",
  contra_ataque: "⚡",
  rebote:        "↩️",
  solo:          "🏃",
};

export interface GoalEntry {
  id: string;
  minute: number;
  assistPlayerId?: number;
  goalType?: GoalType;
}

export interface OpponentGoalEntry {
  id: string;
  minute: number;
  playerName?: string;
}

export interface PlayerMatchStats {
  startedOnBench: boolean;
  rating: number;
  goals: GoalEntry[];
  goalsTotal?: number;
  ownGoal: boolean;
  ownGoalMinute?: number;
  missedPenalty: boolean;
  missedPenaltyMinute?: number;
  injured: boolean;
  injuryMinute?: number;
  substituted: boolean;
  substitutedAtMinute?: number;
  substitutedInPlayerId?: number;
  substitutedForPlayerId?: number;
  yellowCard?: boolean;
  yellowCardMinute?: number;
  yellowCard2?: boolean;
  yellowCard2Minute?: number;
  redCard?: boolean;
  redCardMinute?: number;
  shots?: number;
  shotsOnTargetPct?: number;
  passes?: number;
  passAccuracy?: number;
  keyPasses?: number;
  dribblesCompleted?: number;
  dribblesSuccessRate?: number;
  ballRecoveries?: number;
  ballLosses?: number;
  saves?: number;
  penaltiesSaved?: number;

  // ── Resumo ────────────────────────────────────────────────────────────────
  assists?: number;
  foulsCommitted?: number;
  offsides?: number;
  minutesPlayed?: number;
  dividasTotal?: number;
  dividasTotalWonPct?: number;
  /**
   * PES heat map read by the capture client: 14 rows × 10 columns of levels
   * 0–4, row by row from the end the team attacks. Absent when not captured.
   */
  heatmap?: number[];

  // ── PES only (the "Registro individual de jogo" line) ─────────────────────
  touches?: number;
  averageSpeed?: number;
  freeKicksTaken?: number;
  cornersTaken?: number;
  tackles?: number;
  tacklesWon?: number;

  // ── Posse de Bola ─────────────────────────────────────────────────────────
  possession?: number;
  dribbles?: number;
  dribblesShort?: number;
  dribblesShortPct?: number;
  distanceDribbled?: number;
  tacklesLost?: number;
  cornersWon?: number;
  foulsSuffered?: number;
  penaltiesSuffered?: number;
  dribbleAssists?: number;
  conductionNormalPct?: number;
  conductionProtectedPct?: number;
  conductionLateralPct?: number;
  conductionAgilePct?: number;
  /** @deprecated not shown in EA FC stats screen */
  lineBreaks?: number;

  // ── Finalizações ──────────────────────────────────────────────────────────
  goalsNoPenalty?: number;
  xGNoPenalty?: number;
  shotsOnTarget?: number;
  shotsErradas?: number;
  shotsBlocked?: number;
  freeKickGoals?: number;
  penaltyGoalsScored?: number;
  penaltyShootoutGoals?: number;
  shotAssists?: number;
  shotTypeNormal?: number;
  shotTypeColocada?: number;
  shotTypeHeader?: number;
  /** @deprecated use shotsOnTarget */
  shotsCut?: number;

  // ── Passes ────────────────────────────────────────────────────────────────
  expectedAssists?: number;
  preAssists?: number;
  passesWithDribbles?: number;
  shortPasses?: number;
  interceptedPasses?: number;
  forwardPasses?: number;
  crossAttempts?: number;
  successfulCrosses?: number;
  blockedCrosses?: number;
  crossAccuracyPct?: number;
  passesUnderPressure?: number;
  accuratePassesUnderPressure?: number;

  // ── Defesa ────────────────────────────────────────────────────────────────
  standingTackles?: number;
  standingTacklesWon?: number;
  standingTackleWonPct?: number;
  slidingTackles?: number;
  slidingTackleWonPct?: number;
  /** @deprecated use slidingTackleWonPct (pct) */
  successfulSlidingTackles?: number;
  interceptions?: number;
  clearances?: number;
  defensiveBlocks?: number;
  forcedOffsides?: number;
  attackDuels?: number;
  attackDuelsWon?: number;
  attackDuelWonPct?: number;
  defenseDuels?: number;
  defenseDuelsWon?: number;
  defenseDuelWonPct?: number;

  // ── GL (Goleiro) ──────────────────────────────────────────────────────────
  shotsFaced?: number;
  shotsOnTargetFaced?: number;
  accurateSaves?: number;
  goalsConceded?: number;
  saveRatePct?: number;
  punchSaves?: number;
  rushSaves?: number;
  penaltyGoalsConceded?: number;
  penaltyShootoutSaves?: number;
  penaltyShootoutGoalsConceded?: number;
  punchClearances?: number;
  crossesCaught?: number;
  savedTypeNormal?: number;
  savedTypeColocada?: number;
  savedTypeHeader?: number;
}

export interface MatchStats {
  myShots: number;
  opponentShots: number;
  possessionPct: number;
  penaltyGoals?: number;
  myShotsOnTarget?: number;
  opponentShotsOnTarget?: number;
  myPassAttempts?: number;
  opponentPassAttempts?: number;
  myPassAccuracy?: number;
  opponentPassAccuracy?: number;
  myDuels?: number;
  opponentDuels?: number;
  myCorners?: number;
  opponentCorners?: number;
  myFouls?: number;
  opponentFouls?: number;
  myOffsides?: number;
  opponentOffsides?: number;
}

export interface PenaltyKick {
  playerId?: number;
  scored: boolean;
}

export interface PenaltyShootout {
  myScore: number;
  opponentScore: number;
  kicks: PenaltyKick[];
  goalkeeperSaves?: number;
}

export interface PlayerSnapshotEntry {
  name: string;
  photo: string;
  positionPtBr: string;
  number?: number;
}

export interface MatchRecord {
  id: string;
  careerId: string;
  season: string;
  date: string;
  tournament: string;
  stage: string;
  location: MatchLocation;
  opponent: string;
  myScore: number;
  opponentScore: number;
  /** Dense when `formation` is absent; slot-ordered 11-element array with `0` = empty slot when `formation` is set. Always filter `id !== 0` before stat/count operations. */
  starterIds: number[];
  subIds: number[];
  playerStats: Record<number, PlayerMatchStats>;
  matchStats: MatchStats;
  motmPlayerId?: number;
  motmPlayerName?: string;
  opponentGoals?: OpponentGoalEntry[];
  tablePositionBefore?: number;
  opponentLogoUrl?: string;
  observations?: string;
  hasExtraTime?: boolean;
  penaltyShootout?: PenaltyShootout;
  formation?: FormationKey;
  /** PES: both line-ups from the game plan, with overalls (captured matches only). */
  pesLineups?: PesLineups;
  createdAt: number;
  playerSnapshot?: Record<number, PlayerSnapshotEntry>;
  legType?: 'single' | 'first_leg' | 'second_leg';
  tieId?: string;
  favorited?: boolean;
  /** Where the record came from. "capture" = filed by the desktop client. */
  source?: string;
  /**
   * Whether this match has been counted into the season's player totals and
   * the career record. A match saved by the editor is counted at save time; one
   * filed by the desktop client lands on the server and is counted here, by the
   * first device that sees it.
   */
  statsApplied?: boolean;
  /**
   * Whether the match's after-match effects have run: fan and board mood, cup
   * objectives, competition standings, automatic news, rumours and the board's
   * reactions. A match saved by the editor gets them at save time; one filed
   * by the desktop client gets them once, from the first dashboard that sees
   * it finished. Kept on the record so a second device never runs them again.
   */
  effectsApplied?: boolean;
  /**
   * Filed by the desktop client with something crucial missing (competition,
   * opponent…). Kept in the season, but out of every count and list until the
   * user finishes it in the editor.
   */
  isDraft?: boolean;
  /** What the draft was still missing when it was filed, in words. */
  draftMissing?: string[];
}

export function getMatchResult(myScore: number, opponentScore: number): MatchResult {
  if (myScore > opponentScore) return "vitoria";
  if (myScore < opponentScore) return "derrota";
  return "empate";
}

export function getMatchResultFull(
  myScore: number,
  opponentScore: number,
  penaltyShootout?: PenaltyShootout,
): MatchResult {
  if (penaltyShootout) {
    if (penaltyShootout.myScore > penaltyShootout.opponentScore) return "vitoria";
    if (penaltyShootout.myScore < penaltyShootout.opponentScore) return "derrota";
  }
  return getMatchResult(myScore, opponentScore);
}

export const RESULT_STYLE: Record<MatchResult, { label: string; bg: string; color: string; border: string }> = {
  vitoria: { label: "V", bg: "rgba(16,185,129,0.18)",  color: "#34d399", border: "rgba(16,185,129,0.3)" },
  empate:  { label: "E", bg: "rgba(148,163,184,0.12)", color: "#94a3b8", border: "rgba(148,163,184,0.2)" },
  derrota: { label: "D", bg: "rgba(239,68,68,0.18)",   color: "#f87171", border: "rgba(239,68,68,0.3)" },
};
