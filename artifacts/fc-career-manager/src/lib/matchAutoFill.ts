import type { MatchRecord } from "@/types/match";

const EUROPEAN_LEAGUE_PHASE_CUPS = [
  'champions league', 'uefa champions league', 'ucl',
  'liga dos campeoes', 'liga dos campeões', 'liga campeoes', 'liga campeões',
  'europa league', 'uefa europa league', 'uel',
  'conference league', 'uefa conference league', 'uecl',
  'liga conferencia', 'liga conferência', 'liga conferencia europa',
];

const CLASSIC_GROUP_STAGE_CUPS = [
  'copa libertadores', 'libertadores',
  'copa sudamericana', 'sudamericana',
  'copa do brasil',
  'copa africa', 'afcon',
  'afc champions league', 'afc champions',
];

const EUROPEAN_LEAGUE_PHASE_MAX_ROUNDS = 8;
const CLASSIC_GROUP_STAGE_MAX_ROUNDS = 6;

const EUROPEAN_KNOCKOUT_ORDER = ['playoffs', 'oitavas', 'quartas', 'semi', 'final'] as const;
const STANDARD_KNOCKOUT_ORDER = ['oitavas', 'quartas', 'semi', 'final'] as const;

type EuropeanKnockout = typeof EUROPEAN_KNOCKOUT_ORDER[number];
type StandardKnockout = typeof STANDARD_KNOCKOUT_ORDER[number];

const EUROPEAN_KNOCKOUT_DISPLAY: Record<EuropeanKnockout, string> = {
  playoffs: 'Playoffs',
  oitavas: 'Oitavas',
  quartas: 'Quartas',
  semi: 'Semi',
  final: 'Final',
};

const STANDARD_KNOCKOUT_DISPLAY: Record<StandardKnockout, string> = {
  oitavas: 'Oitavas',
  quartas: 'Quartas',
  semi: 'Semi',
  final: 'Final',
};

function normalizeEuropeanKnockout(stage: string): EuropeanKnockout | null {
  const s = stage.toLowerCase().trim();
  if (s.includes('playoff') || s.includes('play-off') || s === 'playoff') return 'playoffs';
  if (s.includes('oitava') || s.includes('round of 16') || s === '16') return 'oitavas';
  if (s.includes('quart') || s === 'quartas') return 'quartas';
  if (s.includes('semi') && !s.includes('final')) return 'semi';
  if (s === 'final' || (s.includes('final') && !s.includes('semi') && !s.includes('quart') && !s.includes('oitava') && !s.includes('playoff'))) return 'final';
  return null;
}

function normalizeStandardKnockout(stage: string): StandardKnockout | null {
  const s = stage.toLowerCase().trim();
  if (s.includes('oitava') || s.includes('round of 16') || s === '16') return 'oitavas';
  if (s.includes('quart') || s === 'quartas') return 'quartas';
  if (s.includes('semi') && !s.includes('final')) return 'semi';
  if (s === 'final' || (s.includes('final') && !s.includes('semi') && !s.includes('quart') && !s.includes('oitava'))) return 'final';
  return null;
}

function isRoundStage(stage: string): boolean {
  return /^(rodada|round|jornada|matchday|gameweek|md|gw|jogo|giornata|journée|spieltag)\s*\d+$/i.test(stage.trim());
}

function isLeaguePhaseStage(stage: string): boolean {
  return /^(fase de liga|fase\s+de\s+liga|league\s+phase|fase\s+liga|fl)\s*[-–]?\s*\d+$/i.test(stage.trim()) ||
    /^(md|jornada|matchday)\s*\d+\s*[-–]?\s*(fase de liga|league phase)?$/i.test(stage.trim());
}

function extractRoundNumber(stage: string): number | null {
  const m = stage.match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

function isEuropeanLeaguePhaseCup(tournament: string): boolean {
  const t = tournament.toLowerCase().trim();
  return EUROPEAN_LEAGUE_PHASE_CUPS.some((cup) => t.includes(cup));
}

function isClassicGroupStageCup(tournament: string): boolean {
  const t = tournament.toLowerCase().trim();
  return CLASSIC_GROUP_STAGE_CUPS.some((cup) => t.includes(cup));
}

function nextEuropeanKnockout(phase: EuropeanKnockout): string | null {
  const idx = EUROPEAN_KNOCKOUT_ORDER.indexOf(phase);
  if (idx < 0 || idx >= EUROPEAN_KNOCKOUT_ORDER.length - 1) return null;
  return EUROPEAN_KNOCKOUT_DISPLAY[EUROPEAN_KNOCKOUT_ORDER[idx + 1]];
}

function nextStandardKnockout(phase: StandardKnockout): string | null {
  const idx = STANDARD_KNOCKOUT_ORDER.indexOf(phase);
  if (idx < 0 || idx >= STANDARD_KNOCKOUT_ORDER.length - 1) return null;
  return STANDARD_KNOCKOUT_DISPLAY[STANDARD_KNOCKOUT_ORDER[idx + 1]];
}

export interface TwoLeggedContext {
  isSecondLeg: true;
  firstLeg: MatchRecord;
  tieId: string;
}

export interface AutoFillResult {
  stage: string;
  twoLeggedContext: { isSecondLeg: false } | TwoLeggedContext;
}

export function getAutoFillForTournament(
  allMatches: MatchRecord[],
  tournament: string,
): AutoFillResult {
  const tournamentNorm = tournament.trim().toLowerCase();
  if (!tournamentNorm) {
    return { stage: 'Rodada 1', twoLeggedContext: { isSecondLeg: false } };
  }

  const tournamentMatches = allMatches
    .filter((m) => m.tournament.trim().toLowerCase() === tournamentNorm)
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  if (tournamentMatches.length === 0) {
    return { stage: 'Rodada 1', twoLeggedContext: { isSecondLeg: false } };
  }

  const lastMatch = tournamentMatches[0];

  if (lastMatch.legType === 'first_leg') {
    return {
      stage: lastMatch.stage,
      twoLeggedContext: {
        isSecondLeg: true,
        firstLeg: lastMatch,
        tieId: lastMatch.tieId ?? `tie_${lastMatch.id}`,
      },
    };
  }

  const lastStage = lastMatch.stage ?? '';

  if (isEuropeanLeaguePhaseCup(tournament)) {
    if (isLeaguePhaseStage(lastStage) || isRoundStage(lastStage)) {
      const num = extractRoundNumber(lastStage);
      if (num !== null) {
        if (num >= EUROPEAN_LEAGUE_PHASE_MAX_ROUNDS) {
          return { stage: 'Playoffs', twoLeggedContext: { isSecondLeg: false } };
        }
        const nextNum = num + 1;
        return { stage: `Fase de Liga - ${nextNum}`, twoLeggedContext: { isSecondLeg: false } };
      }
    }

    const knockout = normalizeEuropeanKnockout(lastStage);
    if (knockout) {
      const next = nextEuropeanKnockout(knockout);
      if (next) return { stage: next, twoLeggedContext: { isSecondLeg: false } };
      return { stage: lastStage, twoLeggedContext: { isSecondLeg: false } };
    }

    return { stage: 'Fase de Liga - 1', twoLeggedContext: { isSecondLeg: false } };
  }

  if (isClassicGroupStageCup(tournament)) {
    if (isRoundStage(lastStage)) {
      const num = extractRoundNumber(lastStage);
      if (num !== null) {
        if (num >= CLASSIC_GROUP_STAGE_MAX_ROUNDS) {
          return { stage: 'Oitavas', twoLeggedContext: { isSecondLeg: false } };
        }
        return { stage: `Rodada ${num + 1}`, twoLeggedContext: { isSecondLeg: false } };
      }
    }

    const knockout = normalizeStandardKnockout(lastStage);
    if (knockout) {
      const next = nextStandardKnockout(knockout);
      if (next) return { stage: next, twoLeggedContext: { isSecondLeg: false } };
      return { stage: lastStage, twoLeggedContext: { isSecondLeg: false } };
    }

    return { stage: 'Rodada 1', twoLeggedContext: { isSecondLeg: false } };
  }

  if (isRoundStage(lastStage)) {
    const num = extractRoundNumber(lastStage);
    if (num !== null) {
      return { stage: `Rodada ${num + 1}`, twoLeggedContext: { isSecondLeg: false } };
    }
  }

  const knockout = normalizeStandardKnockout(lastStage);
  if (knockout) {
    const next = nextStandardKnockout(knockout);
    if (next) return { stage: next, twoLeggedContext: { isSecondLeg: false } };
    return { stage: lastStage, twoLeggedContext: { isSecondLeg: false } };
  }

  return { stage: lastStage, twoLeggedContext: { isSecondLeg: false } };
}

export function computeAggregate(
  firstLeg: Pick<MatchRecord, 'myScore' | 'opponentScore'>,
  secondLeg: Pick<MatchRecord, 'myScore' | 'opponentScore'>,
): { myTotal: number; opponentTotal: number } {
  return {
    myTotal: firstLeg.myScore + secondLeg.myScore,
    opponentTotal: firstLeg.opponentScore + secondLeg.opponentScore,
  };
}

export function getMatchAggregateInfo(
  match: MatchRecord,
  allMatches: MatchRecord[],
): { myTotal: number; opponentTotal: number } | null {
  if (match.legType !== 'second_leg') return null;

  let firstLeg: MatchRecord | undefined;

  if (match.tieId) {
    // Try 1: exact tieId match — both legs explicitly share the same tieId string
    firstLeg = allMatches.find(
      (m) => m.tieId === match.tieId && m.legType === 'first_leg',
    );

    // Try 2: tieId is 'tie_<firstLegId>' (auto-fill pattern when first leg had no tieId)
    if (!firstLeg && match.tieId.startsWith('tie_')) {
      const impliedId = match.tieId.slice(4); // strip 'tie_' prefix
      firstLeg = allMatches.find(
        (m) => m.id === impliedId && m.legType === 'first_leg',
      );
    }
  }

  // Try 3: competition-scoped fallback — same tournament + opponent + marked as first leg.
  // Covers cases where tieId was not set on the first leg or was randomly generated.
  if (!firstLeg) {
    const tournNorm = match.tournament.trim().toLowerCase();
    const oppNorm   = match.opponent.trim().toLowerCase();
    const candidates = allMatches.filter(
      (m) =>
        m.id !== match.id &&
        m.legType === 'first_leg' &&
        m.tournament.trim().toLowerCase() === tournNorm &&
        m.opponent.trim().toLowerCase() === oppNorm,
    );
    if (candidates.length > 0) {
      // Prefer the most-recent first_leg that was created before this second leg
      firstLeg =
        candidates
          .filter((m) => m.createdAt <= match.createdAt)
          .sort((a, b) => b.createdAt - a.createdAt)[0] ??
        candidates.sort((a, b) => b.createdAt - a.createdAt)[0];
    }
  }

  if (!firstLeg) return null;
  return computeAggregate(firstLeg, match);
}

export function getAggregateResult(agg: { myTotal: number; opponentTotal: number }): 'vitoria' | 'derrota' | 'empate' {
  if (agg.myTotal > agg.opponentTotal) return 'vitoria';
  if (agg.myTotal < agg.opponentTotal) return 'derrota';
  return 'empate';
}
