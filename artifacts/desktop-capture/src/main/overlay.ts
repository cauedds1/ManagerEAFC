import { BrowserWindow, screen, globalShortcut } from "electron";
import { join } from "node:path";

/**
 * In-game overlay.
 *
 * A note on what this is NOT. A true injected overlay — the kind Steam and
 * Discord draw inside the game — hooks the graphics API from inside the game's
 * own process. EA FC ships kernel-level anti-cheat, and code injected into it
 * is indistinguishable from a cheat: likely blocked, and plausibly a ban. No
 * feature is worth getting users banned from the game the product exists to
 * track. So nothing here injects, hooks, or reads the game's memory.
 *
 * What it is instead: an ordinary always-on-top window, drawn over the game by
 * the window manager. That works with the game in borderless windowed mode,
 * which is how most people run it anyway. In exclusive fullscreen the window
 * manager has no say, and the game will flicker or minimise when the overlay
 * appears — so that case is detected and the user is told, rather than left
 * wondering why their game keeps dropping out.
 *
 * Two modes, because they need opposite behaviour:
 *
 *   hud   — click-through and never focused. Shows what a capture read, and
 *           disappears. Input goes straight to the game; the player does not
 *           notice it is there.
 *
 *   panel — focused and interactive, holding the full web app. The game keeps
 *           rendering behind it but stops receiving input, which is correct:
 *           the user is reading, not playing.
 */

export type OverlayMode = "hidden" | "hud" | "panel";

let overlay: BrowserWindow | null = null;
let mode: OverlayMode = "hidden";

function displayBounds() {
  // The display the cursor is on, which is the one the game is almost
  // certainly running on in a multi-monitor setup.
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;
}

export function createOverlay(appUrl: string): BrowserWindow {
  if (overlay && !overlay.isDestroyed()) return overlay;

  const bounds = displayBounds();

  overlay = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // Shown explicitly once it has loaded, so the first frame is never a
    // transparent rectangle flashing over the game.
    show: false,
    // Taking focus on creation would pull the player out of a match they are
    // in the middle of.
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: join(__dirname, "overlayPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      // The panel loads the live web app, so this window renders a remote
      // origin. It gets no Node access and no shared session with anything
      // else in the client.
      sandbox: true,
      partition: "persist:overlay",
    },
  });

  // "screen-saver" is the highest level Electron offers, and the only one that
  // reliably sits above a borderless game window on Windows.
  overlay.setAlwaysOnTop(true, "screen-saver");
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  void overlay.loadURL(appUrl);
  overlay.on("closed", () => { overlay = null; mode = "hidden"; });

  return overlay;
}

/**
 * Click-through: the mouse reaches the game, not the overlay.
 *
 * `forward` keeps move events coming to the renderer so the HUD can still
 * react to where the cursor is, without ever swallowing a click.
 */
function setClickThrough(on: boolean): void {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.setIgnoreMouseEvents(on, { forward: true });
  overlay.setFocusable(!on);
}

export function showHud(): void {
  if (!overlay || overlay.isDestroyed()) return;
  mode = "hud";
  setClickThrough(true);
  overlay.showInactive(); // never steals focus from the game
  overlay.webContents.send("overlay:mode", "hud");
}

export function showPanel(): void {
  if (!overlay || overlay.isDestroyed()) return;
  mode = "panel";
  setClickThrough(false);
  overlay.show();
  overlay.focus();
  overlay.webContents.send("overlay:mode", "panel");
}

export function hideOverlay(): void {
  if (!overlay || overlay.isDestroyed()) return;
  mode = "hidden";
  overlay.hide();
  overlay.webContents.send("overlay:mode", "hidden");
}

/**
 * Opens the panel on a specific page of the app.
 *
 * The news composer is the app's own screen, reached by its own URL, so there
 * is nothing to rebuild here — and nothing that can drift out of step with the
 * version on the web.
 */
export function showPanelAt(appUrl: string, path: string): void {
  if (!overlay || overlay.isDestroyed()) return;
  const target = `${appUrl.replace(/\/+$/, "")}${path}`;
  // Only navigate when it is not already there, so pressing the key twice does
  // not throw away a half-written article.
  if (overlay.webContents.getURL() !== target) void overlay.loadURL(target);
  showPanel();
}

export function togglePanel(): void {
  if (mode === "panel") hideOverlay();
  else showPanel();
}

export function getMode(): OverlayMode {
  return mode;
}

/**
 * Hides the overlay for the duration of a screen capture.
 *
 * Without this the capture includes the overlay itself — the HUD sits over the
 * exact part of the screen the reader needs, and a confirmation toast from the
 * previous capture would be read as part of the next one.
 *
 * The delay is a compositor frame, not a guess at how long anything takes: a
 * window that has been told to hide is still on screen until the next frame is
 * composited.
 */
export async function withOverlayHidden<T>(capture: () => Promise<T>): Promise<T> {
  const wasVisible = overlay && !overlay.isDestroyed() && overlay.isVisible();
  const previous = mode;

  if (wasVisible) {
    overlay!.hide();
    await new Promise((r) => setTimeout(r, 50));
  }

  try {
    return await capture();
  } finally {
    if (wasVisible) {
      if (previous === "panel") showPanel();
      else showHud();
    }
  }
}

/**
 * Whether the game is in exclusive fullscreen, where an always-on-top window
 * cannot be drawn over it.
 *
 * There is no direct way to ask, so this infers it: when the overlay is told
 * to show and does not end up visible, something is holding the display
 * exclusively. The caller turns that into one clear instruction — switch the
 * game to borderless windowed — instead of leaving the user with an overlay
 * that silently does nothing.
 */
export function overlayReachedScreen(): boolean {
  return Boolean(overlay && !overlay.isDestroyed() && overlay.isVisible());
}

/** Keeps the overlay on the display the player is actually using. */
export function followActiveDisplay(): void {
  if (!overlay || overlay.isDestroyed()) return;
  const bounds = displayBounds();
  overlay.setBounds(bounds);
}

export function destroyOverlay(): void {
  globalShortcut.unregisterAll();
  if (overlay && !overlay.isDestroyed()) overlay.destroy();
  overlay = null;
  mode = "hidden";
}
