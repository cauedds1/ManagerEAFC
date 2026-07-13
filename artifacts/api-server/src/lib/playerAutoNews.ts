import { db, playerCareersTable, playerMatchesTable, playerNewsFeedTable, usersTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { checkPlayerAiQuota } from "./playerPlanLimits";
import { generatePlayerNewsPost } from "./playerNewsGen";

type PlayerMatchRow = typeof playerMatchesTable.$inferSelect;

interface DetectedEvent {
  /** AI prompt fragment (Portuguese — the output language comes from langInstruction). */
  description: string;
  category: string;
  priority: number;
}

// Player-centric analogue of the manager's autoNewsEngine.detectMatchEvents:
// reads the player's own line in the new match + season history and returns
// the single most newsworthy angle. Always returns something (fallback =
// simple result reaction), mirroring the manager's guaranteed-post behavior.
export function detectPlayerMatchEvent(match: PlayerMatchRow, seasonMatches: PlayerMatchRow[], playerName: string): DetectedEvent {
  const events: DetectedEvent[] = [];
  const vs = match.opponentName;
  const score = `${match.myGoals}x${match.opponentGoals}`;
  const comp = match.competition || "";
  const rating = parseFloat(match.rating) || 0;
  const isMotm = (match.motm || "").trim().toLowerCase() === playerName.trim().toLowerCase();
  const resultWord = match.result === "vitoria" ? "vitória" : match.result === "derrota" ? "derrota" : "empate";

  let redCard = false, injured = false, missedPenalty = false;
  try {
    const e = JSON.parse(match.eventsJson || "{}") as { redCard?: boolean; injured?: boolean; missedPenalty?: boolean };
    redCard = !!e.redCard; injured = !!e.injured; missedPenalty = !!e.missedPenalty;
  } catch { /* ignore */ }

  // Season timeline up to and including this match (chronological).
  const chrono = [...seasonMatches]
    .filter((m) => m.date < match.date || (m.date === match.date && m.id <= match.id))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  const seasonGoals = chrono.reduce((s, m) => s + m.goals, 0);
  const seasonAssists = chrono.reduce((s, m) => s + m.assists, 0);

  // Scoring streak ending at this match.
  let scoringStreak = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    if (chrono[i].goals > 0) scoringStreak++; else break;
  }
  // Drought: consecutive matches without a goal BEFORE this one.
  let drought = 0;
  for (let i = chrono.length - 2; i >= 0; i--) {
    if (chrono[i].goals === 0) drought++; else break;
  }

  // ── Individual drama first ──
  if (injured) {
    events.push({ description: `${playerName} saiu LESIONADO durante ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""}. Notícia de preocupação: gravidade incerta, torcida apreensiva, especulação sobre tempo de recuperação.`, category: "lesao", priority: 96 });
  }
  if (redCard) {
    events.push({ description: `${playerName} foi EXPULSO (cartão vermelho) na ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""}. Notícia de polêmica: o lance da expulsão, reação da torcida (defendendo ou criticando), impacto no time.`, category: "resultado", priority: 92 });
  }
  if (match.goals >= 3) {
    events.push({ description: `HAT-TRICK de ${playerName}! Marcou ${match.goals} gols na ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""}, nota ${match.rating}${isMotm ? ", eleito melhor em campo" : ""}. Notícia de gala: atuação histórica, bola pra casa, torcida em êxtase.`, category: "resultado", priority: 90 });
  } else if (match.goals === 2) {
    events.push({ description: `${playerName} marcou DOIS GOLS na ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""}, nota ${match.rating}${isMotm ? ", melhor em campo" : ""}. Notícia exaltando a atuação decisiva.`, category: "resultado", priority: 78 });
  }
  if (scoringStreak >= 3 && match.goals > 0) {
    events.push({ description: `${playerName} marcou pelo ${scoringStreak}º jogo SEGUIDO (gol na ${resultWord} por ${score} contra ${vs}). Fase artilheira: sequência goleadora em destaque, comparações e hype da torcida.`, category: "resultado", priority: 82 });
  }
  for (const marco of [30, 25, 20, 15, 10, 5]) {
    if (match.goals > 0 && seasonGoals >= marco && seasonGoals - match.goals < marco) {
      events.push({ description: `${playerName} chegou a ${seasonGoals} GOLS na temporada (marco de ${marco}) ao marcar contra ${vs} (${resultWord} por ${score}). Notícia de marco pessoal: números da temporada, artilharia, projeções.`, category: "conquista", priority: 80 });
      break;
    }
  }
  for (const marco of [20, 15, 10, 5]) {
    if (match.assists > 0 && seasonAssists >= marco && seasonAssists - match.assists < marco) {
      events.push({ description: `${playerName} alcançou ${seasonAssists} ASSISTÊNCIAS na temporada (deu ${match.assists} contra ${vs}, ${resultWord} por ${score}). Notícia de garçom: visão de jogo, números de criação.`, category: "conquista", priority: 72 });
      break;
    }
  }
  if (isMotm) {
    events.push({ description: `${playerName} foi eleito MELHOR EM CAMPO na ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""} — ${match.goals} gol(s), ${match.assists} assistência(s), nota ${match.rating}. Notícia destacando a atuação de gala.`, category: "resultado", priority: 74 });
  }
  if (rating >= 8.5) {
    events.push({ description: `Atuação de GALA de ${playerName}: nota ${match.rating} na ${resultWord} por ${score} contra ${vs} (${match.goals} gol(s), ${match.assists} assist.). Notícia elogiosa com os números da partida.`, category: "resultado", priority: 70 });
  } else if (rating > 0 && rating < 5.5) {
    events.push({ description: `Atuação RUIM de ${playerName}: nota ${match.rating} na ${resultWord} por ${score} contra ${vs}. Notícia de cobrança: crítica da imprensa, torcida dividida entre cobrar e defender.`, category: "resultado", priority: 66 });
  }
  if (drought >= 5 && match.goals > 0) {
    events.push({ description: `FIM DO JEJUM: ${playerName} voltou a marcar após ${drought} jogos sem gol, na ${resultWord} por ${score} contra ${vs}. Notícia de alívio e retomada de confiança.`, category: "resultado", priority: 76 });
  }
  if (missedPenalty) {
    events.push({ description: `${playerName} PERDEU UM PÊNALTI na ${resultWord} por ${score} contra ${vs}. Notícia sobre o momento: pressão, reação da torcida${match.result === "derrota" ? ", peso na derrota" : ""}.`, category: "resultado", priority: 68 });
  }

  // ── Team-shaped angles (still narrated around the player) ──
  const diff = match.myGoals - match.opponentGoals;
  if (diff >= 3) {
    events.push({ description: `GOLEADA: ${match.clubName || "o time"} atropelou ${vs} por ${score}${comp ? ` (${comp})` : ""}, com ${playerName} participando (${match.goals} gol(s), ${match.assists} assist., nota ${match.rating}). Notícia do show coletivo com foco no papel do jogador.`, category: "resultado", priority: 64 });
  } else if (diff <= -3) {
    events.push({ description: `VEXAME: derrota por ${score} para ${vs}${comp ? ` (${comp})` : ""}. Notícia de crise com foco em ${playerName} (nota ${match.rating}): cobrança da torcida, análise do desempenho individual no desastre coletivo.`, category: "resultado", priority: 62 });
  }

  // ── Guaranteed fallback: simple result reaction ──
  events.push({
    description: `Reação da mídia à ${resultWord} por ${score} contra ${vs}${comp ? ` (${comp})` : ""}, com foco na atuação de ${playerName}: ${match.goals} gol(s), ${match.assists} assistência(s), nota ${match.rating}, ${match.minutesPlayed} min em campo.`,
    category: "resultado",
    priority: 10,
  });

  events.sort((a, b) => b.priority - a.priority);
  return events[0];
}

// Fire-and-forget hook called after a player match is registered: generates ONE
// media-reaction post about the player's performance. Silently skips when the
// AI quota is exhausted or a post for this match already exists.
export async function runPlayerAutoNews(careerId: number, userId: number, match: PlayerMatchRow, uiLang?: string): Promise<void> {
  // One auto post per match (manual generation may still attach it later).
  const [existing] = await db
    .select({ id: playerNewsFeedTable.id })
    .from(playerNewsFeedTable)
    .where(and(eq(playerNewsFeedTable.playerCareerId, careerId), eq(playerNewsFeedTable.matchId, match.id)))
    .limit(1);
  if (existing) return;

  const quota = await checkPlayerAiQuota(userId);
  if (!quota.ok) return;

  const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
  if (!career) return;

  const seasonMatches = await db
    .select()
    .from(playerMatchesTable)
    .where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.seasonYear, match.seasonYear)))
    .orderBy(desc(playerMatchesTable.date))
    .limit(60);

  const event = detectPlayerMatchEvent(match, seasonMatches, career.playerName);

  // Prefer the CURRENT app language sent by the client; users.lang is only a
  // fallback (it can be stale → posts in a different language than the UI).
  let lang = uiLang;
  if (!lang) {
    const [user] = await db.select({ lang: usersTable.lang }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    lang = user?.lang || "pt";
  }

  const result = await generatePlayerNewsPost({
    careerId, userId, career,
    description: event.description,
    category: event.category,
    source: "auto",
    seasonYear: match.seasonYear,
    lang,
    matchId: match.id,
  });
  if (!result.ok) console.error("[playerAutoNews] generation skipped/failed:", result.status, result.error);
}
