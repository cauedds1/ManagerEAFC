import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerInjuriesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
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

async function injuryOwnerCareer(injuryId: number, userId: number): Promise<number | null> {
  const [row] = await db
    .select({ careerId: playerInjuriesTable.playerCareerId, userId: playerCareersTable.userId })
    .from(playerInjuriesTable)
    .innerJoin(playerCareersTable, eq(playerInjuriesTable.playerCareerId, playerCareersTable.id))
    .where(eq(playerInjuriesTable.id, injuryId))
    .limit(1);
  if (!row || row.userId !== userId) return null;
  return row.careerId;
}

router.get("/player/:careerId/injuries", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const injuries = await db
      .select()
      .from(playerInjuriesTable)
      .where(eq(playerInjuriesTable.playerCareerId, careerId))
      .orderBy(desc(playerInjuriesTable.createdAt));
    res.json({ injuries });
  } catch (err) {
    console.error("[playerInjuries] GET:", err);
    res.status(500).json({ error: "Erro ao buscar lesões" });
  }
});

// Mark an injury recovered (or back to active).
router.patch("/player/injuries/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (await injuryOwnerCareer(id, req.user!.id) === null) { res.status(404).json({ error: "Lesão não encontrada" }); return; }
    const { status } = req.body as { status?: string };
    const next = status === "recovered" ? "recovered" : "active";
    const [updated] = await db
      .update(playerInjuriesTable)
      .set({ status: next, recoveredAt: next === "recovered" ? Date.now() : 0 })
      .where(eq(playerInjuriesTable.id, id))
      .returning();
    if (next === "recovered" && updated) {
      void emitCareerEvent(updated.playerCareerId, {
        eventType: "recovery", icon: "💪", category: "lesao", seasonYear: updated.seasonYear ?? "",
        title: "Recovered from injury", meta: { opponent: updated.opponent ?? "" },
      }).catch(() => {});
    }
    res.json({ injury: updated });
  } catch (err) {
    console.error("[playerInjuries] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar lesão" });
  }
});

export default router;
