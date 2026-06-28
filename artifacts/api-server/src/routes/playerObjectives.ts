import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerAgentObjectivesTable, playerMatchesTable, playerSeasonsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { callDiretoriaChatWithPlan } from "../lib/aiProvider";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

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

    const {
      playerOvr, squadAvgOvr, squadMaxOvr, squadSize,
      lang = "pt", seasonYear = career.currentSeason ?? "", replace = false,
    } = req.body as {
      playerOvr?: number; squadAvgOvr?: number; squadMaxOvr?: number; squadSize?: number;
      lang?: string; seasonYear?: string; replace?: boolean;
    };

    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : null;
    const ovr = Number.isFinite(playerOvr) ? Math.round(playerOvr as number) : null;

    // Role hint from how the player's OVR compares to the squad average.
    let roleHint = "desconhecido";
    if (ovr != null && Number.isFinite(squadAvgOvr)) {
      const diff = ovr - (squadAvgOvr as number);
      if (diff >= 4) roleHint = "acima da média do elenco (peça-chave / craque em potencial)";
      else if (diff <= -5) roleHint = "abaixo da média do elenco (precisa conquistar espaço; reserva/promessa)";
      else roleHint = "na média do elenco (candidato a titular / rotação)";
    }

    const squadLine = Number.isFinite(squadAvgOvr)
      ? `Média de overall do elenco: ${Math.round(squadAvgOvr as number)}${Number.isFinite(squadMaxOvr) ? ` (melhor do elenco: ${Math.round(squadMaxOvr as number)})` : ""}${squadSize ? `, ${squadSize} jogadores` : ""}. Comparação do jogador com o elenco: ${roleHint}.`
      : "Média do elenco não disponível — estime a força do clube pelo nome do clube e pela liga.";

    const previousSeasonBlock = await buildPreviousSeasonContext(careerId, career.playerName, seasonYear);

    const sys = `Você é o AGENTE/EMPRESÁRIO do jogador. Sua tarefa é definir os OBJETIVOS DA TEMPORADA para ele, de forma realista e específica, calibrando a ambição pelo contexto.

DADOS DO JOGADOR:
- Nome: ${career.playerName}
- Posição: ${career.position || "não informada"}
- Idade: ${age ?? "não informada"}
- Overall atual: ${ovr ?? "não informado"}
- Clube: ${career.clubName || "não informado"}
- Liga: ${career.clubLeague || "não informada"}
- Temporada: ${seasonYear || "atual"}
- ${squadLine}

COMO CALIBRAR (muito importante):
- LIGA: o nível/prestígio da liga muda totalmente a meta. Ex.: 8 gols na 3ª divisão inglesa é fácil; 8 gols na Premier League é difícil. Ajuste os números à dificuldade real da liga.
- FORÇA DO CLUBE: clube grande/forte mira título, Champions, topo da tabela; clube pequeno/fraco mira promoção, permanência, meio de tabela, ou se firmar. Use a média do elenco e o nome do clube.
- POSIÇÃO: gere objetivos próprios da posição. Atacante→gols (e assistências); ponta/meia ofensivo→gols+assistências+passes decisivos; meio-campo→assistências, passes-chave, controle; zagueiro/lateral→jogos sem sofrer gol, desarmes, poucos gols sofridos; goleiro→jogos sem sofrer gol, defesas.
- PAPEL DO JOGADOR: se o overall está acima da média do elenco, metas mais ambiciosas (ser decisivo, artilheiro, prêmios). Se está abaixo, metas de evolução (ganhar minutos, ser titular, subir o overall). Considere a idade (jovem com overall baixo = promessa em desenvolvimento, não fracasso).

${previousSeasonBlock}

Gere de 3 a 5 objetivos. Cada objetivo deve ser ESPECÍFICO e MENSURÁVEL (com número quando fizer sentido). ${langLine(lang)}

Responda APENAS com um objeto JSON válido, sem texto extra, no formato:
{"intro":"<mensagem curta em 1ª pessoa do agente apresentando o plano da temporada, 1-2 frases>","objectives":[{"title":"<objetivo curto e mensurável>","description":"<1 frase de contexto/por quê>","category":"<um de: liga | copa | individual | desenvolvimento | time>"}]}`;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: sys },
      { role: "user", content: "Gere os objetivos da temporada agora, em JSON." },
    ];

    const raw = await callDiretoriaChatWithPlan(req.user!.plan ?? "free", messages, 900);
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) { res.status(502).json({ error: "Falha ao gerar objetivos", raw }); return; }

    const parsed = JSON.parse(match[0]) as { intro?: string; objectives?: Array<{ title?: string; description?: string; category?: string }> };
    const list = (parsed.objectives ?? []).filter((o) => o.title && o.title.trim()).slice(0, 6);
    if (list.length === 0) { res.status(502).json({ error: "Nenhum objetivo gerado" }); return; }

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

export default router;
