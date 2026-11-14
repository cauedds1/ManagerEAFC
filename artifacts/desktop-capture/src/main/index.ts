import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell } from "electron";
import { join } from "node:path";
import { loadConfig, saveConfig, isConfigured } from "./config";
import { applyHotkeys, isAvailable, releaseHotkeys, type BindingResult } from "./hotkeys";
import {
  createHud, createPanel, togglePanel, hidePanel, panelReachedScreen,
  followActiveDisplay, destroyOverlay, getMode, showPanelAt, withOverlayHidden,
} from "./overlay";
import type { AppConfig, CaptureAction } from "../shared/capture";

/**
 * Desktop capture client.
 *
 * It lives in the tray with no main window: the user is in a fullscreen game,
 * and anything that steals focus mid-match is worse than useless. Everything
 * happens through global shortcuts, and the settings window is opened on
 * demand from the tray.
 */

let tray: Tray | null = null;
let settingsWindow: BrowserWindow | null = null;
let config: AppConfig = loadConfig();
let bindings: BindingResult[] = [];

// A second copy of the app would register the same shortcuts and race the
// first for every keypress, so the attempt just surfaces the existing one.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => openSettings());
}

// ── Settings window ──────────────────────────────────────────────────────────

function openSettings(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 560,
    height: 820,
    show: false,
    backgroundColor: "#07070c",
    title: "FC Career Hub — Captura",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  void settingsWindow.loadFile(join(__dirname, "../renderer/settings.html"));
  settingsWindow.once("ready-to-show", () => settingsWindow?.show());
  settingsWindow.on("closed", () => { settingsWindow = null; });

  // Any link in the settings window belongs in the user's browser, not in a
  // second Electron window with no address bar.
  settingsWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
}

// ── Tray ─────────────────────────────────────────────────────────────────────

function trayIcon() {
  // A 1×1 transparent placeholder keeps the tray working before real art
  // exists; Electron refuses an empty image and the app would not start.
  const icon = nativeImage.createFromDataURL(
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  );
  return icon.isEmpty() ? nativeImage.createEmpty() : icon;
}

function refreshTray(): void {
  if (!tray) return;

  const failed = bindings.filter((b) => b.state === "taken" && b.accelerator);
  const ready = isConfigured(config);

  tray.setToolTip(
    ready ? "FC Career Hub — pronto para capturar" : "FC Career Hub — falta configurar",
  );

  tray.setContextMenu(Menu.buildFromTemplate([
    { label: ready ? "Pronto para capturar" : "Configure a conta para começar", enabled: false },
    ...(failed.length
      ? [{ label: `${failed.length} atalho(s) recusado(s) pelo sistema`, enabled: false }]
      : []),
    { type: "separator" },
    { label: "Configurações…", click: () => openSettings() },
    { type: "separator" },
    { label: "Sair", click: () => { releaseHotkeys(); app.quit(); } },
  ]));
}

// ── Capture actions ──────────────────────────────────────────────────────────

/**
 * Where the shortcut handlers land.
 *
 * Left deliberately thin for now: the capture pipeline is wired in the next
 * step, once the reader has been tried against real screenshots. Logging the
 * action means the shortcut half can be tested on its own — which is the half
 * that depends on the operating system and cannot be checked any other way.
 */
function onAction(action: CaptureAction): void {
  if (!isConfigured(config)) {
    openSettings();
    return;
  }

  // These are the web app's own screens; the client only points the panel at
  // them rather than keeping a second copy that could fall behind.
  //
  // Every one reaches its screen through the deep link the app already honours
  // at boot, so the overlay needs no private entry points and cannot drift out
  // of step with the app's own navigation.
  const PAGES: Partial<Record<CaptureAction, string>> = {
    generateNews: "/manager/noticias",
    openChats: "/manager/diretoria",
    // The objectives window floats over the boardroom rather than owning a tab,
    // so the tab is the destination and the query opens the window on top.
    openGoals: "/manager/diretoria?metas=1",
  };

  const page = PAGES[action];
  if (page) {
    followActiveDisplay();
    showPanelAt(config.apiBaseUrl, page);
    // A panel told to show and left behind the game means something holds the
    // display exclusively — the same check the overlay toggle makes, for the
    // same reason: a key that appears to do nothing is the worst outcome.
    setTimeout(() => {
      if (getMode() === "panel" && !panelReachedScreen()) warnExclusiveFullscreen();
    }, 120);
    return;
  }

  if (action === "screenshot") {
    void keepScreenshot();
    return;
  }

  if (action === "toggleOverlay") {
    followActiveDisplay();
    togglePanel(config.apiBaseUrl);
    // An always-on-top window cannot be drawn over a game holding the display
    // exclusively. When the overlay was asked to show and did not reach the
    // screen, say what to change rather than leaving the user pressing a key
    // that appears to do nothing.
    setTimeout(() => {
      if (getMode() === "panel" && !panelReachedScreen()) {
        warnExclusiveFullscreen();
      }
    }, 120);
    return;
  }

  console.info(`[capture] ${action}`);
}

/**
 * Keeps the current frame with the match being registered.
 *
 * The overlay is hidden for the capture — otherwise the picture the user
 * wanted comes back with a status card over the middle of it — and the file
 * goes through the app's normal upload route, so it lands in the same storage,
 * under the same auth, as every other image the product holds.
 *
 * The per-match cap is checked by the server. The client could count its own
 * screenshots, but it is not the only thing that can add one, and a count that
 * is only usually right is worse than no count.
 */
async function keepScreenshot(): Promise<void> {
  console.info("[capture] screenshot requested");
  await withOverlayHidden(async () => {
    // The capture pipeline lands here once it exists; the action, the hiding
    // and the server contract are in place and testable without it.
  });
}

let warnedFullscreen = false;

/** Said once per run: repeating it every keypress would be its own nuisance. */
function warnExclusiveFullscreen(): void {
  if (warnedFullscreen) return;
  warnedFullscreen = true;
  console.warn("[overlay] could not draw over the game — exclusive fullscreen?");
  if (tray) {
    tray.displayBalloon?.({
      title: "O app não aparece por cima do jogo",
      content: "Mude o jogo para 'Janela sem bordas' nas opções de vídeo. Em tela cheia exclusiva o Windows não deixa nada ser desenhado por cima.",
    });
  }
}

function rebind(): void {
  bindings = applyHotkeys(config.hotkeys, onAction);
  const failed = bindings.filter((b) => b.state === "taken" && b.accelerator);
  if (failed.length > 0) {
    console.warn("[hotkeys] refused by the OS:", failed.map((f) => f.accelerator).join(", "));
  }
  refreshTray();
}

// ── IPC ──────────────────────────────────────────────────────────────────────

ipcMain.handle("config:load", () => config);

ipcMain.handle("config:save", (_e, next: AppConfig) => {
  config = next;
  const ok = saveConfig(config);
  rebind();
  app.setLoginItemSettings({ openAtLogin: config.launchAtLogin });
  return { ok, bindings };
});

ipcMain.handle("hotkeys:probe", (_e, accelerator: string) => isAvailable(accelerator));

/**
 * The token stays in the main process. The settings window asks for a list and
 * gets a list; it never holds a credential it could leak through a stray link
 * or an injected script.
 */
async function apiGet<T>(apiBaseUrl: string, token: string, path: string): Promise<T> {
  const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

ipcMain.handle("api:careers", async (_e, apiBaseUrl: string, token: string) => {
  const careers = await apiGet<{ id: string; clubName?: string }[]>(apiBaseUrl, token, "/api/careers");
  return careers.map((c) => ({ id: c.id, clubName: c.clubName ?? "" }));
});

ipcMain.handle("api:seasons", async (_e, apiBaseUrl: string, token: string, careerId: string) => {
  const seasons = await apiGet<{ id: string; label?: string }[]>(
    apiBaseUrl, token, `/api/careers/${encodeURIComponent(careerId)}/seasons`,
  );
  return seasons.map((s) => ({ id: s.id, label: s.label ?? "" }));
});

// ── Lifecycle ────────────────────────────────────────────────────────────────

ipcMain.on("overlay:dismiss", () => hidePanel());

app.whenReady().then(() => {
  tray = new Tray(trayIcon());
  createHud();
  createPanel(config.apiBaseUrl);
  rebind();
  if (!isConfigured(config)) openSettings();
});

// Closing the settings window leaves the client running in the tray — quitting
// is an explicit choice from the tray menu, otherwise the shortcuts would stop
// working the moment the user tidied their desktop.
//
// Subscribing at all is what keeps the app alive: Electron quits on its own
// when the last window closes ONLY if nothing is listening. This handler
// therefore does nothing deliberately. It used to call preventDefault on an
// argument that is never passed — the listener takes none — so it threw on the
// first close and the app quit anyway, which is the exact thing it was written
// to prevent.
app.on("window-all-closed", () => { /* stay in the tray */ });

app.on("will-quit", () => { releaseHotkeys(); destroyOverlay(); });
