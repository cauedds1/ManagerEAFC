/**
 * Reading the club's real situation out of the context the app already sends.
 *
 * Every boardroom route receives the same ClubContext — league name, table
 * position, record, budget, recent matches — and each one then re-derives, in
 * its own prompt, whatever part of it that prompt happens to need. The transfer
 * director is the first consumer that needs ALL of it: which division the club
 * is in, how far into the season it is, whether it is chasing a title or
 * fighting relegation, and whether it has won anything lately. Those four
 * things are what makes a suggested signing plausible or absurd.
 *
 * So the derivation lives here, once, and is tested. Nothing in this file calls
 * a model or touches the network: it turns numbers the app already holds into
 * statements about the club.
 *
 * ── The rule that shapes the whole file ──
 *
 * Every function returns null rather than a plausible-looking default. The
 * function this replaces, `clubTierFromLeague`, matched a handful of league
 * names and returned "primeira divisão" for everything else — so a Série D club
 * whose league name it did not recognise was described to the model as a
 * top-flight side, and got offered top-flight players. A wrong answer here does
 * not look wrong; it looks like a confident recommendation.
 */

export type Division = 1 | 2 | 3 | 4;

export interface DivisionRead {
  division: Division;
  /**
   * Whether the division was actually read off the name.
   *
   * False means the name matched nothing at all — neither a lower-division
   * marker nor a known top flight — and the league was taken to be a first
   * division because most leagues are. It is a default, not a reading, and a
   * caller choosing who this club could realistically sign should narrow its
   * search when it is false rather than trust the 1.
   */
  certain: boolean;
  label: string;
}

/**
 * Lower-division markers, as they appear in league names across the catalogue.
 *
 * Only lower divisions are listed. There is no marker for a top flight — the
 * Premier League, La Liga, Eredivisie and the Süper Lig say nothing about their
 * own rank — so the absence of every marker is what identifies one, and that is
 * also why it cannot be certain.
 *
 * Longer, more specific markers come first within each tier so that
 * "Segunda División B" is read as a third division and not as a second.
 */
const DIVISION_MARKERS: { division: Division; tokens: string[] }[] = [
  {
    division: 3,
    tokens: [
      "segunda division b", "segunda divisao b",
      "serie c", "league one", "3 liga", "3a liga", "liga 3",
      "primera federacion", "terceira divisao", "terceira liga",
      "j3 league", "j3", "national 1", "3 divisao", "3a divisao",
    ],
  },
  {
    division: 4,
    tokens: [
      "serie d", "league two", "regionalliga", "segunda federacion",
      "quarta divisao", "4 divisao", "4a divisao", "national 2", "j4",
    ],
  },
  {
    division: 2,
    tokens: [
      "segunda division", "segunda divisao", "segunda liga", "segunda b",
      "serie b", "championship", "2 bundesliga", "2a bundesliga",
      "ligue 2", "eerste divisie", "j2 league", "j2",
      "liga portugal 2", "primera nacional", "1 lig", "2 liga", "2a liga",
      "laliga hypermotion", "laliga 2", "la liga 2", "liga 2",
      "2 divisao", "2a divisao", "serie a2", "challenge league",
      "zweite liga", "first division b",
      "primera b nacional", "primera b",
      "super league 2", "superliga 2", "super lig 2", "pro league 2",
    ],
  },
  // Checked last, and only to raise confidence: a name that says "Série A" or
  // "Ligue 1" has told us its rank, where "Eredivisie" has not. Reaching this
  // list without a match is what `certain: false` means.
  {
    division: 1,
    tokens: [
      "serie a", "primeira divisao", "primeira liga", "primera division",
      "ligue 1", "1 bundesliga", "bundesliga", "j1 league", "j1",
      "premier league", "premiership", "la liga", "laliga", "eredivisie",
      "liga portugal", "super lig", "superliga", "super league",
      "1 divisao", "1a divisao", "liga 1", "liga mx", "major league soccer",
      "pro league", "allsvenskan", "eliteserien", "ekstraklasa",
    ],
  },
];

const DIVISION_LABELS: Record<Division, string> = {
  1: "primeira divisão",
  2: "segunda divisão",
  3: "terceira divisão",
  4: "quarta divisão",
};

/**
 * Folds a name to a padded, accent-free, single-spaced form.
 *
 * The padding is what makes the matching safe: searching for " serie a " in
 * " serie a2 " finds nothing, where a bare `includes("serie a")` would match
 * and read Greece's second division as a first.
 */
function fold(s: string): string {
  const inner = (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${inner} `;
}

/**
 * Which division a league name refers to.
 *
 * @param league the league name as the career holds it.
 * @returns the division, always — but `certain` says whether it was read or
 *          assumed. An empty name is the one case that yields null, because
 *          then there is nothing to have read.
 */
export function readDivision(league: string | null | undefined): DivisionRead | null {
  const name = fold(league ?? "");
  if (name.trim().length === 0) return null;

  for (const { division, tokens } of DIVISION_MARKERS) {
    for (const token of tokens) {
      if (name.includes(` ${token} `)) {
        return { division, certain: true, label: DIVISION_LABELS[division] };
      }
    }
  }

  // Nothing matched. Still a first division, because that is the likeliest
  // thing an unrecognised league is — but said so explicitly, so that whoever
  // acts on it can be careful instead of confident.
  return { division: 1, certain: false, label: DIVISION_LABELS[1] };
}

// ── Where the club stands ────────────────────────────────────────────────────

export type Standing =
  | "leader"
  | "title_race"
  | "continental"
  | "upper_mid"
  | "lower_mid"
  | "relegation";

const STANDING_LABELS: Record<Standing, string> = {
  leader: "líder da competição",
  title_race: "na briga pelo título",
  continental: "na parte de cima da tabela, disputando vaga continental",
  upper_mid: "no meio da tabela, mais perto de cima",
  lower_mid: "no meio da tabela, mais perto de baixo",
  relegation: "na zona de rebaixamento",
};

/**
 * Bands the table position, scaled to the size of the competition.
 *
 * Fractions rather than fixed cut-offs, because the same position means
 * different things in different places: eighth of twenty is mid-table, eighth
 * of twelve is a relegation scrap. The one fixed rule is that at least two
 * places are treated as relegation, so the bottom of a small league is never
 * described as comfortable.
 *
 * @returns null when the position cannot be trusted — no total, a total too
 *          small to band, or a position outside it, which means the two numbers
 *          came from different places and neither can be relied on.
 */
export function readStanding(
  position: number | null | undefined,
  totalTeams: number | null | undefined,
): Standing | null {
  if (position == null || totalTeams == null) return null;
  if (!(position >= 1) || !(totalTeams >= 4)) return null;
  if (position > totalTeams) return null;

  if (position === 1) return "leader";

  const frac = position / totalTeams;
  const relegationSlots = Math.max(2, Math.round(totalTeams * 0.15));
  const inRelegation = position > totalTeams - relegationSlots;

  if (frac <= 0.15) return "title_race";
  if (inRelegation) return "relegation";
  if (frac <= 0.35) return "continental";
  if (frac <= 0.6) return "upper_mid";
  return "lower_mid";
}

// ── How far into the season ──────────────────────────────────────────────────

export type Phase = "preseason" | "early" | "mid" | "run_in" | "finished";

const PHASE_LABELS: Record<Phase, string> = {
  preseason: "pré-temporada, antes da bola rolar na liga",
  early: "começo de temporada",
  mid: "meio de temporada",
  run_in: "reta final da temporada",
  finished: "temporada encerrada",
};

export interface PhaseRead {
  phase: Phase;
  label: string;
  /** League rounds played, and the estimated total. */
  played: number;
  total: number;
}

/**
 * How far along the league campaign is.
 *
 * Counted from the table's own record — wins plus draws plus losses — and not
 * from the season's match total, which includes cup ties and would make a club
 * eight league rounds in look half a season along.
 *
 * The total is an estimate: a double round-robin of the clubs in the
 * competition. Leagues with a single round, a group stage or play-offs do not
 * fit that, so the result is bucketed coarsely and clamped — "reta final" is a
 * useful thing for a director to know, one round either way is not.
 */
export function readPhase(args: {
  wins?: number | null;
  draws?: number | null;
  losses?: number | null;
  totalTeams?: number | null;
}): PhaseRead | null {
  const { wins, draws, losses, totalTeams } = args;
  if (totalTeams == null || !(totalTeams >= 2)) return null;

  const played = (wins ?? 0) + (draws ?? 0) + (losses ?? 0);
  if (!(played >= 0)) return null;

  const total = (totalTeams - 1) * 2;
  const progress = Math.min(1, played / total);

  const phase: Phase =
    played === 0 ? "preseason"
      : progress < 0.25 ? "early"
        : progress < 0.7 ? "mid"
          : progress < 1 ? "run_in"
            : "finished";

  return { phase, label: PHASE_LABELS[phase], played, total };
}

// ── Recent form ──────────────────────────────────────────────────────────────

export interface MatchResult {
  result: "vitoria" | "empate" | "derrota";
  createdAt?: number;
  date?: string;
}

export type Momentum = "em alta" | "irregular" | "em baixa";

export interface MomentumRead {
  momentum: Momentum;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  /** Newest first, e.g. "V E D V V". */
  form: string;
  /** Unbeaten or winless run from the most recent match back, when there is one. */
  streak: { kind: "wins" | "losses"; length: number } | null;
  label: string;
}

const RECENT = 5;

function timeOf(m: MatchResult): number | null {
  if (typeof m.createdAt === "number" && isFinite(m.createdAt)) return m.createdAt;
  if (m.date) {
    const t = new Date(m.date).getTime();
    if (isFinite(t)) return t;
  }
  return null;
}

/**
 * Form over the last few matches.
 *
 * The caller's array is taken as newest-first, which is how the app sends it.
 * When every entry carries a timestamp the order is re-established from those
 * instead — a list that arrives oldest-first would otherwise report last
 * season's run as the current one, and a director reading it would be
 * confidently wrong about the only thing he was asked about.
 *
 * @returns null for an empty list. Nothing is said about a club that has not
 *          played.
 */
export function readMomentum(matches: MatchResult[] | null | undefined): MomentumRead | null {
  if (!matches || matches.length === 0) return null;

  const times = matches.map(timeOf);
  const ordered = times.every((t) => t != null)
    ? [...matches].sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0))
    : matches;

  const recent = ordered.slice(0, RECENT);
  const wins = recent.filter((m) => m.result === "vitoria").length;
  const draws = recent.filter((m) => m.result === "empate").length;
  const losses = recent.filter((m) => m.result === "derrota").length;
  const played = recent.length;
  const points = wins * 3 + draws;

  const letter = (r: MatchResult["result"]) => (r === "vitoria" ? "V" : r === "empate" ? "E" : "D");
  const form = recent.map((m) => letter(m.result)).join(" ");

  // Counted from the newest match back: a run that ended two games ago is not a
  // run, and saying it is would be the kind of detail that reads as insight.
  let streak: MomentumRead["streak"] = null;
  const head = recent[0]?.result;
  if (head === "vitoria" || head === "derrota") {
    let n = 0;
    for (const m of recent) {
      if (m.result !== head) break;
      n++;
    }
    if (n >= 2) streak = { kind: head === "vitoria" ? "wins" : "losses", length: n };
  }

  const ppg = points / played;
  const momentum: Momentum = ppg >= 2 ? "em alta" : ppg >= 1 ? "irregular" : "em baixa";

  return {
    momentum,
    played, wins, draws, losses, points, form, streak,
    label: `${momentum} — ${wins}V ${draws}E ${losses}D nos últimos ${played} ${played === 1 ? "jogo" : "jogos"}`,
  };
}

// ── The whole picture ────────────────────────────────────────────────────────

export interface SituationInput {
  clubName?: string;
  clubLeague?: string;
  leaguePosition?: {
    position?: number | null;
    totalTeams?: number | null;
    wins?: number | null;
    draws?: number | null;
    losses?: number | null;
  } | null;
  recentMatches?: MatchResult[];
  remainingTransferBudget?: number | null;
  wageRoom?: number | null;
  squadSize?: number | null;
}

export interface Situation {
  division: DivisionRead | null;
  standing: Standing | null;
  phase: PhaseRead | null;
  momentum: MomentumRead | null;
}

export function readSituation(ctx: SituationInput): Situation {
  const table = ctx.leaguePosition ?? null;
  return {
    division: readDivision(ctx.clubLeague),
    standing: readStanding(table?.position, table?.totalTeams),
    phase: readPhase({
      wins: table?.wins,
      draws: table?.draws,
      losses: table?.losses,
      totalTeams: table?.totalTeams,
    }),
    momentum: readMomentum(ctx.recentMatches),
  };
}

function fmtMoney(n: number): string {
  if (n >= 1_000_000) return `€${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `€${(n / 1_000).toFixed(0)}k`;
  return `€${n}`;
}

/**
 * Renders the situation as a prompt block.
 *
 * Each line is omitted when the thing it describes could not be read, rather
 * than printed as "desconhecido". A model shown a labelled unknown tends to
 * fill it in; a model shown nothing asks, or says it does not know, which is
 * the honest answer and the one the user can act on.
 */
export function buildSituationLines(ctx: SituationInput): string {
  const s = readSituation(ctx);
  const lines: string[] = [];

  if (ctx.clubName || ctx.clubLeague) {
    lines.push(`- Clube: ${ctx.clubName ?? "não informado"}${ctx.clubLeague ? ` — ${ctx.clubLeague}` : ""}`);
  }

  if (s.division) {
    lines.push(
      s.division.certain
        ? `- Divisão: ${s.division.label}`
        : `- Divisão: provavelmente ${s.division.label} — NÃO confirmada pelo nome da liga. ` +
          `Na dúvida, trate o clube como de nível modesto e fique em nomes do próprio país; ` +
          `não indique estrelas de ligas de elite.`,
    );
  }

  if (s.standing && ctx.leaguePosition?.position && ctx.leaguePosition?.totalTeams) {
    lines.push(
      `- Situação na tabela: ${ctx.leaguePosition.position}º de ${ctx.leaguePosition.totalTeams}` +
      ` — ${STANDING_LABELS[s.standing]}`,
    );
  }

  if (s.phase) {
    lines.push(`- Momento da temporada: ${s.phase.label} (${s.phase.played} de ~${s.phase.total} rodadas)`);
  }

  if (s.momentum) {
    const streak = s.momentum.streak
      ? s.momentum.streak.kind === "wins"
        ? ` — ${s.momentum.streak.length} vitórias seguidas`
        : ` — ${s.momentum.streak.length} derrotas seguidas`
      : "";
    lines.push(`- Fase recente: ${s.momentum.label} (${s.momentum.form})${streak}`);
  }

  if (ctx.squadSize != null && ctx.squadSize > 0) {
    lines.push(`- Tamanho do elenco: ${ctx.squadSize} jogadores`);
  }

  if (ctx.remainingTransferBudget != null && ctx.remainingTransferBudget > 0) {
    lines.push(`- Verba restante para contratações: ${fmtMoney(ctx.remainingTransferBudget)} — respeite esse limite`);
  }

  if (ctx.wageRoom != null && ctx.wageRoom > 0) {
    lines.push(`- Folga na folha salarial: ${fmtMoney(ctx.wageRoom)}`);
  }

  return lines.length > 0 ? `\nSituação atual do clube:\n${lines.join("\n")}` : "";
}
