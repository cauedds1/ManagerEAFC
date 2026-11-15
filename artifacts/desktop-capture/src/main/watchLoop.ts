import { BrowserWindow } from "electron";
import { probeTitle } from "./capture";
import { readText, startOcr, stopOcr } from "./ocr";
import {
  classifyScreen, initialState, step, resetForNewMatch, actionForScreen,
  DEFAULT_WATCHER_CONFIG,
  type WatchedScreen, type WatcherState,
} from "../shared/watcher";
import type { CaptureAction } from "../shared/capture";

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

/** How often the strip is looked at. */
const TICK_MS = 1500;

let timer: ReturnType<typeof setInterval> | null = null;
let state: WatcherState = initialState();
/** True while a capture is in flight, so ticks never overlap. */
let busy = false;
let onCapture: ((action: CaptureAction) => Promise<void>) | null = null;
/** The window the probe looks at; empty means the whole screen. */
let gameWindow = "";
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

  try {
    const probe = await probeTitle(gameWindow);
    if (!probe) return;
    lastProbeAt = Date.now();

    const recognised = classifyScreen(await readText(probe.png));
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
  }
}

export interface WatchStatus {
  running: boolean;
  lastProbeAt: number | null;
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
): Promise<boolean> {
  if (timer) return true;
  gameWindow = window;

  const ocr = await startOcr();
  if (!ocr) return false;

  onCapture = handler;
  state = initialState();
  lastProbeAt = null;
  timer = setInterval(() => { void tick(); }, TICK_MS);
  return true;
}

export async function stopWatching(): Promise<void> {
  if (timer) clearInterval(timer);
  timer = null;
  onCapture = null;
  state = initialState();
  // The reader holds a worker thread and a few megabytes; it is only wanted
  // while the loop is.
  await stopOcr();
}

export function isWatching(): boolean {
  return timer != null;
}

export function watchStatus(): WatchStatus {
  return { running: timer != null, lastProbeAt, spent: state.spent, limit: DEFAULT_WATCHER_CONFIG.maxSpend };
}

/** Called once a match is registered, so the next one starts fresh. */
export function matchFinished(): void {
  state = resetForNewMatch(state);
}
