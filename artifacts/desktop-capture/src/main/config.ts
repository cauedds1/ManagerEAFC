import { app } from "electron";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { normalizeVolume } from "../shared/soundCues";
import {
  DEFAULT_CONFIG,
  DEFAULT_HOTKEYS,
  CAPTURE_ACTIONS,
  type AppConfig,
  type CaptureAction,
} from "../shared/capture";

/**
 * Settings on disk.
 *
 * Written through a temporary file and renamed into place, because a half
 * written config read back on the next launch would lose the device token and
 * the user's shortcuts in one go — and the config is the only place either of
 * them exists.
 *
 * Every field is validated on read rather than trusted. The file sits in a
 * directory the user can open and edit, so a malformed value is an ordinary
 * occurrence, not a corruption: an unreadable field falls back to its default
 * and the rest of the file still loads.
 */

function configPath(): string {
  return join(app.getPath("userData"), "config.json");
}

function str(v: unknown, fallback: string): string {
  return typeof v === "string" ? v : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

/** Trailing slashes turn every request path into a double slash. */
function normalizeBaseUrl(v: unknown): string {
  const raw = str(v, DEFAULT_CONFIG.apiBaseUrl).trim();
  if (!raw) return DEFAULT_CONFIG.apiBaseUrl;
  return raw.replace(/\/+$/, "");
}

function readHotkeys(v: unknown): Record<CaptureAction, string> {
  const out = { ...DEFAULT_HOTKEYS };
  if (!v || typeof v !== "object") return out;
  const src = v as Record<string, unknown>;
  for (const action of CAPTURE_ACTIONS) {
    const value = src[action];
    // An empty string is meaningful — the user cleared that shortcut
    // deliberately — so it is kept, while a non-string is not.
    if (typeof value === "string") out[action] = value.trim();
  }
  return out;
}

export function loadConfig(): AppConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(configPath(), "utf8"));
  } catch {
    return { ...DEFAULT_CONFIG, hotkeys: { ...DEFAULT_HOTKEYS } };
  }
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_CONFIG, hotkeys: { ...DEFAULT_HOTKEYS } };
  }

  const src = raw as Record<string, unknown>;
  return {
    // Only the two known values survive. A config hand-edited to a third game
    // would otherwise pick a reader by falling through, and a wrong reader
    // returns a plausible answer rather than an error.
    game: src.game === "eafc" ? "eafc" : "pes",
    gameWindow: str(src.gameWindow, ""),
    apiBaseUrl: normalizeBaseUrl(src.apiBaseUrl),
    deviceToken: str(src.deviceToken, ""),
    careerId: str(src.careerId, ""),
    seasonId: str(src.seasonId, ""),
    clubName: str(src.clubName, ""),
    hotkeys: readHotkeys(src.hotkeys),
    confirmBeforeRegister: bool(src.confirmBeforeRegister, DEFAULT_CONFIG.confirmBeforeRegister),
    soundOnCapture: bool(src.soundOnCapture, DEFAULT_CONFIG.soundOnCapture),
    soundVolume: normalizeVolume(src.soundVolume),
    launchAtLogin: bool(src.launchAtLogin, DEFAULT_CONFIG.launchAtLogin),
    automatic: bool(src.automatic, DEFAULT_CONFIG.automatic),
    pesFolder: str(src.pesFolder, ""),
    pesTeamIds: teamIds(src.pesTeamIds),
  };
}

function teamIds(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (typeof n === "number" && Number.isInteger(n) && n > 0) out[k] = n;
  }
  return out;
}

export function saveConfig(config: AppConfig): boolean {
  const target = configPath();
  const temp = `${target}.tmp`;
  try {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(temp, JSON.stringify(config, null, 2), "utf8");
    renameSync(temp, target);
    return true;
  } catch {
    return false;
  }
}

/** Whether the client has everything it needs to file a capture. */
export function isConfigured(config: AppConfig): boolean {
  return Boolean(config.deviceToken && config.careerId && config.seasonId);
}
