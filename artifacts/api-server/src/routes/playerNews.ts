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

    const { description = "", category = "auto", source = "auto", seasonYear = career.currentSeason ?? "", lang = "pt", imageUrl = "" } = req.body as {
      description?: string; category?: string; source?: string; seasonYear?: string; lang?: string; imageUrl?: string;
    };
    const plan = req.user!.plan ?? "free";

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

    const sourceRule = source === "auto"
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
${recentStr}

REGRAS:
- ${sourceRule} Se a fonte for "espn" ou "tnt", use tom JORNALÍSTICO (factual, análise, sem torcer). Se for "fanpage", use tom de TORCEDOR (emocional, gírias, hype ou cobrança).
- Use os dados reais acima. NÃO invente números absurdos. NUNCA cite "overall"/"OVR"/ratings numéricos do jogo.
- Os comentários reagem AO JOGADOR: misture torcedores do clube (otimistas, corneteiros, zoeiros, saudosistas), jornalistas neutros e torcedores rivais (provocando ou reconhecendo). Dê personalidades distintas e consistentes.
- Cada post deve ser único; varie formato, emojis e ângulo.${langInstruction(lang)}`;

    const userPrompt = `Crie um post de notícia sobre ${career.playerName}.
${description.trim() ? `Contexto/ângulo pedido pelo usuário: "${description.trim()}"` : "Escolha um ângulo interessante com base nos dados recentes do jogador."}
${category && category !== "auto" ? `Categoria: ${category}` : "Escolha a categoria mais adequada."}

Responda APENAS com JSON válido (sem markdown):
{
  "source": "tnt|espn|fanpage",
  "sourceHandle": "@handle",
  "sourceName": "Nome do Portal",
  "category": "desempenho|transferencia|lesao|premio|marco|renovacao|geral",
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
Gere de 6 a 9 comentários; 2 a 4 deles DEVEM ter replies.`;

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
        source: parsed.source ?? (source === "auto" ? "fanpage" : source),
        sourceHandle: (parsed.sourceHandle ?? "").slice(0, 60),
        sourceName: (parsed.sourceName ?? "").slice(0, 80),
        likes: num(parsed.likes, 1200),
        commentsCount: num(parsed.commentsCount, 80),
        sharesCount: num(parsed.sharesCount, 120),
        commentsJson: JSON.stringify(Array.isArray(parsed.comments) ? parsed.comments.slice(0, 12) : []),
        imageUrl: typeof imageUrl === "string" ? imageUrl : "",
        postTag: parsed.postTag === "rumor" ? "rumor" : "",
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
