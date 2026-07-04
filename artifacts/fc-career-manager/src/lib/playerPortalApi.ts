import { playerApiFetch } from "@/lib/playerApi";
import type { PortalTone } from "@/lib/customPortalStorage";

// DB-backed news portals for Player Mode — same model as the manager's
// custom portals (name/description/tone/photo), stored server-side so they
// survive devices and PWA reinstalls.

export interface PlayerPortal {
  id: string;
  name: string;
  description: string;
  tone: PortalTone;
  photo?: string;
  createdAt: number;
}

export type PlayerPortalPhotos = { tnt?: string; espn?: string; fanpage?: string };
export type PlayerPortalSource = keyof PlayerPortalPhotos;

export const PLAYER_PORTALS_EVENT = "fc-player-portals-changed";

export async function fetchPlayerPortals(careerId: number): Promise<PlayerPortal[]> {
  try {
    const { portals } = await playerApiFetch<{ portals: PlayerPortal[] }>(`/player/${careerId}/portals`);
    return portals;
  } catch { return []; }
}

export async function createPlayerPortal(
  careerId: number,
  data: { name: string; description: string; tone: PortalTone; photo?: string },
): Promise<{ portal?: PlayerPortal; error?: string }> {
  try {
    const { portal } = await playerApiFetch<{ portal: PlayerPortal }>(`/player/${careerId}/portals`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    return { portal };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao criar portal" };
  }
}

export async function updatePlayerPortal(
  careerId: number,
  id: string,
  updates: Partial<{ name: string; description: string; tone: PortalTone; photo: string | null }>,
): Promise<boolean> {
  try {
    await playerApiFetch(`/player/${careerId}/portals/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    });
    return true;
  } catch { return false; }
}

export async function deletePlayerPortal(careerId: number, id: string): Promise<boolean> {
  try {
    await playerApiFetch(`/player/${careerId}/portals/${encodeURIComponent(id)}`, { method: "DELETE" });
    return true;
  } catch { return false; }
}

export async function fetchPlayerPortalPhotos(careerId: number): Promise<PlayerPortalPhotos> {
  try {
    const { photos } = await playerApiFetch<{ photos: PlayerPortalPhotos }>(`/player/${careerId}/portal-photos`);
    return photos ?? {};
  } catch { return {}; }
}

export async function savePlayerPortalPhoto(careerId: number, source: PlayerPortalSource, url: string | null): Promise<boolean> {
  try {
    await playerApiFetch(`/player/${careerId}/portal-photos/${source}`, {
      method: "PUT",
      body: JSON.stringify({ value: url }),
    });
    return true;
  } catch { return false; }
}

// Handle shown on news posts for a custom portal (the portal model has no
// handle field — derive a stable one from the name, like "@geglobo").
export function portalHandle(name: string): string {
  const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
  return `@${slug || "portal"}`;
}
