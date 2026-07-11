import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerSeasonCompetitionsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<typeof playerCareersTable.$inferSelect | null> {
  const [c] = await db
    .select()
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return c ?? null;
}

type CompType = "domestic_league" | "domestic_cup" | "european";
const TYPES: CompType[] = ["domestic_league", "domestic_cup", "european"];

// Whitelist + coerce an incoming competition payload into columns.
function sanitize(body: Record<string, unknown>): Partial<typeof playerSeasonCompetitionsTable.$inferInsert> {
  const out: Partial<typeof playerSeasonCompetitionsTable.$inferInsert> = {};
  if (typeof body.name === "string") out.name = body.name.slice(0, 120);
  if (typeof body.type === "string" && TYPES.includes(body.type as CompType)) out.type = body.type as CompType;
  const intField = (k: string): number | null | undefined => {
    if (!(k in body)) return undefined;
    const v = body[k];
    if (v === null || v === "") return null;
    const n = Number(v);
    return isFinite(n) ? Math.round(n) : null;
  };
  for (const k of ["position", "totalTeams", "wins", "draws", "losses", "points", "groupWins", "groupDraws", "groupLosses", "groupPoints"] as const) {
    const v = intField(k);
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  if (typeof body.phase === "string") out.phase = body.phase.slice(0, 60);
  if (typeof body.eliminated === "boolean") out.eliminated = body.eliminated;
  if (typeof body.bracketJson === "string") out.bracketJson = body.bracketJson;
  // Domestic league points are always derived from W/D so they can't drift.
  if (out.type === "domestic_league") {
    const w = (out.wins ?? 0) as number, d = (out.draws ?? 0) as number;
    if (out.wins != null || out.draws != null) out.points = w * 3 + d;
  }
  return out;
}

// ── List a season's competitions (auto-seeds the club league when empty) ──
router.get("/player/:careerId/competitions", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const season = (typeof req.query.season === "string" && req.query.season) || career.currentSeason || "";
    let rows = await db
      .select()
      .from(playerSeasonCompetitionsTable)
      .where(and(eq(playerSeasonCompetitionsTable.playerCareerId, careerId), eq(playerSeasonCompetitionsTable.seasonYear, season)));

    // First open of a season → seed the domestic league from the current club so
    // the card isn't empty (parity with manager mode's buildInitial).
    if (rows.length === 0 && (career.clubLeague || "").trim()) {
      const [seeded] = await db
        .insert(playerSeasonCompetitionsTable)
        .values({ playerCareerId: careerId, seasonYear: season, name: career.clubLeague!.trim(), type: "domestic_league", totalTeams: 20, createdAt: Date.now() })
        .returning();
      rows = [seeded];
    }

    res.json({ competitions: rows, season });
  } catch (err) {
    console.error("[playerCompetitions] GET:", err);
    res.status(500).json({ error: "Erro ao buscar competições" });
  }
});

// ── Add a competition to a season ──
router.post("/player/:careerId/competitions", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const season = (typeof body.season === "string" && body.season) || career.currentSeason || "";
    const clean = sanitize(body);
    if (!clean.name) { res.status(400).json({ error: "Nome da competição obrigatório" }); return; }
    // Truncating mid-JSON would corrupt the bracket — reject oversize instead.
    if (typeof clean.bracketJson === "string" && clean.bracketJson.length > 40000) {
      res.status(400).json({ error: "bracketJson muito grande" }); return;
    }

    // Idempotent by name: concurrent loads/devices auto-creating the same
    // competition must not produce duplicate carousel slides.
    const existing = await db
      .select()
      .from(playerSeasonCompetitionsTable)
      .where(and(eq(playerSeasonCompetitionsTable.playerCareerId, careerId), eq(playerSeasonCompetitionsTable.seasonYear, season)));
    const dup = existing.find((c) => c.name.trim().toLowerCase() === clean.name!.trim().toLowerCase());
    if (dup) { res.json({ competition: dup }); return; }

    // Only one domestic_league per season → demote any existing one to cup.
    if (clean.type === "domestic_league") {
      await db
        .update(playerSeasonCompetitionsTable)
        .set({ type: "domestic_cup" })
        .where(and(eq(playerSeasonCompetitionsTable.playerCareerId, careerId), eq(playerSeasonCompetitionsTable.seasonYear, season), eq(playerSeasonCompetitionsTable.type, "domestic_league")));
    }

    const [comp] = await db
      .insert(playerSeasonCompetitionsTable)
      .values({ playerCareerId: careerId, seasonYear: season, name: clean.name, type: clean.type ?? "domestic_cup", ...clean, createdAt: Date.now() })
      .returning();
    res.json({ competition: comp });
  } catch (err) {
    console.error("[playerCompetitions] POST:", err);
    res.status(500).json({ error: "Erro ao criar competição" });
  }
});

// ── Update a competition ──
router.patch("/player/:careerId/competitions/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);

    const [existing] = await db
      .select()
      .from(playerSeasonCompetitionsTable)
      .where(and(eq(playerSeasonCompetitionsTable.id, id), eq(playerSeasonCompetitionsTable.playerCareerId, careerId)))
      .limit(1);
    if (!existing) { res.status(404).json({ error: "Competição não encontrada" }); return; }

    const clean = sanitize((req.body ?? {}) as Record<string, unknown>);
    if (typeof clean.bracketJson === "string" && clean.bracketJson.length > 40000) {
      res.status(400).json({ error: "bracketJson muito grande" }); return;
    }
    // Switching TO domestic_league → demote the season's other league entry.
    if (clean.type === "domestic_league") {
      await db
        .update(playerSeasonCompetitionsTable)
        .set({ type: "domestic_cup" })
        .where(and(eq(playerSeasonCompetitionsTable.playerCareerId, careerId), eq(playerSeasonCompetitionsTable.seasonYear, existing.seasonYear), eq(playerSeasonCompetitionsTable.type, "domestic_league")));
    }
    const [updated] = await db
      .update(playerSeasonCompetitionsTable)
      .set(clean)
      .where(and(eq(playerSeasonCompetitionsTable.id, id), eq(playerSeasonCompetitionsTable.playerCareerId, careerId)))
      .returning();
    res.json({ competition: updated });
  } catch (err) {
    console.error("[playerCompetitions] PATCH:", err);
    res.status(500).json({ error: "Erro ao editar competição" });
  }
});

// ── Delete a competition ──
router.delete("/player/:careerId/competitions/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerSeasonCompetitionsTable)
      .where(and(eq(playerSeasonCompetitionsTable.id, id), eq(playerSeasonCompetitionsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerCompetitions] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar competição" });
  }
});

export default router;
