/**
 * The heads-up display.
 *
 * Everything the client does happens while the user is looking at a game, not
 * at this app, so each action has to confirm itself in a way that can be taken
 * in without looking away: one line that says what happened, one that says
 * what it means, gone a few seconds later.
 *
 * Three rules shape it.
 *
 * It never asks for anything. The window is click-through, so a toast with a
 * button would be a button nobody can press. Anything needing a decision says
 * so and waits in the draft, where the user deals with it between matches.
 *
 * Trouble outlasts success. A capture that worked is noise after two seconds;
 * one that did not is the only warning the user gets, so it stays long enough
 * to be read mid-match.
 *
 * And a repeated action replaces its own toast rather than stacking. Stepping
 * through eleven players would otherwise bury the screen in cards, each saying
 * almost the same thing.
 */

export type ToastKind = "ok" | "warn" | "error" | "info" | "busy";

export interface Toast {
  kind: ToastKind;
  icon: string;
  title: string;
  detail?: string;
  hint?: string;
  /** Shown on the right, e.g. "3/7" for the screenshot gallery. */
  count?: string;
  /**
   * Toasts sharing a channel replace one another, so an action fired
   * repeatedly keeps one card instead of a column of them.
   */
  channel?: string;
  /** Milliseconds. 0 keeps it until something replaces or clears it. */
  ttl?: number;
}

const DEFAULT_TTL: Record<ToastKind, number> = {
  ok: 2600,
  info: 3200,
  // Long enough to read without pausing the game, short enough not to sit
  // over the pitch for a whole half.
  warn: 7000,
  error: 9000,
  busy: 0,
};

interface Live { el: HTMLElement; timer: number | null }

const stack = () => document.getElementById("stack") as HTMLDivElement;
const byChannel = new Map<string, Live>();

function build(t: Toast): HTMLElement {
  const el = document.createElement("div");
  el.className = `toast ${t.kind}`;

  const bar = document.createElement("div");
  bar.className = "bar";

  const icon = document.createElement("span");
  icon.className = "icon";
  icon.textContent = t.icon;

  const body = document.createElement("div");
  body.className = "body";

  const title = document.createElement("div");
  title.className = "title";
  title.textContent = t.title;
  body.append(title);

  if (t.detail) {
    const d = document.createElement("div");
    d.className = "detail";
    d.textContent = t.detail;
    body.append(d);
  }
  if (t.hint) {
    const h = document.createElement("div");
    h.className = "hint";
    h.textContent = t.hint;
    body.append(h);
  }

  el.append(bar, icon, body);

  if (t.count) {
    const c = document.createElement("span");
    c.className = "count";
    c.textContent = t.count;
    el.append(c);
  }
  return el;
}

function dismiss(live: Live): void {
  if (live.timer != null) window.clearTimeout(live.timer);
  live.el.classList.add("out");
  // Removed after the exit animation rather than on a fixed delay, so a
  // slowed or disabled animation cannot leave the card on screen forever.
  const done = () => live.el.remove();
  live.el.addEventListener("animationend", done, { once: true });
  window.setTimeout(done, 400);
}

export function show(t: Toast): void {
  const host = stack();
  if (!host) return;

  const channel = t.channel ?? `${Date.now()}-${Math.random()}`;
  const existing = byChannel.get(channel);
  const el = build(t);

  if (existing?.el.isConnected) {
    // Swapped in place: replacing the node keeps the card where it is instead
    // of letting it jump to the bottom of the stack on every update.
    if (existing.timer != null) window.clearTimeout(existing.timer);
    existing.el.replaceWith(el);
  } else {
    // The channel's previous card is already gone — mid-dismissal, or removed
    // by something else. replaceWith on a detached node does nothing at all
    // and reports nothing, which would retire that channel permanently: every
    // later toast of that kind would be swallowed in silence.
    if (existing?.timer != null) window.clearTimeout(existing.timer);
    host.append(el);
  }

  const ttl = t.ttl ?? DEFAULT_TTL[t.kind];
  const live: Live = { el, timer: null };
  if (ttl > 0) {
    live.timer = window.setTimeout(() => {
      dismiss(live);
      byChannel.delete(channel);
    }, ttl);
  }
  byChannel.set(channel, live);
}

export function clearChannel(channel: string): void {
  const live = byChannel.get(channel);
  if (!live) return;
  dismiss(live);
  byChannel.delete(channel);
}

// ── Ready-made messages ──────────────────────────────────────────────────────

/**
 * The vocabulary, in one place.
 *
 * Each says what was read rather than that something was read — "Escalação
 * lida" alone leaves the user wondering whether it got the right match, and
 * checking means leaving the game.
 */
export const toasts = {
  reading: (what: string): Toast => ({
    kind: "busy", icon: "◴", title: `Lendo ${what}…`, channel: "capture", ttl: 0,
  }),

  kickoff: (opponent: string, venue: string, players: number): Toast => ({
    kind: "ok", icon: "✓", title: "Partida aberta",
    detail: `${venue === "casa" ? "vs" : "fora, vs"} ${opponent} · ${players} jogadores`,
    channel: "capture",
  }),

  players: (name: string, done: number): Toast => ({
    kind: "ok", icon: "✓", title: "Jogador lido", detail: name,
    count: String(done), channel: "capture",
  }),

  fullTime: (score: string): Toast => ({
    kind: "ok", icon: "✓", title: "Fim de jogo lido", detail: score, channel: "capture",
  }),

  registered: (summary: string): Toast => ({
    kind: "ok", icon: "🏁", title: "Partida registrada", detail: summary, channel: "capture",
  }),

  screenshot: (used: number, limit: number): Toast => ({
    kind: "ok", icon: "📸", title: "Print guardado",
    count: `${used}/${limit}`, channel: "shot",
  }),

  screenshotFull: (limit: number): Toast => ({
    kind: "warn", icon: "📸", title: "Galeria cheia",
    detail: `Esta partida já tem ${limit} prints.`,
    hint: "Apague um no app para guardar outro.", channel: "shot",
  }),

  newsOpened: (): Toast => ({
    kind: "info", icon: "📰", title: "Criador de notícias aberto",
    hint: "Alt+F fecha e volta ao jogo.", channel: "news",
  }),

  /** The one that must not be missed: something was read but not resolved. */
  needsReview: (count: number): Toast => ({
    kind: "warn", icon: "!", title: `${count} ${count === 1 ? "jogador não reconhecido" : "jogadores não reconhecidos"}`,
    hint: "Resolva antes de registrar — Alt+9 mostra o rascunho.", channel: "review",
  }),

  failed: (what: string): Toast => ({
    kind: "error", icon: "×", title: `Não consegui ler ${what}`,
    hint: "Tente de novo com a tela parada.", channel: "capture",
  }),

  notConfigured: (): Toast => ({
    kind: "error", icon: "×", title: "Falta configurar",
    hint: "Abra as configurações pelo ícone na bandeja.", channel: "setup",
  }),

  fullscreenBlocked: (): Toast => ({
    kind: "warn", icon: "▣", title: "O app não aparece por cima",
    detail: "Em tela cheia exclusiva nada pode ser desenhado sobre o jogo.",
    hint: "Mude para 'Janela sem bordas' nas opções de vídeo.", channel: "overlay", ttl: 11000,
  }),
};

// The main process pushes toasts through the preload bridge.
declare global {
  interface Window { hud?: { onToast(handler: (t: Toast) => void): void } }
}
window.hud?.onToast((t) => show(t));
