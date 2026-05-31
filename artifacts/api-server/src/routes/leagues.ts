import { Router } from "express";
import { db, clubInfoCacheTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { isR2Configured } from "../lib/r2Storage";

const router = Router();

export const ALL_LEAGUE_IDS = [
  // England
  39, 40, 41, 42,
  // Germany
  78, 79, 80,
  // France
  61, 62,
  // Italy
  135, 136,
  // Spain
  140, 141,
  // Netherlands
  88,
  // Portugal
  94,
  // Belgium
  144,
  // Scotland
  179,
  // Switzerland
  207,
  // Austria
  218,
  // Turkey
  203,
  // Greece
  197,
  // Croatia
  210,
  // Hungary
  271,
  // Ukraine
  333,
  // Czech Republic
  345,
  // Cyprus
  318,
  // Azerbaijan
  419,
  // Romania
  283,
  // Poland
  106,
  // Norway
  103,
  // Sweden
  113,
  // Denmark
  119,
  // Finland
  244,
  // Ireland
  357,
  // Saudi Arabia
  307,
  // UAE
  301,
  // Australia
  188,
  // South Korea
  292,
  // China
  169,
  // India
  323,
  // Thailand
  296,
  // Brazil
  71,
  // Argentina
  128,
  // Colombia
  239,
  // Chile
  265,
  // Uruguay
  268,
  // Paraguay
  250,
  // Bolivia
  344,
  // Ecuador
  242,
  // Peru
  281,
  // Venezuela
  299,
  // European Cups
  2, 3, 848,
  // CONMEBOL
  13,
];

const R2_LEAGUE_CACHE_KEY = "r2-league-logos";

/**
 * Persists the set of successfully cached league IDs to the DB.
 * Used by the admin cache endpoint to record which leagues have R2 copies.
 */
export async function saveLeagueCacheRecord(cachedIds: number[]): Promise<void> {
  const value = JSON.stringify({ cachedIds, cachedAt: Date.now() });
  await db
    .insert(clubInfoCacheTable)
    .values({
      cacheKey: R2_LEAGUE_CACHE_KEY,
      description: value,
      titlesJson: "[]",
      createdAt: Date.now(),
    })
    .onConflictDoUpdate({
      target: clubInfoCacheTable.cacheKey,
      set: { description: value },
    });
}

/**
 * GET /api/league-logos
 * Returns a map of leagueId → logoUrl.
 * Only returns R2 URLs for leagues that have been successfully cached by the admin
 * (tracked in club_info_cache). Falls back to media.api-sports.io for uncached leagues.
 * Public endpoint — no auth required.
 */
router.get("/league-logos", async (req, res) => {
  const result: Record<number, string> = {};
  const { R2_PUBLIC_URL } = process.env;

  let cachedLeagueIds = new Set<number>();

  if (isR2Configured() && R2_PUBLIC_URL) {
    try {
      const [row] = await db
        .select({ description: clubInfoCacheTable.description })
        .from(clubInfoCacheTable)
        .where(eq(clubInfoCacheTable.cacheKey, R2_LEAGUE_CACHE_KEY))
        .limit(1);

      if (row) {
        const parsed = JSON.parse(row.description) as { cachedIds?: number[] };
        cachedLeagueIds = new Set(parsed.cachedIds ?? []);
      }
    } catch {
      // DB error — fall back to all api-sports.io URLs
    }

    const base = R2_PUBLIC_URL.replace(/\/$/, "");
    for (const id of ALL_LEAGUE_IDS) {
      result[id] = cachedLeagueIds.has(id)
        ? `${base}/cached-images/leagues/${id}.png`
        : `https://media.api-sports.io/football/leagues/${id}.png`;
    }
  } else {
    for (const id of ALL_LEAGUE_IDS) {
      result[id] = `https://media.api-sports.io/football/leagues/${id}.png`;
    }
  }

  res.setHeader("Cache-Control", "public, max-age=300");
  return res.json(result);
});

export default router;
