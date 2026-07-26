import { Router } from "express";
import { db, clubsTable } from "@workspace/db";
import { sql, inArray, eq } from "drizzle-orm";
import { isR2Configured, cacheExternalImage } from "../lib/r2Storage";
import { requireAuth } from "../middleware/auth";

const router = Router();

const LOGO_CACHE_DELAY_MS = 50;

/**
 * Caches club logos and league logos to R2 in the background.
 * League logos are processed FIRST (fewer items, visible in the main list before
 * any league is expanded). Club logos follow.
 * Only processes entries whose URLs still point to media.api-sports.io.
 */
async function cacheClubImagesInBackground(): Promise<void> {
  if (!isR2Configured()) return;
  try {
    const clubs = await db.select().from(clubsTable);

    // ── 1. League logos FIRST — one per unique leagueId (~40-50 items) ──────
    const seenLeagues = new Set<number>();
    for (const club of clubs) {
      if (!club.leagueId || seenLeagues.has(club.leagueId)) continue;
      seenLeagues.add(club.leagueId);
      if (club.leagueLogo && !club.leagueLogo.includes("media.api-sports.io")) continue;
      const rawUrl = `https://media.api-sports.io/football/leagues/${club.leagueId}.png`;
      try {
        const r2Url = await cacheExternalImage(rawUrl, `cached-images/leagues/${club.leagueId}.png`);
        if (r2Url) {
          await db.update(clubsTable)
            .set({ leagueLogo: r2Url })
            .where(eq(clubsTable.leagueId, club.leagueId));
        }
      } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, LOGO_CACHE_DELAY_MS));
    }

    // ── 2. Club logos ──────────────────────────────────────────────────────
    for (const club of clubs) {
      if (!club.logoUrl || !club.logoUrl.includes("media.api-sports.io")) continue;
      try {
        const r2Url = await cacheExternalImage(club.logoUrl, `cached-images/clubs/${club.id}.png`);
        if (r2Url) {
          await db.update(clubsTable).set({ logoUrl: r2Url }).where(eq(clubsTable.id, club.id));
        }
      } catch { /* ignore individual failures */ }
      await new Promise((r) => setTimeout(r, LOGO_CACHE_DELAY_MS));
    }
  } catch { /* non-fatal */ }
}

/** Retorna o season correto para ligas europeias (calendário Ago–Jun).
 *  Ex: abril/2026 → 2025; setembro/2026 → 2026 */
function currentSeason(): number {
  const now = new Date();
  return now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

/**
 * Current season per league (as of 2025/26):
 * – European Aug-Jun leagues  → 2025 (the 2025/26 season)
 * – South American Jan-Dec    → 2026 (the 2026 season)
 * – Nordic/Asian spring       → 2026 (started early 2026)
 * – Asia Oct-May (ISL, A-League, UAE, Saudi) → 2025
 */
const LEAGUE_SEASON_MAP: Record<number, number> = {
  // England (2025/26)
  39: 2025, 40: 2025, 41: 2025, 42: 2025,
  // Germany (2025/26)
  78: 2025, 79: 2025, 80: 2025,
  // France (2025/26)
  61: 2025, 62: 2025,
  // Italy (2025/26)
  135: 2025, 136: 2025,
  // Spain (2025/26)
  140: 2025, 141: 2025,
  // Netherlands (2025/26)
  88: 2025,
  // Portugal (2025/26)
  94: 2025,
  // Belgium (2025/26)
  144: 2025,
  // Scotland (2025/26)
  179: 2025,
  // Switzerland (2025/26)
  207: 2025,
  // Austria (2025/26)
  218: 2025,
  // Turkey (2025/26)
  203: 2025,
  // Greece (2025/26)
  197: 2025,
  // Croatia (2025/26)
  210: 2025,
  // Hungary (2025/26)
  271: 2025,
  // Ukraine (2025/26)
  333: 2025,
  // Czech Republic (2025/26)
  345: 2025,
  // Cyprus (2025/26)
  318: 2025,
  // Azerbaijan (2025/26)
  419: 2025,
  // Romania (2025/26)
  283: 2025,
  // Poland (2025/26)
  106: 2025,
  // Denmark (2025/26)
  119: 2025,
  // Norway (2026, Apr-Oct)
  103: 2026,
  // Sweden (2026, Apr-Oct)
  113: 2026,
  // Finland (2026, Apr-Oct)
  244: 2026,
  // Ireland (2026, Mar-Nov)
  357: 2026,
  // Saudi Arabia (2025/26)
  307: 2025,
  // UAE (2025/26)
  301: 2025,
  // India ISL (2025/26)
  323: 2025,
  // Australia A-League (2025/26)
  188: 2025,
  // South Korea K League (2026, Mar-Dec)
  292: 2026,
  // China Super League (2026, Mar-Dec)
  169: 2026,
  // Thailand (2026, Feb-Dec)
  296: 2026,
  // Brazil Série A/B/C + Copa do Brasil (2026, calendar year)
  71: 2026, 72: 2026, 75: 2026, 76: 2026, 73: 2026,
  // Argentina (2026, Clausura)
  128: 2026,
  // Colombia (2026)
  239: 2026,
  // Chile (2026)
  265: 2026,
  // Uruguay (2026)
  268: 2026,
  // Paraguay (2026)
  250: 2026,
  // Bolivia (2026)
  344: 2026,
  // Ecuador (2026)
  242: 2026,
  // Peru (2026)
  281: 2026,
  // Venezuela (2026)
  299: 2026,
  // MLS (2026, Mar-Dec)
  253: 2026,
  // CONMEBOL Libertadores (2026 edition, Feb-Nov)
  13: 2026,
  // UEFA competitions (2025/26)
  2: 2025, 3: 2025, 848: 2025,
};

export function seasonForLeague(leagueId: number): number {
  return LEAGUE_SEASON_MAP[leagueId] ?? currentSeason();
}

const API_FOOTBALL_BASE = "https://v3.football.api-sports.io";

interface LeagueInput {
  id: number;
  name: string;
  country?: string;
}

interface ApiTeamItem {
  team: { id: number; name: string; logo: string; country: string };
  venue?: { name?: string; city?: string; capacity?: number };
}

router.get("/clubs", async (_req, res) => {
  try {
    const clubs = await db.select().from(clubsTable);
    if (clubs.length === 0) return res.status(204).end();

    const cachedAt = Number(clubs[0].cachedAt);

    // Trigger background R2 caching if any logos are still api-sports.io URLs
    const needsCaching = clubs.some(
      (c) => (c.logoUrl && c.logoUrl.includes("media.api-sports.io")) ||
              (c.leagueId > 0 && (!c.leagueLogo || c.leagueLogo.includes("media.api-sports.io"))),
    );
    if (needsCaching) cacheClubImagesInBackground().catch(() => {});

    return res.json({
      clubs: clubs.map((c) => ({
        id: c.id,
        name: c.name,
        logo: c.logoUrl,
        leagueLogo: c.leagueLogo ?? "",
        league: c.league,
        leagueId: c.leagueId,
        country: c.country ?? undefined,
      })),
      cachedAt,
    });
  } catch (err) {
    console.error("GET /clubs error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/clubs", requireAuth, async (req, res) => {
  try {
    const body = req.body as {
      clubs?: Array<{
        id: number;
        name: string;
        logo: string;
        league: string;
        leagueId: number;
        country?: string;
      }>;
      cachedAt?: number;
    };

    const { clubs, cachedAt } = body;
    if (!Array.isArray(clubs) || clubs.length === 0 || typeof cachedAt !== "number") {
      return res.status(400).json({ error: "clubs array and cachedAt required" });
    }

    const values = clubs.map((c) => ({
      id: c.id,
      name: c.name,
      logoUrl: c.logo ?? "",
      league: c.league,
      leagueId: c.leagueId,
      country: c.country ?? null,
      cachedAt,
    }));

    await db.transaction(async (tx) => {
      await tx.delete(clubsTable);
      const CHUNK = 200;
      for (let i = 0; i < values.length; i += CHUNK) {
        await tx.insert(clubsTable).values(values.slice(i, i + CHUNK));
      }
    });

    return res.json({ ok: true, count: clubs.length });
  } catch (err) {
    console.error("PUT /clubs error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/clubs/fetch", requireAuth, async (req, res) => {
  try {
    const apiKey = process.env.API_FOOTBALL_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: "API_FOOTBALL_KEY not configured on server" });
    }

    const { leagues } = req.body as { leagues?: LeagueInput[] };
    if (!Array.isArray(leagues) || leagues.length === 0) {
      return res.status(400).json({ error: "leagues array required" });
    }

    const teamsMap = new Map<number, {
      id: number; name: string; logo: string; league: string; leagueId: number; country: string;
    }>();

    for (const league of leagues) {
      try {
        const r = await fetch(`${API_FOOTBALL_BASE}/teams?league=${league.id}&season=${seasonForLeague(league.id)}`, {
          headers: { "x-apisports-key": apiKey },
        });
        if (!r.ok) continue;
        let json: { response?: unknown };
        try { json = await r.json(); } catch { continue; }
        if (!Array.isArray(json.response)) continue;
        for (const item of json.response as ApiTeamItem[]) {
          if (!teamsMap.has(item.team.id)) {
            teamsMap.set(item.team.id, {
              id: item.team.id,
              name: item.team.name,
              logo: item.team.logo ?? "",
              league: league.name,
              leagueId: league.id,
              country: item.team.country ?? league.country ?? "",
            });
          }
        }
        await new Promise((r) => setTimeout(r, 300));
      } catch {}
    }

    const clubs = Array.from(teamsMap.values());
    if (clubs.length === 0) {
      return res.status(502).json({ error: "No clubs fetched from API-Football" });
    }

    const cachedAt = Date.now();
    const values = clubs.map((c) => ({
      id: c.id,
      name: c.name,
      logoUrl: c.logo,
      league: c.league,
      leagueId: c.leagueId,
      country: c.country ?? null,
      cachedAt,
    }));

    await db.transaction(async (tx) => {
      await tx.delete(clubsTable);
      const CHUNK = 200;
      for (let i = 0; i < values.length; i += CHUNK) {
        await tx.insert(clubsTable).values(values.slice(i, i + CHUNK));
      }
    });

    // Background-cache all logos to R2 so future GET /clubs returns CDN URLs
    cacheClubImagesInBackground().catch(() => {});

    return res.json({ ok: true, count: clubs.length });
  } catch (err) {
    console.error("POST /clubs/fetch error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /clubs/fetch-missing
 * Fetches clubs ONLY for leagues that currently have 0 clubs in the DB.
 * Does an upsert so existing leagues are untouched.
 * Body: { leagues: Array<{ id, name, country? }> }
 */
router.post("/clubs/fetch-missing", requireAuth, async (req, res) => {
  try {
    const apiKey = process.env.API_FOOTBALL_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: "API_FOOTBALL_KEY not configured on server" });
    }

    const { leagues } = req.body as { leagues?: LeagueInput[] };
    if (!Array.isArray(leagues) || leagues.length === 0) {
      return res.status(400).json({ error: "leagues array required" });
    }

    // Find which leagues already have clubs in DB
    const leagueIds = leagues.map((l) => l.id);
    const existing = await db
      .selectDistinct({ leagueId: clubsTable.leagueId })
      .from(clubsTable)
      .where(inArray(clubsTable.leagueId, leagueIds));
    const presentIds = new Set(existing.map((r) => r.leagueId));
    const missing = leagues.filter((l) => !presentIds.has(l.id));

    if (missing.length === 0) {
      return res.json({ ok: true, fetched: 0, skipped: leagues.length });
    }

    const teamsMap = new Map<number, {
      id: number; name: string; logo: string; league: string; leagueId: number; country: string;
    }>();

    for (const league of missing) {
      try {
        const r = await fetch(
          `${API_FOOTBALL_BASE}/teams?league=${league.id}&season=${seasonForLeague(league.id)}`,
          { headers: { "x-apisports-key": apiKey } },
        );
        if (!r.ok) continue;
        let json: { response?: unknown };
        try { json = await r.json(); } catch { continue; }
        if (!Array.isArray(json.response)) continue;
        for (const item of json.response as ApiTeamItem[]) {
          if (!teamsMap.has(item.team.id)) {
            teamsMap.set(item.team.id, {
              id: item.team.id,
              name: item.team.name,
              logo: item.team.logo ?? "",
              league: league.name,
              leagueId: league.id,
              country: item.team.country ?? league.country ?? "",
            });
          }
        }
        await new Promise((r) => setTimeout(r, 300));
      } catch {}
    }

    const clubs = Array.from(teamsMap.values());
    if (clubs.length === 0) {
      return res.json({ ok: true, fetched: 0, skipped: leagues.length - missing.length, noData: missing.length });
    }

    const cachedAt = Date.now();
    const values = clubs.map((c) => ({
      id: c.id,
      name: c.name,
      logoUrl: c.logo,
      league: c.league,
      leagueId: c.leagueId,
      country: c.country ?? null,
      cachedAt,
    }));

    const CHUNK = 200;
    for (let i = 0; i < values.length; i += CHUNK) {
      await db
        .insert(clubsTable)
        .values(values.slice(i, i + CHUNK))
        .onConflictDoUpdate({
          target: clubsTable.id,
          set: {
            name: sql`excluded.name`,
            logoUrl: sql`excluded.logo_url`,
            league: sql`excluded.league`,
            leagueId: sql`excluded.league_id`,
            country: sql`excluded.country`,
            cachedAt: sql`excluded.cached_at`,
          },
        });
    }

    cacheClubImagesInBackground().catch(() => {});

    return res.json({ ok: true, fetched: clubs.length, skipped: leagues.length - missing.length });
  } catch (err) {
    console.error("POST /clubs/fetch-missing error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/clubs", requireAuth, async (_req, res) => {
  try {
    await db.delete(clubsTable);
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /clubs error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /clubs/admin-refresh?league=71  (header x-admin-secret)
 * Refetches the club LIST of one league (or every league present in the DB
 * when ?league is omitted) without touching other leagues. Bumps cachedAt on
 * all rows so devices holding a local cache adopt the fresh list on next boot.
 */
router.post("/clubs/admin-refresh", async (req, res) => {
  const adminSecret = process.env.ADMIN_SECRET;
  if (!adminSecret || req.headers["x-admin-secret"] !== adminSecret) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) return res.status(503).json({ error: "API_FOOTBALL_KEY not configured" });

  try {
    const existing = await db
      .select({ leagueId: clubsTable.leagueId, league: clubsTable.league })
      .from(clubsTable);
    const nameById = new Map<number, string>();
    for (const r of existing) if (r.leagueId > 0 && !nameById.has(r.leagueId)) nameById.set(r.leagueId, r.league);

    const leagueParam = req.query.league ? parseInt(String(req.query.league), 10) : null;
    const targets: Array<{ id: number; name: string }> = leagueParam
      ? [{ id: leagueParam, name: String(req.query.name ?? nameById.get(leagueParam) ?? `League ${leagueParam}`) }]
      : Array.from(nameById, ([id, name]) => ({ id, name }));
    if (targets.length === 0) return res.status(400).json({ error: "No leagues to refresh" });

    const results: Array<{ league: number; name: string; teams: number }> = [];
    for (const league of targets) {
      const r = await fetch(`${API_FOOTBALL_BASE}/teams?league=${league.id}&season=${seasonForLeague(league.id)}`, {
        headers: { "x-apisports-key": apiKey },
        signal: AbortSignal.timeout(15000),
      }).catch(() => null);
      if (!r || !r.ok) { results.push({ league: league.id, name: league.name, teams: -1 }); continue; }
      let json: { response?: unknown };
      try { json = await r.json(); } catch { results.push({ league: league.id, name: league.name, teams: -1 }); continue; }
      if (!Array.isArray(json.response) || json.response.length === 0) {
        results.push({ league: league.id, name: league.name, teams: 0 });
        continue; // empty answer must not wipe a league that has data
      }
      const values = (json.response as ApiTeamItem[]).map((item) => ({
        id: item.team.id,
        name: item.team.name,
        logoUrl: item.team.logo ?? "",
        league: league.name,
        leagueId: league.id,
        country: item.team.country ?? null,
        cachedAt: Date.now(),
      }));
      await db.transaction(async (tx) => {
        await tx.delete(clubsTable).where(eq(clubsTable.leagueId, league.id));
        const CHUNK = 200;
        for (let i = 0; i < values.length; i += CHUNK) {
          await tx.insert(clubsTable).values(values.slice(i, i + CHUNK)).onConflictDoUpdate({
            target: clubsTable.id,
            set: {
              name: sql`excluded.name`,
              logoUrl: sql`excluded.logo_url`,
              league: sql`excluded.league`,
              leagueId: sql`excluded.league_id`,
              country: sql`excluded.country`,
              cachedAt: sql`excluded.cached_at`,
            },
          });
        }
      });
      results.push({ league: league.id, name: league.name, teams: values.length });
      await new Promise((r2) => setTimeout(r2, 300));
    }

    // One shared timestamp so every device's cachedAt comparison sees "newer".
    await db.update(clubsTable).set({ cachedAt: Date.now() });
    cacheClubImagesInBackground().catch(() => {});
    return res.json({ ok: true, refreshed: results });
  } catch (err) {
    console.error("POST /clubs/admin-refresh error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
