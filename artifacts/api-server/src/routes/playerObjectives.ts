import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAgentObjectivesTable } from "@workspace/db";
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

router.get("/player/:careerId/objectives", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const objectives = await db
      .select()
      .from(playerAgentObjectivesTable)
      .where(eq(playerAgentObjectivesTable.playerCareerId, careerId))
      .orderBy(desc(playerAgentObjectivesTable.createdAt));
    res.json({ objectives });
  } catch (err) {
    console.error("[playerObjectives] GET:", err);
    res.status(500).json({ error: "Erro ao buscar objetivos" });
  }
});

router.post("/player/:careerId/objectives", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerAgentObjectivesTable.$inferInsert>;
    const [objective] = await db
      .insert(playerAgentObjectivesTable)
      .values({ ...body, playerCareerId: careerId, createdAt: Date.now() })
      .returning();
    res.json({ objective });
  } catch (err) {
    console.error("[playerObjectives] POST:", err);
    res.status(500).json({ error: "Erro ao criar objetivo" });
  }
});

router.patch("/player/:careerId/objectives/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerAgentObjectivesTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerAgentObjectivesTable)
      .set(body)
      .where(and(eq(playerAgentObjectivesTable.id, id), eq(playerAgentObjectivesTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Objetivo não encontrado" }); return; }
    res.json({ objective: updated });
  } catch (err) {
    console.error("[playerObjectives] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar objetivo" });
  }
});

router.delete("/player/:careerId/objectives/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerAgentObjectivesTable)
      .where(and(eq(playerAgentObjectivesTable.id, id), eq(playerAgentObjectivesTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerObjectives] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar objetivo" });
  }
});

export default router;
