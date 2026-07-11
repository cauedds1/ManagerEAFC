import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAwardsTable, playerSeasonsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { emitCareerEvent } from "../lib/playerTimeline";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";
import { suggestAwards, positionGroup } from "../lib/playerAwardsSuggest";
import { generatePlayerNewsPost } from "../lib/playerNewsGen";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

// Pull the team titles the user typed at season finalize (stored in the season's
// summaryJson) so award suggestions can factor them in.
async function seasonTitles(careerId: number, season: string): Promise<string[]> {
  if (!season) return [];
  const [row] = await db
    .select({ summaryJson: playerSeasonsTable.summaryJson })
    .from(playerSeasonsTable)
    .where(and(eq(playerSeasonsTable.playerCareerId, careerId), eq(playerSeasonsTable.label, season)))
    .limit(1);
  if (!row?.summaryJson) return [];
  try {
    const s = JSON.parse(row.summaryJson) as { titles?: unknown };
    return Array.isArray(s.titles) ? (s.titles as unknown[]).map((t) => String(t).trim()).filter(Boolean) : [];
  } catch { return []; }
}

router.get("/player/:careerId/awards", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const awards = await db
      .select()
      .from(playerAwardsTable)
      .where(eq(playerAwardsTable.playerCareerId, careerId));
    res.json({ awards });
  } catch (err) {
    console.error("[playerAwards] GET:", err);
    res.status(500).json({ error: "Erro ao buscar prêmios" });
  }
});

router.post("/player/:careerId/awards", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerAwardsTable.$inferInsert>;
    const [award] = await db
      .insert(playerAwardsTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    // Timeline: a trophy/award earned.
    void emitCareerEvent(careerId, {
      eventType: "award", icon: "🏆", category: "conquista", seasonYear: award.season ?? "",
      title: award.awardName || "Award", meta: { awardName: award.awardName, awardType: award.awardType, competition: award.competition ?? "" },
    }).catch(() => {});
    res.json({ award });
  } catch (err) {
    console.error("[playerAwards] POST:", err);
    res.status(500).json({ error: "Erro ao criar prêmio" });
  }
});

router.patch("/player/:careerId/awards/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const { awardName, awardType, season, competition, details } = req.body as { awardName?: string; awardType?: string; season?: string; competition?: string; details?: string };
    const [updated] = await db
      .update(playerAwardsTable)
      .set({ awardName, awardType, season, competition, details })
      .where(and(eq(playerAwardsTable.id, id), eq(playerAwardsTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Prêmio não encontrado" }); return; }
    res.json({ award: updated });
  } catch (err) {
    console.error("[playerAwards] PATCH:", err);
    res.status(500).json({ error: "Erro ao editar prêmio" });
  }
});

// ── SUGGEST: individual honours a season like this plausibly earns ──
// Read-only. Computes purely from the player's OWN registered numbers (no
// fabricated rivals) and hides suggestions the user already confirmed.
router.get("/player/:careerId/awards/suggestions", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    const season = (typeof req.query.season === "string" && req.query.season) || career.currentSeason || "";
    const ctx = await buildPlayerPerfContext(careerId, { seasonYear: season });
    if (!ctx) { res.json({ suggestions: [], season }); return; }

    const group = positionGroup(career.position ?? "");
    const titles = await seasonTitles(careerId, season);
    const suggestions = suggestAwards(ctx, group, titles, season);

    // Drop anything already in the cabinet for this season (same type; for team
    // trophies also match on the specific title name).
    const existing = await db
      .select({ awardType: playerAwardsTable.awardType, awardName: playerAwardsTable.awardName })
      .from(playerAwardsTable)
      .where(and(eq(playerAwardsTable.playerCareerId, careerId), eq(playerAwardsTable.season, season)));
    const existingTypes = new Set(existing.map((e) => e.awardType ?? ""));
    const existingTitleNames = new Set(existing.filter((e) => (e.awardType ?? "") === "team-trophy").map((e) => (e.awardName ?? "").trim().toLowerCase()));
    const fresh = suggestions.filter((s) => {
      if (s.awardType === "team-trophy") return !existingTitleNames.has((s.titleName ?? "").trim().toLowerCase());
      return !existingTypes.has(s.awardType);
    });

    res.json({ suggestions: fresh, season, group });
  } catch (err) {
    console.error("[playerAwards] suggestions:", err);
    res.status(500).json({ error: "Erro ao gerar sugestões" });
  }
});

// ── CONFIRM: the user picks which suggested honours the game actually gave ──
// Inserts each as a real trophy, drops a timeline milestone per award, and fires
// ONE celebratory news post for the most prestigious one.
router.post("/player/:careerId/awards/confirm", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    const body = req.body as { season?: string; lang?: string; awards?: Array<{ awardType?: string; awardName?: string; competition?: string; details?: string }> };
    const season = (body.season || career.currentSeason || "").toString();
    const lang = (body.lang || "pt").toString();
    const items = Array.isArray(body.awards) ? body.awards.filter((a) => a && (a.awardName || a.awardType)) : [];
    if (items.length === 0) { res.status(400).json({ error: "Nenhum prêmio selecionado" }); return; }

    const created: Array<typeof playerAwardsTable.$inferSelect> = [];
    for (const it of items) {
      const [award] = await db
        .insert(playerAwardsTable)
        .values({
          playerCareerId: careerId,
          awardName: (it.awardName || "").slice(0, 120) || "Prêmio",
          awardType: (it.awardType || "medal-individual").slice(0, 40),
          season,
          competition: (it.competition || "").slice(0, 120),
          details: (it.details || "").slice(0, 300),
        })
        .returning();
      created.push(award);
      void emitCareerEvent(careerId, {
        eventType: "award", icon: "🏆", category: "conquista", seasonYear: award.season ?? season,
        title: award.awardName || "Award",
        meta: { awardName: award.awardName, awardType: award.awardType, competition: award.competition ?? "" },
      }).catch(() => {});
    }

    // One news post for the headline award (first = most prestigious in the modal).
    const headline = created[0];
    if (headline) {
      void generatePlayerNewsPost({
        careerId, userId: req.user!.id, career,
        category: "conquista", source: "auto", seasonYear: season, lang,
        description: `${career.playerName} conquistou o prêmio "${headline.awardName}"${headline.competition ? ` (${headline.competition})` : ""} na temporada ${season}. Escreva uma notícia celebrando essa conquista individual.`,
      }).catch(() => {});
    }

    res.json({ awards: created });
  } catch (err) {
    console.error("[playerAwards] confirm:", err);
    res.status(500).json({ error: "Erro ao confirmar prêmios" });
  }
});

router.delete("/player/:careerId/awards/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerAwardsTable)
      .where(and(eq(playerAwardsTable.id, id), eq(playerAwardsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerAwards] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar prêmio" });
  }
});

export default router;
