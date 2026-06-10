import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAttributesTable } from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

router.get("/player/:careerId/attributes", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const snapshots = await db
      .select()
      .from(playerAttributesTable)
      .where(eq(playerAttributesTable.playerCareerId, careerId))
      .orderBy(asc(playerAttributesTable.date));
    res.json({ snapshots });
  } catch (err) {
    console.error("[playerAttributes] GET:", err);
    res.status(500).json({ error: "Erro ao buscar atributos" });
  }
});

router.post("/player/:careerId/attributes", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerAttributesTable.$inferInsert>;
    const [snapshot] = await db
      .insert(playerAttributesTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    res.json({ snapshot });
  } catch (err) {
    console.error("[playerAttributes] POST:", err);
    res.status(500).json({ error: "Erro ao salvar atributos" });
  }
});

router.delete("/player/:careerId/attributes/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerAttributesTable)
      .where(and(eq(playerAttributesTable.id, id), eq(playerAttributesTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerAttributes] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar snapshot" });
  }
});

export default router;
