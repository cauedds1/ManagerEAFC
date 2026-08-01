import type { MatchStats } from "@/types/match";

/** Raw home/away numbers as returned by POST /api/scan-match-stats. */
export interface ScannedMatchStats {
  homePossession?: number;
  awayPossession?: number;
  homeShots?: number;
  awayShots?: number;
  homeShotsOnTarget?: number;
  awayShotsOnTarget?: number;
  homePassAttempts?: number;
  awayPassAttempts?: number;
  homePassAccuracy?: number;
  awayPassAccuracy?: number;
  homeDuels?: number;
  awayDuels?: number;
  homeCorners?: number;
  awayCorners?: number;
  homeFouls?: number;
  awayFouls?: number;
  homeOffsides?: number;
  awayOffsides?: number;
}

/** Stat rows shared by both columns of the in-game screen. */
const ROWS = [
  "possession", "shots", "shotsOnTarget", "passAttempts",
  "passAccuracy", "duels", "corners", "fouls", "offsides",
] as const;

type Row = (typeof ROWS)[number];

/** Draft field that receives each row, per side. Possession is a single
 *  slider (my share), so the opponent column is intentionally dropped. */
const FIELD: Record<Row, { mine: keyof MatchStats; opponent?: keyof MatchStats }> = {
  possession:    { mine: "possessionPct" },
  shots:         { mine: "myShots",          opponent: "opponentShots" },
  shotsOnTarget: { mine: "myShotsOnTarget",  opponent: "opponentShotsOnTarget" },
  passAttempts:  { mine: "myPassAttempts",   opponent: "opponentPassAttempts" },
  passAccuracy:  { mine: "myPassAccuracy",   opponent: "opponentPassAccuracy" },
  duels:         { mine: "myDuels",          opponent: "opponentDuels" },
  corners:       { mine: "myCorners",        opponent: "opponentCorners" },
  fouls:         { mine: "myFouls",          opponent: "opponentFouls" },
  offsides:      { mine: "myOffsides",       opponent: "opponentOffsides" },
};

/**
 * Maps a scanned home/away stat sheet onto the match draft.
 *
 * The in-game screen is always home-left / away-right, so which column is
 * "mine" depends on where the match was played. Keys the scan could not read
 * are left untouched rather than zeroed.
 */
export function buildMatchStatsPatch(
  stats: ScannedMatchStats,
  isHome: boolean,
): Partial<MatchStats> {
  const patch: Partial<MatchStats> = {};
  const minePrefix = isHome ? "home" : "away";
  const oppPrefix = isHome ? "away" : "home";

  const read = (prefix: string, row: Row): number | undefined => {
    const key = `${prefix}${row.charAt(0).toUpperCase()}${row.slice(1)}` as keyof ScannedMatchStats;
    return stats[key];
  };

  for (const row of ROWS) {
    const target = FIELD[row];
    const mine = read(minePrefix, row);
    if (mine != null) (patch as Record<string, number>)[target.mine] = mine;
    if (!target.opponent) continue;
    const opp = read(oppPrefix, row);
    if (opp != null) (patch as Record<string, number>)[target.opponent] = opp;
  }

  return patch;
}

/** Number of stat values a patch actually carries — used for UI summaries. */
export function countMatchStats(patch: Partial<MatchStats>): number {
  return Object.values(patch).filter((v) => v != null).length;
}
