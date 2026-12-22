/**
 * What the desktop client captures, and in what order.
 *
 * Registering a match is not one screenshot. It is a short sequence of screens
 * the game shows at different moments, each holding a different part of the
 * record, with a gap of ninety minutes between the first and the rest. So the
 * client keeps a draft open across that gap and closes it on command.
 *
 * Each step maps to one user-assignable shortcut.
 */

export type CaptureAction =
  /**
   * The one key for every screen: the client looks at what is up, names it,
   * and files it with the right reader.
   */
  | "capture"
  /** Pre-match team sheet: competition, stage, venue, opponent, starting eleven. */
  | "kickoff"
  /** One player's performance screen — fired once per player, any number of times. */
  | "playerStats"
  /** Full-time team comparison: score, possession, shots, passes, fouls. */
  | "matchStats"
  /** The post-match timeline: goals, who assisted them, substitutions. */
  | "matchEvents"
  /** PES "Plano de jogo": both elevens, formations, overalls and benches. */
  | "gamePlan"
  /** PES full-time "Pontuação dos jogadores": everyone who played, names in full. */
  | "playerRatings"
  /** Close the draft and register the match. */
  | "register"
  /** Throw the draft away without registering. */
  | "discard"
  /** Show what has been captured so far. */
  | "showDraft"
  /** Open the full app over the game, without minimising it. */
  | "toggleOverlay"
  /** Open the app's news composer, over the game. */
  | "generateNews"
  /** Keep the current frame as a picture, attached to this match. */
  | "screenshot"
  /** Open the boardroom over the game: the staff and the transfer director. */
  | "openChats"
  /** Open the season objectives conversation over the game. */
  | "openGoals"
  /** Turn automatic mode on or off without leaving the game. */
  | "toggleAuto"
  /**
   * Take the frame off the game's window and size it to the monitor.
   *
   * A shortcut rather than only a button, because the moment it is wanted is
   * the moment the game has just launched into a window — and reaching a
   * settings window from there means alt-tabbing out of the thing being fixed.
   */
  | "borderless";

export const CAPTURE_ACTIONS: CaptureAction[] = [
  "capture",
  "kickoff",
  "playerStats",
  "matchStats",
  "matchEvents",
  "gamePlan",
  "playerRatings",
  "register",
  "discard",
  "showDraft",
  "toggleOverlay",
  "generateNews",
  "screenshot",
  "openChats",
  "openGoals",
  "toggleAuto",
  "borderless",
];

/**
 * Default shortcuts.
 *
 * Alt combinations rather than bare function keys: F-keys collide with what
 * games and overlays already claim (F5 quick save, F9 recording, F12 Steam
 * screenshot), and a shortcut that fights the game is worse than no shortcut.
 * Every one of these is user-assignable anyway.
 */
export const DEFAULT_HOTKEYS: Record<CaptureAction, string> = {
  // Not Alt+S or Alt+1…4: those may already be saved in an existing config, and
  // a new default that collides with a saved one would be refused by the system.
  capture:     "Alt+Q",
  kickoff:     "Alt+1",
  playerStats: "Alt+2",
  matchStats:  "Alt+3",
  matchEvents: "Alt+4",
  gamePlan:    "Alt+5",
  playerRatings: "Alt+6",
  register:    "Alt+0",
  discard:     "Alt+Shift+0",
  showDraft:   "Alt+9",
  toggleOverlay: "Alt+F",
  generateNews:  "Alt+N",
  screenshot:    "Alt+S",
  openChats:     "Alt+C",
  openGoals:     "Alt+M",
  toggleAuto:    "Alt+A",
  borderless:    "Alt+B",
};

/**
 * Screenshots kept per match.
 *
 * Mirrors the server's limit so the client can say a match is full without a
 * round trip. It is a convenience only: the server enforces it, because a
 * second device or a retry does not consult this number.
 */
export const MAX_SCREENSHOTS_PER_MATCH = 7;

export interface AppConfig {
  /**
   * Which game is being played.
   *
   * Not a cosmetic setting: the player performance screens differ enough that
   * each game needs its own reader, and sending one game's screen to the
   * other's reader does not fail — it returns a plausible, wrong answer.
   */
  game: "pes" | "eafc";
  /**
   * Title of the game's window, when the game is not fullscreen.
   *
   * PES 2021 has no borderless mode, so a user who leaves exclusive fullscreen
   * — which they must, for anything to be drawn over the game — ends up with
   * the game in a window. Capturing the whole screen then hands the reader a
   * picture that is mostly desktop. Empty means capture the screen.
   */
  gameWindow: string;
  /** Where the web app lives, so a self-hosted or staging instance works too. */
  apiBaseUrl: string;
  /** Device token pasted from the website. Never the account password. */
  deviceToken: string;
  /** Which career and season captures are filed under. */
  careerId: string;
  seasonId: string;
  /**
   * The user's club, as the career names it.
   *
   * Sent with every read so the server can work out which crest on the team
   * sheet is theirs. Without it the reader returns two anonymous columns and
   * cannot say whether the match is home or away.
   */
  clubName: string;
  hotkeys: Record<CaptureAction, string>;
  /** Ask for confirmation before registering, rather than filing silently. */
  confirmBeforeRegister: boolean;
  /**
   * Play a sound when a capture starts, finishes or fails — the game is often
   * fullscreen and the user cannot see a toast behind it, which makes the ear
   * the one channel that always works.
   */
  soundOnCapture: boolean;
  /** 0–100. Games differ wildly in loudness, so this is the user's to set. */
  soundVolume: number;
  /** Start with the operating system. */
  launchAtLogin: boolean;
  /**
   * Record the match without being asked.
   *
   * Off by default: it reads the top of the screen on a timer and spends on
   * recognised screens, and that is a thing a user should switch on knowingly
   * rather than discover.
   */
  automatic: boolean;
  /**
   * The PES folder (where sider.ini is), for the match file the FC Career Hub
   * Sider module writes. Empty: found by itself at the root of a drive.
   */
  pesFolder: string;
  /**
   * The game's own team number for each career's club, learnt from the first
   * match the screens placed home or away. Lets later matches know the user's
   * side from the game alone.
   */
  pesTeamIds: Record<string, number>;
}

export const DEFAULT_CONFIG: AppConfig = {
  game: "pes",
  gameWindow: "",
  apiBaseUrl: "https://fccareerhub.com",
  deviceToken: "",
  careerId: "",
  seasonId: "",
  clubName: "",
  hotkeys: { ...DEFAULT_HOTKEYS },
  confirmBeforeRegister: true,
  soundOnCapture: true,
  soundVolume: 60,
  launchAtLogin: false,
  automatic: false,
  pesFolder: "",
  pesTeamIds: {},
};

// ── Accelerator validation ───────────────────────────────────────────────────

/**
 * Electron accepts an accelerator string but will not tell you whether the
 * operating system actually granted it — registerGlobalShortcut just returns
 * false, with no reason. So the string is checked here first, and the caller
 * can say which half failed: a malformed shortcut, or one another program
 * already owns.
 */

const MODIFIERS = new Set(["Alt", "Control", "Ctrl", "Shift", "Super", "Meta", "Cmd", "Command", "CommandOrControl", "CmdOrCtrl", "AltGr"]);

const KEY_PATTERN = new RegExp(
  "^(" +
  // letters and digits
  "[A-Z0-9]" +
  // function keys
  "|F([1-9]|1[0-9]|2[0-4])" +
  // named keys Electron understands
  "|Space|Tab|Backspace|Delete|Insert|Return|Enter|Up|Down|Left|Right" +
  "|Home|End|PageUp|PageDown|Escape|Esc|Plus|numadd|numsub|numdec|numdiv|nummult" +
  "|num[0-9]" +
  ")$",
);

export interface AcceleratorCheck {
  ok: boolean;
  /** Why it was rejected, for the settings window to show verbatim. */
  reason?: "empty" | "no-key" | "unknown-key" | "modifier-only" | "needs-modifier";
}

/**
 * A bare letter or digit is rejected on purpose. A global shortcut is global:
 * bound to "K", it would fire while the user types their name into a chat box
 * in another window. At least one modifier keeps it out of the way. Function
 * keys are allowed alone, since they carry no text.
 */
export function checkAccelerator(accel: string): AcceleratorCheck {
  const raw = (accel || "").trim();
  if (!raw) return { ok: false, reason: "empty" };

  const parts = raw.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: false, reason: "empty" };

  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);

  if (MODIFIERS.has(key)) return { ok: false, reason: "modifier-only" };
  if (!KEY_PATTERN.test(key.toUpperCase()) && !KEY_PATTERN.test(key)) {
    return { ok: false, reason: "unknown-key" };
  }
  if (mods.some((m) => !MODIFIERS.has(m))) return { ok: false, reason: "no-key" };

  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
  if (mods.length === 0 && !isFunctionKey) return { ok: false, reason: "needs-modifier" };

  return { ok: true };
}

/** Actions sharing one shortcut, so the settings window can refuse to save. */
export function findConflicts(hotkeys: Record<CaptureAction, string>): CaptureAction[][] {
  const byAccel = new Map<string, CaptureAction[]>();
  for (const action of CAPTURE_ACTIONS) {
    const accel = (hotkeys[action] || "").trim();
    if (!accel) continue;
    const list = byAccel.get(accel) ?? [];
    list.push(action);
    byAccel.set(accel, list);
  }
  return [...byAccel.values()].filter((group) => group.length > 1);
}

// ── The draft a capture session builds up ────────────────────────────────────

export interface CapturedPlayer {
  name: string;
  rating?: number;
  detectedTab?: string;
  fields: { key: string; value: number }[];
  /** PES heat map, 14 rows × 10 columns of levels 0–4, attacking end first. */
  heatmap?: number[];
}

export interface MatchDraft {
  startedAt: number;
  competition: string;
  stage: string;
  /** "casa" | "fora" — resolved server-side from which side the crest is on. */
  location: string | null;
  opponent: string;
  homeTeam: string;
  awayTeam: string;
  lineup: { name: string; isGk?: boolean; isCaptain?: boolean }[];
  players: CapturedPlayer[];
  myScore: number | null;
  opponentScore: number | null;
  matchStats: Record<string, number>;
  /** Goals by the user's side, with the assist when the screen showed one. */
  goals: { minute: string; scorer: string; assist: string | null }[];
  /**
   * Goals conceded, kept so the match holds who scored them. The assist is
   * kept only so a goal the reader put on the wrong side can be moved back to
   * the user's list whole (see reconcileSides); the record does not use it.
   */
  opponentGoals: { minute: string; scorer: string; assist?: string | null }[];
  /** Changes made by the user's side. */
  substitutions: { minute: string; on: string | null; off: string | null }[];
  /**
   * Cards shown to the user's side. The opponent's are not kept: for the other
   * club the record holds the scorer of each goal and nothing else.
   */
  cards: { minute: string; player: string; kind: "yellow" | "secondYellow" | "red" }[];
  /** Pictures kept during this match, newest last. */
  screenshots: { url: string; takenAt: number }[];
  /** Anything the reader could not settle, surfaced before registering. */
  warnings: string[];
  /**
   * The other side's changes and cards, as read. Not registered: held so that
   * one the reader put in the wrong column can be moved to the user's side
   * once a line-up shows whose player it is (see reconcileSides).
   */
  opponentSubs?: { minute: string; on: string | null; off: string | null }[];
  opponentCards?: { minute: string; player: string; kind: "yellow" | "secondYellow" | "red" }[];
  /** PES "Plano de jogo", as the reader returned it (both sides). */
  pesGamePlan?: PesGamePlanRead;
  /** PES "Pontuação dos jogadores", merged over every scroll position. */
  pesRatings?: PesRatingsRead;
  /** The Sider match this draft belongs to, once the game reported one. */
  siderMatchId?: string;
  /** The game's own number for the competition, from Sider. The server knows its name. */
  pesTournamentId?: number;
}

export interface PesLineupRead {
  name: string;
  position: string;
  overall: number | null;
  x?: number;
  y?: number;
  captain?: boolean;
}
export interface PesSideRead { team: string; coach: string; formation: string; starters: PesLineupRead[]; bench: PesLineupRead[] }
export interface PesGamePlanRead { home: PesSideRead; away: PesSideRead }
export interface PesRatingRow { number: number | null; name: string; rating: number }
export interface PesRatingsRead {
  homeTeam: string; awayTeam: string;
  homeScore: number | null; awayScore: number | null;
  mvp: string;
  home: PesRatingRow[]; away: PesRatingRow[];
}

export function emptyDraft(): MatchDraft {
  return {
    startedAt: Date.now(),
    competition: "",
    stage: "",
    location: null,
    opponent: "",
    homeTeam: "",
    awayTeam: "",
    lineup: [],
    players: [],
    myScore: null,
    opponentScore: null,
    matchStats: {},
    goals: [],
    opponentGoals: [],
    substitutions: [],
    cards: [],
    screenshots: [],
    warnings: [],
  };
}

/**
 * Whether the draft holds enough to register.
 *
 * Deliberately permissive about detail and strict about identity: a match with
 * no player ratings is a thin but honest record, whereas one filed against the
 * wrong opponent or the wrong venue is wrong data that the user must later
 * find and repair by hand.
 */
export function draftBlockers(draft: MatchDraft): string[] {
  const blockers: string[] = [];
  if (!draft.opponent) blockers.push("opponent");
  if (!draft.location) blockers.push("location");
  if (draft.myScore == null || draft.opponentScore == null) blockers.push("score");
  return blockers;
}
