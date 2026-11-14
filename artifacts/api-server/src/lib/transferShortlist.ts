import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { readSituation, type SituationInput } from "./clubSituation";
import {
  targetBand, budgetCeiling, shortlist, inPositionGroup, readPositionGroup,
  type Band, type Candidate, type PositionGroup, type Shortlisted,
} from "./transferMarket";

/**
 * Getting the shortlist out of the database.
 *
 * `transferMarket` decides who a club could sign; this decides which rows to
 * ask for. Both the conversational director and the older one-shot suggestion
 * panel go through here, so there is exactly one answer to "who could this club
 * realistically buy" and no endpoint left that makes names up.
 */

// ── League strength ──────────────────────────────────────────────────────────

interface LeagueStat { name: string; folded: string; median: number; count: number }

let leagueStatsCache: { at: number; stats: LeagueStat[] } | null = null;
// The player table only changes when an admin imports a new CSV, so an hour is
// generous rather than tight; it exists to survive a long-lived process, not to
// track anything that moves.
const LEAGUE_STATS_TTL = 60 * 60 * 1000;

function fold(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The median overall of every competition in the player data.
 *
 * One grouped query over roughly a hundred leagues, cached. Matching the
 * career's league name inside SQL instead would need the same folding and
 * alias handling in a place where it cannot be tested.
 *
 * Competitions with very few players are left out: a median taken from a
 * handful of rows is noise, and it would be used to decide what a club can
 * afford.
 */
async function leagueStats(): Promise<LeagueStat[]> {
  if (leagueStatsCache && Date.now() - leagueStatsCache.at < LEAGUE_STATS_TTL) {
    return leagueStatsCache.stats;
  }

  const rows = await db.execute(sql`
    SELECT league_name,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY overall) AS median,
           count(*) AS n
      FROM sofifa_players
     WHERE league_name <> ''
     GROUP BY league_name
    HAVING count(*) >= 40
  `);

  type Row = { league_name: string; median: string | number; n: string | number };
  const stats: LeagueStat[] = (rows as unknown as Row[])
    .map((r) => ({
      name: r.league_name,
      folded: fold(r.league_name),
      median: Number(r.median),
      count: Number(r.n),
    }))
    .filter((s) => isFinite(s.median) && s.median > 0);

  leagueStatsCache = { at: Date.now(), stats };
  return stats;
}

/**
 * Matches a league name against the player data, longest match first.
 *
 * Exported for its own sake: the pairing of a career's league name with the
 * data's is the one step here that can silently pick the wrong competition,
 * and "Série A" must not claim a club playing in "Série A2".
 *
 * @returns the league's median overall, or null when nothing matches — which
 *          sends the band back to the division rather than to a guess.
 */
export function matchLeagueMedian(leagueName: string | null | undefined, stats: LeagueStat[]): number | null {
  const needle = fold(leagueName ?? "");
  if (!needle) return null;

  let best: LeagueStat | null = null;
  for (const s of stats) {
    if (s.folded === needle) return s.median;
    const hit = s.folded.length >= 4 && (s.folded.includes(needle) || needle.includes(s.folded));
    if (hit && (!best || s.folded.length > best.folded.length)) best = s;
  }
  return best ? best.median : null;
}

// ── Candidates ───────────────────────────────────────────────────────────────

const POSITION_SQL: Record<PositionGroup, string> = {
  GOL: "GK",
  DEF: "CB|LB|RB|LWB|RWB|SW",
  MID: "CDM|CM|CAM|LM|RM",
  ATA: "ST|CF|LW|RW|LF|RF",
};

export interface PoolQueryArgs {
  group: PositionGroup;
  min: number;
  max: number;
  ceiling: number | null;
}

/**
 * The three queries, built but not run.
 *
 * Three narrow queries rather than one broad one: a single query ordered by
 * overall and capped would return the top of the band and nothing else, so the
 * cheap player with room to grow — the one a club in the lower divisions
 * actually signs — would never appear.
 *
 * Separated from the execution so the composed SQL can be rendered and checked
 * without a database. A composed query that is wrong does not fail in a test;
 * it fails in production, inside a user's conversation.
 */
export function poolQueries(args: PoolQueryArgs) {
  const { group, min, max, ceiling } = args;
  const centre = (min + max) / 2;
  const posRegex = `(^|[^A-Z])(${POSITION_SQL[group]})([^A-Z]|$)`;
  // An unpriced player is kept: missing data is not a price.
  const priceClause = ceiling != null
    ? sql`AND (p.value_eur IS NULL OR p.value_eur <= ${ceiling})`
    : sql``;

  const base = sql`
      FROM sofifa_players p
     WHERE p.overall BETWEEN ${min} AND ${max}
       AND upper(p.positions) ~ ${posRegex}
       ${priceClause}
  `;

  const cols = sql`
    SELECT p.sofifa_id, p.short_name, p.long_name, p.club_name, p.league_name,
           p.overall, p.potential, p.nationality, p.positions, p.value_eur
  `;

  return {
    best: sql`${cols} ${base} ORDER BY p.overall DESC, p.value_eur ASC NULLS LAST LIMIT 12`,
    middle: sql`${cols} ${base} ORDER BY abs(p.overall - ${centre}) ASC, p.value_eur ASC NULLS LAST LIMIT 12`,
    upside: sql`${cols} ${base} AND p.potential - p.overall >= 5
                ORDER BY (p.potential - p.overall) DESC, p.value_eur ASC NULLS LAST LIMIT 12`,
  };
}

async function fetchPool(args: PoolQueryArgs): Promise<Candidate[]> {
  const q = poolQueries(args);
  const [best, middle, upside] = await Promise.all([
    db.execute(q.best), db.execute(q.middle), db.execute(q.upside),
  ]);

  type Row = {
    sofifa_id: number; short_name: string; long_name: string; club_name: string;
    league_name: string; overall: number; potential: number; nationality: string;
    positions: string; value_eur: string | number | null;
  };

  const seen = new Set<number>();
  const out: Candidate[] = [];

  for (const chunk of [best, middle, upside]) {
    for (const r of chunk as unknown as Row[]) {
      if (seen.has(r.sofifa_id)) continue;
      seen.add(r.sofifa_id);
      out.push({
        sofifaId: r.sofifa_id,
        // The long name is the one a user recognises; the short one is the
        // fallback for rows that have none.
        name: (r.long_name || r.short_name || "").trim(),
        clubName: r.club_name,
        leagueName: r.league_name,
        overall: r.overall,
        potential: r.potential,
        nationality: r.nationality,
        positions: r.positions,
        valueEur: r.value_eur == null ? null : Number(r.value_eur),
        // The player table holds no ages. Rather than guess one from potential,
        // the shortlist prints none.
        age: null,
      });
    }
  }

  return out.filter((c) => c.name.length > 0 && inPositionGroup(c.positions, args.group));
}

// ── The whole job ────────────────────────────────────────────────────────────

export interface ShortlistResult {
  /** null when the caller's text named no position — ask, do not search all four. */
  group: PositionGroup | null;
  list: Shortlisted[];
  band: Band | null;
  /** One line for the prompt saying where the band came from. */
  bandNote: string;
  /** True when the database could not be reached; the caller says so rather than
   *  implying the market is empty. */
  failed: boolean;
}

/**
 * Everything between "the user wants a centre-back" and a list of real players.
 *
 * Never throws. A database that is down must not take the conversation with it:
 * the director then has no names today, which is a thing he can say.
 */
export async function assembleShortlist(args: {
  context: SituationInput;
  /** Free text that may name a position — a field, or what the user typed. */
  positionText: string | null | undefined;
  /** Players the club already owns, never offered back to it. */
  squadNames?: string[];
  perProfile?: number;
}): Promise<ShortlistResult> {
  const group = readPositionGroup(args.positionText);
  if (!group) return { group: null, list: [], band: null, bandNote: "", failed: false };

  try {
    const situation = readSituation(args.context);
    const median = matchLeagueMedian(args.context.clubLeague, await leagueStats());
    const band = targetBand(situation, median);
    const ceiling = budgetCeiling(args.context.remainingTransferBudget);
    const pool = await fetchPool({ group, min: band.min, max: band.max, ceiling });
    const list = shortlist(pool, {
      group, band, ceiling,
      excludeNames: args.squadNames,
      perProfile: args.perProfile,
    });

    const bandNote = band.source === "league"
      ? `\n(Nível de referência: mediana de geral da liga do clube. Faixa alvo ${band.min}–${band.max}.)`
      : `\n(Liga do clube não encontrada no banco de jogadores; faixa alvo ${band.min}–${band.max} estimada pela divisão.)`;

    return { group, list, band, bandNote, failed: false };
  } catch (err) {
    console.error("assembleShortlist falhou", err);
    return { group, list: [], band: null, bandNote: "", failed: true };
  }
}
