import type { MatchRecord } from "@/types/match";
import { getAllPlayerOverrides, setPlayerOverride } from "@/lib/playerStatsStorage";

/**
 * Keeping each player's overall up to date from the PES game plan, without
 * being fooled by a player played out of position.
 *
 * PES prints, on the game plan's pitch, the overall the player has IN THAT
 * SLOT. A centre-back put at defensive midfield shows a lower number than his
 * real one, and that is not a drop: recording it would invent a fall that
 * never happened. What protects against it:
 *
 * - The bench list always shows the player's real overall at his own
 *   position, so a bench reading is always believed, and it teaches us his
 *   position.
 * - Out of position, the number can only be LOWER than the real one. So a
 *   rise is always real, at any position.
 * - A fall is believed only when he is playing in his own position (the one
 *   where his best number was last seen). Anywhere else it is ignored.
 * - The first PES reading of a player is taken as it is (it replaces the
 *   number the squad came with); the rules above correct it from then on.
 */
export interface PesOvrReading {
  position: string;
  overall: number;
  bench: boolean;
}

export interface PesOvrState {
  overall?: number;
  pesPosition?: string;
}

/** What to store for this reading, or null to leave the player as he is. */
export function pesOvrDecision(cur: PesOvrState, r: PesOvrReading): PesOvrState | null {
  if (!Number.isFinite(r.overall) || r.overall < 30 || r.overall > 99) return null;
  const pos = r.position.toUpperCase();
  const firstPesReading = cur.pesPosition == null || cur.overall == null;
  let next: PesOvrState | null;
  if (r.bench || firstPesReading) next = { overall: r.overall, pesPosition: pos };
  else if (r.overall >= cur.overall!) next = { overall: r.overall, pesPosition: pos };
  else if (pos === cur.pesPosition) next = { overall: r.overall, pesPosition: pos };
  else next = null; // lower, out of his position: improvised, not a fall
  if (next && next.overall === cur.overall && next.pesPosition === cur.pesPosition) return null;
  return next;
}

/** The user's own players in a captured PES match, with what the plan showed. */
export function pesReadings(m: MatchRecord): { playerId: number; reading: PesOvrReading }[] {
  const lu = m.pesLineups;
  if (!lu?.mySide) return [];
  const side = lu[lu.mySide];
  const out: { playerId: number; reading: PesOvrReading }[] = [];
  const add = (list: PesLineupPlayer[], bench: boolean) => {
    for (const p of list ?? []) {
      if (p.playerId == null || p.overall == null || !p.position) continue;
      out.push({ playerId: p.playerId, reading: { position: p.position, overall: p.overall, bench } });
    }
  };
  add(side.starters, false);
  add(side.bench, true);
  return out;
}

/**
 * Applies a match's readings to the career's players, with history ("was 75,
 * became 77"), dated on the day the match was played.
 *
 * @returns the players whose overall changed.
 */
export function applyPesOverall(careerId: string, m: MatchRecord): number[] {
  const all = getAllPlayerOverrides(careerId);
  const when = Date.parse(m.date) || m.createdAt || Date.now();
  const changed: number[] = [];
  for (const { playerId, reading } of pesReadings(m)) {
    const cur = all[playerId] ?? {};
    const next = pesOvrDecision({ overall: cur.overall, pesPosition: cur.pesPosition }, reading);
    if (!next) continue;
    if (next.overall !== cur.overall) changed.push(playerId);
    setPlayerOverride(careerId, playerId, next, true, when);
  }
  return changed;
}

export interface PesLineupPlayer {
  name: string;
  position: string;
  overall: number | null;
  x?: number;
  y?: number;
  captain?: boolean;
  number?: number;
  rating?: number;
  playerId?: number;
  photo?: string;
}

export interface PesLineupSide {
  team: string;
  coach: string;
  formation: string;
  starters: PesLineupPlayer[];
  bench: PesLineupPlayer[];
}

export interface PesLineups {
  home: PesLineupSide;
  away: PesLineupSide;
  mySide: "home" | "away" | null;
}
