import { normText } from "@/lib/textNormalize";
/**
 * competitionMatchEngine.ts
 *
 * Detects which cup competition a match belongs to, extracts the phase from
 * the tournament string, calculates aggregates for two-leg ties, and updates
 * CompetitionStanding entries (phase, eliminated, goals, group-stage stats).
 */

import type { MatchRecord } from "@/types/match";
import type { CompetitionStanding } from "@/lib/competitionStandingsStorage";

// ── Phase progression ────────────────────────────────────────────────────────

export const PHASE_NEXT: Record<string, string> = {
  "Fase de Grupos":   "Oitavas de Final",
  "Playoff de Acesso":"Oitavas de Final",
  "Oitavas de Final": "Quartas de Final",
  "Quartas de Final": "Semifinal",
  "Semifinal":        "Final",
  "Final":            "Campeão 🏆",
};

// ── Competition aliases ──────────────────────────────────────────────────────
// Keys match the `name` field in CompetitionStanding / footballApiMap.

const COMP_ALIASES: Record<string, string[]> = {
  "UEFA Champions League":  ["champions", "ucl", "liga dos campeões", "champions league", "liga campeoes"],
  "UEFA Europa League":     ["europa league", "uel", "liga europa", "europa"],
  "UEFA Conference League": ["conference", "uecl", "conference league", "liga conferencia"],
  "CONMEBOL Libertadores":  ["libertadores", "copa libertadores"],
  "FA Cup":                 ["fa cup"],
  "Carabao Cup":            ["carabao", "efl cup", "league cup"],
  "Copa del Rey":           ["copa del rey", "copa rei"],
  "Coppa Italia":           ["coppa italia", "copa italia"],
  "DFB-Pokal":              ["dfb-pokal", "dfb pokal", "copa alemanha"],
  "Coupe de France":        ["coupe de france", "copa franca", "copa da franca"],
  "Taça de Portugal":       ["taça de portugal", "taca de portugal", "taça portugal"],
  "KNVB Beker":             ["knvb", "knvb beker", "copa holanda"],
  "Scottish Cup":           ["scottish cup"],
  "Scottish League Cup":    ["scottish league cup"],
  "Copa do Brasil":         ["copa do brasil"],
  "Copa Argentina":         ["copa argentina"],
  "Turkish Cup":            ["turkish cup", "copa turquia"],
  "Croky Cup":              ["croky cup", "copa belgica"],
  "US Open Cup":            ["us open cup", "lamar hunt"],
};

// ── Phase extraction ─────────────────────────────────────────────────────────

/**
 * Extracts the canonical phase name from a free-form tournament string.
 * Returns null when no phase keyword is found.
 *
 * Examples:
 *   "Champions League Oitavas"        → "Oitavas de Final"
 *   "FA Cup Semi Final ida"           → "Semifinal"
 *   "Europa League Final"             → "Final"
 *   "Champions League Fase de Grupos" → "Fase de Grupos"
 */
export function extractPhase(tournament: string): string | null {
  const t = tournament.toLowerCase().trim();

  // Semi must be checked before final to avoid "semifinal" matching "final"
  if (t === "semi" || t === "semifinal" || t === "semi-final" ||
      t.includes("semifinal") || t.includes("semi-final") ||
      (t.includes("semi") && t.includes("final"))) {
    return "Semifinal";
  }

  // Oitavas
  if (t.includes("oitav") || t.includes("round of 16") || t.includes("r16") ||
      t.includes("last 16") || t.includes("16 avos") || t.includes("16avos") ||
      t.includes("round 16") || t.includes("eighth")) {
    return "Oitavas de Final";
  }

  // Quartas
  if (t.includes("quart") || t.includes("quarter")) {
    return "Quartas de Final";
  }

  // Final (but NOT semi, quartas, oitavas — already handled above)
  if (t === "final" || t.includes("final")) {
    return "Final";
  }

  // Groups / league phase (Europa League "Fase de Liga", Champions League groups, etc.)
  if (t.includes("grupo") || t.includes("group") ||
      t.includes("fase de grup") || t.includes("fase grup") ||
      t.includes("fase group") || t.includes("fase de liga") ||
      t.includes("liga phase") || t.includes("league phase")) {
    return "Fase de Grupos";
  }

  // Playoff / qualifying
  if (t.includes("playoff") || t.includes("play-off") ||
      t.includes("play off") || t.includes("qualifying") ||
      t.includes("classif") || t.includes("qualif")) {
    return "Playoff de Acesso";
  }

  return null;
}

// ── Leg detection ────────────────────────────────────────────────────────────

export type Leg = "ida" | "volta" | "single";

/**
 * Detects whether a match is the first leg ("ida"), second leg ("volta"),
 * or a single-leg fixture.
 */
export function detectLeg(tournament: string): Leg {
  const t = normText(tournament);

  const idaPatterns  = [" ida", "first leg", "1st leg", "jogo 1", "leg 1", " andata", "primeira mao", "primeira mão"];
  const voltaPatterns = [" volta", "second leg", "2nd leg", "jogo 2", "leg 2", " ritorno", "return leg", "segunda mao", "segunda mão"];

  if (idaPatterns.some(p => t.includes(p)))  return "ida";
  if (voltaPatterns.some(p => t.includes(p))) return "volta";
  return "single";
}

// ── Competition matching ─────────────────────────────────────────────────────

/**
 * Finds the best-matching CompetitionStanding for a free-form tournament string.
 * Skips domestic_league entries (those are handled separately by the league filter).
 * Returns null when no match is found.
 */
export function matchTournamentToCompetition(
  tournament: string,
  standings: CompetitionStanding[],
): CompetitionStanding | null {
  const t = normText(tournament);

  let bestMatch: CompetitionStanding | null = null;
  let bestScore = 0;

  for (const s of standings) {
    if (s.type === "domestic_league") continue;

    let score = 0;
    const name = normText(s.name);

    // Direct name inclusion (longer match = better score)
    if (t.includes(name)) score = name.length * 3;

    // Alias matching
    const aliases = COMP_ALIASES[s.name] ?? [];
    for (const alias of aliases) {
      if (t.includes(normText(alias))) {
        score = Math.max(score, alias.length * 2);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = s;
    }
  }

  return bestScore >= 4 ? bestMatch : null; // minimum score to avoid false positives
}

// ── Match result helpers ─────────────────────────────────────────────────────

function matchWon(match: MatchRecord): boolean {
  if (match.penaltyShootout) {
    return match.penaltyShootout.myScore > match.penaltyShootout.opponentScore;
  }
  return match.myScore > match.opponentScore;
}

function matchLost(match: MatchRecord): boolean {
  if (match.penaltyShootout) {
    return match.penaltyShootout.myScore < match.penaltyShootout.opponentScore;
  }
  return match.myScore < match.opponentScore;
}

// ── Ida match lookup ─────────────────────────────────────────────────────────

function findIdaMatch(
  voltaMatch: MatchRecord,
  allMatches: MatchRecord[],
  comp: CompetitionStanding,
  phase: string,
  standings: CompetitionStanding[],
): MatchRecord | null {
  // Primary: use tieId when both legs were explicitly linked during registration
  if (voltaMatch.tieId) {
    const byTieId = allMatches.find(
      m => m.id !== voltaMatch.id && m.tieId === voltaMatch.tieId && m.legType === "first_leg",
    );
    if (byTieId) return byTieId;
  }

  // Fallback: match by leg type + phase + competition (handles older/unlinked matches)
  const candidates = allMatches.filter(m => {
    if (m.id === voltaMatch.id) return false;

    // Use stored legType first, fall back to text detection
    const candidateLeg: Leg =
      m.legType === "first_leg"  ? "ida"    :
      m.legType === "second_leg" ? "volta"  :
      m.legType === "single"     ? "single" :
      detectLeg(m.tournament);
    if (candidateLeg !== "ida") return false;

    // Phase must match — check tournament string first, then stage field
    const candidatePhase = extractPhase(m.tournament) ?? (m.stage ? extractPhase(m.stage) : null);
    if (candidatePhase !== phase) return false;

    const mc = matchTournamentToCompetition(m.tournament, standings);
    return mc?.id === comp.id;
  });

  if (candidates.length > 0) {
    return candidates.sort((a, b) => b.createdAt - a.createdAt)[0];
  }

  // Last resort: find any earlier match for the same competition + phase, regardless of legType.
  // Handles the case where the first leg was registered as "single" (not "first_leg").
  const voltaDate = new Date(voltaMatch.date).getTime();
  const priorSamePhase = allMatches
    .filter(m => {
      if (m.id === voltaMatch.id) return false;
      if (m.legType === "second_leg") return false; // skip other second legs
      if (new Date(m.date).getTime() >= voltaDate) return false; // must predate the volta
      const candidatePhase =
        extractPhase(m.tournament) ??
        (m.stage ? extractPhase(m.stage) : null) ??
        m.stage?.trim() ?? null;
      if (candidatePhase !== phase) return false;
      const mc = matchTournamentToCompetition(m.tournament, standings);
      return mc?.id === comp.id;
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return priorSamePhase[0] ?? null;
}

// ── Goals computation ────────────────────────────────────────────────────────

export interface CompGoals {
  goalsFor: number;
  goalsAgainst: number;
  matchCount: number;
}

/**
 * Computes goals for/against for a competition from all season matches.
 * For domestic_league: matches by exact tournament name.
 * For cups/european: matches by fuzzy tournament → competition.
 */
export function computeGoalsForCompetition(
  comp: CompetitionStanding,
  allMatches: MatchRecord[],
  standings: CompetitionStanding[],
): CompGoals | null {
  const compMatches = allMatches.filter(m => {
    if (comp.type === "domestic_league") return m.tournament === comp.name;
    const matched = matchTournamentToCompetition(m.tournament, standings);
    return matched?.id === comp.id;
  });

  if (compMatches.length === 0) return null;

  return {
    goalsFor:     compMatches.reduce((sum, m) => sum + m.myScore, 0),
    goalsAgainst: compMatches.reduce((sum, m) => sum + m.opponentScore, 0),
    matchCount:   compMatches.length,
  };
}

// ── Group-stage stats ────────────────────────────────────────────────────────

function computeGroupStats(
  comp: CompetitionStanding,
  allMatches: MatchRecord[],
  standings: CompetitionStanding[],
): { groupWins: number; groupDraws: number; groupLosses: number; groupPoints: number } {
  const groupMatches = allMatches.filter(m => {
    const mc = matchTournamentToCompetition(m.tournament, standings);
    return mc?.id === comp.id && extractPhase(m.tournament) === "Fase de Grupos";
  });

  let gW = 0, gD = 0, gL = 0;
  for (const m of groupMatches) {
    if (m.penaltyShootout) {
      if (m.penaltyShootout.myScore > m.penaltyShootout.opponentScore) gW++;
      else gL++;
    } else if (m.myScore > m.opponentScore) gW++;
    else if (m.myScore === m.opponentScore) gD++;
    else gL++;
  }

  return { groupWins: gW, groupDraws: gD, groupLosses: gL, groupPoints: gW * 3 + gD };
}

// ── Main: process one match ───────────────────────────────────────────────────

/**
 * Processes a newly added match and returns updated standings.
 * Handles: phase detection, advancement/elimination (single-leg and two-leg),
 * penalty shootouts, goals totals, and group-stage W/D/L.
 * Returns null when the match doesn't belong to any tracked cup competition.
 */
export function processMatchForCompetitions(
  match: MatchRecord,
  allMatchesForSeason: MatchRecord[],
  standings: CompetitionStanding[],
): CompetitionStanding[] | null {
  const comp = matchTournamentToCompetition(match.tournament, standings);
  if (!comp) return null;

  // Try to extract canonical phase from tournament string first, then stage field.
  // If neither yields a canonical phase, fall back to using the raw stage value
  // (e.g. "Fase 3", "Fase 1") so the card always shows something meaningful.
  const phaseFromTournament = extractPhase(match.tournament);
  const phaseFromStage      = match.stage ? extractPhase(match.stage) : null;
  const canonicalPhase      = phaseFromTournament ?? phaseFromStage;
  // rawStage: used only when canonical extraction fails, purely for display
  const rawStage = match.stage?.trim() || null;
  const phase = canonicalPhase ?? rawStage;

  // Prefer the explicit legType stored on the match over text-based detection.
  // Text detection is only a fallback for older matches that predate the legType field.
  const leg: Leg =
    match.legType === "first_leg"  ? "ida"    :
    match.legType === "second_leg" ? "volta"  :
    match.legType === "single"     ? "single" :
    detectLeg(match.tournament);

  // Always recalculate goals
  const goals = computeGoalsForCompetition(comp, allMatchesForSeason, standings);

  // Start from current state
  let newPhase    = phase ?? comp.phase ?? undefined;
  let eliminated  = comp.eliminated ?? false;

  const isGroupStage = phase === "Fase de Grupos";
  // Canonical phases (Oitavas, Quartas, Semi, Final, Playoff) enable full knockout logic
  // including phase advancement on win.
  const isCanonicalKnockout = canonicalPhase !== null && !isGroupStage;
  // For single-leg cup matches in raw/non-canonical phases (e.g. "Fase 4" in FA Cup),
  // also apply knockout logic — a loss always eliminates, a win keeps the current phase
  // (the next registered match will update it naturally).
  const isRawCupRound =
    leg === "single" &&
    canonicalPhase === null &&
    phase !== null &&
    comp.type !== "domestic_league" &&
    !isGroupStage;

  if (phase && (isCanonicalKnockout || isRawCupRound)) {
    // ── Knockout logic ────────────────────────────────────────────────

    if (leg === "single") {
      if (matchWon(match)) {
        newPhase   = phase === "Final" ? "Campeão 🏆" : (PHASE_NEXT[phase] ?? phase);
        eliminated = false;
      } else if (matchLost(match)) {
        newPhase   = phase;
        eliminated = true;
      }
      // Draw in single-leg without penalties → leave undecided

    } else if (leg === "volta") {
      const ida = findIdaMatch(match, allMatchesForSeason, comp, phase, standings);

      if (ida) {
        const myAgg  = ida.myScore + match.myScore;
        const oppAgg = ida.opponentScore + match.opponentScore;

        if (myAgg > oppAgg) {
          newPhase   = phase === "Final" ? "Campeão 🏆" : (PHASE_NEXT[phase] ?? phase);
          eliminated = false;
        } else if (myAgg < oppAgg) {
          newPhase   = phase;
          eliminated = true;
        } else {
          // Aggregate level: check penalties on the volta match
          if (match.penaltyShootout) {
            const penWon = match.penaltyShootout.myScore > match.penaltyShootout.opponentScore;
            newPhase   = penWon ? (phase === "Final" ? "Campeão 🏆" : (PHASE_NEXT[phase] ?? phase)) : phase;
            eliminated = !penWon;
          }
          // No penalties yet → leave undecided
        }
      } else {
        // Ida not found yet — just mark the phase
        newPhase   = phase;
        eliminated = false;
      }

    } else {
      // "ida" leg: just record the phase, no result yet
      newPhase   = phase;
      eliminated = false;
    }
  }

  // Build updated entry
  const updated: CompetitionStanding = {
    ...comp,
    ...(newPhase !== undefined ? { phase: newPhase } : {}),
    eliminated,
    ...(goals ? { goalsFor: goals.goalsFor, goalsAgainst: goals.goalsAgainst } : {}),
  };

  // Group-stage stats (European only)
  if (isGroupStage && comp.type === "european") {
    const gs = computeGroupStats(comp, allMatchesForSeason, standings);
    updated.groupWins   = gs.groupWins;
    updated.groupDraws  = gs.groupDraws;
    updated.groupLosses = gs.groupLosses;
    updated.groupPoints = gs.groupPoints;
  }

  return standings.map(s => s.id === comp.id ? updated : s);
}

// ── Reprocess all existing matches (backfill) ────────────────────────────────

/**
 * Replays all matches in chronological order to rebuild phase + goals for every
 * competition. Use on startup to sync competitions that were registered before
 * the match engine was introduced.
 */
export function reprocessAllMatchesForCompetitions(
  allMatches: MatchRecord[],
  standings: CompetitionStanding[],
): CompetitionStanding[] {
  // Sort chronologically so phase progression is correct
  const sorted = [...allMatches].sort((a, b) => {
    const da = new Date(a.date).getTime();
    const db = new Date(b.date).getTime();
    return da !== db ? da - db : a.createdAt - b.createdAt;
  });

  // Reset phase/eliminated/goals so we start fresh
  let current: CompetitionStanding[] = standings.map((s) => ({
    ...s,
    phase: undefined,
    eliminated: false,
    goalsFor: 0,
    goalsAgainst: 0,
    groupWins: 0,
    groupDraws: 0,
    groupLosses: 0,
    groupPoints: 0,
  }));

  for (const match of sorted) {
    const next = processMatchForCompetitions(match, sorted, current);
    if (next) current = next;
  }

  return current;
}

// ── Recalculate all goals (for match-update scenarios) ───────────────────────

/**
 * Recalculates goalsFor / goalsAgainst (and group stats) for every competition
 * from scratch. Does NOT modify phase or eliminated status.
 * Use this when an existing match is edited.
 */
export function recalculateAllCompetitionGoals(
  allMatches: MatchRecord[],
  standings: CompetitionStanding[],
): CompetitionStanding[] {
  return standings.map(s => {
    const goals = computeGoalsForCompetition(s, allMatches, standings);
    const entry: CompetitionStanding = {
      ...s,
      ...(goals ? { goalsFor: goals.goalsFor, goalsAgainst: goals.goalsAgainst } : {}),
    };

    // Refresh group stats for European competitions currently in groups
    if (s.type === "european" && s.phase === "Fase de Grupos") {
      const gs = computeGroupStats(s, allMatches, standings);
      entry.groupWins   = gs.groupWins;
      entry.groupDraws  = gs.groupDraws;
      entry.groupLosses = gs.groupLosses;
      entry.groupPoints = gs.groupPoints;
    }

    return entry;
  });
}
