import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAwardsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { emitCareerEvent } from "../lib/playerTimeline";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

router.get("/player/:careerId/awards", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const awards = await db
      .select()
      .from(playerAwardsTable)
      .where(eq(playerAwardsTable.playerCareerId, careerId));
    res.json({ awards });
  } catch (err) {
    console.error("[playerAwards] GET:", err);
    res.status(500).json({ error: "Erro ao buscar prêmios" });
  }
});

router.post("/player/:careerId/awards", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerAwardsTable.$inferInsert>;
    const [award] = await db
      .insert(playerAwardsTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    // Timeline: a trophy/award earned.
    void emitCareerEvent(careerId, {
      eventType: "award", icon: "🏆", category: "conquista", seasonYear: award.season ?? "",
      title: award.awardName || "Award", meta: { awardName: award.awardName, awardType: award.awardType, competition: award.competition ?? "" },
    }).catch(() => {});
    res.json({ award });
  } catch (err) {
    console.error("[playerAwards] POST:", err);
    res.status(500).json({ error: "Erro ao criar prêmio" });
  }
});

router.patch("/player/:careerId/awards/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const { awardName, awardType, season, competition, details } = req.body as { awardName?: string; awardType?: string; season?: string; competition?: string; details?: string };
    const [updated] = await db
      .update(playerAwardsTable)
      .set({ awardName, awardType, season, competition, details })
      .where(and(eq(playerAwardsTable.id, id), eq(playerAwardsTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Prêmio não encontrado" }); return; }
    res.json({ award: updated });
  } catch (err) {
    console.error("[playerAwards] PATCH:", err);
    res.status(500).json({ error: "Erro ao editar prêmio" });
  }
});

router.delete("/player/:careerId/awards/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerAwardsTable)
      .where(and(eq(playerAwardsTable.id, id), eq(playerAwardsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerAwards] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar prêmio" });
  }
});

export default router;
