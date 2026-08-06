import type { Season } from "@/types/career";
import { getEffectiveToken } from "@/lib/authToken";

function getAuthHeaders(): HeadersInit {
  const token = getEffectiveToken();
  return token
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { "Content-Type": "application/json" };
}

/**
 * Seasons of a career opened through a public share link.
 *
 * The viewer has no auth token, so the normal endpoint would answer 403.
 * Serving them from here keeps every screen on the same getSeasons() call
 * instead of needing a shared-mode branch.
 */
let sharedSeasons: { careerId: string; seasons: Season[] } | null = null;

export function setSharedSeasons(careerId: string, seasons: Season[]): void {
  sharedSeasons = { careerId, seasons };
}

export async function getSeasons(careerId: string): Promise<Season[]> {
  if (sharedSeasons?.careerId === careerId) return sharedSeasons.seasons;
  try {
    const res = await fetch(`/api/careers/${careerId}/seasons`, { headers: getAuthHeaders() });
    if (!res.ok) return [];
    return (await res.json()) as Season[];
  } catch {
    return [];
  }
}

export async function createSeason(
  careerId: string,
  label: string,
  competitions?: string[],
  isActive?: boolean,
  id?: string,
): Promise<Season | null> {
  try {
    const res = await fetch(`/api/careers/${careerId}/seasons`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ label, competitions, isActive, id }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id: string };
    return {
      id: data.id,
      careerId,
      label,
      competitions,
      isActive: isActive ?? false,
      createdAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function activateSeason(seasonId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/seasons/${seasonId}/activate`, {
      method: "PUT",
      headers: getAuthHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function currentFootballSeasonLabel(): string {
  const now = new Date();
  const year = now.getFullYear();
  const startYear = now.getMonth() < 7 ? year - 1 : year;
  return `${startYear}/${String(startYear + 1).slice(2)}`;
}

export function suggestNextSeasonLabel(existingLabels: string[]): string {
  if (!existingLabels.length) {
    return currentFootballSeasonLabel();
  }
  const last = existingLabels[existingLabels.length - 1];
  const match = last.match(/^(\d{4})\/(\d{2})$/);
  if (match) {
    const startYear = parseInt(match[1], 10) + 1;
    const endYearShort = String(startYear + 1).slice(2);
    return `${startYear}/${endYearShort}`;
  }
  return currentFootballSeasonLabel();
}

export async function updateSeasonLabel(seasonId: string, label: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/seasons/${seasonId}/label`, {
      method: "PATCH",
      headers: getAuthHeaders(),
      body: JSON.stringify({ label }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function finalizeSeasonApi(seasonId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/seasons/${seasonId}/finalize`, {
      method: "PATCH",
      headers: getAuthHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function generateSeasonId(): string {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
