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
});
