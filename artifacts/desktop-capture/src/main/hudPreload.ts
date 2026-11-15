import { contextBridge, ipcRenderer } from "electron";

/**
 * The display receives and shows; it asks for nothing.
 *
 * A click-through window cannot be interacted with, so there is no action to
 * expose — and nothing here can reach the file system, the device token or the
 * capture pipeline.
 */
contextBridge.exposeInMainWorld("hud", {
  onToast(handler: (payload: unknown) => void): void {
    ipcRenderer.on("overlay:toast", (_e, payload: unknown) => handler(payload));
  },
  /**
   * Retires a channel's card.
   *
   * Needed because a busy card has no expiry: it stays until the thing it is
   * waiting for finishes. The confirmation that follows lands on its own
   * channel, so without this the "Lendo…" card would sit over the pitch for the
   * rest of the match.
   */
  onClear(handler: (channel: string) => void): void {
    ipcRenderer.on("overlay:clear", (_e, channel: string) => handler(channel));
  },
  /** A cue to play. The window plays it; it never decides to. */
  onSound(handler: (payload: unknown) => void): void {
    ipcRenderer.on("overlay:sound", (_e, payload: unknown) => handler(payload));
  },
  /** The automatic-mode indicator, or null to remove it. */
  onStatus(handler: (payload: unknown) => void): void {
    ipcRenderer.on("overlay:status", (_e, payload: unknown) => handler(payload));
  },
});
