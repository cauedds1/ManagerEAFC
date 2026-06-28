import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getMood, nudgeMoodToward, moodInfo, moodPromptBlock, type Persona } from "../lib/playerChatMood";

const router = Router();

function langInstruction(lang?: string): string {
  if (lang === "en") return " Respond ENTIRELY in English.";
  if (lang === "es") return " Responde TODO en español.";
  if (lang === "de") return " Antworte AUSSCHLIESSLICH auf Deutsch.";
  return " Responda SEMPRE em português do Brasil.";
}

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db.select().from(playerCareersTable).where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId))).limit(1);
  return c ?? null;
}

async function getRecentMatches(careerId: number, limit = 6) {
  return db
    .select({ date: playerMatchesTable.date, opponent: playerMatchesTable.opponentName, result: playerMatchesTable.result, myGoals: playerMatchesTable.myGoals, opponentGoals: playerMatchesTable.opponentGoals, goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, rating: playerMatchesTable.rating, minutes: playerMatchesTable.minutesPlayed, motm: playerMatchesTable.motm })
    .from(playerMatchesTable).where(eq(playerMatchesTable.playerCareerId, careerId)).orderBy(desc(playerMatchesTable.date)).limit(limit);
}

type RecentMatch = Awaited<ReturnType<typeof getRecentMatches>>[number];

function buildPlayerContext(career: { playerName: string; position: string; nationality: string; clubName: string | null; clubLeague: string | null }, recent: RecentMatch[]): string {
  const matchStr = recent.length > 0
    ? recent.map((m) => { const r = m.result === "vitoria" ? "V" : m.result === "derrota" ? "D" : "E"; const motm = (m.motm || "").trim().toLowerCase() === career.playerName.trim().toLowerCase() ? " (MELHOR EM CAMPO)" : ""; return `  ${r} ${m.myGoals}x${m.opponentGoals} vs ${m.opponent} | ${m.goals}G ${m.assists}A | nota ${m.rating} | ${m.minutes}min${motm}`; }).join("\n")
    : "  Sem partidas registradas ainda";
  // Form summary (drives expectations).
  const last5 = recent.slice(0, 5);
  let w = 0, d = 0, l = 0, g = 0, a = 0, rs = 0, rn = 0;
  for (const m of last5) { if (m.result === "vitoria") w++; else if (m.result === "empate") d++; else l++; g += m.goals; a += m.assists; const rr = parseFloat(m.rating); if (!isNaN(rr) && rr > 0) { rs += rr; rn++; } }
  const formStr = last5.length ? `FORMA (últimos ${last5.length}): ${w}V ${d}E ${l}D | ${g} gols, ${a} assist., nota média ${rn ? (rs / rn).toFixed(2) : "—"}.` : "";

  return `JOGADOR: ${career.playerName}
POSIÇÃO: ${career.position || "?"} | NACIONALIDADE: ${career.nationality || "?"} | CLUBE: ${career.clubName || "?"} (${career.clubLeague || "?"})
${formStr ? formStr + "\n" : ""}
PARTIDAS RECENTES:
${matchStr}`;
}

// The frontend sends the full conversation in `messages` ({role:"user"|"character"}).
function toAiMessages(systemPrompt: string, messages: Array<{ role: string; content: string }>): ChatCompletionMessageParam[] {
  return [
    { role: "system", content: systemPrompt },
    ...messages.filter((m) => m.content?.trim()).map((m) => ({ role: m.role === "user" ? ("user" as const) : ("assistant" as const), content: m.content })),
  ];
}

function readBody(req: AuthRequest) {
  const b = req.body as { messages?: Array<{ role: string; content: string }>; history?: Array<{ role: string; content: string }>; message?: string; lang?: string };
  // Accept either `messages` (full convo) or legacy history+message.
  let messages = Array.isArray(b.messages) ? b.messages : [];
  if (messages.length === 0 && Array.isArray(b.history)) {
    messages = [...b.history];
    if (b.message) messages.push({ role: "user", content: b.message });
  }
  return { messages, lang: b.lang ?? "pt" };
}

// Generic mood-aware chat handler for coach & agent.
async function handlePersonaChat(req: AuthRequest, res: import("express").Response, persona: Persona) {
  const careerId = parseInt(req.params.careerId, 10);
  const career = await ownedCareer(careerId, req.user!.id);
  if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
  const { messages, lang } = readBody(req);
  const plan = req.user!.plan ?? "free";
  const recent = await getRecentMatches(careerId);
  const ctx = buildPlayerContext(career, recent);
  const score = await getMood(careerId, persona);

  const role = persona === "coach"
    ? `Você é o TREINADOR do jogador ${career.playerName}. Você avalia o desempenho, decide sobre titularidade e minutos, dá orientações táticas e feedback de desenvolvimento. Fale como um treinador de verdade — direto, e com a emoção do seu humor atual.`
    : `Você é o AGENTE/EMPRESÁRIO do jogador ${career.playerName}. Você cuida da carreira, valor de mercado, contratos e possíveis transferências. Fale como um empresário de verdade — pragmático, e com a emoção do seu humor atual.`;

  const systemPrompt = `${role}

CONTEXTO:
${ctx}

${moodPromptBlock(persona, score, lang)}

Máximo 2 parágrafos curtos. Seja realista e humano.${langInstruction(lang)}`;

  const raw = await callDiretoriaChatWithPlan(plan, toAiMessages(systemPrompt, messages), 1024);
  const moodMatch = raw.match(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/i);
  const reply = raw.replace(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/gi, "").trim();
  const newScore = moodMatch ? await nudgeMoodToward(careerId, persona, moodMatch[1].toLowerCase()) : score;
  res.json({ reply, mood: { score: newScore, ...moodInfo(persona, newScore, lang) } });
}

router.post("/player/:careerId/agent-chat", requireAuth, async (req: AuthRequest, res) => {
  try { await handlePersonaChat(req, res, "agent"); }
  catch (err) { console.error("[playerChat] agent-chat:", err); res.status(500).json({ error: "Erro ao processar chat com agente" }); }
});

router.post("/player/:careerId/coach-chat", requireAuth, async (req: AuthRequest, res) => {
  try { await handlePersonaChat(req, res, "coach"); }
  catch (err) { console.error("[playerChat] coach-chat:", err); res.status(500).json({ error: "Erro ao processar chat com treinador" }); }
});

router.post("/player/:careerId/teammate-chat", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const { messages, lang } = readBody(req);
    const { teammateName = "Companheiro", teammatePosition = "" } = req.body as { teammateName?: string; teammatePosition?: string };
    const plan = req.user!.plan ?? "free";
    const ctx = buildPlayerContext(career, await getRecentMatches(careerId));
    const systemPrompt = `Você é ${teammateName}${teammatePosition ? ` (${teammatePosition})` : ""}, COMPANHEIRO DE EQUIPE de ${career.playerName}. Fale como colega de vestiário — informal, espontâneo, com a realidade do dia a dia. Contexto:

${ctx}${langInstruction(lang)}`;
    const reply = await callDiretoriaChatWithPlan(plan, toAiMessages(systemPrompt, messages), 1024);
    res.json({ reply });
  } catch (err) { console.error("[playerChat] teammate-chat:", err); res.status(500).json({ error: "Erro ao processar chat com companheiro" }); }
});

// Current coach + agent moods (for the UI badges).
router.get("/player/:careerId/chat-moods", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const lang = (req.query.lang as string) || "pt";
    const coach = await getMood(careerId, "coach");
    const agent = await getMood(careerId, "agent");
    res.json({ coach: { score: coach, ...moodInfo("coach", coach, lang) }, agent: { score: agent, ...moodInfo("agent", agent, lang) } });
  } catch (err) { console.error("[playerChat] moods:", err); res.status(500).json({ error: "Erro ao buscar humor" }); }
});

export default router;
