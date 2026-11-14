import { getCachedClubList, getClubsByLeague } from "@/lib/clubListCache";

/**
 * How many clubs a competition's table holds.
 *
 * Useful for one thing: knowing whether a capture saw the whole table. A
 * screenshot shows a window onto it, so without an expected size the reader
 * can only say which rows it read, never how many are missing.
 *
 * ── Where the number comes from ──
 *
 * The club list the app already ships — the same one the career wizard counts
 * to print "20 clubes" beside the Premier League. Deriving it from there means
 * the reader and the wizard can never disagree, and that all 109 competitions
 * are covered rather than the handful somebody thought to write down.
 *
 * ── Why it is still only a hint ──
 *
 * The size that matters is the one in the GAME, not the one in the catalogue.
 * Ligue 1 has eighteen clubs today and had twenty in PES 2021; a save made in
 * an older title carries that title's structure, and so does a modded league
 * file. Telling a user their complete table is incomplete is worse than saying
 * nothing, so a capture that disagrees always wins.
 *
 * ── Learning beats both ──
 *
 * Once a user captures a table from first place to last, that count is exact,
 * specific to their game, and self-correcting. It is preferred over everything
 * else; the catalogue only covers the time before that happens.
 */

/**
 * Clubs the catalogue lists for a competition, or null when it knows none.
 *
 * Zero and null are different answers and are kept apart: an empty result
 * means the club list has not loaded yet, or this competition has no squad
 * data, and neither is a statement that the league is empty.
 */
export function catalogueSize(leagueId: number | null | undefined): number | null {
  if (leagueId == null) return null;
  const clubs = getCachedClubList();
  if (!clubs) return null;
  const n = getClubsByLeague(leagueId, clubs).length;
  return n > 0 ? n : null;
}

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

  const hint = catalogueSize(leagueId);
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
