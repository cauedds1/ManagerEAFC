import { postJson } from "./capture";
import { log } from "./log";
import {
  sessionFingerprint, sessionIsFresh, type CachedSession,
} from "../shared/overlayPlan";
import type { AppConfig } from "../shared/capture";

/**
 * The login the overlay opens with.
 *
 * The user already pasted a device key into this program, so asking them to
 * sign in again inside the overlay — on a gamepad, mid-match — is asking for
 * something the program already knows. The key itself cannot be the web
 * session (it is deliberately limited to the capture routes), so the server
 * swaps it for a short-lived login for the same account.
 *
 * Held in memory only, never written to disk: a session that outlives the
 * process is just a second place for a credential to leak from.
 */

export interface OverlaySession {
  token: string;
  user: unknown;
}

let current: (OverlaySession & CachedSession) | null = null;

/**
 * Makes sure a fresh login exists, minting one when it does not.
 *
 * @returns true when the overlay now has a login to open with. False is not an
 *          error to hide: the overlay still opens, on the site's own login
 *          page, which is the old behaviour and a safe fallback.
 */
export async function ensureOverlaySession(config: AppConfig): Promise<boolean> {
  if (!config.deviceToken || !config.apiBaseUrl) return false;

  const fingerprint = sessionFingerprint(config.apiBaseUrl, config.deviceToken);
  if (current && sessionIsFresh(current, fingerprint, Date.now())) return true;

  const result = await postJson<{ token: string; user: unknown }>({
    baseUrl: config.apiBaseUrl,
    token: config.deviceToken,
    path: "/api/auth/overlay-session",
    body: {},
  });

  if (!result.ok) {
    current = null;
    log("[overlay] sessao nao aberta:", result.error.kind, String(result.error.status ?? ""), result.error.message);
    return false;
  }

  current = { token: result.value.token, user: result.value.user, fingerprint, mintedAt: Date.now() };
  log("[overlay] sessao aberta");
  return true;
}

/** What the panel's preload reads, synchronously, before the page runs. */
export function currentOverlaySession(): OverlaySession | null {
  return current ? { token: current.token, user: current.user } : null;
}

/** A changed account, key or address must not keep the previous login. */
export function forgetOverlaySession(): void {
  current = null;
}
