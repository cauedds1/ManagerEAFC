import { playerApiFetch } from "./playerApi";
import type { PlayerCompetition } from "@/types/player";

// CRUD for the player's per-competition team performance in a season. Mirrors
// the manager-mode "Competições" card, but server-backed (multi-device).

export async function listPlayerCompetitions(careerId: number, season: string): Promise<PlayerCompetition[]> {
  const d = await playerApiFetch<{ competitions: PlayerCompetition[] }>(`/player/${careerId}/competitions?season=${encodeURIComponent(season)}`);
  return Array.isArray(d.competitions) ? d.competitions : [];
}

export async function createPlayerCompetition(careerId: number, data: Partial<PlayerCompetition> & { season: string }): Promise<PlayerCompetition> {
  const d = await playerApiFetch<{ competition: PlayerCompetition }>(`/player/${careerId}/competitions`, {
    method: "POST", body: JSON.stringify(data),
  });
  return d.competition;
}

export async function updatePlayerCompetition(careerId: number, id: number, data: Partial<PlayerCompetition>): Promise<PlayerCompetition> {
  const d = await playerApiFetch<{ competition: PlayerCompetition }>(`/player/${careerId}/competitions/${id}`, {
    method: "PATCH", body: JSON.stringify(data),
  });
  return d.competition;
}

export async function deletePlayerCompetition(careerId: number, id: number): Promise<void> {
  await playerApiFetch(`/player/${careerId}/competitions/${id}`, { method: "DELETE" });
}
