import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerClubHistoryTable, playerContractInfoTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router = Router();

// "2025/26" + N years → "2028/29". Falls back to the raw label for odd input.
function seasonPlusYears(season: string, years: number): string {
  const m = (season || "").match(/^(\d{4})\/(\d{2})$/);
  if (!m) return season;
  const start = parseInt(m[1], 10) + years;
  return `${start}/${String(start + 1).slice(2)}`;
}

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
    const { playerName, position, nationality, birthYear, photo, clubName, clubLogo, clubLeague, clubId, personality } = req.body as {
      playerName: string;
      position?: string;
      nationality?: string;
      birthYear?: number;
      photo?: string;
      clubName?: string;
      clubLogo?: string;
      clubLeague?: string;
      clubId?: number;
      personality?: string;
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
        photo: photo ?? "",
        clubName: clubName ?? "",
        clubLogo: clubLogo ?? "",
        clubLeague: clubLeague ?? "",
        clubId: clubId ?? 0,
        personality: personality ?? "",
        createdAt: Date.now(),
      })
      .returning();
    // Seed the club timeline with the starting club so the Clubs tab reflects it.
    if (clubName?.trim()) {
      await db.insert(playerClubHistoryTable).values({
        playerCareerId: career.id,
        clubName: clubName.trim(),
        clubLogo: clubLogo ?? "",
        leagueName: clubLeague ?? "",
        startSeason: career.currentSeason ?? "",
      });
    }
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
    const { playerName, position, nationality, birthYear, currentSeason, attributesDetail, clubName, clubLogo, clubLeague, clubId, squadAvgOvr, squadMaxOvr, squadSize } = req.body as Partial<{
      playerName: string; position: string; nationality: string; birthYear: number; currentSeason: string; attributesDetail: string;
      clubName: string; clubLogo: string; clubLeague: string; clubId: number; squadAvgOvr: number; squadMaxOvr: number; squadSize: number;
    }>;
    const updates: Record<string, unknown> = {};
    if (playerName !== undefined) updates.playerName = playerName;
    if (position !== undefined) updates.position = position;
    if (nationality !== undefined) updates.nationality = nationality;
    if (birthYear !== undefined) updates.birthYear = birthYear;
    if (currentSeason !== undefined) updates.currentSeason = currentSeason;
    if (attributesDetail !== undefined) updates.attributesDetail = attributesDetail;
    if (clubName !== undefined) updates.clubName = clubName;
    if (clubLogo !== undefined) updates.clubLogo = clubLogo;
    if (clubLeague !== undefined) updates.clubLeague = clubLeague;
    if (clubId !== undefined) updates.clubId = clubId;
    if (squadAvgOvr !== undefined) updates.squadAvgOvr = squadAvgOvr;
    if (squadMaxOvr !== undefined) updates.squadMaxOvr = squadMaxOvr;
    if (squadSize !== undefined) updates.squadSize = squadSize;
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

// Athlete club transfer: change the player's current club. Updates the career's
// club fields AND maintains the club-history timeline (closes the current spell,
// opens a new one starting in the current season). The Squad/Matches/Competitions
// tabs follow the new clubId automatically.
router.post("/player/careers/:id/transfer", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const id = parseInt(req.params.id, 10);
    const { clubName, clubLogo, clubLeague, clubId, transferType, transferFee, contractYears, loanMonths, weeklyWage } = req.body as Partial<{
      clubName: string; clubLogo: string; clubLeague: string; clubId: number; transferType: string; transferFee: string;
      contractYears: number; loanMonths: number; weeklyWage: string;
    }>;
    if (!clubName?.trim()) { res.status(400).json({ error: "clubName é obrigatório" }); return; }

    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
      .limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    // Transferring to the club you're already at would just duplicate the
    // history spell — treat it as a no-op field refresh.
    const sameClub = (career.clubName ?? "").trim().toLowerCase() === clubName.trim().toLowerCase()
      && (career.clubId ?? 0) === (clubId ?? 0);
    if (sameClub) {
      const [same] = await db
        .update(playerCareersTable)
        .set({ clubLogo: clubLogo ?? career.clubLogo, clubLeague: clubLeague ?? career.clubLeague })
        .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
        .returning();
      res.json({ career: same });
      return;
    }

    const season = career.currentSeason || "";

    // Close the current open spell (the one without an end season), if any.
    const history = await db
      .select()
      .from(playerClubHistoryTable)
      .where(eq(playerClubHistoryTable.playerCareerId, id));
    const open = history.filter((h) => !h.endSeason?.trim());
    for (const h of open) {
      await db.update(playerClubHistoryTable).set({ endSeason: season }).where(eq(playerClubHistoryTable.id, h.id));
    }

    // Open the new spell.
    await db.insert(playerClubHistoryTable).values({
      playerCareerId: id,
      clubName: clubName.trim(),
      clubLogo: clubLogo ?? "",
      leagueName: clubLeague ?? "",
      startSeason: season,
      transferType: transferType ?? "",
      transferFee: transferFee ?? "",
    });

    // Point the career at the new club.
    const [updated] = await db
      .update(playerCareersTable)
      .set({ clubName: clubName.trim(), clubLogo: clubLogo ?? "", clubLeague: clubLeague ?? "", clubId: clubId ?? 0 })
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
      .returning();

    // The transfer sets the new contract (the Contract tab reflects it).
    // Permanent/free → new wage + contract-until = season + years.
    // Loan → contract-until = loan end; wage kept (loans keep the parent deal).
    const [existingContract] = await db
      .select()
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, id))
      .limit(1);
    const isLoan = (loanMonths ?? 0) > 0;
    const until = isLoan
      ? seasonPlusYears(season, (loanMonths ?? 0) >= 24 ? 2 : (loanMonths ?? 0) >= 12 ? 1 : 0)
      : seasonPlusYears(season, Math.max(1, contractYears ?? 1));
    const contractData = {
      playerCareerId: id,
      currentClub: clubName.trim(),
      marketValue: existingContract?.marketValue ?? "",
      weeklyWage: isLoan ? (existingContract?.weeklyWage ?? "") : (weeklyWage ?? ""),
      contractUntil: until,
      updatedAt: Date.now(),
    };
    if (existingContract) {
      await db.update(playerContractInfoTable).set(contractData).where(eq(playerContractInfoTable.playerCareerId, id));
    } else {
      await db.insert(playerContractInfoTable).values(contractData);
    }

    res.json({ career: updated });
  } catch (err) {
    console.error("[playerCareer] POST /player/careers/:id/transfer:", err);
    res.status(500).json({ error: "Erro ao transferir o atleta" });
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
