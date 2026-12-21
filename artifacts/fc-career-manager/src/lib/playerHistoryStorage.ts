import { ratingTier } from "@/lib/ratingScale";
export type NarrativeArc =
  | "ídolo em declínio"
  | "volta por cima"
  | "constante e confiável"
  | "promessa não cumprida"
  | "revelação"
  | "lenda consolidada"
  | "decepção histórica"
  | "regular";

export interface PlayerSeasonSnapshot {
  seasonId: string;
  seasonName: string;
  goals: number;
  assists: number;
  appearances: number;
  avgRating: number;
  narrativeArc?: NarrativeArc;
}

export interface PlayerHistoricalRecord {
  playerName: string;
  position?: string;
  seasons: PlayerSeasonSnapshot[];
  totalGoals: number;
  totalAssists: number;
  totalAppearances: number;
  nickname?: string;
}

export interface ClubRecords {
  topScorerSeason: { playerName: string; goals: number; seasonName: string } | null;
  topAssisterSeason: { playerName: string; assists: number; seasonName: string } | null;
  bestRatingSeason: { playerName: string; avgRating: number; seasonName: string } | null;
  careerTopScorer: { playerName: string; goals: number } | null;
  careerTopAssister: { playerName: string; assists: number } | null;
}

export interface PlayerEndOfSeasonStats {
  goals: number;
  assists: number;
  appearances: number;
  avgRating: number;
  position?: string;
}

const historyKey = (careerId: string) => `fc-player-history-${careerId}`;
const clubRecordsKey = (careerId: string) => `fc-club-records-${careerId}`;

const EMPTY_RECORDS: ClubRecords = {
  topScorerSeason: null,
  topAssisterSeason: null,
  bestRatingSeason: null,
  careerTopScorer: null,
  careerTopAssister: null,
};

export function getPlayerHistory(careerId: string): Record<string, PlayerHistoricalRecord> {
  try {
    const raw = localStorage.getItem(historyKey(careerId));
    return raw ? (JSON.parse(raw) as Record<string, PlayerHistoricalRecord>) : {};
  } catch {
    return {};
  }
}

export function getClubRecords(careerId: string): ClubRecords {
  try {
    const raw = localStorage.getItem(clubRecordsKey(careerId));
    return raw ? (JSON.parse(raw) as ClubRecords) : { ...EMPTY_RECORDS };
  } catch {
    return { ...EMPTY_RECORDS };
  }
}

function computeNarrativeArc(
  current: PlayerSeasonSnapshot,
  previous: PlayerSeasonSnapshot[],
): NarrativeArc {
  // Judged on EA FC's scale: a PES season average is converted first.
  current = { ...current, avgRating: ratingTier(current.avgRating) };
  previous = previous.map((s) => ({ ...s, avgRating: ratingTier(s.avgRating) }));
  if (previous.length === 0) {
    if (current.goals >= 15 || current.avgRating >= 7.5) return "revelação";
    return "regular";
  }
  const prev = previous[previous.length - 1];
  const ratingDelta = current.avgRating - prev.avgRating;
  const qualified = current.appearances >= 5;
  const prevQualified = prev.appearances >= 5;

  const topPrevSeasons = previous.filter((s) => s.avgRating >= 7.0 && s.appearances >= 5).length;
  if (qualified && current.avgRating >= 7.0 && topPrevSeasons >= 2) return "lenda consolidada";

  if (qualified && prevQualified && prev.avgRating >= 7.0 && current.avgRating < 6.0) return "ídolo em declínio";
  if (qualified && ratingDelta <= -1.5 && prev.avgRating >= 6.5) return "ídolo em declínio";

  if (qualified && prevQualified && prev.avgRating < 6.0 && current.avgRating >= 7.0) return "volta por cima";
  if (qualified && ratingDelta >= 1.5 && prev.avgRating < 6.5 && current.avgRating >= 7.0) return "volta por cima";

  if (
    qualified &&
    previous.length >= 1 &&
    previous.every((s) => s.avgRating >= 6.5 && s.appearances >= 5) &&
    current.avgRating >= 6.5
  )
    return "constante e confiável";

  if (qualified && prev.avgRating >= 7.5 && current.avgRating < 6.5) return "promessa não cumprida";
  if (qualified && current.avgRating < 5.5) return "decepção histórica";
  return "regular";
}

function pickFrom(playerName: string, options: string[]): string {
  let hash = 0;
  for (let i = 0; i < playerName.length; i++) {
    hash = (hash * 31 + playerName.charCodeAt(i)) >>> 0;
  }
  return options[hash % options.length];
}

function computeNickname(record: PlayerHistoricalRecord): string | undefined {
  const { playerName, seasons, totalGoals, totalAssists } = record;
  const arcs = seasons.map((s) => s.narrativeArc);
  const bestGoals = seasons.length > 0 ? Math.max(...seasons.map((s) => s.goals)) : 0;
  const avgAssistsPerSeason = seasons.length > 0 ? totalAssists / seasons.length : 0;

  if (arcs.filter((a) => a === "lenda consolidada").length >= 2) {
    return pickFrom(playerName, ["O Eterno", "O Imortal", "O Ídolo"]);
  }
  if (bestGoals >= 30) {
    return pickFrom(playerName, ["O Bombardeiro", "O Matador", "O Predador"]);
  }
  if (bestGoals >= 20) {
    return pickFrom(playerName, ["O Artilheiro", "O Goleador", "O Pistoleiro"]);
  }
  if (avgAssistsPerSeason >= 10) {
    return pickFrom(playerName, ["O Maestro", "O Camisa 10", "O Organizador"]);
  }
  if (arcs.includes("volta por cima")) {
    return pickFrom(playerName, ["A Fênix", "O Ressurgido", "O Guerreiro"]);
  }
  if (arcs.includes("ídolo em declínio")) {
    return pickFrom(playerName, ["O Fantasma", "A Sombra", "O Decadente"]);
  }
  if (arcs.includes("constante e confiável") && seasons.length >= 3) {
    return pickFrom(playerName, ["O Confiável", "O Pilar", "O Capitão"]);
  }
  if (totalGoals >= 50) {
    return pickFrom(playerName, ["O Lendário", "O Maior", "O Histórico"]);
  }
  return undefined;
}

export function recordSeasonEnd(
  careerId: string,
  seasonId: string,
  seasonName: string,
  playerStats: Record<string, PlayerEndOfSeasonStats>,
  minAppearances = 5,
): void {
  try {
    const history = getPlayerHistory(careerId);
    const clubRecords = getClubRecords(careerId);
    const updatedRecords = { ...clubRecords };

    for (const [playerName, stats] of Object.entries(playerStats)) {
      if (stats.appearances < minAppearances) continue;

      const existing: PlayerHistoricalRecord = history[playerName] ?? {
        playerName,
        position: stats.position,
        seasons: [],
        totalGoals: 0,
        totalAssists: 0,
        totalAppearances: 0,
      };

      const avgRating = Math.round(stats.avgRating * 10) / 10;
      const snapshot: PlayerSeasonSnapshot = {
        seasonId,
        seasonName,
        goals: stats.goals,
        assists: stats.assists,
        appearances: stats.appearances,
        avgRating,
        narrativeArc: computeNarrativeArc(
          { seasonId, seasonName, goals: stats.goals, assists: stats.assists, appearances: stats.appearances, avgRating },
          existing.seasons,
        ),
      };

      const updatedRecord: PlayerHistoricalRecord = {
        ...existing,
        position: stats.position ?? existing.position,
        seasons: [...existing.seasons, snapshot],
        totalGoals: existing.totalGoals + stats.goals,
        totalAssists: existing.totalAssists + stats.assists,
        totalAppearances: existing.totalAppearances + stats.appearances,
      };

      if (!updatedRecord.nickname) {
        updatedRecord.nickname = computeNickname(updatedRecord);
      }

      history[playerName] = updatedRecord;

      if (!updatedRecords.topScorerSeason || stats.goals > updatedRecords.topScorerSeason.goals) {
        updatedRecords.topScorerSeason = { playerName, goals: stats.goals, seasonName };
      }
      if (!updatedRecords.topAssisterSeason || stats.assists > updatedRecords.topAssisterSeason.assists) {
        updatedRecords.topAssisterSeason = { playerName, assists: stats.assists, seasonName };
      }
      if (!updatedRecords.bestRatingSeason || avgRating > updatedRecords.bestRatingSeason.avgRating) {
        updatedRecords.bestRatingSeason = { playerName, avgRating, seasonName };
      }
      if (!updatedRecords.careerTopScorer || updatedRecord.totalGoals > updatedRecords.careerTopScorer.goals) {
        updatedRecords.careerTopScorer = { playerName, goals: updatedRecord.totalGoals };
      }
      if (!updatedRecords.careerTopAssister || updatedRecord.totalAssists > updatedRecords.careerTopAssister.assists) {
        updatedRecords.careerTopAssister = { playerName, assists: updatedRecord.totalAssists };
      }
    }

    localStorage.setItem(historyKey(careerId), JSON.stringify(history));
    localStorage.setItem(clubRecordsKey(careerId), JSON.stringify(updatedRecords));
  } catch (err) {
    console.error("[playerHistory] Erro ao salvar histórico:", err);
  }
}

export function buildPlayerLegacyLine(
  record: PlayerHistoricalRecord,
  currentGoals: number,
  currentAvgRating: number,
): string | null {
  if (record.seasons.length === 0) return null;
  const lastSeason = record.seasons[record.seasons.length - 1];
  const arc = lastSeason.narrativeArc;
  const parts: string[] = [];

  if (record.nickname) parts.push(`apelido: "${record.nickname}"`);

  switch (arc) {
    case "ídolo em declínio": {
      const best = record.seasons.reduce((b, s) => (s.goals > b.goals ? s : b), record.seasons[0]);
      parts.push(`ex-ídolo — fez ${best.goals}G em ${best.seasonName}, torcida compara e cobra`);
      break;
    }
    case "volta por cima":
      parts.push(`redemption arc — era decepção em ${lastSeason.seasonName} (${lastSeason.avgRating}), torcida se divide entre apoio e ceticismo`);
      break;
    case "lenda consolidada":
      parts.push(`lenda — ${record.seasons.length} temporadas de alto nível pelo clube`);
      break;
    case "promessa não cumprida":
      parts.push(`promessa não cumprida — expectativa era muito maior`);
      break;
    case "revelação":
      parts.push(`revelação — foi uma surpresa positiva`);
      break;
    case "decepção histórica":
      parts.push(`decepção histórica — torcida já esgotou a paciência`);
      break;
    case "constante e confiável":
      parts.push(`pilar confiável — sempre entrega, nunca decepciona`);
      break;
    default:
      break;
  }

  const bestGoalsSeason =
    record.seasons.length > 0
      ? record.seasons.reduce((b, s) => (s.goals > b.goals ? s : b), record.seasons[0])
      : null;
  if (bestGoalsSeason && bestGoalsSeason.goals >= 15 && currentGoals < bestGoalsSeason.goals * 0.4) {
    parts.push(`${bestGoalsSeason.goals}G em ${bestGoalsSeason.seasonName} vs ${currentGoals}G atual`);
  }

  if (record.totalGoals >= 40) {
    parts.push(`${record.totalGoals}G total na carreira pelo clube`);
  }

  if (parts.length === 0) return null;
  return `  ↳ LEGADO: ${parts.join(" | ")}`;
}

export function buildClubRecordsContext(careerId: string): string {
  const records = getClubRecords(careerId);
  const parts: string[] = [];

  if (records.topScorerSeason) {
    parts.push(
      `Recorde de gols em uma temporada: ${records.topScorerSeason.playerName} — ${records.topScorerSeason.goals}G (${records.topScorerSeason.seasonName})`,
    );
  }
  if (records.topAssisterSeason) {
    parts.push(
      `Recorde de assistências em uma temporada: ${records.topAssisterSeason.playerName} — ${records.topAssisterSeason.assists}A (${records.topAssisterSeason.seasonName})`,
    );
  }
  if (records.bestRatingSeason) {
    parts.push(
      `Melhor nota média em uma temporada: ${records.bestRatingSeason.playerName} — ${records.bestRatingSeason.avgRating} (${records.bestRatingSeason.seasonName})`,
    );
  }
  if (records.careerTopScorer && records.careerTopScorer.goals >= 15) {
    parts.push(
      `Maior artilheiro histórico da carreira: ${records.careerTopScorer.playerName} — ${records.careerTopScorer.goals}G no total`,
    );
  }
  if (records.careerTopAssister && records.careerTopAssister.assists >= 10) {
    parts.push(
      `Maior assistente histórico da carreira: ${records.careerTopAssister.playerName} — ${records.careerTopAssister.assists}A no total`,
    );
  }

  return parts.join("\n");
}
