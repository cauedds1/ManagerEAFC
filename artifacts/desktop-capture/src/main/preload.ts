import { contextBridge, ipcRenderer } from "electron";
import type { AppConfig } from "../shared/capture";

/**
 * The only bridge between the settings window and the main process.
 *
 * Each call is an explicit, narrow channel rather than a general "invoke
 * anything" escape hatch, so a compromised renderer cannot reach the file
 * system or the device token by itself. The token in particular never crosses
 * back: the window writes it, the main process stores it, and requests are
 * made there.
 */
contextBridge.exposeInMainWorld("capture", {
  listWindows(): Promise<{ windows: { name: string; id: string }[]; suggested: string }> {
    return ipcRenderer.invoke("windows:list");
  },
  makeBorderless(title: string): Promise<{ ok: boolean; reason?: string; width?: number; height?: number }> {
    return ipcRenderer.invoke("windows:borderless", title);
  },
  testSounds: (volume: number): Promise<void> => ipcRenderer.invoke("sound:test", volume),
  loadConfig: (): Promise<AppConfig> => ipcRenderer.invoke("config:load"),
  saveConfig: (config: AppConfig) => ipcRenderer.invoke("config:save", config),
  connect: (apiBaseUrl: string, token: string) => ipcRenderer.invoke("api:connect", apiBaseUrl, token),
  applyAccount: (patch: Record<string, string>): Promise<{ ok: boolean }> => ipcRenderer.invoke("account:apply", patch),
  listSeasons: (apiBaseUrl: string, token: string, careerId: string) =>
    ipcRenderer.invoke("api:seasons", apiBaseUrl, token, careerId),
  isAvailable: (accelerator: string): Promise<boolean> => ipcRenderer.invoke("hotkeys:probe", accelerator),
});
