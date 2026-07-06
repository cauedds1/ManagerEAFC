import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerNewsFeedTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { generatePlayerNewsPost } from "../lib/playerNewsGen";

const router = Router();

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db
    .select()
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return c ?? null;
}


router.get("/player/:careerId/news", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const news = await db
      .select()
      .from(playerNewsFeedTable)
      .where(eq(playerNewsFeedTable.playerCareerId, careerId))
      .orderBy(desc(playerNewsFeedTable.createdAt));
    res.json({ news });
  } catch (err) {
    console.error("[playerNews] GET:", err);
    res.status(500).json({ error: "Erro ao buscar notícias" });
  }
});

router.post("/player/:careerId/news/generate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const {
      description = "", category = "auto", source = "auto", seasonYear = career.currentSeason ?? "", lang = "pt",
      imageUrl = "", videoUrl = "", matchId = 0,
      portalName = "", portalHandle = "", portalTone = "", portalDesc = "",
      manual = false, title: manualTitle = "", content: manualContent = "",
    } = req.body as {
      description?: string; category?: string; source?: string; seasonYear?: string; lang?: string;
      imageUrl?: string; videoUrl?: string; matchId?: number;
      portalName?: string; portalHandle?: string; portalTone?: string; portalDesc?: string;
      manual?: boolean; title?: string; content?: string;
    };
    const isCustom = source === "custom";
    const resolvedName = isCustom ? (portalName || "Portal") : "";
    const resolvedHandle = isCustom ? (portalHandle || `@${(portalName || "portal").toLowerCase().replace(/\s+/g, "")}`) : "";

    // ── Manual mode: store the post the user wrote, no AI ──
    if (manual) {
      const [post] = await db.insert(playerNewsFeedTable).values({
        playerCareerId: careerId, seasonYear,
        headline: (manualTitle || "Notícia").slice(0, 160),
        body: manualContent,
        category: category === "auto" ? "geral" : category,
        lang,
        source: isCustom ? "custom" : source,
        sourceHandle: resolvedHandle, sourceName: resolvedName,
        likes: 0, commentsCount: 0, sharesCount: 0, commentsJson: "[]",
        imageUrl: imageUrl || "", videoUrl: videoUrl || "", postTag: "", matchId: matchId || 0,
        createdAt: Date.now(),
      }).returning();
      res.json({ post });
      return;
    }

    // ── AI mode: shared pipeline (also used by the post-match auto-news hook) ──
    const result = await generatePlayerNewsPost({
      careerId, userId: req.user!.id, career,
      description, category, source, seasonYear, lang,
      imageUrl, videoUrl, matchId,
      portalName, portalHandle, portalTone, portalDesc,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code, plan: result.plan, limit: result.limit } : {}) });
      return;
    }
    res.json({ post: result.post });
  } catch (err) {
    console.error("[playerNews] POST generate:", err);
    res.status(500).json({ error: "Erro ao gerar notícia" });
  }
});

router.patch("/player/:careerId/news/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    const { favorited } = req.body as { favorited?: boolean };
    const [updated] = await db
      .update(playerNewsFeedTable)
      .set({ favorited: !!favorited })
      .where(and(eq(playerNewsFeedTable.id, id), eq(playerNewsFeedTable.playerCareerId, careerId)))
      .returning();
    res.json({ post: updated });
  } catch (err) {
    console.error("[playerNews] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar notícia" });
  }
});

router.delete("/player/:careerId/news/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    await db.delete(playerNewsFeedTable).where(and(eq(playerNewsFeedTable.id, id), eq(playerNewsFeedTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerNews] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar notícia" });
  }
});

export default router;
