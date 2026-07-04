import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerTweetsTable, playerMatchesTable, playerTransferInterestsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";
import { checkPlayerAiQuota, incrementPlayerAiUsage, modelPlanFor, getPlayerPlanState } from "../lib/playerPlanLimits";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";

const router = Router();

function langLine(lang?: string): string {
  if (lang === "en") return " Write EVERYTHING (tweets and replies) in English.";
  if (lang === "es") return " Escribe TODO (tweets y respuestas) en español.";
  if (lang === "de") return " Schreibe ALLES (Tweets und Antworten) auf Deutsch.";
  return " Escreva TUDO (tweets e respostas) em português do Brasil.";
}

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db.select().from(playerCareersTable).where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId))).limit(1);
  return c ?? null;
}
type Career = NonNullable<Awaited<ReturnType<typeof ownedCareer>>>;

// Player-focused context the AI reacts to. Identity, standing, performance and
// form come from the shared builder; transfer interest + an optionally attached
// match are social-specific and appended here.
async function buildContext(career: Career, careerId: number, seasonYear: string, matchId?: number): Promise<string> {
  const ctx = await buildPlayerPerfContext(careerId, { seasonYear });
  const base = ctx?.block ?? `JOGADOR: ${career.playerName} (${career.position || "?"}) — clube: ${career.clubName || "?"}.`;

  const interests = await db.select({ club: playerTransferInterestsTable.clubName, status: playerTransferInterestsTable.status }).from(playerTransferInterestsTable).where(eq(playerTransferInterestsTable.playerCareerId, careerId)).limit(5);
  const intStr = interests.length ? `Clubes sondando: ${interests.map((i) => `${i.club} [${i.status}]`).join(", ")}.` : "";

  let attached = "";
  if (matchId && matchId > 0) {
    const [am] = await db.select().from(playerMatchesTable).where(and(eq(playerMatchesTable.id, matchId), eq(playerMatchesTable.playerCareerId, careerId))).limit(1);
    if (am) {
      const r = am.result === "vitoria" ? "Vitória" : am.result === "derrota" ? "Derrota" : "Empate";
      const motm = (am.motm || "").trim().toLowerCase() === career.playerName.trim().toLowerCase();
      attached = `\n\nPARTIDA EM FOCO (a galera está reagindo PRINCIPALMENTE a ela): ${r} ${am.myGoals}x${am.opponentGoals} vs ${am.opponentName} [${am.competition || "—"}] em ${am.date} — atuação do jogador: ${am.goals} gol(s), ${am.assists} assist., nota ${am.rating}${motm ? ", MELHOR EM CAMPO" : ""}.`;
    }
  }

  return `${base}\n${intStr ? intStr + "\n" : ""}${attached}`;
}

router.get("/player/:careerId/tweets", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const tweets = await db.select().from(playerTweetsTable).where(eq(playerTweetsTable.playerCareerId, careerId)).orderBy(desc(playerTweetsTable.createdAt), desc(playerTweetsTable.id));
    res.json({ tweets });
  } catch (err) {
    console.error("[playerSocial] GET:", err);
    res.status(500).json({ error: "Erro ao buscar tweets" });
  }
});

// Generate a batch of tweets about the current situation (+ optional match).
router.post("/player/:careerId/tweets/generate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const { matchId = 0, lang = "pt", seasonYear = career.currentSeason ?? "" } = req.body as { matchId?: number; lang?: string; seasonYear?: string };
    const quota = await checkPlayerAiQuota(req.user!.id);
    if (!quota.ok) {
      res.status(403).json({ error: `Limite de ${quota.limit} gerações de IA por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: quota.plan, limit: quota.limit });
      return;
    }
    const modelPlan = modelPlanFor(quota.aiModel);
    const ctx = await buildContext(career, careerId, seasonYear, matchId);

    const sys = `Você gera um feed estilo X (Twitter) de PESSOAS COMUNS (torcedores do clube, torcedores rivais, jornalistas, analistas, companheiros, neutros) opinando sobre o jogador ${career.playerName} e o clube dele. Tom autêntico de rede social: gírias, emojis, opiniões fortes (elogios, cobranças, zoeira, provocações de rival). Use os dados reais; não invente números absurdos; nunca cite OVR.${langLine(lang)}

CONTEXTO:
${ctx}`;
    const user = `Gere de 6 a 8 tweets DISTINTOS de pessoas diferentes. Varie personas e ângulos. 2 a 4 tweets devem ter uma pequena THREAD de respostas (gente respondendo, concordando, discordando ou provocando).
Responda APENAS JSON válido (sem markdown), um array:
[{
  "authorType": "fa|rival|jornalista|analista|companheiro|neutro",
  "authorName": "Nome Sobrenome",
  "authorHandle": "@handle",
  "verified": true,
  "content": "tweet até 280 caracteres",
  "likes": 1200, "retweets": 90,
  "replies": [ { "authorType": "fa", "authorName": "Nome", "authorHandle": "@h", "verified": false, "content": "resposta", "likes": 30 } ]
}]`;

    const raw = await callNewsWithPlan(modelPlan, sys, user);
    const clean = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    const m = clean.match(/\[[\s\S]*\]/);
    if (!m) { res.status(502).json({ error: "IA retornou formato inválido" }); return; }
    let arr: Array<{ authorType?: string; authorName?: string; authorHandle?: string; verified?: boolean; content?: string; likes?: number; retweets?: number; replies?: unknown[] }>;
    try { arr = JSON.parse(m[0]); } catch { res.status(502).json({ error: "IA retornou formato inválido" }); return; }
    const now = Date.now();
    const date = new Date().toISOString().slice(0, 10);
    const num = (v: unknown, d: number, max: number) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : d);

    const rows = arr.filter((t) => t.content && t.content.trim()).slice(0, 10).map((t, i) => {
      const replies = Array.isArray(t.replies) ? t.replies.slice(0, 6) : [];
      return {
        playerCareerId: careerId, date, seasonYear,
        authorType: (t.authorType ?? "neutro").slice(0, 24),
        authorName: (t.authorName ?? "Torcedor").slice(0, 60),
        authorHandle: ("@" + (t.authorHandle ?? "torcedor").replace(/^@/, "")).slice(0, 40),
        content: t.content!.slice(0, 400),
        likes: num(t.likes, 100, 200000), retweets: num(t.retweets, 20, 100000),
        verified: !!t.verified, isUser: false, liked: false, reposted: false,
        replies: replies.length, repliesJson: JSON.stringify(replies),
        relatedMatchId: matchId && matchId > 0 ? matchId : null,
        createdAt: now - i,
      };
    });
    if (rows.length === 0) { res.status(502).json({ error: "Nenhum tweet gerado" }); return; }
    const inserted = await db.insert(playerTweetsTable).values(rows).returning();
    await incrementPlayerAiUsage(req.user!.id);
    res.json({ tweets: inserted });
  } catch (err) {
    console.error("[playerSocial] generate:", err);
    res.status(500).json({ error: "Erro ao gerar tweets" });
  }
});

// The user posts as the player → AI generates replies reacting to it.
router.post("/player/:careerId/tweets/post", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const { content, lang = "pt", seasonYear = career.currentSeason ?? "" } = req.body as { content: string; lang?: string; seasonYear?: string };
    if (!content?.trim()) { res.status(400).json({ error: "content é obrigatório" }); return; }
    // Best-effort replies to the user's own tweet — use the player's model but
    // don't gate/consume the daily quota (it's a side-effect of posting).
    const { limits: postLimits } = await getPlayerPlanState(req.user!.id);
    const modelPlan = modelPlanFor(postLimits.aiModel);

    let replies: Array<{ authorType: string; authorName: string; authorHandle: string; content: string; likes: number; verified?: boolean }> = [];
    try {
      const ctx = await buildContext(career, careerId, seasonYear);
      const sys = `Você gera RESPOSTAS estilo X (Twitter) ao tweet do jogador ${career.playerName}. Respondem torcedores do clube (apoio/cobrança), torcedores rivais (provocação), jornalistas e neutros. Autêntico, com gírias e emojis.${langLine(lang)}\n\nCONTEXTO:\n${ctx}`;
      const userP = `O jogador ${career.playerName} acabou de tuitar: "${content.trim()}"\nGere de 4 a 7 respostas DISTINTAS reagindo a esse tweet. APENAS JSON (array):\n[{ "authorType": "fa|rival|jornalista|neutro", "authorName": "Nome", "authorHandle": "@h", "verified": false, "content": "resposta", "likes": 30 }]`;
      const raw = await callNewsWithPlan(modelPlan, sys, userP, 2048);
      const mm = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim().match(/\[[\s\S]*\]/);
      if (mm) replies = (JSON.parse(mm[0]) as typeof replies).slice(0, 8);
    } catch { /* replies are best-effort */ }

    const handle = "@" + career.playerName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15);
    const [tweet] = await db.insert(playerTweetsTable).values({
      playerCareerId: careerId, date: new Date().toISOString().slice(0, 10), seasonYear,
      authorType: "self", authorName: career.playerName, authorHandle: handle,
      content: content.trim().slice(0, 400), likes: 0, retweets: 0,
      verified: true, isUser: true, liked: false, reposted: false,
      replies: replies.length, repliesJson: JSON.stringify(replies),
      createdAt: Date.now(),
    }).returning();
    res.json({ tweet });
  } catch (err) {
    console.error("[playerSocial] post:", err);
    res.status(500).json({ error: "Erro ao publicar tweet" });
  }
});

// Like / repost toggle.
router.patch("/player/:careerId/tweets/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    const { liked, reposted } = req.body as { liked?: boolean; reposted?: boolean };
    const [cur] = await db.select().from(playerTweetsTable).where(and(eq(playerTweetsTable.id, id), eq(playerTweetsTable.playerCareerId, careerId))).limit(1);
    if (!cur) { res.status(404).json({ error: "Tweet não encontrado" }); return; }
    const set: Record<string, unknown> = {};
    if (typeof liked === "boolean" && liked !== cur.liked) { set.liked = liked; set.likes = Math.max(0, cur.likes + (liked ? 1 : -1)); }
    if (typeof reposted === "boolean" && reposted !== cur.reposted) { set.reposted = reposted; set.retweets = Math.max(0, cur.retweets + (reposted ? 1 : -1)); }
    if (Object.keys(set).length === 0) { res.json({ tweet: cur }); return; }
    const [updated] = await db.update(playerTweetsTable).set(set).where(eq(playerTweetsTable.id, id)).returning();
    res.json({ tweet: updated });
  } catch (err) {
    console.error("[playerSocial] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar tweet" });
  }
});

router.delete("/player/:careerId/tweets/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    await db.delete(playerTweetsTable).where(and(eq(playerTweetsTable.id, id), eq(playerTweetsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerSocial] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar tweet" });
  }
});

export default router;
