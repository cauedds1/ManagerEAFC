import type { SquadPlayer } from "@/lib/squadCache";
import { putCareerData } from "@/lib/apiStorage";
import { sessionGet, sessionSet } from "@/lib/sessionStore";
import { proxyImageUrl } from "@/lib/proxyImage";
import { findBestPlayerMatch } from "@/lib/playerNameMatch";

function proxyPlayers(players: SquadPlayer[]): SquadPlayer[] {
  return players.map((p) => ({ ...p, photo: proxyImageUrl(p.photo) }));
}

function lsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch { return null; }
}

function lsSet(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function hiddenKey(careerId: string): string {
  return `fc-career-manager-hidden-players-${careerId}`;
}

function formerKey(careerId: string): string {
  return `fc-career-manager-former-players-${careerId}`;
}

export function getFormerPlayers(careerId: string): SquadPlayer[] {
  const players = sessionGet<SquadPlayer[]>(formerKey(careerId))
    ?? lsGet<SquadPlayer[]>(formerKey(careerId))
    ?? [];
  return proxyPlayers(players);
}

export function saveFormerPlayers(careerId: string, players: SquadPlayer[]): void {
  sessionSet(formerKey(careerId), players);
  lsSet(formerKey(careerId), players);
  void putCareerData(careerId, "formerPlayers", players);
}

export function addFormerPlayer(careerId: string, player: SquadPlayer): void {
  const existing = getFormerPlayers(careerId);
  if (existing.some((p) => p.id === player.id)) return;
  saveFormerPlayers(careerId, [...existing, player]);
}

export function getHiddenPlayerIds(careerId: string): number[] {
  return sessionGet<number[]>(hiddenKey(careerId))
    ?? lsGet<number[]>(hiddenKey(careerId))
    ?? [];
}

export function addHiddenPlayerId(careerId: string, id: number): void {
  const existing = getHiddenPlayerIds(careerId);
  if (existing.includes(id)) return;
  const next = [...existing, id];
  sessionSet(hiddenKey(careerId), next);
  lsSet(hiddenKey(careerId), next);
  void putCareerData(careerId, "hiddenPlayerIds", next);
}

export function removeHiddenPlayerId(careerId: string, id: number): void {
  const next = getHiddenPlayerIds(careerId).filter((x) => x !== id);
  sessionSet(hiddenKey(careerId), next);
  lsSet(hiddenKey(careerId), next);
  void putCareerData(careerId, "hiddenPlayerIds", next);
}

function key(careerId: string): string {
  return `fc-career-manager-custom-players-${careerId}`;
}

export function getCustomPlayers(careerId: string): SquadPlayer[] {
  const players = sessionGet<SquadPlayer[]>(key(careerId))
    ?? lsGet<SquadPlayer[]>(key(careerId))
    ?? [];
  return proxyPlayers(players);
}

export function saveCustomPlayers(careerId: string, players: SquadPlayer[]): void {
  sessionSet(key(careerId), players);
  lsSet(key(careerId), players);
  void putCareerData(careerId, "customPlayers", players);
}

export function addCustomPlayer(careerId: string, player: SquadPlayer): void {
  saveCustomPlayers(careerId, [...getCustomPlayers(careerId), player]);
}

export function removeCustomPlayer(careerId: string, playerId: number): void {
  saveCustomPlayers(careerId, getCustomPlayers(careerId).filter((p) => p.id !== playerId));
}

export function generateCustomPlayerId(): number {
  return -(Date.now() + Math.floor(Math.random() * 10_000));
}

/**
 * Checks whether a player being signed (by name) is actually a former player
 * returning to the club. If a match is found in the formerPlayers list:
 *   - removes them from formerPlayers (they're active again)
 *   - returns their original SquadPlayer (preserving id, photo, all attrs)
 * Returns null if no match is found — caller should generate a fresh id.
 */
export function resolveReturningPlayer(
  careerId: string,
  playerName: string,
): SquadPlayer | null {
  if (!playerName.trim()) return null;
  const former = getFormerPlayers(careerId);
  if (former.length === 0) return null;

  const match = findBestPlayerMatch(playerName, former, { minScore: 0.85, minMargin: 0.1 });
  if (!match) return null;

  // Remove from former list — they're returning to active squad
  saveFormerPlayers(careerId, former.filter((p) => p.id !== match.player.id));
  return match.player;
}

function exitSeasonKey(careerId: string): string {
  return `fc-career-manager-exit-season-${careerId}`;
}

export function getExitSeasonMap(careerId: string): Record<string, string> {
  return sessionGet<Record<string, string>>(exitSeasonKey(careerId))
    ?? lsGet<Record<string, string>>(exitSeasonKey(careerId))
    ?? {};
}

export function saveExitSeasonId(careerId: string, playerId: number, seasonId: string): void {
  const map = getExitSeasonMap(careerId);
  map[String(playerId)] = seasonId;
  sessionSet(exitSeasonKey(careerId), map);
  lsSet(exitSeasonKey(careerId), map);
  void putCareerData(careerId, "exitSeasonMap", map);
}
