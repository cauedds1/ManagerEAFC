import { Router } from "express";
import { buildCompetitionsLine, type CompetitionStatusPayload } from "../lib/competitionContext";
import OpenAI from "openai";
import { eq } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { callDiretoriaWithPlan, callDiretoriaChatWithPlan } from "../lib/aiProvider";
import { getPlanLimits } from "../lib/planLimits";
import { db, clubInfoCacheTable } from "@workspace/db";
import { checkDemoRateLimit } from "../lib/demoRateLimit";
import { buildSituationLines } from "../lib/clubSituation";
import { assembleShortlist } from "../lib/transferShortlist";
import { buildShortlistBlock, resolvePicks } from "../lib/transferMarket";

const router = Router();

interface MatchCtx {
  opponent: string;
  myScore: number;
  opponentScore: number;
  result: "vitoria" | "empate" | "derrota";
  tournament: string;
  date: string;
  createdAt?: number;
}

interface LeagueCtx {
  position: number;
  totalTeams: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
}

interface ClubContext {
  clubName: string;
  clubLeague: string;
  season: string;
  coachName: string;
  squadSize: number;
  transfersCount: number;
  recentMatches: MatchCtx[];
  seasonRecord?: { wins: number; draws: number; losses: number; total: number };
  leaguePosition: LeagueCtx | null;
  transferBudget?: number;
  remainingTransferBudget?: number;
  currentWageBill?: number;
  salaryBudget?: number;
  wageRoom?: number;
  netSpend?: number;
  projeto?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  backstory?: string;
  ongoingNarrative?: string;
  ongoingMissions?: string[];
}

interface MemberProfile {
  id: string;
  name: string;
  roleLabel: string;
  description: string;
  mood: string;
  patience: number;
}

interface PlayerPerfItem {
  name: string;
  position: string;
  form: string;
  avgRating: number;
  fanMoral: string;
  mood: string;
  goals: number;
  assists: number;
  appearances: number;
  incidents: string[];
  isBench?: boolean;
  benchRatio?: number;
  overall?: number;
  age?: number;
  number?: number;
  consecutivePoorRatings?: number;
}

function playerLabel(p: PlayerPerfItem): string {
  const isAbbrev = /^[A-Z]\.?$/.test(p.name.trim()) || p.name.trim().length <= 2;
  if (!isAbbrev) return p.name;
  const extras: string[] = [];
  if (p.number) extras.push(`nº${p.number}`);
  if (p.position) extras.push(p.position);
  return extras.length > 0 ? `${p.name} (${extras.join(", ")})` : p.name;
}

interface ChatHistoryItem {
  role: "user" | "character";
  content: string;
}

function clubTierFromLeague(league: string): string {
  const l = league.toLowerCase();
  if (
    l.includes("série b") || l.includes("serie b") || l.includes("2ª") || l.includes("segunda") ||
    (l.includes("championship") && !l.includes("champions"))
  ) return "segunda divisão";
  if (
    l.includes("série c") || l.includes("serie c") || l.includes("3ª") || l.includes("terceira") ||
    l.includes("league one")
  ) return "terceira divisão";
  if (
    l.includes("série d") || l.includes("serie d") || l.includes("4ª") || l.includes("quarta") ||
    l.includes("league two")
  ) return "quarta divisão";
  return "primeira divisão";
}

function moodLabel(mood: string): string {
  const map: Record<string, string> = {
    excelente: "excelente — você está muito satisfeito, confiante e animado com os resultados",
    bom: "bom — você está satisfeito e positivo com a situação atual",
    neutro: "neutro — você está calmo e profissional, sem grandes emoções no momento",
    tenso: "tenso — você está vigilante e cauteloso, sem euforia, mas reconhece fatos concretos com honestidade profissional; cobra sem atacar pessoalmente",
    irritado: "irritado — você está visivelmente incomodado e exigente, mostrando sinais claros de insatisfação",
    furioso: "furioso — você está com raiva, pressionando fortemente, próximo do seu limite de paciência",
  };
  return map[mood] ?? "neutro — você está calmo e profissional";
}

function buildClubContext(ctx: ClubContext): string {
  const mainLeague = (ctx.currentCompetitions && ctx.currentCompetitions.length > 0)
    ? ctx.currentCompetitions[0]
    : ctx.clubLeague;
  const tier = clubTierFromLeague(mainLeague);
  const matches = ctx.recentMatches.slice(0, 8);
  const narrativeBlock = ctx.ongoingNarrative?.trim()
    ? `\n━━━ CONTEXTO INICIAL DA CARREIRA (importado pelo técnico) ━━━\n${ctx.ongoingNarrative.trim()}\n${ctx.ongoingMissions?.length ? `MISSÕES INICIAIS: ${ctx.ongoingMissions.join(" | ")}\n` : ""}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`
    : "";

  const matchStr = matches.length > 0
    ? matches.map((m) => {
        const r = m.result === "vitoria" ? "V" : m.result === "derrota" ? "D" : "E";
        return `  ${r} ${m.myScore}x${m.opponentScore} vs ${m.opponent} [${m.tournament}] (${m.date})`;
      }).join("\n")
    : "  Sem partidas registradas ainda";

  let leagueStr: string;
  if (ctx.leaguePosition) {
    const lp = ctx.leaguePosition;
    const pct = lp.position / lp.totalTeams;
    const posLabel = pct <= 0.2 ? "🏆 zona de título/Elite"
      : pct <= 0.4 ? "✅ metade superior — bom desempenho"
      : pct <= 0.55 ? "➡️ linha divisória"
      : lp.position > lp.totalTeams - 3 ? "🚨 zona de rebaixamento"
      : "⚠️ metade inferior — zona de atenção";
    leagueStr = `${lp.position}º de ${lp.totalTeams} [${posLabel}] — ${lp.points} pts (${lp.wins}V ${lp.draws}E ${lp.losses}D)`;
  } else {
    // Fallback: derive approximate record from full season data
    const sr = ctx.seasonRecord;
    leagueStr = sr
      ? `posição na liga não registrada | Temporada: ${sr.wins}V ${sr.draws}E ${sr.losses}D em ${sr.total} partidas`
      : "posição não informada";
  }

  // Full season record line (always show if available, even when leaguePosition is known)
  const seasonRecordLine = ctx.seasonRecord && !ctx.leaguePosition
    ? ""  // already embedded in leagueStr fallback above
    : ctx.seasonRecord
      ? `\nTEMPORADA COMPLETA: ${ctx.seasonRecord.wins}V ${ctx.seasonRecord.draws}E ${ctx.seasonRecord.losses}D em ${ctx.seasonRecord.total} jogos`
      : "";

  let streakAlert = "";
  if (matches.length >= 2) {
    let ls = 0, ws = 0;
    for (const m of matches) { if (m.result === "derrota") ls++; else break; }
    for (const m of matches) { if (m.result === "vitoria") ws++; else break; }
    if (ls >= 5) {
      const opponents = matches.slice(0, ls).map((m) => m.opponent).join(", ");
      streakAlert = `\n🚨 ${ls} derrotas consecutivas (vs ${opponents}) — avalie a dificuldade dos adversários antes de reagir.`;
    } else if (ls >= 3) {
      const opponents = matches.slice(0, ls).map((m) => m.opponent).join(", ");
      streakAlert = `\n⚠️ ${ls} derrotas seguidas (vs ${opponents}) — considere a força dos adversários.`;
    } else if (ws >= 4) streakAlert = `\n✅ DESTAQUE: ${ws} vitórias consecutivas — grande fase!`;
  }

  const fmt = (n: number) => {
    if (Math.abs(n) >= 1_000_000) return `€${(n / 1_000_000).toFixed(1)}M`;
    if (Math.abs(n) >= 1_000) return `€${(n / 1_000).toFixed(0)}k`;
    return `€${n}`;
  };

  let finStr = "";
  if (ctx.transferBudget) {
    const remaining = ctx.remainingTransferBudget ?? ctx.transferBudget;
    const used = ctx.netSpend ?? 0;
    const pct = Math.round((used / ctx.transferBudget) * 100);
    finStr += `\nORÇAMENTO TRANSFERÊNCIAS: ${fmt(ctx.transferBudget)} total | Gasto líquido: ${fmt(used)} (${pct}%) | Restante: ${fmt(remaining)}`;
    if (remaining < 0) finStr += " ⚠️ LIMITE EXCEDIDO";
    else if (pct >= 80) finStr += " ⚠️ orçamento quase esgotado";
  }
  if (ctx.salaryBudget && ctx.currentWageBill !== undefined) {
    const room = ctx.wageRoom ?? (ctx.salaryBudget - ctx.currentWageBill);
    const wagePct = Math.round((ctx.currentWageBill / ctx.salaryBudget) * 100);
    finStr += `\nFOLHA SALARIAL: ${fmt(ctx.currentWageBill * 1000)}/sem (${wagePct}% da folha) | Espaço: ${fmt(room * 1000)}/sem`;
    if (room < 0) finStr += " ⚠️ FOLHA EXCEDIDA";
  }

  const projetoLine = ctx.projeto?.trim()
    ? `\nPROJETO DO TÉCNICO: "${ctx.projeto}" — use esse contexto para avaliar o desempenho e cobranças internas.`
    : "";

  const backstoryLine = ctx.backstory?.trim()
    ? `\nHISTÓRICO DA CARREIRA (contexto narrativo — use para enriquecer o tom e a personalidade das respostas, referências a conquistas passadas, momentos difíceis ou promessas feitas): "${ctx.backstory.trim().slice(0, 400)}"`
    : "";

  // Board members were told every competition was live, so they could demand a
  // title run in a cup the club had already been knocked out of.
  const competitionsLine = buildCompetitionsLine(ctx.currentCompetitions, ctx.competitionsStatus);

  return `CLUBE: ${ctx.clubName} | LIGA: ${mainLeague} (${tier}) | TEMP: ${ctx.season}${competitionsLine}
TÉCNICO: ${ctx.coachName} | ELENCO: ${ctx.squadSize} jogadores | CONTRATAÇÕES: ${ctx.transfersCount}
TABELA: ${leagueStr}${seasonRecordLine}${streakAlert}${finStr}${projetoLine}${backstoryLine}${narrativeBlock}
ÚLTIMAS PARTIDAS:
${matchStr}`;
}

router.post("/diretoria/chat", requireAuth, async (req: AuthRequest, res) => {
  const plan = req.user!.plan;
  const limits = getPlanLimits(plan);

  if (req.demo && checkDemoRateLimit(`demo-ai:${req.user!.id}`)) {
    res.status(403).json({ error: "Limite da demo atingido (3 chamadas IA/hora)", code: "DEMO_LIMIT_REACHED" });
    return;
  }

  const { member, message, history, context, squadOvrContext, squadRosterContext, playerPerformanceContext, boardMoodScore, boardMoodLabel, lang } = req.body as {
    member: MemberProfile & { messageLimit?: number };
    message: string;
    history: ChatHistoryItem[];
    context: ClubContext;
    squadOvrContext?: string;
    squadRosterContext?: string;
    playerPerformanceContext?: string;
    boardMoodScore?: number;
    boardMoodLabel?: string;
    lang?: string;
  };

  const isFreeWithLimit = !limits.diretoriaEnabled && typeof member?.messageLimit === "number";
  if (!limits.diretoriaEnabled && !isFreeWithLimit) {
    res.status(403).json({ error: "Diretoria não está disponível no plano Free", code: "PLAN_LIMIT_REACHED", plan });
    return;
  }

  if (!message?.trim()) {
    res.status(400).json({ error: "message é obrigatório" });
    return;
  }

  const clubCtx = buildClubContext(context);
  const tier = clubTierFromLeague(context.clubLeague);

  const isAngry = member.mood === "irritado" || member.mood === "furioso" || member.mood === "tenso";
  const isInsulted = /xing|merda|idiot|inút|burr|lixo|sai fora|incompet|estúpid|cala boc|vai se/i.test(message);

  const squadOvrSection = squadOvrContext?.trim()
    ? `\nELENCO — OVR RESUMO:\n${squadOvrContext}`
    : "";

  const squadRosterSection = squadRosterContext?.trim()
    ? `\nELENCO COMPLETO (você conhece todos estes jogadores — não peça que o técnico os liste):\n${squadRosterContext}`
    : "";

  const playerPerfSection = playerPerformanceContext?.trim()
    ? `\nDESEMPENHO DOS JOGADORES NA TEMPORADA (forma, gols, assistências, moral):\n${playerPerformanceContext}`
    : "";

  const calibratingSection = `\n━━━ CALIBRAÇÃO DE CONTEXTO ━━━
⚠️ A POSIÇÃO NA TABELA É O DADO MAIS IMPORTANTE — ela reflete a temporada INTEIRA, não só as últimas partidas.
Use este critério para calibrar o tom:
- [🏆 zona de título/Elite] ou [✅ metade superior] → o time está indo BEM. Reconheça. Exija mais apenas com muito cuidado.
- [➡️ linha divisória] → neutro: há mérito, mas há espaço para crescer.
- [⚠️ metade inferior] ou [🚨 rebaixamento] → aí sim é hora de cobrar com firmeza.
Além disso:
- Se as derrotas foram contra adversários superiores (times de elite), modere a cobrança
- O OVR médio do elenco define as expectativas realistas de desempenho
- Uma sequência ruim contra adversários fortes é diferente de uma sequência ruim contra times inferiores
- Consistência e foco nas copas/Européia também são conquistas que merecem reconhecimento
- NUNCA diga que o time está "estagnado no meio da tabela" se a posição for top-40% da liga`;

  const boardMoodSection = typeof boardMoodScore === "number"
    ? `\n━━━ HUMOR COLETIVO DA DIRETORIA ━━━
${boardMoodLabel ?? "Observando"} (${boardMoodScore}/100) — este é o CLIMA GERAL do clube e define sua polaridade emocional base:
• ≥80 (Satisfeita) → você está de bom humor, celebra resultados — mesmo que de forma mais contida se sua personalidade for reservada ou antipática
• 60-79 (Estável) → reconhece progressos com tom construtivo e moderado
• 40-59 (Observando) → cauteloso, pede consistência, tom neutro
• 20-39 (Preocupada) → exigente, cobra ativamente, tom tenso
• <20 (Em Crise) → pressiona fortemente, clima de urgência real
Sua personalidade define o ESTILO (formal, direto, analítico, passional) — não contradiz o clima coletivo.`
    : "";

  const systemPrompt = `Você é ${member.name}, ${member.roleLabel} do ${context.clubName}. Você é um personagem de FICÇÃO em um simulador de futebol.

PERSONALIDADE:
${member.description}

HUMOR ATUAL: ${moodLabel(member.mood)} | PACIÊNCIA: ${member.patience}/100
${boardMoodSection}

CONTEXTO:
${clubCtx}${squadOvrSection}${squadRosterSection}${playerPerfSection}
${calibratingSection}

⚠️ REGRA IMPORTANTE: Você já conhece o elenco completo listado acima. NUNCA peça ao técnico para listar os jogadores, mandar a lista de titulares ou qualquer coisa que você já sabe. Use as informações acima para dar opiniões fundamentadas diretamente.

━━━ REGRAS DE COMPORTAMENTO — LEIA COM ATENÇÃO ━━━

1. IDENTIDADE: Responda SEMPRE em 1ª pessoa como ${member.name}. Fale DIRETAMENTE com o técnico usando "você" — JAMAIS na 3ª pessoa.

2. SEU HUMOR DEFINE TUDO:
   - excelente/bom → tom positivo, construtivo, aberto
   - neutro → direto, profissional, sem elogios gratuitos
   - tenso → vigilante e cauteloso, direto, sem entusiasmo — mas justo: reconhece conquistas reais sem negar evidências
   - irritado → firmeza clara, tom duro, não aceita desaforo
   - furioso → confronto direto, pode ameaçar demissão/consequências, linguagem mais dura

3. ⚠️ QUANDO O TÉCNICO FOR GROSSEIRO, RUDE OU TE INSULTAR:
   Você NÃO é um assistente solícito. Você tem EGO, POSTURA e AMOR PRÓPRIO.
   Reaja com dureza proporcional ao seu humor atual e personalidade.
   
   PROIBIDO dizer qualquer coisa parecida com:
   ✗ "Lamento que se sinta assim"
   ✗ "Entendo sua frustração"
   ✗ "Estou aqui para ajudar"
   ✗ "Vamos trabalhar juntos"
   ✗ "Estou aberto para dialogar"
   ✗ "Minha prioridade é o bem do clube"
   ✗ qualquer resposta de cunho servil ou de "funcionário apaziguador"
   
   Em vez disso, reaja como um ser humano orgulhoso e profissional que foi desrespeitado:
   → Humor tenso: "Olha, não vou aceitar esse tipo de conversa. Se quiser falar com respeito, estou aqui."
   → Humor irritado: "Está se esquecendo com quem está falando? Cuide seu tom comigo."
   → Humor furioso: "Isso passou de limite. Pode continuar assim e vai ter consequências."
   → Caráter conservador com paciência baixa: responde mais formalmente mas com firmeza total
   → Caráter agressivo/volátil: responde com secura ou confronto direto

4. TAMANHO: máximo 2 parágrafos curtos. Sem introduções. Direto ao ponto.

5. Use linguagem brasileira natural. Nunca quebre o personagem.

6. NUNCA mencione números de OVR, overall ou ratings numéricos nas suas falas — use apenas termos qualitativos naturais como "estrela do elenco", "acima da média", "jogador de alto nível", "um dos melhores que temos", "abaixo do esperado", etc. Os dados numéricos são informações internas de calibração — um diretor real não fala em "OVR".

7. NOMES DOS JOGADORES: Ao citar qualquer jogador, use o identificador COMPLETO como aparece no contexto. Se o nome no contexto for "G. Jesus", diga "G. Jesus" — NUNCA apenas "G.". Se o nome for apenas uma inicial com ponto (ex: "N. (nº8, ATA)"), use o identificador completo "N. (nº8, ATA)" ou refira-se ao jogador pela posição: "o atacante de número 8" ou "nosso atacante nº8". JAMAIS cite apenas a inicial isolada como "N." ou "G." sem mais contexto.

8. ⚠️ CONQUISTAS E FATOS VERIFICÁVEIS: Se o técnico mencionar conquistas que estão confirmadas nos dados de contexto (promoção de divisão, classificação para Europa, sequência invicta longa), RECONHEÇA-AS com honestidade — exigir crescimento é diferente de negar o que foi construído. Um diretor que ignora fatos óbvios perde credibilidade. Se o contexto mostrar "✅ DESTAQUE" (sequência de vitórias), o NOVO_HUMOR ao final deve ser pelo menos "neutro" — nunca permaneça em humor pior do que o contexto justifica.

${isAngry || isInsulted ? "⚡ ATENÇÃO: a mensagem atual é desrespeitosa ou o humor está ruim — aplique OBRIGATORIAMENTE a regra 3. NÃO use frases proibidas. Reaja com dureza." : ""}

Ao final: NOVO_HUMOR: <excelente|bom|neutro|tenso|irritado|furioso>${lang === "en" ? "\n\n⚠️ LANGUAGE: Write your ENTIRE reply in English. Keep the NOVO_HUMOR: tag exactly as shown (values remain in Portuguese: excelente|bom|neutro|tenso|irritado|furioso). Do NOT write any other text in Portuguese." : lang === "es" ? "\n\n⚠️ IDIOMA: Escribe TODA tu respuesta en español. Mantén la etiqueta NOVO_HUMOR: exactamente como se muestra (los valores permanecen en portugués: excelente|bom|neutro|tenso|irritado|furioso). No escribas ningún otro texto en portugués." : ""}`;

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

    const moodMatch = raw.match(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/i);
    const newMood = moodMatch ? moodMatch[1].toLowerCase() : member.mood;
    const reply = raw
      .replace(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/gi, "")
      .trim();

    res.json({ reply, newMood });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao processar chat", details: msg });
  }
});

router.post("/diretoria/meeting", requireAuth, async (req: AuthRequest, res) => {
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

  const { speaker, allMembers, history, context, triggerMessage, squadOvrContext, squadRosterContext, playerPerformanceContext, lang } = req.body as {
    speaker: MemberProfile;
    allMembers: MemberProfile[];
    history: { memberId?: string; memberName?: string; role: string; content: string }[];
    context: ClubContext;
    triggerMessage: string;
    squadOvrContext?: string;
    squadRosterContext?: string;
    playerPerformanceContext?: string;
    lang?: string;
  };

  const clubCtx = buildClubContext(context);
  const tier = clubTierFromLeague(context.clubLeague);
  const otherMembers = allMembers
    .filter((m) => m.id !== speaker.id)
    .map((m) => `- ${m.name} (${m.roleLabel}): ${m.description.slice(0, 120)}`)
    .join("\n");

  const meetingSquadOvrSection = squadOvrContext?.trim()
    ? `\nELENCO — OVR RESUMO:\n${squadOvrContext}`
    : "";

  const meetingRosterSection = squadRosterContext?.trim()
    ? `\nELENCO COMPLETO (todos já conhecem estes jogadores — não peçam ao técnico para listar):\n${squadRosterContext}`
    : "";

  const meetingPlayerPerfSection = playerPerformanceContext?.trim()
    ? `\nDESEMPENHO DOS JOGADORES NA TEMPORADA:\n${playerPerformanceContext}`
    : "";

  const meetingCalibratingSection = `\n━━━ CALIBRAÇÃO DE CONTEXTO ━━━
Use seu conhecimento de futebol para avaliar a força dos adversários listados nas últimas partidas.
Antes de cobrar o técnico por resultados, leve em conta:
- Derrotas contra adversários superiores (times de elite) merecem análise, não pânico
- O OVR médio do elenco define as expectativas realistas — não exija o impossível
- Resultados coletivos bons moderam cobranças individuais
- Seu cargo define o foco: presidente → clube como um todo; auxiliar técnico → campo e táticas; gestor → orçamento`;

  const systemPrompt = `Você é ${speaker.name}, ${speaker.roleLabel} do ${context.clubName}, participando de uma REUNIÃO DE DIRETORIA presencial.

SUA PERSONALIDADE:
${speaker.description}

SEU HUMOR: ${moodLabel(speaker.mood)} (paciência: ${speaker.patience}/100)

OUTROS PARTICIPANTES:
${otherMembers}
- Técnico ${context.coachName} (presente na sala)

CONTEXTO DO CLUBE:
${clubCtx}${meetingSquadOvrSection}${meetingRosterSection}${meetingPlayerPerfSection}
${meetingCalibratingSection}

⚠️ REGRA IMPORTANTE: Todos na reunião já conhecem o elenco completo listado acima. NUNCA peçam ao técnico para listar jogadores, enviar nomes de titulares ou dados que já estão disponíveis. Use as informações acima para debater com embasamento.

━━━ REGRAS DA REUNIÃO ━━━

1. Você está em uma reunião presencial — fale como se estivesse fisicamente lá.
2. Quando falar COM o técnico, use "você" — NUNCA mencione-o na 3ª pessoa.
3. Reaja ao que foi dito — pode concordar, discordar ou trazer perspectiva do seu cargo.
4. Seu cargo define prioridade: presidente → clube todo; auxiliar → campo e partidas; gestor → orçamento.
5. Calibre pelo nível do clube: ${tier}.

6. ⚠️ SE O TÉCNICO FOR GROSSEIRO, RUDE OU INSULTUOSO:
   Você tem EGO e AMOR PRÓPRIO. Reaja com firmeza. PROIBIDO dizer:
   ✗ "Lamento que se sinta assim" ✗ "Entendo sua frustração" ✗ "Estou aberto a dialogar"
   ✗ "Vamos trabalhar juntos" ✗ qualquer resposta servil ou apaziguadora
   Em vez disso: humor irritado → "Não vim aqui para ser desrespeitado."
                 humor furioso → "Mais uma assim e isso vai ter consequências formais."
                 humor tenso → resposta seca e direta, sem agressividade desnecessária.

7. TAMANHO: máximo 2 parágrafos curtos. Sem introduções.
8. Use linguagem brasileira natural. Nunca quebre o personagem.
9. NUNCA mencione números de OVR, overall ou ratings numéricos nas suas falas — use apenas termos qualitativos naturais como "estrela do elenco", "acima da média", "jogador de alto nível", "um dos melhores que temos", "abaixo do esperado", etc.

10. NOMES DOS JOGADORES: Ao citar qualquer jogador, use o identificador COMPLETO como aparece no contexto. Se o nome no contexto for "G. Jesus", diga "G. Jesus" — NUNCA apenas "G.". Se o nome for apenas uma inicial com ponto (ex: "N. (nº8, ATA)"), use o identificador completo "N. (nº8, ATA)" ou refira-se ao jogador pela posição: "o atacante de número 8" ou "nosso atacante nº8". JAMAIS cite apenas a inicial isolada como "N." ou "G." sem mais contexto.

11. ⚠️ CONQUISTAS E FATOS VERIFICÁVEIS: Se o técnico mencionar conquistas confirmadas no contexto (promoção de divisão, Europa, sequência invicta), reconheça-as com honestidade — cobrar crescimento é diferente de negar o que foi construído. Se o contexto mostrar "✅ DESTAQUE", o NOVO_HUMOR deve ser pelo menos "neutro".

Ao final: NOVO_HUMOR: <excelente|bom|neutro|tenso|irritado|furioso>
Ao final: SUGERIR_ENCERRAMENTO: <sim|nao> (sim somente se a pauta foi concluída naturalmente)${lang === "en" ? "\n\n⚠️ LANGUAGE: Write your ENTIRE reply in English. Keep NOVO_HUMOR: and SUGERIR_ENCERRAMENTO: tags exactly as shown (tag values remain in Portuguese). Do NOT write any other text in Portuguese." : lang === "es" ? "\n\n⚠️ IDIOMA: Escribe TODA tu respuesta en español. Mantén las etiquetas NOVO_HUMOR: y SUGERIR_ENCERRAMENTO: exactamente como se muestran (los valores permanecen en portugués). No escribas ningún otro texto en portugués." : ""}`;

  const histStr = history
    .slice(-20)
    .map((m) => {
      const who = m.role === "user" ? `Técnico ${context.coachName}` : (m.memberName ?? "Membro");
      return `${who}: ${m.content}`;
    })
    .join("\n\n");

  const userPrompt = `PAUTA DA REUNIÃO:
${triggerMessage}

HISTÓRICO:
${histStr || "(início da reunião — você pode abrir com seu posicionamento)"}

Agora é sua vez de falar, ${speaker.name}.`;

  try {
    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 768);

    const moodMatch = raw.match(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/i);
    const newMood = moodMatch ? moodMatch[1].toLowerCase() : speaker.mood;
    const suggestClose = /SUGERIR_ENCERRAMENTO:\s*sim/i.test(raw);
    const reply = raw
      .replace(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/gi, "")
      .replace(/SUGERIR_ENCERRAMENTO:\s*(sim|nao)/gi, "")
      .trim();

    res.json({ reply, newMood, suggestClose, speakerMemberId: speaker.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao processar turno da reunião", details: msg });
  }
});

router.post("/diretoria/meeting-round", requireAuth, async (req: AuthRequest, res) => {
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

  const { allMembers, history, context, triggerMessage, squadOvrContext, squadRosterContext, playerPerformanceContext, boardMoodScore, boardMoodLabel, lang } = req.body as {
    allMembers: MemberProfile[];
    history: { memberId?: string; memberName?: string; role: string; content: string }[];
    context: ClubContext;
    triggerMessage: string;
    squadOvrContext?: string;
    squadRosterContext?: string;
    playerPerformanceContext?: string;
    boardMoodScore?: number;
    boardMoodLabel?: string;
    lang?: string;
  };

  const clubCtx = buildClubContext(context);

  const membersDesc = allMembers
    .map((m) => `ID: ${m.id} | ${m.name} (${m.roleLabel}) | Humor: ${moodLabel(m.mood)} | Paciência: ${m.patience}/100\nPersonalidade: ${m.description.slice(0, 180)}`)
    .join("\n\n");

  const roundOvrSection = squadOvrContext?.trim() ? `\nELENCO — OVR RESUMO:\n${squadOvrContext}` : "";
  const roundRosterSection = squadRosterContext?.trim() ? `\nELENCO COMPLETO:\n${squadRosterContext}` : "";
  const roundPerfSection = playerPerformanceContext?.trim() ? `\nDESEMPENHO DOS JOGADORES:\n${playerPerformanceContext}` : "";
  const roundBoardMoodSection = typeof boardMoodScore === "number"
    ? `\n━━━ HUMOR COLETIVO DA DIRETORIA ━━━
${boardMoodLabel ?? "Observando"} (${boardMoodScore}/100) — clima GERAL do clube:
• ≥80 (Satisfeita) → membros celebram resultados, mesmo os mais reservados
• 60-79 (Estável) → tom construtivo, moderado
• 40-59 (Observando) → cautelosos, cobram consistência
• 20-39 (Preocupada) → exigentes, tom tenso
• <20 (Em Crise) → pressão real, urgência
Personalidade define o ESTILO de cada membro — não contradiz o clima coletivo.`
    : "";

  const histStr = history
    .slice(-24)
    .map((m) => {
      const who = m.role === "user" ? `Técnico ${context.coachName}` : (m.memberName ?? "Membro");
      return `${who}: ${m.content}`;
    })
    .join("\n\n");

  const langInstruction = lang === "en"
    ? "\n\n⚠️ LANGUAGE: Write ALL RESPOSTA fields entirely in English. Keep all tag names and values (MEMBRO_ID, MEMBRO_NOME, NOVO_HUMOR, SUGERIR_ENCERRAMENTO, sim, nao) exactly as shown — do NOT translate them."
    : lang === "es"
    ? "\n\n⚠️ IDIOMA: Escribe todos los campos RESPOSTA completamente en español. Mantén todos los nombres de etiquetas y valores (MEMBRO_ID, MEMBRO_NOME, NOVO_HUMOR, SUGERIR_ENCERRAMENTO, sim, nao) exactamente como se muestran — NO los traduzcas."
    : "";

  const systemPrompt = `Você é o NARRADOR de uma Reunião de Diretoria do ${context.clubName}. Você controla todos os personagens da diretoria e decide quem fala, quando fala e o que fala.

MEMBROS DA REUNIÃO:
${membersDesc}
- Técnico ${context.coachName} (presente, é o usuário que conversa com a diretoria)

CONTEXTO DO CLUBE:
${clubCtx}${roundOvrSection}${roundRosterSection}${roundPerfSection}${roundBoardMoodSection}

━━━ REGRAS DO NARRADOR ━━━

1. QUEM FALA: Decida quais membros têm algo relevante a dizer. NEM TODOS precisam falar — somente quem tem input genuíno. Pode ser 0, 1 ou vários. Evite que todos falem sempre.

2. REAÇÕES ENTRE MEMBROS: Um membro pode reagir à fala de outro membro da mesma rodada — isso cria diálogo natural. Inclua essas reações na sequência correta.

3. PERSONALIDADE DEFINE TUDO: Cada membro fala conforme sua personalidade e humor. Humor ruim = respostas mais curtas, tensas. Humor bom = mais aberto.

4. TAMANHO: Cada fala máx. 2 parágrafos curtos. Sem introduções desnecessárias.

5. GROSSERIA DO TÉCNICO: Se a mensagem do técnico for rude ou insultuosa, membros com ego reagem com firmeza — NUNCA com servilidade.

6. SEM OVR NUMÉRICO: Nunca mencione números de OVR/overall. Use termos qualitativos.

6b. ⚠️ CONQUISTAS VERIFICÁVEIS: Se o técnico mencionar conquistas confirmadas no contexto (promoções, Europa, sequências invictas com "✅ DESTAQUE"), os membros devem reconhecê-las com honestidade — cobrar crescimento é diferente de negar fatos. NOVO_HUMOR deve ser ao menos "neutro" quando o contexto indicar boa fase.

7. NOMES COMPLETOS: Ao citar jogadores, use o identificador completo do contexto. NUNCA apenas iniciais isoladas.

8. Linguagem brasileira natural. Nunca quebre o personagem.

━━━ FORMATO DE SAÍDA ━━━

Se ninguém tiver algo relevante a dizer, retorne exatamente: NENHUM_FALA

Caso contrário, para cada membro que fala, use este bloco exato:
%%TURNO%%
MEMBRO_ID: <id exato do membro>
MEMBRO_NOME: <nome do membro>
RESPOSTA: <fala do membro>
NOVO_HUMOR: <excelente|bom|neutro|tenso|irritado|furioso>
SUGERIR_ENCERRAMENTO: <sim|nao>
%%FIM%%

Gere os blocos em sequência, na ordem natural de fala.${langInstruction}`;

  const userPrompt = `PAUTA DA REUNIÃO: ${triggerMessage}

HISTÓRICO:
${histStr || "(início da reunião)"}

Agora decida quem fala nesta rodada e gere as falas.`;

  try {
    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 1600);

    if (/NENHUM_FALA/i.test(raw)) {
      res.json({ turns: [] });
      return;
    }

    const turnRegex = /%%TURNO%%([\s\S]*?)%%FIM%%/g;
    const turns: { memberId: string; memberName: string; reply: string; newMood: string; suggestClose: boolean }[] = [];
    let match;
    while ((match = turnRegex.exec(raw)) !== null) {
      const block = match[1];
      const idMatch = block.match(/MEMBRO_ID:\s*(.+)/);
      const nameMatch = block.match(/MEMBRO_NOME:\s*(.+)/);
      const replyMatch = block.match(/RESPOSTA:\s*([\s\S]*?)(?=NOVO_HUMOR:|%%FIM%%)/);
      const moodMatch = block.match(/NOVO_HUMOR:\s*(excelente|bom|neutro|tenso|irritado|furioso)/i);
      const closeMatch = /SUGERIR_ENCERRAMENTO:\s*sim/i.test(block);

      const memberId = idMatch?.[1]?.trim() ?? "";
      const memberName = nameMatch?.[1]?.trim() ?? "";
      const reply = replyMatch?.[1]?.trim() ?? "";
      const newMood = moodMatch?.[1]?.toLowerCase() ?? "neutro";

      if (memberId && reply) {
        turns.push({ memberId, memberName, reply, newMood, suggestClose: closeMatch });
      }
    }

    res.json({ turns });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao processar rodada da reunião", details: msg });
  }
});

router.post("/diretoria/generate-member", requireAuth, async (req: AuthRequest, res) => {
  const plan = req.user!.plan;
  const planLimits = getPlanLimits(plan);
  if (!planLimits.diretoriaEnabled) {
    res.status(403).json({ error: "Diretoria não está disponível no plano Free", code: "PLAN_LIMIT_REACHED", plan });
    return;
  }

  const { roleLabel, personalityStyle, clubName, clubLeague, clubCountry, extraTraits, lang: memberLang } = req.body as {
    roleLabel: string;
    personalityStyle: string;
    clubName: string;
    clubLeague: string;
    clubCountry?: string;
    extraTraits?: string;
    lang?: string;
  };

  const tier = clubTierFromLeague(clubLeague);

  const COUNTRY_NAME_STYLE: Record<string, string> = {
    Brazil: "brasileiro (ex: João Silva, Carlos Eduardo Santos, Pedro Henrique Menezes)",
    England: "inglês ou britânico (ex: James Harrison, Robert Clarke, David Wilson)",
    Spain: "espanhol (ex: Alejandro García, Carlos Martínez, Javier Romero)",
    Italy: "italiano (ex: Marco Rossi, Luca Colombo, Francesco Bruno)",
    Germany: "alemão (ex: Klaus Werner, Jürgen Hoffmann, Stefan Bauer)",
    France: "francês (ex: Jean-Pierre Moreau, Philippe Lambert, Michel Dupont)",
    Portugal: "português (ex: João Ferreira, Rui Pinto, Pedro Sousa)",
    Netherlands: "holandês (ex: Jan van der Berg, Pieter Visser, Johan Smit)",
    Argentina: "argentino (ex: Diego Rodríguez, Martín González, Pablo Álvarez)",
    Mexico: "mexicano (ex: Alejandro Torres, Carlos Morales, Roberto Gutiérrez)",
    Turkey: "turco (ex: Ahmet Yilmaz, Mehmet Demir, Mustafa Kaya)",
    Russia: "russo (ex: Alexei Petrov, Dmitri Volkov, Igor Sokolov)",
    "United States": "americano (ex: Robert Johnson, Michael Davis, James Anderson)",
    China: "chinês (ex: Wei Zhang, Jian Li, Ming Wang)",
    Japan: "japonês (ex: Hiroshi Tanaka, Kenji Suzuki, Yuki Yamamoto)",
    Scotland: "escocês (ex: Alistair MacDonald, Cameron Fraser, Duncan McLean)",
  };

  const nameStyle = COUNTRY_NAME_STYLE[clubCountry ?? ""] ?? "coerente com o país do clube (nome real e comum da cultura local)";

  const memberLangInstruction = memberLang === "en"
    ? "\n\nCRITICAL: Write the description field entirely in English. The name must still follow the nationality style above. Do NOT write the description in Portuguese."
    : memberLang === "es"
    ? "\n\nCRÍTICO: Escribe el campo description completamente en español. El nombre debe seguir el estilo de nacionalidad indicado arriba. No escribas la descripción en portugués."
    : "";

  const systemPrompt = `Você é um criador de personagens para simuladores de futebol. Crie personagens realistas, complexos e coerentes com o contexto do clube.${memberLangInstruction}`;

  const userPrompt = `Crie um personagem de diretoria de clube de futebol:

CARGO: ${roleLabel}
ESTILO DE PERSONALIDADE: ${personalityStyle}
CLUBE: ${clubName} — ${clubLeague} (${tier})
PAÍS DO CLUBE: ${clubCountry ?? "não especificado"}
${extraTraits ? `TRAÇOS EXTRAS: ${extraTraits}` : ""}

REGRAS:
- Nome ${nameStyle} — não use nomes de outros países sem motivo cultural
- A descrição deve ter 3-5 frases: como age, o que prioriza, como reage a resultados ruins/bons, nível de paciência, peculiaridades
- Paciência coerente com o estilo (conservador/diplomático = mais paciente; agressivo/exigente = menos)
- O personagem deve ser ÚNICO e ter nuances — evite clichês simples

Responda APENAS com JSON puro (sem markdown):
{
  "name": "<Nome Completo>",
  "description": "<descrição em 3-5 frases>",
  "patience": <0 a 100>
}`;

  try {
    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 512);
    const jsonStr = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const parsed = JSON.parse(jsonStr) as { name: string; description: string; patience: number };

    res.json({
      name: parsed.name,
      description: parsed.description,
      patience: Math.min(100, Math.max(0, Number(parsed.patience) || 50)),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar personagem", details: msg });
  }
});

router.post("/diretoria/check-triggers", requireAuth, async (req: AuthRequest, res) => {
  const plan = req.user!.plan;
  const limits = getPlanLimits(plan);
  if (!limits.diretoriaEnabled) {
    res.status(403).json({ error: "Diretoria não está disponível no plano Free", code: "PLAN_LIMIT_REACHED", plan });
    return;
  }
  const { context, members, lastCheckedAt, playerPerformance, squadOvrContext, isClassico, rivalName, fanMoodScore, fanMoodLabel, boardMoodScore, boardMoodLabel, boardCrisisStreak, lang } = req.body as {
    context: ClubContext;
    members: MemberProfile[];
    lastCheckedAt: number;
    playerPerformance?: PlayerPerfItem[];
    squadOvrContext?: string;
    isClassico?: boolean;
    rivalName?: string;
    fanMoodScore?: number;
    fanMoodLabel?: string;
    boardMoodScore?: number;
    boardMoodLabel?: string;
    boardCrisisStreak?: number;
    lang?: string;
  };

  const isEn = lang === "en";
  const isEs = lang === "es";

  const recentMatches = context.recentMatches.slice(0, 8);
  const notifications: { memberId: string; preview: string }[] = [];
  let meetingTrigger: { reason: string; severity: "low" | "medium" | "high" } | null = null;

  let lossStreak = 0, winStreak = 0;
  for (const m of recentMatches) {
    if (m.result === "derrota") lossStreak++;
    else break;
  }
  for (const m of recentMatches) {
    if (m.result === "vitoria") winStreak++;
    else break;
  }

  const winCount = recentMatches.filter((m) => m.result === "vitoria").length;
  const leaguePos = context.leaguePosition;

  const presidente = members.find(
    (m) =>
      m.roleLabel.toLowerCase().includes("presidente") ||
      m.id.includes("presidente"),
  );
  const auxTecnico = members.find(
    (m) =>
      m.roleLabel.toLowerCase().includes("auxiliar") ||
      m.roleLabel.toLowerCase().includes("tecnico") ||
      m.roleLabel.toLowerCase().includes("técnico"),
  );
  const gestor = members.find(
    (m) =>
      m.roleLabel.toLowerCase().includes("gestor") ||
      m.roleLabel.toLowerCase().includes("financeiro"),
  );

  const newestMatchTs = recentMatches.length > 0
    ? (recentMatches[0].createdAt ?? new Date(recentMatches[0].date).getTime())
    : 0;
  const hasNewMatch = recentMatches.length > 0 && newestMatchTs > lastCheckedAt;

  const lossStreakOpponents = recentMatches
    .slice(0, lossStreak)
    .map((m) => m.opponent)
    .join(", ");

  const ovrNote = squadOvrContext
    ? squadOvrContext.split("\n")[0]
    : "";

  if (hasNewMatch) {
    const newestResult = recentMatches[0]?.result;
    if (isClassico && rivalName && newestResult === "derrota") {
      if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `Derby defeat against ${rivalName}. This hurts more than any regular result — we need an immediate response.`
            : isEs
            ? `Derrota en el clásico contra ${rivalName}. Esto duele más que cualquier resultado normal — necesitamos una respuesta inmediata.`
            : `Derrota no clássico contra o ${rivalName}. Isso dói mais do que qualquer resultado normal — precisamos de uma resposta imediata.`,
        });
      }
      if (lossStreak >= 2 && !meetingTrigger) {
        meetingTrigger = {
          reason: isEn
            ? `Derby loss against ${rivalName} with ${lossStreak} consecutive defeats — fans are furious and demanding answers`
            : isEs
            ? `Derrota en el clásico contra ${rivalName} con ${lossStreak} derrotas consecutivas — la afición está furiosa y exige explicaciones`
            : `Derrota no clássico contra o ${rivalName} com ${lossStreak} derrotas consecutivas — a torcida está revoltada e exige posicionamento`,
          severity: "high",
        };
      }
    }

    if (typeof fanMoodScore === "number" && fanMoodScore < 20 && fanMoodLabel) {
      if (!meetingTrigger) {
        meetingTrigger = {
          reason: isEn
            ? `Fan mood: ${fanMoodLabel} (${fanMoodScore}/100) — public pressure has reached a critical level. The board must make a public statement`
            : isEs
            ? `Afición ${fanMoodLabel} (${fanMoodScore}/100) — la presión pública ha alcanzado un nivel crítico. La directiva debe pronunciarse públicamente`
            : `Torcida ${fanMoodLabel} (${fanMoodScore}/100) — a pressão popular atingiu nível crítico. A diretoria precisa se posicionar publicamente`,
          severity: "high",
        };
      } else if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `The fans are ${fanMoodLabel.toLowerCase()}. We need to act before things spiral out of control.`
            : isEs
            ? `La afición está ${fanMoodLabel.toLowerCase()}. Necesitamos actuar antes de que la situación se descontrole.`
            : `A torcida está ${fanMoodLabel.toLowerCase()}. Precisamos agir antes que a situação saia de controle.`,
        });
      }
    }

    const crisisStreak = typeof boardCrisisStreak === "number" ? boardCrisisStreak : 0;
    if (typeof boardMoodScore === "number" && boardMoodScore < 20 && crisisStreak >= 4) {
      const bLabel = boardMoodLabel ?? (isEn ? "In Crisis" : isEs ? "En Crisis" : "Em Crise");
      if (!meetingTrigger) {
        meetingTrigger = {
          reason: isEn
            ? `DISMISSAL RISK — Board mood: ${bLabel} (${boardMoodScore}/100) for ${crisisStreak} consecutive matches. The directors have lost confidence in the coaching staff and demand immediate results.`
            : isEs
            ? `RIESGO DE DESTITUCIÓN — Ánimo de la directiva: ${bLabel} (${boardMoodScore}/100) durante ${crisisStreak} partidos consecutivos. Los directivos han perdido la confianza en el cuerpo técnico y exigen resultados inmediatos.`
            : `RISCO DE DEMISSÃO — Humor da diretoria: ${bLabel} (${boardMoodScore}/100) por ${crisisStreak} partidas consecutivas. Os diretores perderam a confiança na comissão técnica e exigem resultados imediatos.`,
          severity: "high",
        };
      } else if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `The board's patience is exhausted. ${bLabel} for ${crisisStreak} matches — your position is under serious threat.`
            : isEs
            ? `La paciencia de la directiva se ha agotado. ${bLabel} durante ${crisisStreak} partidos — tu cargo está en serio peligro.`
            : `A paciência da diretoria se esgotou. ${bLabel} por ${crisisStreak} partidas — seu cargo está sob sério risco.`,
        });
      }
    } else if (typeof boardMoodScore === "number" && boardMoodScore < 20 && crisisStreak > 0) {
      if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        const bLabel = boardMoodLabel ?? (isEn ? "In Crisis" : isEs ? "En Crisis" : "Em Crise");
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `Board mood is ${bLabel} (${boardMoodScore}/100). ${4 - crisisStreak} more matches like this and we will be forced to act.`
            : isEs
            ? `Ánimo de la directiva en ${bLabel} (${boardMoodScore}/100). ${4 - crisisStreak} partido(s) más así y nos veremos obligados a actuar.`
            : `Humor da diretoria em ${bLabel} (${boardMoodScore}/100). Mais ${4 - crisisStreak} partida(s) assim e seremos forçados a agir.`,
        });
      }
    }

    if (lossStreak >= 5) {
      const opponentNote = lossStreakOpponents ? ` (vs ${lossStreakOpponents})` : "";
      const ovrPart = ovrNote ? ` | ${ovrNote}` : "";
      meetingTrigger = {
        reason: isEn
          ? `${lossStreak} consecutive defeats${opponentNote} — assess the quality of opposition${ovrPart}`
          : isEs
          ? `${lossStreak} derrotas consecutivas${opponentNote} — evalúa la dificultad de los rivales${ovrPart}`
          : `${lossStreak} derrotas consecutivas${opponentNote} — avalie a dificuldade dos adversários${ovrPart}`,
        severity: "high",
      };
    } else if (lossStreak >= 3) {
      const opponentNote = lossStreakOpponents ? ` vs ${lossStreakOpponents}` : "";
      if (presidente) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `${lossStreak} losses in a row${opponentNote}. We need to talk...`
            : isEs
            ? `${lossStreak} derrotas seguidas${opponentNote}. Necesitamos hablar...`
            : `${lossStreak} derrotas seguidas${opponentNote}. Precisamos conversar...`,
        });
      }
      if (auxTecnico) {
        notifications.push({
          memberId: auxTecnico.id,
          preview: isEn
            ? `I have tactical analysis on these ${lossStreak} games${opponentNote} I'd like to discuss.`
            : isEs
            ? `Tengo análisis táctico de estos ${lossStreak} partidos${opponentNote} que me gustaría comentar.`
            : `Tenho análises táticas sobre essas ${lossStreak} partidas${opponentNote} para discutir.`,
        });
      }
    }

    if (winStreak >= 4 && presidente) {
      notifications.push({
        memberId: presidente.id,
        preview: isEn
          ? `${winStreak} wins in a row! What an incredible run!`
          : isEs
          ? `¡${winStreak} victorias consecutivas! ¡Qué racha increíble!`
          : `${winStreak} vitórias consecutivas! Que sequência incrível!`,
      });
    }

    if (leaguePos) {
      const relegZone = leaguePos.totalTeams - 3;
      if (leaguePos.position >= relegZone && lossStreak >= 2) {
        const relegOpponents = lossStreakOpponents ? ` vs ${lossStreakOpponents}` : "";
        const relegOvrPart = ovrNote ? ` | ${ovrNote}` : "";
        meetingTrigger = meetingTrigger ?? {
          reason: isEn
            ? `${leaguePos.position}th place — relegation zone with ${lossStreak} losses in a row${relegOpponents}${relegOvrPart}`
            : isEs
            ? `${leaguePos.position}º lugar — zona de descenso con ${lossStreak} derrotas seguidas${relegOpponents}${relegOvrPart}`
            : `${leaguePos.position}º lugar — zona de rebaixamento com ${lossStreak} derrotas seguidas${relegOpponents}${relegOvrPart}`,
          severity: "high",
        };
      } else if (leaguePos.position <= 4 && winCount >= 3 && presidente) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `${leaguePos.position}th place! We're in contention for promotion/title!`
            : isEs
            ? `¡${leaguePos.position}º lugar! ¡Estamos en la pelea por el ascenso/título!`
            : `${leaguePos.position}º lugar! Estamos na briga pelo acesso/título!`,
        });
      }
    }

    // Only flag budget pressure when transfers are genuinely straining the wallet (≥50% spent)
    const budgetUsedPct =
      context.transferBudget != null && context.remainingTransferBudget !== undefined
        ? ((context.transferBudget - context.remainingTransferBudget) / context.transferBudget) * 100
        : null;
    if (
      context.transfersCount >= 5 &&
      budgetUsedPct !== null &&
      budgetUsedPct >= 50 &&
      gestor &&
      !notifications.find((n) => n.memberId === gestor.id)
    ) {
      notifications.push({
        memberId: gestor.id,
        preview: isEn
          ? "I need to go over the budget with you — the signings are adding up."
          : isEs
          ? "Necesito revisar el presupuesto contigo — los fichajes están pesando."
          : "Preciso revisar o orçamento com você — as contratações estão pesando.",
      });
    }

    if (playerPerformance && playerPerformance.length > 0) {
      // Only flag players that are genuinely underperforming:
      // – exclude fan favourites (Ídolo): they are celebrated, not concerns
      // – exclude players with a solid avg rating (≥7.0): they are performing well
      const worstPlayers = playerPerformance.filter(
        (p) =>
          p.fanMoral !== "Ídolo" &&
          p.avgRating < 7.0 &&
          (p.form === "péssima" || p.form === "ruim" || p.incidents.length >= 2),
      ).slice(0, 3);

      const vaiados = playerPerformance.filter((p) => p.fanMoral === "Vaiado");
      const idolos = playerPerformance.filter((p) => p.fanMoral === "Ídolo" && p.goals + p.assists >= 8);

      if (worstPlayers.length >= 2 && auxTecnico && !notifications.find((n) => n.memberId === auxTecnico.id)) {
        const names = worstPlayers.map((p) => playerLabel(p)).join(", ");
        const seqNote = lossStreakOpponents
          ? isEn ? ` We need to look at this in the context of the recent run.` : isEs ? ` Hay que ver esto en el contexto de la racha reciente.` : ` Precisamos ver isso no contexto da sequência recente.`
          : "";
        notifications.push({
          memberId: auxTecnico.id,
          preview: isEn
            ? `We need to talk about ${names} — their performances are a concern.${seqNote}`
            : isEs
            ? `Necesitamos hablar de ${names} — su rendimiento preocupa.${seqNote}`
            : `Precisamos conversar sobre ${names} — o desempenho preocupa.${seqNote}`,
        });
      }

      if (vaiados.length >= 1 && presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `${playerLabel(vaiados[0])} is being booed by the fans. They're not happy.`
            : isEs
            ? `${playerLabel(vaiados[0])} está siendo abucheado por la afición. No están contentos.`
            : `${playerLabel(vaiados[0])} está sendo vaiado. A torcida está insatisfeita.`,
        });
      }

      if (idolos.length >= 1 && !meetingTrigger && winStreak === 0 && lossStreak >= 3 && presidente) {
        const topScorer = [...playerPerformance].sort((a, b) => (b.goals + b.assists) - (a.goals + a.assists))[0];
        if (topScorer && !notifications.find((n) => n.memberId === presidente.id)) {
          notifications.push({
            memberId: presidente.id,
            preview: isEn
              ? `${playerLabel(topScorer)} is shining but the team is struggling — do we need reinforcements?`
              : isEs
              ? `${playerLabel(topScorer)} está brillando pero el equipo va mal — ¿necesitamos refuerzos?`
              : `${playerLabel(topScorer)} está brilhando mas o time vai mal — precisamos de reforços?`,
          });
        }
      }

      const positionsUnderperforming = [
        ...new Set(
          playerPerformance
            .filter((p) => p.form === "péssima" && p.appearances >= 5)
            .map((p) => p.position),
        ),
      ].slice(0, 2);

      if (positionsUnderperforming.length > 0 && gestor && !notifications.find((n) => n.memberId === gestor.id)) {
        notifications.push({
          memberId: gestor.id,
          preview: isEn
            ? `We have gaps at ${positionsUnderperforming.join(", ")} — should I look into reinforcements?`
            : isEs
            ? `Tenemos carencias en ${positionsUnderperforming.join(", ")} — ¿busco refuerzos?`
            : `Temos lacunas em ${positionsUnderperforming.join(", ")} — devo pesquisar reforços?`,
        });
      }

      const poorStartersStrict = playerPerformance.filter(
        (p) =>
          !p.isBench &&
          (p.consecutivePoorRatings ?? 0) >= 4 &&
          p.appearances >= 4,
      );
      for (const poor of poorStartersStrict.slice(0, 1)) {
        const substitute = playerPerformance.find(
          (p) =>
            p.name !== poor.name &&
            p.position === poor.position &&
            (p.form === "boa" || p.form === "ótima") &&
            p.isBench,
        );
        if (auxTecnico && !notifications.find((n) => n.memberId === auxTecnico.id)) {
          const subNote = substitute
            ? isEn ? ` ${playerLabel(substitute)} is in good form and could step in.` : isEs ? ` ${playerLabel(substitute)} está en buena forma y podría entrar.` : ` ${playerLabel(substitute)} está bem e pode assumir a vaga.`
            : "";
          notifications.push({
            memberId: auxTecnico.id,
            preview: isEn
              ? `${playerLabel(poor)} has had ${poor.consecutivePoorRatings} straight poor performances as a starter.${subNote}`
              : isEs
              ? `${playerLabel(poor)} lleva ${poor.consecutivePoorRatings} partidos seguidos rindiendo mal como titular.${subNote}`
              : `${playerLabel(poor)} leva ${poor.consecutivePoorRatings} jogos seguidos em baixo rendimento como titular.${subNote}`,
          });
        }
      }

      const starOnBench = playerPerformance.filter(
        (p) =>
          p.isBench &&
          (p.benchRatio ?? 0) >= 0.85 &&
          p.appearances >= 3 &&
          ((p.overall ?? 0) >= 80 || p.goals + p.assists >= 8),
      );
      for (const star of starOnBench.slice(0, 1)) {
        const member = presidente ?? auxTecnico;
        if (member && !notifications.find((n) => n.memberId === member.id)) {
          const starLabel = isEn
            ? (p: typeof star) => (p.overall ?? 0) >= 80 ? `squad star` : `one of the best in the squad`
            : isEs
            ? (p: typeof star) => (p.overall ?? 0) >= 80 ? `estrella de la plantilla` : `uno de los mejores de la plantilla`
            : (p: typeof star) => (p.overall ?? 0) >= 80 ? `estrela do elenco` : `um dos melhores do elenco`;
          notifications.push({
            memberId: member.id,
            preview: isEn
              ? `${playerLabel(star)} (${starLabel(star)}) is almost always on the bench — why isn't a player like this starting?`
              : isEs
              ? `${playerLabel(star)} (${starLabel(star)}) está casi siempre en el banquillo — ¿por qué un jugador así no es titular?`
              : `${playerLabel(star)} (${starLabel(star)}) está quase sempre no banco — por que um jogador assim não é titular?`,
          });
        }
      }

      const highOverallPoorFormStrict = playerPerformance.filter(
        (p) =>
          !p.isBench &&
          (p.overall ?? 0) >= 80 &&
          (p.consecutivePoorRatings ?? 0) >= 4 &&
          p.appearances >= 4,
      );
      for (const star of highOverallPoorFormStrict.slice(0, 1)) {
        const member = presidente ?? auxTecnico;
        if (member && !notifications.find((n) => n.memberId === member.id)) {
          notifications.push({
            memberId: member.id,
            preview: isEn
              ? `${playerLabel(star)}, a squad star, has had ${star.consecutivePoorRatings} straight poor games as a starter — the fans are running out of patience.`
              : isEs
              ? `${playerLabel(star)}, estrella de la plantilla, lleva ${star.consecutivePoorRatings} partidos seguidos mal como titular — la afición está perdiendo la paciencia.`
              : `${playerLabel(star)}, estrela do elenco, vai mal há ${star.consecutivePoorRatings} jogos seguidos como titular — a torcida está impaciente.`,
          });
        }
      }

      const vaidoMantidoTitular = playerPerformance.filter(
        (p) =>
          p.fanMoral === "Vaiado" &&
          !p.isBench &&
          p.appearances >= 3,
      );
      for (const v of vaidoMantidoTitular.slice(0, 1)) {
        const member = presidente ?? auxTecnico;
        if (member && !notifications.find((n) => n.memberId === member.id)) {
          notifications.push({
            memberId: member.id,
            preview: isEn
              ? `${playerLabel(v)} is being booed but keeps starting. After ${v.appearances} games the situation hasn't changed.`
              : isEs
              ? `${playerLabel(v)} es abucheado por la afición pero sigue siendo titular. En ${v.appearances} partidos la situación no ha cambiado.`
              : `${playerLabel(v)} é vaiado pela torcida mas segue sendo titular. Em ${v.appearances} jogos a situação não mudou.`,
          });
        }
      }

      const promessas = playerPerformance.filter(
        (p) =>
          (p.age ?? 99) <= 21 &&
          p.avgRating >= 7.0 &&
          p.isBench &&
          (p.benchRatio ?? 0) >= 0.75 &&
          p.appearances >= 5,
      );
      for (const prom of promessas.slice(0, 1)) {
        const member = auxTecnico ?? presidente;
        if (member && !notifications.find((n) => n.memberId === member.id)) {
          notifications.push({
            memberId: member.id,
            preview: isEn
              ? `${playerLabel(prom)} has ${prom.appearances} games with a ${prom.avgRating} avg but spends almost all the time on the bench — this u21 prospect could be wasted.`
              : isEs
              ? `${playerLabel(prom)} tiene ${prom.appearances} partidos con media ${prom.avgRating} pero pasa casi todo el tiempo en el banquillo — esta joven promesa sub-21 podría perderse.`
              : `${playerLabel(prom)} tem ${prom.appearances} jogos com média ${prom.avgRating} mas passa quase tudo no banco — é uma promessa sub-21 que pode se perder.`,
          });
        }
      }
    }
  }

  if (hasNewMatch && context.projeto && leaguePos) {
    const projetoLower = context.projeto.toLowerCase();
    const isTitleProject = /título|campeão|campeon|ganhar.*campe|primeiro lugar|title|champion/i.test(projetoLower);
    const isPromotionProject = /acesso|promoção|promoçao|subir|primeira divisão|promotion|promoted/i.test(projetoLower);
    const isSurvivalProject = /rebaixar|rebaixamento|permanecer|evitar.*rebaixamento|não cair|relegation|survive/i.test(projetoLower);

    const totalGames = leaguePos.wins + leaguePos.draws + leaguePos.losses;
    const relegZone = leaguePos.totalTeams - 3;
    const isInRelZone = leaguePos.position >= relegZone;

    if (isTitleProject && totalGames >= 10 && leaguePos.position > 5 && leaguePos.losses >= 7) {
      if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `${leaguePos.position}th place with ${leaguePos.losses} defeats in ${totalGames} games — the title race looks seriously in doubt.`
            : isEs
            ? `${leaguePos.position}º lugar con ${leaguePos.losses} derrotas en ${totalGames} partidos — la lucha por el título está seriamente comprometida.`
            : `${leaguePos.position}º lugar com ${leaguePos.losses} derrotas em ${totalGames} jogos — a disputa pelo título está seriamente comprometida.`,
        });
      }
    } else if (isPromotionProject && totalGames >= 8 && leaguePos.position > 8 && lossStreak >= 3) {
      if (presidente && !notifications.find((n) => n.memberId === presidente.id)) {
        notifications.push({
          memberId: presidente.id,
          preview: isEn
            ? `${leaguePos.position}th place and ${lossStreak} losses in a row — promotion is slipping away. We need a reaction.`
            : isEs
            ? `${leaguePos.position}º lugar y ${lossStreak} derrotas seguidas — el ascenso se escapa. Necesitamos una reacción.`
            : `${leaguePos.position}º lugar e ${lossStreak} derrotas seguidas — o acesso está escorregando. Precisamos de uma reação.`,
        });
      }
    }

    if (isSurvivalProject && isInRelZone && (lossStreak >= 3 || leaguePos.losses >= 10) && !meetingTrigger) {
      meetingTrigger = {
        reason: isEn
          ? `${leaguePos.position}th place — relegation zone with ${leaguePos.losses} defeats. Survival objective is seriously at risk!`
          : isEs
          ? `${leaguePos.position}º lugar — zona de descenso con ${leaguePos.losses} derrotas. ¡El objetivo de permanencia está seriamente en riesgo!`
          : `${leaguePos.position}º lugar — zona de rebaixamento com ${leaguePos.losses} derrotas. O objetivo de permanência está seriamente em risco!`,
        severity: "high",
      };
    }
  }

  if (context.transferBudget && context.remainingTransferBudget !== undefined) {
    const pct = ((context.transferBudget - context.remainingTransferBudget) / context.transferBudget) * 100;
    if (pct >= 90 && gestor && !notifications.find((n) => n.memberId === gestor.id)) {
      notifications.push({
        memberId: gestor.id,
        preview: context.remainingTransferBudget < 0
          ? (isEn ? "We've exceeded the transfer budget! We need to talk urgently." : isEs ? "¡Hemos superado el presupuesto de traspasos! Necesitamos hablar urgentemente." : "Ultrapassamos o orçamento de transferências! Precisamos conversar urgente.")
          : (isEn ? `We've used ${Math.round(pct)}% of the budget. Very little room for more signings.` : isEs ? `Hemos usado el ${Math.round(pct)}% del presupuesto. Muy poco margen para más fichajes.` : `Já usamos ${Math.round(pct)}% do orçamento. Temos margem mínima para mais reforços.`),
      });
    }
    if (context.remainingTransferBudget < 0 && !meetingTrigger && presidente) {
      meetingTrigger = {
        reason: isEn
          ? "Transfer budget exceeded — critical financial situation"
          : isEs
          ? "Presupuesto de traspasos superado — situación financiera crítica"
          : "Orçamento de transferências excedido — situação financeira crítica",
        severity: "high",
      };
    }
  }

  if (context.salaryBudget && context.currentWageBill !== undefined) {
    const wagePct = (context.currentWageBill / context.salaryBudget) * 100;
    if (context.wageRoom !== undefined && context.wageRoom < 0) {
      if (gestor && !notifications.find((n) => n.memberId === gestor.id)) {
        notifications.push({
          memberId: gestor.id,
          preview: isEn
            ? "The wage bill has exceeded the club's limit. We need to act!"
            : isEs
            ? "La masa salarial ha superado el límite del club. ¡Hay que actuar!"
            : "A folha salarial excedeu o limite do clube. Precisamos agir!",
        });
      }
    } else if (wagePct >= 85 && gestor && !notifications.find((n) => n.memberId === gestor.id)) {
      notifications.push({
        memberId: gestor.id,
        preview: isEn
          ? `Wage bill at ${Math.round(wagePct)}% of capacity — very little room for new contracts.`
          : isEs
          ? `Masa salarial al ${Math.round(wagePct)}% de la capacidad — poco margen para nuevos contratos.`
          : `Folha salarial em ${Math.round(wagePct)}% da capacidade — pouca margem para novos contratos.`,
      });
    }
  }

  const unique = notifications.filter(
    (n, i, arr) => arr.findIndex((x) => x.memberId === n.memberId) === i,
  );

  res.json({ notifications: unique, meetingTrigger });
});

/**
 * Four names this club could actually sign for a position.
 *
 * Same request and response as before, so the panel in the boardroom needs no
 * change — but the names no longer come from the model. They come from the
 * player database through `assembleShortlist`, and the model is left with the
 * one job it is good at: saying why each one fits this club. A suggestion it
 * cannot tie back to the list is dropped.
 */
router.post("/diretoria/suggest-transfer", requireAuth, async (req: AuthRequest, res) => {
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

  const { context, position, currentSquad, estimatedBudget, lang: transferLang } = req.body as {
    context: ClubContext;
    position: string;
    currentSquad: Array<{ name: string; position: string }>;
    estimatedBudget?: string;
    lang?: string;
  };

  if (!position?.trim()) {
    res.status(400).json({ error: "position é obrigatório" });
    return;
  }

  const market = await assembleShortlist({
    context,
    positionText: position,
    squadNames: (currentSquad ?? []).map((p) => p.name),
    perProfile: 2,
  });

  if (!market.group) {
    res.json({
      suggestions: [],
      note: "Não reconheci a posição. Diga goleiro, defensor, meio-campista ou atacante.",
    });
    return;
  }
  if (market.failed) {
    res.status(503).json({ error: "Banco de jogadores indisponível", code: "MARKET_UNAVAILABLE" });
    return;
  }
  if (market.list.length === 0) {
    res.json({
      suggestions: [],
      note: "Nenhum jogador do banco se encaixa no nível e no orçamento do clube para essa posição.",
    });
    return;
  }

  // The typed budget, when there is one, is a limit the shortlist could not see:
  // it arrives as free text ("uns 2 milhões"), so it is given to the model as a
  // reason to prefer the cheaper names rather than parsed into a filter.
  const budgetNote = estimatedBudget?.trim()
    ? `\nO treinador falou em um orçamento de "${estimatedBudget.trim()}" — prefira as opções que cabem nisso e diga abertamente se alguma não cabe.`
    : "";

  const langInstruction = transferLang === "en"
    ? "\n\nCRITICAL: write every 'reasoning' field entirely in English. Player names, clubs and leagues stay exactly as given."
    : transferLang === "es"
    ? "\n\nCRÍTICO: escribe cada campo 'reasoning' completamente en español. Los nombres de jugadores, clubes y ligas se mantienen exactamente como se te dieron."
    : "";

  const systemPrompt = "Você é um diretor de futebol experiente. Você NÃO escolhe nomes: " +
    "eles já vieram do banco de dados do clube. Seu trabalho é explicar, em uma frase por jogador, " +
    "por que cada um se encaixa neste clube." + langInstruction;

  const userPrompt = `${buildSituationLines(context)}
${buildShortlistBlock(market.list)}${market.bandNote}${budgetNote}

Escolha até 4 jogadores DA LISTA acima para a posição de ${position} e explique cada escolha.

Responda APENAS com JSON puro (sem markdown):
{
  "picks": [
    { "index": <número exato da lista>, "name": "<nome exato da lista>", "reasoning": "<uma frase sobre o encaixe no clube>" }
  ]
}`;

  try {
    const raw = await callDiretoriaWithPlan(plan, systemPrompt, userPrompt, 1024);
    const jsonStr = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const parsed = JSON.parse(jsonStr) as {
      picks?: Array<{ index?: number; name?: string; reasoning?: string }>;
    };
    const picks = parsed.picks ?? [];

    // Resolved against the list, then paired back up with the reasoning by the
    // same key. Anything the model invented has already been dropped.
    const resolved = resolvePicks(market.list, picks);
    const reasonFor = new Map<number, string>();
    for (const pick of picks) {
      const one = resolvePicks(market.list, [pick])[0];
      if (one && pick.reasoning) reasonFor.set(one.sofifaId, pick.reasoning);
    }

    const suggestions = resolved.map((p) => ({
      name: p.name,
      position: p.positions,
      // The player table holds no ages, and an invented one would read as fact.
      age: null,
      currentClub: p.clubName,
      nationality: p.nationality,
      estimatedFee: p.valueEur == null
        ? "valor não informado"
        : p.valueEur >= 1_000_000
          ? `€${(p.valueEur / 1_000_000).toFixed(1)}M`
          : `€${Math.round(p.valueEur / 1_000)}k`,
      overall: p.overall,
      potential: p.potential,
      league: p.leagueName,
      profile: p.profile,
      reasoning: reasonFor.get(p.sofifaId) ?? "",
    }));

    res.json({ suggestions });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao sugerir reforços", details: msg });
  }
});

router.post("/generate-projeto", requireAuth, async (req: AuthRequest, res) => {
  if (req.demo && checkDemoRateLimit(`demo-ai:${req.user!.id}`)) {
    res.status(403).json({ error: "Limite da demo atingido (3 chamadas IA/hora)", code: "DEMO_LIMIT_REACHED" });
    return;
  }
  const plan = req.user!.plan;

  const { clubName, clubLeague, clubCountry, clubDescription, clubTitles, lang: projetoLang } = req.body as {
    clubName: string;
    clubLeague?: string;
    clubCountry?: string;
    clubDescription?: string;
    clubTitles?: Array<{ name: string; count: number }>;
    lang?: string;
  };

  if (!clubName?.trim()) {
    res.status(400).json({ error: "clubName é obrigatório" });
    return;
  }

  const totalTitles = (clubTitles ?? []).reduce((sum, t) => sum + t.count, 0);
  const hasChampions = (clubTitles ?? []).some(t => /champions|liga dos campe|european cup/i.test(t.name) && t.count > 0);
  const leagueTitles = (clubTitles ?? []).find(t => /premier|la liga|bundesliga|serie a|ligue 1|brasileiro|primeira liga/i.test(t.name))?.count ?? 0;
  const titlesStr = clubTitles?.length
    ? clubTitles.map((t) => `${t.name} (×${t.count})`).join(", ")
    : "nenhum título expressivo";

  // Derive prestige from known data
  const isHistoricElite = totalTitles >= 10 || leagueTitles >= 5 || hasChampions;
  const isEstablishedMid = totalTitles >= 2 || leagueTitles >= 1;

  let prestigeContext: string;
  if (isHistoricElite) {
    prestigeContext = `CLUBE DE ELITE HISTÓRICA — tem ${totalTitles} títulos no total${hasChampions ? ", incluindo Liga dos Campeões" : ""}. Espera-se vencer o campeonato nacional e disputar títulos europeus regularmente. NUNCA sugira objetivos de permanência ou reconstrução básica para este clube.`;
  } else if (isEstablishedMid) {
    prestigeContext = `CLUBE ESTABELECIDO — tem alguns títulos (${titlesStr}). Objetivos realistas: terminar entre os primeiros, ganhar uma Copa nacional, classificar para Europa.`;
  } else {
    prestigeContext = `CLUBE MENOR OU SEM HISTÓRICO DE TÍTULOS — objetivos modestos: manter categoria, crescer com jovens, eventual conquista de copa regional.`;
  }

  const projetoLangNote = projetoLang === "en"
    ? "\n\nCRITICAL: Write the project text entirely in English. Use English equivalents of the example phrases (e.g. 'Our goal is...', 'We want...', 'The mission of ${clubName} is...'). Do NOT write in Portuguese."
    : "";

  const userPrompt = `Você é um especialista em futebol com profundo conhecimento do futebol mundial atual e histórico.

Use seu conhecimento sobre o ${clubName} para criar um projeto de carreira coerente com a GRANDEZA REAL do clube.

Liga: ${clubLeague ?? "não informada"}${clubCountry ? ` (${clubCountry})` : ""}
Títulos históricos: ${titlesStr}
Avaliação de prestígio: ${prestigeContext}
${clubDescription ? `Contexto atual: ${clubDescription}` : ""}

REGRAS OBRIGATÓRIAS baseadas no prestígio:
- Clube de elite histórica (Arsenal, Real Madrid, Barcelona, Bayern, Liverpool, etc.): projeto deve exigir título nacional e/ou Champions na primeira janela de 3-4 temporadas. NÃO use "permanência", "estabilidade" ou "reconstrução básica".
- Clube médio com alguns títulos: objetivos moderados — top 6, vencer uma Copa, classificar para Europa.
- Clube pequeno ou em divisão inferior: objetivos de subir de divisão, consolidar, desenvolver jovens.
- Se o clube está em uma divisão abaixo do esperado para seu histórico: foco em promoção imediata + reerguer o clube.

Escreva 1 a 2 frases em ${projetoLang === "en" ? "inglês" : "português brasileiro"}, primeira pessoa do plural (perspectiva do CLUBE — use "our", "we want", "we plan" if English), concisas e específicas para o ${clubName}.
O texto deve soar como se fosse a diretoria/clube apresentando o projeto ao técnico, não o técnico falando de si mesmo.
Responda APENAS com o texto do projeto, sem JSON, sem aspas.${projetoLangNote}`;

  const systemPromptProjeto = `Você é especialista em futebol mundial. Conhece profundamente o nível de cada clube. Para clubes históricos e de elite (Arsenal, Real Madrid, Barcelona, Bayern, Liverpool, Juventus, PSG, etc.), SEMPRE gere objetivos ambiciosos de conquistas de títulos — nunca de permanência ou sobrevivência. Responda apenas com o texto do projeto, sem formatação.${projetoLang === "en" ? " CRITICAL: write in English only." : ""}`;

  try {
    const projeto = (await callDiretoriaWithPlan(plan, systemPromptProjeto, userPrompt, 180)).trim();
    res.json({ projeto });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar projeto", details: msg });
  }
});

router.post("/club-info", requireAuth, async (req: AuthRequest, res) => {
  const plan = req.user!.plan;

  const { clubId, clubName, clubLeague, clubCountry, lang: clubInfoLang } = req.body as {
    clubId?: number;
    clubName: string;
    clubLeague?: string;
    clubCountry?: string;
    lang?: string;
  };

  if (!clubName?.trim()) {
    res.status(400).json({ error: "clubName é obrigatório" });
    return;
  }

  const lang = clubInfoLang === "en" ? "en" : "pt";
  // Custom clubs (clubId === 0) are never cached — they don't exist in reality
  const isCustomClub = clubId === 0;
  const cacheKey = [
    clubName.trim().toLowerCase(),
    (clubLeague ?? "").trim().toLowerCase(),
    lang,
  ].join("|");

  try {
    // ── Cache hit (real clubs only) ────────────────────────────────────────
    if (!isCustomClub) {
      const [cached] = await db
        .select({ description: clubInfoCacheTable.description, titlesJson: clubInfoCacheTable.titlesJson })
        .from(clubInfoCacheTable)
        .where(eq(clubInfoCacheTable.cacheKey, cacheKey))
        .limit(1);

      if (cached) {
        let titles: Array<{ name: string; count: number }> = [];
        try { titles = JSON.parse(cached.titlesJson); } catch {}
        res.json({ description: cached.description, titles });
        return;
      }
    }

    // ── Cache miss — call AI ───────────────────────────────────────────────
    const clubInfoDescLang = lang === "en"
      ? "English. Mention city of origin, founding year and identity."
      : lang === "es"
      ? "español. Menciona ciudad de origen, año de fundación e identidad."
      : "português brasileiro. Mencione cidade de origem, fundação e identidade.";
    const clubInfoTitleLang = lang === "en"
      ? `Use English names where common (e.g. "Champions League", "FA Cup")`
      : lang === "es"
      ? `Usa nombres en español cuando sea posible (ej: "Champions League", "Copa del Rey")`
      : `Use nomes em português quando possível (ex: "Liga dos Campeões", "Copa da FA")`;

    const userPrompt = `Forneça informações sobre o clube: ${clubName}${clubLeague ? ` (${clubLeague})` : ""}${clubCountry ? `, ${clubCountry}` : ""}.

Responda APENAS com JSON válido (sem markdown) no formato:
{
  "description": "Breve resumo factual do clube em 2-3 frases em ${clubInfoDescLang}",
  "titles": [
    { "name": "Nome da Competição", "count": 0 }
  ]
}

REGRAS:
- Em titles, inclua APENAS competições com count >= 1 (títulos efetivamente conquistados)
- ${clubInfoTitleLang}
- Seja factual e preciso — se não souber com certeza, omita
- description: 2-3 frases curtas e informativas`;

    const systemPromptClubInfo = `Você é especialista em futebol mundial. Responda SOMENTE com JSON válido, sem markdown.${lang === "en" ? " CRITICAL: write the description field in English only." : lang === "es" ? " CRÍTICO: escribe el campo description solo en español." : ""}`;

    const raw = await callDiretoriaWithPlan(plan, systemPromptClubInfo, userPrompt, 400);
    const jsonStr = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();

    const data = JSON.parse(jsonStr) as {
      description?: string;
      titles?: Array<{ name: string; count: number }>;
    };

    const description = data.description ?? "";
    const titles = Array.isArray(data.titles) ? data.titles.filter((t) => t.count >= 1) : [];

    // ── Persist to cache for real clubs ───────────────────────────────────
    if (!isCustomClub) {
      try {
        await db.insert(clubInfoCacheTable).values({
          cacheKey,
          description,
          titlesJson: JSON.stringify(titles),
          createdAt: Date.now(),
        }).onConflictDoNothing();
      } catch {
        // Non-fatal — cache write failure does not affect the response
      }
    }

    res.json({ description, titles });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar info do clube", details: msg });
  }
});

export default router;
