import { BrowserWindow } from "electron";
import { nativeImage } from "electron";
import { probeTitle, type Probe } from "./capture";
import { readText, startOcr, stopOcr } from "./ocr";
import {
  classifyScreen, initialState, step, resetForNewMatch, actionForScreen, releaseScreen, thresholdForOcr,
  DEFAULT_WATCHER_CONFIG,
  type WatchedScreen, type WatcherState,
} from "../shared/watcher";
import type { CaptureAction } from "../shared/capture";
import { BASE_MS, nextInterval, smoothCost } from "../shared/pacing";
import { log } from "./log";

/**
 * Automatic mode.
 *
 * The user plays; the match records itself. Every second and a half the client
 * takes a cheap look at the strip where both games print the screen's title,
 * reads it locally, and when it recognises one of the screens it knows — and
 * only then — pays for a real capture.
 *
 * ── What this does NOT do ──
 *
 * It does not watch the match. The probe is a shallow band across the top of
 * the screen, read for text; a goal, a replay, a camera angle and the pitch
 * itself are all outside it and would be unreadable inside it. Nothing leaves
 * the machine unless a title matched, and the full screen is never even
 * captured until then. That is a property of how this is built, not a promise
 * about how it is used.
 *
 * ── The three guards ──
 *
 * The reducer in `watcher.ts` holds them and is tested on its own: a screen
 * must look the same for two consecutive looks before it counts, a screen
 * already captured is not captured again, and the whole thing stops at a hard
 * ceiling of calls. This file only feeds it observations and acts on what it
 * decides.
 */

/**
 * The loop is a chain of timeouts, not an interval: how long to wait after a
 * look depends on what that look cost, which is only known once it is over.
 */
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
/** Where the pacing stands, shown on the indicator and written to the log. */
let intervalMs = BASE_MS;
let avgCostMs: number | null = null;
let idleLooks = 0;
let lastRecognisedAt: number | null = null;
let looks = 0;
/**
 * The last strip read, and what it said.
 *
 * A menu does not change between looks, so reading it again is pure waste —
 * and the reader is the expensive half of a look. The same picture gets the
 * same answer, so the answer is reused. Gameplay never repeats a strip, so this
 * costs it nothing and saves the whole read on every static menu.
 */
let lastHash = "";
let lastText = "";
let state: WatcherState = initialState();
/** True while a capture is in flight, so ticks never overlap. */
let busy = false;
let onCapture: ((action: CaptureAction) => Promise<void>) | null = null;
/** The window the probe looks at; empty means the whole screen. */
let gameWindow = "";
/** The user's club, which the team sheet is recognised by. */
let clubName = "";
/**
 * When a look last produced an image at all.
 *
 * The proof of life. A loop that runs but cannot capture anything looks
 * identical from outside to one that is watching a quiet game, and the user
 * would only find out when the match failed to register.
 */
let lastProbeAt: number | null = null;

/**
 * Whether the player is in the game rather than in one of our own windows.
 *
 * An approximation, and the honest one available: Electron can tell when one
 * of ITS windows has focus, not what else is in front. So "not us" is taken as
 * "the game". Being wrong is cheap — if the user is in a browser, the strip
 * holds no title the watcher knows, and nothing is captured.
 */
function gameHasFocus(): boolean {
  return !BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.isFocused());
}

async function tick(): Promise<void> {
  if (busy || !onCapture) return;
  busy = true;
  const began = Date.now();

  try {
    const probe = await probeTitle(gameWindow);
    if (!probe) return;
    lastProbeAt = Date.now();

    let text = lastText;
    if (probe.hash !== lastHash) {
      text = await readText(probe.png);
      // Remembered only when something was read. An empty answer is also what
      // a reader that failed, or had not warmed up yet, returns — and caching
      // that would pin a static menu as "unknown" until its picture changed,
      // which for a menu is never. An empty strip is cheap to read again.
      if (text.trim()) { lastHash = probe.hash; lastText = text; } else { lastHash = ""; lastText = ""; }
    }
    const recognised = classifyScreen(text, { clubName });
    // Narrowed to what this client can act on before the reducer sees it, so
    // the budget is never spent on a reading that would be thrown away.
    const screen: WatchedScreen | null =
      actionForScreen(recognised) ? recognised : null;

    const result = step(state, {
      screen,
      contentHash: probe.hash,
      gameFocused: gameHasFocus(),
    }, DEFAULT_WATCHER_CONFIG);

    state = result.state;

    if (recognised) { idleLooks = 0; lastRecognisedAt = Date.now(); } else { idleLooks++; }

    if (result.action.kind === "capture") {
      const action = actionForScreen(result.action.screen);
      if (action) await onCapture(action as CaptureAction);
    }
  } catch (err) {
    // A failed look is one missed tick, not the end of automatic mode. The
    // next one is a second and a half away.
    console.error("[watch] tick falhou:", err);
  } finally {
    busy = false;
    // The capture the loop may have just paid for is the loop's own work, but
    // not part of what a LOOK costs, so it is left out of the average: counting
    // a two-second upload would slow the looking down for no reason.
    const cost = Date.now() - began;
    avgCostMs = smoothCost(avgCostMs, Math.min(cost, 4000));
    looks++;
    // Every so often, in the log: when a user reports the mouse stuttering,
    // the number that matters is what a look costs on THEIR machine, and
    // nothing else can say.
    if (looks % 20 === 0) {
      log("[watch] custo medio por olhada:", `${Math.round(avgCostMs)}ms`, "| intervalo:", `${intervalMs}ms`);
    }
  }
}

function schedule(): void {
  if (!running) return;
  intervalMs = nextInterval({
    costMs: avgCostMs ?? 0,
    idleLooks,
    sinceRecognisedMs: lastRecognisedAt == null ? null : Date.now() - lastRecognisedAt,
  });
  timer = setTimeout(() => {
    void tick().finally(schedule);
  }, intervalMs);
}

export interface WatchStatus {
  running: boolean;
  lastProbeAt: number | null;
  /** How long the loop currently waits between looks. */
  intervalMs: number;
  /** Vision calls spent on this match so far, against the ceiling. */
  spent: number;
  limit: number;
}

/**
 * Turns automatic mode on.
 *
 * @returns false when the local reader could not start, which is the one
 *          failure that makes the whole thing pointless — the loop would run
 *          forever recognising nothing.
 */
export async function startWatching(
  handler: (action: CaptureAction) => Promise<void>,
  window = "",
  club = "",
): Promise<boolean> {
  if (running) return true;
  gameWindow = window;
  clubName = club;

  const ocr = await startOcr();
  if (!ocr) return false;

  onCapture = handler;
  state = initialState();
  lastProbeAt = null;
  avgCostMs = null;
  idleLooks = 0;
  lastRecognisedAt = null;
  looks = 0;
  lastHash = "";
  lastText = "";
  intervalMs = BASE_MS;
  running = true;
  schedule();
  return true;
}

export async function stopWatching(): Promise<void> {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
  onCapture = null;
  state = initialState();
  // The reader holds a worker thread and a few megabytes; it is only wanted
  // while the loop is.
  await stopOcr();
}

export function isWatching(): boolean {
  return running;
}

export function watchStatus(): WatchStatus {
  return { running, lastProbeAt, intervalMs, spent: state.spent, limit: DEFAULT_WATCHER_CONFIG.maxSpend };
}

/** The club can change in the settings while the loop is running. */
export function setWatchedClub(club: string): void {
  clubName = club;
}

/**
 * A read the loop paid for failed; let that screen be tried once more.
 * Only the screens the loop itself recognises have a name here.
 */
export function retryScreen(screen: string): void {
  if (screen === "kickoff" || screen === "playerStats" || screen === "matchStats" || screen === "matchEvents"
    || screen === "gamePlan" || screen === "playerRatings") {
    state = releaseScreen(state, screen);
  }
}

/**
 * Names the screen that is up right now, once, for the single manual key.
 *
 * The same probe and the same reader as the loop, without its reducer: a
 * person pressed a key, so there is nothing to confirm over two looks — what
 * is on screen at this moment is what they mean. Works whether or not
 * automatic mode is running.
 *
 * @returns the screen recognised (even one this client cannot read yet) and
 *          the capture action for it, or nulls when nothing was recognised.
 *          `grabbed` is false when no image could be taken at all.
 */
export async function identifyScreenNow(
  window: string,
  club: string,
): Promise<{ grabbed: boolean; screen: WatchedScreen | null; action: CaptureAction | null }> {
  const probe = await probeTitle(window);
  if (!probe) return { grabbed: false, screen: null, action: null };
  return identifyProbe(probe, club);
}

/** Names the screen in a title strip already cut (see identifyScreenNow). */
export async function identifyProbe(
  probe: Probe,
  club: string,
): Promise<{ grabbed: boolean; screen: WatchedScreen | null; action: CaptureAction | null }> {
  const text = await readText(probe.png);
  let screen = classifyScreen(text, { clubName: club });
  if (!screen) {
    // A key was pressed, so a second look is worth its cost: the same strip
    // with only its bright lettering kept (white titles over a striped bar).
    const boosted = nativeImage.createFromBitmap(Buffer.from(thresholdForOcr(probe.bitmap)), { width: probe.width, height: probe.height });
    const text2 = await readText(boosted.toPNG());
    screen = classifyScreen(text2, { clubName: club });
    log("[captura] segunda leitura (contraste):", screen ?? "nada");
  }
  const action = actionForScreen(screen) as CaptureAction | null;
  return { grabbed: true, screen, action };
}

/** Called once a match is registered, so the next one starts fresh. */
export function matchFinished(): void {
  state = resetForNewMatch(state);
}
