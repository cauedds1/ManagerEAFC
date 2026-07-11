import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAgentObjectivesTable, playerMatchesTable, playerSeasonsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import { checkPlayerAiQuota, incrementPlayerAiUsage, modelPlanFor, getPlayerPlanState } from "../lib/playerPlanLimits";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { buildPlayerPerfContext } from "../lib/playerPerfContext";
import { marketabilityScore } from "../lib/playerSponsors";
import { playerSponsorshipsTable } from "@workspace/db";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

router.get("/player/:careerId/objectives", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const objectives = await db
      .select()
      .from(playerAgentObjectivesTable)
      .where(eq(playerAgentObjectivesTable.playerCareerId, careerId))
      .orderBy(desc(playerAgentObjectivesTable.createdAt));
    res.json({ objectives });
  } catch (err) {
    console.error("[playerObjectives] GET:", err);
    res.status(500).json({ error: "Erro ao buscar objetivos" });
  }
});

router.post("/player/:careerId/objectives", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerAgentObjectivesTable.$inferInsert>;
    const [objective] = await db
      .insert(playerAgentObjectivesTable)
      .values({ ...body, playerCareerId: careerId, createdAt: Date.now() })
      .returning();
    res.json({ objective });
  } catch (err) {
    console.error("[playerObjectives] POST:", err);
    res.status(500).json({ error: "Erro ao criar objetivo" });
  }
});

router.patch("/player/:careerId/objectives/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerAgentObjectivesTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerAgentObjectivesTable)
      .set(body)
      .where(and(eq(playerAgentObjectivesTable.id, id), eq(playerAgentObjectivesTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Objetivo não encontrado" }); return; }
    res.json({ objective: updated });
  } catch (err) {
    console.error("[playerObjectives] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar objetivo" });
  }
});

router.delete("/player/:careerId/objectives/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerAgentObjectivesTable)
      .where(and(eq(playerAgentObjectivesTable.id, id), eq(playerAgentObjectivesTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerObjectives] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar objetivo" });
  }
});

// ── AI: the agent proposes season objectives tailored to the player's
// overall, club, league and squad context (how the player compares to
// teammates), plus their position and age. ──
function langLine(lang?: string): string {
  if (lang === "en") return "Write the intro and all objectives ENTIRELY in English.";
  if (lang === "es") return "Escribe la introducción y todos los objetivos COMPLETAMENTE en español.";
  if (lang === "de") return "Schreibe die Einleitung und alle Ziele AUSSCHLIESSLICH auf Deutsch.";
  return "Escreva a introdução e todos os objetivos SEMPRE em português do Brasil.";
}

/**
 * Builds a "previous season" context block so the agent's new objectives build
 * on the athlete's WHOLE last season — every match, the league finish, and
 * which of last season's objectives were met. Returns "" when this is the
 * player's first season (welcome season → no prior to base goals on).
 */
async function buildPreviousSeasonContext(careerId: number, playerName: string, targetSeason: string): Promise<string> {
  if (!targetSeason) return "";

  const matches = await db
    .select({
      seasonYear: playerMatchesTable.seasonYear,
      result: playerMatchesTable.result,
      myGoals: playerMatchesTable.myGoals,
      opponentGoals: playerMatchesTable.opponentGoals,
      goals: playerMatchesTable.goals,
      assists: playerMatchesTable.assists,
      rating: playerMatchesTable.rating,
      minutes: playerMatchesTable.minutesPlayed,
      motm: playerMatchesTable.motm,
    })
    .from(playerMatchesTable)
    .where(eq(playerMatchesTable.playerCareerId, careerId));

  // Previous season = the most recent label strictly before the target one.
  const priorLabels = Array.from(new Set(matches.map((m) => m.seasonYear).filter((l): l is string => !!l && l < targetSeason))).sort();
  const prevLabel = priorLabels[priorLabels.length - 1];
  if (!prevLabel) return "";

  const prev = matches.filter((m) => m.seasonYear === prevLabel);
  if (prev.length === 0) return "";

  const myName = playerName.trim().toLowerCase();
  let wins = 0, draws = 0, losses = 0, goals = 0, assists = 0, minutes = 0, motm = 0, ratingSum = 0, ratingN = 0;
  for (const m of prev) {
    if (m.result === "vitoria") wins++; else if (m.result === "empate") draws++; else if (m.result === "derrota") losses++;
    goals += m.goals ?? 0; assists += m.assists ?? 0; minutes += m.minutes ?? 0;
    const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { ratingSum += r; ratingN++; }
    if (myName && (m.motm ?? "").trim().toLowerCase() === myName) motm++;
  }
  const avgRating = ratingN ? (ratingSum / ratingN).toFixed(2) : "—";

  // League finish (if the previous season was finalized) + objective outcomes.
  let leagueLine = "";
  try {
    const [seasonRow] = await db
      .select({ summaryJson: playerSeasonsTable.summaryJson })
      .from(playerSeasonsTable)
      .where(and(eq(playerSeasonsTable.playerCareerId, careerId), eq(playerSeasonsTable.label, prevLabel)))
      .limit(1);
    if (seasonRow?.summaryJson) {
      const lg = (JSON.parse(seasonRow.summaryJson) as { league?: { position?: number; totalTeams?: number; points?: number } }).league;
      if (lg?.position) leagueLine = `\n- Posição final na liga: ${lg.position}º${lg.totalTeams ? ` de ${lg.totalTeams}` : ""}${lg.points != null ? `, ${lg.points} pts` : ""}`;
    }
  } catch { /* ignore */ }

  const prevObjs = await db
    .select({ title: playerAgentObjectivesTable.title, status: playerAgentObjectivesTable.status })
    .from(playerAgentObjectivesTable)
    .where(and(eq(playerAgentObjectivesTable.playerCareerId, careerId), eq(playerAgentObjectivesTable.seasonYear, prevLabel)));
  const objLine = prevObjs.length
    ? "\n- Objetivos da temporada passada:\n" + prevObjs.map((o) => `    • [${o.status === "achieved" ? "CUMPRIDO" : o.status === "failed" ? "FALHOU" : "pendente"}] ${o.title}`).join("\n")
    : "";

  return `\n\nTEMPORADA ANTERIOR (${prevLabel}) — leve TODA ela em conta:
- Jogos: ${prev.length} | Gols: ${goals} | Assistências: ${assists} | Minutos: ${minutes}
- Nota média: ${avgRating} | Melhor em campo: ${motm}x
- Resultados: ${wins}V ${draws}E ${losses}D${leagueLine}${objLine}

PROGRESSÃO: defina os objetivos da nova temporada com base na temporada anterior INTEIRA. Se o atleta superou as metas/foi muito bem (muitos gols, notas altas, objetivos cumpridos), mire MAIS ALTO agora. Se foi mal, teve poucos minutos ou falhou objetivos, ajuste para metas realistas de recuperação/evolução. Nem sempre suba tudo — equilibre pelo desempenho real, idade, e contexto do clube/liga.`;
}

router.post("/player/:careerId/objectives/generate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id)))
      .limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const quota = await checkPlayerAiQuota(req.user!.id);
    if (!quota.ok) {
      res.status(403).json({ error: `Limite de ${quota.limit} gerações de IA por dia atingido`, code: "PLAN_LIMIT_REACHED", plan: quota.plan, limit: quota.limit });
      return;
    }
    const modelPlan = modelPlanFor(quota.aiModel);

    const {
      playerOvr, squadAvgOvr, squadMaxOvr, squadSize,
      lang = "pt", seasonYear = career.currentSeason ?? "", replace = false,
    } = req.body as {
      playerOvr?: number; squadAvgOvr?: number; squadMaxOvr?: number; squadSize?: number;
      lang?: string; seasonYear?: string; replace?: boolean;
    };

    // Canonical, server-trusted player context (OVR from attributes, squad from
    // the persisted career fields, plus current form). Client-supplied numbers
    // are only a fallback while the squad strength hasn't been persisted yet.
    const ctx = await buildPlayerPerfContext(careerId, { seasonYear });
    const sAvg = ctx?.squadAvgOvr ?? (Number.isFinite(squadAvgOvr) ? Math.round(squadAvgOvr as number) : null);
    const sMax = ctx?.squadMaxOvr ?? (Number.isFinite(squadMaxOvr) ? Math.round(squadMaxOvr as number) : null);
    const sSize = ctx?.squadSize || squadSize || 0;
    const ovr = ctx?.ovr ?? (Number.isFinite(playerOvr) ? Math.round(playerOvr as number) : null);

    // Fallback squad line, only used when the shared block has no squad strength.
    let roleHint = "desconhecido";
    if (ovr != null && sAvg != null) {
      const diff = ovr - sAvg;
      if (diff >= 4) roleHint = "acima da média do elenco (peça-chave / craque em potencial)";
      else if (diff <= -5) roleHint = "abaixo da média do elenco (precisa conquistar espaço; reserva/promessa)";
      else roleHint = "na média do elenco (candidato a titular / rotação)";
    }
    const fallbackSquadLine = sAvg != null
      ? `- Média de overall do elenco: ${sAvg}${sMax != null ? ` (melhor do elenco: ${sMax})` : ""}${sSize ? `, ${sSize} jogadores` : ""}. Comparação do jogador com o elenco: ${roleHint}.`
      : "- Média do elenco não disponível — estime a força do clube pelo nome e pela liga.";

    const previousSeasonBlock = await buildPreviousSeasonContext(careerId, career.playerName, seasonYear);

    // Commercial + national-team situation: the agent sets image/market goals
    // grounded in the same numbers the sponsorship engine uses — never invented.
    let commercialBlock = "";
    try {
      const score = await marketabilityScore(careerId);
      const deals = await db.select({ status: playerSponsorshipsTable.status, value: playerSponsorshipsTable.valuePerSeason })
        .from(playerSponsorshipsTable)
        .where(eq(playerSponsorshipsTable.playerCareerId, careerId));
      const active = deals.filter((d) => d.status === "active");
      const pending = deals.filter((d) => d.status === "offer").length;
      const annual = active.reduce((sum, d) => sum + d.value, 0);
      commercialBlock = `\nLADO COMERCIAL (real): marketabilidade ${score}/100; patrocínios ativos: ${active.length}${annual ? ` (€${annual} mil/temporada)` : ""}; propostas pendentes: ${pending}; seleção nacional: ${career.nationalTeamName ? `SIM (${career.nationalTeamName})` : "não convocado"}.
- Inclua NO MÁXIMO 1 objetivo de imagem/mercado calibrado nesses números (ex.: subir a marketabilidade a um alvo realista, conquistar um patrocínio de tier maior${career.nationalTeamName ? ", manter o lugar na seleção" : ", conquistar a primeira convocação"}). Os demais objetivos seguem sendo esportivos.`;
    } catch { /* commercial context is optional */ }



    const sys = `Você é o AGENTE/EMPRESÁRIO do jogador. Sua tarefa é definir os OBJETIVOS DA TEMPORADA para ele, de forma realista e específica, calibrando a ambição pelo contexto.

${ctx?.block ?? `DADOS DO JOGADOR:\n- Nome: ${career.playerName}\n- Posição: ${career.position || "?"}\n- Clube: ${career.clubName || "?"} (${career.clubLeague || "?"})`}
${ctx?.squadAvgOvr == null ? fallbackSquadLine + "\n" : ""}- Temporada-alvo: ${seasonYear || "atual"}

COMO CALIBRAR (muito importante):
- LIGA: o nível/prestígio da liga muda totalmente a meta. Ex.: 8 gols na 3ª divisão inglesa é fácil; 8 gols na Premier League é difícil. Ajuste os números à dificuldade real da liga.
- FORÇA DO CLUBE: clube grande/forte mira título, Champions, topo da tabela; clube pequeno/fraco mira promoção, permanência, meio de tabela, ou se firmar. Use a média do elenco e o nome do clube.
- POSIÇÃO: gere objetivos próprios da posição. Atacante→gols (e assistências); ponta/meia ofensivo→gols+assistências+passes decisivos; meio-campo→assistências, passes-chave, controle; zagueiro/lateral→jogos sem sofrer gol, desarmes, poucos gols sofridos; goleiro→jogos sem sofrer gol, defesas.
- PAPEL DO JOGADOR: se o overall está acima da média do elenco, metas mais ambiciosas (ser decisivo, artilheiro, prêmios). Se está abaixo, metas de evolução (ganhar minutos, ser titular, subir o overall). Considere a idade (jovem com overall baixo = promessa em desenvolvimento, não fracasso).

${previousSeasonBlock}
${commercialBlock}

Gere de 3 a 5 objetivos. Cada objetivo deve ser ESPECÍFICO e MENSURÁVEL (com número quando fizer sentido). ${langLine(lang)}

Responda APENAS com um objeto JSON válido, sem texto extra, no formato:
{"intro":"<mensagem curta em 1ª pessoa do agente apresentando o plano da temporada, 1-2 frases>","objectives":[{"title":"<objetivo curto e mensurável>","description":"<1 frase de contexto/por quê>","category":"<um de: liga | copa | individual | desenvolvimento | time>"}]}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: sys },
      { role: "user", content: "Gere os objetivos da temporada agora, em JSON." },
    ];

    const raw = await callDiretoriaChatWithPlan(modelPlan, messages, 900);
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) { res.status(502).json({ error: "Falha ao gerar objetivos — tente novamente" }); return; }

    let parsed: { intro?: string; objectives?: Array<{ title?: string; description?: string; category?: string }> };
    try { parsed = JSON.parse(match[0]); } catch { res.status(502).json({ error: "Falha ao gerar objetivos — tente novamente" }); return; }
    const list = (parsed.objectives ?? []).filter((o) => o.title && o.title.trim()).slice(0, 6);
    if (list.length === 0) { res.status(502).json({ error: "Nenhum objetivo gerado" }); return; }
    await incrementPlayerAiUsage(req.user!.id);

    // Replace prior agent-generated objectives for this season so a re-run
    // doesn't pile up duplicates (only touches this season's pending ones).
    if (replace && seasonYear) {
      await db.delete(playerAgentObjectivesTable).where(and(
        eq(playerAgentObjectivesTable.playerCareerId, careerId),
        eq(playerAgentObjectivesTable.seasonYear, seasonYear),
        eq(playerAgentObjectivesTable.status, "pending"),
      ));
    }

    const now = Date.now();
    const rows = list.map((o, i) => ({
      playerCareerId: careerId,
      title: o.title!.trim().slice(0, 200),
      description: (o.description ?? "").trim().slice(0, 400),
      deadline: "",
      targetClub: career.clubName ?? "",
      targetLeague: career.clubLeague ?? "",
      status: "pending",
      seasonYear,
      category: (o.category ?? "").trim().slice(0, 40),
      createdAt: now + i, // preserve order (newest sort is desc on createdAt)
    }));
    const objectives = await db.insert(playerAgentObjectivesTable).values(rows).returning();

    res.json({ objectives, intro: (parsed.intro ?? "").trim() });
  } catch (err) {
    console.error("[playerObjectives] generate:", err);
    res.status(500).json({ error: "Erro ao gerar objetivos" });
  }
});

// ── Auto-evaluation: compute the season's real numbers deterministically, then
// let the AI map each objective to a verdict (achieved / failed / pending).
// "failed" is only allowed once the season is finalized. ──
router.post("/player/:careerId/objectives/evaluate", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id)))
      .limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const { seasonYear = career.currentSeason ?? "", lang = "pt" } = req.body as { seasonYear?: string; lang?: string };

    // Objectives in scope: this season's (legacy ones with empty season count as current).
    const all = await db
      .select()
      .from(playerAgentObjectivesTable)
      .where(eq(playerAgentObjectivesTable.playerCareerId, careerId));
    const targets = all.filter((o) => (o.seasonYear || seasonYear) === seasonYear);
    if (targets.length === 0) { res.json({ objectives: all }); return; }

    // Season facts from match data.
    const matches = await db
      .select({
        competition: playerMatchesTable.competition,
        stage: playerMatchesTable.stage,
        result: playerMatchesTable.result,
        myGoals: playerMatchesTable.myGoals,
        opponentGoals: playerMatchesTable.opponentGoals,
        goals: playerMatchesTable.goals,
        assists: playerMatchesTable.assists,
        rating: playerMatchesTable.rating,
        minutes: playerMatchesTable.minutesPlayed,
        motm: playerMatchesTable.motm,
        seasonYear: playerMatchesTable.seasonYear,
      })
      .from(playerMatchesTable)
      .where(eq(playerMatchesTable.playerCareerId, careerId));
    const seasonMatches = matches.filter((m) => (m.seasonYear || "") === seasonYear);

    const myName = career.playerName.trim().toLowerCase();
    const agg = { apps: 0, goals: 0, assists: 0, minutes: 0, starts: 0, motm: 0, cleanSheets: 0, wins: 0, draws: 0, losses: 0, ratingSum: 0, ratingN: 0 };
    const byComp: Record<string, { apps: number; goals: number; assists: number; minutes: number; starts: number; stages: Set<string> }> = {};
    for (const m of seasonMatches) {
      const mins = m.minutes ?? 0;
      agg.apps++; agg.goals += m.goals ?? 0; agg.assists += m.assists ?? 0; agg.minutes += mins;
      if (mins >= 60) agg.starts++;
      if (m.opponentGoals === 0) agg.cleanSheets++;
      if (m.result === "vitoria") agg.wins++; else if (m.result === "empate") agg.draws++; else if (m.result === "derrota") agg.losses++;
      const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { agg.ratingSum += r; agg.ratingN++; }
      if (myName && (m.motm ?? "").trim().toLowerCase() === myName) agg.motm++;
      const comp = (m.competition || "—").trim();
      const c = (byComp[comp] ??= { apps: 0, goals: 0, assists: 0, minutes: 0, starts: 0, stages: new Set() });
      c.apps++; c.goals += m.goals ?? 0; c.assists += m.assists ?? 0; c.minutes += mins; if (mins >= 60) c.starts++;
      if (m.stage && m.stage.trim()) c.stages.add(m.stage.trim());
    }
    const avgRating = agg.ratingN ? (agg.ratingSum / agg.ratingN).toFixed(2) : "—";

    // League finish + finalized flag from the season row.
    let leagueLine = "Posição final na liga: não disponível (temporada não finalizada)";
    let finalized = false;
    if (seasonYear) {
      const [row] = await db
        .select({ summaryJson: playerSeasonsTable.summaryJson, finalized: playerSeasonsTable.finalized })
        .from(playerSeasonsTable)
        .where(and(eq(playerSeasonsTable.playerCareerId, careerId), eq(playerSeasonsTable.label, seasonYear)))
        .limit(1);
      finalized = !!row?.finalized;
      if (row?.summaryJson) {
        try {
          const lg = (JSON.parse(row.summaryJson) as { league?: { position?: number; totalTeams?: number } }).league;
          if (lg?.position) leagueLine = `Posição final na liga: ${lg.position}º${lg.totalTeams ? ` de ${lg.totalTeams}` : ""}`;
        } catch { /* ignore */ }
      }
    }

    const compLines = Object.entries(byComp)
      .map(([comp, c]) => `  • ${comp}: ${c.apps} jogos, ${c.goals} gols, ${c.assists} assist., ${c.minutes} min, ${c.starts} como titular (≥60min)${c.stages.size ? `, fases disputadas: ${Array.from(c.stages).join(", ")}` : ""}`)
      .join("\n") || "  (sem partidas registradas)";

    const facts = `FATOS DA TEMPORADA ${seasonYear} (números reais, já calculados — use exatamente estes, não recalcule):
TOTAIS: ${agg.apps} jogos | ${agg.goals} gols | ${agg.assists} assistências | ${agg.minutes} minutos | ${agg.starts} como titular (≥60min) | ${agg.motm}x melhor em campo | ${agg.cleanSheets} jogos sem sofrer gol | nota média ${avgRating} | ${agg.wins}V ${agg.draws}E ${agg.losses}D
POR COMPETIÇÃO:
${compLines}
${leagueLine}
TEMPORADA FINALIZADA: ${finalized ? "SIM" : "NÃO"}`;

    const objList = targets.map((o) => `{"id":${o.id},"objetivo":${JSON.stringify(o.title)}}`).join(",\n");

    const sys = `Você avalia os OBJETIVOS de um jogador de futebol comparando-os com os FATOS reais da temporada. Para cada objetivo, decida o status:
- "achieved" (cumprido): os fatos mostram CLARAMENTE que a meta foi atingida (ex.: meta "5 gols na liga" e ele fez 6+ naquela competição; meta "chegar às oitavas da Champions" e há fases de mata-mata disputadas naquela competição).
- "failed" (falhou): SOMENTE se TEMPORADA FINALIZADA = SIM e a meta NÃO foi atingida.
- "pending" (pendente): a meta ainda não foi atingida MAS a temporada NÃO está finalizada (ainda dá tempo).

Regras: use SOMENTE os números dos fatos, não invente. Se um objetivo for sobre uma competição específica, use os números daquela competição. Na dúvida entre pendente e falhou, escolha "pending" se a temporada não estiver finalizada.

${facts}

OBJETIVOS:
[${objList}]

Responda APENAS com JSON válido: {"verdicts":[{"id":<id>,"status":"achieved|failed|pending"}]}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: sys },
      { role: "user", content: "Avalie agora." },
    ];
    void lang;

    // Evaluation runs on season finalize (infrequent) — use the player's model
    // but don't gate/consume the daily quota so finalizing never blocks.
    const { limits: evalLimits } = await getPlayerPlanState(req.user!.id);
    const raw = await callDiretoriaChatWithPlan(modelPlanFor(evalLimits.aiModel), messages, 600);
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) { res.status(502).json({ error: "Falha ao avaliar — tente novamente" }); return; }
    let parsed: { verdicts?: Array<{ id?: number; status?: string }> };
    try { parsed = JSON.parse(match[0]); } catch { res.status(502).json({ error: "Falha ao avaliar — tente novamente" }); return; }

    const validStatus = new Set(["achieved", "failed", "pending"]);
    const byId = new Map(targets.map((o) => [o.id, o]));
    for (const v of parsed.verdicts ?? []) {
      if (v.id == null || !validStatus.has(v.status ?? "")) continue;
      let status = v.status as string;
      if (status === "failed" && !finalized) status = "pending"; // never fail mid-season
      const current = byId.get(v.id);
      if (current && current.status !== status) {
        await db.update(playerAgentObjectivesTable)
          .set({ status })
          .where(and(eq(playerAgentObjectivesTable.id, v.id), eq(playerAgentObjectivesTable.playerCareerId, careerId)));
      }
    }

    const objectives = await db
      .select()
      .from(playerAgentObjectivesTable)
      .where(eq(playerAgentObjectivesTable.playerCareerId, careerId))
      .orderBy(desc(playerAgentObjectivesTable.createdAt));
    res.json({ objectives });
  } catch (err) {
    console.error("[playerObjectives] evaluate:", err);
    res.status(500).json({ error: "Erro ao avaliar objetivos" });
  }
});

export default router;
