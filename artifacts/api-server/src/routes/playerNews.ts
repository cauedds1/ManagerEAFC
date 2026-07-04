import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerNewsFeedTable, playerMatchesTable, playerTransferInterestsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";
import { checkPlayerAiQuota, incrementPlayerAiUsage, modelPlanFor } from "../lib/playerPlanLimits";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";

const router = Router();

function langInstruction(lang?: string): string {
  if (lang === "en") return `\n\nCRITICAL: Write EVERYTHING (title, content, ALL comments and replies) in English.`;
  if (lang === "es") return `\n\nCRÍTICO: Escribe TODO (título, contenido y TODOS los comentarios) en español.`;
  if (lang === "de") return `\n\nWICHTIG: Schreibe ALLES (Titel, Inhalt, ALLE Kommentare) auf Deutsch.`;
  return `\n\nIMPORTANTE: Escreva TUDO (título, conteúdo e TODOS os comentários) em português do Brasil.`;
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
    const resolvedSource = isCustom ? "custom" : source;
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

    // ── Player-mode AI quota (per plan, separate from manager) ──
    const quota = await checkPlayerAiQuota(req.user!.id);
    if (!quota.ok) {
      res.status(403).json({ error: `Limite de ${quota.limit} gerações de IA por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: quota.plan, limit: quota.limit });
      return;
    }
    const modelPlan = modelPlanFor(quota.aiModel);

    // ── Canonical player context (identity, standing, performance, form) ──
    const ctx = await buildPlayerPerfContext(careerId, { seasonYear });
    if (!ctx) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    const interests = await db.select({ club: playerTransferInterestsTable.clubName, league: playerTransferInterestsTable.leagueName, status: playerTransferInterestsTable.status }).from(playerTransferInterestsTable).where(eq(playerTransferInterestsTable.playerCareerId, careerId)).limit(5);
    const interestStr = interests.length > 0 ? `Clubes interessados/sondando: ${interests.map((i) => `${i.club}${i.league ? ` (${i.league})` : ""} [${i.status}]`).join(", ")}.` : "";

    // ── Fan mood from recent form (drives the praise/criticism ratio) ──
    const f = ctx.form;
    const mood = !f ? ""
      : (f.avg >= 7.5 && f.goals >= 3) || (f.avg >= 7.8) ? "EM ALTA — torcida empolgada: PREDOMINE elogios e hype (60-70%), com 1-2 céticos que ainda duvidam."
      : (f.avg > 0 && f.avg < 6) || (f.goals === 0 && f.l >= 2) ? "EM BAIXA — torcida cobrando: PREDOMINE críticas/cobrança e zoeira (60-70%), com 1-2 que ainda defendem."
      : "OSCILANDO — torcida dividida: EQUILIBRE elogios, cobranças e debate (gente discordando entre si).";
    const formStr = f ? `CLIMA DA TORCIDA: ${mood}` : "";

    // ── Recurring personas + continuity from the last posts ──
    const priorPosts = await db
      .select({ headline: playerNewsFeedTable.headline, category: playerNewsFeedTable.category, commentsJson: playerNewsFeedTable.commentsJson })
      .from(playerNewsFeedTable).where(eq(playerNewsFeedTable.playerCareerId, careerId)).orderBy(desc(playerNewsFeedTable.createdAt)).limit(6);
    const personaMap = new Map<string, { displayName: string; personality: string; last: string; count: number }>();
    for (const p of priorPosts) {
      try {
        const cs = JSON.parse(p.commentsJson || "[]") as Array<{ username?: string; displayName?: string; personality?: string; content?: string; replies?: Array<{ username?: string; displayName?: string; personality?: string; content?: string }> }>;
        const consume = (u?: string, dn?: string, pers?: string, content?: string) => {
          if (!u) return; const ex = personaMap.get(u);
          if (ex) { ex.count++; if (content) ex.last = content; }
          else personaMap.set(u, { displayName: dn || u, personality: pers || "neutro", last: content || "", count: 1 });
        };
        for (const c of cs) { consume(c.username, c.displayName, c.personality, c.content); if (Array.isArray(c.replies)) for (const r of c.replies) consume(r.username, r.displayName, r.personality, r.content); }
      } catch { /* ignore */ }
    }
    const personas = [...personaMap.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 8);
    const personaStr = personas.length
      ? `SEGUIDORES RECORRENTES (reutilize EXATAMENTE estes @handles e mantenha a VOZ/personalidade de cada um — mas eles PODEM mudar de opinião conforme a forma acima; quem elogiava pode cobrar se o jogador caiu, e vice-versa):\n${personas.map(([u, p]) => `- ${u} (${p.displayName}, ${p.personality}) — última fala: "${p.last}"`).join("\n")}`
      : "";
    const recentHeadlinesStr = priorPosts.length
      ? `ÚLTIMAS MANCHETES (continuidade — um comentário pode referenciar uma delas):\n${priorPosts.slice(0, 3).map((p) => `- [${p.category}] ${p.headline}`).join("\n")}`
      : "";

    // ── Attached match: pull ALL data from that specific match ──
    let attachedMatchStr = "";
    if (matchId && matchId > 0) {
      const [am] = await db.select().from(playerMatchesTable).where(and(eq(playerMatchesTable.id, matchId), eq(playerMatchesTable.playerCareerId, careerId))).limit(1);
      if (am) {
        const r = am.result === "vitoria" ? "Vitória" : am.result === "derrota" ? "Derrota" : "Empate";
        const isMotm = (am.motm || "").trim().toLowerCase() === career.playerName.trim().toLowerCase();
        const events: string[] = [];
        try {
          const e = JSON.parse(am.eventsJson || "{}") as { goals?: Array<{ minute?: string; type?: string }>; ownGoal?: boolean; missedPenalty?: boolean; yellowCard?: boolean; redCard?: boolean; injured?: boolean; substituted?: boolean };
          if (Array.isArray(e.goals) && e.goals.length) events.push(`${e.goals.length} gol(s) do jogador (minutos: ${e.goals.map((g) => g.minute || "?").join(", ")})`);
          if (e.ownGoal) events.push("gol contra");
          if (e.missedPenalty) events.push("pênalti perdido");
          if (e.yellowCard) events.push("cartão amarelo");
          if (e.redCard) events.push("cartão vermelho");
          if (e.injured) events.push("saiu LESIONADO");
          if (e.substituted) events.push("foi substituído");
        } catch { /* ignore */ }
        attachedMatchStr = `\n\nPARTIDA ANEXADA (baseie a notícia PRINCIPALMENTE nesta partida, combinando com a descrição do usuário):
- ${r} ${am.myGoals}x${am.opponentGoals} vs ${am.opponentName} | ${am.competition || "—"}${am.stage ? ` (${am.stage})` : ""} | ${am.location === "fora" ? "fora de casa" : "em casa"} | ${am.date}
- Atuação de ${career.playerName}: ${am.goals} gol(s), ${am.assists} assistência(s), nota ${am.rating}, ${am.minutesPlayed} min${isMotm ? ", MELHOR EM CAMPO" : ""}
- Finalizações: ${am.shots} | Passes: ${am.passes} (${am.passesAccuracy}%) | Dribles: ${am.dribbles}${events.length ? `\n- Eventos: ${events.join("; ")}` : ""}`;
      }
    }

    const sourceRule = isCustom
      ? `A fonte é um portal CUSTOMIZADO chamado "${resolvedName}" (${resolvedHandle}). Use OBRIGATORIAMENTE este nome e handle. Tom do portal: ${portalTone || "livre"} — aplique esse tom ao título, à legenda e aos comentários.${portalDesc ? ` Personalidade do portal: ${String(portalDesc).slice(0, 300)}` : ""}`
      : source === "auto"
        ? `Escolha a fonte mais adequada entre: "tnt" (TNT Sports), "espn" (ESPN) ou "fanpage" (torcida do clube).`
        : `A fonte do post é OBRIGATORIAMENTE "${source}".`;

    const systemPrompt = `Você cria posts de NOTÍCIA estilo rede social (Instagram/Twitter) sobre a CARREIRA de um jogador de futebol específico. O foco é SEMPRE o jogador ${career.playerName} — a notícia, o título e os comentários giram em torno DELE.

${ctx.block}
${interestStr ? "- " + interestStr + "\n" : ""}${attachedMatchStr}
${formStr ? "\n" + formStr + "\n" : ""}${personaStr ? "\n" + personaStr + "\n" : ""}${recentHeadlinesStr ? "\n" + recentHeadlinesStr + "\n" : ""}
REGRAS:
- ${sourceRule} Se a fonte for "espn" ou "tnt", use tom JORNALÍSTICO (factual, análise, sem torcer). Se for "fanpage", use tom de TORCEDOR (emocional, gírias, hype ou cobrança).
- Use os dados reais acima. NÃO invente números absurdos. NUNCA cite "overall"/"OVR"/ratings numéricos do jogo.

REALISMO DOS COMENTÁRIOS (MUITO IMPORTANTE — comentários precisam parecer pessoas REAIS, nunca robóticos):
- Cada comentário deve ser ESPECÍFICO: cite o número, o adversário, o lance, a situação. PROIBIDO frase genérica vazia tipo "Que jogador incrível!", "Grande atuação!", "Vamos time!". Se não disser algo concreto, não escreva.
- Varie DE VERDADE: alguns com 2-3 palavras ("vendido kkk", "tá ligado"), outros com 1-2 frases. Use gírias, abreviações (vc, pq, tmj, kkk), emojis na medida certa, às vezes sem maiúscula/pontuação, um ou outro erro leve de digitação. Nada de todos os comentários no mesmo formato.
- Tons DISTINTOS e CONSISTENTES por usuário (otimista, corneteiro, zoeiro, saudosista, rival, jornalista, neutro). Inclua DISCORDÂNCIA: gente debatendo entre si nas replies, um respondendo o outro, sarcasmo, ironia, provocação de rival.
- Siga o CLIMA DA TORCIDA (acima), que reflete a forma e as notas recentes: em alta = mais elogio/hype; em baixa = mais cobrança/zoeira; oscilando = debate dividido. A proporção elogio/crítica DEVE refletir isso.
- SEGUIDORES RECORRENTES: reutilize os mesmos @handles entre posts, mantendo a personalidade — mas eles evoluem e PODEM mudar de ideia conforme o jogador sobe ou cai de rendimento (ex.: quem defendia agora cobra, ou vice-versa). É natural a mesma pessoa aparecer em vários posts.
- Cada post é único; varie formato, emojis e ângulo.${langInstruction(lang)}`;

    const userPrompt = `Crie um post de notícia sobre ${career.playerName}.
${description.trim() ? `Contexto/ângulo pedido pelo usuário: "${description.trim()}"` : "Escolha um ângulo interessante com base nos dados recentes do jogador."}
${category && category !== "auto" ? `Categoria: ${category}` : "Escolha a categoria mais adequada."}

Responda APENAS com JSON válido (sem markdown):
{
  "source": "tnt|espn|fanpage",
  "sourceHandle": "@handle",
  "sourceName": "Nome do Portal",
  "category": "resultado|lesao|transferencia|renovacao|treino|conquista|base|geral",
  "title": "<título curto e impactante, MAIÚSCULAS, até 8 palavras>",
  "content": "<legenda estilo rede social, 2-4 parágrafos curtos, com emojis>",
  "postTag": "" ou "rumor",
  "likes": <número entre 200 e 40000>,
  "commentsCount": <número entre 10 e 600>,
  "sharesCount": <número entre 20 e 2000>,
  "comments": [
    { "username": "@handle", "displayName": "Nome Sobrenome", "content": "comentário único com personalidade", "likes": <1-3000>, "personality": "otimista|corneteiro|zoeiro|saudosista|rival|neutro|jornalista", "replies": [ { "username": "@h", "displayName": "Nome", "content": "resposta", "likes": <1-800>, "personality": "..." } ] }
  ]
}
Gere de 6 a 9 comentários; 2 a 4 deles DEVEM ter replies (com gente respondendo/debatendo). Reaproveite os SEGUIDORES RECORRENTES (mesmos @handles) quando houver, evoluindo a opinião deles conforme a forma atual. Comentários ESPECÍFICOS e variados — nada genérico ou robótico.`;

    const raw = await callNewsWithPlan(modelPlan, systemPrompt, userPrompt);
    const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const match = clean.match(/\{[\s\S]*\}/);
    if (!match) { res.status(502).json({ error: "IA retornou formato inválido" }); return; }
    let parsed: {
      source?: string; sourceHandle?: string; sourceName?: string; category?: string; title?: string; content?: string;
      postTag?: string; likes?: number; commentsCount?: number; sharesCount?: number; comments?: unknown[];
    };
    try { parsed = JSON.parse(match[0]); } catch { res.status(502).json({ error: "IA retornou formato inválido" }); return; }

    const num = (v: unknown, def: number) => (typeof v === "number" && isFinite(v) ? Math.round(v) : def);
    const [post] = await db
      .insert(playerNewsFeedTable)
      .values({
        playerCareerId: careerId,
        seasonYear,
        headline: (parsed.title ?? "").slice(0, 160) || "Notícia",
        body: parsed.content ?? "",
        category: parsed.category ?? (category === "auto" ? "geral" : category),
        lang,
        source: isCustom ? "custom" : (parsed.source ?? (source === "auto" ? "fanpage" : source)),
        sourceHandle: isCustom ? resolvedHandle : (parsed.sourceHandle ?? "").slice(0, 60),
        sourceName: isCustom ? resolvedName : (parsed.sourceName ?? "").slice(0, 80),
        likes: num(parsed.likes, 1200),
        commentsCount: num(parsed.commentsCount, 80),
        sharesCount: num(parsed.sharesCount, 120),
        commentsJson: JSON.stringify(Array.isArray(parsed.comments) ? parsed.comments.slice(0, 12) : []),
        imageUrl: typeof imageUrl === "string" ? imageUrl : "",
        videoUrl: typeof videoUrl === "string" ? videoUrl : "",
        postTag: parsed.postTag === "rumor" ? "rumor" : "",
        matchId: matchId || 0,
        createdAt: Date.now(),
      })
      .returning();

    await incrementPlayerAiUsage(req.user!.id);
    res.json({ post });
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
