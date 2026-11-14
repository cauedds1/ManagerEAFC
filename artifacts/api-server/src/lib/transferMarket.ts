import type { Situation } from "./clubSituation";

/**
 * Picking who a club could realistically sign.
 *
 * The transfer director used to be a prompt: the model was told the club's
 * league and budget and asked to "suggest 4 REAL players". It produced names
 * that sounded right, which is a different thing from names that exist — and
 * the ones that do exist were as likely to be a €60M international offered to a
 * third-division side as anything usable.
 *
 * So the model no longer produces names. This file builds a shortlist out of
 * the player database the product already holds, and the model's job is reduced
 * to choosing from that list and explaining the choice. A name it cannot find
 * in the list is a name it made up, and the route drops it.
 *
 * ── How a club's level is decided ──
 *
 * Not from the division alone. "First division" covers the Premier League and
 * the Moldovan top flight, and banding both the same way is how a modest club
 * ends up being offered a €40M winger. The band is taken from the club's own
 * league as the player data describes it — the overall ratings actually present
 * in that competition — and the division is only the fallback for a league the
 * data does not know.
 */

export interface Candidate {
  sofifaId: number;
  name: string;
  clubName: string;
  leagueName: string;
  overall: number;
  potential: number;
  nationality: string;
  positions: string;
  valueEur: number | null;
  /** Known only for players the squad cache has also seen. */
  age: number | null;
}

export type PositionGroup = "GOL" | "DEF" | "MID" | "ATA";

/**
 * Whether a player's listed positions fall in a group.
 *
 * The same grouping the squad matcher uses, kept identical on purpose: a
 * player the app files under "MID" must be offered as a midfielder, or the
 * suggestion contradicts the squad screen the user is looking at.
 */
export function inPositionGroup(positions: string, group: PositionGroup): boolean {
  const p = (positions || "").toUpperCase();
  if (group === "GOL") return /\bGK\b/.test(p);
  if (group === "DEF") return /\b(CB|LB|RB|LWB|RWB|SW)\b/.test(p);
  if (group === "MID") return /\b(CDM|CM|CAM|LM|RM)\b/.test(p);
  if (group === "ATA") return /\b(ST|CF|LW|RW|LF|RF)\b/.test(p);
  return false;
}

const GROUP_ALIASES: { group: PositionGroup; tokens: string[] }[] = [
  { group: "GOL", tokens: ["gol", "goleiro", "gk", "goalkeeper", "portero", "arquero"] },
  { group: "DEF", tokens: ["def", "zagueiro", "zaga", "defender", "lateral", "cb", "lb", "rb", "lwb", "rwb", "defensa"] },
  { group: "MID", tokens: ["mid", "meia", "meio", "volante", "midfielder", "cm", "cdm", "cam", "lm", "rm", "mediocampista"] },
  { group: "ATA", tokens: ["ata", "atacante", "ponta", "centroavante", "forward", "striker", "winger", "st", "cf", "lw", "rw", "delantero"] },
];

/**
 * Reads a position group out of whatever the caller typed.
 *
 * @returns null when the text names no group. The caller must then ask rather
 *          than search every position at once, which returns a list so broad
 *          that it says nothing.
 */
export function readPositionGroup(text: string | null | undefined): PositionGroup | null {
  const t = (text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (!t) return null;
  for (const { group, tokens } of GROUP_ALIASES) {
    for (const token of tokens) {
      if (t === token || new RegExp(`\\b${token}\\b`).test(t)) return group;
    }
  }
  return null;
}

// ── The band a club can sign in ──────────────────────────────────────────────

export interface Band {
  min: number;
  max: number;
  /** Where the band came from, so the prompt can be honest about it. */
  source: "league" | "division";
}

/**
 * Overall ratings by division, used only when the club's league is not in the
 * player data.
 *
 * Wide and overlapping on purpose: the top of each band is the signing a club
 * at that level dreams about, and a second-division side genuinely can sign
 * someone a first-division club would want.
 */
const DIVISION_BANDS: Record<number, { min: number; max: number }> = {
  1: { min: 68, max: 82 },
  2: { min: 62, max: 74 },
  3: { min: 56, max: 68 },
  4: { min: 50, max: 62 },
};

/**
 * The quality range this club could plausibly recruit in.
 *
 * Anchored on the club's own league when the player data covers it: the median
 * of that competition is what an ordinary signing there looks like, and the
 * band runs from a little below it to a good way above — because a club does
 * sign upwards, just not limitlessly.
 *
 * Standing nudges it. A side top of the table attracts a better player than one
 * in the relegation places, and the same club in March is not the same
 * proposition it was in August.
 *
 * @param leagueMedianOverall the median overall of players in the club's league,
 *        or null when the league could not be matched in the data.
 */
export function targetBand(situation: Situation, leagueMedianOverall: number | null): Band {
  let min: number;
  let max: number;
  let source: Band["source"];

  if (leagueMedianOverall != null && leagueMedianOverall > 0) {
    min = Math.round(leagueMedianOverall) - 4;
    max = Math.round(leagueMedianOverall) + 8;
    source = "league";
  } else {
    const division = situation.division?.division ?? 1;
    const fallback = DIVISION_BANDS[division] ?? DIVISION_BANDS[1];
    min = fallback.min;
    max = fallback.max;
    source = "division";
    // An unrecognised league is not evidence of a big club. Trim the top so an
    // unknown name cannot buy its way into elite players on a default.
    if (situation.division && !situation.division.certain) max -= 4;
  }

  if (situation.standing === "leader" || situation.standing === "title_race") max += 2;
  if (situation.standing === "relegation") max -= 2;

  return { min: Math.max(40, min), max: Math.max(min + 4, max), source };
}

/**
 * The most a club can spend on one player.
 *
 * Not the whole budget: a club that empties its transfer kitty on a single
 * signing has no window left, and a director who suggests that is not being
 * realistic. Three quarters leaves room for the rest of the squad.
 *
 * @returns null when no budget was reported, which means unknown and not
 *          unlimited — the caller keeps the quality band as its only limit
 *          rather than opening the market up.
 */
export function budgetCeiling(remainingTransferBudget: number | null | undefined): number | null {
  if (remainingTransferBudget == null || !(remainingTransferBudget > 0)) return null;
  return Math.round(remainingTransferBudget * 0.75);
}

// ── Building the shortlist ───────────────────────────────────────────────────

export type Profile = "marquee" | "starter" | "value";

export interface Shortlisted extends Candidate {
  profile: Profile;
}

export interface ShortlistOptions {
  group: PositionGroup;
  band: Band;
  ceiling: number | null;
  /** Clubs the user already owns players from — their own squad, never offered. */
  excludeNames?: string[];
  perProfile?: number;
}

function foldName(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Filters the pool to who this club could sign, then sorts it into three
 * recognisable kinds of signing.
 *
 * The three profiles exist because a director who returns four versions of the
 * same player has not helped. They are decided by the data, not asked for in
 * prose: the marquee is the best of what is affordable, the starter is the
 * dependable middle, and the value pick is the one whose potential runs well
 * ahead of what he is now — which is what "promising" actually means in this
 * data, since it holds no ages for most players.
 *
 * A player priced above the ceiling is dropped outright rather than ranked
 * last. A suggestion the club cannot afford is not a cheaper suggestion; it is
 * the thing that made the old director useless.
 */
export function shortlist(pool: Candidate[], opts: ShortlistOptions): Shortlisted[] {
  const { group, band, ceiling } = opts;
  const perProfile = opts.perProfile ?? 2;
  const excluded = new Set((opts.excludeNames ?? []).map(foldName));

  const eligible = pool.filter((c) => {
    if (!inPositionGroup(c.positions, group)) return false;
    if (c.overall < band.min || c.overall > band.max) return false;
    // An unpriced player is kept: the data is incomplete, not the player
    // unaffordable. The prompt says the fee is unknown rather than inventing one.
    if (ceiling != null && c.valueEur != null && c.valueEur > ceiling) return false;
    if (excluded.has(foldName(c.name))) return false;
    return true;
  });

  if (eligible.length === 0) return [];

  const byOverall = [...eligible].sort((a, b) => b.overall - a.overall || (a.valueEur ?? 0) - (b.valueEur ?? 0));
  const taken = new Set<number>();
  const out: Shortlisted[] = [];

  const take = (list: Candidate[], profile: Profile) => {
    for (const c of list) {
      if (out.length >= perProfile * 3) return;
      if (taken.has(c.sofifaId)) continue;
      taken.add(c.sofifaId);
      out.push({ ...c, profile });
      if (out.filter((x) => x.profile === profile).length >= perProfile) return;
    }
  };

  take(byOverall, "marquee");

  // The dependable middle of the band, nearest its centre.
  const centre = (band.min + band.max) / 2;
  const byCentre = [...eligible].sort(
    (a, b) => Math.abs(a.overall - centre) - Math.abs(b.overall - centre) || (a.valueEur ?? 0) - (b.valueEur ?? 0),
  );
  take(byCentre, "starter");

  // Room to grow, cheapest first among those with real headroom.
  const byUpside = eligible
    .filter((c) => c.potential - c.overall >= 5)
    .sort((a, b) => (b.potential - b.overall) - (a.potential - a.overall) || (a.valueEur ?? 0) - (b.valueEur ?? 0));
  take(byUpside, "value");

  // Nothing had headroom: fill the remaining places with the cheapest eligible
  // players rather than returning a short list with no affordable option.
  if (out.length < perProfile * 3) {
    const byPrice = [...eligible].sort((a, b) => (a.valueEur ?? Infinity) - (b.valueEur ?? Infinity));
    take(byPrice, "value");
  }

  return out;
}

const PROFILE_LABELS: Record<Profile, string> = {
  marquee: "contratação de impacto",
  starter: "titular imediato",
  value: "aposta com margem de evolução",
};

function fmtEur(n: number | null): string {
  if (n == null) return "valor não informado";
  if (n >= 1_000_000) return `€${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `€${(n / 1_000).toFixed(0)}k`;
  return `€${n}`;
}

/**
 * Renders the shortlist as the closed list the model must choose from.
 *
 * Every player is numbered. The route asks the model to answer with those
 * numbers, which is what makes an invented name detectable: a number outside
 * the list is nothing, where an invented name looks exactly like a real one.
 */
export function buildShortlistBlock(list: Shortlisted[]): string {
  if (list.length === 0) {
    return "\nNENHUM jogador do banco de dados se encaixa no nível e no orçamento deste clube para essa posição. " +
      "Diga isso ao treinador com franqueza e sugira rever o orçamento ou a posição. NÃO cite nenhum nome.";
  }

  const lines = list.map((p, i) => {
    const age = p.age != null && p.age > 0 ? `, ${p.age} anos` : "";
    const upside = p.potential > p.overall ? ` (pot. ${p.potential})` : "";
    return `${i + 1}. ${p.name} — ${p.clubName} (${p.leagueName})${age} · ${p.positions}` +
      ` · geral ${p.overall}${upside} · ${fmtEur(p.valueEur)} · ${PROFILE_LABELS[p.profile]}`;
  });

  return `\nJOGADORES DISPONÍVEIS (lista fechada — ${list.length} opções):\n${lines.join("\n")}\n` +
    `\nREGRA ABSOLUTA: você só pode citar jogadores desta lista, pelo número e pelo nome exatos. ` +
    `Não invente nomes, não cite jogadores famosos que não estejam na lista, não altere clube, idade ou valor de ninguém. ` +
    `Se nenhum servir para o que o treinador pediu, diga isso — é uma resposta melhor que um nome errado.`;
}

/**
 * Keeps only the picks that are actually on the list.
 *
 * The last line of defence. Everything above makes inventing a name
 * unnecessary; this makes it ineffective.
 *
 * @returns the shortlisted players the model referred to, in the order it gave
 *          them, with anything unrecognised dropped.
 */
export function resolvePicks(
  list: Shortlisted[],
  picks: Array<{ index?: number; name?: string }>,
): Shortlisted[] {
  const byName = new Map(list.map((p) => [foldName(p.name), p]));
  const out: Shortlisted[] = [];
  const seen = new Set<number>();

  for (const pick of picks ?? []) {
    let found: Shortlisted | undefined;

    if (typeof pick.index === "number" && pick.index >= 1 && pick.index <= list.length) {
      found = list[pick.index - 1];
    }
    // The name is checked even when the index resolved: a reply pairing a valid
    // number with a different player's name has drifted, and keeping the number
    // would attach someone else's reasoning to the wrong man.
    if (pick.name) {
      const named = byName.get(foldName(pick.name));
      if (!named) continue;
      if (found && found.sofifaId !== named.sofifaId) continue;
      found = named;
    }

    if (!found || seen.has(found.sofifaId)) continue;
    seen.add(found.sofifaId);
    out.push(found);
  }

  return out;
}
