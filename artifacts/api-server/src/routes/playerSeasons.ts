import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerSeasonsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

// Returns the career id a season belongs to, but only if owned by the user.
async function seasonOwnerCareer(seasonId: number, userId: number): Promise<number | null> {
  const [row] = await db
    .select({ careerId: playerSeasonsTable.playerCareerId, userId: playerCareersTable.userId })
    .from(playerSeasonsTable)
    .innerJoin(playerCareersTable, eq(playerSeasonsTable.playerCareerId, playerCareersTable.id))
    .where(eq(playerSeasonsTable.id, seasonId))
    .limit(1);
  if (!row || row.userId !== userId) return null;
  return row.careerId;
}

// GET seasons for a career. Seeds the first active season if none exist yet so
// existing careers (created before this feature) gain a season transparently.
router.get("/player/careers/:careerId/seasons", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }

    let seasons = await db
      .select()
      .from(playerSeasonsTable)
      .where(eq(playerSeasonsTable.playerCareerId, careerId))
      .orderBy(desc(playerSeasonsTable.createdAt));

    if (seasons.length === 0) {
      const [career] = await db
        .select({ currentSeason: playerCareersTable.currentSeason })
        .from(playerCareersTable)
        .where(eq(playerCareersTable.id, careerId))
        .limit(1);
      const label = (career?.currentSeason || "2025/26").trim() || "2025/26";
      await db.insert(playerSeasonsTable).values({ playerCareerId: careerId, label, isActive: true, createdAt: Date.now() });
      seasons = await db
        .select()
        .from(playerSeasonsTable)
        .where(eq(playerSeasonsTable.playerCareerId, careerId))
        .orderBy(desc(playerSeasonsTable.createdAt));
    }

    res.json({ seasons });
  } catch (err) {
    console.error("[playerSeasons] GET:", err);
    res.status(500).json({ error: "Erro ao buscar temporadas" });
  }
});

// Create a new season; it becomes the active one and the career's current season.
router.post("/player/careers/:careerId/seasons", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }

    const label = String((req.body as { label?: string }).label ?? "").trim();
    if (!label) { res.status(400).json({ error: "label é obrigatório" }); return; }

    await db.update(playerSeasonsTable).set({ isActive: false }).where(eq(playerSeasonsTable.playerCareerId, careerId));
    const [season] = await db
      .insert(playerSeasonsTable)
      .values({ playerCareerId: careerId, label, isActive: true, createdAt: Date.now() })
      .returning();
    await db.update(playerCareersTable).set({ currentSeason: label }).where(eq(playerCareersTable.id, careerId));

    res.json({ season });
  } catch (err) {
    console.error("[playerSeasons] POST:", err);
    res.status(500).json({ error: "Erro ao criar temporada" });
  }
});

// Patch a season: rename (label), finalize (+ summaryJson snapshot).
router.patch("/player/seasons/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (await seasonOwnerCareer(id, req.user!.id) === null) { res.status(404).json({ error: "Temporada não encontrada" }); return; }

    const { label, finalized, summaryJson } = req.body as { label?: string; finalized?: boolean; summaryJson?: string };
    const updates: Record<string, unknown> = {};
    if (typeof label === "string" && label.trim()) updates.label = label.trim();
    if (typeof finalized === "boolean") updates.finalized = finalized;
    if (typeof summaryJson === "string") updates.summaryJson = summaryJson;
    if (Object.keys(updates).length === 0) { res.status(400).json({ error: "Nada para atualizar" }); return; }

    const [updated] = await db
      .update(playerSeasonsTable)
      .set(updates)
      .where(eq(playerSeasonsTable.id, id))
      .returning();
    res.json({ season: updated });
  } catch (err) {
    console.error("[playerSeasons] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar temporada" });
  }
});

// Activate a past season (deactivates the others; updates the career's current season).
router.put("/player/seasons/:id/activate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const careerId = await seasonOwnerCareer(id, req.user!.id);
    if (careerId === null) { res.status(404).json({ error: "Temporada não encontrada" }); return; }

    await db.update(playerSeasonsTable).set({ isActive: false }).where(eq(playerSeasonsTable.playerCareerId, careerId));
    const [season] = await db
      .update(playerSeasonsTable)
      .set({ isActive: true })
      .where(eq(playerSeasonsTable.id, id))
      .returning();
    await db.update(playerCareersTable).set({ currentSeason: season.label }).where(eq(playerCareersTable.id, careerId));

    res.json({ season });
  } catch (err) {
    console.error("[playerSeasons] activate:", err);
    res.status(500).json({ error: "Erro ao ativar temporada" });
  }
});

export default router;
