import { getEffectiveToken } from "@/lib/authToken";

// Shared fetch helper for Player Mode endpoints.
//
// Player Mode is commonly entered via the /jogador123 demo gate, and demo
// tokens expire after 1h with no refresh. Without handling that, every call
// silently 401s once the session ages past an hour. This helper transparently
// re-auths the demo session on a 401 and retries the request once — but only
// when the current token is a demo token (or missing), never for a real
// logged-in user (whose 401 must surface, not be replaced by a demo login).

const AUTH_TOKEN_KEY = "fc_auth_token";

let _reauthInFlight: Promise<string | null> | null = null;

function isDemoOrMissing(token: string | null): boolean {
  if (!token) return true;
  try {
    const part = token.split(".")[1];
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { demo?: boolean }).demo === true;
  } catch {
    return false;
  }
}

async function refreshDemoToken(): Promise<string | null> {
  // De-dupe concurrent refreshes so a burst of 401s triggers a single re-auth.
  if (_reauthInFlight) return _reauthInFlight;
  _reauthInFlight = (async () => {
    try {
      const res = await fetch("/api/auth/demo");
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string };
      if (data.token) {
        try { sessionStorage.setItem(AUTH_TOKEN_KEY, data.token); } catch {}
        return data.token;
      }
    } catch { /* ignore */ }
    return null;
  })();
  try {
    return await _reauthInFlight;
  } finally {
    _reauthInFlight = null;
  }
}

// Raw variant for components that manage their own res.ok/json handling.
// Injects the auth header and transparently re-auths an expired demo session
// (same rules as playerApiFetch), returning the plain Response.
export async function playerRawFetch(url: string, opts: RequestInit = {}): Promise<Response> {
  const run = (token: string | null) =>
    fetch(url, {
      ...opts,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers ?? {}),
      },
    });
  const current = getEffectiveToken();
  let res = await run(current);
  if (res.status === 401 && isDemoOrMissing(current)) {
    const fresh = await refreshDemoToken();
    if (fresh) res = await run(fresh);
  }
  return res;
}

export async function playerApiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const run = (token: string | null) =>
    fetch(`/api${path}`, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts?.headers ?? {}),
      },
    });

  const current = getEffectiveToken();
  let res = await run(current);

  if (res.status === 401 && isDemoOrMissing(current)) {
    const fresh = await refreshDemoToken();
    if (fresh) res = await run(fresh);
  }

  if (!res.ok) {
    // Surface the server's error message when it sends one (e.g. duplicate
    // season label 409) so callers can show something actionable.
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json() as { error?: string };
      if (data?.error) msg = data.error;
    } catch { /* keep generic */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
