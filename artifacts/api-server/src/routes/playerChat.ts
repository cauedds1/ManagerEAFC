import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerTransferInterestsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import { checkPlayerAiQuota, incrementPlayerAiUsage, modelPlanFor } from "../lib/playerPlanLimits";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getMood, nudgeMoodToward, moodInfo, moodPromptBlock, type Persona } from "../lib/playerChatMood";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";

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
  const quota = await checkPlayerAiQuota(req.user!.id);
  if (!quota.ok) {
    res.status(403).json({ error: `Limite de ${quota.limit} gerações de IA por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: quota.plan, limit: quota.limit });
    return;
  }
  const modelPlan = modelPlanFor(quota.aiModel);
  const ctxObj = await buildPlayerPerfContext(careerId);
  let ctx = ctxObj?.block ?? `JOGADOR: ${career.playerName} (${career.position || "?"}) — clube: ${career.clubName || "?"}.`;

  // The agent (not the coach) also knows the commercial side: marketability,
  // pending sponsor offers and active deals — so he can advise on them.
  if (persona === "agent") {
    try {
      // Transfer interest: the agent's bread and butter — advise proactively.
      const interests = await db
        .select({ club: playerTransferInterestsTable.clubName, league: playerTransferInterestsTable.leagueName, status: playerTransferInterestsTable.status })
        .from(playerTransferInterestsTable)
        .where(eq(playerTransferInterestsTable.playerCareerId, careerId))
        .limit(6);
      if (interests.length > 0) {
        ctx += `\n\nSONDAGENS DE MERCADO (você negocia isso): ${interests.map((i) => `${i.club}${i.league ? ` (${i.league})` : ""} [${i.status}]`).join("; ")}.`;
        ctx += ` Dê conselho PROATIVO de carreira: compare cada interessado com o clube atual (nível da liga, minutos prováveis, visibilidade/marketabilidade) e recomende claramente ficar ou considerar a mudança, com o porquê. Seja específico, não genérico.`;
      }
    } catch { /* market context is optional */ }
    try {
      const { getSponsorState } = await import("../lib/playerSponsors");
      const st = await getSponsorState(careerId);
      if (st) {
        const fmt = (k: number) => k >= 1000 ? `€${(k / 1000).toFixed(1).replace(/\.0$/, "")}M` : `€${k}K`;
        const offers = st.offers.map((o) => `${o.brandName} (${o.category}, tier ${o.tier}): ${fmt(o.valuePerSeason)}/temporada por ${o.seasons} temporada(s)`).join("; ");
        const active = st.active.map((a) => `${a.brandName} ${fmt(a.valuePerSeason)}/temporada até ${a.endSeason}`).join("; ");
        ctx += `\n\nLADO COMERCIAL (você negocia isso): marketabilidade ${st.marketability.score}/100.`;
        if (offers) ctx += ` PROPOSTAS DE PATROCÍNIO PENDENTES: ${offers}. Dê sua opinião se valem a pena ou se dá para pedir mais (o jogador pode fazer UMA contraproposta por oferta na aba Patrocínios).`;
        if (active) ctx += ` Contratos ativos: ${active}.`;
        if (!offers && !active) ctx += ` Sem patrocínios no momento — bom desempenho, títulos e convocação atraem marcas.`;
      }
    } catch { /* commercial context is optional */ }
  }
  const score = await getMood(careerId, persona);

  const role = persona === "coach"
    ? `Você é o TREINADOR do jogador ${career.playerName}. Você avalia o desempenho, decide sobre titularidade e minutos, dá orientações táticas e feedback de desenvolvimento. Fale como um treinador de verdade — direto, e com a emoção do seu humor atual.`
    : `Você é o AGENTE/EMPRESÁRIO do jogador ${career.playerName}. Você cuida da carreira, valor de mercado, contratos e possíveis transferências. Fale como um empresário de verdade — pragmático, e com a emoção do seu humor atual.`;

  const systemPrompt = `${role}

CONTEXTO:
${ctx}

${moodPromptBlock(persona, score, lang)}

Máximo 2 parágrafos curtos. Seja realista e humano.${langInstruction(lang)}`;

  const raw = await callDiretoriaChatWithPlan(modelPlan, toAiMessages(systemPrompt, messages), 1024);
  await incrementPlayerAiUsage(req.user!.id);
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
    const { teammateName = "Companheiro", teammatePosition = "", personality = "", mood = "" } = req.body as { teammateName?: string; teammatePosition?: string; personality?: string; mood?: string };
    const quota = await checkPlayerAiQuota(req.user!.id);
    if (!quota.ok) {
      res.status(403).json({ error: `Limite de ${quota.limit} gerações de IA por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: quota.plan, limit: quota.limit });
      return;
    }
    const modelPlan = modelPlanFor(quota.aiModel);
    const ctxObj = await buildPlayerPerfContext(careerId);
    const ctx = ctxObj?.block ?? `JOGADOR: ${career.playerName} (${career.position || "?"}) — clube: ${career.clubName || "?"}.`;
    const persDesc: Record<string, string> = {
      lider: "Você é o LÍDER do vestiário: motivador, cobra os colegas, puxa a responsabilidade. Confiante.",
      estrela: "Você é a ESTRELA do time, com EGO alto: às vezes arrogante, gosta de holofote, pode tratar os mais novos com superioridade, se incomoda se outro rouba a cena.",
      brincalhao: "Você é o BRINCALHÃO/zoeiro do grupo: leve, faz piada de tudo, alivia o clima mesmo em derrota.",
      veterano: "Você é o VETERANO experiente: calmo, conselheiro, mentor dos mais jovens, pés no chão mesmo na pressão.",
      rival: "Você DISPUTA POSIÇÃO com o jogador: competitivo, um pouco ressentido se ele está jogando no seu lugar, provoca de leve mas é profissional.",
      esforcado: "Você é o ESFORÇADO/raça: humilde, trabalhador, valoriza o coletivo, sempre positivo e parceiro.",
      quietao: "Você é o QUIETÃO: fala pouco, direto e seco, mas sincero quando provocado.",
    };
    const persLine = persDesc[(personality || "").toLowerCase()] ?? "Você tem uma personalidade própria de jogador de futebol.";
    const moodLine = mood ? `SEU HUMOR ATUAL (varia com os ÚLTIMOS RESULTADOS DO TIME): ${mood}. Deixe isso transparecer — empolgado e brincando se o time vem ganhando; tenso, irritado ou desanimado se vem perdendo.` : "";
    const systemPrompt = `Você é ${teammateName}${teammatePosition ? ` (${teammatePosition})` : ""}, COMPANHEIRO DE EQUIPE de ${career.playerName} no vestiário. ${persLine}
${moodLine}
Fale como colega de vestiário de VERDADE — informal, gírias, espontâneo, com a realidade do dia a dia e a química (ou atrito) do grupo. Reaja ao momento do time. Máximo 2 parágrafos curtos.

CONTEXTO:
${ctx}${langInstruction(lang)}`;
    const reply = await callDiretoriaChatWithPlan(modelPlan, toAiMessages(systemPrompt, messages), 1024);
    await incrementPlayerAiUsage(req.user!.id);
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
