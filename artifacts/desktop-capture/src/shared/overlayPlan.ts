/**
 * What the overlay opens, and whether the login it holds is still good.
 *
 * Pure decisions, kept out of the window code so each can be checked without
 * Electron. Both can be wrong in a way that only shows up as "the overlay asks
 * me to log in again" or "it opened on the wrong career" — neither of which a
 * crash would announce.
 */

/** Refreshed well before the server's 12 hours run out, never at the edge. */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export interface CachedSession {
  /** Whose key minted it — a changed account or key must not reuse it. */
  fingerprint: string;
  mintedAt: number;
}

/** A short, non-reversible tag for "this base URL with this key". */
export function sessionFingerprint(apiBaseUrl: string, deviceToken: string): string {
  let h = 5381;
  const text = `${apiBaseUrl.replace(/\/+$/, "")}|${deviceToken}`;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${h >>> 0}`;
}

export function sessionIsFresh(
  cached: CachedSession | null,
  fingerprint: string,
  now: number,
): boolean {
  if (!cached) return false;
  if (cached.fingerprint !== fingerprint) return false;
  return now - cached.mintedAt < SESSION_MAX_AGE_MS;
}

/**
 * The address the panel should load.
 *
 * The career rides in the query because that is the one thing the app reads at
 * boot regardless of the path — the path is the tab, and an unknown tab must
 * not be able to stop the career from opening. Without it the app lands on the
 * career picker, which is the screen the user is trying to skip.
 *
 * `path` may already carry a query (the objectives window uses `?metas=1`), so
 * the career is appended with the URL API rather than by gluing strings.
 */
export function panelTarget(baseUrl: string, path: string, careerId: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const url = new URL(path.startsWith("/") ? path : `/${path}`, `${base}/`);
  if (careerId) url.searchParams.set("career", careerId);
  return url.toString();
}

export interface Rect { x: number; y: number; width: number; height: number }

/** Within a pixel: rounding between scale factors must not read as "moved". */
export function sameBounds(a: Rect, b: Rect): boolean {
  return Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1
    && Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
}

export function describeBounds(r: Rect): string {
  return `${r.width}x${r.height}@${r.x},${r.y}`;
}

/** The page shown when the overlay is toggled with no destination in mind. */
export const DEFAULT_PANEL_PATH = "/";

/**
 * Whether a frame is the site this client was pointed at.
 *
 * The login is handed only to this origin. The panel can follow a link to
 * anywhere, and a page that is not the site must never be given a session.
 */
export function isSiteOrigin(frameUrl: string, baseUrl: string): boolean {
  try {
    return new URL(frameUrl).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}
