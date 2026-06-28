import { playerApiFetch } from "@/lib/playerApi";
import type { PlayerSeason, PlayerSeasonSummary } from "@/types/player";

export async function listSeasons(careerId: number): Promise<PlayerSeason[]> {
  const { seasons } = await playerApiFetch<{ seasons: PlayerSeason[] }>(`/player/careers/${careerId}/seasons`);
  return seasons;
}

export async function createSeason(careerId: number, label: string): Promise<PlayerSeason> {
  const { season } = await playerApiFetch<{ season: PlayerSeason }>(`/player/careers/${careerId}/seasons`, {
    method: "POST",
    body: JSON.stringify({ label }),
  });
  return season;
}

export async function renameSeason(seasonId: number, label: string): Promise<PlayerSeason> {
  const { season } = await playerApiFetch<{ season: PlayerSeason }>(`/player/seasons/${seasonId}`, {
    method: "PATCH",
    body: JSON.stringify({ label }),
  });
  return season;
}

export async function finalizeSeason(seasonId: number, summary: PlayerSeasonSummary): Promise<PlayerSeason> {
  const { season } = await playerApiFetch<{ season: PlayerSeason }>(`/player/seasons/${seasonId}`, {
    method: "PATCH",
    body: JSON.stringify({ finalized: true, summaryJson: JSON.stringify(summary) }),
  });
  return season;
}

export async function activateSeason(seasonId: number): Promise<PlayerSeason> {
  const { season } = await playerApiFetch<{ season: PlayerSeason }>(`/player/seasons/${seasonId}/activate`, {
    method: "PUT",
  });
  return season;
}

export function parseSeasonSummary(season: PlayerSeason): PlayerSeasonSummary | null {
  if (!season.summaryJson) return null;
  try { return JSON.parse(season.summaryJson) as PlayerSeasonSummary; } catch { return null; }
}
