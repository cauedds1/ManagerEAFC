import { Router } from "express";
import OpenAI from "openai";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import { getPlanLimits } from "../lib/planLimits";
import { checkDemoRateLimit } from "../lib/demoRateLimit";
import { buildSituationLines, type SituationInput } from "../lib/clubSituation";
import { buildGoalVocabulary, validateProposals, type GoalProposal } from "../lib/seasonGoals";

/**
 * Setting the season's objectives by talking to the staff.
 *
 * Until now the only way to have objectives was a form: the user typed a
 * target per competition and the board reacted to it afterwards. The targets
 * were therefore whatever the user felt like, with nobody arguing — which is
 * the one thing a coaching staff is for.
 *
 * So this is a conversation that can end in proposals. It never writes
 * anything: it returns objectives the user then accepts in the app, because an
 * objective the board will judge them on should not appear behind their back.
 *
 * Everything the model proposes is checked against the competitions the season
 * actually holds and the vocabulary the objective engine can evaluate. A
 * proposal that fails either is dropped here — see `seasonGoals`.
 */

const router = Router();

interface ChatHistoryItem { role: "user" | "character"; content: string }

const LANG_LINE: Record<string, string> = {
  en: "\n\n⚠️ LANGUAGE: write your reply in English. The 'target' values stay exactly as listed in the vocabulary, in Portuguese.",
  es: "\n\n⚠️ IDIOMA: escribe tu respuesta en español. Los valores de 'target' se mantienen exactamente como aparecen en el vocabulario, en portugués.",
};

router.post("/diretoria/season-goals", requireAuth, async (req: AuthRequest, res) => {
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
    message, history = [], context, staffName, staffRole, competitions = [],
    existingGoals = [], lang,
  } = req.body as {
    message: string;
    history?: ChatHistoryItem[];
    context: SituationInput & { currentCompetitions?: string[] };
    staffName?: string;
    staffRole?: string;
    competitions?: string[];
    existingGoals?: Array<{ type: string; competition?: string; target: string }>;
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

  // The caller's explicit list wins; the career's own competitions are the
  // fallback for older clients that do not send one.
  const known = competitions.length > 0 ? competitions : (context.currentCompetitions ?? []);
  const totalTeams = context.leaguePosition?.totalTeams ?? null;

  const existingBlock = existingGoals.length > 0
    ? `\nMETAS JÁ DEFINIDAS (não proponha de novo, a menos que o treinador peça para mudar):\n` +
      existingGoals.map((g) => `- ${g.competition ? `${g.competition}: ` : ""}${g.target}`).join("\n")
    : "\nA temporada ainda não tem nenhuma meta definida.";

  const name = staffName?.trim() || "o auxiliar técnico";
  const role = staffRole?.trim() || "auxiliar técnico";

  const systemPrompt = `Você é ${name}, ${role} do ${context.clubName ?? "clube"}. ` +
`Personagem de FICÇÃO em um simulador de carreira de futebol. Você conversa com o treinador ` +
`sobre o que esta temporada deve ser. Fala com franqueza profissional: concorda quando faz ` +
`sentido e discorda quando a meta não bate com a realidade do elenco e da divisão.
${buildSituationLines(context)}
${existingBlock}
${buildGoalVocabulary(known, totalTeams)}

COMO VOCÊ PENSA SOBRE METAS:
- A meta tem que caber no clube. Prometer título a um time que briga contra o rebaixamento não é ambição, é desligamento no meio da temporada.
- Mas meta de menos também custa caro: a diretoria lê acomodação.
- O momento da temporada importa. Se já se jogou meia temporada, a meta tem que caber no que resta — não adianta falar em título com vinte pontos de diferença.
- Copa é diferente de liga: copa é chave e sorte, liga é regularidade. Não cobre as duas do mesmo jeito.

FORMATO DA RESPOSTA — texto corrido, como uma conversa.
Só proponha metas quando o treinador pedir ou quando a conversa chegar nisso naturalmente.
SE E SOMENTE SE você estiver propondo metas, acrescente uma última linha exatamente assim:
METAS: [{"type":"league_position|cup_round|custom","competition":"<nome exato da lista>","target":"<alvo exato do vocabulário>"}]
Se não está propondo nada, não escreva essa linha.${LANG_LINE[lang ?? ""] ?? ""}`;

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

    const match = raw.match(/METAS:\s*(\[[\s\S]*?\])/i);
    let parsed: unknown = null;
    if (match) {
      try {
        parsed = JSON.parse(match[1]);
      } catch {
        // A malformed line means no proposals, not a broken reply.
        parsed = null;
      }
    }

    const { accepted, rejected } = validateProposals(parsed, { competitions: known, totalTeams });

    // Everything from the METAS line on is machinery, never shown.
    const reply = raw.replace(/METAS:\s*\[[\s\S]*?\]\s*$/i, "").trim();

    res.json({
      reply,
      proposals: accepted satisfies GoalProposal[],
      /** How many the model offered that the season could not accept. The client
       *  can say the staff mentioned something it cannot set up, rather than
       *  silently showing fewer goals than the text promised. */
      discarded: rejected.length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao falar com a comissão técnica", details: msg });
  }
});

export default router;
