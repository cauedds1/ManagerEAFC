import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerTransferInterestsTable } from "@workspace/db";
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

router.get("/player/:careerId/transfers", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const transfers = await db
      .select()
      .from(playerTransferInterestsTable)
      .where(eq(playerTransferInterestsTable.playerCareerId, careerId))
      .orderBy(desc(playerTransferInterestsTable.date));
    res.json({ transfers });
  } catch (err) {
    console.error("[playerTransfers] GET:", err);
    res.status(500).json({ error: "Erro ao buscar transferências" });
  }
});

router.post("/player/:careerId/transfers", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerTransferInterestsTable.$inferInsert>;
    const [transfer] = await db
      .insert(playerTransferInterestsTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    res.json({ transfer });
  } catch (err) {
    console.error("[playerTransfers] POST:", err);
    res.status(500).json({ error: "Erro ao criar interesse de transferência" });
  }
});

router.patch("/player/:careerId/transfers/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerTransferInterestsTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerTransferInterestsTable)
      .set(body)
      .where(and(eq(playerTransferInterestsTable.id, id), eq(playerTransferInterestsTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Transferência não encontrada" }); return; }
    res.json({ transfer: updated });
  } catch (err) {
    console.error("[playerTransfers] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar transferência" });
  }
});

router.delete("/player/:careerId/transfers/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerTransferInterestsTable)
      .where(and(eq(playerTransferInterestsTable.id, id), eq(playerTransferInterestsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerTransfers] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar transferência" });
  }
});

export default router;
