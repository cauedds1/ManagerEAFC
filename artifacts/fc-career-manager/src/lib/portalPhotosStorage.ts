import { getEffectiveToken } from "@/lib/authToken";

function getAuthHeaders(): HeadersInit {
  const token = getEffectiveToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export type PortalSource = "tnt" | "espn" | "fanpage";

export interface PortalPhotos {
  tnt?: string;
  espn?: string;
  fanpage?: string;
}

export const PORTAL_PHOTOS_EVENT = "fc-portal-photos-updated";

const LS_KEY = "fc-portal-photos";

export function getPortalPhotos(): PortalPhotos {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as PortalPhotos) : {};
  } catch {
    return {};
  }
}

export function setPortalPhoto(source: PortalSource, url: string): void {
  try {
    const current = getPortalPhotos();
    localStorage.setItem(LS_KEY, JSON.stringify({ ...current, [source]: url }));
  } catch {}
}

export function clearPortalPhoto(source: PortalSource): void {
  try {
    const current = getPortalPhotos();
    const next = { ...current } as Partial<PortalPhotos>;
    delete next[source];
    localStorage.setItem(LS_KEY, JSON.stringify(next));
  } catch {}
}

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

export const PORTAL_DEFAULT_PHOTOS: Partial<PortalPhotos> = {
  tnt:  `${BASE}/portals/tnt-sports.jpg`,
  espn: `${BASE}/portals/espn.jpg`,
};

export async function fetchPortalPhotos(careerId: string): Promise<PortalPhotos> {
  try {
    const res = await fetch(`/api/data/career/${encodeURIComponent(careerId)}`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) return {};
    const { data } = (await res.json()) as { data: Record<string, unknown> };
    return {
      tnt:     (data["portal_photo_tnt"]     as string | undefined) || undefined,
      espn:    (data["portal_photo_espn"]    as string | undefined) || undefined,
      fanpage: (data["portal_photo_fanpage"] as string | undefined) || undefined,
    };
  } catch {
    return {};
  }
}

export async function savePortalPhoto(
  careerId: string,
  source: PortalSource,
  url: string,
): Promise<void> {
  try {
    await fetch(`/api/data/career/${encodeURIComponent(careerId)}/portal_photo_${source}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ value: url }),
    });
  } catch {
  }
}

export async function clearPortalPhotoApi(careerId: string, source: PortalSource): Promise<void> {
  try {
    await fetch(`/api/data/career/${encodeURIComponent(careerId)}/portal_photo_${source}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ value: null }),
    });
  } catch {
  }
}
