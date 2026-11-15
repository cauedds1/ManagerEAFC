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

/**
 * Signs the site in before the page's own code runs.
 *
 * Runs in the preload because that is the only moment early enough: the app
 * decides between "career picker" and "log in" the instant it boots, from what
 * is in storage, and anything written afterwards arrives too late.
 *
 * The main process answers synchronously and ONLY when this frame is the site
 * the client was pointed at — a link followed out of the panel to some other
 * origin gets nothing. The login itself never reaches the page's scripts as a
 * value they could ask for; it is written to storage and that is all.
 */
try {
  const identity = ipcRenderer.sendSync("overlay:identity") as
    | { token: string; user: unknown }
    | null;
  if (identity?.token) {
    // Session storage wins over local storage in the app, so a stale one left
    // by an earlier visit would shadow this login.
    window.sessionStorage.removeItem("fc_auth_token");
    window.localStorage.setItem("fc_auth_token", identity.token);
    window.localStorage.setItem("fc_auth_user", JSON.stringify(identity.user));
  }
} catch {
  // No login is not a failure: the site shows its own sign-in, as it always did.
}
