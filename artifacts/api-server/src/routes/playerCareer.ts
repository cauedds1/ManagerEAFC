import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import {
  db, playerCareersTable, playerClubHistoryTable, playerContractInfoTable, playerMatchesTable,
  playerSeasonsTable, playerAttributesTable, playerAwardsTable, playerAgentObjectivesTable,
  playerSquadMembersTable, playerNewsFeedTable, playerTweetsTable, playerInjuriesTable,
} from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { getPlayerPlanState } from "../lib/playerPlanLimits";
import { emitCareerEvent } from "../lib/playerTimeline";

const router = Router();

// ── National-team search (api-football) ──────────────────────────────────────
// National teams are just `teams` with national:true; their crest lives on the
// same CDN as clubs. Used by the call-up modal to pick a selection + logo.
router.get("/player/national-teams/search", requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = (typeof req.query.q === "string" ? req.query.q : "").trim();
    if (q.length < 2) { res.json({ teams: [] }); return; }
    const apiKey = process.env.API_FOOTBALL_KEY;
    if (!apiKey) { res.json({ teams: [], error: "no_api_key" }); return; }
    const r = await fetch(`https://v3.football.api-sports.io/teams?search=${encodeURIComponent(q)}`, {
      headers: { "x-apisports-key": apiKey },
    });
    if (!r.ok) { res.json({ teams: [] }); return; }
    const data = await r.json() as { response?: Array<{ team: { id: number; name: string; country: string; national: boolean; logo: string } }> };
    const teams = (data.response ?? [])
      .filter((x) => x.team?.national)
      .map((x) => ({ id: x.team.id, name: x.team.name, country: x.team.country, logo: x.team.logo }))
      .slice(0, 12);
    res.json({ teams });
  } catch (err) {
    console.error("[playerCareer] national-teams/search:", err);
    res.json({ teams: [] });
  }
});

// A season "2025/26" nominally starts on Aug 1 of the first year — used as the
// reference date for a contract when the player has no registered matches yet.
function seasonStartDate(season: string): string {
  const m = (season || "").match(/^(\d{4})\/\d{2}$/);
  return m ? `${m[1]}-08-01` : new Date().toISOString().slice(0, 10);
}
function addYearsToDate(date: string, years: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!m) return date;
  const y = parseInt(m[1], 10) + years;
  let d = parseInt(m[3], 10); const mo = parseInt(m[2], 10);
  if (mo === 2 && d === 29) d = 28;
  return `${y}-${m[2]}-${String(d).padStart(2, "0")}`;
}
function addMonthsToDate(date: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!m) return date;
  const base = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  base.setUTCMonth(base.getUTCMonth() + months);
  return base.toISOString().slice(0, 10);
}

// Effective Player Mode plan + limits + today's AI usage for the current user.
router.get("/player/plan", requireAuth, async (req: AuthRequest, res) => {
  try {
    const state = await getPlayerPlanState(req.user!.id);
    const careers = await db
      .select({ id: playerCareersTable.id })
      .from(playerCareersTable)
      .where(eq(playerCareersTable.userId, req.user!.id));
    res.json({
      playerPlan: state.playerPlan,
      managerPlan: state.managerPlan,
      maxPlayerCareers: state.limits.maxPlayerCareers === Infinity ? null : state.limits.maxPlayerCareers,
      aiGenerationsPerDay: state.limits.aiGenerationsPerDay === Infinity ? null : state.limits.aiGenerationsPerDay,
      maxCustomPortals: state.limits.maxCustomPortals,
      aiModel: state.limits.aiModel,
      aiUsageToday: state.aiUsageToday,
      careerCount: careers.length,
    });
  } catch (err) {
    console.error("[playerCareer] GET /player/plan:", err);
    res.status(500).json({ error: "Erro ao buscar plano" });
  }
});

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

    // Enforce the player-career cap for the user's effective plan.
    const { limits, playerPlan } = await getPlayerPlanState(userId);
    if (Number.isFinite(limits.maxPlayerCareers)) {
      const existing = await db
        .select({ id: playerCareersTable.id })
        .from(playerCareersTable)
        .where(eq(playerCareersTable.userId, userId));
      if (existing.length >= limits.maxPlayerCareers) {
        res.status(403).json({
          error: `Limite de ${limits.maxPlayerCareers} carreira(s) de jogador atingido no seu plano`,
          code: "PLAN_LIMIT_REACHED",
          plan: playerPlan,
          limit: limits.maxPlayerCareers,
        });
        return;
      }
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
    // Timeline: the career begins.
    void emitCareerEvent(career.id, {
      eventType: "debut", icon: "🎬", category: "geral", seasonYear: career.currentSeason ?? "",
      title: clubName?.trim() ? `Career started at ${clubName.trim()}` : "Career started",
      meta: { club: clubName?.trim() ?? "", playerName: career.playerName },
    }).catch(() => {});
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
    const { playerName, position, nationality, birthYear, photo, currentSeason, attributesDetail, clubName, clubLogo, clubLeague, clubId, squadAvgOvr, squadMaxOvr, squadSize, lineupJson, nationalTeamName, nationalTeamLogo } = req.body as Partial<{
      playerName: string; position: string; nationality: string; birthYear: number; photo: string; currentSeason: string; attributesDetail: string;
      clubName: string; clubLogo: string; clubLeague: string; clubId: number; squadAvgOvr: number; squadMaxOvr: number; squadSize: number; lineupJson: string;
      nationalTeamName: string; nationalTeamLogo: string; nationalTeamId: number;
    }>;
    const updates: Record<string, unknown> = {};
    if (nationalTeamName !== undefined) updates.nationalTeamName = nationalTeamName;
    if (nationalTeamLogo !== undefined) updates.nationalTeamLogo = nationalTeamLogo;
    if ((req.body as { nationalTeamId?: number }).nationalTeamId !== undefined) updates.nationalTeamId = (req.body as { nationalTeamId?: number }).nationalTeamId;
    if (playerName !== undefined) updates.playerName = playerName;
    if (position !== undefined) updates.position = position;
    if (nationality !== undefined) updates.nationality = nationality;
    if (birthYear !== undefined) updates.birthYear = birthYear;
    if (photo !== undefined) updates.photo = photo;
    if (currentSeason !== undefined) updates.currentSeason = currentSeason;
    if (attributesDetail !== undefined) updates.attributesDetail = attributesDetail;
    if (clubName !== undefined) updates.clubName = clubName;
    if (clubLogo !== undefined) updates.clubLogo = clubLogo;
    if (clubLeague !== undefined) updates.clubLeague = clubLeague;
    if (clubId !== undefined) updates.clubId = clubId;
    if (squadAvgOvr !== undefined) updates.squadAvgOvr = squadAvgOvr;
    if (squadMaxOvr !== undefined) updates.squadMaxOvr = squadMaxOvr;
    if (squadSize !== undefined) updates.squadSize = squadSize;
    if (lineupJson !== undefined) updates.lineupJson = lineupJson;
    const natLineup = (req.body as { nationalLineupJson?: string }).nationalLineupJson;
    if (natLineup !== undefined) updates.nationalLineupJson = natLineup;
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

    // The transfer signs a NEW contract (the Contract tab reflects it), dated
    // from the in-game "now" (latest match date) or the season start otherwise.
    const [existingContract] = await db
      .select()
      .from(playerContractInfoTable)
      .where(eq(playerContractInfoTable.playerCareerId, id))
      .limit(1);
    const [lastMatch] = await db
      .select({ date: playerMatchesTable.date })
      .from(playerMatchesTable)
      .where(eq(playerMatchesTable.playerCareerId, id))
      .orderBy(desc(playerMatchesTable.date))
      .limit(1);
    const startDate = lastMatch?.date || seasonStartDate(season);
    const isLoan = (loanMonths ?? 0) > 0;
    const endDate = isLoan
      ? addMonthsToDate(startDate, loanMonths ?? 12)
      : addYearsToDate(startDate, Math.max(1, contractYears ?? 1));
    const contractData = {
      playerCareerId: id,
      currentClub: clubName.trim(),
      marketValue: existingContract?.marketValue ?? "",
      weeklyWage: isLoan ? (existingContract?.weeklyWage ?? "") : (weeklyWage ?? ""),
      contractStart: startDate,
      contractEnd: endDate,
      contractUntil: endDate,
      updatedAt: Date.now(),
    };
    if (existingContract) {
      await db.update(playerContractInfoTable).set(contractData).where(eq(playerContractInfoTable.playerCareerId, id));
    } else {
      await db.insert(playerContractInfoTable).values(contractData);
    }

    // Timeline: record the move.
    void emitCareerEvent(id, {
      eventType: "transfer", icon: "✈️", category: "transferencia", date: startDate, seasonYear: season,
      title: `${career.clubName || "—"} → ${clubName.trim()}`,
      meta: { fromClub: career.clubName ?? "", toClub: clubName.trim(), fee: transferFee ?? "", type: isLoan ? "loan" : (transferType ?? "") },
    }).catch(() => {});

    res.json({ career: updated });
  } catch (err) {
    console.error("[playerCareer] POST /player/careers/:id/transfer:", err);
    res.status(500).json({ error: "Erro ao transferir o atleta" });
  }
});

// Full JSON export of a player career — mirrors the manager's career export.
router.get("/player/careers/:id/export", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const id = parseInt(req.params.id, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, id), eq(playerCareersTable.userId, userId)))
      .limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    const [matches, seasons, attributes, awards, objectives, clubHistory, squadMembers, news, tweets, injuries, contract] = await Promise.all([
      db.select().from(playerMatchesTable).where(eq(playerMatchesTable.playerCareerId, id)),
      db.select().from(playerSeasonsTable).where(eq(playerSeasonsTable.playerCareerId, id)),
      db.select().from(playerAttributesTable).where(eq(playerAttributesTable.playerCareerId, id)),
      db.select().from(playerAwardsTable).where(eq(playerAwardsTable.playerCareerId, id)),
      db.select().from(playerAgentObjectivesTable).where(eq(playerAgentObjectivesTable.playerCareerId, id)),
      db.select().from(playerClubHistoryTable).where(eq(playerClubHistoryTable.playerCareerId, id)),
      db.select().from(playerSquadMembersTable).where(eq(playerSquadMembersTable.playerCareerId, id)),
      db.select().from(playerNewsFeedTable).where(eq(playerNewsFeedTable.playerCareerId, id)),
      db.select().from(playerTweetsTable).where(eq(playerTweetsTable.playerCareerId, id)),
      db.select().from(playerInjuriesTable).where(eq(playerInjuriesTable.playerCareerId, id)),
      db.select().from(playerContractInfoTable).where(eq(playerContractInfoTable.playerCareerId, id)),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      format: "fc-career-hub/player-career@1",
      career, matches, seasons, attributes, awards, objectives, clubHistory, squadMembers, news, tweets, injuries,
      contract: contract[0] ?? null,
    };
    const slug = (career.playerName || "player").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "player";
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="player-career-${slug}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error("[playerCareer] GET export:", err);
    res.status(500).json({ error: "Erro ao exportar carreira" });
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
