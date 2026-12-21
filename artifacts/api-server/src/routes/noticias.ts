import { Router } from "express";
import { buildCompetitionsLine, type CompetitionStatusPayload } from "../lib/competitionContext";
import OpenAI from "openai";
import { openai as defaultOpenai } from "@workspace/integrations-openai-ai-server";
import { callNewsCompletion, callNewsWithPlan } from "../lib/aiProvider";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getPlanLimits, getEffectiveManagerLimits, getTodayDateString } from "../lib/planLimits";
import { buildFanNamingRule } from "../lib/fanRegion";
import { checkDemoRateLimit } from "../lib/demoRateLimit";
import { sendAiLimitReachedEmail } from "../lib/emailClient";

const router = Router();

interface RecentPostSummary {
  title?: string;
  category: string;
  headline: string;
}

interface CustomPortalPayload {
  id: string;
  name: string;
  description: string;
  tone: string;
}

interface ClubTitle {
  name: string;
  count: number;
}

interface GenerateNoticiaBody {
  description: string;
  clubName: string;
  season?: string;
  source?: string;
  category?: string;
  playersContext?: string;
  squadOvrContext?: string;
  teamFormContext?: string;
  startingXIContext?: string;
  historicalContext?: string;
  recentPostsContext?: RecentPostSummary[];
  customPortal?: CustomPortalPayload;
  clubLeague?: string;
  clubTitles?: ClubTitle[];
  clubDescription?: string;
  projeto?: string;
  isClassico?: boolean;
  rivalName?: string;
  /** The club's rivals this season, as the user set them. */
  rivals?: string[];
  /** The career's game. PES rates matches on its own, tighter scale. */
  game?: "pes" | "eafc";
  fanMoodScore?: number;
  fanMoodLabel?: string;
  matchPlayerContext?: string;
  attachedMatchContext?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  squadRoster?: string[];
  backstory?: string;
  lang?: string;
  fanMoodTrend?: string;
  recentCommentsContext?: Array<{ postTitle: string; comment: string; username: string }>;
  fanPersonas?: Array<{ username: string; displayName: string; personality: string; trait: string; recentComment?: string; recentPostTitle?: string }>;
  clubRecordsContext?: string;
  loanContext?: string;
  playerHistoryContext?: string;
}

function langInstruction(lang?: string): string {
  if (lang === "en") return `\n\nCRITICAL LANGUAGE INSTRUCTION — ABSOLUTE PRIORITY: You MUST write EVERYTHING in English. This includes the title, the caption/content, ALL comments, ALL replies, and ALL displayNames. Use English football vocabulary and natural English phrasing throughout. Do NOT write a single word in Portuguese. Keep JSON keys and internal tags exactly as shown.`;
  if (lang === "es") return `\n\nINSTRUCCIÓN DE IDIOMA CRÍTICA — PRIORIDAD ABSOLUTA: DEBES escribir TODO en español. Esto incluye el título, el contenido, TODOS los comentarios, TODAS las respuestas y TODOS los displayNames. Usa vocabulario futbolístico en español y frases naturales en español. No escribas ni una sola palabra en portugués ni en inglés. Mantén las claves JSON y las etiquetas internas exactamente como se muestran.`;
  return "";
}

function isEnglish(lang?: string): boolean {
  return lang === "en";
}

function isSpanish(lang?: string): boolean {
  return lang === "es";
}

function leagueTierLabel(league: string): string {
  const l = league.toLowerCase();
  if (
    l.includes("série b") || l.includes("serie b") || l.includes("segunda") ||
    (l.includes("championship") && !l.includes("champions"))
  ) return "segunda divisão";
  if (
    l.includes("série c") || l.includes("serie c") || l.includes("terceira") ||
    l.includes("league one")
  ) return "terceira divisão";
  if (
    l.includes("série d") || l.includes("serie d") || l.includes("quarta") ||
    l.includes("league two")
  ) return "quarta divisão";
  return "primeira divisão";
}


/**
 * Hard whitelist of squad players.
 *
 * The performance context only lists players who already have appearances, so
 * the model saw a partial squad and filled the gaps from real-world knowledge
 * — an injury report named "Bruno Méndez", a real Internacional player who was
 * never in this save. The full roster is now sent as a closed list.
 */
function buildSquadRosterSection(clubName: string, squadRoster?: string[]): string {
  if (!squadRoster || squadRoster.length === 0) return "";
  const names = squadRoster.filter((n) => n?.trim()).map((n) => n.trim());
  if (names.length === 0) return "";
  return `\n\nELENCO DO ${clubName.toUpperCase()} — LISTA FECHADA (${names.length} jogadores):\n${names.join(", ")}

REGRA ABSOLUTA — NUNCA INVENTE JOGADORES:
- Ao citar um jogador do ${clubName}, use EXCLUSIVAMENTE um nome da lista acima, escrito exatamente como aparece nela.
- É PROIBIDO apresentar qualquer outro nome como jogador do clube, mesmo que você conheça esse jogador do futebol real. Jogadores reais que você associa a este clube NÃO existem nesta carreira a menos que estejam na lista.
- Se nenhum jogador da lista servir para o que você quer dizer, escreva sem citar nomes.
- Esta regra vale para o título, o texto, os comentários e as respostas.`;
}

function buildClubPrestigeSection(
  clubName: string,
  clubLeague?: string,
  clubTitles?: ClubTitle[],
  clubDescription?: string,
  projeto?: string,
  currentCompetitions?: string[],
  backstory?: string,
  competitionsStatus?: CompetitionStatusPayload[],
): string {
  if (!clubLeague && !clubTitles?.length && !projeto && !clubDescription && !currentCompetitions?.length && !backstory) return "";

  const mainLeagueFromCompetitions = currentCompetitions && currentCompetitions.length > 0 ? currentCompetitions[0] : null;
  const league = mainLeagueFromCompetitions ?? clubLeague ?? "";
  const tier = league ? leagueTierLabel(league) : "";

  const totalTitles = (clubTitles ?? []).reduce((s, t) => s + t.count, 0);
  const hasSignificantTitles = (clubTitles ?? []).some((t) => t.count >= 3);
  const hasManyTitles = totalTitles >= 10;

  const titlesStr =
    clubTitles && clubTitles.length > 0
      ? clubTitles.map((t) => `${t.name} (${t.count}x)`).join(", ")
      : "(sem títulos expressivos registrados)";

  let expectation: string;
  if (hasManyTitles) {
    expectation =
      "Para este clube, ganhar títulos é OBRIGAÇÃO. Resultados medianos são tratados como fracasso — a torcida exige excelência e a imprensa cobra duramente. Qualquer posição abaixo do topo é motivo de crise.";
  } else if (hasSignificantTitles) {
    expectation =
      "Este clube tem história e tradição. Bons resultados são celebrados, mas a exigência é alta — terminar longe dos títulos gera frustração real nos torcedores.";
  } else {
    expectation =
      "Este é um clube de menor porte histórico. Cada conquista acima do esperado é motivo de GRANDE celebração — entrar no top 5, conquistar um título ou ir longe em copas são feitos históricos para a torcida.";
  }

  let section = `\n\nCONTEXTO DE PRESTÍGIO DO CLUBE — use para calibrar o tom da notícia. O peso de um resultado é completamente diferente dependendo do tamanho do clube:`;
  section += `\nClube: ${clubName}`;
  if (league) section += ` | Liga: ${league}${tier ? ` (${tier})` : ""}`;
  section += `\nTítulos históricos: ${titlesStr}`;
  section += buildCompetitionsLine(currentCompetitions, competitionsStatus);
  if (clubDescription?.trim()) {
    section += `\nIdentidade: ${clubDescription.trim().slice(0, 200)}`;
  }
  if (projeto?.trim()) {
    section += `\nProjeto desta temporada: "${projeto.trim()}"`;
  }
  if (backstory?.trim()) {
    section += `\nHistórico da carreira (contexto narrativo — use para enriquecer o tom das notícias): "${backstory.trim().slice(0, 900)}"`;
  }
  section += `\nExpectativa: ${expectation}`;
  section += `\nREGRA: Ao escrever legenda e comentários, ajuste o tom conforme o porte do clube. Watford no top 5 = conquista histórica. Barcelona no top 5 = vergonha. Calibre celebrações, cobranças e reações da torcida de acordo.`;

  return section;
}

const TONE_PROMPTS: Record<string, string> = {
  humoristico:  "Tom HUMORÍSTICO — use humor, memes, piadas, trocadilhos e emojis engraçados. Os comentários devem ser engraçados e bem-humorados, com zoações e memes. Pode xingar jogador com bom humor.",
  apaixonado:   "Tom APAIXONADO — escrita emocional, dramática, cheia de amor pelo clube. Defende os jogadores, mas cobra quando necessário. Comentários com muita paixão e sentimento.",
  critico:      "Tom CRÍTICO/CORNETEIRO — questiona decisões, cobra resultados, aponta falhas. Não poupa ninguém, nem a comissão técnica. Comentários exigentes e impacientes. Pode xingar jogador.",
  ironico:      "Tom IRÔNICO/SARCÁSTICO — usa sarcasmo e ironia na escrita. Faz insinuações inteligentes, sorri debochado de situações. Comentários afiados e espirituosos.",
  jornalistico: "Tom JORNALÍSTICO — reportagem elaborada com contexto histórico, números e análise. Escrita profissional mas acessível. Comentários mais analíticos e debatedores.",
  serio:        "Tom SÉRIO/OBJETIVO — cobertura factual e direta ao ponto. Sem exageros, sem drama. Comentários racionais e equilibrados.",
  agressivo:    "Tom AGRESSIVO/SEM FILTRO — escreve como um torcedor raivoso e sem censura. Quando o time vai mal: xinga jogador, técnico, diretoria sem cerimônia, usa palavrões naturalmente (porra, merda, filho da puta, etc.), grita no texto. Quando vai bem: euforia total, celebração explosiva, xingamento de alegria. O tom varia com a situação do time mas NUNCA é robótico ou polido — é humano, cru e autêntico. Comentários igualmente sem filtro.",
};

function getClient(userKey?: string): { client: OpenAI; usingUserKey: boolean } {
  if (userKey && userKey.trim().startsWith("sk-")) {
    return { client: new OpenAI({ apiKey: userKey.trim() }), usingUserKey: true };
  }
  return { client: defaultOpenai as unknown as OpenAI, usingUserKey: false };
}

function buildFanMoodSection(clubName: string, fanMoodLabel: string, fanMoodScore: number): string {
  let section = `\n\nHUMOR DA TORCIDA — CONTEXTO EMOCIONAL (OBRIGATÓRIO APLICAR NOS COMENTÁRIOS):`;
  section += `\nEstado atual da torcida do ${clubName}: ${fanMoodLabel} (${fanMoodScore}/100).`;

  if (fanMoodScore < 20) {
    section += `\n\nTORCIDA REVOLTADA — REGRAS OBRIGATÓRIAS PARA OS COMENTÁRIOS:`;
    section += `\n- PROPORÇÃO: em resultado ruim, 60-70% dos comentários devem ser negativos, de cobrança ou frustração; em vitória, reduza a intensidade e misture alívio com ressalvas.`;
    section += `\n- CORNETAS OBRIGATÓRIAS: jogadores marcados como DECEPÇÃO ou ABAIXO DO ESPERADO devem receber cobrança explícita, mas com base no jogo: "não dá pra passar pano", "tem que render mais", "acabou a paciência", "hoje comprometeu", "precisa ir pro banco".`;
    section += `\n- Inclua alguns comentários pedindo mudanças no técnico, diretoria ou elenco, mas não transforme todos os comentários no mesmo tipo de protesto.`;
    section += `\n- Vitórias são comemoradas de forma morna, sempre com ressalvas: "ganhou mas jogou horrível", "ganhou por sorte", "assim não dá pra ir longe".`;
    section += `\n- Mesmo boas atuações individuais podem receber comentários mistos, mas preserve reconhecimento real quando alguém foi bem.`;
  } else if (fanMoodScore < 40) {
    section += `\n\nTORCIDA INSATISFEITA — REGRAS OBRIGATÓRIAS PARA OS COMENTÁRIOS:`;
    section += `\n- PROPORÇÃO: em resultado ruim, cerca de metade dos comentários deve expressar insatisfação, cobrança, sarcasmo ou ceticismo. A outra metade pode misturar análise, zoeira, preocupação e reconhecimento pontual.`;
    section += `\n- CORNETAS: jogadores com atuação marcada como DECEPÇÃO ou ABAIXO DO ESPERADO devem ser cobrados com clareza — "hoje ele se escondeu", "não dá pra passar pano", "tem que render mais", "tá devendo", "atuação muito abaixo".`;
    section += `\n- Crie algumas críticas diretas ao coletivo, ao técnico e ao sistema defensivo quando o time sofrer gols em sequência, levar 3+ gols, perder para adversário controlável ou apagar no segundo tempo.`;
    section += `\n- Inclua 1 ou 2 comentários mais bravos, usando expressões naturais como "tô puto", "vergonha", "não aguento mais", "isso é inadmissível" ou "parece pelada", mas sem exagerar a ponto de todos soarem iguais.`;
    section += `\n- Vitórias são comemoradas, mas rapidamente aparecem comentários lembrando problemas: "ganhou mas o time ainda tem muito a melhorar", "feliz mas preocupado".`;
    section += `\n- Derrotas geram reação mais intensa que o normal, com cobrança nominal de quem foi mal, mas ainda deve haver variedade de vozes.`;
  } else if (fanMoodScore < 60) {
    section += `\n\nTORCIDA NEUTRA — REGRAS PARA OS COMENTÁRIOS:`;
    section += `\n- Proporção equilibrada: reage de forma proporcional ao resultado.`;
    section += `\n- Jogadores com atuação ruim recebem cobranças normais, sem exagero; boas atuações recebem reconhecimento natural.`;
    section += `\n- Tom realista e sem extremos — a torcida torce mas sem histeria nem revolta.`;
  } else if (fanMoodScore < 80) {
    section += `\n\nTORCIDA ANIMADA — REGRAS OBRIGATÓRIAS PARA OS COMENTÁRIOS:`;
    section += `\n- PROPORÇÃO: pelo menos 60% dos comentários devem ser positivos, celebrando o time ou jogadores.`;
    section += `\n- CELEBRAÇÕES: qualquer jogador marcado como SURPRESA POSITIVA ou com atuação de alto nível deve ser EXPLICITAMENTE celebrado — "que jogador!", "esse cara é demais", "tô apaixonado por esse time".`;
    section += `\n- Vitórias geram comentários entusiasmados e otimistas sobre o futuro: "esse time vai longe", "que fase boa".`;
    section += `\n- Pequenos erros são tolerados — "não foi perfeito mas tô feliz", a vibe positiva domina.`;
    section += `\n- Inclua pelo menos 1-2 comentários de euforia específica sobre o jogador ou momento mais marcante da partida.`;
  } else {
    section += `\n\nTORCIDA EUFÓRICA — REGRAS OBRIGATÓRIAS PARA OS COMENTÁRIOS:`;
    section += `\n- PROPORÇÃO: pelo menos 70-80% dos comentários devem ser de euforia, celebração e orgulho.`;
    section += `\n- OVAÇÕES OBRIGATÓRIAS: qualquer jogador com boa atuação deve ser ovacionado com intensidade máxima — "esse jogador é um fenômeno", "o melhor do Brasil nessa posição", "meu coração tá cheio".`;
    section += `\n- Comentários de amor ao clube, sensação de que este time é especial, momentos históricos sendo vividos.`;
    section += `\n- Use linguagem de euforia total: "esse time me arrepia", "tô em prantos de felicidade", "que grupo incrível", "orgulho demais".`;
    section += `\n- Até derrotas recebem um tom mais amenizado: "acredito na virada", "esse time vai se recuperar", "confio demais nesse grupo".`;
    section += `\n- Inclua pelo menos 2-3 comentários de euforia explícita que mencionem o time ou jogadores específicos.`;
  }

  section += `\n\nINTEGRAÇÃO HUMOR × ATUAÇÕES INDIVIDUAIS (regra fundamental):`;
  section += `\n- O humor da torcida AMPLIFICA as reações a atuações individuais. Com torcida revoltada/insatisfeita, DECEPÇÕES são muito mais cornetadas do que o normal — use linguagem mais dura, mais direta, mais impaciente. Com torcida animada/eufórica, SURPRESAS POSITIVAS são celebradas com muito mais intensidade — use linguagem mais efusiva, mais apaixonada.`;
  section += `\n- Se houver derrota, apagão, goleada sofrida ou sequência ruim com torcida abaixo de 40/100, não suavize todos os comentários com "pelo menos" ou "dá para melhorar". Misture críticas fortes com análises e reações moderadas para manter realismo.`;
  section += `\n- NUNCA ignore o humor ao gerar comentários — ele é o filtro emocional de toda a reação da torcida.`;

  section += `\n\nHUMOR EM POSTS SEM CONTEXTO DE PARTIDA (transferências, treinos, rumores, especulações):`;
  section += `\n- O humor da torcida contamina TODOS os posts, mesmo sem resultado de partida.`;
  if (fanMoodScore < 20) {
    section += `\n- TORCIDA REVOLTADA em post de contratação, treino ou rumor: os comentários devem transbordar impaciência acumulada — "já era hora, tá na hora de mudar muito mais coisa aqui", "enquanto isso o time continua jogando mal", "isso não resolve nada", "vem com essa conversa de reforço mas não conserta o que tá errado", "cansei desse clube". Aproveite qualquer notícia para manifestar frustração com o clube em geral.`;
  } else if (fanMoodScore < 40) {
    section += `\n- TORCIDA INSATISFEITA em post sem partida: misture ceticismo e esperança frustrada — "espero que isso mude alguma coisa", "na teoria parece bom mas vamos ver", "já vi promessa demais nesse clube", "tô na torcida mas com o pé atrás".`;
  } else if (fanMoodScore >= 80) {
    section += `\n- TORCIDA EUFÓRICA em post sem partida: qualquer novidade é recebida com empolgação máxima — "esse clube tá numa fase incrível", "que fase boa, tudo dando certo", "acredito muito nesse projeto", "o melhor momento do clube nos últimos anos".`;
  } else if (fanMoodScore >= 60) {
    section += `\n- TORCIDA ANIMADA em post sem partida: otimismo contagia os comentários — "boa notícia, tô confiante", "fase boa do clube, continuem assim", "esse reforço/treino vai ajudar muito".`;
  }

  return section;
}

function buildFanMoodTrendSection(trend: string): string {
  return `\n\nTENDÊNCIA DO HUMOR DA TORCIDA: ${trend}.\nUse esta informação para calibrar a paciência ou impaciência nos comentários — torcida em alta está mais tolerante mesmo com erros; em queda, mais corneteira mesmo em vitórias. É possível que o humor atual e a tendência se contradigam (ex: humor neutro mas em queda = torcida ficando cada vez mais pessimista — reflita isso nos comentários).`;
}

function buildRecentCommentsSection(comments: Array<{ postTitle: string; comment: string; username: string }>): string {
  if (comments.length === 0) return "";
  const lines = comments.map((c) => `  [${c.postTitle}] ${c.username}: "${c.comment}"`);
  return `\n\nMEMÓRIA DE COMENTÁRIOS RECENTES (o que torcedores disseram nas últimas notícias):\n${lines.join("\n")}\n\nUSO DA MEMÓRIA — REGRA: Ocasionalmente (não em todos os posts) crie conexões orgânicas — um torcedor lembrando do que foi dito antes, alguém sendo citado, ou uma opinião sendo contestada com base em comentário anterior. Só quando soar completamente natural. Na maioria das vezes, os comentários devem ser independentes.`;
}

function buildFanPersonasSection(personas: Array<{ username: string; displayName: string; personality: string; trait: string; recentComment?: string; recentPostTitle?: string }>): string {
  if (personas.length === 0) return "";
  const lines = personas.map((p) => {
    const recentStr = p.recentComment
      ? `\n    Último comentário deles: "${p.recentComment}" [sobre: "${p.recentPostTitle ?? "post anterior"}"]`
      : "\n    (ainda sem comentário registrado nesta carreira)";
    return `• ${p.username} (${p.displayName}) — ${p.personality}: ${p.trait}${recentStr}`;
  });
  return `\n\nTORCEDORES RECORRENTES — PERSONAS FIXAS DA TORCIDA:\nEsses torcedores aparecem regularmente nos posts. Use 2 a 4 deles nos comentários desta notícia, mantendo a personalidade consistente com quem eles são. Eles podem referenciar comentários anteriores de forma natural e orgânica.\n${lines.join("\n")}\n\nREGRA OBRIGATÓRIA: Use EXATAMENTE os usernames listados acima para esses personagens — nunca invente uma variação do username de um persona fixo. Não é obrigatório usar todos — escolha os mais relevantes para o contexto do post.`;
}

function buildClubRecordsSection(records: string): string {
  return `\n\nRECORDES HISTÓRICOS DO CLUBE NESTA CARREIRA:\n${records.trim()}\n\nUso dos recordes: torcedores podem referenciar esses marcos de forma natural — celebrar recordes sendo perseguidos, comparar desempenho atual com temporadas históricas, ou lamentar quedas de nível. Use com moderação e naturalidade — não mencione todos em todo post.`;
}

function buildPlayerHistorySection(context: string): string {
  return `\n\n━━━ HISTÓRICO INDIVIDUAL DOS JOGADORES NO CLUBE ━━━
${context.trim()}

REGRAS PARA USAR O HISTÓRICO NOS COMENTÁRIOS — OBRIGATÓRIO:
- O humor geral da torcida NÃO cancela críticas individuais. Mesmo com torcida EUFÓRICA (score ≥80), fãs DEVEM criticar jogadores com histórico ruim ou com bancada frequente.
- ÍDOLO EM DECLÍNIO: jogador que foi grande em temporadas passadas mas está mal agora → reações DIVIDIDAS: alguns lembram o passado glorioso ("esse cara nos levou ao acesso!"), outros cobram o presente com dureza ("era pra ser craque, não tá rendendo").
- NUNCA ENTREGOU: jogador que sempre ficou no banco, notas consistentemente abaixo de 6.0, poucos jogos → ceticismo universal — sem nostalgia, sem defesa, sem euforia.
- BANCO FREQUENTE: jogador com poucas aparições por temporada → torcedores questionam por que ele está no elenco; se foi uma contratação cara, ALGUNS comentários devem criticar a DIRETORIA pela contratação fracassada.
- NOTA HISTÓRICA ≥7.0: jogador reconhecido de qualidade — torcida tem mais paciência em fases ruins, mas cobra quando o declínio se prolonga.
- NOTA HISTÓRICA <6.0 consistente: torcida já perdeu a paciência há muito tempo — críticas são diretas, sem filtro, independente do humor geral.
- Apelidos como "O Bombardeiro" ou "O Eterno" podem aparecer OCASIONALMENTE nos comentários de forma natural.
- NÃO cite dados numéricos brutos — use o histórico para calibrar o TOM e a NARRATIVA. Torcedores falam com emoção, não com planilha.`;
}

function buildCrisisReactionSection(description: string, fanMoodScore?: number): string {
  const text = description.toLowerCase();
  const isBadLoss = /derrota|perdeu|perde|goleada sofrida|eliminado|vexame|apag[aã]o|tomou|sofreu|0-3|0x3|1-3|1x3|2-4|2x4|3 gols|quatro gols|4 gols/i.test(text);
  const isWeakOpponent = /advers[aá]rio menor|time menor|control[aá]vel|lanterna|zebra|oxford|perdeu para/i.test(text);
  const angryMood = fanMoodScore !== undefined && fanMoodScore < 40;
  if (!isBadLoss && !(angryMood && isWeakOpponent)) return "";

  return `\n\nREAÇÃO DE CRISE PÓS-JOGO — OBRIGATÓRIO NOS COMENTÁRIOS:
- Esta notícia envolve resultado ruim, apagão defensivo ou sensação de vexame. Os comentários devem ter críticas mais duras, mas ainda variados e naturais.
- Gere 7 a 10 comentários: em torcida insatisfeita/revoltada, 3 a 5 devem ser claramente críticos; o restante pode ser análise, zoeira, preocupação, defesa pontual de algum jogador ou cobrança mais calma.
- Inclua algumas críticas diretas ao TIME como coletivo: postura ruim, defesa perdida, meio-campo que não protege, jogadores assistindo o jogo acontecer.
- Inclua críticas nominais aos jogadores citados nos dados quando eles tiverem nota baixa, erro, expulsão, sumiço ou desempenho abaixo do esperado.
- Inclua pelo menos uma cobrança ao técnico/comissão quando fizer sentido: plano de jogo confuso, demora para mexer, time mal treinado, apagão recorrente.
- Use linguagem de arquibancada brasileira com raiva realista em poucos comentários: "tô puto", "vergonha", "não dá mais", "acabou a paciência", "isso é inadmissível", "parece pelada", "ninguém marca ninguém".
- Evite comentários longos demais e polidos quando forem de revolta, mas mantenha alguns comentários analíticos para equilíbrio.
- Não transforme todos em xingamento vazio: a crítica deve apontar falha concreta da partida e, quando possível, citar jogador/linha/setor.`;
}

function getRecentResultLabels(teamFormContext?: string): string[] {
  if (!teamFormContext?.trim()) return [];
  const [, resultsText = teamFormContext] = teamFormContext.split(":");
  return resultsText
    .split("|")
    .map((item) => item.trim().match(/^([VDE])(?:\(|\s)/)?.[1])
    .filter((label): label is string => !!label);
}

function buildPositiveMomentumRecalibrationSection(teamFormContext?: string, fanMoodScore?: number): string {
  if (fanMoodScore === undefined || fanMoodScore >= 40) return "";
  const results = getRecentResultLabels(teamFormContext);
  if (results.length < 2) return "";

  let consecutiveWins = 0;
  for (const result of results) {
    if (result !== "V") break;
    consecutiveWins += 1;
  }

  const winsInLastFive = results.slice(0, 5).filter((result) => result === "V").length;
  if (consecutiveWins < 2 && winsInLastFive < 4) return "";

  const intensity = consecutiveWins >= 3 || winsInLastFive >= 4
    ? "sequência forte de vitórias"
    : "início de sequência positiva";

  return `\n\nRECALIBRAGEM POR BOA FASE RECENTE — MUITO IMPORTANTE:
- Apesar do humor geral ainda estar baixo, o time está em ${intensity}. Isso deve DIMINUIR a quantidade e a intensidade dos críticos.
- A torcida ainda pode estar com um pé atrás por causa do histórico recente, mas vitórias seguidas compram paciência.
- Em vez de metade dos comentários críticos, use algo mais equilibrado: 2 a 3 comentários de cobrança/cautela, 3 a 5 comentários positivos ou aliviados, e 1 a 2 comentários de análise/zoeira.
- Críticas devem soar como desconfiança residual, não como revolta total: "tô gostando, mas quero ver manter", "boa sequência, só não pode relaxar", "ainda tem coisa pra corrigir".
- Celebre jogadores decisivos e a evolução coletiva quando houver sequência de vitórias. Não trate cada erro como crise se o time vem ganhando.
- Evite exagerar em "vergonha", "vexame", "acabou a paciência" em posts de vitória durante boa sequência. Esse vocabulário só deve aparecer se a partida atual foi ruim apesar da sequência.`;
}

function buildClassicoSection(clubName: string, rivalName: string, isLoss: boolean, isWin: boolean): string {
  const result = isWin ? "venceu" : isLoss ? "perdeu" : "empatou";
  let section = `\n\nCLÁSSICO ENTRE RIVAIS — CONTEXTO ESPECIAL:`;
  section += `\nEsta é uma rivalidade histórica: ${clubName} x ${rivalName}.`;
  section += `\nResultado: ${clubName} ${result} o clássico.`;
  section += `\nREGRAS OBRIGATÓRIAS PARA CLÁSSICO:`;
  section += `\n- Eleve MUITO o peso narrativo — clássicos são diferentes de partidas normais. Honor, orgulho, rivalidade histórica.`;
  section += `\n- ${isLoss ? `DERROTA no clássico: a dor é AMPLIFICADA. Inclua obrigatoriamente comentários de torcedores do ${rivalName} zoando, provocando, chamando de fraco, freguês. Podem usar termos como "frango", "vexame", "passa o pé", "freguês". Tom de humilhação legítima dos rivais.` : isWin ? `VITÓRIA no clássico: a celebração é ÉPICA. Tom de conquista histórica. Comentários de euforia máxima dos torcedores.` : `EMPATE no clássico: sabor amargo. Cada torcida acha que o rival "saiu vencedor moralmente". Polarização nos comentários.`}`;
  section += `\n- Comentários devem ter personas DISTINTAS: torcedores do ${clubName} (eufóricos ou arrasados), torcedores do ${rivalName} (provocadores ou lamentando), jornalistas neutros. Misture bem.`;
  section += `\n- ${isWin ? `Torcedores do ${rivalName} também aparecem, cornetando do jeito deles: culpando o juiz, chamando de sorte, diminuindo a vitória ou cobrando o próprio time. Torcedores do ${clubName} respondem zoando.` : isLoss ? `Torcedores do ${clubName} tentam responder às provocações (juiz, desculpas, "no returno a gente se vê"), outros nem respondem de tão chateados.` : `Os dois lados discutem quem jogou melhor.`}`;
  section += `\n- DISCUSSÃO NOS COMENTÁRIOS: em 1 ou 2 comentários (não mais), monte uma discussão de verdade nos replies — um torcedor provoca, alguém da outra torcida responde, o primeiro rebate, às vezes um terceiro entra para apaziguar ou zoar os dois (2 a 4 replies por discussão). Os outros comentários seguem normais, sem replies ou com 1 reply.`;
  section += `\n- Torcedores do ${rivalName} usam personality "rival" e deixam claro de que lado estão pelo jeito de falar (sem precisar dizer "sou torcedor do...").`;
  section += `\n- Rivalidade de arquibancada, com humor e provocação, mas sem exagero: no máximo cerca de 1/3 dos comentários são da torcida rival; nada de ofensas pesadas, preconceito, ameaças ou violência.`;
  section += `\n- Use linguagem de rivalidade: "clássico", "derby", "batalha histórica", "honra da cidade", etc.`;
  return section;
}

/**
 * Fans of the club's rivals in posts that are not a derby: a pinch of
 * "corneta" where it makes sense — more on big outlets followed by every
 * club, rare on the club's own page — and never the whole comment section.
 */
/**
 * PES rates a match on a tighter scale than EA FC: every player starts at 6.0
 * and 8.0 is rare. Without this the model reads a PES 7.5 as an ordinary
 * game, and fans and press criticise a player who played very well.
 */
function buildPesRatingSection(): string {
  return `

ESCALA DE NOTAS — ESTA CARREIRA É NO PES (não no EA FC). Interprete TODAS as notas dos dados por esta escala:
- Todo jogador começa a partida com 6.0. A nota se move pouco ao longo do jogo.
- 8.0 ou mais: atuação EXCEPCIONAL, raríssima (hat-trick, jogo decisivo). Trate como atuação histórica.
- 7.5 a 7.9: atuação MUITO BOA, de destaque — geralmente o melhor em campo. Elogie.
- 7.0 a 7.4: atuação BOA. A torcida aprova.
- 6.0 a 6.9: atuação REGULAR, cumpriu o papel. Não é crítica nem elogio forte.
- 5.5 a 5.9: abaixo do esperado, pode haver cobrança leve.
- Abaixo de 5.5: atuação RUIM, cobrança justa.
- Médias de temporada seguem a mesma escala: média 6.8–7.0 já é ótima; média acima de 7.2 é de craque.
- NUNCA trate uma nota 7.0+ como atuação fraca ou mediana, e não cobre um jogador com 6.0–6.5 como se tivesse ido mal.`;
}

function buildRivalFansSection(clubName: string, rivals: string[], globalPortal: boolean): string {
  const list = rivals.slice(0, 3).join(", ");
  let s = `\n\nTORCEDORES RIVAIS NOS COMENTÁRIOS (com moderação):`;
  s += `\nRivais do ${clubName} nesta temporada: ${list}.`;
  if (globalPortal) {
    s += `\n- Este é um portal que todo mundo segue, então torcedores desses rivais aparecem: 1 a 3 comentários (no máximo cerca de 1/4 do total) cornetando o ${clubName} quando houver motivo — derrota, tropeço, contratação duvidosa, jogador mal, vitória "suada" contra time pequeno. Em notícia positiva podem diminuir o feito ("ganhou de quem?").`;
    s += `\n- Às vezes (não em todo post), 1 dessas cornetas vira uma discussão curta nos replies: torcedor do ${clubName} responde, o rival rebate (2 a 3 replies).`;
    s += `\n- Em notícias neutras ou delicadas (lesão, renovação, treino, homenagem) use 0 ou 1 rival, e mais leve.`;
  } else {
    s += `\n- Esta é uma página do nicho do ${clubName}: a torcida rival quase não aparece. Só quando fizer muito sentido (derrota, vexame, polêmica) entra no máximo 1 torcedor rival "invadindo" para zoar, e alguém da casa responde nos replies. Na maioria dos posts, nenhum.`;
  }
  s += `\n- Rivais usam personality "rival", falam como torcedor do próprio clube (o leitor percebe pelo jeito) e mantêm a zoeira de arquibancada: humor e provocação, sem ofensas pesadas, preconceito ou ameaças.`;
  return s;
}

router.post("/noticias/generate", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!dbUser) { res.status(401).json({ error: "Usuário não encontrado" }); return; }

  if (req.demo) {
    if (checkDemoRateLimit(`demo-ai:${userId}`)) {
      res.status(403).json({ error: "Limite da demo atingido (3 chamadas IA/hora)", code: "DEMO_LIMIT_REACHED" });
      return;
    }
  }

  const limits = getEffectiveManagerLimits(dbUser.plan, dbUser.playerPlan);
  const today = getTodayDateString();
  let usageCount = dbUser.aiUsageCount;
  if (dbUser.aiUsageResetDate !== today) {
    await db.update(usersTable).set({ aiUsageCount: 0, aiUsageResetDate: today }).where(eq(usersTable.id, userId));
    usageCount = 0;
  }
  if (limits.aiGenerationsPerDay !== Infinity && usageCount >= limits.aiGenerationsPerDay) {
    // Send limit reached email (throttled: once per day)
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    if (!dbUser.emailNotificationSentAt || dbUser.emailNotificationSentAt < oneDayAgo) {
      db.update(usersTable).set({ emailNotificationSentAt: Date.now() }).where(eq(usersTable.id, userId)).catch(() => {});
      sendAiLimitReachedEmail(dbUser.email, dbUser.name, limits.aiGenerationsPerDay, dbUser.plan, (dbUser.lang ?? "pt") as "pt" | "en" | "de" | "es")
        .catch((err) => console.error("[email] AI limit reached email failed:", err));
    }
    res.status(403).json({ error: `Limite de ${limits.aiGenerationsPerDay} gerações por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: dbUser.plan, limit: limits.aiGenerationsPerDay });
    return;
  }

  const userPlan = dbUser.plan;

  const {
    description, clubName, season, source, category,
    playersContext, squadOvrContext, teamFormContext, startingXIContext, historicalContext, recentPostsContext, customPortal,
    clubLeague, clubTitles, clubDescription, projeto, isClassico, rivalName, rivals, fanMoodScore, fanMoodLabel,
    fanMoodTrend, recentCommentsContext, fanPersonas, clubRecordsContext, loanContext, playerHistoryContext,
    matchPlayerContext, attachedMatchContext, currentCompetitions, competitionsStatus, squadRoster, backstory, lang, game,
  } = req.body as GenerateNoticiaBody;

  if (!description || !description.trim()) {
    res.status(400).json({ error: "description é obrigatório" });
    return;
  }

  const slug = clubName.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, "");
  const shortClub = clubName.split(" ").slice(0, 2).join(" ");

  const standardSourceOptions = {
    tnt:     { name: "TNT Sports",        handle: "@tntsports" },
    espn:    { name: isEnglish(lang) ? "ESPN" : isSpanish(lang) ? "ESPN Deportes" : "ESPN Brasil", handle: isEnglish(lang) ? "@espn" : isSpanish(lang) ? "@espndeportes" : "@espnbrasil" },
    fanpage: { name: `${shortClub} Oficial`, handle: `@${slug}oficial` },
  } as const;

  const isCustomPortal = !!customPortal;
  const isGlobalPortal = !isCustomPortal && (source === "tnt" || source === "espn");

  const portalName   = isCustomPortal ? customPortal.name : (standardSourceOptions[(source as keyof typeof standardSourceOptions)] ?? standardSourceOptions.fanpage).name;
  const portalHandle = isCustomPortal
    ? `@${customPortal.name.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, "")}`
    : (standardSourceOptions[(source as keyof typeof standardSourceOptions)] ?? standardSourceOptions.fanpage).handle;

  const chosenSource   = isCustomPortal ? "custom" : ((source as keyof typeof standardSourceOptions) ?? "fanpage");
  const categories     = ["resultado", "lesao", "transferencia", "renovacao", "treino", "conquista", "geral"];
  const chosenCategory = category && categories.includes(category) ? category : null;
  const uniqueSeed     = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const squadRosterSection = buildSquadRosterSection(clubName, squadRoster);
  const playersSection = playersContext?.trim()
    ? `\n\nELENCO — CONTEXTO DE DESEMPENHO (use com moderação para enriquecer comentários — nem todo comentário precisa mencionar jogadores; prefira os mais marcantes como ídolos, artilheiros ou jogadores com incidentes recentes):\n${playersContext.trim()}`
    : "";

  const playerHistorySection = playerHistoryContext?.trim()
    ? buildPlayerHistorySection(playerHistoryContext.trim())
    : "";

  const squadOvrSection = squadOvrContext?.trim()
    ? `\n\nCONTEXTO DE NÍVEL DO ELENCO — use para calibrar expectativas individuais:\n${squadOvrContext.trim()}\n\nREGRAS DE POSIÇÃO E NÍVEL DO ELENCO:\n- Goleiros e zagueiros NÃO são cobrados por falta de gols — isso é absolutamente normal para a posição.\n- Use o nível do elenco + o nome da liga para avaliar se o time tem qualidade para dominar partidas: elenco forte numa liga fraca → exigência alta; elenco médio na Premier League → exigência moderada.\n- Um jogador abaixo da média do elenco em boa forma é uma SURPRESA positiva — trate como revelação.\n- Calibre sempre: o mesmo nível de jogador tem peso diferente em elencos diferentes.\n- REGRA DE SAÍDA OBRIGATÓRIA: NUNCA mencione números de OVR, overall, ratings ou diferenças numéricas de atributos no texto gerado (título, legenda, comentários, replies). Use exclusivamente termos qualitativos como "estrela do elenco", "acima da média", "jogador de alto nível", "peça importante", "abaixo da média do elenco", "reforço de qualidade", etc.`
    : "";

  const teamFormSection = teamFormContext?.trim()
    ? `\n\nSEQUÊNCIA RECENTE DO TIME:\n${teamFormContext.trim()}\n\nCOMO USAR A SEQUÊNCIA:\n- Use seu conhecimento de futebol para avaliar a força de cada adversário pelo nome.\n- Se o time acabou de bater ou empatar com adversários considerados mais fortes, isso é contexto positivo — cobranças individuais devem ser moderadas ou ausentes.\n- Se o time enfrenta adversários acessíveis para o seu nível (elenco OVR x liga x adversário) e não está performando bem, aí cobranças individuais fazem sentido.\n- Uma sequência de vitórias sólidas, especialmente contra adversários difíceis, indica saúde coletiva — a narrativa deve refletir isso.\n- Não copie os dados brutos — interprete a sequência com olhar de jornalista esportivo que conhece futebol.`
    : "";

  const startingXISection = startingXIContext?.trim()
    ? `\n\n${startingXIContext.trim()}`
    : "";

  const historicalSection = historicalContext?.trim()
    ? `\n\nHISTÓRICO DO CLUBE (use para dar profundidade narrativa quando relevante — ex: comemorações de recorde, comparações com temporadas anteriores, saudosismo de torcedores):\n${historicalContext.trim()}`
    : "";

  const loanSection = loanContext?.trim()
    ? `\n\n${loanContext.trim()}`
    : "";

  const attachedMatchSection = attachedMatchContext?.trim()
    ? `\n\n━━━ PARTIDA ANEXADA — BASE PRINCIPAL DA NOTÍCIA ━━━
${attachedMatchContext.trim()}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

INSTRUÇÕES CRÍTICAS PARA A PARTIDA ANEXADA:
- Esta partida é o TEMA CENTRAL da notícia — use TODOS os dados acima na construção do post e dos comentários.
- Mencione placares, artilheiros, minutos de gol, assistências e notas exatamente como estão — não invente nada.
- LOCALIZAÇÃO DO JOGO — REGRA ABSOLUTA: O campo "Local:" indica onde a partida foi disputada. "Jogo fora de casa (visitante)" significa que o clube jogou NO ESTÁDIO DO ADVERSÁRIO. "Jogo em casa (mandante)" significa que o adversário veio jogar no estádio do clube. NÃO confunda — nos comentários e no texto da notícia, use "fora de casa", "como visitante", "no estádio deles" (visitante) ou "em casa", "no nosso estádio", "diante da nossa torcida" (mandante) conforme o campo "Local:" indicar.
- Jogadores com notas altas e gols devem aparecer como protagonistas do post.
- Jogadores com notas baixas podem gerar comentários de cobrança ou decepção.
- O MOTM (destaque) deve ser explicitamente celebrado no post e nos comentários.
- Cartões e expulsões geram drama — use-os para criar tensão narrativa.
- Lesões mencionadas aumentam a gravidade emocional da notícia.
- OBSERVAÇÕES DO TREINADOR — REGRA OBRIGATÓRIA: Se o bloco acima contiver o campo "Observações do treinador:", esse texto é a VOZ DO TÉCNICO sobre a partida — os momentos mais marcantes, a tática usada, os destaques pessoais. VOCÊ DEVE incorporar essas observações diretamente no corpo da notícia (legenda) e nos comentários da torcida. Não resuma nem parafrase de forma genérica — use as ideias específicas mencionadas (ex: jogada tática, nome do adversário, estádio, sequência de resultados). As observações do treinador têm peso narrativo MÁXIMO.
- A descrição do usuário complementa — mas NÃO substitui — os dados factuais da partida.`
    : "";

  const matchPlayerSection = matchPlayerContext?.trim()
    ? `\n\nATUAÇÕES INDIVIDUAIS DA ÚLTIMA PARTIDA — CONTEXTO DE EXPECTATIVA:
${matchPlayerContext.trim()}

COMO USAR ESTE DADO NOS COMENTÁRIOS DA TORCIDA:
- Leia cada linha: o tag após "→" indica o que a torcida sente sobre aquele jogador NESTA partida.
- "DECEPÇÃO" ou "ABAIXO DO ESPERADO": inclua 1–2 comentários de torcedores cobrando, cornetando ou expressando decepção específica com esse jogador — use linguagem realista como "hoje não foi ele", "esse craque sumiu", "jogou horrível comparado com o que a gente vê sempre", "não rendeu hoje".
- "SURPRESA POSITIVA" ou "SURPRESA GRANDE": inclua 1–2 comentários de torcedores impressionados, que não esperavam tanto — "quem esperava que esse camarada ia mandar assim?", "meu Deus, que atuação desse menino", "não é sempre que vejo esse jogador brilhar assim".
- "dentro do esperado" ou "atuação de alto nível, consistente": comentários normais de reconhecimento — "jogou bem como sempre", "confiável".
- "atuação fraca, mas dentro do padrão": pode ignorar ou gerar comentário leve — "nem todo jogo tem que ser perfeito".
- MOTM ⭐: pelo menos um comentário explicitamente celebrando o destaque.
- Jogadores com gols/assistências: pelo menos um comentário mencionando a contribuição deles.
- REGRA: Não é necessário comentar sobre TODOS os jogadores — foque nos 2–4 mais notáveis pelo delta de expectativa, gols, MOTM ou expulsão. Os outros podem aparecer no texto do post sem aparecer nos comentários.
- NÃO invente ratings nem médias — use apenas os dados fornecidos acima.`
    : "";

  const recentPostsSection = recentPostsContext && recentPostsContext.length > 0
    ? `\n\nPOSTS RECENTES DO FEED (últimas notícias publicadas, do mais novo ao mais antigo):\n${recentPostsContext.map((p, i) => `${i + 1}. [${p.category}] ${p.title ? p.title + " — " : ""}${p.headline}`).join("\n")}\n\nUSO DOS POSTS RECENTES — REGRA IMPORTANTE: Em aproximadamente 1 a cada 4 gerações, crie conexões narrativas com eventos recentes acima. Mas NÃO faça isso na maioria das vezes — a maior parte dos posts deve ser independente e autossuficiente.`
    : "";

  const customPortalSection = isCustomPortal
    ? `\n\nPERFIL DO PORTAL:\nNome: ${customPortal.name}\nDescrição/identidade: ${customPortal.description}\n${TONE_PROMPTS[customPortal.tone] ?? TONE_PROMPTS.serio}\nAdapte TODO o conteúdo (título, legenda e comentários) ao tom e identidade deste portal. Seja fiel à personalidade descrita.`
    : "";

  const globalPortalSection = isGlobalPortal
    ? `\n\nREGRAS DO PORTAL GLOBAL — ${portalName} é um canal de mídia esportiva global e jornalística, NÃO uma fanpage de clube.
LEGENDA — TOM JORNALÍSTICO OBRIGATÓRIO:
- Escreva como repórter esportivo imparcial: relate factos, cite números, ofereça análise contextual
- PROIBIDO usar "nós", "precisamos", "vamos", "nossa equipe", ou qualquer linguagem que demonstre torcida pelo clube
- PROIBIDO expressões de apelo emocional de torcedor como "Rumo ao topo!", "Que orgulho!", "Acreditem!" dirigidas ao clube
- Permitido: elogiar desempenhos com linguagem neutra ("impressionante atuação", "números históricos"), contextualizar a importância da partida, destacar jogadores com dados
- O texto deve soar como ESPN ou TNT Sports reais: informativo, envolvente, mas sem parcialidade`
    : "";

  const prestigeSection = buildClubPrestigeSection(clubName, clubLeague, clubTitles, clubDescription, projeto, currentCompetitions, backstory, competitionsStatus);

  const isDescLoss = /derrota|perdeu|perde|goleada sofrida|eliminado/i.test(description);
  const isDescWin = /vitória|vitoria|venceu|vence|goleada aplicada|goleada!|classificou|classifica/i.test(description);
  const isDescPenalties = /pênaltis|penaltis|classificou nos pênaltis|eliminado nos pênaltis/i.test(description);
  const penaltySection = isDescPenalties
    ? `\n\nDISPUTA DE PÊNALTIS — INSTRUÇÕES ESPECIAIS DE NARRAÇÃO:
Esta notícia envolve uma disputa de pênaltis. A descrição pode mencionar herói (quem marcou o pênalti decisivo), goleiro herói (quem fez defesas cruciais) e quem perdeu cobranças.
REGRAS OBRIGATÓRIAS PARA PÊNALTIS:
- Narre a TENSÃO PSICOLÓGICA — cada cobrança é um duelo individual de nervos: a corrida para a bola, a respiração presa da torcida, o goleiro se jogando.
- Se a descrição mencionar um HERÓI (jogador que marcou o pênalti decisivo): coloque-o como protagonista absoluto da notícia. Descreva o momento do gol com detalhes dramáticos — a comemoração, a explosão das arquibancadas, a catarse coletiva.
- Se a descrição mencionar um GOLEIRO HERÓI (que fez defesas): ele deve ser celebrado como o grande nome da partida. Descreva a defesa decisiva com toda a dramaticidade.
- Se a descrição mencionar quem PERDEU cobrança(s): trate com sensibilidade — sem humilhação gratuita. A pressão de cobrar pênalti é enorme. Comentários de torcedores podem expressar tristeza ou decepção, mas evite crueldade.
- Crie comentários de torcedores que viveram cada cobrança: "cada pênalti era um infarto", "quando ele bateu e entrou eu gritei igual louco", "não acreditei quando o goleiro defendeu".
- Use linguagem que transmita o ritmo da disputa: "primeiro pênalti convertido", "segunda cobrança defendida", "decisivo".
- Em caso de ELIMINAÇÃO: a dor dos pênaltis é diferente — é uma crueldade do futebol, não uma derrota simples. Transmita esse sentimento único de impotência e tristeza.`
    : "";

  const rivalList = (Array.isArray(rivals) ? rivals : []).filter((r): r is string => typeof r === "string" && r.trim() !== "");
  const pesRatingSection = game === "pes" ? buildPesRatingSection() : "";

  const classicoSection = isClassico && rivalName
    ? buildClassicoSection(clubName, rivalName, isDescLoss, isDescWin)
    : rivalList.length > 0
      ? buildRivalFansSection(clubName, rivalList, isGlobalPortal)
      : "";
  const fanMoodTrendSection = fanMoodTrend?.trim() ? buildFanMoodTrendSection(fanMoodTrend.trim()) : "";
  const recentCommentsSection = recentCommentsContext && recentCommentsContext.length > 0 ? buildRecentCommentsSection(recentCommentsContext) : "";
  const fanPersonasSection = fanPersonas && fanPersonas.length > 0 ? buildFanPersonasSection(fanPersonas) : "";
  const clubRecordsSection = clubRecordsContext?.trim() ? buildClubRecordsSection(clubRecordsContext.trim()) : "";
  const fanMoodSection = (fanMoodScore !== undefined && fanMoodLabel)
    ? buildFanMoodSection(clubName, fanMoodLabel, fanMoodScore)
    : "";
  const crisisReactionSection = buildCrisisReactionSection(description, fanMoodScore);
  const positiveMomentumRecalibrationSection = buildPositiveMomentumRecalibrationSection(teamFormContext, fanMoodScore);

  const systemPrompt = `Você é um especialista em criar posts de futebol para redes sociais no estilo Instagram.
Cada post que você cria deve ser ÚNICO e DIFERENTE dos anteriores — varie o estilo, tom, escolha de emojis, estrutura da legenda e perfil dos comentaristas.
Use linguagem informal, autêntica, com gírias do futebol. Seja criativo e específico.
O time é ${clubName}${season ? ` (temporada ${season})` : ""}.
O portal que publica é ${portalName} (${portalHandle}).
Semente de unicidade: ${uniqueSeed} — use ela para garantir que este post seja diferente de qualquer outro.
REGRA ABSOLUTA: NUNCA mencione números de OVR, overall, ratings ou diferenças numéricas de atributos em nenhuma parte do texto gerado (título, legenda, comentários, replies). Em vez disso, use apenas termos qualitativos naturais como "estrela do elenco", "acima da média", "jogador de alto nível", "craque do time", "peça importante", "abaixo da média do elenco", "reforço de qualidade", etc. Os dados numéricos existem apenas para a sua calibração interna — não os exponha no texto.${prestigeSection}${loanSection}${squadRosterSection}${playersSection}${playerHistorySection}${squadOvrSection}${teamFormSection}${startingXISection}${historicalSection}${attachedMatchSection}${matchPlayerSection}${recentPostsSection}${recentCommentsSection}${fanPersonasSection}${clubRecordsSection}${fanMoodTrendSection}${fanMoodSection}${positiveMomentumRecalibrationSection}${crisisReactionSection}${penaltySection}${pesRatingSection}${classicoSection}${customPortalSection}${globalPortalSection}${langInstruction(lang)}`;

  const commentPersonalitiesRule = isGlobalPortal
    ? `AUDIÊNCIA DOS COMENTÁRIOS — portal global com seguidores de TODO o mundo e de VÁRIOS clubes:
- Inclua obrigatoriamente comentários de DIFERENTES perfis: torcedores do ${clubName} (celebrando ou cobrando), torcedores de clubes RIVAIS (alfinetando, zoando, provocando), fãs neutros/analistas (comentando o aspecto tático ou estatístico), fãs internacionais (revelam no texto que acompanham de outro país, mas escrevem ${isEnglish(lang) ? "em inglês" : isSpanish(lang) ? "en español" : "em português"}).
- A PROPORÇÃO varia com o contexto da notícia: derrota ou eliminação → mais rivais zombando e menos celebração; vitória expressiva sobre rival histórico → mistura de fãs eufóricos e rivais provocando; conquista de título → mistura épica; lesão de jogador → mais neutros/analistas e menos provocação.
- Personalidade "rival": torcedor de outro clube a alfinetar, zoar ou provocar de forma realista — como acontece nos comentários da TNT Sports ou ESPN reais. Pode ser debochado, irônico ou simplesmente provocador.
- Personalidade "internacional": escreve ${isEnglish(lang) ? "em inglês" : isSpanish(lang) ? "en español" : "em português"}, mas deixa claro no conteúdo que é de outro país (${isEnglish(lang) ? '"I\'m following from Portugal...", "Watching from Argentina...", "From Mozambique..."' : isSpanish(lang) ? '"Siguiendo desde Portugal...", "Viendo desde Argentina...", "Desde México..."' : '"Aqui de Portugal...", "Acompanho da Argentina...", "Sou de Moçambique e..."'}).`
    : `Os comentários devem ter personalidades DISTINTAS e realistas: torcedor apaixonado, crítico, irônico, estrangeiro, saudosista, criança de 14 anos.`;

  const userPrompt = `Crie um post de notícia com base nessa descrição: "${description.trim()}"

${chosenCategory ? `Categoria: ${chosenCategory}` : "Escolha a categoria mais adequada: resultado, lesao, transferencia, renovacao, treino, conquista, geral"}

REGRAS DE CRIATIVIDADE:
- Varie o formato da legenda: pode ser longa com storytelling, curta e impactante, com listas, ou com muitas quebras de linha
- ${commentPersonalitiesRule}
- Emojis e hashtags devem ser contextuais, não aleatórios

REGRAS OBRIGATÓRIAS PARA COMENTARISTAS:
- TODOS os comentários e replies DEVEM estar escritos ${isEnglish(lang) ? "em inglês (en-GB/en-US)" : isSpanish(lang) ? "en español (es-ES/es-MX)" : "em português (pt-BR)"}, sem exceção — incluindo perfis "internacional" e "rival"
- displayName DEVE ser um nome de pessoa real e comum ${isEnglish(lang) ? '(ex: "James Wilson", "Sarah Mitchell", "Carlos Rivera", "Emma Thompson")' : isSpanish(lang) ? '(ej: "Alejandro García", "Carlos Martínez", "Laura Jiménez", "Diego Romero")' : '(ex: "Lucas Ferreira", "Ana Souza", "Pedro Mendes", "Carla Lima", "João Carlos", "Thiago Rocha")'}
- username DEVE ser derivado do nome da pessoa, curto e simples, como uma pessoa real usaria ${isEnglish(lang) ? "(ex: @jameswilson, @sarahmitchell22, @carlosrivera_fc)" : isSpanish(lang) ? "(ej: @alejandroga, @carlosmtz22, @laurajimenez_fc)" : "(ex: @lucasferreira, @anasouza22, @pedromendes_fc, @carlamlima, @joaocarlos17)"}
- NUNCA use nomes de fanpage, coletivos ou conceitos abstratos
- Quando a torcida estiver insatisfeita/revoltada e o resultado for ruim, não gere comentários todos moderados com "precisa melhorar"; inclua cobrança forte, concreta e emocional em parte dos comentários, mantendo variedade.

Responda APENAS com JSON puro (sem markdown, sem code block):
{
  "source": "${chosenSource}",
  "sourceHandle": "${portalHandle}",
  "sourceName": "${portalName}",
  "category": "${chosenCategory ?? "<categoria>"}",
  "title": "<título em maiúsculas, máx 6 palavras, ou string vazia>",
  "content": "<legenda completa no estilo Instagram>",
  "likes": <500 a 80000>,
  "commentsCount": <20 a 800>,
  "sharesCount": <30 a 3000>,
  "comments": [
    {
      "username": "@<nome_da_pessoa_em_formato_handle>",
      "displayName": "<Nome Sobrenome de pessoa real>",
      "content": "<comentário único e com personalidade${isEnglish(lang) ? ", ALWAYS in English" : isSpanish(lang) ? ", SIEMPRE en español" : ", SEMPRE em português"}>",
      "likes": <1 a 3000>,
      "personality": "${isGlobalPortal ? "do_clube|rival|neutro|internacional|zoeiro|saudosista" : `otimista|chato|corneteiro|zoeiro|saudosista|neutro|internacional${isClassico || rivalList.length > 0 ? "|rival" : ""}`}",
      "replies": [
        {
          "username": "@<nome_da_pessoa_em_formato_handle>",
          "displayName": "<Nome Sobrenome de pessoa real>",
          "content": "<reply curto${isEnglish(lang) ? ", ALWAYS in English" : isSpanish(lang) ? ", SIEMPRE en español" : ", SEMPRE em português"}>",
          "likes": <1 a 500>,
          "personality": "<personalidade>",
          "replies": []
        }
      ]
    }
  ]
}

Gere 7 a 10 comentários.

REGRAS DE REPLIES — OBRIGATÓRIO:
- 3 a 5 comentários DEVEM ter replies (não deixe a maioria sem resposta)
- Cada thread pode ter 1 a 4 replies
- Os replies devem ser VARIADOS e orgânicos como nas redes sociais de verdade:
  * Concordância: "@usuario Exatamente isso! Pensei a mesma coisa"
  * Discordância com argumento: "@usuario Não concordo não, esse jogador nunca..."
  * Zoeira/briga por opinião contrária: "@usuario Cala boca, que análise de torcedor de sofá", "que opinião lixo essa", "deixa de palhaço"
  * Ironia/sarcasmo: "@usuario Claro, porque você entende muito de futebol né 🙄"
  * Torcedor de outro clube se intrometendo: "@usuario Vocês vivem nessa lamentação mesmo kkk"
  * Réplica de defesa: "@usuario Pode discordar à vontade, não muda o que eu pensei"
- Replies podem gerar subconflitos — duas ou mais pessoas discutindo no mesmo thread
- NUNCA gere replies genéricos como "concordo" ou "verdade" sozinhos — sempre adicione personalidade e contexto${buildFanNamingRule(clubLeague)}`;

  try {
    const raw = await callNewsWithPlan(userPlan, systemPrompt, userPrompt, 8192);

    let parsed: Record<string, unknown>;
    try {
      const stripped = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
      const jsonMatch = stripped.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : stripped;
      parsed = JSON.parse(jsonStr);
    } catch {
      res.status(500).json({ error: "Resposta inválida da IA", raw });
      return;
    }

    const post = {
      source:        (parsed.source as string) ?? chosenSource,
      sourceHandle:  (parsed.sourceHandle as string) ?? portalHandle,
      sourceName:    (parsed.sourceName as string) ?? portalName,
      category:      parsed.category ?? "geral",
      title:         (parsed.title as string) || undefined,
      content:       parsed.content as string,
      likes:         Number(parsed.likes) || 1200,
      commentsCount: Number(parsed.commentsCount) || 50,
      sharesCount:   Number(parsed.sharesCount) || 200,
      comments:      (parsed.comments as unknown[]) ?? [],
      ...(isCustomPortal ? { customPortalId: customPortal.id } : {}),
    };

    if (limits.aiGenerationsPerDay !== Infinity) {
      await db.update(usersTable).set({ aiUsageCount: usageCount + 1 }).where(eq(usersTable.id, userId));
    }

    res.json({ ...post, aiUsageToday: usageCount + 1, aiUsageLimit: limits.aiGenerationsPerDay });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar notícia com IA", details: msg });
  }
});

router.get("/noticias/ai-usage", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!dbUser) { res.status(401).json({ error: "Usuário não encontrado" }); return; }
    const limits = getEffectiveManagerLimits(dbUser.plan, dbUser.playerPlan);
    const today = getTodayDateString();
    let usageCount = dbUser.aiUsageCount;
    if (dbUser.aiUsageResetDate !== today) {
      await db.update(usersTable).set({ aiUsageCount: 0, aiUsageResetDate: today }).where(eq(usersTable.id, userId));
      usageCount = 0;
    }
    res.json({ aiUsageToday: usageCount, aiUsageLimit: limits.aiGenerationsPerDay });
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar uso de IA" });
  }
});

interface GenerateWelcomeBody {
  coachName: string;
  coachAge?: number;
  coachNationality?: string;
  clubName: string;
  clubLeague?: string;
  clubDescription?: string;
  projeto?: string;
  backstory?: string;
  lang?: string;
}

router.post("/noticias/generate-welcome", async (req, res) => {
  const { coachName, coachAge, coachNationality, clubName, clubLeague, clubDescription, projeto, backstory, lang } =
    req.body as GenerateWelcomeBody;

  if (!coachName?.trim() || !clubName?.trim()) {
    res.status(400).json({ error: "coachName e clubName são obrigatórios" });
    return;
  }

  const userKey = (req.headers["x-openai-key"] as string | undefined) ?? "";
  const { client, usingUserKey } = getClient(userKey);

  const shortClub = clubName.split(" ").slice(0, 2).join(" ");
  const uniqueSeed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const coachDetails = [
    coachAge ? `${coachAge} anos` : null,
    coachNationality ? `nacionalidade: ${coachNationality}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  const leagueInfo = clubLeague ? `\nLiga do clube: ${clubLeague}` : "";
  const clubInfo = clubDescription?.trim() ? `\nSobre o clube: ${clubDescription.trim().slice(0, 200)}` : "";
  const projectInfo = projeto?.trim() ? `\nProjeto da temporada: "${projeto.trim()}"` : "";
  const backstoryInfo = backstory?.trim() ? `\nHistórico da carreira: "${backstory.trim().slice(0, 900)}"` : "";

  const espnName   = isEnglish(lang) ? "ESPN"        : isSpanish(lang) ? "ESPN Deportes" : "ESPN Brasil";
  const espnHandle = isEnglish(lang) ? "@espn"       : isSpanish(lang) ? "@espndeportes" : "@espnbrasil";

  const systemPrompt = `Você é um jornalista esportivo especializado em cobertura de futebol para portais esportivos como ${espnName} e TNT Sports.
Você escreve posts no estilo de redes sociais (Instagram/Twitter) — legendas com impacto, emocionais, com emojis e hashtags.
O clube é ${clubName} (${shortClub}).${leagueInfo}${clubInfo}${projectInfo}${backstoryInfo}
Semente de unicidade: ${uniqueSeed}${langInstruction(lang)}`;

  const displayNameExample = isEnglish(lang)
    ? '"James Wilson", "Sarah Mitchell", "Carlos Rivera"'
    : isSpanish(lang)
    ? '"Alejandro García", "Carlos Martínez", "Laura Jiménez"'
    : '"Lucas Ferreira", "Ana Souza", "Pedro Mendes"';

  const userPrompt = `Um novo técnico foi anunciado no ${clubName}: **${coachName}**${coachDetails ? ` (${coachDetails})` : ""}.

INSTRUÇÕES IMPORTANTES:
1. VERIFIQUE se "${coachName}" é um treinador famoso do futebol real (ex: José Mourinho, Pep Guardiola, Carlo Ancelotti, Zinedine Zidane, Jürgen Klopp, Luis Enrique, Jorge Jesus, Tite, Renato Gaúcho, etc.).
   - Se SIM: mencione explicitamente o histórico real dele — títulos conquistados, clubes anteriores, estilo de jogo característico, reputação, conquistas marcantes. A matéria deve ser muito mais rica com esse contexto.
   - Se NÃO (nome fictício ou desconhecido): escreva uma matéria de apresentação genérica mas coerente com os dados fornecidos (idade, nacionalidade).

2. Escreva como se fosse um post da ${espnName} ou TNT Sports anunciando a chegada do técnico ao ${clubName}.
3. Tom jornalístico mas com energia de rede social — use emojis, impacto, expectativa.
4. Gere comentários de torcedores variados: otimistas, céticos, zoeiros, saudosistas, fãs internacionais.

Responda APENAS com JSON puro (sem markdown, sem code block):
{
  "source": "espn",
  "sourceHandle": "${espnHandle}",
  "sourceName": "${espnName}",
  "category": "geral",
  "title": "<título em maiúsculas, máx 6 palavras>",
  "content": "<legenda completa no estilo Instagram/portal esportivo, 3-8 parágrafos, com emojis e hashtags>",
  "likes": <5000 a 120000>,
  "commentsCount": <200 a 3000>,
  "sharesCount": <500 a 10000>,
  "comments": [
    {
      "username": "@<handle_simples>",
      "displayName": "<Nome Sobrenome, ex: ${displayNameExample}>",
      "content": "<comentário com personalidade>",
      "likes": <10 a 5000>,
      "personality": "<otimista|chato|corneteiro|zoeiro|saudosista|neutro|internacional>",
      "replies": [
        {
          "username": "@<handle>",
          "displayName": "<Nome Sobrenome>",
          "content": "<reply curto>",
          "likes": <1 a 500>,
          "personality": "<personalidade>",
          "replies": []
        }
      ]
    }
  ]
}

Gere 7 a 10 comentários.

REGRAS DE REPLIES — OBRIGATÓRIO:
- 3 a 5 comentários DEVEM ter replies
- Cada thread pode ter 1 a 3 replies
- Os replies devem ser VARIADOS: concordância entusiasmada, discordância com argumento, zoeira por opinião contrária, ironia, torcedores de outros clubes se intrometendo com provocações
- Replies podem gerar subconflitos — duas pessoas discutindo no mesmo thread
- NUNCA gere replies genéricos como "concordo" sozinhos — sempre adicione personalidade
- Se o técnico for famoso do mundo real, fãs internacionais são esperados e podem ter replies de outros internacionais${buildFanNamingRule(clubLeague)}`;

  try {
    const raw = await callNewsCompletion(client, usingUserKey, systemPrompt, userPrompt, 4096);

    let parsed: Record<string, unknown>;
    try {
      const jsonStr = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
      parsed = JSON.parse(jsonStr);
    } catch {
      res.status(500).json({ error: "Resposta inválida da IA", raw });
      return;
    }

    const post = {
      source:        (parsed.source as string) ?? "espn",
      sourceHandle:  (parsed.sourceHandle as string) ?? espnHandle,
      sourceName:    (parsed.sourceName as string) ?? espnName,
      category:      parsed.category ?? "geral",
      title:         (parsed.title as string) || undefined,
      content:       parsed.content as string,
      likes:         Number(parsed.likes) || 8000,
      commentsCount: Number(parsed.commentsCount) || 400,
      sharesCount:   Number(parsed.sharesCount) || 1200,
      comments:      (parsed.comments as unknown[]) ?? [],
    };

    res.json(post);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar notícia de apresentação", details: msg });
  }
});

interface GenerateRumorBody {
  clubName: string;
  season?: string;
  clubLeague?: string;
  clubDescription?: string;
  projeto?: string;
  playersContext?: string;
  squadPositionNeeds?: string;
  customPortal?: CustomPortalPayload;
  fanMoodScore?: number;
  fanMoodLabel?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  squadRoster?: string[];
  backstory?: string;
  lang?: string;
  fanMoodTrend?: string;
  recentCommentsContext?: Array<{ postTitle: string; comment: string; username: string }>;
  fanPersonas?: Array<{ username: string; displayName: string; personality: string; trait: string; recentComment?: string; recentPostTitle?: string }>;
  clubRecordsContext?: string;
  loanContext?: string;
}

router.post("/noticias/generate-rumor", requireAuth, async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!dbUser) { res.status(401).json({ error: "Usuário não encontrado" }); return; }

  const limits = getEffectiveManagerLimits(dbUser.plan, dbUser.playerPlan);
  if (!limits.rumorsEnabled) {
    res.status(403).json({ error: "Rumores de transferência estão disponíveis apenas no Plano Ultra", code: "PLAN_UPGRADE_REQUIRED", requiredPlan: "ultra" });
    return;
  }

  const userPlan = dbUser.plan;

  const {
    clubName, season, clubLeague, clubDescription, projeto, backstory,
    playersContext, squadPositionNeeds, customPortal, fanMoodScore, fanMoodLabel, currentCompetitions, competitionsStatus, squadRoster,
    fanMoodTrend, recentCommentsContext, fanPersonas, clubRecordsContext, loanContext, lang,
  } = req.body as GenerateRumorBody;

  if (!clubName?.trim()) {
    res.status(400).json({ error: "clubName é obrigatório" });
    return;
  }

  const shortClub = clubName.split(" ").slice(0, 2).join(" ");
  const uniqueSeed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const rumorEspnName   = isEnglish(lang) ? "ESPN"    : isSpanish(lang) ? "ESPN Deportes" : "ESPN Brasil";
  const rumorEspnHandle = isEnglish(lang) ? "@espn"  : isSpanish(lang) ? "@espndeportes" : "@espnbrasil";

  const isCustomPortal = !!customPortal;
  const stdPortalName = Math.random() < 0.5 ? "TNT Sports" : rumorEspnName;
  const portalName = isCustomPortal ? customPortal.name : stdPortalName;
  const portalHandle = isCustomPortal
    ? `@${customPortal.name.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, "")}`
    : (stdPortalName === "TNT Sports" ? "@tntsports" : rumorEspnHandle);
  const chosenSource = isCustomPortal ? "custom" : (stdPortalName === "TNT Sports" ? "tnt" : "espn");

  const customPortalSection = isCustomPortal
    ? `\n\nPERFIL DO PORTAL:\nNome: ${customPortal.name}\nDescrição/identidade: ${customPortal.description}\n${TONE_PROMPTS[customPortal.tone] ?? TONE_PROMPTS.serio}\nAdapte TODO o conteúdo ao tom e identidade deste portal.`
    : "";

  const leagueSection = clubLeague ? `\nLiga: ${clubLeague}` : "";
  const competitionsSection = buildCompetitionsLine(currentCompetitions, competitionsStatus);
  const descSection = clubDescription?.trim() ? `\nSobre o clube: ${clubDescription.trim().slice(0, 200)}` : "";
  const projectSection = projeto?.trim() ? `\nProjeto da temporada: "${projeto.trim()}"` : "";
  const backstorySection = backstory?.trim() ? `\nHistórico da carreira: "${backstory.trim().slice(0, 900)}"` : "";
  const squadRosterSection = buildSquadRosterSection(clubName, squadRoster);
  const playersSection = playersContext?.trim()
    ? `\n\nELENCO ATUAL (contexto de desempenho dos jogadores — use para escolher quem vazar no rumor):\n${playersContext.trim()}`
    : "";
  const needsSection = squadPositionNeeds?.trim()
    ? `\n\nPOSIÇÕES COM LACUNA NO ELENCO (possíveis alvos de sondagem):\n${squadPositionNeeds.trim()}`
    : "";

  const rumorLoanSection = loanContext?.trim()
    ? `\n\n${loanContext.trim()}`
    : "";

  const rumorFanMoodSection = (fanMoodScore !== undefined && fanMoodLabel)
    ? buildFanMoodSection(clubName, fanMoodLabel, fanMoodScore)
    : "";
  const rumorFanMoodTrendSection = fanMoodTrend?.trim() ? buildFanMoodTrendSection(fanMoodTrend.trim()) : "";
  const rumorRecentCommentsSection = recentCommentsContext && recentCommentsContext.length > 0 ? buildRecentCommentsSection(recentCommentsContext) : "";
  const rumorPersonasSection = fanPersonas && fanPersonas.length > 0 ? buildFanPersonasSection(fanPersonas) : "";
  const rumorClubRecordsSection = clubRecordsContext?.trim() ? buildClubRecordsSection(clubRecordsContext.trim()) : "";

  const systemPrompt = `Você é um jornalista especialista em mercado de transferências do futebol.
Você escreve posts de RUMORES de transferência no estilo das redes sociais — boato, especulação, bastidores.
Clube: ${clubName}${season ? ` (temporada ${season})` : ""}${leagueSection}${competitionsSection}${descSection}${projectSection}${backstorySection}
Portal: ${portalName} (${portalHandle})
Semente de unicidade: ${uniqueSeed}${rumorLoanSection}${squadRosterSection}${playersSection}${needsSection}${rumorRecentCommentsSection}${rumorPersonasSection}${rumorClubRecordsSection}${rumorFanMoodTrendSection}${rumorFanMoodSection}${customPortalSection}${langInstruction(lang)}`;

  const rumorTypes = [
    `Um clube estrangeiro está monitorando um dos jogadores em destaque do ${shortClub}`,
    `Um clube rival fez uma sondagem por um jogador do ${shortClub}`,
    `O ${shortClub} está sendo sondado sobre um atacante de outro clube para reforçar o elenco`,
    `Agente de um jogador confirmou interesse de clube europeu em atleta do ${shortClub}`,
    `${shortClub} monitora meio-campista cobiçado por outros clubes`,
  ];
  const chosenType = rumorTypes[Math.floor(Math.random() * rumorTypes.length)];

  const rumorCommentLangRule = isEnglish(lang)
    ? `- TODOS os comentários em inglês (en-GB/en-US)\n- displayName = real person name (e.g. "James Wilson", "Sarah Mitchell")\n- username = derived from name (@jameswilson, @sarahmitchell22)`
    : isSpanish(lang)
    ? `- TODOS los comentarios en español (es-ES/es-MX)\n- displayName = nombre real de persona (ej: "Alejandro García", "Laura Jiménez")\n- username = derivado del nombre (@alejandroga, @laurajimenez22)`
    : `- TODOS os comentários em português (pt-BR)\n- displayName = nome real de pessoa (ex: "Rafael Cunha", "Beatriz Moura")\n- username = derivado do nome (@rafaelcunha, @biamoura22)`;

  const userPrompt = `Crie um post de RUMOR de mercado com o tema: "${chosenType}".

REGRAS OBRIGATÓRIAS:
- Tom de bastidores: "fontes próximas ao clube revelam", "segundo informações exclusivas", "a reportagem apurou", "de acordo com pessoas próximas à negociação"
- Use linguagem de rumor genuíno — não confirme nada, mas deixe no ar. Crie suspense.
- Se mencionar um jogador do elenco, escolha com base no desempenho (quem está em boa forma chama atenção)
- Pode inventar nomes de jogadores-alvo externos de forma coerente com o contexto da liga
- Categoria DEVE ser "transferencia"
- O post deve soar como uma reportagem real de mercado, não uma notícia confirmada
- Inclua comentários de torcedores variados: animados, preocupados, céticos, irritados (conforme humor da torcida indicado)

REGRAS DE COMENTARISTAS:
${rumorCommentLangRule}

Responda APENAS com JSON puro (sem markdown, sem code block):
{
  "source": "${chosenSource}",
  "sourceHandle": "${portalHandle}",
  "sourceName": "${portalName}",
  "category": "transferencia",
  "title": "<título em maiúsculas, máx 6 palavras, ex: RUMOR: INTERESSE EUROPEU EM ASTRO>",
  "content": "<legenda no estilo Instagram com tom de rumor — 3-6 parágrafos, emojis, hashtags>",
  "likes": <800 a 50000>,
  "commentsCount": <30 a 600>,
  "sharesCount": <50 a 2000>,
  "comments": [
    {
      "username": "@<handle>",
      "displayName": "<Nome Sobrenome>",
      "content": "<comentário sobre o rumor>",
      "likes": <1 a 2000>,
      "personality": "<otimista|chato|corneteiro|zoeiro|saudosista|neutro>",
      "replies": [
        {
          "username": "@<handle>",
          "displayName": "<Nome Sobrenome>",
          "content": "<reply curto com personalidade>",
          "likes": <1 a 300>,
          "personality": "<personalidade>",
          "replies": []
        }
      ]
    }
  ]
}

Gere 6 a 9 comentários.

REGRAS DE REPLIES — OBRIGATÓRIO:
- 2 a 4 comentários DEVEM ter replies
- Os replies devem ser variados: concordância, discordância, zoeira por opinião contrária ("que análise lixo", "cala boca"), ironia, torcedor de outro clube se intrometendo
- Replies podem gerar subconflitos no mesmo thread
- NUNCA gere replies genéricos como "concordo" sozinhos — sempre adicione personalidade${buildFanNamingRule(clubLeague)}`;

  try {
    const raw = await callNewsWithPlan(userPlan, systemPrompt, userPrompt, 6144);

    let parsed: Record<string, unknown>;
    try {
      const stripped = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
      const jsonMatch = stripped.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : stripped;
      parsed = JSON.parse(jsonStr);
    } catch {
      res.status(500).json({ error: "Resposta inválida da IA", raw });
      return;
    }

    res.json({
      source: (parsed.source as string) ?? chosenSource,
      sourceHandle: (parsed.sourceHandle as string) ?? portalHandle,
      sourceName: (parsed.sourceName as string) ?? portalName,
      category: "transferencia",
      title: (parsed.title as string) || undefined,
      content: parsed.content as string,
      likes: Number(parsed.likes) || 3000,
      commentsCount: Number(parsed.commentsCount) || 80,
      sharesCount: Number(parsed.sharesCount) || 300,
      comments: (parsed.comments as unknown[]) ?? [],
      ...(isCustomPortal ? { customPortalId: customPortal.id } : {}),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar rumor", details: msg });
  }
});

interface GenerateLeakBody {
  clubName: string;
  season?: string;
  clubLeague?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  squadRoster?: string[];
  notificationPreview: string;
  memberName?: string;
  meetingReason?: string;
  customPortal: CustomPortalPayload;
  lang?: string;
}

router.post("/noticias/generate-leak", requireAuth, async (req: AuthRequest, res) => {
  const userPlan = req.user!.plan;

  const {
    clubName, season, clubLeague, currentCompetitions, competitionsStatus, squadRoster,
    notificationPreview, memberName, meetingReason,
    customPortal, lang,
  } = req.body as GenerateLeakBody;

  if (!clubName?.trim() || !notificationPreview?.trim() || !customPortal) {
    res.status(400).json({ error: "clubName, notificationPreview e customPortal são obrigatórios" });
    return;
  }

  const uniqueSeed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const portalHandle = `@${customPortal.name.toLowerCase().replace(/\s+/g, "").replace(/[^a-z0-9]/g, "")}`;
  const leagueSection = clubLeague ? ` (${clubLeague})` : "";
  const competitionsLeakSection = buildCompetitionsLine(currentCompetitions, competitionsStatus);
  const leakRosterSection = buildSquadRosterSection(clubName, squadRoster);
  const tonePrompt = TONE_PROMPTS[customPortal.tone] ?? TONE_PROMPTS.jornalistico;

  const memberSection = memberName ? `\nMembro da diretoria envolvido: ${memberName}` : "";
  const reasonSection = meetingReason ? `\nMotivo/contexto da reunião: ${meetingReason}` : "";

  const systemPrompt = `Você é um jornalista especialista em bastidores de futebol. Você escreve posts no estilo de vazamentos internos — como se fosse uma fonte anônima dentro do clube revelando informações sigilosas.
Portal: ${customPortal.name} (${portalHandle})
${tonePrompt}
Clube: ${clubName}${leagueSection}${competitionsLeakSection}${season ? ` — temporada ${season}` : ""}${leakRosterSection}
Semente de unicidade: ${uniqueSeed}${langInstruction(lang)}`;

  const leakCommentLangRule = isEnglish(lang)
    ? `- ALL comments in English (en-GB/en-US)\n- displayName = real person name (e.g. "James Wilson", "Sarah Mitchell")\n- username = derived from name, short and simple`
    : isSpanish(lang)
    ? `- TODOS los comentarios en español (es-ES/es-MX)\n- displayName = nombre real de persona (ej: "Alejandro García", "Laura Jiménez")\n- username = derivado del nombre, corto y simple`
    : `- TODOS em português (pt-BR)\n- displayName = nome real de pessoa\n- username = derivado do nome, simples`;

  const userPrompt = `Uma reunião interna da diretoria do ${clubName} vazou para a imprensa.

Contexto do que aconteceu nos bastidores:
"${notificationPreview}"${memberSection}${reasonSection}

Crie um post com tom de VAZAMENTO, como se uma fonte anônima dentro do clube tivesse revelado o que aconteceu nos bastidores.

REGRAS OBRIGATÓRIAS:
- Use linguagem de fonte anônima: "segundo apurou a reportagem", "fontes internas revelaram", "de acordo com pessoas próximas à diretoria", "bastidores do ${clubName} estão agitados"
- NÃO revele o diálogo literal da reunião — dê a entender o que aconteceu sem citar falas diretas
- Pode mencionar tensão entre membros, clima interno, pressão por resultados, situação financeira — com base no contexto
- O tom deve ser de furo jornalístico, not boato de WhatsApp
- Categoria DEVE ser "geral"
- Inclua comentários de torcedores reagindo: curiosos, preocupados, irônicos

REGRAS DE COMENTARISTAS:
${leakCommentLangRule}

Responda APENAS com JSON puro (sem markdown, sem code block):
{
  "source": "custom",
  "sourceHandle": "${portalHandle}",
  "sourceName": "${customPortal.name}",
  "category": "geral",
  "title": "<título em maiúsculas, máx 6 palavras, ex: BASTIDORES AGITADOS NA DIRETORIA>",
  "content": "<legenda com tom de vazamento — 3-5 parágrafos, emojis contextuais, hashtags>",
  "likes": <500 a 30000>,
  "commentsCount": <20 a 400>,
  "sharesCount": <30 a 1500>,
  "comments": [
    {
      "username": "@<handle>",
      "displayName": "<Nome Sobrenome>",
      "content": "<comentário reagindo ao vazamento>",
      "likes": <1 a 1500>,
      "personality": "<otimista|chato|corneteiro|zoeiro|saudosista|neutro>",
      "replies": [
        {
          "username": "@<handle>",
          "displayName": "<Nome Sobrenome>",
          "content": "<reply curto com personalidade>",
          "likes": <1 a 300>,
          "personality": "<personalidade>",
          "replies": []
        }
      ]
    }
  ]
}

Gere 5 a 8 comentários.

REGRAS DE REPLIES:
- 2 a 3 comentários devem ter replies
- Varie o tom: concordância, discordância, zoeira, ironia, briga por opinião contrária
- NUNCA gere replies genéricos — sempre adicione personalidade e contexto${buildFanNamingRule(clubLeague)}`;

  try {
    const raw = await callNewsWithPlan(userPlan, systemPrompt, userPrompt, 6144);

    let parsed: Record<string, unknown>;
    try {
      const stripped = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
      const jsonMatch = stripped.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : stripped;
      parsed = JSON.parse(jsonStr);
    } catch {
      res.status(500).json({ error: "Resposta inválida da IA", raw });
      return;
    }

    res.json({
      source: "custom",
      sourceHandle: (parsed.sourceHandle as string) ?? portalHandle,
      sourceName: (parsed.sourceName as string) ?? customPortal.name,
      category: "geral",
      title: (parsed.title as string) || undefined,
      content: parsed.content as string,
      likes: Number(parsed.likes) || 2000,
      commentsCount: Number(parsed.commentsCount) || 60,
      sharesCount: Number(parsed.sharesCount) || 200,
      comments: (parsed.comments as unknown[]) ?? [],
      customPortalId: customPortal.id,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar vazamento", details: msg });
  }
});

interface ImagePromptContext {
  eventType: string;
  playerName?: string;
  opponent?: string;
  streak?: number;
  milestone?: number;
  score?: string;
}

interface GenerateNewsImageBody {
  clubName: string;
  clubLeague?: string;
  imagePromptContext: ImagePromptContext;
  isClassico?: boolean;
  rivalName?: string;
}

function buildNewsImagePrompt(clubName: string, ctx: ImagePromptContext, isClassico?: boolean): string {
  const club = clubName;
  const rival = ctx.opponent ?? "";
  const player = ctx.playerName ?? "";
  const streak = ctx.streak ?? 0;
  const score = ctx.score ?? "";
  const milestone = ctx.milestone ?? 0;

  const baseStyle = `Ultra-cinematic sports card graphic. Dark background with dramatic lighting. Professional sports broadcast aesthetic. Bold and impactful composition. Photorealistic style, high contrast, volumetric lighting. No text, no numbers, no labels in the image.`;

  const prompts: Record<string, string> = {
    hat_trick: `${baseStyle} A football (soccer) player${player ? ` named ${player}` : ""} celebrating a hat-trick on the pitch, holding three fingers up triumphantly, wearing a ${club} jersey. Stadium crowd going wild in the background. Golden confetti raining down. Intense rim lighting, euphoric celebration pose. Electric atmosphere.`,

    goleada_aplicada: `${baseStyle} A dominant football team celebrating a crushing victory, ${club} players in a group hug on the pitch${rival ? ` after defeating ${rival}` : ""}. Scoreboard blurred in the background showing a big win. Fireworks and celebration flares. Team in triumphant formation, arms raised.`,

    virada: `${baseStyle} Dramatic comeback moment in football. ${club} player scoring the winning goal in the second half, fist pumping with intense emotion${rival ? ` against ${rival}` : ""}. Stadium erupting, flares lit in the stands. Backlit by stadium floodlights creating dramatic silhouette. The moment of the comeback, pure drama.`,

    gol_acrescimos: `${baseStyle} Last-minute winner football goal celebration. ${club} player running with arms wide after scoring in injury time. Pitch with stadium lights casting dramatic shadows. Clock showing 90+ in the blurred background. Pure ecstasy, teammates chasing the scorer.`,

    classificacao_penaltis: `${baseStyle} Penalty shootout victory celebration. ${club} goalkeeper diving heroically${rival ? ` against ${rival}` : ""}. Team players running from their positions to celebrate. Intense stadium atmosphere with supporters in the background. Dramatic low angle shot.`,

    invicta: `${baseStyle} ${club} football team celebrating an unbeaten run of ${streak} matches. Players forming a shield wall formation symbolizing defensive strength. Background shows a long corridor of victories. Dramatic dark blue and gold lighting. Epic, cinematic wide shot of the team.`,

    win_streak: `${baseStyle} ${club} players celebrating ${streak} consecutive victories, group celebration on the pitch. Trophies and winning momentum visual metaphor. Fire and energy trails behind the players. Championship-level atmosphere with full stadium in background.`,

    fim_invicta: `${baseStyle} Dramatic, melancholic football scene. ${club} player with head bowed after losing to ${rival}, ending a ${streak}-game unbeaten run. Dark, moody lighting. Rain on the pitch. The weight of defeat. Cinematic, emotional sports photography aesthetic.`,

    lideranca: `${baseStyle} ${club} players celebrating reaching the top of the league table. Number one podium visual. Captain holding up a symbolic trophy or pointing to the sky. Confetti, flares, full stadium celebrating. Golden light from above, triumphant composition.`,

    jogo_maluco: `${baseStyle} Explosive, high-scoring football match between ${club}${rival ? ` and ${rival}` : ""}. Multiple celebration moments collaged dramatically. Goals, emotion, chaos of a thrilling match. Electric blue and orange color explosion. Scoreboard visual showing${score ? ` ${score}` : " high-scoring result"}.`,

    clean_sheet_streak: `${baseStyle} ${club} goalkeeper making a spectacular save, arms fully extended. The net behind untouched. ${streak} clean sheets celebration. Defensive wall standing strong. Dark stadium background with golden goalkeeper gloves catching the light. Wall of defense metaphor.`,

    gol_streak: `${baseStyle} ${player ? player : "A"} football striker${player ? ` of ${club}` : ` wearing ${club} jersey`} celebrating after scoring in ${streak} consecutive matches. Boots on fire visual effect. Golden boot symbolism. Artilheiro on a scoring run, pure joy and determination. Dynamic action pose.`,

    marco_gols: `${baseStyle} ${player ? player : "A striker"} of ${club} celebrating reaching ${milestone} goals this season. Golden Boot trophy symbolism. Number ${milestone} glowing in the stadium lights. Confetti and celebration flares. The moment of the milestone goal. Pure euphoria.`,

    marco_time_gols: `${baseStyle} ${club} team celebrating ${milestone} collective goals this season. Group explosion of joy. Players forming a number shape symbolically. Offensive team power visualization. Stadium packed, flares, celebration colors of the team.`,

    z4: `${baseStyle} Dramatic, tense football atmosphere. ${club} players looking concerned and focused in the dressing room or on the pitch. Dark red warning light aesthetic. Relegation battle visualization. Determined faces, a team fighting for survival. Dark, gritty, urgent mood.`,
  };

  const classicoCover = isClassico
    ? `${baseStyle} Epic rivalry match between ${club} and ${rival}. Two teams clashing in a legendary derby. Flames dividing the pitch, two sets of supporters. Historic rivalry atmosphere. Fire, passion, intensity. Derby day atmosphere.`
    : null;

  return classicoCover ?? prompts[ctx.eventType] ?? `${baseStyle} ${club} football team celebrating a major achievement. Dynamic sports photography. Stadium atmosphere, team in joy.`;
}

router.post("/noticias/generate-image", async (req, res) => {
  const { clubName, imagePromptContext, isClassico, rivalName } = req.body as GenerateNewsImageBody;

  if (!clubName || !imagePromptContext?.eventType) {
    res.status(400).json({ error: "clubName e imagePromptContext.eventType são obrigatórios" });
    return;
  }

  const userKey = (req.headers["x-openai-key"] as string | undefined) ?? "";
  if (!userKey || !userKey.trim().startsWith("sk-")) {
    res.status(402).json({ error: "Chave OpenAI necessária para geração de imagens" });
    return;
  }

  const client = new OpenAI({ apiKey: userKey.trim() });

  const ctxWithRival = isClassico && rivalName
    ? { ...imagePromptContext, opponent: rivalName }
    : imagePromptContext;

  const prompt = buildNewsImagePrompt(clubName, ctxWithRival, isClassico);

  try {
    const response = await client.images.generate({
      model: "dall-e-3",
      prompt,
      n: 1,
      size: "1024x1792",
      quality: "standard",
    });

    const imageUrl = response.data?.[0]?.url;
    if (!imageUrl) {
      res.status(500).json({ error: "Imagem não gerada" });
      return;
    }

    res.json({ imageUrl });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Erro ao gerar imagem", details: msg });
  }
});

export default router;
