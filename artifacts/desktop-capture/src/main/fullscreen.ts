import { execFile } from "node:child_process";
import {
  FULLSCREEN_SCRIPT, parseFullscreen, type FullscreenReading,
} from "../shared/fullscreenState";
import { log } from "./log";

/**
 * Asks Windows whether a game holds the screen exclusively.
 *
 * It answers about whatever is in the FOREGROUND at the moment of asking, which
 * is why this has to be called while the game still has focus — from a hotkey,
 * before any window of ours is shown. Asked after the overlay has taken focus,
 * the answer describes the overlay, not the game.
 */
const TIMEOUT_MS = 8_000;

export function queryScreenMode(): Promise<FullscreenReading> {
  if (process.platform !== "win32") return Promise.resolve({ mode: "unknown", state: null });

  return new Promise((resolve) => {
    const encoded = Buffer.from(FULLSCREEN_SCRIPT, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { timeout: TIMEOUT_MS, windowsHide: true },
      (err, stdout) => {
        const reading = parseFullscreen(stdout ?? "");
        if (reading.mode === "unknown" && err) log("[tela] consulta falhou:", err.message.split("\n")[0] ?? "");
        resolve(reading);
      },
    );
  });
}
