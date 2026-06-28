import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerNewsFeedTable, playerMatchesTable, playerInjuriesTable, playerTransferInterestsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";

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

// Rough overall from the saved detailed attributes (average of values).
function overallFromAttrs(json: string): number | null {
  try {
    const v = JSON.parse(json) as Record<string, number>;
    const nums = Object.values(v).filter((n) => typeof n === "number" && n > 0);
    if (nums.length < 5) return null;
    return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
  } catch { return null; }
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
      portalName = "", portalHandle = "", portalTone = "",
      manual = false, title: manualTitle = "", content: manualContent = "",
    } = req.body as {
      description?: string; category?: string; source?: string; seasonYear?: string; lang?: string;
      imageUrl?: string; videoUrl?: string; matchId?: number;
      portalName?: string; portalHandle?: string; portalTone?: string;
      manual?: boolean; title?: string; content?: string;
    };
    const plan = req.user!.plan ?? "free";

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

    // ── Build rich, player-focused context from the database ──
    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : null;
    const ovr = overallFromAttrs(career.attributesDetail ?? "");
    const role = ovr == null ? "papel ainda indefinido"
      : ovr >= 85 ? "estrela / craque do time"
      : ovr >= 78 ? "peça importante / titular"
      : ovr >= 70 ? "jogador de rotação tentando se firmar"
      : "promessa / em desenvolvimento";

    const matches = await db
      .select({ date: playerMatchesTable.date, opponent: playerMatchesTable.opponentName, result: playerMatchesTable.result, myGoals: playerMatchesTable.myGoals, opGoals: playerMatchesTable.opponentGoals, goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, rating: playerMatchesTable.rating, minutes: playerMatchesTable.minutesPlayed, motm: playerMatchesTable.motm, competition: playerMatchesTable.competition, seasonYear: playerMatchesTable.seasonYear })
      .from(playerMatchesTable)
      .where(eq(playerMatchesTable.playerCareerId, careerId))
      .orderBy(desc(playerMatchesTable.date))
      .limit(8);
    const seasonMatches = matches.filter((m) => (m.seasonYear || "") === seasonYear);
    const recentStr = matches.slice(0, 5).map((m) => {
      const r = m.result === "vitoria" ? "V" : m.result === "derrota" ? "D" : "E";
      const motm = (m.motm || "").trim().toLowerCase() === career.playerName.trim().toLowerCase() ? " (MELHOR EM CAMPO)" : "";
      return `- ${m.date} ${r} ${m.myGoals}x${m.opGoals} vs ${m.opponent} [${m.competition || "—"}]: ${m.goals} gol(s), ${m.assists} assist., nota ${m.rating}, ${m.minutes}min${motm}`;
    }).join("\n") || "Sem partidas registradas ainda.";

    let sg = 0, sa = 0, rSum = 0, rN = 0; const sApps = seasonMatches.length;
    for (const m of seasonMatches) { sg += m.goals; sa += m.assists; const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { rSum += r; rN++; } }
    const seasonStr = sApps > 0 ? `Na temporada ${seasonYear}: ${sApps} jogos, ${sg} gols, ${sa} assistências, nota média ${rN ? (rSum / rN).toFixed(2) : "—"}.` : "";

    const activeInjuries = await db.select({ date: playerInjuriesTable.date }).from(playerInjuriesTable).where(and(eq(playerInjuriesTable.playerCareerId, careerId), eq(playerInjuriesTable.status, "active")));
    const injuryStr = activeInjuries.length > 0 ? `O jogador está LESIONADO atualmente (desde ${activeInjuries[0].date}).` : "";

    const interests = await db.select({ club: playerTransferInterestsTable.clubName, league: playerTransferInterestsTable.leagueName, status: playerTransferInterestsTable.status }).from(playerTransferInterestsTable).where(eq(playerTransferInterestsTable.playerCareerId, careerId)).limit(5);
    const interestStr = interests.length > 0 ? `Clubes interessados/sondando: ${interests.map((i) => `${i.club}${i.league ? ` (${i.league})` : ""} [${i.status}]`).join(", ")}.` : "";

    // ── Recent form → fan mood (drives the praise/criticism ratio) ──
    const last5 = matches.slice(0, 5);
    let fw = 0, fd = 0, fl = 0, fg = 0, fa = 0, frs = 0, frn = 0;
    for (const m of last5) {
      if (m.result === "vitoria") fw++; else if (m.result === "empate") fd++; else fl++;
      fg += m.goals; fa += m.assists; const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { frs += r; frn++; }
    }
    const favg = frn ? frs / frn : 0;
    const mood = last5.length === 0 ? ""
      : (favg >= 7.5 && fg >= 3) || (favg >= 7.8) ? "EM ALTA — torcida empolizada: PREDOMINE elogios e hype (60-70%), com 1-2 céticos que ainda duvidam."
      : (favg > 0 && favg < 6) || (fg === 0 && fl >= 2) ? "EM BAIXA — torcida cobrando: PREDOMINE críticas/cobrança e zoeira (60-70%), com 1-2 que ainda defendem."
      : "OSCILANDO — torcida dividida: EQUILIBRE elogios, cobranças e debate (gente discordando entre si).";
    const formStr = last5.length ? `FORMA RECENTE (últimos ${last5.length} jogos): ${fw}V ${fd}E ${fl}D | jogador: ${fg} gols, ${fa} assist., nota média ${favg ? favg.toFixed(2) : "—"}.\nCLIMA DA TORCIDA: ${mood}` : "";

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
      ? `A fonte é um portal CUSTOMIZADO chamado "${resolvedName}" (${resolvedHandle}). Use OBRIGATORIAMENTE este nome e handle. Tom do portal: ${portalTone || "livre"} — aplique esse tom ao título, à legenda e aos comentários.`
      : source === "auto"
        ? `Escolha a fonte mais adequada entre: "tnt" (TNT Sports), "espn" (ESPN) ou "fanpage" (torcida do clube).`
        : `A fonte do post é OBRIGATORIAMENTE "${source}".`;

    const systemPrompt = `Você cria posts de NOTÍCIA estilo rede social (Instagram/Twitter) sobre a CARREIRA de um jogador de futebol específico. O foco é SEMPRE o jogador ${career.playerName} — a notícia, o título e os comentários giram em torno DELE.

PERFIL DO JOGADOR:
- Nome: ${career.playerName}
- Posição: ${career.position || "não informada"} | Idade: ${age ?? "?"} | Nacionalidade: ${career.nationality || "?"}
- Clube atual: ${career.clubName || "?"} | Liga: ${career.clubLeague || "?"}
- Status no elenco: ${role}
${seasonStr ? "- " + seasonStr + "\n" : ""}${injuryStr ? "- " + injuryStr + "\n" : ""}${interestStr ? "- " + interestStr + "\n" : ""}
PARTIDAS RECENTES (mais recente primeiro):
${recentStr}${attachedMatchStr}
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

    const raw = await callNewsWithPlan(plan, systemPrompt, userPrompt);
    const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const match = clean.match(/\{[\s\S]*\}/);
    if (!match) { res.status(502).json({ error: "IA retornou formato inválido", raw: clean.slice(0, 400) }); return; }
    const parsed = JSON.parse(match[0]) as {
      source?: string; sourceHandle?: string; sourceName?: string; category?: string; title?: string; content?: string;
      postTag?: string; likes?: number; commentsCount?: number; sharesCount?: number; comments?: unknown[];
    };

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
