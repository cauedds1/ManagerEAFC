import type { SquadPlayer } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";

// Per-career + per-club edits to the Elenco the user controls manually:
// teammates they ADDED (signed) and base players they REMOVED (sold/cut).
// Mirrors the manager's custom/hidden players pattern, but scoped to the
// player-mode career and the specific club so a transfer starts clean.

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

function scope(careerId: number, clubId: number): string {
  return `${careerId}-${clubId}`;
}

function addedKey(careerId: number, clubId: number): string {
  return `fc-player-squad-added-${scope(careerId, clubId)}`;
}

function removedKey(careerId: number, clubId: number): string {
  return `fc-player-squad-removed-${scope(careerId, clubId)}`;
}

export function getAddedPlayers(careerId: number, clubId: number): SquadPlayer[] {
  return proxyPlayers(lsGet<SquadPlayer[]>(addedKey(careerId, clubId)) ?? []);
}

export function saveAddedPlayers(careerId: number, clubId: number, players: SquadPlayer[]): void {
  lsSet(addedKey(careerId, clubId), players);
}

export function addPlayer(careerId: number, clubId: number, player: SquadPlayer): void {
  const existing = getAddedPlayers(careerId, clubId);
  if (existing.some((p) => p.id === player.id)) return;
  saveAddedPlayers(careerId, clubId, [...existing, player]);
  // Adding back a previously-removed player clears the removal.
  restorePlayer(careerId, clubId, player.id);
}

export function getRemovedIds(careerId: number, clubId: number): number[] {
  return lsGet<number[]>(removedKey(careerId, clubId)) ?? [];
}

export function removePlayer(careerId: number, clubId: number, id: number): void {
  // If it was a manually-added player, just drop it from the added list.
  const added = getAddedPlayers(careerId, clubId);
  if (added.some((p) => p.id === id)) {
    saveAddedPlayers(careerId, clubId, added.filter((p) => p.id !== id));
    return;
  }
  const removed = getRemovedIds(careerId, clubId);
  if (removed.includes(id)) return;
  lsSet(removedKey(careerId, clubId), [...removed, id]);
}

export function restorePlayer(careerId: number, clubId: number, id: number): void {
  const removed = getRemovedIds(careerId, clubId);
  if (!removed.includes(id)) return;
  lsSet(removedKey(careerId, clubId), removed.filter((x) => x !== id));
}

export function generateAddedPlayerId(): number {
  return -(Date.now() + Math.floor(Math.random() * 10_000));
}
