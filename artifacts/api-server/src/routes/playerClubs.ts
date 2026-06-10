import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerClubHistoryTable } from "@workspace/db";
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

router.get("/player/:careerId/clubs", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const clubs = await db
      .select()
      .from(playerClubHistoryTable)
      .where(eq(playerClubHistoryTable.playerCareerId, careerId))
      .orderBy(asc(playerClubHistoryTable.startSeason));
    res.json({ clubs });
  } catch (err) {
    console.error("[playerClubs] GET:", err);
    res.status(500).json({ error: "Erro ao buscar clubes" });
  }
});

router.post("/player/:careerId/clubs", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerClubHistoryTable.$inferInsert>;
    const [club] = await db
      .insert(playerClubHistoryTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    res.json({ club });
  } catch (err) {
    console.error("[playerClubs] POST:", err);
    res.status(500).json({ error: "Erro ao criar entrada de clube" });
  }
});

router.patch("/player/:careerId/clubs/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerClubHistoryTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerClubHistoryTable)
      .set(body)
      .where(and(eq(playerClubHistoryTable.id, id), eq(playerClubHistoryTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Clube não encontrado" }); return; }
    res.json({ club: updated });
  } catch (err) {
    console.error("[playerClubs] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar clube" });
  }
});

router.delete("/player/:careerId/clubs/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerClubHistoryTable)
      .where(and(eq(playerClubHistoryTable.id, id), eq(playerClubHistoryTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerClubs] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar clube" });
  }
});

export default router;
