import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerNewsFeedTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";

const router = Router();

function langInstruction(lang?: string): string {
  if (lang === "en") return `\n\nCRITICAL: Write EVERYTHING in English. Do NOT write a single word in Portuguese.`;
  if (lang === "es") return `\n\nCRÍTICO: Escribe TODO en español. No escribas ni una sola palabra en portugués ni en inglés.`;
  if (lang === "de") return `\n\nWICHTIG: Schreibe ALLES auf Deutsch. Kein einziges Wort auf Portugiesisch.`;
  return "";
}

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
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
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
      description,
      category = "performance",
      seasonYear = "",
      clubName = "",
      recentMatches = [],
      lang = "pt",
    } = req.body as {
      description: string;
      category?: string;
      seasonYear?: string;
      clubName?: string;
      recentMatches?: Array<{ date: string; opponent: string; result: string; goals: number; assists: number; rating: string }>;
      lang?: string;
    };

    const plan = req.user!.plan ?? "free";

    const recentStr = recentMatches.length > 0
      ? `\nPartidas recentes:\n${recentMatches.map((m) => `- ${m.date}: ${m.result} vs ${m.opponent} | Gols: ${m.goals} | Assistências: ${m.assists} | Nota: ${m.rating}`).join("\n")}`
      : "";

    const systemPrompt = `Você é um jornalista esportivo especializado em cobertura de carreira de jogadores de futebol. Escreva notícias envolventes, com linguagem jornalística fluida e narrativa rica.${langInstruction(lang)}`;

    const userPrompt = `Escreva uma notícia sobre o jogador ${career.playerName} (${career.position || "jogador"}, ${career.nationality || ""}) que atualmente joga pelo ${clubName || "clube atual"}.

Temporada: ${seasonYear}
Categoria: ${category}
Contexto fornecido: ${description}${recentStr}

Retorne APENAS um JSON válido (sem markdown, sem código, sem texto fora do JSON):
{
  "headline": "título da notícia (impactante, até 80 caracteres)",
  "body": "corpo da notícia (3-4 parágrafos, estilo jornalístico, 200-300 palavras)"
}`;

    const raw = await callNewsWithPlan(plan, systemPrompt, userPrompt);
    let parsed: { headline: string; body: string };
    try {
      const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      parsed = JSON.parse(clean) as { headline: string; body: string };
    } catch {
      res.status(500).json({ error: "IA retornou formato inválido" }); return;
    }

    const [post] = await db
      .insert(playerNewsFeedTable)
      .values({
        playerCareerId: careerId,
        seasonYear,
        headline: parsed.headline,
        body: parsed.body,
        category,
        lang,
        createdAt: Date.now(),
      })
      .returning();

    res.json({ post });
  } catch (err) {
    console.error("[playerNews] POST generate:", err);
    res.status(500).json({ error: "Erro ao gerar notícia" });
  }
});

router.delete("/player/:careerId/news/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerNewsFeedTable)
      .where(and(eq(playerNewsFeedTable.id, id), eq(playerNewsFeedTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerNews] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar notícia" });
  }
});

export default router;
