import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell } from "electron";
import { join, dirname } from "node:path";
import { loadConfig, saveConfig, isConfigured } from "./config";
import { applyHotkeys, isAvailable, releaseHotkeys, type BindingResult } from "./hotkeys";
import {
  createHud, createPanel, togglePanel, hidePanel, panelReachedScreen,
  followActiveDisplay, destroyOverlay, getMode, showPanelAt, withOverlayHidden,
  invalidatePanel, playSound, setStatus, overlayDebug,
} from "./overlay";
import { queryScreenMode } from "./fullscreen";
import { ensureOverlaySession, currentOverlaySession, forgetOverlaySession } from "./overlaySession";
import { panelTarget, isSiteOrigin, DEFAULT_PANEL_PATH } from "../shared/overlayPlan";
import { keyTail } from "../shared/connectPlan";
import {
  emptyDraft, MAX_SCREENSHOTS_PER_MATCH,
  type AppConfig, type CaptureAction, type MatchDraft, type PesGamePlanRead, type PesRatingsRead,
} from "../shared/capture";
import {
  endpointFor, applyKickoff, applyMatchStats, applyPlayers, applyMatchEvents, applyGamePlan, applyRatings,
  draftSummary, draftIsComplete, missingFromDraft, draftWarnings, goalsSummary, cardsSummary,
} from "../shared/capturePlan";
import { grabScreen, postJson, postImage, listWindows, guessGameWindow, probeFromGrab, probeTitle, type ApiFailure, type Grab, type Probe } from "./capture";
import { readHeatmap } from "../shared/heatmap";
import { findPesFolder, startSiderWatch, stopSiderWatch } from "./siderWatch";
import { applySider, mySideOf, reconcileSides, siderWarnings, teamIdToLink, type SiderMatch } from "../shared/siderMatch";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { startWatching, stopWatching, isWatching, matchFinished, watchStatus, setWatchedClub, retryScreen, identifyProbe } from "./watchLoop";
import { stopOcr } from "./ocr";
import { soundFor, normalizeVolume, cueDuration, type SoundCue } from "../shared/soundCues";
import { pillFor } from "../shared/autoPill";
import type { Toast } from "../shared/toastCopy";
import { makeBorderless } from "./borderless";
import { toast as rawToast, clearToast, hudReachedScreen } from "./overlay";
import { log, logFilePath } from "./log";
import { toasts } from "../shared/toastCopy";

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

/**
 * The match being built up, or null between matches.
 *
 * Deliberately in memory only. A draft that survived a restart would be a draft
 * the user forgot about, and registering a half-read match from two days ago is
 * worse than losing one that was still on screen.
 */
let draft: MatchDraft | null = null;

// ---------------------------------------------------------------------------
// The match as the game reported it (FC Career Hub Sider module).
// ---------------------------------------------------------------------------
let siderMatch: SiderMatch | null = null;
/** Matches already registered or thrown away: a late file update must not bring them back. */
const siderDone = new Set<string>();
/** A finished match older than this, found when the app starts, is yesterday's. */
const SIDER_STALE_SECONDS = 3 * 3600;

function siderSide(d: MatchDraft) {
  if (!siderMatch || d.siderMatchId !== siderMatch.id) return null;
  return mySideOf(siderMatch, config.pesTeamIds[config.careerId] ?? null, d);
}

/** The game's score and the user's side, re-applied whenever either may have changed. */
function syncSider(): void {
  if (!draft || !siderMatch || draft.siderMatchId !== siderMatch.id) return;
  const side = siderSide(draft);
  draft = reconcileSides(applySider(draft, siderMatch, side), siderMatch, side);
  if (side && config.careerId && config.pesTeamIds[config.careerId] == null) {
    const id = teamIdToLink(siderMatch, side);
    if (id != null) {
      config.pesTeamIds = { ...config.pesTeamIds, [config.careerId]: id };
      saveConfig(config);
      log("[sider] time do PES", String(id), "ligado a carreira", config.careerId);
    }
  }
}

/** Everything the draft warns about, plus where the game's record disagrees with the screens. */
function allWarnings(d: MatchDraft | null): string[] {
  if (!d) return draftWarnings(d);
  return [...draftWarnings(d), ...siderWarnings(d, siderMatch && d.siderMatchId === siderMatch.id ? siderMatch : null, siderSide(d))];
}

/** A draft left unregistered when a new match began: kept on disk, never just dropped. */
function archiveDraft(d: MatchDraft): void {
  try {
    const dir = join(app.getPath("userData"), "rascunhos");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `partida-${d.startedAt}.json`), JSON.stringify(d, null, 2), "utf8");
  } catch (e) {
    log("[sider] nao consegui guardar o rascunho:", String(e));
  }
}

/**
 * Finished matches the user moved on from without registering, oldest first.
 *
 * Alt+0 files these before the match in progress: starting the next match used
 * to push the last one aside, and the key then sent the new, empty one. Kept
 * in a file so that closing the app does not lose them either.
 */
let unregistered: MatchDraft[] = [];
const unregisteredFile = (): string => join(app.getPath("userData"), "pendentes.json");
function saveUnregistered(): void {
  try { writeFileSync(unregisteredFile(), JSON.stringify(unregistered), "utf8"); }
  catch (e) { log("[pendentes] nao consegui guardar:", String(e)); }
}
function loadUnregistered(): void {
  try {
    const saved = JSON.parse(readFileSync(unregisteredFile(), "utf8")) as unknown;
    if (Array.isArray(saved)) unregistered = saved as MatchDraft[];
  } catch { /* none yet */ }
  if (unregistered.length > 0) log("[pendentes]", unregistered.length, "partida(s) por registrar");
}

/** A new match seen while the last one's screens were still being read. */
let pendingSider: SiderMatch | null = null;

function hasContent(d: MatchDraft): boolean {
  return !!d.pesGamePlan || !!d.pesRatings || d.players.length > 0 || d.goals.length > 0 || d.opponentGoals.length > 0 || Object.keys(d.matchStats).length > 0 || d.lineup.length > 0;
}

function onSiderMatch(sm: SiderMatch): void {
  if (config.game !== "pes" || siderDone.has(sm.id)) return;
  const isNew = !siderMatch || siderMatch.id !== sm.id;
  // Screens still in the queue belong to the match they were taken in. The
  // switch waits for them; runCaptureQueue makes it when it gets there.
  if (isNew && siderMatch && (queueRunning || captureQueue.length > 0)) {
    if (pendingSider?.id !== sm.id) log("[sider] partida nova espera a fila:", sm.id);
    pendingSider = sm;
    return;
  }
  switchSider(sm, isNew);
}

function flushPendingSider(): void {
  const sm = pendingSider;
  pendingSider = null;
  if (sm && !siderDone.has(sm.id)) switchSider(sm, !siderMatch || siderMatch.id !== sm.id);
}

function switchSider(sm: SiderMatch, isNew: boolean): void {
  const before = siderMatch;
  const wasOver = !isNew && siderMatch?.state === "fim";
  if (isNew && sm.state === "fim" && Date.now() / 1000 - sm.updatedAt > SIDER_STALE_SECONDS) return;
  siderMatch = sm;
  if (isNew) {
    log("[sider] partida nova:", sm.id, "torneio", String(sm.tournamentId), sm.stadium);
    if (draft && draft.siderMatchId && draft.siderMatchId !== sm.id && hasContent(draft)) {
      archiveDraft(draft);
      const over = (before?.id === draft.siderMatchId && before.state === "fim") || !!draft.pesRatings;
      if (over) { unregistered.push(draft); saveUnregistered(); }
      toast(over ? toasts.siderHeld() : toasts.siderArchived());
      draft = null;
    }
    if (!draft || (draft.siderMatchId && draft.siderMatchId !== sm.id)) {
      cancelAutoRegister();
      resetAutoStats();
      matchFinished();
      draft = emptyDraft();
    }
    draft = { ...draft, siderMatchId: sm.id };
    toast(toasts.siderNewMatch(sm.homeTeamId, sm.awayTeamId));
  } else if (!draft) {
    draft = { ...emptyDraft(), siderMatchId: sm.id };
  }
  // Set on every update: the module can learn the number a moment after the match.
  if (draft && draft.siderMatchId === sm.id && sm.tournamentId != null) {
    draft = { ...draft, pesTournamentId: sm.tournamentId };
  }
  syncSider();
  if (sm.state === "fim" && !wasOver) {
    toast(toasts.siderFullTime(`${sm.homeScore} x ${sm.awayScore}`));
  }
}

function startSider(): void {
  if (config.game !== "pes") { stopSiderWatch(); return; }
  const folder = findPesFolder(config.pesFolder);
  if (!folder) { log("[sider] pasta do PES com o modulo do FC Career Hub nao encontrada"); return; }
  startSiderWatch(folder, onSiderMatch);
}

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

/**
 * The tray icon.
 *
 * This app has no window of its own: the tray is the only way to reach the
 * settings, so an icon nobody can see means a user who cannot configure or
 * quit it. It used to be a 1×1 transparent pixel, which is exactly that.
 *
 * Loaded from dist rather than bundled as a data URL so the same file serves
 * the tray and the installer, and .ico on Windows because the tray scales it
 * to whatever the taskbar is using and a single-size PNG goes soft.
 */
function trayIcon() {
  const name = process.platform === "win32" ? "icon.ico" : "icon.png";
  const icon = nativeImage.createFromPath(join(__dirname, "..", name));
  // A missing or unreadable file must not stop the app from starting — but it
  // is worth saying, because the symptom is an invisible tray icon.
  if (icon.isEmpty()) {
    console.warn(`[tray] ${name} não encontrado em dist — ícone invisível na bandeja`);
    return nativeImage.createEmpty();
  }
  return icon;
}

function refreshTray(): void {
  if (!tray) return;

  const failed = bindings.filter((b) => b.state === "taken" && b.accelerator);
  const ready = isConfigured(config);

  tray.setToolTip(
    ready ? "FC Career Hub — pronto para capturar" : "FC Career Hub — falta configurar",
  );

  tray.setContextMenu(Menu.buildFromTemplate([
    // The version, first. Which build is running is the first question in any
    // report, and a downloaded installer that was blocked or never run leaves
    // the user on the previous one without any way to tell.
    { label: `FC Career Hub ${app.getVersion()}`, enabled: false },
    { type: "separator" },
    { label: ready ? "Pronto para capturar" : "Configure a conta para começar", enabled: false },
    ...(failed.length
      ? [{ label: `${failed.length} atalho(s) recusado(s) pelo sistema`, enabled: false }]
      : []),
    { type: "separator" },
    {
      label: isWatching() ? "Modo automático: ligado" : "Modo automático: desligado",
      type: "checkbox",
      checked: isWatching(),
      click: () => { void setAutomatic(!isWatching()); },
    },
    { type: "separator" },
    {
      // In the tray as well as on a shortcut: a user whose overlay never
      // appears cannot be told to press a key, because a key that appears to
      // do nothing is what they came here about.
      label: "Deixar o jogo sem bordas",
      enabled: Boolean(config.gameWindow),
      click: () => { void goBorderless(); },
    },
    { label: "Testar o aviso na tela", click: () => testOverlay() },
    { label: "Testar os sons", click: () => { void playAllCues(config.soundVolume); } },
    { label: "Abrir a pasta de diagnóstico", click: () => { void shell.openPath(dirname(logFilePath())); } },
    { type: "separator" },
    { label: "Configurações…", click: () => openSettings() },
    { type: "separator" },
    { label: "Sair", click: () => { releaseHotkeys(); app.quit(); } },
  ]));
}

/**
 * Shows a message, and makes sure it is actually seen.
 *
 * The heads-up display is an ordinary always-on-top window. A game holding the
 * display exclusively means the window manager has no say and the card is
 * drawn nowhere — the user presses a key and gets silence, which is
 * indistinguishable from the shortcut not working at all.
 *
 * So every message is checked, and when the display did not reach the screen
 * the tray balloon carries it instead. That is a Windows notification: it is
 * not drawn over the game, so the game cannot suppress it.
 */
function toast(payload: Toast): void {
  const seen = rawToast(payload);
  log("[toast]", payload.title ?? "", seen ? "(na tela)" : "(NAO apareceu)");
  // Written down, never acted on. See `logOverlayState`.
  void logOverlayState(`aviso "${payload.title ?? ""}"`);

  // Played whether or not the card reached the screen — and that is the point.
  // In exclusive fullscreen the card goes nowhere, and the ear is then the only
  // channel that still works.
  cue(soundFor(payload));

  if (seen) return;

  warnExclusiveFullscreen();
  tray?.displayBalloon?.({
    title: payload.title ?? "FC Career Hub",
    content: [payload.detail, payload.hint].filter(Boolean).join(" — ") || "Captura registrada.",
  });
}

/**
 * Writes down what Windows says about the screen, and how the overlay's own
 * windows see themselves.
 *
 * Diagnostic only. The program cannot know by itself why an overlay is not
 * showing — "visible" is true whether or not a game is covering it — and a
 * conclusion drawn from this number was tried and removed, because on the
 * machine it was written for the overlay was photographed working over a game
 * the user calls fullscreen. So the facts go in the log, to be set beside what
 * the user sees, and nothing here changes what the program does.
 *
 * Asked from toasts rather than from opening the panel: a toast does not take
 * focus, so the game is still in the foreground when Windows is asked, and
 * that is the thing the answer is about. Throttled, because it starts a shell.
 */
let lastOverlayLogAt = 0;
async function logOverlayState(reason: string): Promise<void> {
  const now = Date.now();
  if (now - lastOverlayLogAt < 60_000) return;
  lastOverlayLogAt = now;
  const r = await queryScreenMode();
  log("[overlay]", reason, "| windows: estado=" + String(r.state ?? "?"), `(${r.mode})`, "|", overlayDebug());
}

/** Plays a cue at the user's volume, unless they turned sounds off. */
function cue(which: SoundCue | null): void {
  if (!which || !config.soundOnCapture) return;
  playSound(which, config.soundVolume);
}

/**
 * Raises a test card and says, through the tray, whether it appeared.
 *
 * The one question a user cannot answer alone: "I pressed the key and saw
 * nothing" has three completely different causes — the shortcut never fired,
 * the capture failed, or the card was drawn behind a game that owns the
 * screen. Run from the tray with the game minimised, this separates the last
 * one from the other two in about a second.
 */
function testOverlay(): void {
  const reached = rawToast({
    kind: "info", icon: "◉", title: "Teste do aviso na tela",
    detail: "Se você está lendo isto, o aviso funciona.",
    hint: "Com o jogo aberto, ele só aparece em 'Janela sem bordas'.",
    channel: "test", ttl: 7000,
  });
  log("[teste] aviso na tela:", reached ? "apareceu" : "NAO apareceu");

  tray?.displayBalloon?.({
    title: reached ? "O aviso apareceu" : "O aviso NÃO apareceu",
    content: reached
      ? "Se ele não aparece durante o jogo, mude o jogo para 'Janela sem bordas'."
      : "Algo está impedindo o aviso mesmo fora do jogo. Mande o diagnóstico pelo menu da bandeja.",
  });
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
  log("[acao]", action);

  // Before the configured check, deliberately: taking the frame off the game's
  // window needs no account, and it is wanted most during setup — when the
  // settings window is what opens behind a fullscreen game.
  if (action === "borderless") {
    void goBorderless();
    return;
  }

  if (!isConfigured(config)) {
    // Said out loud as well as opening the window. With the game in
    // fullscreen the settings open BEHIND it, so on its own this looked
    // exactly like the shortcut doing nothing.
    toast(toasts.notConfigured());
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
    void openPanel(page, false);
    return;
  }

  if (action === "screenshot") {
    void keepScreenshot();
    return;
  }

  if (action === "toggleOverlay") {
    void openPanel(DEFAULT_PANEL_PATH, true);
    return;
  }

  if (action === "discard") {
    cancelAutoRegister();
    // Same order as Alt+0: what it would have registered is what goes.
    if (unregistered.length > 0) {
      unregistered.shift();
      saveUnregistered();
      toast(toasts.discarded());
      return;
    }
    if (draft?.siderMatchId) siderDone.add(draft.siderMatchId);
    draft = null;
    resetAutoStats();
    toast(toasts.discarded());
    return;
  }

  if (action === "showDraft") {
    syncSider();
    toast(toasts.draft(withGoals(draftSummary(draft), draft), draftIsComplete(draft), allWarnings(draft)));
    return;
  }

  if (action === "register") {
    void registerMatch();
    return;
  }

  if (action === "toggleAuto") {
    void setAutomatic(!isWatching());
    return;
  }

  if (action === "capture") {
    void captureAnyScreen();
    return;
  }

  if (action === "kickoff" || action === "matchStats" || action === "playerStats" || action === "matchEvents"
    || action === "gamePlan" || action === "playerRatings") {
    void readScreen(action);
    return;
  }

  console.info(`[capture] ${action}`);
}

/**
 * When the register key was last pressed while a confirmation was pending.
 *
 * The display is click-through, so a confirmation cannot be a button — the key
 * itself is the button. One press shows what is about to be saved, a second
 * within the window saves it. The window exists so a stray press minutes later
 * does not count as agreement.
 */
let armedAt = 0;
/**
 * A registration on its way to the server. Presses that arrive meanwhile are
 * ignored: on 2026-12-20 four quick presses sent the same match twice.
 */
let registerInFlight = false;
const ARM_WINDOW_MS = 8000;

/**
 * Automatic mode's own trigger for registering.
 *
 * It cannot register the moment the draft looks complete. In PES the full-time
 * screen has two tabs and the player records sit behind a third, so the score
 * arrives while the user is still about to read the goals — registering there
 * would file a match without them and send every later screen into a new,
 * empty draft.
 *
 * So completeness only ARMS it, and any further reading pushes it back. When
 * the readings stop, the user has moved on and the match is as complete as it
 * is going to get.
 */
let settleTimer: ReturnType<typeof setTimeout> | null = null;
const SETTLE_MS = 20_000;

function cancelAutoRegister(): void {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = null;
}

/** Re-armed after every reading, so the countdown starts from the last one. */
function scheduleAutoRegister(): void {
  if (!isWatching()) return;
  cancelAutoRegister();
  if (!draftIsComplete(draft)) return;
  // Said out loud: the wait is otherwise indistinguishable from nothing
  // happening, and it is the one moment the user could still add a screen.
  toast(toasts.autoArmed(draftSummary(draft), Math.round(SETTLE_MS / 1000)));
  settleTimer = setTimeout(() => {
    settleTimer = null;
    if (!isWatching() || !draftIsComplete(draft)) return;
    void registerMatch({ auto: true });
  }, SETTLE_MS);
}

/**
 * Sends the draft to be registered.
 *
 * The client does not resolve names to players: the squad lives on the server,
 * so the server does it and says which names it could not place. Those are
 * reported here, while the user is still at the keyboard and can remember what
 * the screen actually said.
 */
async function registerMatch(opts: { auto?: boolean } = {}): Promise<void> {
  cancelAutoRegister();
  if (registerInFlight) return;

  // Screens still waiting in the Alt+Q queue belong to this match.
  if (queueRunning || captureQueue.length > 0) {
    registerInFlight = true;
    toast(toasts.waitingQueue(captureQueue.length + (queueRunning ? 1 : 0)));
    try { await captureQueueIdle(); } finally { registerInFlight = false; }
    clearToast("cap:queue");
  }

  // Automatic mode only ever files the match it has just watched end.
  const held = opts.auto ? null : unregistered[0] ?? null;
  if (!held) syncSider();
  const target = held ?? draft;
  if (!target) {
    if (!opts.auto) toast(toasts.nothingToRegister());
    return;
  }

  // No longer a reason to stop: what was read is sent, and the site keeps an
  // incomplete match as a draft for the user to finish. It is said on the card,
  // so nobody is surprised to find it there.
  const missing = missingFromDraft(target);

  const summary = draftSummary(target);
  // Everything the reader was unsure about, plus a goal list that disagrees
  // with the scoreline. Carried from here to every card below: this is the
  // last point at which another capture could still fix it.
  const warnings = [
    ...(missing.length > 0 ? [`Faltou: ${missing.join(", ")}. Vai como rascunho; você completa no site.`] : []),
    ...allWarnings(target),
  ];
  // The confirmation is for the key. Automatic mode exists precisely so that
  // nothing has to be pressed, and a confirmation nobody is there to give
  // would simply stop the match being registered at all.
  if (!opts.auto && config.confirmBeforeRegister && Date.now() - armedAt > ARM_WINDOW_MS) {
    armedAt = Date.now();
    toast(toasts.confirmRegister(withGoals(summary, target), warnings));
    return;
  }
  armedAt = 0;

  if (!config.seasonId) {
    toast(toasts.notConfigured());
    openSettings();
    return;
  }

  toast(toasts.registering());

  registerInFlight = true;
  const result = await postJson<{ matchId: string; matchedCount: number; unresolved: string[]; draft?: boolean; missing?: string[] }>({
    baseUrl: config.apiBaseUrl,
    token: config.deviceToken,
    path: `/api/matches/${encodeURIComponent(config.seasonId)}/from-capture`,
    // The game the app read it as; the server refuses it for a career of the other.
    body: { draft: target, game: config.game },
  }).finally(() => { registerInFlight = false; });

  clearToast("cap:saving");

  if (!result.ok) {
    if (result.error.status === 409 && result.error.code === "GAME_MISMATCH") { toast(toasts.gameMismatch()); return; }
    if (result.error.status === 409) { toast(toasts.squadMissing()); return; }
    // 422 here is the server listing what the draft still lacks — a different
    // thing from a reader failing to understand a picture.
    if (result.error.status === 422) { toast(toasts.nothingToRegister()); return; }
    // Refused for a reason that is not the key's: the season in the settings is
    // not this account's, or is gone — usually because the career moved on to a
    // new season in the app. The draft is kept either way.
    if (result.error.status === 403 && result.error.code !== "DEVICE_SCOPE") {
      void explainSeasonDenied();
      return;
    }
    toast(failureToast(result.error, "a partida"));
    return;
  }

  const shots = target.screenshots;
  if (shots.length > 0) {
    const failed = await attachScreenshots(result.value.matchId, shots);
    if (failed > 0) toast(toasts.screenshotsLost(failed));
  }

  const unresolved = result.value.unresolved ?? [];
  if (result.value.draft) {
    toast(toasts.registeredAsDraft(summary, result.value.missing ?? missing));
  } else if (unresolved.length > 0) {
    toast(toasts.registeredWithGaps(summary, unresolved));
  } else {
    toast(toasts.registered(summary, warnings, Boolean(opts.auto)));
  }

  // Cleared only on success: a draft thrown away after a failed send is a
  // match the user has to play again to recover.
  if (target.siderMatchId) siderDone.add(target.siderMatchId);
  if (held) {
    unregistered = unregistered.filter((d) => d !== held);
    saveUnregistered();
    return;
  }
  draft = null;
  // The next match starts with a full budget and no memory of these screens.
  matchFinished();
  resetAutoStats();
}

/**
 * Turns automatic mode on or off, and says which it is.
 *
 * Called from the shortcut, the tray and at start-up, so the saved setting and
 * what is actually running cannot drift apart: the loop's own state is the
 * source of truth, and the config follows it.
 */
async function setAutomatic(on: boolean): Promise<void> {
  if (on === isWatching()) return;

  if (!on) {
    cancelAutoRegister();
    await stopWatching();
    stopPill();
    config = { ...config, automatic: false };
    saveConfig(config);
    refreshTray();
    toast(toasts.autoOff());
    return;
  }

  if (!isConfigured(config)) {
    toast(toasts.notConfigured());
    openSettings();
    return;
  }

  const started = await startWatching(
    async (auto) => { await readScreen(auto, { auto: true }); },
    config.gameWindow,
    config.clubName ?? "",
  );
  config = { ...config, automatic: started };
  saveConfig(config);
  refreshTray();
  if (started) { resetAutoStats(); startPill(); }
  toast(started ? toasts.autoOn() : toasts.autoFailed());
}

/**
 * Opens the site over the game, signed in and on the selected career.
 *
 * Hiding never waits for the network: a user pressing the key to get rid of
 * the overlay is in the middle of a match.
 *
 * Opening does wait — briefly, and only when a login has to be minted — because
 * the login must exist before the page loads: the app decides between the
 * career picker and the sign-in screen at boot, from what is in storage.
 * When the login cannot be had, the overlay still opens, on the site's own
 * sign-in, which is exactly what it did before.
 */
async function openPanel(path: string, toggle: boolean): Promise<void> {
  if (toggle && getMode() === "panel") {
    hidePanel();
    return;
  }

  const before = currentOverlaySession()?.token;
  await ensureOverlaySession(config);
  // A new login means the page on screen holds the old one.
  if (currentOverlaySession()?.token !== before) invalidatePanel();

  followActiveDisplay();
  const target = panelTarget(config.apiBaseUrl, path, config.careerId);
  if (toggle) togglePanel(config.apiBaseUrl, target);
  else showPanelAt(config.apiBaseUrl, target);

  // A panel told to show and left behind the game means something holds the
  // display exclusively. A key that appears to do nothing is the worst outcome.
  setTimeout(() => {
    if (getMode() === "panel" && !panelReachedScreen()) warnExclusiveFullscreen();
  }, 120);
}

/**
 * Makes the game's window borderless and the size of its monitor.
 *
 * The honest answer to "can anything be drawn over fullscreen": not over
 * exclusive fullscreen, by anyone who is not inside the game's own rendering.
 * So instead of fighting that, the game is kept in windowed mode — where the
 * window manager is still in charge and the overlay works — and the window is
 * made to look like fullscreen.
 *
 * Reported either way. A key that silently does nothing is the failure this
 * whole area of the app has been chasing.
 */
async function goBorderless(): Promise<void> {
  const title = config.gameWindow;
  const result = await makeBorderless(title);

  if (result.ok) {
    toast(toasts.borderlessDone(result.width, result.height));
    return;
  }

  if (result.reason === "no-window") {
    toast(toasts.borderlessNoWindow());
    openSettings();
    return;
  }
  if (result.reason === "not-found") {
    toast(toasts.borderlessNotFound(title));
    return;
  }
  toast(toasts.borderlessFailed());
}

// ── Automatic mode: proof that it is working ───────────────────────────────

/**
 * What automatic mode has done since the match began.
 *
 * Reset when the match is registered or thrown away, so the indicator counts
 * THIS match and not every match since the program started.
 */
let autoStats: { reads: number; failures: number; lastRead: { what: string; at: number; ok: boolean } | null } =
  { reads: 0, failures: 0, lastRead: null };
let pillTimer: ReturnType<typeof setInterval> | null = null;

function noteAutoRead(what: string, ok: boolean): void {
  if (ok) autoStats.reads++; else autoStats.failures++;
  autoStats.lastRead = { what, at: Date.now(), ok };
  pushPill();
}

/** A read that came back with nothing usable counts as the failure it is. */
function demoteAutoRead(): void {
  if (autoStats.reads > 0) autoStats.reads--;
  autoStats.failures++;
  if (autoStats.lastRead) autoStats.lastRead = { ...autoStats.lastRead, ok: false };
  pushPill();
}

function resetAutoStats(): void {
  autoStats = { reads: 0, failures: 0, lastRead: null };
  pushPill();
}

function pushPill(): void {
  if (!isWatching()) return;
  const w = watchStatus();
  setStatus(pillFor({
    now: Date.now(), running: w.running, lastProbeAt: w.lastProbeAt,
    lastRead: autoStats.lastRead, reads: autoStats.reads, failures: autoStats.failures,
    spent: w.spent, limit: w.limit, intervalMs: w.intervalMs,
  }));
}

/**
 * Refreshes the indicator on a clock, not only when something is read.
 *
 * Reads are rare — a few per match — so an indicator updated only by them would
 * sit frozen for most of the game, which looks exactly like a dead one. The
 * clock is what lets "há 40s" tick, and what turns the pill red when the
 * loop stops seeing the game.
 */
function startPill(): void {
  if (pillTimer) return;
  pushPill();
  pillTimer = setInterval(pushPill, 2000);
}

function stopPill(): void {
  if (pillTimer) clearInterval(pillTimer);
  pillTimer = null;
  setStatus(null);
}

/**
 * The single key: looks at what is on screen, names it, and files it.
 *
 * It is the manual twin of automatic mode and shares its eyes — the same
 * title probe and local reader — so the two cannot disagree about what a
 * screen is. Pressing it twice on the same screen simply reads it again and
 * replaces the earlier reading, which is what a person who pressed twice wants.
 */
/**
 * Alt+Q only takes the picture. Recognising the screen and reading it take
 * seconds; done on the spot, the user had to wait on every screen, and
 * moving on early made the key read the NEXT screen. Now the frame of the
 * moment is kept and queued, read one after another in the background, and
 * a sound of its own says when the last one is done.
 */
/** One Alt+Q press: the full frame, and the title strip taken the way automatic mode takes it. */
interface QueuedCapture {
  grab: Grab;
  probe: Probe | null;
  /** The game's match when the key was pressed: the one this screen belongs to. */
  siderId: string | null;
}
const captureQueue: QueuedCapture[] = [];
let queueRunning = false;
let queueReadCount = 0;
let queueMissedCount = 0;
const queueWaiters: (() => void)[] = [];

async function captureAnyScreen(): Promise<void> {
  const siderId = pendingSider?.id ?? siderMatch?.id ?? null;
  // The title strip is taken on its own, the way automatic mode and the
  // single key always took it, rather than cut from the full frame: cut from
  // the frame (0.6.16) it stopped being recognised at all. Both are taken now,
  // before the screen can change.
  const taken = await withOverlayHidden(async () => {
    const probe = await probeTitle(config.gameWindow);
    const grab = await grabScreen(config.gameWindow);
    return { grab, probe };
  });
  if (!taken.grab) {
    toast(toasts.grabFailed());
    return;
  }
  captureQueue.push({ grab: taken.grab, probe: taken.probe, siderId });
  log("[fila] tela salva —", captureQueue.length + (queueRunning ? 1 : 0), "na fila");
  toast(toasts.queued(captureQueue.length + (queueRunning ? 1 : 0)));
  void runCaptureQueue();
}

async function runCaptureQueue(): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;
  // The reader's idle shutdown was armed when the PREVIOUS queue ended. Left
  // armed, it fired two minutes later in the middle of this queue's reading and
  // the read never came back: the queue sat at "2 na fila" for good, and Alt+0,
  // which waits for the queue, with it.
  cancelOcrIdleStop();
  try {
    while (captureQueue.length > 0) {
      const item = captureQueue.shift()!;
      if (pendingSider && item.siderId === pendingSider.id) flushPendingSider();
      let read = false;
      try { read = await readQueuedGrab(item); } catch (e) { log("[fila] erro:", String(e)); }
      if (read) queueReadCount++; else queueMissedCount++;
    }
  } finally {
    queueRunning = false;
    // A reader that was started for this key alone is not left running forever.
    scheduleOcrIdleStop();
    // Only screens actually read count as read. When none was, the "not
    // recognised" message already said so and stays the last word.
    if (queueReadCount > 0) toast(toasts.queueDone(queueReadCount, queueMissedCount));
    queueReadCount = 0;
    queueMissedCount = 0;
    flushPendingSider();
    for (const done of queueWaiters.splice(0)) done();
  }
}

/** Resolves once nothing is queued or being read. */
function captureQueueIdle(): Promise<void> {
  if (!queueRunning && captureQueue.length === 0) return Promise.resolve();
  return new Promise((resolve) => queueWaiters.push(resolve));
}

/** @returns whether the screen was recognised and handed to its reader. */
async function readQueuedGrab(item: QueuedCapture): Promise<boolean> {
  const { grab } = item;
  const probe = item.probe ?? probeFromGrab(grab);
  if (!probe) { toast(toasts.screenNotRecognised()); return false; }
  const seen = await identifyProbe(probe, config.clubName);
  log("[captura] tela reconhecida:", seen.screen ?? "nenhuma", item.probe ? "" : "(faixa recortada)");
  if (!seen.screen) { toast(toasts.screenNotRecognised()); return false; }
  if (!seen.action) { toast(toasts.screenNotReadable()); return false; }
  await readScreen(seen.action, { grab });
  return true;
}

let ocrIdleTimer: ReturnType<typeof setTimeout> | null = null;
function cancelOcrIdleStop(): void {
  if (ocrIdleTimer) clearTimeout(ocrIdleTimer);
  ocrIdleTimer = null;
}
function scheduleOcrIdleStop(): void {
  cancelOcrIdleStop();
  ocrIdleTimer = setTimeout(() => {
    ocrIdleTimer = null;
    if (!isWatching() && !queueRunning) void stopOcr();
  }, 120_000);
}

/** What each reader's screen is called, for the messages. */
const SCREEN_NAME: Partial<Record<CaptureAction, string>> = {
  kickoff: "a escalação",
  matchStats: "o fim de jogo",
  playerStats: "o desempenho",
  matchEvents: "os eventos da partida",
  gamePlan: "o plano de jogo",
  playerRatings: "a pontuação dos jogadores",
};

/**
 * Reads one screen into the draft.
 *
 * Every step that can fail says something different, because in automatic mode
 * nothing was pressed: a read that fails silently leaves the user believing a
 * screen was recorded when it was not, and that is only discovered when the
 * match is registered wrong.
 */
async function readScreen(asked: CaptureAction, opts: { auto?: boolean; grab?: Grab } = {}): Promise<void> {
  // PES has no team sheet: the one screen with both line-ups is the game plan.
  // When its title is not made out it is recognised by its layout, as
  // "kickoff", and went to the FC reader, which returns the names cut on the
  // pitch ("Victor G") and leaves the eleven short.
  const action: CaptureAction = config.game === "pes" && asked === "kickoff" ? "gamePlan" : asked;
  const what = SCREEN_NAME[action] ?? "a tela";
  const path = endpointFor(action, config.game);
  if (!path) return;

  // A queued screen already chimed when it was taken.
  toast(opts.grab ? { ...toasts.reading(what), sound: null } : toasts.reading(what, Boolean(opts.auto)));

  // The overlay is hidden for the grab: its own status card sits over the part
  // of the screen the reader needs, and the previous confirmation would be read
  // as part of this screen.
  const grab = opts.grab ?? await withOverlayHidden(() => grabScreen(config.gameWindow));
  if (!grab) {
    clearToast("cap:reading");
    log("[captura] a tela nao pode ser capturada");
    if (opts.auto) { retryScreen(asked); noteAutoRead(what, false); }
    toast(toasts.grabFailed());
    return;
  }
  log("[captura]", what, `${grab.width}x${grab.height}`, `${Math.round(grab.bytes.length / 1024)}kb`);

  const result = await postJson<Record<string, unknown>>({
    baseUrl: config.apiBaseUrl,
    token: config.deviceToken,
    path,
    body: {
      image: grab.data,
      mimeType: grab.mimeType,
      myClubName: config.clubName ?? "",
      squadNames: [],
    },
  });

  // The busy card has no expiry, so whatever happens next has to retire it —
  // every path below this line, including the failures.
  clearToast("cap:reading");

  if (!result.ok) {
    log("[leitura] falhou:", result.error.kind, String(result.error.status ?? ""), result.error.message);
    if (opts.auto) {
      // Whatever happened, the screen gets one more try this match: a failed
      // read must not mark it as done.
      retryScreen(asked);
      // "That is not this screen" is the loop's own misjudgement, not a fault
      // the user can act on. Sounding the error cue for it would teach them to
      // ignore the cue that means something — so it is logged and nothing else.
      if (result.error.kind === "unreadable") {
        log("[auto] a tela reconhecida nao era", what, "— ignorada em silencio");
        return;
      }
      noteAutoRead(what, false);
    }
    toast(failureToast(result.error, what));
    return;
  }
  log("[leitura] ok:", what);
  if (opts.auto) noteAutoRead(what, true);

  const base = draft ?? emptyDraft();
  if (action === "kickoff") {
    draft = applyKickoff(base, result.value);
    syncSider();
    toast(toasts.kickoff(
      draft.homeTeam || "?", draft.awayTeam || "?",
      draft.location ?? "casa", draft.lineup.length,
    ));
    // Said separately from the confirmation: the confirmation is good news and
    // expires quickly, while an unresolved home-or-away has to be dealt with.
    if (draft.location == null) toast(toasts.sideUnknown());
    scheduleAutoRegister();
    return;
  }

  if (action === "gamePlan") {
    const read = result.value as unknown as PesGamePlanRead;
    if (!read?.home?.starters || !read?.away?.starters) { toast(toasts.screenNotReadable()); return; }
    draft = applyGamePlan(base, read, config.clubName);
    syncSider();
    toast(toasts.pesGamePlan(read.home.team, read.away.team, read.home.formation, read.away.formation));
    if (draft.location == null) toast(toasts.sideUnknown());
    scheduleAutoRegister();
    return;
  }

  if (action === "playerRatings") {
    const read = result.value as unknown as PesRatingsRead;
    if (!Array.isArray(read?.home) || !Array.isArray(read?.away)) { toast(toasts.screenNotReadable()); return; }
    draft = applyRatings(base, read);
    toast(toasts.pesRatings(draft.pesRatings!.home.length + draft.pesRatings!.away.length));
    scheduleAutoRegister();
    return;
  }

  if (action === "matchEvents") {
    // What the reader said, written down before anything here shapes it. When a
    // goal is missing from a match, this line is what says whether the reader
    // never saw it or something afterwards lost it — and without it the only
    // evidence is the user's memory of the screen.
    logEventsReading(result.value);
    draft = applyMatchEvents(base, result.value, config.clubName);
    syncSider();
    scheduleAutoRegister();
    toast(toasts.matchEvents(
      draft.goals.length, draft.substitutions.length,
      draft.myScore != null && draft.opponentScore != null
        ? `${draft.myScore}–${draft.opponentScore}`
        : "placar não lido",
    ));
    return;
  }

  if (action === "matchStats") {
    draft = applyMatchStats(base, result.value, config.clubName);
    syncSider();
    scheduleAutoRegister();
    const score = draft.myScore != null && draft.opponentScore != null
      ? `${draft.myScore}–${draft.opponentScore}`
      : "placar não lido";
    toast(toasts.fullTime(score));
    return;
  }

  // PES draws the highlighted player's heat map beside his numbers. It is read
  // from the pixels of this same frame, not by the vision model, and filed to
  // the same player the reader named.
  const heatmap = config.game === "pes"
    ? readHeatmap({ data: grab.bitmap, width: grab.width, height: grab.height, channels: 4, order: "bgr" })
    : null;
  if (config.game === "pes") log("[mapa de calor]", heatmap ? "lido" : "nao encontrado na tela");
  draft = applyPlayers(base, { ...result.value, heatmap });
  syncSider();
  scheduleAutoRegister();

  // Reported from what the reply actually carried, not from the list growing.
  // In PES the second capture of the screen adds no new NAMES — every rating
  // was already there — while adding the one thing it was taken for: another
  // player's detail.
  const reply = result.value as { ratings?: unknown[]; selectedPlayer?: string; playerName?: string };
  const ratingsRead = Array.isArray(reply.ratings) ? reply.ratings.length : 0;
  const detailFor = (reply.selectedPlayer ?? reply.playerName ?? "").trim();

  if (ratingsRead === 0 && !detailFor) {
    // Nothing usable came back. Saying "registrado" here would be the one
    // message the user must not trust.
    if (opts.auto) demoteAutoRead();
    toast(toasts.noPlayersRead());
    return;
  }
  toast(toasts.players(detailFor, ratingsRead, draft.players.length));
}

/**
 * Works out why registering was refused, instead of guessing.
 *
 * The server says only "denied", and a season that no longer exists is denied
 * exactly like one that belongs to somebody else. The client can tell: it asks
 * what the career has now. If the chosen season is not among them it has been
 * replaced, and the card can name the current ones — which is nearly always the
 * whole explanation, and the thing the user needs to see to pick the right one.
 */
async function explainSeasonDenied(): Promise<void> {
  try {
    const seasons = await apiGetJson<{ id: string; label?: string }[]>(
      `/api/careers/${encodeURIComponent(config.careerId)}/seasons`,
    );
    if (!seasons.some((x) => x.id === config.seasonId)) {
      log("[registro] a temporada", config.seasonId, "nao esta entre as da carreira:", seasons.map((x) => x.id).join(","));
      toast(toasts.seasonGone(seasons.map((x) => x.label || x.id)));
      return;
    }
  } catch {
    // Could not even ask. The generic refusal below is still true.
  }
  toast(toasts.accessDenied());
}

/** The summary with who scored under it, when anyone did. */
function withGoals(summary: string, d: MatchDraft | null): string {
  const extra = [goalsSummary(d), cardsSummary(d)].filter(Boolean).join("\n");
  return extra ? `${summary}\n${extra}` : summary;
}

/** One line per reading of the events screen, for the log. */
function logEventsReading(value: Record<string, unknown>): void {
  const list = (v: unknown): string => (Array.isArray(v) ? v : [])
    .map((e) => {
      const x = e as { group?: number; minute?: string; side?: string; type?: string; player?: string };
      return `${x.group ?? "?"}:${x.minute ?? "?"}:${x.side ?? "?"}:${x.type ?? "?"}:${x.player ?? "?"}`;
    }).join(" | ");
  const warnings = (Array.isArray(value.warnings) ? value.warnings : []).join(" || ");
  log("[eventos] placar", `${String(value.homeScore ?? "?")}-${String(value.awayScore ?? "?")}`,
    "| lido:", list(value.events) || "(nada)", warnings ? `| avisos: ${warnings}` : "");
}

/** Turns a failure into the one sentence that tells the user what to change. */
function failureToast(error: ApiFailure, what: string) {
  if (error.kind === "auth") return toasts.badToken(error.code, keyTail(config.deviceToken));
  // A 403 is not one thing. Only a refusal the server NAMED as the key's means
  // "generate another key"; anything else used to say so too, and sent a user
  // to replace a key that had nothing wrong with it.
  if (error.kind === "scope") {
    return error.code === "DEVICE_SCOPE" ? toasts.tokenScope() : toasts.accessDenied();
  }
  if (error.kind === "network") return toasts.offline(error.message);
  if (error.kind === "unreadable") return toasts.wrongScreen(what);
  return toasts.failed(what);
}

/**
 * Keeps the current frame with the match being registered.
 *
 * The overlay is hidden for the capture — otherwise the picture the user
 * wanted comes back with a status card over the middle of it — and the file
 * goes through the app's normal upload route, so it lands in the same storage,
 * under the same auth, as every other image the product holds.
 *
 * The picture is held in the draft and attached when the match is registered,
 * because a match has no id until then. The cap is checked here so the user
 * is told before the upload is paid for; the server enforces it again, since
 * this is not the only thing that can add one.
 */
async function keepScreenshot(): Promise<void> {
  if (!draft) {
    toast(toasts.nothingToRegister());
    return;
  }
  if (draft.screenshots.length >= MAX_SCREENSHOTS_PER_MATCH) {
    toast(toasts.screenshotFull(MAX_SCREENSHOTS_PER_MATCH));
    return;
  }

  const grab = await withOverlayHidden(() => grabScreen(config.gameWindow));
  if (!grab) {
    toast(toasts.grabFailed());
    return;
  }

  const result = await postImage({
    baseUrl: config.apiBaseUrl,
    token: config.deviceToken,
    path: "/api/storage/uploads/file?folder=momentos",
    jpeg: grab.bytes,
  });

  if (!result.ok) {
    toast(failureToast(result.error, "o print"));
    return;
  }

  // Re-checked after the upload: the draft can have been registered or thrown
  // away while the request was in flight.
  if (!draft) return;
  draft = {
    ...draft,
    screenshots: [...draft.screenshots, { url: result.value.url, takenAt: Date.now() }],
  };
  toast(toasts.screenshot(draft.screenshots.length, MAX_SCREENSHOTS_PER_MATCH));
  // Still working on this match: push the automatic countdown back.
  scheduleAutoRegister();
}

/**
 * Attaches the match's pictures once it has an id.
 *
 * Failures are counted, not thrown: the match itself is already saved, and
 * losing it over a picture would be the wrong trade. The user is told how many
 * did not make it.
 */
async function attachScreenshots(matchId: string, shots: { url: string; takenAt: number }[]): Promise<number> {
  let failed = 0;
  for (const shot of shots) {
    const res = await postJson({
      baseUrl: config.apiBaseUrl,
      token: config.deviceToken,
      path: `/api/matches/${encodeURIComponent(config.seasonId)}/${encodeURIComponent(matchId)}/media`,
      body: { url: shot.url, takenAt: shot.takenAt },
    });
    if (!res.ok) failed++;
  }
  return failed;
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
      content: "Em tela cheia exclusiva o Windows não deixa nada ser desenhado por cima. Ponha o jogo em 'Janela' e aperte Alt+B: ele vira tela cheia sem bordas e o overlay volta a aparecer.",
    });
  }
}

function rebind(): void {
  bindings = applyHotkeys(config.hotkeys, onAction);
  const ok = bindings.filter((b) => b.state === "ok").map((b) => b.accelerator);
  const failed = bindings.filter((b) => b.state === "taken" && b.accelerator);

  log("[atalhos] registrados:", ok.join(", ") || "(nenhum)");
  if (failed.length > 0) {
    // Another program owns the combination. The key then does nothing at all,
    // which looks exactly like the app being broken.
    log("[atalhos] RECUSADOS pelo sistema:", failed.map((f) => f.accelerator).join(", "));
    tray?.displayBalloon?.({
      title: "Alguns atalhos não funcionam",
      content: `${failed.map((f) => f.accelerator).join(", ")} já pertencem a outro programa. Troque em Configurações.`,
    });
  }
  refreshTray();
}

// ── IPC ──────────────────────────────────────────────────────────────────────

ipcMain.handle("config:load", () => config);

/**
 * Hands the panel its login, synchronously, to the site and nobody else.
 *
 * `sendSync` because the preload has to finish before the page's first line
 * runs. The frame's own address is checked here, in the main process — a
 * check made by the page itself would be asking the thing being guarded.
 */
ipcMain.on("overlay:identity", (event) => {
  const frameUrl = event.senderFrame?.url ?? "";
  event.returnValue = isSiteOrigin(frameUrl, config.apiBaseUrl) ? currentOverlaySession() : null;
});

/**
 * Puts the account part of the settings to work AT ONCE, without a Save.
 *
 * Connecting used to test the key in the field while the program went on using
 * the one saved before — and Save is the last thing in a long window, so a user
 * could paste a good key, see "Conectado", and keep getting "invalid" from the
 * program because the old, revoked key was still the one in use.
 *
 * Only the account fields, and only these: the rest of the form (shortcuts,
 * sounds) still waits for Save, because applying those half-edited would
 * re-bind the user's keys mid-typing.
 */
const ACCOUNT_FIELDS = ["apiBaseUrl", "deviceToken", "careerId", "seasonId", "clubName"] as const;
type AccountPatch = Partial<Pick<AppConfig, typeof ACCOUNT_FIELDS[number]>>;

ipcMain.handle("account:apply", (_e, raw: AccountPatch) => {
  const patch: AccountPatch & { game?: "pes" | "eafc" } = {};
  for (const k of ACCOUNT_FIELDS) {
    const v = (raw as Record<string, unknown> | null)?.[k];
    if (typeof v === "string") patch[k] = k === "apiBaseUrl" ? v.trim().replace(/\/+$/, "") : v.trim();
  }
  // The game follows the chosen career: a PES career is read with the PES
  // readers, whatever the select said before.
  const g = (raw as Record<string, unknown> | null)?.game;
  if (g === "pes" || g === "eafc") patch.game = g;
  const identityChanged =
    (patch.apiBaseUrl !== undefined && patch.apiBaseUrl !== config.apiBaseUrl) ||
    (patch.deviceToken !== undefined && patch.deviceToken !== config.deviceToken) ||
    (patch.careerId !== undefined && patch.careerId !== config.careerId);
  if (identityChanged) { forgetOverlaySession(); invalidatePanel(); }
  config = { ...config, ...patch };
  setWatchedClub(config.clubName ?? "");
  const ok = saveConfig(config);
  log("[conta] aplicada:", Object.keys(patch).join(","), ok ? "(salva)" : "(NAO salvou)",
    "| chave em uso:", keyTail(config.deviceToken) || "(nenhuma)");
  refreshTray();
  startSider();
  return { ok };
});

ipcMain.handle("config:save", (_e, next: AppConfig) => {
  // The page on screen belongs to the previous account or career, so the next
  // open has to start over. Only when one of those actually changed: saving
  // the settings to change a shortcut must not reload the panel and take a
  // half-written article with it.
  const identityChanged =
    next.apiBaseUrl !== config.apiBaseUrl ||
    next.deviceToken !== config.deviceToken ||
    next.careerId !== config.careerId;
  if (identityChanged) { forgetOverlaySession(); invalidatePanel(); }
  // The settings page does not show what the app learnt on its own (the PES
  // folder, each career's team number): kept unless the page sends them.
  config = { ...next, pesFolder: next.pesFolder ?? config.pesFolder, pesTeamIds: next.pesTeamIds ?? config.pesTeamIds };
  setWatchedClub(config.clubName ?? "");
  const ok = saveConfig(config);
  rebind();
  startSider();
  app.setLoginItemSettings({ openAtLogin: config.launchAtLogin });
  return { ok, bindings };
});

ipcMain.handle("hotkeys:probe", (_e, accelerator: string) => isAvailable(accelerator));

/**
 * Plays every cue in turn, at the volume given — not the saved one, so a
 * slider can be tried before it is committed.
 *
 * Spaced by each cue's own length plus a breath, so they are heard as separate
 * sounds. Played even if sounds are switched off in the settings: the user
 * pressing "Testar" is asking to hear them.
 */
ipcMain.handle("sound:test", async (_e, volume: number) => {
  await playAllCues(normalizeVolume(volume));
});

async function playAllCues(volume: number): Promise<void> {
  const order: SoundCue[] = ["started", "done", "registered", "warn", "failed", "autoOn", "autoOff"];
  for (const c of order) {
    playSound(c, volume);
    await new Promise((r) => setTimeout(r, cueDuration(c) + 350));
  }
}

/** The settings window lists what is open so the user picks the game once. */
ipcMain.handle("windows:list", async () => {
  const windows = await listWindows();
  return { windows, suggested: guessGameWindow(windows) };
});

/**
 * The same thing Alt+B does, from the settings window.
 *
 * The title comes from the argument rather than the stored config so the
 * button works on the selection as it stands, before anything is saved —
 * otherwise trying it out would mean saving first, and the user is here
 * precisely because they are not sure they picked the right window.
 */
ipcMain.handle("windows:borderless", async (_e, title: string) => {
  const result = await makeBorderless(typeof title === "string" ? title : "");
  if (result.ok) toast(toasts.borderlessDone(result.width, result.height));
  return result;
});

/**
 * The token stays in the main process. The settings window asks for a list and
 * gets a list; it never holds a credential it could leak through a stray link
 * or an injected script.
 */
/** The same read, for the main process, against the configured account. */
async function apiGetJson<T>(path: string): Promise<T> {
  return apiGet<T>(config.apiBaseUrl, config.deviceToken, path);
}

async function apiGet<T>(apiBaseUrl: string, token: string, path: string): Promise<T> {
  const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Tries the account and ANSWERS, instead of throwing.
 *
 * A thrown error crosses the process boundary as a generic message, which is
 * how every failure used to read the same. The status code is what tells a
 * wrong key (401) from a wrong address (404) from a server that is down (5xx),
 * so it is kept and handed back. A timeout is bounded for the same reason the
 * rest of the client's calls are: without one, a server that never answers
 * leaves "Conectando…" on screen for ever.
 */
ipcMain.handle("api:connect", async (_e, apiBaseUrl: string, token: string): Promise<
  { ok: true; careers: { id: string; clubName: string; game: "pes" | "eafc" }[] } | { ok: false; status: number | null; kind: "network" | "timeout" | "http" }
> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${String(apiBaseUrl).replace(/\/+$/, "")}/api/careers`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    });
    if (!res.ok) {
      // The key is never written: this line is for telling a wrong key from a
      // wrong address when a user reports "nothing happens".
      log("[conta] conectar recusado: HTTP", String(res.status), "em", String(apiBaseUrl));
      return { ok: false, status: res.status, kind: "http" };
    }
    const careers = (await res.json()) as { id: string; clubName?: string; game?: string }[];
    log("[conta] conectado:", String(careers.length), "carreira(s)");
    return { ok: true, careers: careers.map((c) => ({ id: c.id, clubName: c.clubName ?? "", game: c.game === "pes" ? "pes" as const : "eafc" as const })) };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    log("[conta] conectar falhou:", aborted ? "tempo esgotado" : (err instanceof Error ? err.message : "erro"));
    return { ok: false, status: null, kind: aborted ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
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
  log("[inicio] versao", app.getVersion(), "| empacotado:", String(app.isPackaged));
  log("[inicio] configurado:", String(isConfigured(config)),
    "| jogo:", config.game, "| janela:", config.gameWindow || "(tela inteira)", "| carreira:", config.careerId || "(vazia)",
    "| temporada:", config.seasonId || "(vazia)", "| clube:", config.clubName || "(vazio)",
    "| chave em uso:", keyTail(config.deviceToken) || "(nenhuma)");
  tray = new Tray(trayIcon());
  createHud();
  createPanel(config.apiBaseUrl);
  rebind();
  if (!isConfigured(config)) openSettings();
  // Restored rather than assumed: a saved "on" only takes effect if the local
  // reader actually starts, and setAutomatic reports either way.
  if (config.automatic) void setAutomatic(true);
  loadUnregistered();
  startSider();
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

app.on("will-quit", () => { releaseHotkeys(); destroyOverlay(); void stopWatching(); });
