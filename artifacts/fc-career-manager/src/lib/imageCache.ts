import { Club } from "@/types/club";
import { proxyImageUrl } from "./proxyImage";

export async function getClubImage(club: Club): Promise<string | null> {
  if (club.logo) return proxyImageUrl(club.logo);
  if (club.apiFootballId) {
    return proxyImageUrl(`https://media.api-sports.io/football/teams/${club.apiFootballId}.png`);
  }
  return null;
}
