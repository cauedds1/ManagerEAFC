/**
 * How many clubs a competition's table holds.
 *
 * Useful for one thing: knowing whether a capture saw the whole table. A
 * screenshot shows a window onto it, so without an expected size the reader
 * can only say which rows it read, never how many are missing.
 *
 * ── Why these are hints and never rules ──
 *
 * The size that matters is the one in the GAME, not the one in the world.
 * Ligue 1 has eighteen clubs today and had twenty in PES 2021; a save made in
 * an older title carries that title's structure, and so does a modded league
 * file. Treating the number below as authoritative would mean telling a user
 * their complete table is incomplete, which is worse than saying nothing.
 *
 * So: a count here is a starting guess, overridden the moment a real capture
 * disagrees, and absent for every competition whose size moves around —
 * Argentina's top flight, the MLS, knockout cups. Absent is a valid answer and
 * costs only the hint.
 *
 * ── Learning beats listing ──
 *
 * Once a user captures a table from first place to last, that count is exact,
 * specific to their game, and self-correcting. learnedSize() is what the app
 * should trust; this table only covers the time before that happens.
 */

/** Keyed by api-football league id, the same ids LeagueInfo uses. */
export const LEAGUE_TEAM_COUNT: Record<number, number> = {
  // England
  39: 20,  // Premier League
  40: 24,  // Championship
  41: 24,  // League One
  42: 24,  // League Two
  // Germany
  78: 18,  // Bundesliga
  79: 18,  // 2. Bundesliga
  80: 20,  // 3. Liga
  // Italy
  135: 20, // Serie A
  136: 20, // Serie B
  // Spain
  140: 20, // LaLiga
  // Netherlands
  88: 18,  // Eredivisie
  // Portugal
  94: 18,  // Liga Portugal
  // Brazil
  71: 20,  // Série A
  72: 20,  // Série B
  75: 20,  // Série C
  // Scotland
  179: 12, // Premiership
  // Belgium
  144: 16, // Pro League
};

/**
 * Sizes deliberately left out, so nobody adds them back without reading this.
 *
 * Each of these moved within the last few seasons, differs between game
 * editions, or is not a league table at all. A wrong hint is worse than none:
 * it makes the app contradict what the user can see on screen.
 */
export const UNLISTED_ON_PURPOSE = [
  "Ligue 1 and Ligue 2 — twenty until 2023, eighteen since; a PES 2021 save still has twenty",
  "MLS — grows almost every season",
  "Argentina, Colombia, Paraguay, Uruguay — format and size change between tournaments",
  "Série D — sixty-four clubs split into groups, so the table is never one list",
  "Every cup — the knockout bracket has no table",
];

export interface TableCoverage {
  /** Rows actually read in this capture. */
  read: number;
  /** Best available total, or null when nothing reliable is known. */
  expected: number | null;
  /** Where the expectation came from, so the UI can be honest about it. */
  source: "learned" | "hint" | "capture" | "none";
  /** True only when the whole table is accounted for. */
  complete: boolean;
  /** How many rows are still unseen, when that is knowable. */
  missing: number | null;
}

/**
 * Works out what a capture covered.
 *
 * The order of preference is the order of trust: a size the user's own game
 * has already shown beats a number from this file, and a capture that ran
 * from first to last beats both — it is a direct observation.
 */
export function coverageOf(args: {
  rowsRead: number;
  startsAtTop: boolean;
  endsAtBottom: boolean;
  /** Size learned from an earlier complete capture of this competition. */
  learned?: number | null;
  /** api-football league id, when the competition could be identified. */
  leagueId?: number | null;
}): TableCoverage {
  const { rowsRead, startsAtTop, endsAtBottom, learned, leagueId } = args;

  // Saw the first row and the last: the table is this many clubs, whatever any
  // list says. This is also what should be stored as the learned size.
  if (startsAtTop && endsAtBottom) {
    return { read: rowsRead, expected: rowsRead, source: "capture", complete: true, missing: 0 };
  }

  const hint = leagueId != null ? LEAGUE_TEAM_COUNT[leagueId] ?? null : null;
  const expected = learned ?? hint ?? null;
  const source: TableCoverage["source"] = learned != null ? "learned" : hint != null ? "hint" : "none";

  if (expected == null) {
    return { read: rowsRead, expected: null, source: "none", complete: false, missing: null };
  }

  // More rows than expected means the expectation is stale — an expanded
  // league, a different competition, a modded file. The capture wins, and the
  // caller is told nothing is missing rather than a negative number.
  const missing = Math.max(0, expected - rowsRead);
  return {
    read: rowsRead,
    expected,
    source,
    // Never complete without having seen both ends: the right NUMBER of rows
    // can still be the wrong rows if the capture started midway.
    complete: false,
    missing,
  };
}

/** Whether a complete capture should replace what was learned before. */
export function shouldLearn(coverage: TableCoverage, learned: number | null | undefined): boolean {
  return coverage.source === "capture" && coverage.read > 0 && coverage.read !== learned;
}
