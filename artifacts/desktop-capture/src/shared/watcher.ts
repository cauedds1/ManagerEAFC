/**
 * Automatic screen watching.
 *
 * Watching the screen and acting on what appears is the point of this mode:
 * the user plays, and the match registers itself. The constraint that shapes
 * every decision below is cost. A vision call per frame would be about 5,400
 * calls in a ninety-minute match, so the loop spends nothing until it is
 * confident, and the deciding is done locally:
 *
 *   1. capture a small strip of the screen and hash it  — microseconds, free
 *   2. nothing changed? stop here                        — the usual case
 *   3. changed? OCR that strip locally                   — milliseconds, free
 *   4. is it a screen we care about?                     — a string comparison
 *   5. only now, a vision call                           — the only cost
 *
 * This module is steps 2 to 4 and the decision in step 5: a pure reducer over
 * observations, so the part that has to be right can be tested without a
 * screen, a game, or an API key.
 */

/**
 * The capture policy, written down because it is a promise to the user and
 * not merely an optimisation.
 *
 * Two stages, and the order is the guarantee:
 *
 *   probe  — a narrow strip where these games print the screen title. Hashed
 *            and read on this machine, then dropped. It never leaves, never
 *            touches disk, and is too small to hold a view of play.
 *
 *   full   — the whole screen, taken ONLY after the probe has already matched
 *            a title in KNOWN_SCREENS. This is the only image that is ever
 *            sent anywhere.
 *
 * So the program is not watching someone play. It cannot: a frame it does not
 * recognise is never captured at full size, never stored, and never sent. The
 * six screens below are the complete list of what can leave the machine, and
 * adding to that list means editing this file.
 *
 * Keeping the two stages separate in the types is deliberate. Capturing the
 * whole screen every tick and classifying afterwards would be simpler to
 * write and would quietly break the promise, so the shape of the code makes
 * the simpler version the wrong-looking one.
 */
export interface ProbeRegion {
  /** Fractions of the screen, so it holds across resolutions. */
  x: number; y: number; width: number; height: number;
}

/**
 * Where the title sits.
 *
 * Deep enough to reach the TAB name, not just the screen's own heading. PES's
 * post-match screen says "Fim de jogo" at the very top and names the tab —
 * "Eventos da partida" or "Estatísticas da partida" — about a quarter of the
 * way down, switched with LB/RB. A shallower band read only "Fim de jogo",
 * which identifies neither, so automatic mode saw an unknown screen and did
 * nothing on the one that holds the goals.
 *
 * Still a band across the top: it takes in the crests, the score and the tab,
 * and nothing of the pitch. Measured against a real screenshot rather than
 * guessed — at 0.12 the tab name sat outside it.
 *
 * Deeper again, to 0.46, for the pre-match screen — the one screen with NO
 * title. Its top is two crests and a curved ring of text; what identifies it
 * is the two club names printed just under 0.33 and the goalkeepers' "(GO)"
 * tags starting at the top of the lineups. Measured on a photo of the real
 * screen, where this depth reads both names and both tags.
 *
 * Wider again, from 0.05 to 0.95: the PES game plan prints its title ("Plano
 * de jogo") at the far left, outside the old band. Checked on all eleven PES
 * screens: none of the others is mistaken for something else at this width.
 */
export const TITLE_PROBE: ProbeRegion = { x: 0.05, y: 0.0, width: 0.9, height: 0.46 };

export type WatchedScreen =
  | "kickoff"      // team sheet before kick-off
  | "gamePlan"     // both squads, formation, pitch
  | "playerStats"  // one player's record — changes as the user cycles through
  | "matchEvents"  // the post-match timeline
  | "playerRatings" // PES full-time "Pontuação dos jogadores": both sides' ratings, no detail
  | "matchStats"   // full-time team comparison
  | "leagueTable"; // standings

/**
 * Screen titles as printed, matched against locally read text.
 *
 * Matching on the title rather than on a picture of the whole screen keeps
 * this working when a stadium, a kit or a scoreline changes — all of which
 * change the pixels without changing which screen it is.
 */
const TITLES: { screen: WatchedScreen; patterns: string[] }[] = [
  { screen: "matchEvents",  patterns: ["eventos da partida", "match events", "eventos del partido"] },
  { screen: "playerStats",  patterns: ["registro individual de jogo", "individual match record", "desempenho individual"] },
  // Checked after the player record: that screen's tab strip can show this
  // name too, and the record is the one worth reading.
  { screen: "playerRatings", patterns: ["pontuacao dos jogadores", "pontuação dos jogadores", "player ratings"] },
  { screen: "leagueTable",  patterns: ["classificacao", "classificação", "standings", "clasificacion", "tabelle"] },
  { screen: "gamePlan",     patterns: ["plano de jogo", "game plan", "plan de juego"] },
  { screen: "matchStats",   patterns: ["estatisticas da partida", "estatísticas da partida", "match stats", "match statistics"] },
  { screen: "kickoff",      patterns: ["escalacao", "escalação", "line-up", "lineup", "alineacion"] },
];

/**
 * Screens recognised by SEVERAL phrases together rather than by a title.
 *
 * The full-time statistics panel prints no tab name at all — only the heading
 * "Fim de jogo" over a table whose row labels never change: "Posse de bola",
 * "Chutes", "Passes". A title pattern for it ("estatísticas da partida") never
 * matched anything on the real screen, which went unnoticed because nothing
 * had ever run the reader against it. "Fim de jogo" alone is on both tabs, and
 * "Posse de bola" alone could be the in-match pause screen, so it takes both:
 * the end of the match, showing its numbers.
 *
 * Measured on the real screen, Portuguese only. The English pair is a guess at
 * the game's own wording and has never been seen.
 */
const COMBOS: { screen: WatchedScreen; all: string[] }[] = [
  { screen: "matchStats", all: ["fim de jogo", "posse de bola"] },
  { screen: "matchStats", all: ["full time", "possession"] },
];

/**
 * A second look at a title strip the reader could not make out.
 *
 * Some screens print their title in white over a bright striped bar (the PES
 * full-time summary), which the reader turns into noise. Turning every bright
 * pixel black and everything else white leaves only the lettering, and the
 * same reader then gets it. Works on BGRA or RGBA alike: it only uses the
 * average of the three colour channels.
 */
export function thresholdForOcr(bitmap: Uint8Array, cut = 170): Uint8Array {
  const out = new Uint8Array(bitmap.length);
  for (let i = 0; i + 3 < bitmap.length; i += 4) {
    const lum = (bitmap[i] + bitmap[i + 1] + bitmap[i + 2]) / 3;
    const v = lum > cut ? 0 : 255;
    out[i] = v; out[i + 1] = v; out[i + 2] = v; out[i + 3] = 255;
  }
  return out;
}

function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

export interface ClassifyContext {
  /** The user's club, as the career names it. Needed to recognise the team sheet. */
  clubName?: string;
}

/**
 * The club's most telling word, folded: the longest token, since "FC",
 * "Clube" and "de" are in half the names in the game.
 */
function clubKey(clubName: string | undefined): string {
  const tokens = fold(clubName ?? "").split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
  tokens.sort((a, b) => b.length - a.length);
  return tokens[0] ?? "";
}

/**
 * Goalkeeper tag on a lineup line: "(GO)" in Portuguese, "(GK)" in English.
 *
 * The opening bracket is not required — the reader turns "(" into "Í" and "|"
 * often enough, as it did on the real screen — and the zero stands in for the
 * letter O, which it confuses constantly.
 */
const KEEPER_TAG = /g[o0k]\s*[)\]]/g;

/** How many keeper tags the text carries. */
function keeperTags(text: string): number {
  return (text.match(KEEPER_TAG) ?? []).length;
}

/**
 * The pre-match team sheet has no title.
 *
 * Its top is two crests and a ring of curved text; the screen's name appears
 * only as a row of tabs along the BOTTOM, which the reader cannot recover
 * reliably (tried: one tab per attempt, on the real screen). What it does read
 * cleanly is what is big — the two club names — and the goalkeepers' tags that
 * start each lineup.
 *
 * It is recognised by its LAYOUT, not by who is playing: this is the one
 * screen that shows both lineups side by side, and each lineup opens with a
 * keeper tag, so two tags in the strip are two lineups. That holds for any
 * pair of teams in any competition, with nothing configured.
 *
 * Why two and not one: a single "(GO)" is on any screen that lists a squad,
 * and a read of "go)" is an easy thing for the reader to invent out of noise.
 * Two lineups at once is the shape of this screen.
 *
 * The user's own club is kept as a second way in, for when the reader only
 * catches one of the two tags: the club's name plus one tag is still this
 * screen, and the club alone is not (it is printed on many).
 */
function looksLikeTeamSheet(text: string, clubName: string | undefined): boolean {
  const tags = keeperTags(text);
  if (tags >= 2) return true;
  const key = clubKey(clubName);
  return tags >= 1 && key !== "" && text.includes(key);
}

/**
 * The tab shown on the PES full-time screen, when its name could not be read.
 *
 * That screen has three tabs under one heading, "Fim de jogo": the player
 * ratings, the match events and the team statistics. The heading and the
 * scoreline read cleanly, but the tab's own name is printed in white on a lime
 * bar and the reader loses it — on the real screens of a Caxias x Inter match
 * it read neither "Pontuação dos jogadores" nor "Eventos da partida", even with
 * the contrast pass. What it does read is the top of the panel:
 *
 * - ratings: rows like "Omar 6.0  Kauan 5.5", so several decimal ratings;
 * - statistics: "Posse de bola" (a combo above already takes it);
 * - events: neither — names, minutes in circles, "Início" or "Intervalo",
 *   and once scrolled down only names.
 *
 * So the heading plus several ratings is the ratings tab, and the heading with
 * no ratings and no statistics is the events tab. A wrong call there costs one
 * reading that finds nothing; it never writes a wrong number.
 */
function endOfMatchTab(text: string): WatchedScreen | null {
  if (!text.includes("fim de jogo") && !text.includes("full time")) return null;
  const ratings = (text.match(/(^|[^0-9:])\d[.,]\d(?![0-9%])/g) ?? []).length;
  if (ratings >= 3) return "playerRatings";
  if (text.includes("posse de bola") || text.includes("possession")) return "matchStats";
  return "matchEvents";
}

/** Which known screen the locally read text belongs to, if any. */
export function classifyScreen(ocrText: string, ctx: ClassifyContext = {}): WatchedScreen | null {
  const text = fold(ocrText);
  if (!text) return null;
  // A title always wins: a screen that names itself is not guessed at.
  for (const { screen, patterns } of TITLES) {
    for (const p of patterns) {
      if (text.includes(fold(p))) return screen;
    }
  }
  for (const { screen, all } of COMBOS) {
    if (all.every((p) => text.includes(fold(p)))) return screen;
  }
  const tab = endOfMatchTab(text);
  if (tab) return tab;
  return looksLikeTeamSheet(text, ctx.clubName) ? "kickoff" : null;
}

/**
 * The screens automatic mode can act on, and which reader each one needs.
 *
 * The watcher recognises more than the client can currently read: the league
 * table has a server reader but no handler yet.
 * Treating those as unknown rather than as captures keeps the budget for
 * readings that will actually be kept — a capture that is then dropped costs
 * exactly as much as one that is used.
 */
const HANDLED: Partial<Record<WatchedScreen, string>> = {
  kickoff: "kickoff",
  playerStats: "playerStats",
  matchStats: "matchStats",
  matchEvents: "matchEvents",
  gamePlan: "gamePlan",
  playerRatings: "playerRatings",
};

/**
 * Which capture action a recognised screen should fire.
 *
 * @returns null for a screen nothing can be done with yet, which the caller
 *          passes to the reducer as "no screen at all".
 */
export function actionForScreen(screen: WatchedScreen | null): string | null {
  if (!screen) return null;
  return HANDLED[screen] ?? null;
}

// ── The reducer ──────────────────────────────────────────────────────────────

export interface Observation {
  /** What the local pass believes is on screen, read from TITLE_PROBE only. */
  screen: WatchedScreen | null;
  /** Hash of the probe strip, so repeats are recognisable. Never the full
   *  screen: nothing has earned a full capture at this point. */
  contentHash: string;
  /** False while the player is in another window — nothing is captured then. */
  gameFocused: boolean;
}

export interface WatcherState {
  /** The screen currently believed to be up, once it has settled. */
  settled: WatchedScreen | null;
  /** The candidate being confirmed, and how many frames have agreed so far. */
  pendingScreen: WatchedScreen | null;
  pendingHash: string;
  agreeCount: number;
  /** Hashes already captured, so one screen is never paid for twice. */
  capturedHashes: string[];
  /**
   * Single-shot screens already captured this match.
   *
   * The hash alone is not enough: a menu with an animated background changes
   * its picture every look, and a recogniser that is right most of the time
   * and misses now and then would re-capture the same screen each time it came
   * back, spending the whole budget on one team sheet.
   */
  capturedScreens: WatchedScreen[];
  /** Screens given their one retry after a failed read. */
  retried: WatchedScreen[];
  /** Vision calls spent since the budget was last reset. */
  spent: number;
}

export interface WatcherConfig {
  /**
   * Frames that must agree before acting. The screen is mid-transition for a
   * moment after it appears, and a capture taken then is half-drawn: the
   * reader sees a panel sliding in and returns nonsense.
   */
  stableFrames: number;
  /**
   * Hard ceiling on vision calls. A watcher that misfires in a loop would
   * otherwise spend money for as long as the game is open, and these
   * endpoints are not even behind authentication yet.
   */
  maxSpend: number;
}

export const DEFAULT_WATCHER_CONFIG: WatcherConfig = {
  stableFrames: 2,
  maxSpend: 40,
};

export function initialState(): WatcherState {
  return {
    settled: null,
    pendingScreen: null,
    pendingHash: "",
    agreeCount: 0,
    capturedHashes: [],
    capturedScreens: [],
    retried: [],
    spent: 0,
  };
}

export type WatcherAction =
  /** The only action that authorises a full-screen capture, and it names the
   *  screen that was recognised to earn it. */
  | { kind: "capture"; screen: WatchedScreen }
  | { kind: "none"; reason: "unfocused" | "unknown-screen" | "settling" | "already-captured" | "budget" };

/**
 * Screens worth capturing more than once, because one capture does not hold
 * the whole thing.
 *
 * The player record changes as the user steps through the squad — each player
 * is a different record. The league table scrolls, and a capture shows a
 * window onto it: the reader reports which rows it saw precisely so the client
 * can merge several, which only works if several are taken.
 *
 * Every other screen says everything it has in one go, so a second capture of
 * it would be the same data at full price.
 */
const REPEATS_WITHIN_SCREEN = new Set<WatchedScreen>(["playerStats", "leagueTable"]);

/** Most recent hashes are enough to recognise a repeat, and the list stays
 *  bounded — a long session on the player screen would grow it without end. */
const HASH_MEMORY = 60;

export function step(
  state: WatcherState,
  obs: Observation,
  config: WatcherConfig = DEFAULT_WATCHER_CONFIG,
): { state: WatcherState; action: WatcherAction } {
  // The player is somewhere else entirely. Forget what was settled, so
  // returning to a screen counts as arriving at it afresh.
  if (!obs.gameFocused) {
    return {
      state: { ...state, settled: null, pendingScreen: null, pendingHash: "", agreeCount: 0 },
      action: { kind: "none", reason: "unfocused" },
    };
  }

  if (obs.screen === null) {
    return {
      state: { ...state, settled: null, pendingScreen: null, pendingHash: "", agreeCount: 0 },
      action: { kind: "none", reason: "unknown-screen" },
    };
  }

  // A different screen, or different content on a screen that can hold more
  // than one record, restarts the count.
  const sameCandidate =
    state.pendingScreen === obs.screen &&
    (REPEATS_WITHIN_SCREEN.has(obs.screen) ? state.pendingHash === obs.contentHash : true);

  const agreeCount = sameCandidate ? state.agreeCount + 1 : 1;
  const next: WatcherState = {
    ...state,
    pendingScreen: obs.screen,
    pendingHash: obs.contentHash,
    agreeCount,
  };

  if (agreeCount < config.stableFrames) {
    return { state: next, action: { kind: "none", reason: "settling" } };
  }

  // Settled. Decide whether this is worth paying for.
  const repeats = REPEATS_WITHIN_SCREEN.has(obs.screen);
  const alreadyHave = state.capturedHashes.includes(obs.contentHash);
  const sameScreenAsBefore = state.settled === obs.screen;
  const doneThisMatch = !repeats && state.capturedScreens.includes(obs.screen);
  const skip = alreadyHave || doneThisMatch || (sameScreenAsBefore && !repeats);

  if (skip) {
    return {
      state: { ...next, settled: obs.screen },
      action: { kind: "none", reason: "already-captured" },
    };
  }

  if (state.spent >= config.maxSpend) {
    return {
      state: { ...next, settled: obs.screen },
      action: { kind: "none", reason: "budget" },
    };
  }

  return {
    state: {
      ...next,
      settled: obs.screen,
      spent: state.spent + 1,
      capturedHashes: [...state.capturedHashes, obs.contentHash].slice(-HASH_MEMORY),
      capturedScreens: repeats || state.capturedScreens.includes(obs.screen)
        ? state.capturedScreens
        : [...state.capturedScreens, obs.screen],
    },
    action: { kind: "capture", screen: obs.screen },
  };
}

/**
 * Gives a screen whose read FAILED one more attempt.
 *
 * Without this, a read that failed — the network dropped, or the reader looked
 * at a half-drawn frame — would mark the screen as captured all the same, and
 * the one screen holding the lineup would never be tried again this match.
 *
 * Once only. A reader that keeps failing on a screen would otherwise be called
 * again every few seconds for as long as the screen stayed up.
 */
export function releaseScreen(state: WatcherState, screen: WatchedScreen): WatcherState {
  if (state.retried.includes(screen)) return state;
  return {
    ...state,
    settled: state.settled === screen ? null : state.settled,
    pendingScreen: state.pendingScreen === screen ? null : state.pendingScreen,
    agreeCount: state.pendingScreen === screen ? 0 : state.agreeCount,
    capturedScreens: state.capturedScreens.filter((x) => x !== screen),
    retried: [...state.retried, screen],
  };
}

/** Called when a new match begins, so the next one starts with a full budget
 *  and no memory of the last one's screens. */
export function resetForNewMatch(state: WatcherState): WatcherState {
  return { ...initialState(), spent: 0 };
}
