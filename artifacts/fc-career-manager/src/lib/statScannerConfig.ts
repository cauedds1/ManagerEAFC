import type { PlayerMatchStats } from "@/types/match";

export type ScanTab = "posse" | "finalizacoes" | "passes" | "defesa" | "gl";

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
  {
    id: "posse",
    label: "Posse de Bola",
    icon: "🏃",
    multiColumn: false,
    fields: [
      { key: "possession",             label: "Posse de bola",          isPct: true },
      { key: "dribbles",               label: "Conduções" },
      { key: "dribblesShort",          label: "Conduções curtas" },
      { key: "dribblesShortPct",       label: "% Conduções curtas",     isPct: true },
      { key: "distanceDribbled",       label: "Dist. conduzida (km)",   isDecimal: true },
      { key: "tacklesLost",            label: "Faltas sofridas na condução" },
      { key: "cornersWon",             label: "Escanteios conquistados" },
      { key: "foulsSuffered",          label: "Faltas sofridas" },
      { key: "penaltiesSuffered",      label: "Pênaltis sofridos" },
      { key: "dribbleAssists",         label: "Assistências de condução" },
      { key: "conductionNormalPct",    label: "% Condução normal",      isPct: true },
      { key: "conductionProtectedPct", label: "% Condução protegida",   isPct: true },
      { key: "conductionLateralPct",   label: "% Condução lateral",     isPct: true },
      { key: "conductionAgilePct",     label: "% Condução ágil",        isPct: true },
      { key: "lineBreaks",             label: "Linhas quebradas" },
    ],
  },
  {
    id: "finalizacoes",
    label: "Finalizações",
    icon: "⚽",
    multiColumn: false,
    fields: [
      { key: "shots",               label: "Finalizações" },
      { key: "goalsNoPenalty",      label: "Gols (sem pênalti)" },
      { key: "xGNoPenalty",         label: "xG (sem pênalti)",     isDecimal: true },
      { key: "shotsCut",            label: "Cortes" },
      { key: "shotsErradas",        label: "Finalizações erradas" },
      { key: "shotsBlocked",        label: "Finalizações bloqueadas" },
      { key: "freeKickGoals",       label: "Gols de falta" },
      { key: "penaltyGoalsScored",  label: "Gols de pênalti" },
      { key: "penaltyShootoutGoals",label: "Gols na disputa de pênaltis" },
      { key: "shotAssists",         label: "Assistências de finalização" },
      { key: "shotTypeNormal",      label: "Finalizações normais" },
      { key: "shotTypeColocada",    label: "Finalizações colocadas" },
      { key: "shotTypeHeader",      label: "Cabeçadas" },
    ],
  },
  {
    id: "passes",
    label: "Passes",
    icon: "🎯",
    multiColumn: false,
    fields: [
      { key: "passes",                       label: "Passes" },
      { key: "passAccuracy",                 label: "% Precisão de passes",       isPct: true },
      { key: "keyPasses",                    label: "Passes-chave" },
      { key: "expectedAssists",              label: "xA (assistências esperadas)", isDecimal: true },
      { key: "preAssists",                   label: "Pré-assistências" },
      { key: "passesWithDribbles",           label: "Passes com dribles" },
      { key: "shortPasses",                  label: "Passes curtos" },
      { key: "interceptedPasses",            label: "Passes interceptados" },
      { key: "forwardPasses",                label: "Passes em profundidade" },
      { key: "crossAttempts",                label: "Tentativas de cruzamento" },
      { key: "successfulCrosses",            label: "Cruzamentos certos" },
      { key: "blockedCrosses",               label: "Cruzamentos bloqueados" },
      { key: "crossAccuracyPct",             label: "% Precisão de cruzamentos",  isPct: true },
      { key: "passesUnderPressure",          label: "Passes sob pressão" },
      { key: "accuratePassesUnderPressure",  label: "Passes certos sob pressão" },
    ],
  },
  {
    id: "defesa",
    label: "Defesa",
    icon: "🛡️",
    multiColumn: false,
    fields: [
      { key: "ballRecoveries",        label: "Recuperações de bola" },
      { key: "ballLosses",            label: "Perdas de bola" },
      { key: "standingTackles",       label: "Disputas em pé" },
      { key: "standingTacklesWon",    label: "Disputas em pé ganhas" },
      { key: "standingTackleWonPct",  label: "% Disputas em pé ganhas",    isPct: true },
      { key: "slidingTackles",        label: "Disputas no chão" },
      { key: "successfulSlidingTackles", label: "Disputas no chão ganhas" },
      { key: "interceptions",         label: "Interceptações" },
      { key: "clearances",            label: "Cortes de cabeça / afastamentos" },
      { key: "defensiveBlocks",       label: "Bloqueios defensivos" },
      { key: "forcedOffsides",        label: "Impedimentos forçados" },
      { key: "attackDuels",           label: "Disputas ofensivas" },
      { key: "attackDuelsWon",        label: "Disputas ofensivas ganhas" },
      { key: "attackDuelWonPct",      label: "% Disputas ofensivas ganhas", isPct: true },
      { key: "defenseDuels",          label: "Disputas defensivas" },
      { key: "defenseDuelsWon",       label: "Disputas defensivas ganhas" },
      { key: "defenseDuelWonPct",     label: "% Disputas defensivas ganhas",isPct: true },
    ],
  },
  {
    id: "gl",
    label: "Goleiro",
    icon: "🧤",
    multiColumn: false,
    gkOnly: true,
    fields: [
      { key: "shotsFaced",                   label: "Finalizações sofridas" },
      { key: "accurateSaves",                label: "Defesas" },
      { key: "goalsConceded",                label: "Gols sofridos" },
      { key: "saveRatePct",                  label: "% Defesas",                  isPct: true },
      { key: "punchSaves",                   label: "Defesas com soco" },
      { key: "rushSaves",                    label: "Defesas avançadas" },
      { key: "penaltyGoalsConceded",         label: "Gols de pênalti sofridos" },
      { key: "penaltyShootoutSaves",         label: "Defesas na disputa de pên." },
      { key: "penaltyShootoutGoalsConceded", label: "Gols na disputa de pên." },
      { key: "punchClearances",              label: "Socos afastamentos" },
      { key: "crossesCaught",               label: "Cruzamentos pegados" },
      { key: "savedTypeNormal",             label: "Defesas normais" },
      { key: "savedTypeColocada",           label: "Defesas colocadas" },
      { key: "savedTypeHeader",             label: "Defesas de cabeçada" },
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

export function parseOcrText(
  rawText: string,
  tab: TabConfig,
): Partial<PlayerMatchStats> {
  const result: Partial<PlayerMatchStats> = {};

  // Extract all lines that contain at least one number
  const lines = rawText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /\d/.test(l));

  tab.fields.forEach((field, idx) => {
    const line = lines[idx];
    if (!line) return;

    // Extract numbers from the line
    const nums = line.match(/[\d][0-9,.]*/g) ?? [];
    if (nums.length === 0) return;

    // Take first number (player value)
    const rawVal = nums[0] ?? "";
    const val = normalizeOcrNumber(rawVal);
    if (val === null) return;

    // Enforce percentage bounds
    const clamped = field.isPct ? Math.min(100, Math.max(0, val)) : val;

    (result as Record<string, unknown>)[field.key] = clamped;
  });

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
