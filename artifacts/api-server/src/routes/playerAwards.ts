import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAwardsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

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
    res.json({ award });
  } catch (err) {
    console.error("[playerAwards] POST:", err);
    res.status(500).json({ error: "Erro ao criar prêmio" });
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
