// User-uploaded crests for opponents that don't exist in the club catalog
// (small regional clubs etc.). Global per user — "Avenida" is the same team in
// any career. Consulted by every opponent-logo resolver after the per-match
// stored URL and before catalog lookups.

const KEY = "fc-career-manager-custom-team-logos";

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

function readMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed as Record<string, string> : {};
  } catch { return {}; }
}

export function getCustomTeamLogo(name: string): string | undefined {
  if (!name) return undefined;
  return readMap()[normalize(name)];
}

export function setCustomTeamLogo(name: string, url: string): void {
  if (!name || !url) return;
  try {
    const map = readMap();
    map[normalize(name)] = url;
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch { /* storage full — the per-match URL still persists */ }
}
