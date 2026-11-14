import { Router } from "express";
import OpenAI from "openai";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import { getPlanLimits } from "../lib/planLimits";
import { checkDemoRateLimit } from "../lib/demoRateLimit";
import { buildSituationLines, type SituationInput } from "../lib/clubSituation";
import { assembleShortlist } from "../lib/transferShortlist";
import { buildShortlistBlock, resolvePicks } from "../lib/transferMarket";

/**
 * The transfer director, as a conversation.
 *
 * The user says what the squad is missing and gets an answer from someone who
 * knows where the club actually is — which division, which half of the table,
 * how the last five went, and what is left in the budget.
 *
 * What makes it worth having is what it is NOT allowed to do. The names come
 * from the player database, chosen by `assembleShortlist`; the model receives
 * them as a numbered, closed list and answers with numbers. Anything it says
 * that is not on that list is discarded before the reply leaves this file.
 */

const router = Router();

interface ChatHistoryItem { role: "user" | "character"; content: string }

const LANG_LINE: Record<string, string> = {
  en: "\n\n⚠️ LANGUAGE: write your entire reply in English. Player names, clubs and leagues stay exactly as given.",
  es: "\n\n⚠️ IDIOMA: escribe toda tu respuesta en español. Los nombres de jugadores, clubes y ligas se mantienen exactamente como se te dieron.",
};

router.post("/diretoria/transfer-chat", requireAuth, async (req: AuthRequest, res) => {
  const plan = req.user!.plan;
  const limits = getPlanLimits(plan);

  if (!limits.diretoriaEnabled) {
    res.status(403).json({ error: "Diretoria não está disponível no plano Free", code: "PLAN_LIMIT_REACHED", plan });
    return;
  }

  if (req.demo && checkDemoRateLimit(`demo-ai:${req.user!.id}`)) {
    res.status(403).json({ error: "Limite da demo atingido (3 chamadas IA/hora)", code: "DEMO_LIMIT_REACHED" });
    return;
  }

  const {
    message, history = [], context, position, directorName, squadNames = [], lang,
  } = req.body as {
    message: string;
    history?: ChatHistoryItem[];
    context: SituationInput;
    /** Optional: the user may name the position in the message instead. */
    position?: string;
    directorName?: string;
    squadNames?: string[];
    lang?: string;
  };

  if (!message?.trim()) {
    res.status(400).json({ error: "message é obrigatório" });
    return;
  }
  if (!context) {
    res.status(400).json({ error: "context é obrigatório" });
    return;
  }

  const situationLines = buildSituationLines(context);
  const name = directorName?.trim() || "o gestor de transferências";

  // The position can come from the field or from what the user typed. Asking
  // is better than searching all four groups at once, which returns a list so
  // broad that it recommends nothing.
  const market = await assembleShortlist({
    context,
    positionText: position || message,
    squadNames,
  });

  const marketBlock = !market.group
    ? "\nO treinador ainda não disse QUAL POSIÇÃO quer reforçar. Pergunte isso antes de qualquer coisa e NÃO cite nenhum nome de jogador nesta resposta."
    : market.failed
      ? "\nO banco de jogadores está indisponível agora. Diga ao treinador que você vai levantar os nomes e volta a falar — NÃO cite nenhum nome nesta resposta."
      : buildShortlistBlock(market.list) + market.bandNote;

  const systemPrompt = `Você é ${name}, gestor de transferências do ${context.clubName ?? "clube"}. ` +
`Personagem de FICÇÃO em um simulador de carreira de futebol. Fala como um profissional do mercado: ` +
`direto, pé no chão, sem bajulação e sem prometer o que o clube não pode pagar.
${situationLines}

COMO VOCÊ RACIOCINA:
- O nível do clube manda. Um clube de divisão inferior não contrata estrela de liga de elite, por mais que o técnico peça.
- O momento da temporada muda a conversa: no começo se constrói elenco, na reta final se tapa buraco.
- A posição na tabela muda a ambição: quem briga por título pede titular pronto, quem foge do rebaixamento pede quem resolve agora.
- A fase recente importa, mas não vira pânico: três derrotas não justificam refazer o elenco.
- Orçamento é limite, não sugestão.
${marketBlock}

FORMATO DA RESPOSTA — texto corrido, como uma conversa, no máximo 3 indicações.
Ao final, SE E SOMENTE SE você indicou jogadores, acrescente uma última linha exatamente assim:
INDICACOES: [{"index": <número da lista>, "name": "<nome exato da lista>"}]
Se não indicou ninguém, não escreva essa linha.${LANG_LINE[lang ?? ""] ?? ""}`;

  const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...history.slice(-14).map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    })),
    { role: "user", content: message },
  ];

  try {
    const raw = await callDiretoriaChatWithPlan(plan, msgs, 1024);

    // Everything from the INDICACOES line on is machinery, never shown.
    const picksMatch = raw.match(/INDICACOES:\s*(\[[\s\S]*?\])/i);
    let picks: Array<{ index?: number; name?: string }> = [];
    if (picksMatch) {
      try {
        picks = JSON.parse(picksMatch[1]) as Array<{ index?: number; name?: string }>;
      } catch {
        // A malformed line means no verified picks, not a broken reply.
        picks = [];
      }
    }

    const suggestions = resolvePicks(market.list, picks).map((p) => ({
      sofifaId: p.sofifaId,
      name: p.name,
      club: p.clubName,
      league: p.leagueName,
      positions: p.positions,
      overall: p.overall,
      potential: p.potential,
      nationality: p.nationality,
      valueEur: p.valueEur,
      profile: p.profile,
    }));

    const reply = raw.replace(/INDICACOES:\s*\[[\s\S]*?\]\s*$/i, "").trim();

    res.json({
      reply,
      suggestions,
      /** What the client needs in order to ask the next question well. */
      position: market.group,
      /** True when the director had a list to choose from at all. */
      hadCandidates: market.list.length > 0,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao falar com o gestor de transferências", details: msg });
  }
});

export default router;
