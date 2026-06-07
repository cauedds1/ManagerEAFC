import { Router } from "express";
import multer from "multer";
import { db, sofifaPlayersTable, sofifaPlayerMapTable, squadPlayersTable, clubsTable } from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import { buildAndSaveSquad } from "./squad";
import { ALL_LEAGUE_IDS } from "./leagues";
import { LEAGUE_MAP } from "./admin";
import { seasonForLeague } from "./clubs";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024 } });

const ADMIN_JWT_SECRET = () => {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) throw new Error("ADMIN_SECRET not set");
  return `admin-${secret}`;
};

function validateAdminToken(req: Request, res: Response): boolean {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Token de admin necessário" });
    return false;
  }
  try {
    const payload = jwt.verify(header.slice(7), ADMIN_JWT_SECRET()) as { role?: string };
    if (payload.role !== "admin") throw new Error("not admin");
    return true;
  } catch {
    res.status(401).json({ error: "Token inválido ou expirado" });
    return false;
  }
}

// Maps our 4-group position (GOL/DEF/MID/ATA) to SoFIFA position abbreviations
function matchesPositionGroup(sofifaPositions: string, pos: string): boolean {
  const p = sofifaPositions.toUpperCase();
  if (pos === "GOL") return p.includes("GK");
  if (pos === "DEF") return /\b(CB|LB|RB|LWB|RWB|SW)\b/.test(p);
  if (pos === "MID") return /\b(CDM|CM|CAM|LM|RM)\b/.test(p);
  if (pos === "ATA") return /\b(ST|CF|LW|RW|LF|RF)\b/.test(p);
  return true;
}

function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
}

function normalizeClub(club: string): string {
  return club
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|sc|ac|as|ss|ca|cd|rc|rcd|ud|sd|sv|vv|bk|fk|sk|ik|gd|sl|os|cs|afc|bfc|cfc|rsc|asd|ssc|de|do|da|los|las|el|le|les|la|il|lo|dei|1899)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function strSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  let prev = 0;
  for (let i = 1; i <= m; i++) {
    prev = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? dp[j - 1] : 1 + Math.min(dp[j - 1], dp[j], prev);
      dp[j - 1] = prev;
      prev = temp;
    }
    dp[n] = prev;
  }
  const longer = Math.max(m, n);
  return (longer - dp[n]) / longer;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// ─── Admin: import CSV ────────────────────────────────────────────────────────
// POST /api/admin-panel/sofifa/import
router.post(
  "/admin-panel/sofifa/import",
  upload.single("csv"),
  async (req: Request, res: Response) => {
    if (!validateAdminToken(req, res)) return;
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file uploaded" });

    const text = file.buffer.toString("utf-8");
    const lines = text.split(/\r?\n/);
    if (lines.length < 2) return res.status(400).json({ error: "CSV vazio" });

    const header = parseCsvLine(lines[0]).map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
    const col = (name: string) => header.indexOf(name);

    // Accept player_id (SoFIFA/FuDB dataset) as alias for sofifa_id
    const sofifaIdIdx = col("sofifa_id") >= 0 ? col("sofifa_id") : col("player_id");
    const shortNameIdx = col("short_name") >= 0 ? col("short_name") : col("name");
    const longNameIdx = col("long_name");
    const clubIdx = col("club_name") >= 0 ? col("club_name") : col("club_team_id");
    const leagueIdx = col("league_name");
    const overallIdx = col("overall");
    const potentialIdx = col("potential");
    const footIdx = col("preferred_foot");
    const nationalityIdx = col("nationality_name") >= 0 ? col("nationality_name") : col("nationality");
    const heightIdx = col("height_cm");
    const weightIdx = col("weight_kg");
    const valueIdx = col("value_eur") >= 0 ? col("value_eur") : col("value");
    const positionsIdx = col("player_positions");

    if (sofifaIdIdx === -1 || overallIdx === -1 || potentialIdx === -1) {
      return res.status(400).json({
        error: "CSV sem colunas obrigatórias (sofifa_id ou player_id, overall, potential)",
        found: header.join(", "),
      });
    }

    type InsertRow = typeof sofifaPlayersTable.$inferInsert;
    const rows: InsertRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cells = parseCsvLine(line);
      const get = (idx: number) => (idx >= 0 ? (cells[idx] ?? "").replace(/^"|"$/g, "").trim() : "");

      const sofifaId = parseInt(get(sofifaIdIdx), 10);
      const overall = parseInt(get(overallIdx), 10);
      const potential = parseInt(get(potentialIdx), 10);
      if (isNaN(sofifaId) || isNaN(overall) || isNaN(potential)) continue;

      const shortName = get(shortNameIdx);
      const longName = get(longNameIdx) || shortName;
      const clubName = get(clubIdx);

      rows.push({
        sofifaId,
        shortName,
        longName,
        clubName,
        leagueName: get(leagueIdx),
        overall,
        potential,
        preferredFoot: get(footIdx).toLowerCase(),
        nationality: get(nationalityIdx),
        heightCm: parseInt(get(heightIdx), 10) || null,
        weightKg: parseInt(get(weightIdx), 10) || null,
        valueEur: parseInt(get(valueIdx), 10) || null,
        positions: get(positionsIdx),
        normName: normalizeName(shortName || longName),
        normClub: normalizeClub(clubName),
      });
    }

    if (rows.length === 0) return res.status(400).json({ error: "Nenhuma linha válida encontrada no CSV" });

    const CHUNK = 500;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      await db
        .insert(sofifaPlayersTable)
        .values(chunk)
        .onConflictDoUpdate({
          target: sofifaPlayersTable.sofifaId,
          set: {
            shortName: sql`excluded.short_name`,
            longName: sql`excluded.long_name`,
            clubName: sql`excluded.club_name`,
            leagueName: sql`excluded.league_name`,
            overall: sql`excluded.overall`,
            potential: sql`excluded.potential`,
            preferredFoot: sql`excluded.preferred_foot`,
            nationality: sql`excluded.nationality`,
            heightCm: sql`excluded.height_cm`,
            weightKg: sql`excluded.weight_kg`,
            valueEur: sql`excluded.value_eur`,
            positions: sql`excluded.positions`,
            normName: sql`excluded.norm_name`,
            normClub: sql`excluded.norm_club`,
          },
        });
    }

    // Clear stale player maps so they get re-matched with fresh data
    await db.delete(sofifaPlayerMapTable);

    return res.json({ ok: true, inserted: rows.length });
  },
);

// ─── Admin: stats ─────────────────────────────────────────────────────────────
// GET /api/admin-panel/sofifa/stats
router.get("/admin-panel/sofifa/stats", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;
  const [pc] = await db.select({ count: sql<number>`count(*)::int` }).from(sofifaPlayersTable);
  const [mc] = await db.select({ count: sql<number>`count(*)::int` }).from(sofifaPlayerMapTable);
  return res.json({ totalPlayers: pc?.count ?? 0, totalMappings: mc?.count ?? 0 });
});

// ─── Admin: clear maps ────────────────────────────────────────────────────────
// DELETE /api/admin-panel/sofifa/clear-maps
router.delete("/admin-panel/sofifa/clear-maps", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;
  await db.delete(sofifaPlayerMapTable);
  return res.json({ ok: true });
});

// ─── Squad refresh job (in-memory — admin only) ───────────────────────────────
interface SquadRefreshJob {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  startedAt: number;
  finishedAt: number | null;
  leagueId?: number;
  leagueName?: string;
}
let squadRefreshJob: SquadRefreshJob | null = null;
let leagueRefreshJob: SquadRefreshJob | null = null;

// POST /api/admin-panel/squad/refresh-all
// Starts a background job that force-refreshes every cached team from API Football.
// Responds with 202 immediately; poll /refresh-status for progress.
router.post("/admin-panel/squad/refresh-all", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  if (squadRefreshJob?.running) {
    return res.status(409).json({ error: "Atualização já em andamento", job: squadRefreshJob });
  }

  if (!process.env.API_FOOTBALL_KEY) {
    return res.status(503).json({ error: "API_FOOTBALL_KEY não configurada no servidor" });
  }

  // Collect all distinct team IDs already cached in the DB
  const rows = await db
    .selectDistinct({ teamId: squadPlayersTable.teamId })
    .from(squadPlayersTable);

  const teamIds = rows.map((r: { teamId: number }) => r.teamId).filter((id: number) => id > 0);
  if (teamIds.length === 0) {
    return res.status(400).json({ error: "Nenhum elenco cacheado para atualizar. Abra alguns times primeiro." });
  }

  squadRefreshJob = {
    running: true,
    total: teamIds.length,
    done: 0,
    failed: 0,
    startedAt: Date.now(),
    finishedAt: null,
  };

  // Respond immediately so the admin doesn't wait
  res.status(202).json({ queued: teamIds.length, job: squadRefreshJob });

  // Run in background — ~400 ms between calls ≈ 2.5 req/s (safe for API Football)
  void (async (): Promise<void> => {
    const DELAY_MS = 400;
    for (let i = 0; i < teamIds.length; i++) {
      const teamId = teamIds[i]!;
      try {
        await buildAndSaveSquad(teamId);
        squadRefreshJob!.done++;
      } catch {
        squadRefreshJob!.failed++;
      }
      if (i < teamIds.length - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, DELAY_MS));
      }
    }
    squadRefreshJob!.running = false;
    squadRefreshJob!.finishedAt = Date.now();
  })();
  return;
});

// GET /api/admin-panel/squad/refresh-status
// Returns current job progress + total cached teams count.
router.get("/admin-panel/squad/refresh-status", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  const [countRow] = await db
    .select({ count: sql<number>`count(distinct team_id)::int` })
    .from(squadPlayersTable);

  return res.json({
    job: squadRefreshJob,
    leagueJob: leagueRefreshJob,
    cachedTeams: countRow?.count ?? 0,
  });
});

// GET /api/admin-panel/squad/leagues
// Returns ALL supported leagues (from LEAGUE_MAP), with a count of how many
// teams are cached in squad_players for each league. Count may be 0.
router.get("/admin-panel/squad/leagues", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  // Count cached teams per league via clubs table
  const rows = await db
    .select({
      leagueId: clubsTable.leagueId,
      teamCount: sql<number>`count(distinct ${squadPlayersTable.teamId})::int`,
    })
    .from(clubsTable)
    .leftJoin(squadPlayersTable, eq(clubsTable.id, squadPlayersTable.teamId))
    .where(inArray(clubsTable.leagueId, ALL_LEAGUE_IDS))
    .groupBy(clubsTable.leagueId);

  const countByLeague = new Map(rows.map((r) => [r.leagueId, r.teamCount]));

  // Build full list from LEAGUE_MAP so every supported league always appears
  const leagues = Object.entries(LEAGUE_MAP)
    .map(([id, name]) => ({
      leagueId: Number(id),
      league: name,
      teamCount: countByLeague.get(Number(id)) ?? 0,
    }))
    .sort((a, b) => a.league.localeCompare(b.league));

  return res.json({ leagues });
});

// POST /api/admin-panel/squad/refresh-league
// Seeds clubs for the given league (if missing) then refreshes all their squads.
// Other leagues' data is never touched.
router.post("/admin-panel/squad/refresh-league", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  if (leagueRefreshJob?.running) {
    return res.status(409).json({ error: "Atualização de liga já em andamento", job: leagueRefreshJob });
  }
  if (squadRefreshJob?.running) {
    return res.status(409).json({ error: "Atualização geral já em andamento" });
  }

  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "API_FOOTBALL_KEY não configurada no servidor" });
  }

  const { leagueId } = req.body as { leagueId?: unknown };
  if (typeof leagueId !== "number" || leagueId <= 0) {
    return res.status(400).json({ error: "leagueId inválido" });
  }

  const leagueName = LEAGUE_MAP[leagueId];
  if (!leagueName) {
    return res.status(400).json({ error: "Liga não suportada pelo app" });
  }

  // Step 1 (sync): fetch clubs from API Football using the correct season for this league,
  // clean-replace existing league entries (removes stale/wrong IDs), then refresh squads.
  let teamIds: number[] = [];
  try {
    const season = seasonForLeague(leagueId);
    const apiRes = await fetch(
      `https://v3.football.api-sports.io/teams?league=${leagueId}&season=${season}`,
      { headers: { "x-apisports-key": apiKey }, signal: AbortSignal.timeout(12000) },
    );
    if (apiRes.ok) {
      const data = await apiRes.json() as {
        response?: Array<{ team: { id: number; name: string; logo: string; country: string } }>;
      };
      const freshClubs = (data.response ?? []).map((item) => ({
        id: item.team.id,
        name: item.team.name,
        logoUrl: item.team.logo ?? "",
        league: leagueName,
        leagueId,
        country: item.team.country ?? null,
        cachedAt: Date.now(),
      }));

      if (freshClubs.length > 0) {
        // Get old club IDs for this league so we can clean orphaned squad data
        const oldRows = await db
          .select({ id: clubsTable.id })
          .from(clubsTable)
          .where(eq(clubsTable.leagueId, leagueId));
        const oldIds = oldRows.map((r) => r.id);

        await db.transaction(async (tx) => {
          // Remove orphaned squad data for old IDs that won't exist in fresh list
          if (oldIds.length > 0) {
            await tx.delete(squadPlayersTable).where(inArray(squadPlayersTable.teamId, oldIds));
            await tx.delete(clubsTable).where(eq(clubsTable.leagueId, leagueId));
          }
          const CHUNK = 200;
          for (let i = 0; i < freshClubs.length; i += CHUNK) {
            await tx.insert(clubsTable).values(freshClubs.slice(i, i + CHUNK));
          }
        });

        teamIds = freshClubs.map((c) => c.id);
      }
    }
  } catch { /* fall through to DB lookup */ }

  // Fallback: use whatever is already in the clubs table for this league
  if (teamIds.length === 0) {
    const rows = await db
      .select({ id: clubsTable.id })
      .from(clubsTable)
      .where(eq(clubsTable.leagueId, leagueId));
    teamIds = rows.map((r) => r.id);
  }

  if (teamIds.length === 0) {
    return res.status(400).json({ error: "Não foi possível obter os times desta liga." });
  }

  leagueRefreshJob = {
    running: true,
    total: teamIds.length,
    done: 0,
    failed: 0,
    startedAt: Date.now(),
    finishedAt: null,
    leagueId,
    leagueName,
  };

  res.status(202).json({ queued: teamIds.length, job: leagueRefreshJob });

  // Step 2 (background): refresh squads for all teams in the league
  void (async (): Promise<void> => {
    const DELAY_MS = 400;
    for (let i = 0; i < teamIds.length; i++) {
      const teamId = teamIds[i]!;
      try {
        await buildAndSaveSquad(teamId);
        leagueRefreshJob!.done++;
      } catch {
        leagueRefreshJob!.failed++;
      }
      if (i < teamIds.length - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, DELAY_MS));
      }
    }
    leagueRefreshJob!.running = false;
    leagueRefreshJob!.finishedAt = Date.now();
  })();
  return;
});

// ─── Admin: clear all SoFIFA data ────────────────────────────────────────────
// DELETE /api/admin-panel/sofifa/clear-all
router.delete("/admin-panel/sofifa/clear-all", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;
  await db.delete(sofifaPlayerMapTable);
  await db.delete(sofifaPlayersTable);
  return res.json({ ok: true });
});

// ─── Public: get SoFIFA data for a player ────────────────────────────────────
// GET /api/sofifa/player/:playerId?name=...&club=...
router.get("/sofifa/player/:playerId", async (req: Request, res: Response) => {
  const playerId = parseInt(req.params.playerId, 10);
  if (isNaN(playerId) || playerId <= 0) return res.status(400).json({ error: "Invalid player ID" });

  const nameParam  = (req.query.name  as string | undefined) ?? "";
  const clubParam  = (req.query.club  as string | undefined) ?? "";
  const posParam   = (req.query.pos   as string | undefined) ?? "";
  const ovrRaw     = req.query.ovr as string | undefined;
  const ovrNum     = ovrRaw ? parseInt(ovrRaw, 10) : null;

  // EA FC internal IDs (>2^31) are game-generated for Career Mode signings.
  // Their career club ≠ real-life club in SoFIFA, so club-based matching fails.
  // We skip the map table lookup and use name + position + overall tiebreakers.
  const isEaFcId = playerId > 2_147_483_647;

  let sofifaId: number | undefined;

  if (!isEaFcId) {
    const [existing] = await db
      .select()
      .from(sofifaPlayerMapTable)
      .where(eq(sofifaPlayerMapTable.apiFootballPlayerId, playerId));
    sofifaId = existing?.sofifaId;
  }

  if (!sofifaId && nameParam) {
    const normName = normalizeName(nameParam);
    const normClub = normalizeClub(clubParam);

    const candidates = await db
      .select()
      .from(sofifaPlayersTable)
      .where(eq(sofifaPlayersTable.normName, normName));

    if (candidates.length > 0) {
      if (!isEaFcId) {
        // Real API Football IDs: match by name + club similarity.
        // The player is at their actual real-life club so this is reliable.
        const scored = candidates
          .map((c) => ({ c, sim: clubParam ? strSimilarity(c.normClub, normClub) : 0.8 }))
          .filter(({ sim }) => sim > 0.55)
          .sort((a, b) => b.sim - a.sim);

        const best = scored[0];
        const second = scored[1];

        if (best && (!second || best.sim > second.sim + 0.12)) {
          sofifaId = best.c.sofifaId;
          await db
            .insert(sofifaPlayerMapTable)
            .values({ apiFootballPlayerId: playerId, sofifaId: best.c.sofifaId, matchedAt: Date.now() })
            .onConflictDoUpdate({
              target: sofifaPlayerMapTable.apiFootballPlayerId,
              set: { sofifaId: sql`excluded.sofifa_id`, matchedAt: sql`excluded.matched_at` },
            });
        }
      } else {
        // EA FC IDs: career club ≠ real club → ignore club, use position + overall.
        //
        // Strategy (in order of confidence):
        //   1. Unique name → accept directly
        //   2. Filter by position group (GOL/DEF/MID/ATA → SoFIFA abbreviations)
        //   3. Sort remainder by overall proximity; accept if top is clearly better

        let pool = candidates;

        // Step 1: unique name
        if (pool.length === 1) {
          sofifaId = pool[0]!.sofifaId;
        } else {
          // Step 2: narrow by position group
          if (posParam) {
            const byPos = pool.filter((c) => matchesPositionGroup(c.positions, posParam));
            if (byPos.length > 0) pool = byPos;
          }

          if (pool.length === 1) {
            sofifaId = pool[0]!.sofifaId;
          } else if (pool.length > 1 && ovrNum !== null && !isNaN(ovrNum)) {
            // Step 3: sort by overall proximity
            const ranked = [...pool].sort(
              (a, b) => Math.abs(a.overall - ovrNum) - Math.abs(b.overall - ovrNum),
            );
            const first  = ranked[0]!;
            const second = ranked[1]!;
            const deltaFirst  = Math.abs(first.overall  - ovrNum);
            const deltaSecond = Math.abs(second.overall - ovrNum);
            // Accept if first is close (≤5 OVR off) and clearly better than second (≥4 apart)
            if (deltaFirst <= 5 && deltaSecond - deltaFirst >= 4) {
              sofifaId = first.sofifaId;
            }
          }
        }
      }
    }
  }

  if (!sofifaId) return res.status(404).json({ error: "No SoFIFA match" });

  const [player] = await db
    .select()
    .from(sofifaPlayersTable)
    .where(eq(sofifaPlayersTable.sofifaId, sofifaId));

  if (!player) return res.status(404).json({ error: "SoFIFA player not found" });

  return res.json({
    sofifaId: player.sofifaId,
    shortName: player.shortName,
    overall: player.overall,
    potential: player.potential,
    preferredFoot: player.preferredFoot,
    nationality: player.nationality,
    heightCm: player.heightCm,
    weightKg: player.weightKg,
    valueEur: player.valueEur,
    positions: player.positions,
    sofifaUrl: `https://sofifa.com/player/${player.sofifaId}`,
  });
});

export default router;
