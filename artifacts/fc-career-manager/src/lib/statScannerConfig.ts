import type { Lang } from "@/lib/i18n";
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

// ─── Internal multilingual types ──────────────────────────────────────────────

interface FieldDefI18n {
  key: keyof PlayerMatchStats;
  pt: string;
  en: string;
  de: string;
  isDecimal?: boolean;
  isPct?: boolean;
}

interface TabConfigI18n {
  id: ScanTab;
  pt: string;
  en: string;
  de: string;
  icon: string;
  multiColumn: boolean;
  fields: FieldDefI18n[];
  gkOnly?: boolean;
}

// ─── Multilingual scan tab data ────────────────────────────────────────────────

const SCAN_TABS_I18N: TabConfigI18n[] = [
  // ── Resumo / Summary / Zusammenfassung ─────────────────────────────────────
  // NOTE: "Faltas sofridas" does NOT appear on the Resumo tab —
  // it is replaced by "Posses de bola ganhas" (ballRecoveries).
  {
    id: "resumo",
    pt: "Resumo",
    en: "Summary",
    de: "Zusammenfassung",
    icon: "📊",
    multiColumn: false,
    fields: [
      { key: "goalsTotal",         pt: "Gols",                          en: "Goals",                    de: "Tore" },
      { key: "assists",            pt: "Assistências",                  en: "Assists",                  de: "Torvorlagen" },
      { key: "shots",              pt: "Finalizações",                  en: "Shots",                    de: "Torschüsse" },
      { key: "shotsOnTargetPct",   pt: "Precisão nas finalizações (%)", en: "Shot Accuracy (%)",        de: "Schussgenauigkeit (%)",   isPct: true },
      { key: "passes",             pt: "Passes",                        en: "Passes",                   de: "Pässe" },
      { key: "passAccuracy",       pt: "Precisão nos passes (%)",       en: "Pass Accuracy (%)",        de: "Passgenauigkeit (%)",     isPct: true },
      { key: "dribbles",           pt: "Dribles",                       en: "Dribbles",                 de: "Dribblings" },
      { key: "dribblesShortPct",   pt: "Taxa de dribles certos (%)",    en: "Dribble Success (%)",      de: "Dribbling-Erfolgsrate (%)", isPct: true },
      { key: "dividasTotal",       pt: "Divididas",                     en: "Tackles",                  de: "Zweikämpfe" },
      { key: "dividasTotalWonPct", pt: "Taxa de divididas ganhas (%)",  en: "Tackle Win Rate (%)",      de: "Zweikampfquote (%)",      isPct: true },
      { key: "offsides",           pt: "Impedimentos",                  en: "Offsides",                 de: "Abseits" },
      { key: "foulsCommitted",     pt: "Faltas cometidas",              en: "Fouls Committed",          de: "Begangene Fouls" },
      // "Posses de bola ganhas" appears here in the game (NOT "Faltas sofridas")
      { key: "ballRecoveries",     pt: "Posses de bola ganhas",         en: "Balls Won",                de: "Gewonnene Bälle" },
      { key: "ballLosses",         pt: "Perdas de posse de bola",       en: "Ball Lost",                de: "Ballverluste" },
      { key: "minutesPlayed",      pt: "Minutos jogados",               en: "Minutes Played",           de: "Gespielte Minuten" },
      { key: "distanceDribbled",   pt: "Distância percorrida (km)",     en: "Distance Covered (km)",    de: "Gelaufene Strecke (km)",  isDecimal: true },
    ],
  },

  // ── Posse / Possession / Ballbesitz ────────────────────────────────────────
  {
    id: "posse",
    pt: "Posse de Bola",
    en: "Possession",
    de: "Ballbesitz",
    icon: "🏃",
    multiColumn: false,
    fields: [
      { key: "possession",             pt: "Posse de bola (%)",          en: "Ball Possession (%)",      de: "Ballbesitz (%)",                isPct: true },
      { key: "dribbles",               pt: "Dribles",                    en: "Dribbles",                 de: "Dribblings" },
      { key: "dribblesShort",          pt: "Dribles completos",           en: "Completed Dribbles",       de: "Abgeschlossene Dribblings" },
      { key: "dribblesShortPct",       pt: "Taxa de dribles certos (%)", en: "Dribble Success (%)",      de: "Dribbling-Erfolgsrate (%)",     isPct: true },
      { key: "distanceDribbled",       pt: "Distância conduzindo (km)",  en: "Distance Covered (km)",    de: "Gelaufene Strecke (km)",        isDecimal: true },
      { key: "tacklesLost",            pt: "Divididas perdidas",          en: "Failed Tackles",           de: "Verlorene Zweikämpfe" },
      { key: "cornersWon",             pt: "Escanteios conquistados",     en: "Corners Won",              de: "Gewonnene Ecken" },
      { key: "foulsSuffered",          pt: "Faltas sofridas",             en: "Fouls Won",                de: "Erzielte Fouls" },
      { key: "penaltiesSuffered",      pt: "Pênaltis sofridos",           en: "Penalties Won",            de: "Gewonnene Elfmeter" },
      { key: "dribbleAssists",         pt: "Assistências de dribles",     en: "Dribble Assists",          de: "Dribbling-Torvorlagen" },
      { key: "conductionNormalPct",    pt: "Condução normal (%)",         en: "Normal (%)",               de: "Normal (%)",                    isPct: true },
      { key: "conductionProtectedPct", pt: "Condução com proteção (%)",   en: "Protected (%)",            de: "Mit Körperschutz (%)",          isPct: true },
      { key: "conductionLateralPct",   pt: "Condução lateral (%)",        en: "Lateral (%)",              de: "Lateral (%)",                   isPct: true },
      { key: "conductionAgilePct",     pt: "Condução ágil (%)",           en: "Agile (%)",                de: "Wendig (%)",                    isPct: true },
    ],
  },

  // ── Finalizações / Shooting / Torschüsse ───────────────────────────────────
  {
    id: "finalizacoes",
    pt: "Finalizações",
    en: "Shooting",
    de: "Torschüsse",
    icon: "⚽",
    multiColumn: false,
    fields: [
      { key: "goalsNoPenalty",    pt: "Gols (sem pênalti)",              en: "Goals (excl. Pen)",          de: "Tore (o. Elfm.)" },
      { key: "xGNoPenalty",       pt: "Gols esperados (sem pênalti)",    en: "Exp. Goals (excl. Pen)",     de: "Erwartete Tore (o. Elfm.)",  isDecimal: true },
      { key: "shots",             pt: "Finalizações",                    en: "Shots",                      de: "Torschüsse" },
      { key: "shotsOnTarget",     pt: "Certas",                          en: "On Target",                  de: "Aufs Tor" },
      { key: "shotsErradas",      pt: "Erradas",                         en: "Off Target",                 de: "Daneben" },
      { key: "shotsBlocked",      pt: "Bloqueadas",                      en: "Blocked",                    de: "Geblockt" },
      { key: "shotsOnTargetPct",  pt: "Precisão (%)",                    en: "Accuracy (%)",               de: "Genauigkeit (%)",            isPct: true },
      { key: "freeKickGoals",     pt: "Gols de falta",                   en: "Free Kick Goals",            de: "Freistoßtore" },
      { key: "penaltyGoalsScored",pt: "Gols de pênalti",                 en: "Penalty Goals",              de: "Elfmetertore" },
      { key: "shotAssists",       pt: "Assistências de finalizações",    en: "Shot Assists",               de: "Torschuss-Vorlagen" },
      { key: "shotTypeNormal",    pt: "Normal",                          en: "Normal",                     de: "Normal" },
      { key: "shotTypeColocada",  pt: "Colocada",                        en: "Finesse Shot",               de: "Platzierter Schuss" },
      { key: "shotTypeHeader",    pt: "Cabeçada",                        en: "Header",                     de: "Kopfball" },
    ],
  },

  // ── Passes / Passing / Pässe ───────────────────────────────────────────────
  {
    id: "passes",
    pt: "Passes",
    en: "Passing",
    de: "Pässe",
    icon: "🎯",
    multiColumn: false,
    fields: [
      { key: "assists",                     pt: "Assistências",                          en: "Assists",                      de: "Torvorlagen" },
      { key: "expectedAssists",             pt: "Assistências esperadas",                en: "Expected Assists",             de: "Erwartete Torvorlagen",         isDecimal: true },
      { key: "preAssists",                  pt: "Pré-assistências",                      en: "Pre-Assists",                  de: "Vorvorlagen" },
      { key: "keyPasses",                   pt: "Passes importantes",                    en: "Key Passes",                   de: "Schlüsselpässe" },
      { key: "passesWithDribbles",          pt: "Superações com passes",                 en: "Passes Beating a Man",         de: "Pässe an einem Gegner vorbei" },
      { key: "passes",                      pt: "Passes",                                en: "Passes",                       de: "Pässe" },
      { key: "shortPasses",                 pt: "Certos",                                en: "Accurate",                     de: "Genau" },
      { key: "interceptedPasses",           pt: "Interceptados",                         en: "Intercepted",                  de: "Abgefangen" },
      { key: "passAccuracy",                pt: "Precisão no passe (%)",                 en: "Pass Accuracy (%)",            de: "Passgenauigkeit (%)",           isPct: true },
      { key: "forwardPasses",               pt: "Para impedimento",                      en: "Into Offside",                 de: "Ins Abseits" },
      { key: "crossAttempts",               pt: "Tentativas de cruzamento",              en: "Cross Attempts",               de: "Flankenversuche" },
      { key: "successfulCrosses",           pt: "Cruzamentos certos",                    en: "Accurate Crosses",             de: "Genaue Flanken" },
      { key: "blockedCrosses",              pt: "Cruzamentos bloqueados",                en: "Blocked Crosses",              de: "Geblockte Flanken" },
      { key: "crossAccuracyPct",            pt: "Precisão de cruzamentos certos (%)",    en: "Cross Accuracy (%)",           de: "Flankengenauigkeit (%)",        isPct: true },
      { key: "passesUnderPressure",         pt: "Total de passes sob pressão",           en: "Under Pressure Passes",        de: "Pässe unter Druck" },
      { key: "accuratePassesUnderPressure", pt: "Passes certos sob pressão",             en: "Accurate Under Pressure",      de: "Genaue Pässe unter Druck" },
    ],
  },

  // ── Defesa / Defending / Verteidigung ─────────────────────────────────────
  {
    id: "defesa",
    pt: "Defesa",
    en: "Defending",
    de: "Verteidigung",
    icon: "🛡️",
    multiColumn: false,
    fields: [
      { key: "standingTackles",      pt: "Divididas em pé",                          en: "Standing Tackles",             de: "Stehende Zweikämpfe" },
      { key: "standingTacklesWon",   pt: "Divididas em pé vencidas",                 en: "Standing Tackles Won",         de: "Gew. stehende Zweikämpfe" },
      { key: "standingTackleWonPct", pt: "Taxa de divididas em pé vencidas (%)",     en: "Standing Tackle Win Rate (%)", de: "Erfolgsquote std. ZK (%)",      isPct: true },
      { key: "slidingTackles",       pt: "Carrinhos",                                en: "Sliding Tackles",              de: "Grätsche" },
      { key: "slidingTackleWonPct",  pt: "Taxa de carrinhos certos (%)",             en: "Sliding Tackle Win Rate (%)",  de: "Erfolgsquote Grätsche (%)",     isPct: true },
      { key: "interceptions",        pt: "Interceptações",                           en: "Interceptions",                de: "Abfangaktionen" },
      { key: "defensiveBlocks",      pt: "Bloqueios",                                en: "Defensive Blocks",             de: "Defensivblöcke" },
      { key: "clearances",           pt: "Afastadas",                                en: "Clearances",                   de: "Klärungsaktionen" },
      { key: "forcedOffsides",       pt: "Impedimentos provocados",                  en: "Forced Offsides",              de: "Provozierte Abseits" },
      { key: "attackDuels",          pt: "Disputas no ataque",                       en: "Attacking Duels",              de: "Angriffsduelle" },
      { key: "attackDuelsWon",       pt: "Disputas no ataque vencidas",              en: "Attacking Duels Won",          de: "Gew. Angriffsduelle" },
      { key: "attackDuelWonPct",     pt: "Taxa de disputas no ataque vencidas (%)",  en: "Attacking Duel Win Rate (%)",  de: "Angriffsduell-Quote (%)",       isPct: true },
      { key: "defenseDuels",         pt: "Disputas na defesa",                       en: "Defensive Duels",              de: "Abwehrduelle" },
      { key: "defenseDuelsWon",      pt: "Disputas na defesa vencidas",              en: "Defensive Duels Won",          de: "Gew. Abwehrduelle" },
      { key: "defenseDuelWonPct",    pt: "Taxa de disputas na defesa vencidas (%)",  en: "Defensive Duel Win Rate (%)",  de: "Abwehrduell-Quote (%)",         isPct: true },
    ],
  },

  // ── Goleiro / Goalkeeper / Torwart ─────────────────────────────────────────
  {
    id: "gl",
    pt: "Goleiro",
    en: "Goalkeeper",
    de: "Torwart",
    icon: "🧤",
    multiColumn: false,
    gkOnly: true,
    fields: [
      { key: "shotsFaced",                   pt: "Finalizações contra",                     en: "Shots Against",                   de: "Torschüsse gegen" },
      { key: "shotsOnTargetFaced",           pt: "Finalizações certas",                     en: "Shots on Target Against",         de: "Torschüsse aufs Tor gegen" },
      { key: "accurateSaves",                pt: "Defesas",                                 en: "Saves",                           de: "Paraden" },
      { key: "goalsConceded",                pt: "Gols sofridos",                           en: "Goals Conceded",                  de: "Kassierte Tore" },
      { key: "saveRatePct",                  pt: "Taxa de defesas (%)",                     en: "Save Rate (%)",                   de: "Paraden-Quote (%)",           isPct: true },
      { key: "punchSaves",                   pt: "Defesas de soco",                         en: "Punch Saves",                     de: "Faustabwehren" },
      { key: "rushSaves",                    pt: "Defesas em saídas do gol",                en: "Rush Saves",                      de: "Paraden nach Herauslaufen" },
      { key: "penaltiesSaved",               pt: "Pênaltis defendidos",                     en: "Penalties Saved",                 de: "Gehaltene Elfmeter" },
      { key: "penaltyGoalsConceded",         pt: "Gols sofridos de pênalti",                en: "Penalty Goals Conceded",          de: "Kassierte Elfmetertore" },
      { key: "penaltyShootoutSaves",         pt: "Defesas na disputa de pênaltis",          en: "Pen. Shootout Saves",             de: "Elfmeterschießen-Paraden" },
      { key: "penaltyShootoutGoalsConceded", pt: "Gols sofridos na disputa de pênalti",     en: "Pen. Shootout Goals Conceded",    de: "Kassierte ES-Tore" },
      { key: "punchClearances",              pt: "Afastar de soco",                         en: "Punch Clearances",                de: "Faustklärungen" },
      { key: "crossesCaught",               pt: "Agarrar cruzamento",                      en: "Catches",                         de: "Abgefangene Flanken" },
      { key: "savedTypeNormal",             pt: "Normal",                                   en: "Normal",                          de: "Normal" },
      { key: "savedTypeColocada",           pt: "Colocada",                                 en: "Finesse Shot",                    de: "Platzierter Schuss" },
      { key: "savedTypeHeader",             pt: "Cabeçada",                                 en: "Header",                          de: "Kopfball" },
    ],
  },
];

// ─── Public API ────────────────────────────────────────────────────────────────

function pickLabel(f: { pt: string; en: string; de: string }, lang: Lang): string {
  // No Spanish labels in the config yet — fall back to English (matches
  // PlayerFullStatsDrawer) instead of leaking Portuguese to es users.
  if (lang === "en" || lang === "es") return f.en;
  if (lang === "de") return f.de;
  return f.pt;
}

export function getTabsForLang(isGK: boolean, lang: Lang): TabConfig[] {
  const source = isGK
    ? SCAN_TABS_I18N.filter((t) => t.id === "gl")
    : SCAN_TABS_I18N.filter((t) => !t.gkOnly);

  return source.map((tab) => ({
    id: tab.id,
    label: pickLabel(tab, lang),
    icon: tab.icon,
    multiColumn: tab.multiColumn,
    gkOnly: tab.gkOnly,
    fields: tab.fields.map((f) => ({
      key: f.key,
      label: pickLabel(f, lang),
      isDecimal: f.isDecimal,
      isPct: f.isPct,
    })),
  }));
}

/** Backward-compat alias (PT-BR) */
export function getTabsForPosition(isGK: boolean): TabConfig[] {
  return getTabsForLang(isGK, "pt");
}

// ─── OCR utilities (kept for backward compat) ─────────────────────────────────

export function normalizeOcrNumber(raw: string): number | null {
  if (!raw) return null;
  let s = raw.trim().replace(/[^0-9,.\-]/g, "");
  s = s.replace(/(\d),(\d)/g, "$1.$2");
  s = s.replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2");
  const n = parseFloat(s);
  if (isNaN(n)) return null;
  return n;
}

function normStr(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[()%:_\-\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstNum(line: string): number | null {
  const m = line.match(/\b(\d[\d,.]*)/);
  return m ? normalizeOcrNumber(m[1]) : null;
}

function isNoiseLine(norm: string): boolean {
  return (
    norm.startsWith("nota ") ||
    norm.startsWith("peso ") ||
    /^[a-z ]+geral$/.test(norm)
  );
}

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

  const sortedFields = [...tab.fields].sort((a, b) => b.label.length - a.label.length);

  for (const field of sortedFields) {
    const needle = normStr(field.label);
    const needleWords = needle.split(" ").filter((w) => w.length > 2);
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < ocrLines.length; i++) {
      const line = ocrLines[i];
      if (line.claimed || !/\d/.test(line.original)) continue;
      const hay = line.norm;
      let score: number;
      if (hay.includes(needle)) {
        score = needle.length * 10 - hay.length;
      } else if (needleWords.length > 0) {
        const matched = needleWords.filter((w) => hay.includes(w)).length;
        if (matched / needleWords.length < 0.75) continue;
        score = matched - 1;
      } else { continue; }
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) continue;
    ocrLines[bestIdx].claimed = true;
    const val = firstNum(ocrLines[bestIdx].original);
    if (val === null) continue;
    (result as Record<string, unknown>)[field.key] = field.isPct ? Math.min(100, Math.max(0, val)) : val;
  }

  const unmatchedFields = tab.fields.filter((f) => (result as Record<string, unknown>)[f.key] === undefined);
  if (unmatchedFields.length > 0) {
    const dataLines = ocrLines.filter((l) => !l.claimed && /\d/.test(l.original) && !isNoiseLine(l.norm));
    unmatchedFields.forEach((field, relIdx) => {
      const line = dataLines[relIdx];
      if (!line) return;
      const val = firstNum(line.original);
      if (val === null) return;
      line.claimed = true;
      (result as Record<string, unknown>)[field.key] = field.isPct ? Math.min(100, Math.max(0, val)) : val;
    });
  }
  return result;
}

export function countLabelMatches(rawText: string, tab: TabConfig): number {
  const haystack = rawText.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[()%:_\-\/]/g, " ").replace(/\s+/g, " ");
  return tab.fields.filter((f) => {
    const needle = f.label.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[()%:_\-\/]/g, " ").replace(/\s+/g, " ").trim();
    const words = needle.split(" ").filter((w) => w.length > 2);
    if (words.length === 0) return false;
    return words.filter((w) => haystack.includes(w)).length / words.length >= 0.75;
  }).length;
}

export interface ResumoOcrResult { rating?: number; distance?: number; }

export function parseResumoOcr(rawText: string): ResumoOcrResult {
  const result: ResumoOcrResult = {};
  const lines = rawText.split("\n").map((l) => l.trim()).filter((l) => /\d/.test(l));
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes("nota") || lower.includes("total")) {
      const match = line.match(/(\d+[,.]?\d*)/);
      if (match?.[1]) {
        const val = normalizeOcrNumber(match[1]);
        if (val !== null && val >= 1 && val <= 10) result.rating = val;
      }
    }
    if (lower.includes("dist") || lower.includes("km")) {
      const nums = line.match(/[\d][0-9,.]+/g) ?? [];
      if (nums[0]) { const val = normalizeOcrNumber(nums[0]); if (val !== null) result.distance = val; }
    }
  }
  return result;
}
