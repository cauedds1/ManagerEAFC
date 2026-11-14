import { execFile } from "node:child_process";
import {
  BORDERLESS_SCRIPT,
  WINDOW_TITLE_ENV,
  parseBorderlessResult,
  type BorderlessResult,
} from "../shared/borderless";
import { log } from "./log";

/**
 * Running the one Win32 call Electron cannot make.
 *
 * The decisions and the script are in `shared/borderless`, where they can be
 * checked without Windows. This file only starts a shell and reads back a
 * line.
 */

/**
 * Add-Type compiles C# on first use, which is seconds on a cold machine and
 * occasionally slower while a virus scanner watches. Generous, because the
 * cost of being too tight is telling the user it failed when it worked.
 */
const TIMEOUT_MS = 20_000;

/**
 * Takes the frame off the game's window and sizes it to its monitor.
 *
 * @param title the window chosen in the settings. Passed through the
 *              environment rather than the command line: it comes from the
 *              list of open windows, so any program on the machine — a browser
 *              showing an arbitrary page — gets to choose its text.
 */
export async function makeBorderless(title: string): Promise<BorderlessResult> {
  if (process.platform !== "win32") {
    return { ok: false, reason: "not-windows" };
  }
  if (!title.trim()) {
    return { ok: false, reason: "no-window" };
  }

  const result = await run(title.trim());
  if (result.ok) {
    log("[janela] sem bordas:", result.title, `${result.width}x${result.height}`);
  } else {
    log("[janela] sem bordas falhou:", result.reason, result.detail ?? "");
  }
  return result;
}

function run(title: string): Promise<BorderlessResult> {
  return new Promise((resolve) => {
    // -EncodedCommand takes the script as base64 UTF-16LE, which is the one
    // way to hand PowerShell a multi-line script with no quoting and no temp
    // file. Reading it from stdin with `-Command -` treats the input as though
    // it were typed, and the C# block is a here-string — exactly the shape
    // that breaks under line-at-a-time handling.
    //
    // NoProfile because a user's profile is free to print banners, and
    // NonInteractive so nothing can wait for an answer nobody will give.
    const encoded = Buffer.from(BORDERLESS_SCRIPT, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      {
        timeout: TIMEOUT_MS,
        windowsHide: true,
        env: { ...process.env, [WINDOW_TITLE_ENV]: title },
      },
      (err, stdout, stderr) => {
        // stdout is read even on error: the script answers on stdout and exits
        // 0 for its own failures, so a non-zero exit means the shell itself
        // went wrong — and if it still printed an answer, that answer stands.
        const parsed = parseBorderlessResult(stdout ?? "");
        if (parsed.ok || !err) {
          resolve(parsed);
          return;
        }
        resolve({
          ok: false,
          reason: "failed",
          detail: (stderr || err.message || "").split("\n")[0]?.trim() || undefined,
        });
      },
    );
  });
}
