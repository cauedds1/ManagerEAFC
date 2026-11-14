import { contextBridge, ipcRenderer } from "electron";

/**
 * Bridge for the panel.
 *
 * The panel renders the live site — a remote origin — so it gets the narrowest
 * surface in the client: it can close itself, and that is all. No file system,
 * no device token, no capture control. A page loaded over the network should
 * not be able to reach any of that, even in principle.
 */
contextBridge.exposeInMainWorld("overlay", {
  close(): void {
    ipcRenderer.send("overlay:dismiss");
  },
});
