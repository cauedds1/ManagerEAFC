import { Router } from "express";
import { db, squadPlayersTable } from "@workspace/db";
import { eq, sql, ilike } from "drizzle-orm";
import { isR2Configured, cacheExternalImage } from "../lib/r2Storage";
import { requireAuth } from "../middleware/auth";

const router = Router();

// No TTL — squad data is permanent once cached. Manual refresh via POST /fetch only.
const API_FOOTBALL_BASE = "https://v3.football.api-sports.io";

interface SquadPlayerBody {
  id: number;
  name: string;
  age: number;
  position: string;
  positionPtBr: string;
  photo: string;
  number?: number;
}

function normalizePosToGroup(pos: string): string {
  const p = (pos ?? "").toUpperCase().trim();
  if (["GOALKEEPER", "GK", "GOL"].includes(p)) return "Goalkeeper";
  if (["DEFENDER", "CB", "SW", "LB", "RB", "LWB", "RWB", "WB", "CENTREBACK", "FULLBACK", "ZAG", "LAT"].includes(p)) return "Defender";
  if (["MIDFIELDER", "CDM", "DM", "DMF", "CM", "LW", "LM", "RW", "RM", "CAM", "AM", "AMF", "CF", "SS",
       "VOL", "MC", "MEI", "PE", "PD", "SA", "DEFENSIVEMID", "CENTRALMID", "ATTACKINGMID", "LEFTWING", "RIGHTWING", "SECONDSTRIKER"].includes(p)) return "Midfielder";
  if (["ATTACKER", "FORWARD", "ST", "FW", "WF", "CA", "ATA", "STRIKER", "BROADFORWARD"].includes(p)) return "Attacker";
  return "Midfielder";
}

const POSITION_PT_BR: Record<string, string> = {
  Goalkeeper: "GOL",
  Defender:   "DEF",
  Midfielder: "MID",
  Attacker:   "ATA",
};

interface ApiFootballPlayer {
  id: number;
  name: string;
  age: number;
  number?: number;
  position: string;
  photo: string;
}

async function fetchApiFootballSquad(teamId: number, apiKey: string): Promise<SquadPlayerBody[] | null> {
  const res = await fetch(`${API_FOOTBALL_BASE}/players/squads?team=${teamId}`, {
    headers: { "x-apisports-key": apiKey },
  });
  if (!res.ok) {
    console.error(`[squad] api-football /players/squads team=${teamId} HTTP ${res.status}`);
    return null;
  }
  let json: { response?: Array<{ players?: ApiFootballPlayer[] }>; errors?: unknown; results?: number };
  try {
    json = await res.json();
  } catch {
    console.error(`[squad] api-football /players/squads team=${teamId} unparseable body`);
    return null;
  }
  const raw = json.response?.[0]?.players;
  if (!Array.isArray(raw) || raw.length === 0) {
    // api-football reports auth/plan/rate-limit problems as HTTP 200 with an
    // empty response and the real reason in `errors` — surface it or debugging
    // dead-ends at a generic 502.
    console.error(`[squad] api-football empty squad team=${teamId} results=${json.results ?? "?"} errors=${JSON.stringify(json.errors ?? {})}`);
    return null;
  }

  return raw.map((p) => {
    const pos = normalizePosToGroup(p.position);
    return {
      id: p.id,
      name: p.name,
      age: p.age ?? 0,
      position: pos,
      positionPtBr: POSITION_PT_BR[pos] ?? "MID",
      photo: p.photo ?? "",
      number: p.number ?? undefined,
    };
  });
}

export async function buildAndSaveSquad(teamId: number): Promise<SquadPlayerBody[] | null> {
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) return null;

  const players = await fetchApiFootballSquad(teamId, apiKey);
  if (!players || players.length === 0) return null;

  const cachedAt = Date.now();

  // Preserve any existing R2 photo URLs — never downgrade a cached R2 URL back to api-sports.io
  const existingRows = await db
    .select({ playerId: squadPlayersTable.playerId, photo: squadPlayersTable.photo })
    .from(squadPlayersTable)
    .where(eq(squadPlayersTable.teamId, teamId));
  const existingR2Photos = new Map<number, string>();
  for (const row of existingRows) {
    if (row.photo && !row.photo.includes("media.api-sports.io")) {
      existingR2Photos.set(row.playerId, row.photo);
    }
  }

  const values = players.map((p) => ({
    teamId,
    playerId: p.id,
    name: p.name,
    age: p.age ?? 0,
    position: p.position,
    positionPtBr: p.positionPtBr,
    // Restore R2 URL if this player already had one cached
    photo: existingR2Photos.get(p.id) ?? p.photo ?? "",
    playerNumber: p.number ?? null,
    source: "api-football@v2",
    cachedAt,
  }));

  await db.transaction(async (tx) => {
    await tx.delete(squadPlayersTable).where(eq(squadPlayersTable.teamId, teamId));
    const CHUNK = 100;
    for (let i = 0; i < values.length; i += CHUNK) {
      await tx.insert(squadPlayersTable).values(values.slice(i, i + CHUNK));
    }
  });

  // Only trigger background caching for players whose photo still points to api-sports.io
  const playersNeedingCache = players.filter(
    (p) => !existingR2Photos.has(p.id) && p.photo && p.photo.includes("media.api-sports.io"),
  );
  if (isR2Configured() && playersNeedingCache.length > 0) {
    cacheSquadPhotosInBackground(teamId, playersNeedingCache).catch(() => {});
  }

  return players;
}

const PHOTO_CACHE_DELAY_MS = 100;

async function cacheSquadPhotosInBackground(teamId: number, players: SquadPlayerBody[]): Promise<void> {
  for (const player of players) {
    if (!player.photo || !player.photo.includes("media.api-sports.io")) continue;
    try {
      const r2Url = await cacheExternalImage(player.photo, `cached-images/players/${player.id}.png`);
      if (r2Url) {
        await db
          .update(squadPlayersTable)
          .set({ photo: r2Url })
          .where(
            sql`team_id = ${teamId} AND player_id = ${player.id}`,
          );
      }
    } catch {
      // ignore individual failures
    }
    await new Promise((r) => setTimeout(r, PHOTO_CACHE_DELAY_MS));
  }
}

function rowsToResponse(rows: typeof squadPlayersTable.$inferSelect[]) {
  const [rawSource, schemaVersion = null] = rows[0].source.split("@");
  return {
    players: rows.map((r) => ({
      id: r.playerId,
      name: r.name,
      age: r.age,
      position: r.position,
      positionPtBr: r.positionPtBr,
      photo: r.photo,
      number: r.playerNumber ?? undefined,
    })),
    source: rawSource,
    cachedAt: Number(rows[0].cachedAt),
    schemaVersion,
  };
}

// The static frontend catalog only maps the most common national teams to their
// api-football ids. For everything else the server resolves the id by name via
// /teams?search= (entries flagged national:true), caching the answer permanently —
// one API call per nation, shared by every user.
router.get("/national-team/resolve", requireAuth, async (req, res) => {
  try {
    const name = String(req.query.name ?? "").trim();
    if (name.length < 3 || name.length > 60) return res.status(400).json({ error: "Invalid name" });
    const nameKey = name.toLowerCase();

    const cached = await db
      .execute(sql`SELECT team_id, team_name, logo FROM national_team_resolutions WHERE name_key = ${nameKey}`)
      .then((r) => r.rows as Array<{ team_id: number; team_name: string; logo: string }>);
    if (cached.length > 0) {
      return res.json({ id: Number(cached[0].team_id), name: cached[0].team_name, logo: cached[0].logo });
    }

    const apiKey = process.env.API_FOOTBALL_KEY;
    if (!apiKey) return res.status(204).end();

    const apiRes = await fetch(`${API_FOOTBALL_BASE}/teams?search=${encodeURIComponent(name)}`, {
      headers: { "x-apisports-key": apiKey },
    });
    if (!apiRes.ok) return res.status(204).end();
    let json: { response?: Array<{ team?: { id: number; name: string; national?: boolean; logo?: string } }> };
    try { json = await apiRes.json(); } catch { return res.status(204).end(); }

    const nationals = (json.response ?? [])
      .map((r) => r.team)
      .filter((t): t is { id: number; name: string; national?: boolean; logo?: string } => !!t && t.national === true && t.id > 0);
    // Exact name match wins ("Ireland" must not resolve to "Northern Ireland");
    // otherwise only accept an unambiguous single result.
    const exact = nationals.find((t) => t.name.toLowerCase() === nameKey);
    const team = exact ?? (nationals.length === 1 ? nationals[0] : undefined);
    if (!team) return res.status(204).end();

    const logo = team.logo || `https://media.api-sports.io/football/teams/${team.id}.png`;
    await db.execute(sql`
      INSERT INTO national_team_resolutions (name_key, team_id, team_name, logo, cached_at)
      VALUES (${nameKey}, ${team.id}, ${team.name}, ${logo}, ${Date.now()})
      ON CONFLICT (name_key) DO NOTHING
    `);
    return res.json({ id: team.id, name: team.name, logo });
  } catch (err) {
    console.error("GET /national-team/resolve error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/squad/:teamId", async (req, res) => {
  try {
    const teamId = parseInt(req.params.teamId ?? "", 10);
    if (isNaN(teamId) || teamId <= 0) {
      return res.status(400).json({ error: "Invalid teamId" });
    }

    const rows = await db
      .select()
      .from(squadPlayersTable)
      .where(eq(squadPlayersTable.teamId, teamId));

    // Permanent cache — serve existing rows without TTL check.
    // Only fetch from API Football if the team has never been cached.
    if (rows.length > 0) return res.json(rowsToResponse(rows));

    // No API key — serve stale DB data if available (never discard what we have)
    if (!process.env.API_FOOTBALL_KEY) {
      if (rows.length > 0) return res.json(rowsToResponse(rows));
      return res.status(204).end();
    }

    const players = await buildAndSaveSquad(teamId);
    if (!players || players.length === 0) {
      if (rows.length > 0) return res.json(rowsToResponse(rows));
      return res.status(204).end();
    }

    const freshRows = await db
      .select()
      .from(squadPlayersTable)
      .where(eq(squadPlayersTable.teamId, teamId));

    if (freshRows.length === 0) return res.status(204).end();
    return res.json(rowsToResponse(freshRows));
  } catch (err) {
    console.error("GET /squad/:teamId error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// requireAuth: this path ALWAYS hits api-football with the server key —
// anonymous loops would burn the paid quota.
router.post("/squad/:teamId/fetch", requireAuth, async (req, res) => {
  try {
    const teamId = parseInt(req.params.teamId ?? "", 10);
    if (isNaN(teamId) || teamId <= 0) {
      return res.status(400).json({ error: "Invalid teamId" });
    }

    if (!process.env.API_FOOTBALL_KEY) {
      return res.status(503).json({ error: "API_FOOTBALL_KEY not configured on server" });
    }

    const players = await buildAndSaveSquad(teamId);
    if (!players) {
      return res.status(502).json({ error: "Failed to fetch squad from API-Football" });
    }

    return res.json({
      players,
      source: "api-football@v2",
      cachedAt: Date.now(),
      schemaVersion: "v2",
    });
  } catch (err) {
    console.error("POST /squad/:teamId/fetch error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /squad/prefetch-all
// Accepts { teamIds: number[] } and background-fetches any teams that are stale/missing
// in the DB. Responds immediately with 202 so the client doesn't wait.
// Because the DB is shared across all users, this only needs to run once per 7 days
// for everyone to benefit.
router.post("/squad/prefetch-all", requireAuth, async (req, res) => {
  try {
    const { teamIds } = req.body as { teamIds?: unknown };
    if (!Array.isArray(teamIds) || teamIds.length === 0) {
      return res.status(400).json({ error: "teamIds array required" });
    }
    const ids = (teamIds as unknown[]).filter(
      (id): id is number => typeof id === "number" && id > 0,
    );
    if (ids.length === 0) return res.status(400).json({ error: "No valid teamIds" });
    if (!process.env.API_FOOTBALL_KEY) return res.status(204).end();

    // Respond immediately — work happens in background
    res.status(202).json({ queued: ids.length });
    void (async () => {
      const DELAY_MS = 300; // ~3 req/sec, well within API-Football rate limits
      for (const teamId of ids) {
        try {
          // Permanent cache — skip if team already has any data in DB
          const rows = await db
            .select({ teamId: squadPlayersTable.teamId })
            .from(squadPlayersTable)
            .where(eq(squadPlayersTable.teamId, teamId))
            .limit(1);
          if (rows.length > 0) continue; // already cached — skip forever

          await buildAndSaveSquad(teamId);
          // Only delay after an actual API call
          await new Promise<void>((r) => setTimeout(r, DELAY_MS));
        } catch {
          // Ignore individual team failures — continue with the rest
        }
      }
    })();
    return;
  } catch (err) {
    console.error("POST /squad/prefetch-all error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/squad/:teamId", async (req, res) => {
  try {
    const teamId = parseInt(req.params.teamId ?? "", 10);
    if (isNaN(teamId) || teamId <= 0) {
      return res.status(400).json({ error: "Invalid teamId" });
    }

    const body = req.body as {
      players?: SquadPlayerBody[];
      source?: string;
      cachedAt?: number;
      schemaVersion?: string;
    };

    const { players, source, cachedAt, schemaVersion } = body;
    if (!Array.isArray(players) || typeof source !== "string" || typeof cachedAt !== "number") {
      return res.status(400).json({ error: "players, source, and cachedAt required" });
    }

    if (players.length === 0) {
      return res.status(400).json({ error: "players array must not be empty" });
    }

    const storedSource = schemaVersion ? `${source}@${schemaVersion}` : source;

    const values = players.map((p) => ({
      teamId,
      playerId: p.id,
      name: p.name,
      age: p.age ?? 0,
      position: p.position,
      positionPtBr: p.positionPtBr,
      photo: p.photo ?? "",
      playerNumber: p.number ?? null,
      source: storedSource,
      cachedAt,
    }));

    await db.transaction(async (tx) => {
      await tx.delete(squadPlayersTable).where(eq(squadPlayersTable.teamId, teamId));
      const CHUNK = 100;
      for (let i = 0; i < values.length; i += CHUNK) {
        await tx.insert(squadPlayersTable).values(values.slice(i, i + CHUNK));
      }
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("PUT /squad/:teamId error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// Global player name search across all cached squads in the DB.
// Used by the goal-scorer / MOTM autocomplete so players are found
// regardless of which teams are pre-cached on the client.
router.get("/players/search", async (req, res) => {
  try {
    const q = ((req.query.q as string) ?? "").trim();
    if (q.length < 2) return res.json({ players: [] });

    const rows = await db
      .select()
      .from(squadPlayersTable)
      .where(ilike(squadPlayersTable.name, `%${q}%`))
      .limit(20);

    // Deduplicate by playerId — keep first occurrence (any team is fine for display)
    const seen = new Set<number>();
    const players = [];
    for (const r of rows) {
      if (seen.has(r.playerId)) continue;
      seen.add(r.playerId);
      players.push({
        id: r.playerId,
        name: r.name,
        age: r.age,
        position: r.position,
        positionPtBr: r.positionPtBr,
        photo: r.photo,
      });
    }

    return res.json({ players });
  } catch (err) {
    console.error("GET /players/search error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
