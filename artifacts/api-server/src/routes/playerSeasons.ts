import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerSeasonsTable, playerMatchesTable, playerAgentObjectivesTable, playerInjuriesTable, playerNewsFeedTable, playerTweetsTable, playerAttributesTable, playerCareerEventsTable } from "@workspace/db";
import { eq, and, desc, ne } from "drizzle-orm";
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

// Returns the career id a season belongs to, but only if owned by the user.
async function seasonOwnerCareer(seasonId: number, userId: number): Promise<number | null> {
  const [row] = await db
    .select({ careerId: playerSeasonsTable.playerCareerId, userId: playerCareersTable.userId })
    .from(playerSeasonsTable)
    .innerJoin(playerCareersTable, eq(playerSeasonsTable.playerCareerId, playerCareersTable.id))
    .where(eq(playerSeasonsTable.id, seasonId))
    .limit(1);
  if (!row || row.userId !== userId) return null;
  return row.careerId;
}

// GET seasons for a career. Seeds the first active season if none exist yet so
// existing careers (created before this feature) gain a season transparently.
router.get("/player/careers/:careerId/seasons", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }

    let seasons = await db
      .select()
      .from(playerSeasonsTable)
      .where(eq(playerSeasonsTable.playerCareerId, careerId))
      .orderBy(desc(playerSeasonsTable.createdAt));

    if (seasons.length === 0) {
      const [career] = await db
        .select({ currentSeason: playerCareersTable.currentSeason })
        .from(playerCareersTable)
        .where(eq(playerCareersTable.id, careerId))
        .limit(1);
      const label = (career?.currentSeason || "2025/26").trim() || "2025/26";
      await db.insert(playerSeasonsTable).values({ playerCareerId: careerId, label, isActive: true, createdAt: Date.now() });
      seasons = await db
        .select()
        .from(playerSeasonsTable)
        .where(eq(playerSeasonsTable.playerCareerId, careerId))
        .orderBy(desc(playerSeasonsTable.createdAt));
    }

    res.json({ seasons });
  } catch (err) {
    console.error("[playerSeasons] GET:", err);
    res.status(500).json({ error: "Erro ao buscar temporadas" });
  }
});

// Create a new season; it becomes the active one and the career's current season.
router.post("/player/careers/:careerId/seasons", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }

    const label = String((req.body as { label?: string }).label ?? "").trim();
    if (!label) { res.status(400).json({ error: "label é obrigatório" }); return; }

    // Labels must be unique per career — everything (matches, objectives,
    // summaries) keys off the label, so a duplicate corrupts every view.
    const [dup] = await db
      .select({ id: playerSeasonsTable.id })
      .from(playerSeasonsTable)
      .where(and(eq(playerSeasonsTable.playerCareerId, careerId), eq(playerSeasonsTable.label, label)))
      .limit(1);
    if (dup) { res.status(409).json({ error: `Já existe uma temporada "${label}" nesta carreira` }); return; }

    await db.update(playerSeasonsTable).set({ isActive: false }).where(eq(playerSeasonsTable.playerCareerId, careerId));
    const [season] = await db
      .insert(playerSeasonsTable)
      .values({ playerCareerId: careerId, label, isActive: true, createdAt: Date.now() })
      .returning();
    await db.update(playerCareersTable).set({ currentSeason: label }).where(eq(playerCareersTable.id, careerId));

    res.json({ season });
  } catch (err) {
    console.error("[playerSeasons] POST:", err);
    res.status(500).json({ error: "Erro ao criar temporada" });
  }
});

// Patch a season: rename (label), finalize (+ summaryJson snapshot).
// A rename PROPAGATES the label everywhere it's referenced (matches,
// objectives, injuries, news, tweets, attribute snapshots and the career's
// currentSeason) — otherwise the season desyncs from its own data.
router.patch("/player/seasons/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const careerId = await seasonOwnerCareer(id, req.user!.id);
    if (careerId === null) { res.status(404).json({ error: "Temporada não encontrada" }); return; }

    const { label, finalized, summaryJson } = req.body as { label?: string; finalized?: boolean; summaryJson?: string };
    const updates: Record<string, unknown> = {};
    const newLabel = typeof label === "string" ? label.trim() : "";
    if (newLabel) updates.label = newLabel;
    if (typeof finalized === "boolean") updates.finalized = finalized;
    if (typeof summaryJson === "string") updates.summaryJson = summaryJson;
    if (Object.keys(updates).length === 0) { res.status(400).json({ error: "Nada para atualizar" }); return; }

    const [current] = await db.select().from(playerSeasonsTable).where(eq(playerSeasonsTable.id, id)).limit(1);
    if (!current) { res.status(404).json({ error: "Temporada não encontrada" }); return; }

    if (newLabel && newLabel !== current.label) {
      const [dup] = await db
        .select({ id: playerSeasonsTable.id })
        .from(playerSeasonsTable)
        .where(and(eq(playerSeasonsTable.playerCareerId, careerId), eq(playerSeasonsTable.label, newLabel), ne(playerSeasonsTable.id, id)))
        .limit(1);
      if (dup) { res.status(409).json({ error: `Já existe uma temporada "${newLabel}" nesta carreira` }); return; }
    }

    // The rename + its propagation must land together — a partial failure
    // would desync the season from its own data (the bug this fix prevents).
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(playerSeasonsTable)
        .set(updates)
        .where(eq(playerSeasonsTable.id, id))
        .returning();

      if (newLabel && newLabel !== current.label) {
        const old = current.label;
        await tx.update(playerMatchesTable).set({ seasonYear: newLabel }).where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.seasonYear, old)));
        await tx.update(playerAgentObjectivesTable).set({ seasonYear: newLabel }).where(and(eq(playerAgentObjectivesTable.playerCareerId, careerId), eq(playerAgentObjectivesTable.seasonYear, old)));
        await tx.update(playerInjuriesTable).set({ seasonYear: newLabel }).where(and(eq(playerInjuriesTable.playerCareerId, careerId), eq(playerInjuriesTable.seasonYear, old)));
        await tx.update(playerNewsFeedTable).set({ seasonYear: newLabel }).where(and(eq(playerNewsFeedTable.playerCareerId, careerId), eq(playerNewsFeedTable.seasonYear, old)));
        await tx.update(playerTweetsTable).set({ seasonYear: newLabel }).where(and(eq(playerTweetsTable.playerCareerId, careerId), eq(playerTweetsTable.seasonYear, old)));
        await tx.update(playerAttributesTable).set({ seasonYear: newLabel }).where(and(eq(playerAttributesTable.playerCareerId, careerId), eq(playerAttributesTable.seasonYear, old)));
        await tx.update(playerCareerEventsTable).set({ seasonYear: newLabel }).where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.seasonYear, old)));
        // Milestone metaJson embeds the label (kind "season_goals_<label>",
        // meta.season) — rewrite it so subtitles and dedup keys follow the rename.
        const evRows = await tx.select({ id: playerCareerEventsTable.id, metaJson: playerCareerEventsTable.metaJson }).from(playerCareerEventsTable).where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.seasonYear, newLabel)));
        for (const r of evRows) {
          if (r.metaJson && r.metaJson.includes(old)) {
            await tx.update(playerCareerEventsTable).set({ metaJson: r.metaJson.split(old).join(newLabel) }).where(eq(playerCareerEventsTable.id, r.id));
          }
        }
        // Keep the career pointer in sync when the renamed season is the current one.
        const [career] = await tx.select({ currentSeason: playerCareersTable.currentSeason }).from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
        if (career?.currentSeason === old) {
          await tx.update(playerCareersTable).set({ currentSeason: newLabel }).where(eq(playerCareersTable.id, careerId));
        }
      }
      return row;
    });

    // Timeline: a season wrapped up. Pull league standing/titles from the summary.
    if (finalized === true && !current.finalized) {
      let position = 0, titles: string[] = [];
      try {
        const s = JSON.parse(summaryJson || current.summaryJson || "{}") as { league?: { position?: number }; titles?: string[] };
        position = Number(s.league?.position ?? 0);
        titles = Array.isArray(s.titles) ? s.titles.filter(Boolean) : [];
      } catch { /* ignore */ }
      void emitCareerEvent(careerId, {
        eventType: "season", icon: "🗓️", category: "geral", seasonYear: updated.label,
        title: `${updated.label} season finished`, meta: { season: updated.label, position, titles },
      }).catch(() => {});
    }

    res.json({ season: updated });
  } catch (err) {
    console.error("[playerSeasons] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar temporada" });
  }
});

// Activate a past season (deactivates the others; updates the career's current season).
router.put("/player/seasons/:id/activate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const careerId = await seasonOwnerCareer(id, req.user!.id);
    if (careerId === null) { res.status(404).json({ error: "Temporada não encontrada" }); return; }

    await db.update(playerSeasonsTable).set({ isActive: false }).where(eq(playerSeasonsTable.playerCareerId, careerId));
    const [season] = await db
      .update(playerSeasonsTable)
      .set({ isActive: true })
      .where(eq(playerSeasonsTable.id, id))
      .returning();
    await db.update(playerCareersTable).set({ currentSeason: season.label }).where(eq(playerCareersTable.id, careerId));

    res.json({ season });
  } catch (err) {
    console.error("[playerSeasons] activate:", err);
    res.status(500).json({ error: "Erro ao ativar temporada" });
  }
});

export default router;
