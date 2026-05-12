import type { PlayerMatchStats } from "@/types/match";

export type ScanTab = "resumo" | "posse" | "finalizacoes" | "passes" | "defesa" | "gl";

export interface FieldDef {
  key: keyof PlayerMatchStats;
  label: string;
  isDecimal?: boolean;
  isPct?: boolean;
}

export interface TabConfig {
  id: ScanTab;
  label: string;
  icon: string;
  multiColumn: boolean;
  fields: FieldDef[];
  gkOnly?: boolean;
}

export const SCAN_TABS: TabConfig[] = [
  // ── Resumo ─────────────────────────────────────────────────────────────────
  {
    id: "resumo",
    label: "Resumo",
    icon: "📊",
    multiColumn: false,
    fields: [
      { key: "assists",            label: "Assistências" },
      { key: "shots",              label: "Finalizações" },
      { key: "shotsOnTargetPct",   label: "Precisão nas finalizações (%)", isPct: true },
      { key: "passes",             label: "Passes" },
      { key: "passAccuracy",       label: "Precisão no passes (%)",         isPct: true },
      { key: "dribbles",           label: "Dribles" },
      { key: "dribblesShortPct",   label: "Taxa de dribles certos (%)",     isPct: true },
      { key: "dividasTotal",       label: "Divididas" },
      { key: "dividasTotalWonPct", label: "Taxa de divididas ganhas (%)",   isPct: true },
      { key: "offsides",           label: "Impedimentos" },
      { key: "foulsCommitted",     label: "Faltas cometidas" },
      { key: "foulsSuffered",      label: "Faltas sofridas" },
      { key: "ballLosses",         label: "Perdas de posse de bola" },
      { key: "minutesPlayed",      label: "Minutos jogados" },
      { key: "distanceDribbled",   label: "Distância conduzida (km)",       isDecimal: true },
    ],
  },

  // ── Posse de Bola ──────────────────────────────────────────────────────────
  {
    id: "posse",
    label: "Posse de Bola",
    icon: "🏃",
    multiColumn: false,
    fields: [
      { key: "possession",             label: "Posse de bola (%)",          isPct: true },
      { key: "dribbles",               label: "Dribles" },
      { key: "dribblesShort",          label: "Dribles completos" },
      { key: "dribblesShortPct",       label: "Taxa de dribles certos (%)", isPct: true },
      { key: "distanceDribbled",       label: "Distância conduzida (km)",   isDecimal: true },
      { key: "tacklesLost",            label: "Divididas perdidas" },
      { key: "cornersWon",             label: "Escanteios conquistados" },
      { key: "foulsSuffered",          label: "Faltas sofridas" },
      { key: "penaltiesSuffered",      label: "Pênaltis sofridos" },
      { key: "dribbleAssists",         label: "Assistências de dribles" },
      { key: "conductionNormalPct",    label: "Condução normal (%)",        isPct: true },
      { key: "conductionProtectedPct", label: "Condução com proteção (%)",  isPct: true },
      { key: "conductionLateralPct",   label: "Condução lateral (%)",       isPct: true },
      { key: "conductionAgilePct",     label: "Condução agilidade (%)",     isPct: true },
    ],
  },

  // ── Finalizações ───────────────────────────────────────────────────────────
  {
    id: "finalizacoes",
    label: "Finalizações",
    icon: "⚽",
    multiColumn: false,
    fields: [
      { key: "goalsNoPenalty",    label: "Gols (sem pênalti)" },
      { key: "xGNoPenalty",       label: "Gols esperados (sem pênalti)",  isDecimal: true },
      { key: "shots",             label: "Finalizações" },
      { key: "shotsOnTarget",     label: "Certas" },
      { key: "shotsErradas",      label: "Erradas" },
      { key: "shotsBlocked",      label: "Bloqueadas" },
      { key: "shotsOnTargetPct",  label: "Precisão (%)",                  isPct: true },
      { key: "freeKickGoals",     label: "Gols de falta" },
      { key: "penaltyGoalsScored",label: "Gols de pênalti" },
      { key: "shotAssists",       label: "Assistências de finalizações" },
      { key: "shotTypeNormal",    label: "Normal" },
      { key: "shotTypeColocada",  label: "Colocada" },
      { key: "shotTypeHeader",    label: "Cabeçada" },
    ],
  },

  // ── Passes ─────────────────────────────────────────────────────────────────
  {
    id: "passes",
    label: "Passes",
    icon: "🎯",
    multiColumn: false,
    fields: [
      { key: "assists",                      label: "Assistências" },
      { key: "expectedAssists",              label: "Assistências esperadas",         isDecimal: true },
      { key: "preAssists",                   label: "Pré-assistências" },
      { key: "keyPasses",                    label: "Passes importantes" },
      { key: "passesWithDribbles",           label: "Superações com passes" },
      { key: "passes",                       label: "Passes" },
      { key: "shortPasses",                  label: "Certos" },
      { key: "interceptedPasses",            label: "Interceptados" },
      { key: "passAccuracy",                 label: "Precisão no passe (%)",          isPct: true },
      { key: "forwardPasses",                label: "Para impedimento" },
      { key: "crossAttempts",                label: "Tentativas de cruzamento" },
      { key: "successfulCrosses",            label: "Cruzamentos certos" },
      { key: "blockedCrosses",               label: "Cruzamentos bloqueados" },
      { key: "crossAccuracyPct",             label: "Precisão de cruzamentos certos (%)", isPct: true },
      { key: "passesUnderPressure",          label: "Total de passes sob pressão" },
      { key: "accuratePassesUnderPressure",  label: "Passes certos sob pressão" },
    ],
  },

  // ── Defesa ─────────────────────────────────────────────────────────────────
  {
    id: "defesa",
    label: "Defesa",
    icon: "🛡️",
    multiColumn: false,
    fields: [
      { key: "standingTackles",      label: "Divididas em pé" },
      { key: "standingTacklesWon",   label: "Divididas em pé vencidas" },
      { key: "standingTackleWonPct", label: "Taxa de divididas em pé vencidas (%)", isPct: true },
      { key: "slidingTackles",       label: "Carrinhos" },
      { key: "slidingTackleWonPct",  label: "Taxa de carrinhos certos (%)",         isPct: true },
      { key: "interceptions",        label: "Interceptações" },
      { key: "defensiveBlocks",      label: "Bloqueios" },
      { key: "clearances",           label: "Afastadas" },
      { key: "forcedOffsides",       label: "Impedimentos provocados" },
      { key: "attackDuels",          label: "Disputas no ataque" },
      { key: "attackDuelsWon",       label: "Disputas no ataque vencidas" },
      { key: "attackDuelWonPct",     label: "Taxa de disputas no ataque vencidas (%)",  isPct: true },
      { key: "defenseDuels",         label: "Disputas na defesa" },
      { key: "defenseDuelsWon",      label: "Disputas na defesa vencidas" },
      { key: "defenseDuelWonPct",    label: "Taxa de disputas na defesa vencidas (%)", isPct: true },
    ],
  },

  // ── GL (Goleiro) ───────────────────────────────────────────────────────────
  {
    id: "gl",
    label: "Goleiro",
    icon: "🧤",
    multiColumn: false,
    gkOnly: true,
    fields: [
      { key: "shotsFaced",                   label: "Finalizações contra" },
      { key: "shotsOnTargetFaced",           label: "Finalizações certas" },
      { key: "accurateSaves",                label: "Defesas" },
      { key: "goalsConceded",                label: "Gols sofridos" },
      { key: "saveRatePct",                  label: "Taxa de defesas (%)",              isPct: true },
      { key: "punchSaves",                   label: "Defesas de soco" },
      { key: "rushSaves",                    label: "Defesas em saídas do gol" },
      { key: "penaltiesSaved",               label: "Pênaltis defendidos" },
      { key: "penaltyGoalsConceded",         label: "Gols sofridos de pênalti" },
      { key: "penaltyShootoutSaves",         label: "Defesas na disputa de pênaltis" },
      { key: "penaltyShootoutGoalsConceded", label: "Gols sofridos na disputa de pênalti" },
      { key: "punchClearances",              label: "Afastar de soco" },
      { key: "crossesCaught",               label: "Agarrar cruzamento" },
      { key: "savedTypeNormal",             label: "Normal" },
      { key: "savedTypeColocada",           label: "Colocada" },
      { key: "savedTypeHeader",             label: "Cabeçada" },
    ],
  },
];

export function getTabsForPosition(isGK: boolean): TabConfig[] {
  if (isGK) return SCAN_TABS.filter((t) => t.id === "gl");
  return SCAN_TABS.filter((t) => !t.gkOnly);
}

export function normalizeOcrNumber(raw: string): number | null {
  if (!raw) return null;
  // Normalize PT-BR decimal comma: "11,4" → "11.4", "0,6" → "0.6"
  // But NOT thousands separators like "1.000"
  let s = raw.trim().replace(/[^0-9,.\-]/g, "");
  // If there's a comma between digits, it's a decimal separator
  s = s.replace(/(\d),(\d)/g, "$1.$2");
  // Remove dots that are thousands separators (e.g. "1.000" → "1000")
  s = s.replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2");
  const n = parseFloat(s);
  if (isNaN(n)) return null;
  return n;
}

/**
 * Normalize a string for OCR comparison:
 * lowercase → strip accents → remove punctuation → collapse whitespace.
 */
function normStr(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")   // strip diacritics
    .replace(/[()%:_\-\/]/g, " ")      // strip punctuation
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract the first number from a line (player value, ignoring team average). */
function firstNum(line: string): number | null {
  const m = line.match(/\b(\d[\d,.]*)/);
  return m ? normalizeOcrNumber(m[1]) : null;
}

/**
 * Returns true for "noise" lines that EA FC shows above the stats data:
 *  - Tab rating  → "Nota de condução: 5,8"
 *  - Weight tag  → "Peso: Intenso" (no digits, but guard anyway)
 *  - Section headers that happen to contain digits (e.g. "POSSE (GERAL)")
 */
function isNoiseLine(norm: string): boolean {
  return (
    norm.startsWith("nota ") ||
    norm.startsWith("peso ") ||
    /^[a-z ]+geral$/.test(norm) // all-caps section header like "POSSE (GERAL)"
  );
}

/**
 * Hybrid OCR parser — label matching + positional fallback.
 *
 * PASS 1 — Label matching (primary):
 *   For each FieldDef, search every OCR line for the field label text
 *   (after normalising accents/punctuation). Longer/more-specific labels are
 *   processed first so "Gols sofridos de pênalti" can't be stolen by "Gols
 *   sofridos". Each line can only be claimed once.
 *
 * PASS 2 — Positional fallback (secondary):
 *   Any field NOT found in pass 1 is re-tried by position. We strip the known
 *   noise lines at the top of the screen (rating, weight, section headers) from
 *   the unclaimed data lines, then map each still-unmatched field to the line
 *   at the same relative index it would occupy in a clean read.
 *
 * Both passes read only the FIRST number on a matched line so that the team
 * average (shown as a second number by EA FC) is always ignored.
 */
export function parseOcrText(
  rawText: string,
  tab: TabConfig,
): Partial<PlayerMatchStats> {
  const result: Partial<PlayerMatchStats> = {};

  const ocrLines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => ({ original: l, norm: normStr(l), claimed: false }));

  // ── PASS 1: label matching ──────────────────────────────────────────────────

  // Process longest labels first so more-specific fields claim their lines first
  const sortedFields = [...tab.fields].sort((a, b) => b.label.length - a.label.length);

  for (const field of sortedFields) {
    const needle = normStr(field.label);
    const needleWords = needle.split(" ").filter((w) => w.length > 2);

    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < ocrLines.length; i++) {
      const line = ocrLines[i];
      if (line.claimed) continue;
      if (!/\d/.test(line.original)) continue;

      const hay = line.norm;
      let score: number;

      if (hay.includes(needle)) {
        // Exact substring match — shorter line = better (less noise around it)
        score = needle.length * 10 - hay.length;
      } else if (needleWords.length > 0) {
        // Word-level similarity — tolerates OCR character substitutions
        const matched = needleWords.filter((w) => hay.includes(w)).length;
        const ratio = matched / needleWords.length;
        if (ratio < 0.75) continue;
        score = matched - 1; // weaker than substring to never override an exact match
      } else {
        continue;
      }

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) continue;

    ocrLines[bestIdx].claimed = true;
    const val = firstNum(ocrLines[bestIdx].original);
    if (val === null) continue;

    const clamped = field.isPct ? Math.min(100, Math.max(0, val)) : val;
    (result as Record<string, unknown>)[field.key] = clamped;
  }

  // ── PASS 2: positional fallback ─────────────────────────────────────────────
  // Fields not resolved by label matching are retried by their original position
  // in the config order, mapped against the unclaimed data lines after stripping
  // known noise (rating / weight / section-header lines).

  const unmatchedFields = tab.fields.filter(
    (f) => (result as Record<string, unknown>)[f.key] === undefined,
  );

  if (unmatchedFields.length > 0) {
    const dataLines = ocrLines.filter(
      (l) => !l.claimed && /\d/.test(l.original) && !isNoiseLine(l.norm),
    );

    // Map each unmatched field to the data line at the same relative index
    unmatchedFields.forEach((field, relIdx) => {
      const line = dataLines[relIdx];
      if (!line) return;

      const val = firstNum(line.original);
      if (val === null) return;

      line.claimed = true;
      const clamped = field.isPct ? Math.min(100, Math.max(0, val)) : val;
      (result as Record<string, unknown>)[field.key] = clamped;
    });
  }

  return result;
}

/**
 * Counts how many field labels from the tab config are recognizable in the raw OCR text.
 * Used as a quality gate for auto-scan: random text (paper, walls, etc.) won't contain
 * EA FC stat labels, so this filters out false positives.
 */
export function countLabelMatches(rawText: string, tab: TabConfig): number {
  const haystack = rawText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[()%:_\-\/]/g, " ")
    .replace(/\s+/g, " ");

  return tab.fields.filter((f) => {
    const needle = f.label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[()%:_\-\/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const words = needle.split(" ").filter((w) => w.length > 2);
    if (words.length === 0) return false;
    const matched = words.filter((w) => haystack.includes(w)).length;
    return matched / words.length >= 0.75;
  }).length;
}

export interface ResumoOcrResult {
  rating?: number;
  distance?: number;
}

export function parseResumoOcr(rawText: string): ResumoOcrResult {
  const result: ResumoOcrResult = {};
  const lines = rawText.split("\n").map((l) => l.trim()).filter((l) => /\d/.test(l));

  for (const line of lines) {
    const lower = line.toLowerCase();
    // "Nota total" or first decimal number on the summary screen
    if (lower.includes("nota") || lower.includes("total")) {
      const match = line.match(/(\d+[,.]?\d*)/);
      if (match?.[1]) {
        const val = normalizeOcrNumber(match[1]);
        if (val !== null && val >= 1 && val <= 10) {
          result.rating = val;
        }
      }
    }
    if (lower.includes("dist") || lower.includes("km")) {
      const nums = line.match(/[\d][0-9,.]+/g) ?? [];
      const first = nums[0];
      if (first) {
        const val = normalizeOcrNumber(first);
        if (val !== null) result.distance = val;
      }
    }
  }

  return result;
}
