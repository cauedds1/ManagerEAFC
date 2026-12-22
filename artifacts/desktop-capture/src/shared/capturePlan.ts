import type { CaptureAction, MatchDraft, CapturedPlayer, PesGamePlanRead, PesRatingsRead, PesRatingRow } from "./capture";
import { isHeatmap } from "./heatmap";

/**
 * What to do with a captured frame.
 *
 * Kept away from Electron on purpose. Everything here is a decision — which
 * reader a key should call, how large a grab should be, how a reader's answer
 * merges into the draft — and every one of those can be got wrong in a way that
 * only shows up as a wrong match weeks later. None of it needs a window, a
 * screen or a running game to check.
 */

/** Which game the user plays. The screens differ, so the readers differ. */
export type Game = "pes" | "eafc";

/**
 * The reader each key calls.
 *
 * The player screens are the reason this is not a constant. PES prints every
 * player's rating on one screen, so one capture reads the whole squad; EA FC
 * shows one player at a time and the key is pressed per player. Sending a PES
 * screen to the EA FC reader does not fail — it returns one plausible player
 * and silently loses ten.
 *
 * @returns null for an action that captures nothing.
 */
export function endpointFor(action: CaptureAction, game: Game): string | null {
  switch (action) {
    case "kickoff": return "/api/scan-kickoff";
    case "matchStats": return "/api/scan-match-stats";
    case "matchEvents": return "/api/scan-match-events";
    case "gamePlan": return game === "pes" ? "/api/scan-pes-game-plan" : null;
    case "playerRatings": return game === "pes" ? "/api/scan-pes-ratings" : null;
    case "playerStats":
      return game === "pes" ? "/api/scan-pes-performance" : "/api/player/match-stats/scan";
    default: return null;
  }
}

/**
 * Whether pressing this key again adds something new.
 *
 * True for the performance screen in BOTH games, for different reasons. EA FC
 * shows one player per screen. PES shows every rating at once, but the detailed
 * stat line belongs to the one highlighted row — so stepping through the squad
 * and capturing again is how the rest of the detail arrives, and the ratings
 * simply re-settle on top of themselves.
 */
export function isRepeatable(action: CaptureAction, _game: Game): boolean {
  // The events timeline scrolls: each capture is one window onto it, merged
  // into the draft without repeating what overlapping windows share.
  return action === "playerStats" || action === "matchEvents" || action === "playerRatings";
}

/** The ratings list scrolls: each capture adds the rows it shows, without repeating a name. */
export function applyRatings(draft: MatchDraft, read: PesRatingsRead): MatchDraft {
  const prev = draft.pesRatings;
  if (!prev) return { ...draft, pesRatings: read };
  const merge = (a: PesRatingRow[], b: PesRatingRow[]) => {
    const out = [...a];
    for (const r of b) if (!out.some((o) => sameName(o.name, r.name))) out.push(r);
    return out;
  };
  return {
    ...draft,
    pesRatings: {
      homeTeam: prev.homeTeam || read.homeTeam, awayTeam: prev.awayTeam || read.awayTeam,
      homeScore: read.homeScore ?? prev.homeScore, awayScore: read.awayScore ?? prev.awayScore,
      mvp: prev.mvp || read.mvp,
      home: merge(prev.home, read.home), away: merge(prev.away, read.away),
    },
  };
}

/**
 * The game plan, and what it settles in the draft: which side the user is on,
 * when nothing else said so yet (the club's name is on one half).
 */
export function applyGamePlan(draft: MatchDraft, read: PesGamePlanRead, clubName: string): MatchDraft {
  const next: MatchDraft = { ...draft, pesGamePlan: read };
  if (next.location == null && clubName) {
    if (sameName(read.home.team, clubName)) next.location = "casa";
    else if (sameName(read.away.team, clubName)) next.location = "fora";
  }
  if (!next.opponent && next.location) next.opponent = next.location === "casa" ? read.away.team : read.home.team;
  if (!next.homeTeam) next.homeTeam = read.home.team;
  if (!next.awayTeam) next.awayTeam = read.away.team;
  return next;
}

// ── How big a grab should be ─────────────────────────────────────────────────

/**
 * The widest grab sent to a reader.
 *
 * Player names and table rows are small text, so resolution is what makes them
 * readable and downscaling is not a free saving. The cap exists only to bound
 * the request: the server accepts a 10MB body, and a 5K screen at full size
 * would push a JPEG past it.
 */
const MAX_WIDTH = 3840;

/**
 * The pixel size to ask the capturer for.
 *
 * Electron reports a display in logical points, so a 4K screen at 150% scaling
 * reports 2560×1440. Asking for that gives a grab at two thirds of the real
 * resolution — and the text a reader needs is exactly what gets lost. The
 * scale factor is what turns points back into pixels.
 */
export function captureSize(
  width: number, height: number, scaleFactor: number,
): { width: number; height: number } {
  const scale = scaleFactor > 0 ? scaleFactor : 1;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (w <= MAX_WIDTH) return { width: w, height: h };
  // Capped on the long edge, aspect kept: a squashed grab reads worse than a
  // smaller one.
  return { width: MAX_WIDTH, height: Math.max(1, Math.round((h * MAX_WIDTH) / w)) };
}

// ── Merging a reader's answer into the draft ─────────────────────────────────

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | null => {
  if (typeof v !== "number" || !isFinite(v)) return null;
  return v;
};

export interface KickoffRead {
  competition?: unknown;
  stage?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  location?: unknown;
  opponent?: unknown;
  lineup?: unknown;
}

/**
 * Fills the fixture in.
 *
 * A second kick-off read replaces the first rather than merging: pressing the
 * key again means the user is looking at a team sheet, and if it is a different
 * match the old competition and opponent must not survive. What is kept is
 * everything a kick-off screen cannot know — the score, the players, the
 * pictures — because those come from later screens of the same match.
 */
export function applyKickoff(draft: MatchDraft, read: KickoffRead): MatchDraft {
  const lineup = Array.isArray(read.lineup)
    ? read.lineup
      .map((p) => {
        if (typeof p === "string") return { name: p.trim() };
        const o = p as { name?: unknown; isGk?: unknown; isCaptain?: unknown };
        return { name: str(o?.name), isGk: o?.isGk === true, isCaptain: o?.isCaptain === true };
      })
      .filter((p) => p.name.length > 0)
    : [];

  const location = read.location === "casa" || read.location === "fora" ? read.location : null;

  return {
    ...draft,
    competition: str(read.competition),
    stage: str(read.stage),
    homeTeam: str(read.homeTeam),
    awayTeam: str(read.awayTeam),
    opponent: str(read.opponent),
    location,
    lineup,
    // Said out loud rather than guessed. The reader returns null when it could
    // not tell which crest is the user's, and a coin toss here puts the match
    // in the wrong column of the season.
    warnings: location == null
      ? addWarning(draft.warnings, "Não deu para saber se o jogo é em casa ou fora — confirme antes de registrar.")
      : draft.warnings.filter((w) => !w.startsWith("Não deu para saber se o jogo")),
  };
}

export interface MatchStatsRead {
  stats?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  homeScore?: unknown;
  awayScore?: unknown;
}

/** Which side of the screen is the user's club. */
export type Side = "home" | "away";

function fold(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Works out which column belongs to the user.
 *
 * The reader returns the screen as it is laid out — home on the left, away on
 * the right — and says nothing about whose it is. Getting this wrong does not
 * fail: it records the opponent's possession, shots and score as the user's,
 * which looks entirely plausible in the season summary.
 *
 * The kick-off screen already settled it, so that answer is preferred. Falling
 * back to the club's name covers a full-time screen captured on its own.
 *
 * @returns null when neither says. Nothing is recorded in that case.
 */
export function resolveSide(
  location: string | null,
  clubName: string,
  homeTeam: string,
  awayTeam: string,
): Side | null {
  if (location === "casa") return "home";
  if (location === "fora") return "away";

  const club = fold(clubName);
  if (!club) return null;
  const home = fold(homeTeam);
  const away = fold(awayTeam);

  const hits = (a: string, b: string) =>
    a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));

  const isHome = hits(home, club);
  const isAway = hits(away, club);
  // Both sides matching means the comparison told us nothing — two clubs with
  // a shared word in their names, which is common.
  if (isHome && !isAway) return "home";
  if (isAway && !isHome) return "away";
  return null;
}

/** Reader key -> the pair of fields a match record keeps. */
const STAT_FIELDS: { read: string; mine: string; theirs: string }[] = [
  { read: "Shots", mine: "myShots", theirs: "opponentShots" },
  { read: "ShotsOnTarget", mine: "myShotsOnTarget", theirs: "opponentShotsOnTarget" },
  { read: "PassAttempts", mine: "myPassAttempts", theirs: "opponentPassAttempts" },
  { read: "PassAccuracy", mine: "myPassAccuracy", theirs: "opponentPassAccuracy" },
  { read: "Duels", mine: "myDuels", theirs: "opponentDuels" },
  { read: "Corners", mine: "myCorners", theirs: "opponentCorners" },
  { read: "Fouls", mine: "myFouls", theirs: "opponentFouls" },
  { read: "Offsides", mine: "myOffsides", theirs: "opponentOffsides" },
];

/**
 * Fills in the score and the end-of-match numbers.
 *
 * The reader speaks in home and away; a match record speaks in mine and
 * theirs. Everything here is that translation, and it is skipped entirely when
 * the side could not be established — half a match with the right numbers is
 * recoverable, a full one with the columns swapped is not.
 */
export function applyMatchStats(draft: MatchDraft, read: MatchStatsRead, clubName = ""): MatchDraft {
  const side = resolveSide(draft.location, clubName, str(read.homeTeam), str(read.awayTeam));

  if (!side) {
    return {
      ...draft,
      warnings: addWarning(
        draft.warnings,
        "Não deu para saber qual time na tela é o seu — o placar e as estatísticas não foram gravados.",
      ),
    };
  }

  const mineFirst = side === "home";
  const raw = (read.stats && typeof read.stats === "object" ? read.stats : {}) as Record<string, unknown>;
  const pick = (key: string) => num(raw[`${mineFirst ? "home" : "away"}${key}`]);
  const other = (key: string) => num(raw[`${mineFirst ? "away" : "home"}${key}`]);

  const stats: Record<string, number> = { ...draft.matchStats };
  for (const { read: key, mine, theirs } of STAT_FIELDS) {
    const a = pick(key);
    const b = other(key);
    if (a != null) stats[mine] = a;
    if (b != null) stats[theirs] = b;
  }
  // Possession is one number in a match record — the user's share.
  const possession = pick("Possession");
  if (possession != null) stats.possessionPct = possession;

  const myScore = num(mineFirst ? read.homeScore : read.awayScore);
  const theirScore = num(mineFirst ? read.awayScore : read.homeScore);

  return {
    ...draft,
    myScore: myScore ?? draft.myScore,
    opponentScore: theirScore ?? draft.opponentScore,
    matchStats: stats,
    warnings: draft.warnings.filter((w) => !w.startsWith("Não deu para saber qual time")),
  };
}

export interface EventsRead {
  homeTeam?: unknown;
  awayTeam?: unknown;
  homeScore?: unknown;
  awayScore?: unknown;
  goals?: unknown;
  substitutions?: unknown;
  warnings?: unknown;
}

/**
 * Takes the post-match timeline.
 *
 * This screen is where a match stops being a scoreline and becomes a record:
 * who scored, who set it up, who came off. The reader already pairs the icons
 * — a lone triangle under a football is an assist, a red and a green together
 * are a change — and refuses to guess when it cannot tell, which arrives here
 * as a warning rather than as an event.
 *
 * Both sides are on screen, so the user's own has to be picked out. Same rule
 * as the full-time numbers: if the side cannot be established, nothing is
 * taken. Recording the opponent's goals as the user's own would be a match
 * that looks perfectly normal and is entirely wrong.
 *
 * Merges rather than replaces. In PES the timeline scrolls, so one match is
 * usually read from several captures, and neighbouring captures overlap: the
 * rows still on screen after a scroll are read again. Replacing kept only the
 * last window and lost every event above it; appending would double the
 * overlap. So each event is matched against what is already in the draft and
 * only what is new is added (see `mergeEvents`). Reading the same window twice
 * therefore changes nothing.
 */
export function applyMatchEvents(draft: MatchDraft, read: EventsRead, clubName = ""): MatchDraft {
  const side = resolveSide(draft.location, clubName, str(read.homeTeam), str(read.awayTeam));
  if (!side) {
    return {
      ...draft,
      warnings: addWarning(
        draft.warnings,
        "Não deu para saber qual time na tela é o seu — os gols e substituições não foram gravados.",
      ),
    };
  }

  const mine: MatchDraft["goals"] = [];
  const theirs: MatchDraft["opponentGoals"] = [];
  let sideless = 0;
  let unnamedMine = 0;

  for (const raw of Array.isArray(read.goals) ? read.goals : []) {
    const g = raw as { minute?: unknown; side?: unknown; scorer?: unknown; assist?: unknown };
    const scorer = str(g?.scorer);
    const minute = str(g?.minute);

    // The column a goal sits in is the only thing that says whose it is, so a
    // goal without one is dropped rather than filed. Defaulting it to the
    // opponent would put the user's own scorer in the conceded list.
    if (g?.side !== "home" && g?.side !== "away") {
      sideless++;
      continue;
    }

    if (g.side === side) {
      // The user's own: scorer and whoever set it up. A goal whose scorer
      // could not be read cannot be attributed to anybody in the squad, so it
      // is counted and reported rather than kept as an entry belonging to
      // no one — but it is never dropped in silence.
      if (!scorer) {
        unnamedMine++;
        continue;
      }
      mine.push({ minute, scorer, assist: str(g?.assist) || null });
    } else {
      // Conceded: the scorer only. Who assisted an opponent's goal is not
      // something this product keeps, and the match record has no room for it.
      //
      // Kept even with no name. A conceded goal is an event of the match, not
      // a fact about a player this career will ever hold, and the scoreline
      // already says it happened. Dropping it for an unreadable name left the
      // record showing 2–0 with one goal listed — a disagreement with itself
      // that nothing pointed out.
      theirs.push({ minute, scorer, assist: str(g?.assist) || null });
    }
  }

  const subs: MatchDraft["substitutions"] = [];
  const otherSubs: MatchDraft["substitutions"] = [];
  for (const raw of Array.isArray(read.substitutions) ? read.substitutions : []) {
    const sub = raw as { minute?: unknown; side?: unknown; on?: unknown; off?: unknown };
    // The user's own changes are registered. The opponent's are only held
    // aside: the reader sometimes puts a change in the wrong column, and the
    // line-up can later show it was the user's (see reconcileSides).
    if (sub?.side !== "home" && sub?.side !== "away") continue;
    const on = str(sub?.on) || null;
    const off = str(sub?.off) || null;
    if (!on && !off) continue;
    (sub.side === side ? subs : otherSubs).push({ minute: str(sub?.minute), on, off });
  }

  // Cards, for the user's own side only — the other club's are on the same
  // screen and are not kept.
  const cards: MatchDraft["cards"] = [];
  const otherCards: MatchDraft["cards"] = [];
  const cardsRead = (read as { cards?: unknown }).cards;
  for (const raw of Array.isArray(cardsRead) ? cardsRead : []) {
    const c = raw as { minute?: unknown; side?: unknown; player?: unknown; kind?: unknown };
    if (c?.side !== "home" && c?.side !== "away") continue;
    const player = str(c?.player);
    const kind = c?.kind;
    if (!player || (kind !== "yellow" && kind !== "secondYellow" && kind !== "red")) continue;
    (c.side === side ? cards : otherCards).push({ minute: str(c?.minute), player, kind });
  }

  const mineFirst = side === "home";
  const myScore = num(mineFirst ? read.homeScore : read.awayScore);
  const theirScore = num(mineFirst ? read.awayScore : read.homeScore);

  // The reader's own doubts travel with the data, so the user sees them before
  // registering rather than finding a goal missing afterwards.
  // The reader's own "scoreline does not match the goals" is dropped: the same
  // fact is reported from the draft (see `goalCountWarnings`), with which side
  // it concerns and how many, and the card showed both back to back.
  const readerWarnings = (Array.isArray(read.warnings) ? read.warnings : [])
    .map((w) => str(w))
    .filter((w) => Boolean(w) && !/n[aã]o bate com os gols/i.test(w));

  let warnings = draft.warnings.filter((w) => !w.startsWith("Não deu para saber qual time"));
  for (const w of readerWarnings) warnings = addWarning(warnings, w);
  if (sideless > 0) {
    warnings = addWarning(
      warnings,
      `${sideless} gol(s) sem lado identificável na tela — não foram gravados.`,
    );
  }
  if (unnamedMine > 0) {
    warnings = addWarning(
      warnings,
      `${unnamedMine} gol(s) do seu time sem nome legível — o placar está certo, mas o autor não foi atribuído.`,
    );
  }

  return {
    ...draft,
    myScore: myScore ?? draft.myScore,
    opponentScore: theirScore ?? draft.opponentScore,
    goals: mergeGoals(draft.goals ?? [], mine),
    opponentGoals: mergeEvents(draft.opponentGoals ?? [], theirs, (g) => `${minuteKey(g.minute)}|${nameKey(g.scorer)}`),
    substitutions: mergeSubs(draft.substitutions ?? [], subs),
    cards: mergeEvents(draft.cards ?? [], cards, (c) => `${minuteKey(c.minute)}|${nameKey(c.player)}|${c.kind}`),
    opponentSubs: mergeSubs(draft.opponentSubs ?? [], otherSubs),
    opponentCards: mergeEvents(draft.opponentCards ?? [], otherCards, (c) => `${minuteKey(c.minute)}|${nameKey(c.player)}|${c.kind}`),
    warnings,
  };
}

// ── Merging the windows of a scrolled timeline ───────────────────────────────

/** A name as the reader might print it twice: case, accents and spacing aside. */
function nameKey(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

/** "45+5'", "45 + 5" and "45+5" are the same minute. */
function minuteKey(minute: string | null | undefined): string {
  return (minute ?? "").replace(/[’'\s]/g, "");
}

/**
 * Adds the events of a new capture that the draft does not have yet.
 *
 * Counted, not just compared: the same key can genuinely occur twice — one
 * player scoring twice in the 82nd minute — and a capture that shows both must
 * keep both. So for each key the draft keeps as many as the most any single
 * capture showed, never the sum. Overlapping windows add nothing; a window
 * holding one more occurrence adds exactly one.
 */
export function mergeEvents<T>(existing: T[], incoming: T[], key: (e: T) => string): T[] {
  const have = new Map<string, number>();
  for (const e of existing) have.set(key(e), (have.get(key(e)) ?? 0) + 1);
  const seen = new Map<string, number>();
  const out = [...existing];
  for (const e of incoming) {
    const k = key(e);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    if (n > (have.get(k) ?? 0)) {
      out.push(e);
      have.set(k, n);
    }
  }
  return out;
}

/**
 * Goals: matched on minute and scorer. A goal read again may carry an assist
 * the earlier window did not show — the assist row sits under the goal and a
 * scroll can cut it off — so the assist is filled in, never cleared.
 */
function mergeGoals(existing: MatchDraft["goals"], incoming: MatchDraft["goals"]): MatchDraft["goals"] {
  const key = (g: MatchDraft["goals"][number]) => `${minuteKey(g.minute)}|${nameKey(g.scorer)}`;
  const filled = existing.map((g) => ({ ...g }));
  for (const g of incoming) {
    if (!g.assist) continue;
    const gap = filled.find((x) => key(x) === key(g) && !x.assist);
    if (gap) gap.assist = g.assist;
  }
  return mergeEvents(filled, incoming, key);
}

/**
 * Substitutions: matched on minute and the two names. A scroll can cut a pair
 * in half, so a change read with only one name is completed by a later window
 * that shows both, instead of becoming a second change.
 */
function mergeSubs(
  existing: MatchDraft["substitutions"], incoming: MatchDraft["substitutions"],
): MatchDraft["substitutions"] {
  const out = existing.map((s) => ({ ...s }));
  const fresh: MatchDraft["substitutions"] = [];
  for (const s of incoming) {
    const m = minuteKey(s.minute);
    const on = nameKey(s.on), off = nameKey(s.off);
    const half = out.find((x) => minuteKey(x.minute) === m && (
      (on && nameKey(x.on) === on && (!x.off || !off || nameKey(x.off) === off)) ||
      (off && nameKey(x.off) === off && (!x.on || !on || nameKey(x.on) === on))
    ));
    if (half) {
      if (!half.on && s.on) half.on = s.on;
      if (!half.off && s.off) half.off = s.off;
      continue;
    }
    fresh.push(s);
  }
  return mergeEvents(out, fresh, (s) => `${minuteKey(s.minute)}|${nameKey(s.on)}|${nameKey(s.off)}`);
}

/**
 * Whether the list of goals agrees with the scoreline.
 *
 * The scoreline and the timeline are read from different screens, so they can
 * disagree — and when they do, the scoreline is the one that is almost always
 * right: it is two large digits, while a goal is a row of small text that an
 * unreadable name, a missing side or a row the reader never saw can all cost.
 *
 * Nothing used to compare them. A match registered 2–0 with one goal on the
 * list looked completely normal on the match page, and the only way to notice
 * was to remember the game. This is the check that makes the gap say so, and
 * it catches every cause rather than the one that happened to come up.
 *
 * Deliberately one-sided: more goals listed than the scoreline allows is also
 * reported, because that means a goal was read twice or filed to the wrong
 * side, which is the same disagreement from the other end.
 */
export function goalCountWarnings(draft: MatchDraft | null): string[] {
  if (!draft) return [];
  const out: string[] = [];

  const check = (score: number | null | undefined, listed: number, whose: string): void => {
    if (score == null) return;
    if (listed === score) return;
    out.push(
      listed < score
        ? `O placar diz ${score} gol(s) ${whose}, mas só ${listed} apareceu(ram) na linha do tempo. `
          + "Pode ser gol contra, pênalti ou um evento cortado na tela."
        : `A linha do tempo tem ${listed} gol(s) ${whose} e o placar diz ${score}.`,
    );
  };

  check(draft.myScore, (draft.goals ?? []).length, "seu(s)");
  check(draft.opponentScore, (draft.opponentGoals ?? []).length, "do adversário");
  return out;
}

/**
 * Everything the user should see before the match is filed.
 *
 * The draft collected warnings from the moment this client existed and nothing
 * ever read them, so each one was written carefully and thrown away. This is
 * the single place that gathers them, including the ones derived rather than
 * stored.
 */
export function draftWarnings(draft: MatchDraft | null): string[] {
  if (!draft) return [];
  const out = [...draft.warnings];
  for (const w of [...goalCountWarnings(draft), ...sideWarnings(draft)]) {
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** Same player, allowing for how the screens shorten names ("G. Mercado"). */
function sameName(a: string, b: string): boolean {
  const x = nameKey(a), y = nameKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const xs = x.replace(/\./g, "").split(" "), ys = y.replace(/\./g, "").split(" ");
  if (xs.length === 1 || ys.length === 1) return xs.includes(ys[ys.length - 1]) || ys.includes(xs[xs.length - 1]);
  return xs[xs.length - 1] === ys[ys.length - 1] && xs[0][0] === ys[0][0];
}

/**
 * Names on the user's side of the timeline that are not in the user's team.
 *
 * The side of an event comes from which column it sits in, and that is the
 * rule. This is the check behind it: both clubs can field a player with the
 * same name (a "Vitinho" on each side), and two circles can share a minute, so
 * an event drawn on the other club's side and read onto the user's would look
 * perfectly plausible. The user's own player list is the independent evidence:
 * a scorer, assister, card or substitution filed to the user's team whose name
 * is not in it was very likely read from the wrong column.
 *
 * Only a warning, shown before registering: the list may be incomplete, and
 * the user is the one who can look at the screen again.
 *
 * Checked only once the ratings list has been read, because that list holds
 * everyone who played, substitutes included; the team sheet alone would flag
 * every player who came off the bench.
 */
export function sideWarnings(draft: MatchDraft | null): string[] {
  if (!draft || (draft.players ?? []).length < 11) return [];
  const roster = [...draft.players.map((p) => p.name), ...(draft.lineup ?? []).map((p) => p.name)];
  const known = (name: string | null | undefined) => !name || roster.some((r) => sameName(r, name));
  const strangers: string[] = [];
  const flag = (name: string | null | undefined, what: string, minute: string) => {
    if (!known(name)) strangers.push(`${name} (${what}, ${minuteKey(minute)}')`);
  };
  for (const g of draft.goals ?? []) {
    flag(g.scorer, "gol", g.minute);
    flag(g.assist, "assistência", g.minute);
  }
  for (const s of draft.substitutions ?? []) {
    flag(s.on, "entrou", s.minute);
    flag(s.off, "saiu", s.minute);
  }
  for (const c of draft.cards ?? []) flag(c.player, "cartão", c.minute);
  if (!strangers.length) return [];
  return [
    `Não está(ão) na lista de jogadores do seu time: ${strangers.join(", ")}. `
      + "Pode ter sido lido do lado do adversário — confira a linha do tempo antes de registrar.",
  ];
}

export interface PlayersRead {
  // ── PES: one screen, two panels ──
  /** Every player on the page, with position and match rating. */
  ratings?: unknown;
  /** The one row that was highlighted, whose detail is in `stats`. */
  selectedPlayer?: unknown;
  /** The highlighted player's full stat line. */
  stats?: unknown;
  /** The highlighted player's heat map, read from the pixels by the client. */
  heatmap?: number[] | null;
  // ── EA FC: one player per screen ──
  playerName?: unknown;
  rating?: unknown;
}

/** An object of numbers, as the readers send stat lines, into draft fields. */
function fieldsFrom(raw: unknown): { key: string; value: number }[] {
  if (!raw || typeof raw !== "object") return [];
  const out: { key: string; value: number }[] = [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = num(value);
    if (key && n != null) out.push({ key, value: n });
  }
  return out;
}

/**
 * Takes what a performance screen said.
 *
 * The two games show this completely differently, and the readers answer in
 * kind.
 *
 * PES puts the whole squad's ratings in a list on the left and ONE player's
 * full stat line on the right — the player highlighted in that list. So a
 * single capture settles every rating, and the detail arrives one player at a
 * time as the user steps through them. Pressing the key again is not a repeat:
 * it is the next player.
 *
 * EA FC gives one player per screen, name and all.
 *
 * The rule that matters in both: a stat line is only ever filed against a name
 * the screen actually gave. PES omits `selectedPlayer` when it cannot tell
 * which row is highlighted, and that stat line is then dropped rather than
 * attached to a guess — one player's numbers against the wrong man is the kind
 * of error nobody goes back and checks.
 */
export function applyPlayers(draft: MatchDraft, read: PlayersRead): MatchDraft {
  const byName = new Map(draft.players.map((p) => [p.name.toLowerCase(), p]));

  const upsert = (name: string, patch: { rating?: number | null; fields?: { key: string; value: number }[]; heatmap?: number[] }) => {
    const key = name.toLowerCase();
    const existing = byName.get(key);
    const heatmap = patch.heatmap ?? existing?.heatmap;
    byName.set(key, {
      name,
      rating: patch.rating ?? existing?.rating,
      detectedTab: existing?.detectedTab,
      fields: mergeFields(existing?.fields ?? [], patch.fields ?? []),
      ...(heatmap ? { heatmap } : {}),
    });
  };

  // PES: the ratings list. Every row, every time — cheap and self-correcting.
  if (Array.isArray(read.ratings)) {
    for (const row of read.ratings) {
      const r = row as { name?: unknown; rating?: unknown };
      const name = str(r?.name);
      if (!name) continue;
      upsert(name, { rating: num(r?.rating) });
    }
  }

  // PES: the highlighted player's detail.
  const selected = str(read.selectedPlayer);
  const detail = fieldsFrom(read.stats);
  if (selected) {
    // The heat map belongs to the highlighted row, exactly like the stat line;
    // with no named row it is dropped along with it.
    upsert(selected, { fields: detail, heatmap: isHeatmap(read.heatmap) ? read.heatmap : undefined });
  }

  // EA FC: one named player per screen.
  const named = str(read.playerName);
  if (named) {
    upsert(named, { rating: num(read.rating), fields: detail });
  }

  const players = [...byName.values()];

  // A stat line with nobody to attach it to. The reader already refuses to
  // guess; this says so where the user can see it.
  const orphaned = detail.length > 0 && !selected && !named;

  return {
    ...draft,
    players,
    warnings: orphaned
      ? addWarning(draft.warnings, "Não deu para saber de quem era a tela de desempenho — os números dela foram descartados.")
      : draft.warnings,
  };
}

function mergeFields(
  before: { key: string; value: number }[],
  after: { key: string; value: number }[],
): { key: string; value: number }[] {
  const map = new Map(before.map((f) => [f.key, f]));
  for (const f of after) map.set(f.key, f);
  return [...map.values()];
}

/** Keeps one copy of each warning, in the order they first appeared. */
function addWarning(warnings: string[], message: string): string[] {
  return warnings.includes(message) ? warnings : [...warnings, message];
}

// ── Telling the user what is in the draft ────────────────────────────────────

/**
 * One line for the heads-up display.
 *
 * Says what is MISSING rather than what is present. The user presses this key
 * because they are about to register and want to know whether they can — "11
 * jogadores, 2 telas" does not answer that, and "falta o placar" does.
 */
export function missingFromDraft(draft: MatchDraft | null): string[] {
  if (!draft) return ["tudo"];
  const missing: string[] = [];
  // With the game's competition number the server fills the name in, so it is
  // not something the user still has to capture.
  if (!draft.competition && draft.pesTournamentId == null) missing.push("competição");
  if (!draft.opponent) missing.push("adversário");
  if (draft.location == null) missing.push("mando de campo");
  if (draft.myScore == null || draft.opponentScore == null) missing.push("placar");
  if (draft.lineup.length === 0) missing.push("escalação");
  return missing;
}

/**
 * Who scored, in one or two lines, for the card shown before the match is filed.
 *
 * The scoreline on that card said "0–2" and nothing else, so a wrong scorer —
 * a substitute read as a goal, say — went into the record unseen and was only
 * found afterwards on the match page. Names and minutes are the one thing the
 * user can check against the screen they just looked at, so they go where the
 * last decision is made.
 */
export function goalsSummary(draft: MatchDraft | null): string {
  if (!draft) return "";
  const fmt = (g: { scorer?: string; minute?: string }): string => {
    const who = (g.scorer ?? "").trim() || "?";
    const m = (g.minute ?? "").trim();
    return m ? `${who} ${m}'` : who;
  };
  const lines: string[] = [];
  const mine = (draft.goals ?? []).map(fmt);
  const theirs = (draft.opponentGoals ?? []).map(fmt);
  if (mine.length > 0) lines.push(`Seus gols: ${mine.join(" · ")}`);
  if (theirs.length > 0) lines.push(`Gols do adversário: ${theirs.join(" · ")}`);
  return lines.join("\n");
}

/** Cards for the confirmation card, in the user's own words for them. */
export function cardsSummary(draft: MatchDraft | null): string {
  const cards = draft?.cards ?? [];
  if (cards.length === 0) return "";
  const word = { yellow: "amarelo", secondYellow: "2º amarelo", red: "vermelho" } as const;
  return `Cartões: ${cards.map((c) => `${c.player} ${word[c.kind]}${c.minute ? ` ${c.minute}'` : ""}`).join(" · ")}`;
}

export function draftSummary(draft: MatchDraft | null): string {
  if (!draft) return "Nenhuma partida em andamento.";

  const missing = missingFromDraft(draft);

  const score = draft.myScore != null && draft.opponentScore != null
    ? ` ${draft.myScore}–${draft.opponentScore}`
    : "";
  const fixture = draft.opponent ? `${draft.opponent}${score}` : "partida em andamento";

  if (missing.length === 0) {
    return `${fixture} · pronto para registrar`;
  }
  return `${fixture} · falta ${missing.join(", ")}`;
}

/** Whether the draft holds the minimum a match needs. */
export function draftIsComplete(draft: MatchDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.competition &&
    draft.opponent &&
    draft.location != null &&
    draft.myScore != null &&
    draft.opponentScore != null,
  );
}
