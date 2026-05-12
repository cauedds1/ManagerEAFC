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
 * Label-based OCR parser.
 *
 * Instead of relying on field position (fragile when EA FC shows rating/weight
 * lines at the top of each tab), this function matches each FieldDef by
 * searching for its label text in the OCR output.
 *
 * Algorithm:
 *  1. Normalize every OCR line and every field label (remove accents/punctuation).
 *  2. Sort fields longest-label-first so specific labels (e.g. "Gols sofridos de
 *     pênalti") claim their lines before shorter ones (e.g. "Gols sofridos").
 *  3. For each field try to find an unclaimed line that contains the label as a
 *     substring; fall back to ≥ 75 % word-level match for OCR typos.
 *  4. Mark matched lines as "claimed" so they can't be reused.
 *  5. Extract the first number on the matched line (= player value; EA FC also
 *     shows team averages as a second number on the same line — we ignore it).
 */
export function parseOcrText(
  rawText: string,
  tab: TabConfig,
): Partial<PlayerMatchStats> {
  const result: Partial<PlayerMatchStats> = {};

  // Build list of OCR lines (keep all, even without numbers, for context)
  const ocrLines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => ({ original: l, norm: normStr(l), claimed: false }));

  // Sort fields: longest label first → most specific matched first
  const sortedFields = [...tab.fields].sort((a, b) => b.label.length - a.label.length);

  for (const field of sortedFields) {
    const needle = normStr(field.label);
    const needleWords = needle.split(" ").filter((w) => w.length > 2);

    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < ocrLines.length; i++) {
      const line = ocrLines[i];
      if (line.claimed) continue;
      if (!/\d/.test(line.original)) continue; // must contain a number to be useful

      const hay = line.norm;
      let score: number;

      if (hay.includes(needle)) {
        // Exact substring match — prefer the shorter (more specific) line
        score = needle.length * 10 - hay.length;
      } else if (needleWords.length > 0) {
        // Fallback: word-level similarity (handles OCR character substitutions)
        const matched = needleWords.filter((w) => hay.includes(w)).length;
        const ratio = matched / needleWords.length;
        if (ratio < 0.75) continue; // not enough words matched
        score = matched - 1; // weaker than substring — won't beat a substring match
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

  return result;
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
