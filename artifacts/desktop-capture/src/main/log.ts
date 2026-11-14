import { app } from "electron";
import { appendFileSync, mkdirSync, statSync, renameSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

/**
 * A log on disk, because a packaged app has no console.
 *
 * Everything in this client happens while the user is looking at a game, and
 * when something does not work the symptom is silence: a key pressed, nothing
 * on screen, nothing to report. console.info goes nowhere once the app is
 * built, so there was no way to tell "the shortcut never fired" from "the
 * capture failed" from "the overlay could not be drawn over the game" — three
 * completely different problems with one appearance.
 *
 * This is written so a user can send it. Which means one rule above all: the
 * device token never goes in it. Nor does anything else that would let the
 * file stand in for the account.
 */

const MAX_BYTES = 1_000_000;

function logPath(): string {
  return join(app.getPath("userData"), "logs", "capture.log");
}

/**
 * Keeps one previous file and starts fresh.
 *
 * A log that grows without end is a log nobody can send and, on a small disk,
 * eventually a problem of its own.
 */
function rotateIfBig(path: string): void {
  try {
    if (statSync(path).size < MAX_BYTES) return;
    renameSync(path, `${path}.1`);
  } catch { /* no file yet, or no permission — either way, carry on */ }
}

/** Anything that looks like a credential is replaced before it is written. */
function scrub(text: string): string {
  return text.replace(/fchd_[A-Za-z0-9_-]+/g, "fchd_…");
}

export function log(...parts: unknown[]): void {
  const line = parts
    .map((p) => (typeof p === "string" ? p : JSON.stringify(p)))
    .join(" ");

  // Still useful when running from source.
  console.info(line);

  try {
    const path = logPath();
    mkdirSync(dirname(path), { recursive: true });
    rotateIfBig(path);
    appendFileSync(path, `${new Date().toISOString()} ${scrub(line)}\n`, "utf8");
  } catch { /* a lost log line must never break a capture */ }
}

export function logFilePath(): string {
  try {
    return logPath();
  } catch {
    return "";
  }
}

export function logFileExists(): boolean {
  try {
    return existsSync(logPath());
  } catch {
    return false;
  }
}
