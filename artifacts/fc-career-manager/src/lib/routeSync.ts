// ─────────────────────────────────────────────────────────────────────────────
// URL ⇄ state sync WITHOUT a router. Navigation stays 100% state-driven; this
// module only REFLECTS the active screen into the address bar (replaceState —
// no reload, no history spam) and fires a GA4 page_view so analytics breaks
// down by tab instead of one global "/" bucket. The server already serves
// index.html for any path and the PWA navigateFallback covers offline, so
// every path here is reload-safe and shareable.
// ─────────────────────────────────────────────────────────────────────────────

declare global {
  interface Window { gtag?: (...args: unknown[]) => void }
}

let currentPath = "";
let firstNav = true;

type PathListener = (segments: string[]) => void;
const listeners = new Set<PathListener>();
let popstateInstalled = false;

function firePageview(path: string): void {
  window.gtag?.("event", "page_view", {
    page_path: path,
    page_location: window.location.origin + path,
    page_title: document.title,
  });
}

/** Path the user was on before the current one. Bug reports are filed from
 *  Settings, so `window.location.href` always said "configuracoes" and the
 *  page field was useless for triage. */
let previousPath: string | null = null;

export function getPreviousAppPath(): string | null {
  return previousPath;
}

export function setAppPath(path: string): void {
  // A career opened through a share link lives at /s/<token>. Rewriting the URL
  // per tab would drop the token, so a refresh would land the visitor on the
  // login screen instead of the career they were reading.
  try {
    if (window.location.pathname.startsWith("/s/")) return;
  } catch { /* SSR-safe */ }

  if (!path.startsWith("/")) path = `/${path}`;
  if (path === currentPath) return;
  currentPath = path;
  try {
    if (window.location.pathname !== path) {
      previousPath = window.location.pathname;
      // First navigation REPLACES (no dead entry under the app); every later
      // one PUSHES so the browser/PWA back button walks tabs instead of
      // exiting the site.
      if (firstNav) window.history.replaceState({ app: true }, "", path + window.location.search);
      else window.history.pushState({ app: true }, "", path + window.location.search);
    }
    firstNav = false;
    // GA4 only auto-tracks the first load — virtual pageviews cover SPA moves.
    firePageview(path);
  } catch { /* sandboxed iframes / very old browsers */ }
}

/** Subscribe to browser back/forward. The internal handler syncs currentPath
 *  FIRST (so the subscriber's own setAppPath becomes a no-op instead of
 *  re-pushing) and fires one GA4 pageview per pop. Returns an unsubscribe. */
export function subscribePath(listener: PathListener): () => void {
  listeners.add(listener);
  if (!popstateInstalled) {
    popstateInstalled = true;
    window.addEventListener("popstate", () => {
      try {
        currentPath = window.location.pathname;
        firePageview(currentPath);
        const segs = currentPath.split("/").filter(Boolean);
        listeners.forEach((l) => { try { l(segs); } catch { /* listener bug must not break the rest */ } });
      } catch { /* ignore */ }
    });
  }
  return () => { listeners.delete(listener); };
}

/** Conversion-funnel events (GA4). Names are stable — dashboards depend on them:
 *  upgrade_prompt_view → begin_checkout → subscription_purchase (or checkout_cancel),
 *  plus plan_limit_hit for quota walls. */
export function trackEvent(name: string, params?: Record<string, unknown>): void {
  try { window.gtag?.("event", name, params ?? {}); } catch { /* no analytics — fine */ }
}

/** Path the app was opened on (deep link), split into segments. Read once. */
export function bootPathSegments(): string[] {
  try {
    return window.location.pathname.split("/").filter(Boolean);
  } catch { return []; }
}

// Player-mode tab ids are English internally; URLs are Portuguese product
// vocabulary (matches the manager tabs, which are already pt).
export const PLAYER_TAB_SLUG: Record<string, string> = {
  overview: "perfil", matches: "partidas", craque: "craque", timeline: "trajetoria",
  records: "recordes", elenco: "elenco", clubs: "clubes", competitions: "competicoes",
  transfers: "transferencias", sponsors: "patrocinios", news: "noticias",
  social: "social", chat: "diretoria", dressing: "vestiario", config: "config",
};

export const PLAYER_SLUG_TO_TAB: Record<string, string> = {
  // Canonical pt slugs…
  ...Object.fromEntries(Object.entries(PLAYER_TAB_SLUG).map(([tab, slug]) => [slug, tab])),
  // …plus INBOUND English aliases (typed/shared URLs work in English too; the
  // address bar then normalizes to the pt canonical so analytics stays unified).
  ...Object.fromEntries(Object.keys(PLAYER_TAB_SLUG).map((tab) => [tab, tab])), // raw tab ids are English
  profile: "overview", squad: "elenco", star: "craque", journey: "timeline",
  staff: "chat", settings: "config", "dressing-room": "dressing",
};

// Manager tab ids are already the pt slugs; these are the inbound EN aliases.
export const MANAGER_TAB_ALIAS: Record<string, string> = {
  dashboard: "painel", panel: "painel", matches: "partidas", club: "clube",
  transfers: "transferencias", news: "noticias", staff: "diretoria",
  boardroom: "diretoria", moments: "momentos", community: "comunidade",
  settings: "configuracoes", summary: "resumo",
};
