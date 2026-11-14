import { app, globalShortcut } from "electron";
import { CAPTURE_ACTIONS, checkAccelerator, type CaptureAction } from "../shared/capture";

/**
 * Global shortcut registration.
 *
 * Two things make this more than a loop over globalShortcut.register.
 *
 * First, registration fails silently: Electron returns false when the
 * operating system refuses, with no reason and no error. Another program
 * already holding the combination looks exactly like a typo. So each binding
 * is reported back individually and the settings window can say which ones did
 * not take, rather than leaving the user pressing a key that does nothing.
 *
 * Second, the shortcuts are global. They fire while the game has focus, which
 * is the entire point, but also while the user is typing anywhere else. That
 * is why a bare letter is rejected upstream, and why unregisterAll runs before
 * every re-register: a stale binding from a previous configuration would keep
 * firing with no way to reach it.
 */

export type BindingState = "ok" | "invalid" | "taken";

export interface BindingResult {
  action: CaptureAction;
  accelerator: string;
  state: BindingState;
}

type Handler = (action: CaptureAction) => void;

let currentHandler: Handler | null = null;

/**
 * Rebinds every shortcut, replacing whatever was registered before.
 * @returns one result per action, so the caller can report partial failure.
 */
export function applyHotkeys(
  hotkeys: Record<CaptureAction, string>,
  onTrigger: Handler,
): BindingResult[] {
  currentHandler = onTrigger;
  globalShortcut.unregisterAll();

  const results: BindingResult[] = [];

  for (const action of CAPTURE_ACTIONS) {
    const accelerator = (hotkeys[action] || "").trim();

    if (!checkAccelerator(accelerator).ok) {
      results.push({ action, accelerator, state: "invalid" });
      continue;
    }

    let registered = false;
    try {
      registered = globalShortcut.register(accelerator, () => {
        // Read through the module-level handler rather than closing over the
        // argument: a later applyHotkeys swaps the handler, and a shortcut
        // Electron happens to keep alive must not call the old one.
        currentHandler?.(action);
      });
    } catch {
      registered = false; // malformed accelerators can throw rather than return
    }

    results.push({
      action,
      accelerator,
      // Electron cannot distinguish "already taken" from any other refusal, so
      // a shortcut that passed validation and still failed is reported as
      // taken — which is what it is in practice nearly every time.
      state: registered ? "ok" : "taken",
    });
  }

  return results;
}

export function releaseHotkeys(): void {
  currentHandler = null;
  globalShortcut.unregisterAll();
}

/**
 * Whether a combination can be claimed right now, without disturbing the
 * bindings already in place. Used while the user is recording a new shortcut
 * in the settings window, to warn before they save rather than after.
 */
export function isAvailable(accelerator: string): boolean {
  if (!checkAccelerator(accelerator).ok) return false;
  if (globalShortcut.isRegistered(accelerator)) return false;

  let got = false;
  try {
    got = globalShortcut.register(accelerator, () => { /* probe only */ });
  } catch {
    return false;
  }
  if (got) globalShortcut.unregister(accelerator);
  return got;
}

app.on("will-quit", () => {
  releaseHotkeys();
});
