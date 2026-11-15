import { app, BrowserWindow, screen } from "electron";
import { join } from "node:path";
import { DEFAULT_PANEL_PATH, sameBounds, describeBounds } from "../shared/overlayPlan";
import { log } from "./log";

/**
 * The two windows that float over the game.
 *
 * They are separate because they need opposite behaviour, and one window
 * cannot be both. The HUD must never take focus or swallow a click; the panel
 * exists to be clicked. Earlier these shared a window, which meant the HUD was
 * never actually shown — the window was always displaying the web app.
 *
 * Keeping them apart also keeps a remote origin away from a local page: the
 * panel renders the live site, the HUD is ours, and neither can reach the
 * other's contents.
 *
 * ── A note on what "over the game" means ──
 *
 * Neither window is injected into the game. They are ordinary always-on-top
 * windows that the window manager draws above it, which works while the game
 * runs borderless windowed. In exclusive fullscreen the window manager has no
 * say and the game will flicker or drop out; that case is detected and the
 * user is told what to change.
 *
 * Taking focus does NOT minimise a borderless game: it keeps rendering and
 * simply stops receiving input, which is correct while someone is reading
 * their news. A game that pauses itself on focus loss is doing that on its
 * own, and nothing here can prevent it.
 */

export type OverlayMode = "hidden" | "hud" | "panel";

let hudWindow: BrowserWindow | null = null;
let panelWindow: BrowserWindow | null = null;
let mode: OverlayMode = "hidden";
let baseUrl = "";
/**
 * The address the panel was last told to open.
 *
 * Compared against this rather than against the page's live URL: the app
 * rewrites its own address as the user moves between tabs, so the live URL
 * almost never equals what was requested — and "not equal" used to mean
 * reloading, which threw away a half-written article on a second keypress.
 */
let loadedTarget = "";
let keepTimer: ReturnType<typeof setInterval> | null = null;
/**
 * Where the display is supposed to be, and whether it is supposed to be up.
 *
 * Remembered rather than read back from the window, because the thing being
 * guarded against is the system moving or hiding it behind our back — a game
 * that changes the screen's resolution when Alt+Tab returns to it resizes and
 * repositions every other window, and "where it is now" is exactly what cannot
 * be trusted afterwards.
 */
let hudBounds: Electron.Rectangle | null = null;
let hudWanted = false;
/** True while a capture has the display hidden on purpose. */
let capturing = false;
let screenWatched = false;
/** Set while quitting, so closing the panel's window is allowed to end it. */
let quitting = false;
app.on("before-quit", () => { quitting = true; });

function displayBounds() {
  // The display the cursor is on — in a multi-monitor setup, the one the game
  // is almost certainly running on.
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;
}

// ── HUD ──────────────────────────────────────────────────────────────────────

/**
 * Full-screen, transparent, click-through and never focusable.
 *
 * `focusable: false` is set at construction rather than toggled: a window that
 * can take focus for even a frame can steal a keystroke from the game, and
 * this one has no reason to ever hold one.
 */
export function createHud(): BrowserWindow {
  if (hudWindow && !hudWindow.isDestroyed()) return hudWindow;

  hudBounds = displayBounds();
  hudWindow = new BrowserWindow({
    ...hudBounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, "hudPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Sound has to work with nobody having clicked this window — it is
      // click-through and never focused — and while it is not on screen, which
      // is when the sound matters most: in exclusive fullscreen the display
      // cannot be drawn over the game, and a throttled hidden window would take
      // the one channel that still works down with it.
      autoplayPolicy: "no-user-gesture-required",
      backgroundThrottling: false,
    },
  });

  hudWindow.setAlwaysOnTop(true, "screen-saver");
  keepOnTop();
  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hudWindow.setIgnoreMouseEvents(true, { forward: true });

  void hudWindow.loadFile(join(__dirname, "../renderer/hud.html"));
  hudWindow.once("ready-to-show", () => { hudWanted = true; hudWindow?.showInactive(); });
  hudWindow.on("closed", () => { hudWindow = null; hudWanted = false; });

  // What happens to the display, written down as it happens. When it vanishes
  // after Alt+Tab the sequence — hidden, resized, moved — is the explanation,
  // and a log that only says "it disappeared" is not.
  const note = (ev: string) => () => {
    if (capturing || !hudWindow || hudWindow.isDestroyed()) return;
    log("[hud]", ev, describeBounds(hudWindow.getBounds()));
  };
  hudWindow.on("hide", note("hide"));
  hudWindow.on("show", note("show"));
  hudWindow.on("resize", note("resize"));
  hudWindow.on("move", note("move"));

  // A change of resolution or of the set of screens is the other thing Alt+Tab
  // on a fullscreen game does. Follow it, instead of staying at the old size.
  if (!screenWatched) {
    screenWatched = true;
    screen.on("display-metrics-changed", () => { log("[tela] resolucao ou escala mudou"); followActiveDisplay(); });
    screen.on("display-added", () => { log("[tela] monitor adicionado"); followActiveDisplay(); });
    screen.on("display-removed", () => { log("[tela] monitor removido"); followActiveDisplay(); });
  }

  return hudWindow;
}

/**
 * Pushes a toast to the display.
 *
 * @returns whether the display is actually on screen. It is not a formality:
 *          a game holding the display exclusively means nothing can be drawn
 *          over it, and the card goes nowhere. The caller is then the only
 *          thing that can reach the user, through a channel the game does not
 *          own — which is why this reports rather than assuming.
 */
export function toast(payload: unknown): boolean {
  const hud = createHud();
  if (!hud.isVisible()) hud.showInactive();
  hud.webContents.send("overlay:toast", payload);
  return hud.isVisible();
}

/**
 * Keeps the overlay above the game after the game takes the foreground back.
 *
 * "Always on top" is not a permanent rank, it is a band: every window that asks
 * for it sits in the same one, and inside the band the order is whoever
 * asserted it last. A game that re-pins itself when Alt+Tab returns to it —
 * most borderless ones do — climbs above windows that asked only once, at
 * startup. That is exactly what Alt+Tab looks like: the overlay worked until
 * the game was left and came back, and then it was underneath.
 *
 * So it is asked again, once a second, while a window is on screen. Neither
 * call activates anything: the HUD must never take a keystroke from the game,
 * and a window raised without activation cannot.
 */
function raise(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  win.setAlwaysOnTop(true, "screen-saver");
  win.moveTop();
}

/**
 * Puts the display back if the system moved, resized or hid it.
 *
 * Raising it (below) fixes one way of disappearing — a game climbing above it.
 * It does nothing for another: the display still on top, but no longer covering
 * the screen the game is on, because the resolution changed under it. That
 * looks identical from the chair, and is repaired differently.
 */
function watchHud(): void {
  const hud = hudWindow;
  if (!hud || hud.isDestroyed() || capturing) return;

  if (hudWanted && !hud.isVisible()) {
    log("[hud] estava escondida; mostrando de novo");
    hud.showInactive();
  }
  if (hud.isVisible() && hudBounds) {
    const now = hud.getBounds();
    if (!sameBounds(now, hudBounds)) {
      log("[hud] fora do lugar:", describeBounds(now), "→", describeBounds(hudBounds));
      hud.setBounds(hudBounds);
    }
  }
  raise(hud);
}

function keepOnTop(): void {
  if (keepTimer) return;
  keepTimer = setInterval(() => { watchHud(); raise(panelWindow); }, 1000);
}

/**
 * Plays a cue through the display's window.
 *
 * Deliberately does NOT raise the window: a sound has no business making the
 * display visible, and it must work when the window is hidden.
 */
export function playSound(cue: string, volume: number): void {
  const hud = createHud();
  hud.webContents.send("overlay:sound", { cue, volume });
}

/** Pushes the automatic-mode indicator; null removes it. */
export function setStatus(pill: unknown): void {
  const hud = createHud();
  // The pill is drawn, so it needs the window up — unlike a sound.
  if (pill && !hud.isVisible()) hud.showInactive();
  hud.webContents.send("overlay:status", pill);
}

/**
 * What the overlay's windows look like to the system, as one line for the log.
 *
 * "Visible" is not the same as "seen": Electron reports a window visible
 * whether or not a game is covering it. What can be written down is whether the
 * window believes it is on top, where it thinks it is, and whether it has
 * focus — which is what is needed to compare against what the user actually
 * sees on screen.
 */
export function overlayDebug(): string {
  const d = (w: BrowserWindow | null): string => {
    if (!w || w.isDestroyed()) return "nao existe";
    const b = w.getBounds();
    return `visivel=${w.isVisible()} topo=${w.isAlwaysOnTop()} minimizada=${w.isMinimized()} foco=${w.isFocused()} ${b.width}x${b.height}@${b.x},${b.y}`;
  };
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const ds = display.bounds;
  return `hud: ${d(hudWindow)} | painel: ${d(panelWindow)} | tela: ${ds.width}x${ds.height}@${ds.x},${ds.y} escala=${display.scaleFactor}`;
}

/** Whether the heads-up display is currently on screen at all. */
export function hudReachedScreen(): boolean {
  return Boolean(hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible());
}

/**
 * Retires whatever card is on a channel.
 *
 * Only busy cards need this — they are raised with no expiry, so the thing
 * that started one has to end it. Raising the HUD here would be wrong: there is
 * nothing to show.
 */
export function clearToast(channel: string): void {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  hudWindow.webContents.send("overlay:clear", channel);
}

// ── Panel ────────────────────────────────────────────────────────────────────

/**
 * The web app over the game: news, squad, table — whatever the user wants to
 * do without alt-tabbing.
 *
 * Deliberately not full-screen. A panel covering the whole display hides the
 * match completely and feels like leaving the game, which is the thing this
 * is meant to avoid. It takes a tall centred column and the pitch stays
 * visible around it.
 */
export function createPanel(appUrl: string): BrowserWindow {
  baseUrl = appUrl.replace(/\/+$/, "");
  if (panelWindow && !panelWindow.isDestroyed()) return panelWindow;

  const b = displayBounds();
  const width = Math.min(1100, Math.round(b.width * 0.62));
  const height = Math.round(b.height * 0.86);

  panelWindow = new BrowserWindow({
    x: b.x + Math.round((b.width - width) / 2),
    y: b.y + Math.round((b.height - height) / 2),
    width,
    height,
    // A native frame, so the user has the buttons they expect. A frameless
    // window had nothing to click and only Escape to dismiss it, which is
    // how "I cannot minimise this" came about.
    frame: true,
    title: "FC Career Hub",
    autoHideMenuBar: true,
    resizable: true,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: "#07070c",
    show: false,
    webPreferences: {
      preload: join(__dirname, "panelPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Its own session, so the site's cookies here never mix with anything
      // else the client holds.
      partition: "persist:overlay",
    },
  });

  panelWindow.setAlwaysOnTop(true, "screen-saver");
  panelWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  panelWindow.setMenu(null);

  // Minimise and close both mean "get out of my way", and for a window that
  // keeps its state — a draft, a conversation — hiding is the right answer to
  // both. A real minimise on a window with no taskbar entry would also strand
  // it: nothing on screen would bring it back.
  // The minimise event cannot be cancelled, so the window is allowed to
  // minimise and is hidden on the way out; showing it again restores it first.
  panelWindow.on("minimize", () => hidePanel());
  panelWindow.on("close", (e: Electron.Event) => {
    if (quitting) return;
    e.preventDefault();
    hidePanel();
  });
  panelWindow.on("closed", () => {
    panelWindow = null;
    loadedTarget = "";
    if (mode === "panel") mode = "hidden";
  });

  // Nothing is loaded here. The first show decides what to load, because that
  // is the moment the login and the career are known — loading the site at
  // startup opened it signed out, on the landing page.

  // Escape closes it, because a frameless window has no close button and the
  // user's hands are already on the keyboard.
  panelWindow.webContents.on("before-input-event", (_e, input) => {
    if (input.type === "keyDown" && input.key === "Escape") hidePanel();
  });

  return panelWindow;
}

export function showPanel(appUrl?: string): void {
  const panel = createPanel(appUrl ?? baseUrl);
  mode = "panel";
  if (panel.isMinimized()) panel.restore();
  panel.show();
  panel.moveTop();
  panel.focus();
}

/**
 * Opens the panel on an address built by the caller.
 *
 * The caller builds it (see `panelTarget`) because only it knows the career.
 * Navigates only when the request CHANGED: pressing the key twice must not
 * throw away a half-written article.
 */
export function showPanelAt(appUrl: string, target: string): void {
  const panel = createPanel(appUrl);
  if (loadedTarget !== target) {
    loadedTarget = target;
    void panel.loadURL(target);
  }
  showPanel();
}

/**
 * Forgets what was loaded, so the next show reloads from scratch.
 *
 * Called when the account, key or career changes: the page still on screen
 * belongs to the old one.
 */
export function invalidatePanel(): void {
  loadedTarget = "";
}

export { DEFAULT_PANEL_PATH };

export function hidePanel(): void {
  if (panelWindow && !panelWindow.isDestroyed()) panelWindow.hide();
  mode = hudWindow?.isVisible() ? "hud" : "hidden";
}

export function togglePanel(appUrl: string, target: string): void {
  if (mode === "panel") hidePanel();
  else showPanelAt(appUrl, target);
}

export function getMode(): OverlayMode {
  return mode;
}

/** Whether the panel actually reached the screen. A window that was told to
 *  show and did not means something holds the display exclusively. */
export function panelReachedScreen(): boolean {
  return Boolean(panelWindow && !panelWindow.isDestroyed() && panelWindow.isVisible());
}

// ── Captures ─────────────────────────────────────────────────────────────────

/**
 * Hides both windows for the duration of a capture.
 *
 * Without this the screenshot contains the overlay: the HUD sits over the part
 * of the screen a reader needs, and a confirmation from the previous capture
 * would be read as part of the next one.
 *
 * The wait is one compositor frame, not a guess at how long anything takes — a
 * window told to hide is still on screen until the next frame is composited.
 */
export async function withOverlayHidden<T>(capture: () => Promise<T>): Promise<T> {
  const hudWasUp = Boolean(hudWindow && !hudWindow.isDestroyed() && hudWindow.isVisible());
  const panelWasUp = panelReachedScreen();

  capturing = true;
  if (hudWasUp) hudWindow!.hide();
  if (panelWasUp) panelWindow!.hide();
  if (hudWasUp || panelWasUp) await new Promise((r) => setTimeout(r, 50));

  try {
    return await capture();
  } finally {
    capturing = false;
    if (hudWasUp) hudWindow!.showInactive();
    // The panel is restored without focus: the user pressed a capture key, so
    // they are looking at the game, and pulling focus back would interrupt it.
    if (panelWasUp) panelWindow!.showInactive();
  }
}

/** Keeps both windows on the display the player is using. */
export function followActiveDisplay(): void {
  const b = displayBounds();
  hudBounds = b;
  if (hudWindow && !hudWindow.isDestroyed()) hudWindow.setBounds(b);
  if (panelWindow && !panelWindow.isDestroyed()) {
    const width = Math.min(1100, Math.round(b.width * 0.62));
    const height = Math.round(b.height * 0.86);
    panelWindow.setBounds({
      x: b.x + Math.round((b.width - width) / 2),
      y: b.y + Math.round((b.height - height) / 2),
      width, height,
    });
  }
}

export function destroyOverlay(): void {
  if (keepTimer) clearInterval(keepTimer);
  keepTimer = null;
  if (hudWindow && !hudWindow.isDestroyed()) hudWindow.destroy();
  if (panelWindow && !panelWindow.isDestroyed()) panelWindow.destroy();
  hudWindow = null;
  panelWindow = null;
  mode = "hidden";
}
