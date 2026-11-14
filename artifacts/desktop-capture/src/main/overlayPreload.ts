import { contextBridge, ipcRenderer } from "electron";

/**
 * Bridge for the overlay window.
 *
 * The overlay renders the live web app, which is a remote origin, so it is
 * given the narrowest surface in the client: it can learn which mode it is in
 * and ask to be dismissed. Nothing else — no file system, no device token, no
 * capture control. A page loaded over the network should not be able to reach
 * any of that even in principle.
 */
contextBridge.exposeInMainWorld("overlay", {
  onMode(handler: (mode: string) => void): void {
    ipcRenderer.on("overlay:mode", (_e, mode: string) => handler(mode));
  },
  dismiss(): void {
    ipcRenderer.send("overlay:dismiss");
  },
});
