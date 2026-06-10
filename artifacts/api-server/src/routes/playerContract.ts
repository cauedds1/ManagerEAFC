import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerContractInfoTable } from "@workspace/db";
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

router.get("/player/:careerId/contract", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const [contract] = await db
      .select()
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, careerId))
      .limit(1);
    res.json({ contract: contract ?? null });
  } catch (err) {
    console.error("[playerContract] GET:", err);
    res.status(500).json({ error: "Erro ao buscar contrato" });
  }
});

router.put("/player/:careerId/contract", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const { currentClub, marketValue, weeklyWage, contractUntil } = req.body as {
      currentClub?: string; marketValue?: string; weeklyWage?: string; contractUntil?: string;
    };
    const existing = await db
      .select({ id: playerContractInfoTable.id })
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, careerId))
      .limit(1);

    const data = {
      playerCareerId: careerId,
      currentClub: currentClub ?? "",
      marketValue: marketValue ?? "",
      weeklyWage: weeklyWage ?? "",
      contractUntil: contractUntil ?? "",
      updatedAt: Date.now(),
    };

    let contract;
    if (existing.length > 0) {
      [contract] = await db
        .update(playerContractInfoTable)
        .set(data)
        .where(eq(playerContractInfoTable.playerCareerId, careerId))
        .returning();
    } else {
      [contract] = await db
        .insert(playerContractInfoTable)
        .values(data)
        .returning();
    }
    res.json({ contract });
  } catch (err) {
    console.error("[playerContract] PUT:", err);
    res.status(500).json({ error: "Erro ao salvar contrato" });
  }
});

export default router;
