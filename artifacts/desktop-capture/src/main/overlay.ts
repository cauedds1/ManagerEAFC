import { BrowserWindow, screen } from "electron";
import { join } from "node:path";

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

  hudWindow = new BrowserWindow({
    ...displayBounds(),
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
    },
  });

  hudWindow.setAlwaysOnTop(true, "screen-saver");
  hudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hudWindow.setIgnoreMouseEvents(true, { forward: true });

  void hudWindow.loadFile(join(__dirname, "../renderer/hud.html"));
  hudWindow.once("ready-to-show", () => hudWindow?.showInactive());
  hudWindow.on("closed", () => { hudWindow = null; });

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
    frame: false,
    resizable: true,
    minimizable: false,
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

  void panelWindow.loadURL(baseUrl);
  panelWindow.on("closed", () => {
    panelWindow = null;
    if (mode === "panel") mode = "hidden";
  });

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
  panel.show();
  panel.focus();
}

/** Opens the panel on a specific page — the news composer, the squad, a match. */
export function showPanelAt(appUrl: string, path: string): void {
  const panel = createPanel(appUrl);
  const target = `${baseUrl}${path}`;
  // Only navigate when it is not already there: pressing the key twice must
  // not throw away a half-written article.
  if (panel.webContents.getURL() !== target) void panel.loadURL(target);
  showPanel();
}

export function hidePanel(): void {
  if (panelWindow && !panelWindow.isDestroyed()) panelWindow.hide();
  mode = hudWindow?.isVisible() ? "hud" : "hidden";
}

export function togglePanel(appUrl?: string): void {
  if (mode === "panel") hidePanel();
  else showPanel(appUrl);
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

  if (hudWasUp) hudWindow!.hide();
  if (panelWasUp) panelWindow!.hide();
  if (hudWasUp || panelWasUp) await new Promise((r) => setTimeout(r, 50));

  try {
    return await capture();
  } finally {
    if (hudWasUp) hudWindow!.showInactive();
    // The panel is restored without focus: the user pressed a capture key, so
    // they are looking at the game, and pulling focus back would interrupt it.
    if (panelWasUp) panelWindow!.showInactive();
  }
}

/** Keeps both windows on the display the player is using. */
export function followActiveDisplay(): void {
  const b = displayBounds();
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
  if (hudWindow && !hudWindow.isDestroyed()) hudWindow.destroy();
  if (panelWindow && !panelWindow.isDestroyed()) panelWindow.destroy();
  hudWindow = null;
  panelWindow = null;
  mode = "hidden";
}
