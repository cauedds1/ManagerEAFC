import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

const router = Router();

function langInstruction(lang?: string): string {
  if (lang === "en") return " Respond ENTIRELY in English.";
  if (lang === "es") return " Responde TODO en español.";
  if (lang === "de") return " Antworte AUSSCHLIESSLICH auf Deutsch.";
  return " Responda SEMPRE em português do Brasil.";
}

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db
    .select()
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return c ?? null;
}

async function getRecentMatches(careerId: number, limit = 5) {
  return db
    .select({
      date: playerMatchesTable.date,
      opponent: playerMatchesTable.opponentName,
      result: playerMatchesTable.result,
      myGoals: playerMatchesTable.myGoals,
      opponentGoals: playerMatchesTable.opponentGoals,
      goals: playerMatchesTable.goals,
      assists: playerMatchesTable.assists,
      rating: playerMatchesTable.rating,
    })
    .from(playerMatchesTable)
    .where(eq(playerMatchesTable.playerCareerId, careerId))
    .orderBy(desc(playerMatchesTable.date))
    .limit(limit);
}

function buildPlayerContext(career: { playerName: string; position: string; nationality: string }, recentMatches: Awaited<ReturnType<typeof getRecentMatches>>): string {
  const matchStr = recentMatches.length > 0
    ? recentMatches.map((m) => {
        const r = m.result === "vitoria" ? "V" : m.result === "derrota" ? "D" : "E";
        return `  ${r} vs ${m.opponent} | Gols: ${m.goals} | Assists: ${m.assists} | Nota: ${m.rating}`;
      }).join("\n")
    : "  Sem partidas registradas ainda";

  return `JOGADOR: ${career.playerName}
POSIÇÃO: ${career.position || "Não informada"}
NACIONALIDADE: ${career.nationality || "Não informada"}

PARTIDAS RECENTES:
${matchStr}`;
}

router.post("/player/:careerId/agent-chat", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const { history = [], message, lang = "pt" } = req.body as {
      history: Array<{ role: "user" | "character"; content: string }>;
      message: string;
      lang?: string;
    };

    const plan = req.user!.plan ?? "free";
    const recentMatches = await getRecentMatches(careerId);
    const playerCtx = buildPlayerContext(career, recentMatches);

    const systemPrompt = `Você é o AGENTE/EMPRESÁRIO do jogador ${career.playerName}. Você representa os interesses do jogador, negocia contratos, planeja a carreira dele e o orienta estrategicamente. Seja direto, pragmático e sempre focado em maximizar o valor e a carreira do jogador. Você tem acesso ao contexto abaixo:

${playerCtx}${langInstruction(lang)}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history.map((h) => ({ role: h.role === "user" ? "user" as const : "assistant" as const, content: h.content })),
      { role: "user", content: message },
    ];

    const reply = await callDiretoriaChatWithPlan(plan, messages, 1024);
    res.json({ reply });
  } catch (err) {
    console.error("[playerChat] agent-chat:", err);
    res.status(500).json({ error: "Erro ao processar chat com agente" });
  }
});

router.post("/player/:careerId/coach-chat", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const { history = [], message, coachName = "Treinador", lang = "pt" } = req.body as {
      history: Array<{ role: "user" | "character"; content: string }>;
      message: string;
      coachName?: string;
      lang?: string;
    };

    const plan = req.user!.plan ?? "free";
    const recentMatches = await getRecentMatches(careerId);
    const playerCtx = buildPlayerContext(career, recentMatches);

    const systemPrompt = `Você é ${coachName}, o TREINADOR do jogador ${career.playerName}. Você avalia o desempenho, dá orientações táticas, decide sobre titularidade e dá feedback sobre o desenvolvimento do jogador. Seja equilibrado: elogie quando merecer, critique construtivamente quando necessário. Contexto:

${playerCtx}${langInstruction(lang)}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history.map((h) => ({ role: h.role === "user" ? "user" as const : "assistant" as const, content: h.content })),
      { role: "user", content: message },
    ];

    const reply = await callDiretoriaChatWithPlan(plan, messages, 1024);
    res.json({ reply });
  } catch (err) {
    console.error("[playerChat] coach-chat:", err);
    res.status(500).json({ error: "Erro ao processar chat com treinador" });
  }
});

router.post("/player/:careerId/teammate-chat", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const { history = [], message, teammateName = "Companheiro", teammatePosition = "", lang = "pt" } = req.body as {
      history: Array<{ role: "user" | "character"; content: string }>;
      message: string;
      teammateName?: string;
      teammatePosition?: string;
      lang?: string;
    };

    const plan = req.user!.plan ?? "free";
    const recentMatches = await getRecentMatches(careerId);
    const playerCtx = buildPlayerContext(career, recentMatches);

    const systemPrompt = `Você é ${teammateName}${teammatePosition ? ` (${teammatePosition})` : ""}, COMPANHEIRO DE EQUIPE de ${career.playerName}. Você fala com ele como um colega de vestiário — pode ser amigo próximo, rival interno pelo time, veterano mentorando o mais jovem, etc. Seja espontâneo, use linguagem informal, fale sobre a realidade do vestiário. Contexto:

${playerCtx}${langInstruction(lang)}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history.map((h) => ({ role: h.role === "user" ? "user" as const : "assistant" as const, content: h.content })),
      { role: "user", content: message },
    ];

    const reply = await callDiretoriaChatWithPlan(plan, messages, 1024);
    res.json({ reply });
  } catch (err) {
    console.error("[playerChat] teammate-chat:", err);
    res.status(500).json({ error: "Erro ao processar chat com companheiro" });
  }
});

export default router;
