import type { SquadPlayer } from "@/lib/squadCache";
import { getAllPlayerStats, getAllPlayerOverrides } from "@/lib/playerStatsStorage";
import type { FanMoral, Mood, PlayerOverride, PlayerSeasonStats } from "@/types/playerStats";
import type { MatchRecord } from "@/types/match";
import type { PlayerHistoricalRecord } from "./playerHistoryStorage";
import { buildPlayerLegacyLine } from "./playerHistoryStorage";
import type { TransferRecord } from "@/types/transfer";
import { ratingTier } from "@/lib/ratingScale";

function avgRatings(ratings: number[]): number {
  if (ratings.length === 0) return 6.5;
  return ratings.reduce((a, b) => a + b, 0) / ratings.length;
}

function formLabel(avg: number, count: number): string {
  if (count < 2) return "poucos jogos";
  avg = ratingTier(avg);
  if (avg >= 7.8) return "ótima";
  if (avg >= 7.0) return "boa";
  if (avg >= 6.0) return "regular";
  if (avg >= 5.0) return "ruim";
  return "péssima";
}

function moodPtBr(m: Mood): string {
  const map: Record<Mood, string> = {
    excelente: "excelente",
    bom: "bem",
    neutro: "neutro",
    insatisfeito: "insatisfeito",
    irritado: "irritado",
  };
  return map[m] ?? "neutro";
}

function fanMoralPtBr(fm: FanMoral): string {
  const map: Record<FanMoral, string> = {
    idolo: "Ídolo",
    querido: "Querido",
    neutro: "Neutro",
    contestado: "Contestado",
    vaiado: "Vaiado",
  };
  return map[fm] ?? "Neutro";
}

export function calcSquadAvgOvr(
  allPlayers: SquadPlayer[],
  allOverrides: Record<number, PlayerOverride>,
): number | null {
  const ovrs = allPlayers
    .map((p) => allOverrides[p.id]?.overall)
    .filter((o): o is number => o != null && o > 0);
  if (ovrs.length === 0) return null;
  return Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length);
}

function relativeOvrLabel(ovr: number, squadAvg: number): string {
  const diff = ovr - squadAvg;
  if (diff >= 7) return "estrela do elenco";
  if (diff >= 3) return "acima da média do elenco";
  if (diff >= -2) return "na média do elenco";
  return "abaixo da média do elenco";
}

function isDefender(pos: string): boolean {
  return pos === "DEF" || pos === "GOL" || pos === "Defensor" || pos === "Goleiro";
}

export interface PlayerContextItem {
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
  isBench: boolean;
  benchRatio: number;
  overall?: number;
  ovrRelative?: string;
  ovrTrend?: string;
  age?: number;
  number?: number;
  consecutivePoorRatings?: number;
}

export function playerDisplayName(p: { name: string; position?: string; number?: number }): string {
  const isAbbreviated = /^[A-Z]\.?$/.test(p.name.trim()) || p.name.trim().length <= 2;
  if (!isAbbreviated) return p.name;
  const parts: string[] = [];
  if (p.number) parts.push(`nº${p.number}`);
  if (p.position) parts.push(p.position);
  return parts.length > 0 ? `${p.name} (${parts.join(", ")})` : p.name;
}

export function buildPlayerPerformanceContext(
  seasonId: string,
  allPlayers: SquadPlayer[],
  careerId?: string,
): PlayerContextItem[] {
  const allStats = getAllPlayerStats(seasonId);
  const allOverrides = getAllPlayerOverrides(careerId ?? seasonId);
  const items: PlayerContextItem[] = [];

  const squadAvg = calcSquadAvgOvr(allPlayers, allOverrides);

  for (const player of allPlayers) {
    const stats = allStats[player.id];
    if (!stats) continue;
    const totalApps = (stats.matchesAsStarter ?? 0) + (stats.matchesAsSubstitute ?? 0);
    if (totalApps === 0) continue;

    const recent = (stats.recentRatings ?? []).slice(-8);
    const ratingAvg = avgRatings(recent);
    const form = formLabel(ratingAvg, recent.length);

    const incidents: string[] = [];
    if ((stats.totalOwnGoals ?? 0) > 0) incidents.push(`${stats.totalOwnGoals} gol(s) contra`);
    if ((stats.totalMissedPenalties ?? 0) > 0) incidents.push(`${stats.totalMissedPenalties} pênalti(s) perdido(s)`);
    if ((stats.yellowCards ?? 0) >= 3) incidents.push(`${stats.yellowCards} cartões amarelos`);
    if ((stats.redCards ?? 0) > 0) incidents.push(`${stats.redCards} expulsão(ões)`);
    if (stats.fanMoral === "vaiado") incidents.push("vaiado pela torcida");
    else if (stats.fanMoral === "idolo") incidents.push("ídolo da torcida");
    if (stats.mood === "irritado") incidents.push("humor irritado");

    const override = allOverrides[player.id];
    const overall = override?.overall;
    const pos = player.positionPtBr ?? player.position ?? "";

    let ovrRelative: string | undefined;
    let ovrTrend: string | undefined;

    if (overall != null && squadAvg != null) {
      ovrRelative = relativeOvrLabel(overall, squadAvg);
      const isBelowAvg = ovrRelative === "abaixo da média do elenco";

      if (!isDefender(pos) && isBelowAvg && totalApps >= 5 && (form === "ótima" || form === "boa")) {
        incidents.push("revelação/surpresa da temporada");
      } else if (isDefender(pos) && isBelowAvg && totalApps >= 5 && form === "ótima") {
        incidents.push("revelação da zaga/goleiro");
      }
    }

    if (overall != null && override?.ovrHistory && override.ovrHistory.length > 0) {
      const prevOvr = override.ovrHistory[override.ovrHistory.length - 1].ovr;
      const delta = overall - prevOvr;
      if (delta > 0) ovrTrend = `em ascensão (+${delta})`;
      else if (delta < 0) ovrTrend = `em queda (${delta})`;
    }

    const onlyNeutral = form === "regular" && incidents.length === 0 &&
      stats.fanMoral === "neutro" && stats.mood === "neutro" &&
      (stats.goals ?? 0) + (stats.assists ?? 0) < 3;
    if (onlyNeutral && totalApps < 5) continue;

    const starters = stats.matchesAsStarter ?? 0;
    const subs = stats.matchesAsSubstitute ?? 0;
    const benchRatio = totalApps > 0 ? subs / totalApps : 0;
    const isBench = subs > starters && totalApps >= 3;

    const allRatings = stats.recentRatings ?? [];
    let consecutivePoorRatings = 0;
    for (let i = allRatings.length - 1; i >= 0; i--) {
      if (ratingTier(allRatings[i]) < 6.5) consecutivePoorRatings++;
      else break;
    }

    items.push({
      name: player.name,
      position: pos,
      form,
      avgRating: Math.round(ratingAvg * 10) / 10,
      fanMoral: fanMoralPtBr(stats.fanMoral ?? "neutro"),
      mood: moodPtBr(stats.mood ?? "neutro"),
      goals: stats.goals ?? 0,
      assists: stats.assists ?? 0,
      appearances: totalApps,
      incidents,
      isBench,
      benchRatio: Math.round(benchRatio * 100) / 100,
      overall,
      ovrRelative,
      ovrTrend,
      age: player.age,
      number: player.number,
      consecutivePoorRatings: consecutivePoorRatings > 0 ? consecutivePoorRatings : undefined,
    });
  }

  items.sort((a, b) => {
    const scoreA = a.incidents.length + (a.fanMoral !== "Neutro" ? 2 : 0) + (a.goals + a.assists) * 0.1;
    const scoreB = b.incidents.length + (b.fanMoral !== "Neutro" ? 2 : 0) + (b.goals + b.assists) * 0.1;
    return scoreB - scoreA;
  });

  return items.slice(0, 15);
}

export function buildPlayerContextString(
  items: PlayerContextItem[],
  playerHistory?: Record<string, PlayerHistoricalRecord>,
): string {
  if (items.length === 0) return "";

  const formatPlayer = (p: PlayerContextItem): string => {
    const ovrStr =
      p.overall != null
        ? ` | OVR ${p.overall}${p.ovrRelative ? ` (${p.ovrRelative})` : ""}${p.ovrTrend ? `, ${p.ovrTrend}` : ""}`
        : "";
    const incStr = p.incidents.length > 0 ? ` | ${p.incidents.join(", ")}` : "";
    const poorStr =
      p.consecutivePoorRatings && p.consecutivePoorRatings >= 2
        ? ` | ${p.consecutivePoorRatings} jogos seguidos mal`
        : "";
    const displayName = playerDisplayName(p);
    let line = `  - ${displayName} (${p.position}): nota ${p.avgRating} [${p.form}]${ovrStr} | moral: ${p.fanMoral} | ${p.goals}G ${p.assists}A${poorStr}${incStr}`;
    if (playerHistory) {
      const record = playerHistory[p.name];
      if (record && record.seasons.length > 0) {
        const legacy = buildPlayerLegacyLine(record, p.goals, p.avgRating);
        if (legacy) line += `\n${legacy}`;
      }
    }
    return line;
  };

  const MIN_APPS = 3;
  const usedNames = new Set<string>();
  const sections: string[] = [];

  const topPerformers = [...items]
    .filter((p) => p.appearances >= MIN_APPS && ratingTier(p.avgRating) >= 7.0)
    .sort((a, b) => b.avgRating - a.avgRating)
    .slice(0, 5);
  if (topPerformers.length > 0) {
    sections.push("🔥 MELHORES EM FORMA (nota alta recente — torcida elogia):");
    topPerformers.forEach((p) => { sections.push(formatPlayer(p)); usedNames.add(p.name); });
  }

  const struggling = [...items]
    .filter((p) => p.appearances >= MIN_APPS && ratingTier(p.avgRating) < 6.0 && !usedNames.has(p.name))
    .sort((a, b) => a.avgRating - b.avgRating)
    .slice(0, 4);
  if (struggling.length > 0) {
    sections.push("\n⚠️ EM MÁ FASE (nota baixa — torcida cobra):");
    struggling.forEach((p) => { sections.push(formatPlayer(p)); usedNames.add(p.name); });
  }

  const stars = [...items]
    .filter(
      (p) =>
        p.overall != null &&
        !usedNames.has(p.name) &&
        (p.ovrRelative === "estrela do elenco" || p.ovrRelative === "acima da média do elenco"),
    )
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))
    .slice(0, 3);
  if (stars.length > 0) {
    sections.push("\n⭐ ESTRELAS DO ELENCO (maior potencial — torcida conhece e tem expectativa alta):");
    stars.forEach((p) => { sections.push(formatPlayer(p)); usedNames.add(p.name); });
  }

  const others = items.filter((p) => !usedNames.has(p.name)).slice(0, 5);
  if (others.length > 0) {
    sections.push("\nDEMAIS DESTAQUES:");
    others.forEach((p) => sections.push(formatPlayer(p)));
  }

  return sections.join("\n");
}

/**
 * Builds a rich multi-season player history string for the AI prompt.
 * Each player gets a season-by-season breakdown, career totals, and a
 * historical quality tag — enabling the AI to generate historically-aware
 * fan comments (e.g. "Nazarenko fez 36 gols e nos levou ao acesso, mas hoje…").
 */
export function buildPlayerHistoryContextString(
  playerHistory: Record<string, PlayerHistoricalRecord>,
  currentSquadNames?: Set<string>,
): string {
  // Only include players with meaningful history
  const entries = Object.values(playerHistory).filter(
    (r) =>
      r.seasons.length >= 1 &&
      (r.totalGoals >= 5 || r.totalAssists >= 5 || r.totalAppearances >= 10 || r.seasons.length >= 2),
  );

  if (entries.length === 0) return "";

  // Assign narrative interest score so the most "story-rich" players come first
  const arcInterest = (r: PlayerHistoricalRecord): number => {
    const arcs = r.seasons.map((s) => s.narrativeArc);
    if (arcs.includes("lenda consolidada")) return 5;
    if (arcs.includes("ídolo em declínio")) return 4;
    if (arcs.includes("volta por cima")) return 3;
    if (arcs.includes("revelação")) return 3;
    if (arcs.includes("decepção histórica")) return 2;
    if (arcs.includes("promessa não cumprida")) return 2;
    return 1;
  };

  entries.sort((a, b) => {
    // Current squad players get priority — they're the ones fans comment about
    const aInSquad = currentSquadNames?.has(a.playerName) ? 1 : 0;
    const bInSquad = currentSquadNames?.has(b.playerName) ? 1 : 0;
    if (aInSquad !== bInSquad) return bInSquad - aInSquad;
    const arcDiff = arcInterest(b) - arcInterest(a);
    if (arcDiff !== 0) return arcDiff;
    return b.totalAppearances - a.totalAppearances;
  });

  const top = entries.slice(0, 15);
  const lines: string[] = [];

  for (const record of top) {
    const { playerName, position, seasons, totalGoals, totalAssists, totalAppearances, nickname } = record;
    const pos = position ?? "?";

    const headerParts: string[] = [`[${playerName}] | ${pos}`];
    if (nickname) headerParts.push(`apelido: "${nickname}"`);
    lines.push(headerParts.join(" — "));

    // Season-by-season breakdown
    for (const s of seasons) {
      const arc = s.narrativeArc ? ` → "${s.narrativeArc}"` : "";
      lines.push(`  ${s.seasonName}: ${s.goals}G ${s.assists}A ${s.appearances}app nota ${s.avgRating}${arc}`);
    }

    // Career totals + bench-warmer tag
    const avgSeasonApps = seasons.length > 0 ? Math.round(totalAppearances / seasons.length) : 0;
    const benchTag = avgSeasonApps < 8 && seasons.length >= 2 ? " — banco frequente" : "";
    lines.push(`  Carreira total: ${totalGoals}G ${totalAssists}A ${totalAppearances}app${benchTag}`);

    // Historical average rating (only when 2+ qualified seasons)
    if (seasons.length >= 2) {
      const qualifiedSeasons = seasons.filter((s) => s.appearances >= 5);
      if (qualifiedSeasons.length >= 2) {
        const historicalAvg =
          Math.round(
            (qualifiedSeasons.reduce((acc, s) => acc + s.avgRating, 0) / qualifiedSeasons.length) * 10,
          ) / 10;
        const qualityTag =
          ratingTier(historicalAvg) >= 7.0
            ? "jogador reconhecido de qualidade"
            : ratingTier(historicalAvg) >= 6.0
              ? "desempenho irregular"
              : "histórico fraco — torcida sem paciência";
        lines.push(`  Nota histórica média: ${historicalAvg} — ${qualityTag}`);
      }
    }

    lines.push(""); // blank separator between players
  }

  return lines.join("\n").trim();
}

export function buildSquadOvrContext(
  allPlayers: SquadPlayer[],
  overrides: Record<number, PlayerOverride>,
): string {
  const squadAvg = calcSquadAvgOvr(allPlayers, overrides);
  if (squadAvg == null) return "";

  const withOvr = allPlayers
    .map((p) => ({ player: p, ovr: overrides[p.id]?.overall ?? 0 }))
    .filter((x) => x.ovr > 0)
    .sort((a, b) => b.ovr - a.ovr);

  if (withOvr.length === 0) return "";

  const top3 = withOvr.slice(0, 3).map(({ player, ovr }) => {
    const rel = relativeOvrLabel(ovr, squadAvg);
    const pos = player.positionPtBr ?? player.position;
    return `  • ${player.name} (${pos}) OVR ${ovr} — ${rel}`;
  });

  const lines = [
    `Média de OVR do elenco: ${squadAvg}`,
    `Total de jogadores com OVR definido: ${withOvr.length}`,
    `Destaques do elenco por OVR:`,
    ...top3,
  ];

  return lines.join("\n");
}

function recentAvgRating(stats: PlayerSeasonStats | undefined, last = 5): number | null {
  if (!stats?.recentRatings?.length) return null;
  const slice = stats.recentRatings.slice(-last);
  return Math.round((slice.reduce((a, b) => a + b, 0) / slice.length) * 10) / 10;
}

export function buildLoanContextString(transfers: TransferRecord[]): string {
  const activeLoans = transfers.filter((t) => t.type === "emprestimo" && !t.loanEnded && !t.windowPending);
  const incomingLoans = activeLoans.filter((t) => t.loanDirection === "entrada");
  const outgoingLoans = activeLoans.filter((t) => t.loanDirection === "saida");

  if (incomingLoans.length === 0 && outgoingLoans.length === 0) return "";

  const lines: string[] = [
    "SITUAÇÃO DE EMPRÉSTIMOS NO ELENCO (CRÍTICO — leia antes de mencionar qualquer jogador emprestado):",
  ];

  if (incomingLoans.length > 0) {
    lines.push("\nEmprestados AO clube (pertencem ao clube de origem — voltarão ao final do empréstimo a menos que o clube exerça a opção de compra):");
    for (const t of incomingLoans) {
      const dur = t.loanDuration ? `, duração: ${t.loanDuration}` : "";
      const club = t.fromClub ? `, origem: ${t.fromClub}` : "";
      lines.push(`  - ${t.playerName} (${t.playerPositionPtBr})${club}${dur}`);
    }
    lines.push(
      "\n  ⚠️ REGRA NARRATIVA OBRIGATÓRIA para estes jogadores: NUNCA os trate como permanentes do elenco." +
      " Use linguagem como: \"emprestado pelo [clube de origem]\", \"ao fim do período de empréstimo\"," +
      " \"caso o clube exerça a opção de compra\", \"retorno ao [clube de origem]\"." +
      " Se mencionar possível saída, diga \"ao fim do empréstimo\" ou \"caso o clube não ative a opção de compra\" — NUNCA apenas \"saída\" ou \"transfer\".",
    );
  }

  if (outgoingLoans.length > 0) {
    lines.push("\nCedidos POR empréstimo pelo clube (pertencem ao clube mas atuam em outro time temporariamente):");
    for (const t of outgoingLoans) {
      const dur = t.loanDuration ? `, duração: ${t.loanDuration}` : "";
      const club = t.toClub ? `, destino: ${t.toClub}` : "";
      lines.push(`  - ${t.playerName} (${t.playerPositionPtBr})${club}${dur}`);
    }
    lines.push(
      "\n  ℹ️ Estes jogadores pertencem ao clube mas não estão no dia a dia." +
      " Ao mencionar possível retorno ou saída definitiva, use linguagem de empréstimo.",
    );
  }

  return lines.join("\n");
}

export function buildStartingXIContext(
  allMatches: MatchRecord[],
  currentMatch: MatchRecord,
  allPlayers: SquadPlayer[],
  seasonStats: Record<number, PlayerSeasonStats>,
  allOverrides: Record<number, PlayerOverride>,
): string {
  const sorted = [...allMatches].sort((a, b) => a.createdAt - b.createdAt);
  const prevMatches = sorted.filter((m) => m.id !== currentMatch.id).slice(-7);

  if (prevMatches.length < 3) return "";

  const squadAvg = calcSquadAvgOvr(allPlayers, allOverrides);
  const total = prevMatches.length;
  const threshold = Math.ceil(total * 0.5);

  const startCount: Record<number, number> = {};
  for (const m of prevMatches) {
    for (const id of m.starterIds) {
      startCount[id] = (startCount[id] ?? 0) + 1;
    }
  }

  const regularStarters = allPlayers
    .filter((p) => (startCount[p.id] ?? 0) >= threshold)
    .sort((a, b) => (startCount[b.id] ?? 0) - (startCount[a.id] ?? 0));

  if (regularStarters.length < 5) return "";

  const currentStarterSet = new Set(currentMatch.starterIds);
  const currentSubSet = new Set(currentMatch.subIds);

  const lines: string[] = [];

  lines.push(`TIME TITULAR HABITUAL (baseado nas últimas ${total} partidas):`);
  for (const p of regularStarters.slice(0, 14)) {
    const stats = seasonStats[p.id];
    const ovr = allOverrides[p.id]?.overall;
    const ovrLabel = ovr != null && squadAvg != null ? ` | OVR: ${relativeOvrLabel(ovr, squadAvg)}` : "";
    const avgR = recentAvgRating(stats);
    const ratingStr = avgR != null ? ` | nota média ${avgR}` : "";
    const goalsAssists = stats ? ` | ${stats.goals ?? 0}G ${stats.assists ?? 0}A` : "";
    const pos = p.positionPtBr ?? p.position ?? "";
    const starts = startCount[p.id] ?? 0;
    lines.push(`  • ${p.name} (${pos}) — titular em ${starts}/${total}${ovrLabel}${ratingStr}${goalsAssists}`);
  }

  const droppedEntirely: SquadPlayer[] = [];
  const droppedToBench: SquadPlayer[] = [];
  const newStarters: SquadPlayer[] = [];

  for (const p of regularStarters) {
    const inStarters = currentStarterSet.has(p.id);
    const inSubs = currentSubSet.has(p.id);
    if (!inStarters && !inSubs) droppedEntirely.push(p);
    else if (!inStarters && inSubs) droppedToBench.push(p);
  }

  for (const id of currentMatch.starterIds) {
    const p = allPlayers.find((pl) => pl.id === id);
    if (p && (startCount[p.id] ?? 0) < threshold) newStarters.push(p);
  }

  const hasChanges = droppedEntirely.length > 0 || droppedToBench.length > 0 || newStarters.length > 0;

  if (hasChanges) {
    lines.push("\nMUDANÇAS NA ESCALAÇÃO DESTA PARTIDA:");

    for (const p of droppedEntirely) {
      const stats = seasonStats[p.id];
      const ovr = allOverrides[p.id]?.overall;
      const ovrLabel = ovr != null && squadAvg != null ? ` | OVR: ${relativeOvrLabel(ovr, squadAvg)}` : "";
      const avgR = recentAvgRating(stats);
      const ratingStr = avgR != null ? ` | nota média recente: ${avgR}` : "";
      const goalsAssists = stats ? ` | ${stats.goals ?? 0}G ${stats.assists ?? 0}A na temporada` : "";
      const pos = p.positionPtBr ?? p.position ?? "";
      lines.push(`  ⛔ ${p.name} (${pos}) — era titular habitual (${startCount[p.id] ?? 0}/${total}) mas NÃO FOI RELACIONADO para esta partida${ovrLabel}${ratingStr}${goalsAssists}`);
    }

    for (const p of droppedToBench) {
      const stats = seasonStats[p.id];
      const ovr = allOverrides[p.id]?.overall;
      const ovrLabel = ovr != null && squadAvg != null ? ` | OVR: ${relativeOvrLabel(ovr, squadAvg)}` : "";
      const avgR = recentAvgRating(stats);
      const ratingStr = avgR != null ? ` | nota média recente: ${avgR}` : "";
      const goalsAssists = stats ? ` | ${stats.goals ?? 0}G ${stats.assists ?? 0}A na temporada` : "";
      const pos = p.positionPtBr ?? p.position ?? "";
      lines.push(`  ⬇️ ${p.name} (${pos}) — era titular habitual (${startCount[p.id] ?? 0}/${total}) mas vai ao BANCO nesta partida${ovrLabel}${ratingStr}${goalsAssists}`);
    }

    for (const p of newStarters) {
      const stats = seasonStats[p.id];
      const ovr = allOverrides[p.id]?.overall;
      const ovrLabel = ovr != null && squadAvg != null ? ` | OVR: ${relativeOvrLabel(ovr, squadAvg)}` : "";
      const prevStarts = startCount[p.id] ?? 0;
      const prevStr = prevStarts === 0 ? "nunca tinha sido titular nas últimas partidas" : `titular apenas ${prevStarts}/${total} vezes anteriores`;
      const pos = p.positionPtBr ?? p.position ?? "";
      const goalsAssists = stats ? ` | ${stats.goals ?? 0}G ${stats.assists ?? 0}A` : "";
      lines.push(`  ⬆️ ${p.name} (${pos}) — ${prevStr}, entra como TITULAR nesta partida${ovrLabel}${goalsAssists}`);
    }
  }

  lines.push("\nCOMO USAR ESTE CONTEXTO:");
  lines.push("  - Os jogadores listados em TITULARES HABITUAIS são conhecidos como o esqueleto do time — a mídia e a torcida sabem quem são eles e têm expectativas sobre suas atuações.");
  lines.push("  - Quando um TITULAR HABITUAL vai ao banco ou não é relacionado, isso é notícia — a reação depende da qualidade do jogador: estrela rebaixada ao banco gera polêmica e cobrança; jogador em má fase rebaixado gera apoio à decisão do técnico.");
  lines.push("  - Quando um jogador que raramente titular começa: a torcida fica curiosa e animada se for promessa, ou preocupada se for uma surpresa sem justificativa.");
  lines.push("  - Use este contexto para criar comentários e reações naturais da torcida/mídia — não copie os dados brutos, interprete-os com linguagem de torcedor e jornalista esportivo.");

  return lines.join("\n");
}
