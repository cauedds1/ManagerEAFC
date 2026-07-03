import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerContractInfoTable, playerMatchesTable } from "@workspace/db";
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

// The in-game "now" = the latest registered match date.
async function latestMatchDate(careerId: number): Promise<string | null> {
  const [m] = await db
    .select({ date: playerMatchesTable.date })
    .from(playerMatchesTable)
    .where(eq(playerMatchesTable.playerCareerId, careerId))
    .orderBy(desc(playerMatchesTable.date))
    .limit(1);
  return m?.date ?? null;
}

// Add whole years to a "YYYY-MM-DD" date, clamping Feb 29 → Feb 28.
export function addYearsToDate(date: string, years: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!m) return date;
  const y = parseInt(m[1], 10) + years;
  let d = parseInt(m[3], 10);
  const mo = parseInt(m[2], 10);
  if (mo === 2 && d === 29) d = 28;
  return `${y}-${m[2]}-${String(d).padStart(2, "0")}`;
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
    const currentDate = await latestMatchDate(careerId);
    res.json({ contract: contract ?? null, currentDate });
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
    const { currentClub, marketValue, weeklyWage, contractStart, contractEnd } = req.body as {
      currentClub?: string; marketValue?: string; weeklyWage?: string; contractStart?: string; contractEnd?: string;
    };
    const [existing] = await db
      .select()
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, careerId))
      .limit(1);

    const start = contractStart ?? existing?.contractStart ?? (await latestMatchDate(careerId)) ?? new Date().toISOString().slice(0, 10);
    const data = {
      playerCareerId: careerId,
      currentClub: currentClub ?? existing?.currentClub ?? "",
      marketValue: marketValue ?? existing?.marketValue ?? "",
      weeklyWage: weeklyWage ?? existing?.weeklyWage ?? "",
      contractStart: start,
      contractEnd: contractEnd ?? existing?.contractEnd ?? "",
      contractUntil: contractEnd ?? existing?.contractEnd ?? "",
      updatedAt: Date.now(),
    };

    let contract;
    if (existing) {
      [contract] = await db.update(playerContractInfoTable).set(data).where(eq(playerContractInfoTable.playerCareerId, careerId)).returning();
    } else {
      [contract] = await db.insert(playerContractInfoTable).values(data).returning();
    }
    res.json({ contract });
  } catch (err) {
    console.error("[playerContract] PUT:", err);
    res.status(500).json({ error: "Erro ao salvar contrato" });
  }
});

// Renew: extend the end date by N years ON TOP of the current end, optionally
// updating the wage. Start stays; the extension is added to the existing term.
router.post("/player/:careerId/contract/renew", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const { addYears = 1, weeklyWage } = req.body as { addYears?: number; weeklyWage?: string };
    const [existing] = await db
      .select()
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, careerId))
      .limit(1);
    if (!existing) { res.status(404).json({ error: "Sem contrato para renovar" }); return; }

    const now = (await latestMatchDate(careerId)) ?? new Date().toISOString().slice(0, 10);
    // Extend from the current end, but never from a date already in the past.
    const base = existing.contractEnd && existing.contractEnd >= now ? existing.contractEnd : now;
    const years = Math.max(1, Math.round(addYears));
    const newEnd = addYearsToDate(base, years);

    const [contract] = await db
      .update(playerContractInfoTable)
      .set({ contractEnd: newEnd, contractUntil: newEnd, weeklyWage: weeklyWage?.trim() ? weeklyWage.trim() : existing.weeklyWage, updatedAt: Date.now() })
      .where(eq(playerContractInfoTable.playerCareerId, careerId))
      .returning();
    res.json({ contract });
  } catch (err) {
    console.error("[playerContract] renew:", err);
    res.status(500).json({ error: "Erro ao renovar contrato" });
  }
});

export default router;
