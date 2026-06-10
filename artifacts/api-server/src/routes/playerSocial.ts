import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerTweetsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callDiretoriaWithPlan } from "../lib/aiProvider";

const router = Router();

function langInstruction(lang?: string): string {
  if (lang === "en") return " Write ALL tweets in English.";
  if (lang === "es") return " Escribe TODOS los tweets en español.";
  if (lang === "de") return " Schreibe ALLE Tweets auf Deutsch.";
  return " Escreva todos os tweets em português do Brasil.";
}

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db
    .select()
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return c ?? null;
}

router.get("/player/:careerId/tweets", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const tweets = await db
      .select()
      .from(playerTweetsTable)
      .where(eq(playerTweetsTable.playerCareerId, careerId))
      .orderBy(desc(playerTweetsTable.date));
    const parsed = tweets.map((t) => ({
      ...t,
      aiResponses: t.aiResponses ? JSON.parse(t.aiResponses) as unknown[] : null,
    }));
    res.json({ tweets: parsed });
  } catch (err) {
    console.error("[playerSocial] GET tweets:", err);
    res.status(500).json({ error: "Erro ao buscar tweets" });
  }
});

router.post("/player/:careerId/tweets/generate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const {
      matchId,
      opponent,
      result,
      myGoals,
      opponentGoals,
      playerGoals,
      playerAssists,
      playerRating,
      competition,
      date,
      lang = "pt",
    } = req.body as {
      matchId?: number;
      opponent: string;
      result: string;
      myGoals: number;
      opponentGoals: number;
      playerGoals?: number;
      playerAssists?: number;
      playerRating?: string;
      competition?: string;
      date: string;
      lang?: string;
    };

    const plan = req.user!.plan ?? "free";
    const resultLabel = result === "vitoria" ? "vitória" : result === "derrota" ? "derrota" : "empate";
    const performanceStr = `Gols: ${playerGoals ?? 0}, Assistências: ${playerAssists ?? 0}, Nota: ${playerRating ?? "-"}`;

    const systemPrompt = `Você é um gerador de tweets realistas de torcedores, jornalistas e outros jogadores reagindo a uma partida de futebol.${langInstruction(lang)}`;

    const userPrompt = `O jogador ${career.playerName} (${career.position || "jogador"}) acabou de jogar uma partida:
- Adversário: ${opponent}
- Resultado: ${resultLabel} ${myGoals}x${opponentGoals}
- Competição: ${competition ?? ""}
- Data: ${date}
- Performance: ${performanceStr}

Gere 6 tweets DISTINTOS de pessoas diferentes reagindo a essa partida. Use as seguintes personas:
1. Torcedor fanático
2. Jornalista esportivo
3. Jogador rival (outro time)
4. Companheiro de equipe
5. Crítico/Analista
6. Torcedor neutro

Retorne APENAS JSON válido (sem markdown):
[
  { "authorType": "fã", "authorName": "Nome", "authorHandle": "@handle", "content": "tweet de até 280 chars", "likes": 142, "retweets": 23 },
  ...
]`;

    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 2048);
    let tweetData: Array<{ authorType: string; authorName: string; authorHandle: string; content: string; likes: number; retweets: number }>;
    try {
      const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      tweetData = JSON.parse(clean) as typeof tweetData;
    } catch {
      res.status(500).json({ error: "IA retornou formato inválido" }); return;
    }

    const today = date || new Date().toISOString().slice(0, 10);
    const inserted = await Promise.all(
      tweetData.map((t) =>
        db
          .insert(playerTweetsTable)
          .values({
            playerCareerId: careerId,
            date: today,
            authorType: t.authorType,
            authorName: t.authorName,
            authorHandle: t.authorHandle,
            content: t.content,
            likes: t.likes ?? 0,
            retweets: t.retweets ?? 0,
            relatedMatchId: matchId ?? null,
          })
          .returning()
          .then(([r]) => r)
      )
    );

    res.json({ tweets: inserted });
  } catch (err) {
    console.error("[playerSocial] POST generate:", err);
    res.status(500).json({ error: "Erro ao gerar tweets" });
  }
});

router.post("/player/:careerId/tweets/user-post", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const { userContent, date, lang = "pt" } = req.body as { userContent: string; date?: string; lang?: string };
    if (!userContent?.trim()) {
      res.status(400).json({ error: "Conteúdo do post é obrigatório" }); return;
    }

    const plan = req.user!.plan ?? "free";
    const systemPrompt = `Você gera respostas realistas de fãs e jornalistas a um tweet de um jogador de futebol.${langInstruction(lang)}`;
    const userPrompt = `O jogador ${career.playerName} publicou no X (Twitter): "${userContent}"

Gere 3 respostas de personas diferentes (fã, jornalista, torcedor rival). Retorne JSON:
[
  { "handle": "@handle", "content": "resposta de até 200 chars", "likes": 45 },
  ...
]`;

    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 1024);
    let aiResponses: Array<{ handle: string; content: string; likes: number }> = [];
    try {
      const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      aiResponses = JSON.parse(clean) as typeof aiResponses;
    } catch {
      aiResponses = [];
    }

    const today = date || new Date().toISOString().slice(0, 10);
    const [tweet] = await db
      .insert(playerTweetsTable)
      .values({
        playerCareerId: careerId,
        date: today,
        authorType: "jogador",
        authorName: career.playerName,
        authorHandle: `@${career.playerName.toLowerCase().replace(/\s+/g, "")}`,
        content: userContent,
        likes: 0,
        retweets: 0,
        userContent,
        aiResponses: JSON.stringify(aiResponses),
      })
      .returning();

    res.json({ tweet: { ...tweet, aiResponses } });
  } catch (err) {
    console.error("[playerSocial] POST user-post:", err);
    res.status(500).json({ error: "Erro ao publicar post" });
  }
});

router.delete("/player/:careerId/tweets/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerTweetsTable)
      .where(and(eq(playerTweetsTable.id, id), eq(playerTweetsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerSocial] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar tweet" });
  }
});

export default router;
