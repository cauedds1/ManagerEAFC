import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable } from "@workspace/db";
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

router.get("/player/:careerId/matches", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const seasonYear = req.query.seasonYear as string | undefined;
    const where = seasonYear
      ? and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.seasonYear, seasonYear))
      : eq(playerMatchesTable.playerCareerId, careerId);
    const matches = await db
      .select()
      .from(playerMatchesTable)
      .where(where)
      .orderBy(desc(playerMatchesTable.date));
    res.json({ matches });
  } catch (err) {
    console.error("[playerMatches] GET:", err);
    res.status(500).json({ error: "Erro ao buscar partidas" });
  }
});

router.post("/player/:careerId/matches", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerMatchesTable.$inferInsert>;
    const [match] = await db
      .insert(playerMatchesTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    res.json({ match });
  } catch (err) {
    console.error("[playerMatches] POST:", err);
    res.status(500).json({ error: "Erro ao criar partida" });
  }
});

router.patch("/player/:careerId/matches/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerMatchesTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerMatchesTable)
      .set(body)
      .where(and(eq(playerMatchesTable.id, id), eq(playerMatchesTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Partida não encontrada" }); return; }
    res.json({ match: updated });
  } catch (err) {
    console.error("[playerMatches] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar partida" });
  }
});

router.delete("/player/:careerId/matches/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerMatchesTable)
      .where(and(eq(playerMatchesTable.id, id), eq(playerMatchesTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerMatches] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar partida" });
  }
});

export default router;
