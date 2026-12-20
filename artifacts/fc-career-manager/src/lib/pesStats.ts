import type { Lang } from "@/lib/i18n";
import type { PlayerMatchStats } from "@/types/match";

/**
 * Everything PES records about a player in a match, and nothing else.
 *
 * In PES mode the screens show this catalogue instead of EA FC's: PES has no
 * key passes, xG, duels or conduction types, and a field the game never
 * prints would sit empty forever. The keys are the ones the capture stores
 * (see the server's captureToMatch), so a captured match fills these exactly.
 *
 * Source: the "Registro individual de jogo" screen — the stat line of the
 * highlighted player, plus the two goalkeeper rows.
 */

export type PesGroup = "attack" | "passing" | "defense" | "physical" | "discipline" | "keeper";

/** How a field adds up over a season. */
export type PesAgg =
  | "sum"           // counts: goals, shots, tackles…
  | "avg"           // per-match measures: average speed
  | "weightedPct";  // a % that must be weighted by its base (pass accuracy by passes)

export interface PesField {
  key: keyof PlayerMatchStats;
  group: PesGroup;
  agg: PesAgg;
  /** For weightedPct: the count the percentage is a share of. */
  base?: keyof PlayerMatchStats;
  decimals?: number;
  suffix?: string;
  label: Record<Lang, string>;
}

const L = (pt: string, en: string, de: string, es: string): Record<Lang, string> =>
  ({ pt, en, de, es } as Record<Lang, string>);

export const PES_FIELDS: PesField[] = [
  // Attack
  { key: "goalsTotal",         group: "attack",     agg: "sum", label: L("Gols", "Goals", "Tore", "Goles") },
  { key: "penaltyGoalsScored", group: "attack",     agg: "sum", label: L("Gols de pênalti", "Penalty goals", "Elfmetertore", "Goles de penalti") },
  { key: "freeKickGoals",      group: "attack",     agg: "sum", label: L("Gols de falta", "Free-kick goals", "Freistoßtore", "Goles de falta") },
  { key: "assists",            group: "attack",     agg: "sum", label: L("Assistências", "Assists", "Vorlagen", "Asistencias") },
  { key: "shots",              group: "attack",     agg: "sum", label: L("Chutes", "Shots", "Schüsse", "Tiros") },
  { key: "shotsOnTarget",      group: "attack",     agg: "sum", label: L("Chutes a gol", "Shots on target", "Schüsse aufs Tor", "Tiros a puerta") },
  { key: "crossAttempts",      group: "attack",     agg: "sum", label: L("Cruzamentos", "Crosses", "Flanken", "Centros") },
  { key: "freeKicksTaken",     group: "attack",     agg: "sum", label: L("Cobranças de falta", "Free kicks taken", "Freistöße", "Faltas lanzadas") },
  { key: "cornersTaken",       group: "attack",     agg: "sum", label: L("Escanteios", "Corners taken", "Ecken", "Córners") },
  // Passing
  { key: "passes",             group: "passing",    agg: "sum", label: L("Passes", "Passes", "Pässe", "Pases") },
  { key: "passAccuracy",       group: "passing",    agg: "weightedPct", base: "passes", suffix: "%", label: L("Acerto de passe", "Pass accuracy", "Passquote", "Precisión de pase") },
  { key: "touches",            group: "passing",    agg: "sum", label: L("Toques", "Touches", "Ballkontakte", "Toques") },
  // Defense
  { key: "tackles",            group: "defense",    agg: "sum", label: L("Desarmes", "Tackles", "Tacklings", "Entradas") },
  { key: "tacklesWon",         group: "defense",    agg: "sum", label: L("Desarmes certos", "Tackles won", "Gewonnene Tacklings", "Entradas ganadas") },
  { key: "interceptions",      group: "defense",    agg: "sum", label: L("Interceptações", "Interceptions", "Abgefangene Bälle", "Intercepciones") },
  { key: "clearances",         group: "defense",    agg: "sum", label: L("Afastamentos", "Clearances", "Klärungen", "Despejes") },
  // Physical
  { key: "distanceDribbled",   group: "physical",   agg: "sum", decimals: 1, label: L("Distância de drible", "Distance dribbled", "Dribbeldistanz", "Distancia en regate") },
  { key: "averageSpeed",       group: "physical",   agg: "avg", decimals: 1, label: L("Velocidade média", "Average speed", "Durchschn. Tempo", "Velocidad media") },
  // Discipline
  { key: "foulsCommitted",     group: "discipline", agg: "sum", label: L("Faltas", "Fouls", "Fouls", "Faltas") },
  { key: "offsides",           group: "discipline", agg: "sum", label: L("Impedimentos", "Offsides", "Abseits", "Fueras de juego") },
  // Goalkeeper
  { key: "shotsFaced",         group: "keeper",     agg: "sum", label: L("Chutes sofridos", "Shots faced", "Schüsse erhalten", "Tiros recibidos") },
  { key: "shotsOnTargetFaced", group: "keeper",     agg: "sum", label: L("Chutes a gol sofridos", "On target faced", "Aufs Tor erhalten", "A puerta recibidos") },
  { key: "saves",              group: "keeper",     agg: "sum", label: L("Defesas", "Saves", "Paraden", "Paradas") },
];

export const PES_GROUP_LABEL: Record<PesGroup, Record<Lang, string>> = {
  attack:     L("Ataque", "Attack", "Angriff", "Ataque"),
  passing:    L("Passes", "Passing", "Passspiel", "Pases"),
  defense:    L("Defesa", "Defense", "Abwehr", "Defensa"),
  physical:   L("Físico", "Physical", "Physis", "Físico"),
  discipline: L("Disciplina", "Discipline", "Disziplin", "Disciplina"),
  keeper:     L("Goleiro", "Goalkeeper", "Torwart", "Portero"),
};

export const PES_GROUPS: PesGroup[] = ["attack", "passing", "defense", "physical", "discipline", "keeper"];

export function pesLabel(f: PesField, lang: Lang): string {
  return f.label[lang] ?? f.label.pt;
}

/**
 * A season's totals over the given per-match stat lines, one value per field,
 * or null where no match recorded it — so the screen can show "—" instead of
 * a 0 the game never said.
 */
export function aggregatePes(lines: (PlayerMatchStats | undefined)[]): Partial<Record<keyof PlayerMatchStats, number>> {
  const out: Partial<Record<keyof PlayerMatchStats, number>> = {};
  for (const f of PES_FIELDS) {
    let sum = 0, n = 0, wSum = 0, wBase = 0;
    for (const ps of lines) {
      const v = ps?.[f.key];
      if (typeof v !== "number" || !isFinite(v)) continue;
      n++;
      sum += v;
      if (f.agg === "weightedPct" && f.base) {
        const b = ps?.[f.base];
        if (typeof b === "number" && b > 0) { wSum += v * b; wBase += b; }
      }
    }
    if (n === 0) continue;
    if (f.agg === "sum") out[f.key] = sum;
    else if (f.agg === "avg") out[f.key] = sum / n;
    else out[f.key] = wBase > 0 ? wSum / wBase : sum / n;
  }
  return out;
}

export function formatPes(f: PesField, v: number | undefined): string {
  if (v == null) return "—";
  const d = f.agg === "weightedPct" ? 0 : (f.decimals ?? 0);
  const s = d > 0 ? v.toFixed(d) : String(Math.round(v));
  return f.suffix ? `${s}${f.suffix}` : s;
}
