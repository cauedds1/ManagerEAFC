import { DOMESTIC_LEAGUES, INTERNATIONAL_LEAGUES, type LeagueInfo } from "@/lib/footballApiMap";

/**
 * Turning a competition name read off the screen into a league.
 *
 * The screenshot gives a title — "Brasileirão Série C", "Premier League" — and
 * the catalogue is keyed by id, so something has to bridge them. Two things
 * make that harder than a lookup.
 *
 * Names are not unique. "Serie A" is Italy's and Ecuador's; "Super League"
 * belongs to three countries; so does "Primera División". A global search by
 * name is a coin toss between them.
 *
 * So resolution is scoped to the competitions the user actually plays. A
 * manager in Série C is not in Ecuador's Serie A, and the career already says
 * which competitions this season holds. The catalogue is only consulted when
 * that narrower search finds nothing, and when even that is ambiguous the
 * answer is null — guessing a league means counting a table against the wrong
 * size.
 */

function fold(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Every name a league answers to. */
function namesOf(league: LeagueInfo): string[] {
  return [league.name, league.displayName, ...(league.aliases ?? [])]
    .filter((n): n is string => typeof n === "string" && n.length > 0)
    .map(fold);
}

function matches(league: LeagueInfo, needle: string): boolean {
  if (!needle) return false;
  for (const name of namesOf(league)) {
    if (name === needle) return true;
    // Containment either way: the screen prints "Brasileirão Série C" where
    // the catalogue says "Série C", and sometimes the reverse.
    if (name.length >= 4 && (name.includes(needle) || needle.includes(name))) return true;
  }
  return false;
}

const ALL_LEAGUES: LeagueInfo[] = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];

export interface ResolveOptions {
  /** The career's country — the one signal that separates same-named leagues. */
  country?: string | null;
  /** Competition names from the active season, as the user chose them. */
  seasonCompetitions?: string[];
  /** The league the career's club plays in. */
  clubLeague?: string | null;
}

/**
 * Finds the league a captured competition name refers to.
 *
 * Narrowing happens in order of how much each signal is worth.
 *
 * The country comes first, because it is the only thing that actually
 * separates England's Premier League from Ukraine's, or Italy's Serie A from
 * Ecuador's. Scoping by the season's competition list cannot: those are names
 * too, and using names to disambiguate names is circular — it was the first
 * thing I tried and it resolved neither case.
 *
 * An exact name then beats a containment hit, which keeps "Serie A" away from
 * "Serie A2" without needing any context at all.
 *
 * @returns the league, or null when nothing matches or the choice is still
 *          open. Guessing means measuring a table against the wrong size.
 */
export function resolveLeagueByName(name: string, opts: ResolveOptions = {}): LeagueInfo | null {
  const needle = fold(name);
  if (!needle) return null;

  let candidates = ALL_LEAGUES.filter((l) => matches(l, needle));
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const country = fold(opts.country ?? "");
  if (country) {
    const sameCountry = candidates.filter((l) => fold(l.country) === country);
    if (sameCountry.length === 1) return sameCountry[0];
    if (sameCountry.length > 1) candidates = sameCountry;
  }

  const exact = candidates.filter((l) => namesOf(l).includes(needle));
  if (exact.length === 1) return exact[0];

  // The user's own competitions as a last resort: useful only when exactly one
  // surviving candidate is something they play, which the earlier steps have
  // usually settled already.
  const scope = [...(opts.seasonCompetitions ?? []), opts.clubLeague ?? ""].map(fold).filter(Boolean);
  if (scope.length > 0) {
    const played = (exact.length > 1 ? exact : candidates)
      .filter((l) => namesOf(l).some((n) => scope.includes(n)));
    if (played.length === 1) return played[0];
  }

  return null;
}

// ── Remembered sizes ─────────────────────────────────────────────────────────

/**
 * Table sizes a career has actually observed.
 *
 * Keyed by league rather than by season on purpose. A manager promoted out of
 * the Championship into the Premier League needs both sizes kept — twenty-four
 * and twenty — and a manager relegated back a year later should not have to
 * teach the app the Championship again. Season-keyed storage would relearn
 * each one every August.
 */
const KEY = "fc-league-sizes-learned";

type LearnedMap = Record<string, Record<string, number>>;

function readAll(): LearnedMap {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LearnedMap) : {};
  } catch { return {}; }
}

export function learnedSize(careerId: string, leagueId: number | null | undefined): number | null {
  if (!careerId || leagueId == null) return null;
  const n = readAll()[careerId]?.[String(leagueId)];
  return typeof n === "number" && n > 0 ? n : null;
}

/** Stores a size observed from a table read end to end. */
export function rememberSize(careerId: string, leagueId: number | null | undefined, size: number): void {
  if (!careerId || leagueId == null || !(size > 0)) return;
  try {
    const all = readAll();
    all[careerId] = { ...(all[careerId] ?? {}), [String(leagueId)]: size };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* a lost lesson only costs the hint */ }
}

/** Wipes what a career learned — for a save restarted on another game edition,
 *  where every league may be a different size. */
export function forgetSizes(careerId: string): void {
  try {
    const all = readAll();
    delete all[careerId];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* nothing to do */ }
}
