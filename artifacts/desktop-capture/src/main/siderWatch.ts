import { existsSync, readdirSync, readFileSync, unwatchFile, watchFile } from "node:fs";
import { join } from "node:path";
import { parseSiderMatch, type SiderMatch } from "../shared/siderMatch";
import { log } from "./log";

/**
 * Follows the file the FC Career Hub Sider module writes during a match
 * (modules\FCCareerHub\partida_atual.json in the PES folder).
 *
 * Polled rather than watched for events: the module replaces the file in one
 * rename, which some Windows watchers report as a deletion, and a poll every
 * second costs nothing next to a running game.
 */
const RELATIVE = join("modules", "FCCareerHub", "partida_atual.json");
const MODULE = join("modules", "FCCareerHub", "FCCareerHub.lua");

/**
 * The PES folder: the one configured, or else the first folder at the root of
 * a drive that has both Sider's sider.ini and our module — which is how the
 * patch installs (C:\GOGOSZ ULTIMATE 2027).
 */
export function findPesFolder(configured: string): string | null {
  if (configured && existsSync(join(configured, MODULE))) return configured;
  for (const drive of ["C", "D", "E", "F", "G", "H"]) {
    const root = `${drive}:\\`;
    let entries: string[];
    try { entries = readdirSync(root); } catch { continue; }
    for (const name of entries) {
      const dir = join(root, name);
      try {
        if (existsSync(join(dir, "sider.ini")) && existsSync(join(dir, MODULE))) return dir;
      } catch { /* a folder we may not read */ }
    }
  }
  return null;
}

let watched: string | null = null;
let lastText = "";

export function startSiderWatch(folder: string, onChange: (sm: SiderMatch) => void): void {
  stopSiderWatch();
  const file = join(folder, RELATIVE);
  watched = file;
  log("[sider] acompanhando", file);
  const read = () => {
    let text: string;
    try { text = readFileSync(file, "utf8"); } catch { return; }
    if (text === lastText) return;
    lastText = text;
    const sm = parseSiderMatch(text);
    if (sm) onChange(sm);
  };
  watchFile(file, { interval: 1000 }, read);
  read();
}

export function stopSiderWatch(): void {
  if (watched) unwatchFile(watched);
  watched = null;
}
