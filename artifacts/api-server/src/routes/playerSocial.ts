import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerTweetsTable, playerMatchesTable, playerTransferInterestsTable, playerSquadMembersTable, squadPlayersTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";
import { checkPlayerAiQuota, incrementPlayerAiUsage, modelPlanFor, getPlayerPlanState } from "../lib/playerPlanLimits";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";
import { marketabilityScore, leagueTier } from "../lib/playerSponsors";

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

/**
 * Real teammate names, so "companheiro" replies come from the actual squad
 * rather than invented ones.
 *
 * Scoped to the squad the post is about. User-added members carry the club they
 * were signed to, and every one of them used to be pooled together regardless —
 * so national-team call-ups (and players left behind at a former club) turned up
 * replying to club matters, which reads as nonsense.
 */
async function realTeammates(career: Career, careerId: number, limit = 5, context: "club" | "national" = "club"): Promise<string[]> {
  const names: string[] = [];
  const national = context === "national";
  const teamId = national ? career.nationalTeamId : career.clubId;
  try {
    if (teamId > 0) {
      const rows = await db.select({ name: squadPlayersTable.name }).from(squadPlayersTable)
        .where(eq(squadPlayersTable.teamId, teamId)).limit(limit * 3);
      for (const r of rows) if (r.name && r.name !== career.playerName) names.push(r.name);
    }
    const added = await db.select({ name: playerSquadMembersTable.name, kind: playerSquadMembersTable.kind, clubId: playerSquadMembersTable.clubId, clubName: playerSquadMembersTable.clubName })
      .from(playerSquadMembersTable).where(eq(playerSquadMembersTable.playerCareerId, careerId)).limit(60);
    const wantedName = (national ? career.nationalTeamName : career.clubName).trim().toLowerCase();
    for (const a of added) {
      if (a.kind !== "added" || !a.name) continue;
      // Match on id when both sides have one; fall back to the club name for
      // custom clubs, which are all stored with clubId 0.
      const sameSquad = teamId > 0 && a.clubId > 0
        ? a.clubId === teamId
        : wantedName.length > 0 && a.clubName.trim().toLowerCase() === wantedName;
      if (sameSquad) names.push(a.name);
    }
  } catch { /* teammates are flavor, never block */ }
  // Spread picks across the roster instead of taking the first N goalkeepers.
  const uniq = [...new Set(names)];
  if (uniq.length <= limit) return uniq;
  const step = Math.max(1, Math.floor(uniq.length / limit));
  return Array.from({ length: limit }, (_, i) => uniq[(i * step + careerId) % uniq.length]);
}

/**
 * Whether a post is about club or country.
 *
 * A post pinned to a match follows that match; a free-form one follows the most
 * recent match played, which is the squad the player is actually with.
 */
async function matchContext(careerId: number, matchId?: number): Promise<"club" | "national"> {
  try {
    if (matchId && matchId > 0) {
      const [m] = await db.select({ ctx: playerMatchesTable.teamContext })
        .from(playerMatchesTable)
        .where(and(eq(playerMatchesTable.id, matchId), eq(playerMatchesTable.playerCareerId, careerId)))
        .limit(1);
      if (m) return m.ctx === "national" ? "national" : "club";
    }
    const [last] = await db.select({ ctx: playerMatchesTable.teamContext })
      .from(playerMatchesTable)
      .where(eq(playerMatchesTable.playerCareerId, careerId))
      .orderBy(desc(playerMatchesTable.date), desc(playerMatchesTable.id))
      .limit(1);
    return last?.ctx === "national" ? "national" : "club";
  } catch { return "club"; }
}

/**
 * The career's own calendar date, not today's.
 *
 * A feed stamped with the real date reads as years out of place in a save that
 * has run several seasons past the present.
 */
async function careerToday(careerId: number): Promise<string> {
  try {
    const [m] = await db.select({ date: playerMatchesTable.date })
      .from(playerMatchesTable)
      .where(eq(playerMatchesTable.playerCareerId, careerId))
      .orderBy(desc(playerMatchesTable.date))
      .limit(1);
    if (m?.date) return m.date;
  } catch { /* fall back to the real date */ }
  return new Date().toISOString().slice(0, 10);
}

// Fame drives HOW MUCH the internet cares; form drives the TONE. Both are
// computed from registered data only (marketability reuses the sponsor engine).
interface Engagement { score: number; fameMult: number; moodLine: string; clubLine: string }
async function buildEngagement(career: Career, careerId: number): Promise<Engagement> {
  let score = 0;
  try { score = await marketabilityScore(careerId); } catch { /* default low fame */ }
  const fameMult = 0.25 + (score / 100) * 2.35; // 0.25× nobody → 2.6× global star

  let moodLine = "";
  try {
    const ctx = await buildPlayerPerfContext(careerId, { recentLimit: 5 });
    const f = ctx?.form;
    moodLine = !f || f.count < 2 ? ""
      : f.avg >= 7.6 ? "FASE: EM ALTA — a torcida está em êxtase: PREDOMINE apoio, hype e pedidos de convocação/renovação (60-70%), com 1-2 haters teimosos."
      : f.avg < 6.2 ? "FASE: EM BAIXA — a torcida está cornetando PESADO: PREDOMINE cobrança, ironia e zoeira (60-70%), com 1-2 fiéis defendendo."
      : "FASE: OSCILANDO — torcida dividida: metade defende, metade corneta, gente discutindo entre si nas respostas.";
  } catch { /* tone directive is optional */ }

  const lt = leagueTier(career.clubLeague ?? "");
  const clubLine = lt === "top"
    ? "ALCANCE: clube GIGANTE de liga top — engajamento enorme, imprensa em cima, rivais provocando, tudo viraliza."
    : lt === "strong"
      ? "ALCANCE: clube grande de liga forte — bom engajamento nacional, cobertura constante."
      : "ALCANCE: clube modesto — engajamento menor e mais local, comentários de nicho (mas fiéis).";
  return { score, fameMult, moodLine, clubLine };
}

const scaleN = (v: number, mult: number, max: number) => Math.max(0, Math.min(max, Math.round(v * mult)));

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
    const eng = await buildEngagement(career, careerId);
    const teammates = await realTeammates(career, careerId, 5, await matchContext(careerId, matchId));

    const sys = `Você gera um feed estilo X (Twitter) de PESSOAS COMUNS (torcedores do clube, torcedores rivais, jornalistas, analistas, companheiros, neutros) opinando sobre o jogador ${career.playerName} e o clube dele. Tom autêntico de rede social: gírias, emojis, opiniões fortes (elogios, cobranças, zoeira, provocações de rival). Use os dados reais; não invente números absurdos; nunca cite OVR.
${eng.moodLine}
${eng.clubLine}${teammates.length ? `\nCOMPANHEIROS DE ELENCO REAIS (se usar a persona "companheiro", use EXATAMENTE um destes nomes, com verified=true): ${teammates.join(", ")}.` : ""}${langLine(lang)}

CONTEXTO:
${ctx}`;
    const batch = eng.score >= 60 ? "de 8 a 10" : eng.score >= 30 ? "de 6 a 8" : "de 4 a 6";
    const user = `Gere ${batch} tweets DISTINTOS de pessoas diferentes. Varie personas e ângulos. 2 a 4 tweets devem ter uma pequena THREAD de respostas (gente respondendo, concordando, discordando ou provocando).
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
    const date = await careerToday(careerId);
    const num = (v: unknown, d: number, max: number) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : d);

    const rows = arr.filter((t) => t.content && t.content.trim()).slice(0, 12).map((t, i) => {
      const replies = Array.isArray(t.replies) ? t.replies.slice(0, 8) : [];
      return {
        playerCareerId: careerId, date, seasonYear,
        authorType: (t.authorType ?? "neutro").slice(0, 24),
        authorName: (t.authorName ?? "Torcedor").slice(0, 60),
        authorHandle: ("@" + (t.authorHandle ?? "torcedor").replace(/^@/, "")).slice(0, 40),
        content: t.content!.slice(0, 400),
        // Fame scales reach: the same tweet gets 50 likes at a small club and
        // 30k at a giant — the AI writes the words, the engine sets the reach.
        likes: scaleN(num(t.likes, 100, 200000), eng.fameMult, 500000),
        retweets: scaleN(num(t.retweets, 20, 100000), eng.fameMult, 200000),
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
    const { content, lang = "pt", seasonYear = career.currentSeason ?? "", photoUrl = "" } = req.body as { content: string; lang?: string; seasonYear?: string; photoUrl?: string };
    const rawPhoto = typeof photoUrl === "string" ? photoUrl.trim().slice(0, 500) : "";
    const photo = /^(https:\/\/|\/api\/)/.test(rawPhoto) ? rawPhoto : "";
    if (!content?.trim() && !photo) { res.status(400).json({ error: "content é obrigatório" }); return; }
    // Replies consume the daily AI quota like /generate does — otherwise
    // posting in a loop is an unlimited free AI call. When the quota is
    // exhausted the tweet still posts, just without AI replies.
    const postQuota = await checkPlayerAiQuota(req.user!.id);
    const { limits: postLimits } = await getPlayerPlanState(req.user!.id);
    const modelPlan = modelPlanFor(postLimits.aiModel);
    const eng = await buildEngagement(career, careerId);
    const teammates = await realTeammates(career, careerId, 5, await matchContext(careerId));

    let replies: Array<{ authorType: string; authorName: string; authorHandle: string; content: string; likes: number; verified?: boolean }> = [];
    if (postQuota.ok) try {
      const ctx = await buildContext(career, careerId, seasonYear);
      const sys = `Você gera RESPOSTAS estilo X (Twitter) ao tweet do jogador ${career.playerName}. Respondem torcedores do clube (apoio/cobrança), torcedores rivais (provocação), jornalistas, neutros e COMPANHEIROS de elenco. Autêntico, com gírias e emojis.
${eng.moodLine}
${eng.clubLine}${teammates.length ? `\nCOMPANHEIROS DE ELENCO REAIS: ${teammates.join(", ")}. Inclua 1-2 respostas de companheiros (authorType "companheiro", verified=true, use EXATAMENTE esses nomes) — tom de parceiro de time (zoeira leve, apoio, emojis).` : ""}${photo ? `\nO tweet inclui uma FOTO postada pelo jogador (treino, jogo, comemoração ou bastidor). Várias respostas devem reagir à foto naturalmente.` : ""}${langLine(lang)}\n\nCONTEXTO:\n${ctx}`;
      const lo = 3 + Math.floor(eng.score / 25);
      const hi = Math.min(12, 5 + Math.floor(eng.score / 12));
      const userP = `O jogador ${career.playerName} acabou de tuitar: "${(content ?? "").trim()}"${photo ? " (com foto)" : ""}\nGere de ${lo} a ${hi} respostas DISTINTAS reagindo a esse tweet. APENAS JSON (array):\n[{ "authorType": "fa|rival|jornalista|companheiro|neutro", "authorName": "Nome", "authorHandle": "@h", "verified": false, "content": "resposta", "likes": 30 }]`;
      const raw = await callNewsWithPlan(modelPlan, sys, userP, 3072);
      const mm = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim().match(/\[[\s\S]*\]/);
      if (mm) {
        replies = (JSON.parse(mm[0]) as typeof replies).slice(0, 12)
          .map((r) => ({ ...r, likes: scaleN(typeof r.likes === "number" ? r.likes : 20, eng.fameMult, 50000) }));
      }
      await incrementPlayerAiUsage(req.user!.id);
    } catch { /* replies are best-effort */ }

    // The player's own post starts with organic reach proportional to fame —
    // a star's selfie doesn't sit at 0 likes.
    const baseLikes = Math.round((80 + Math.random() * 240) * eng.fameMult * (photo ? 1.35 : 1));
    const baseRts = Math.round(baseLikes * (0.12 + Math.random() * 0.1));

    const handle = "@" + career.playerName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15);
    const [tweet] = await db.insert(playerTweetsTable).values({
      playerCareerId: careerId, date: await careerToday(careerId), seasonYear,
      authorType: "self", authorName: career.playerName, authorHandle: handle,
      content: (content ?? "").trim().slice(0, 400), likes: baseLikes, retweets: baseRts,
      verified: true, isUser: true, liked: false, reposted: false,
      replies: replies.length, repliesJson: JSON.stringify(replies),
      photoUrl: photo,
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
