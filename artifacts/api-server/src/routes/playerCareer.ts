import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router = Router();

router.get("/player/careers", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const careers = await db
      .select()
      .from(playerCareersTable)
      .where(eq(playerCareersTable.userId, userId))
      .orderBy(playerCareersTable.createdAt);
    res.json({ careers });
  } catch (err) {
    console.error("[playerCareer] GET /player/careers:", err);
    res.status(500).json({ error: "Erro ao buscar carreiras" });
  }
});

router.post("/player/careers", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { playerName, position, nationality, birthYear } = req.body as {
      playerName: string;
      position?: string;
      nationality?: string;
      birthYear?: number;
    };
    if (!playerName?.trim()) {
      res.status(400).json({ error: "playerName é obrigatório" });
      return;
    }
    const [career] = await db
      .insert(playerCareersTable)
      .values({
        userId,
        playerName: playerName.trim(),
        position: position ?? "",
        nationality: nationality ?? "",
        birthYear: birthYear ?? null,
        createdAt: Date.now(),
      })
      .returning();
    res.json({ career });
  } catch (err) {
    console.error("[playerCareer] POST /player/careers:", err);
    res.status(500).json({ error: "Erro ao criar carreira" });
  }
});

router.get("/player/careers/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const id = parseInt(req.params.id, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
      .limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }
    res.json({ career });
  } catch (err) {
    console.error("[playerCareer] GET /player/careers/:id:", err);
    res.status(500).json({ error: "Erro ao buscar carreira" });
  }
});

router.patch("/player/careers/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const id = parseInt(req.params.id, 10);
    const { playerName, position, nationality, birthYear } = req.body as Partial<{
      playerName: string; position: string; nationality: string; birthYear: number;
    }>;
    const updates: Record<string, unknown> = {};
    if (playerName !== undefined) updates.playerName = playerName;
    if (position !== undefined) updates.position = position;
    if (nationality !== undefined) updates.nationality = nationality;
    if (birthYear !== undefined) updates.birthYear = birthYear;
    const [updated] = await db
      .update(playerCareersTable)
      .set(updates)
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Carreira não encontrada" }); return; }
    res.json({ career: updated });
  } catch (err) {
    console.error("[playerCareer] PATCH /player/careers/:id:", err);
    res.status(500).json({ error: "Erro ao atualizar carreira" });
  }
});

router.delete("/player/careers/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerCareersTable)
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerCareer] DELETE /player/careers/:id:", err);
    res.status(500).json({ error: "Erro ao deletar carreira" });
  }
});

export default router;
