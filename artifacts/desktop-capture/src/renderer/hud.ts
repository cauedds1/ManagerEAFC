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

/**
 * Cards on screen at once.
 *
 * Now that every kind of screen owns a channel, a quick sequence — which
 * automatic mode produces by design — can raise six at a time. Beyond about
 * four the stack stops being glanceable and starts being a wall over the
 * pitch, so the oldest is retired early. Nothing is lost that was not already
 * seconds from expiring, and the newest is always the one that matters.
 */
const MAX_VISIBLE = 4;

function trimStack(): void {
  const host = stack();
  if (!host) return;
  // Only cards still settling count; one already animating out is on its way.
  // Array.from rather than a spread: an HTMLCollection is only iterable under
  // a lib/target this package does not set, and the spread does not compile.
  const live = Array.from(host.children).filter((c) => !c.classList.contains("out"));
  for (let i = 0; i < live.length - MAX_VISIBLE; i++) {
    const el = live[i] as HTMLElement;
    for (const [channel, entry] of byChannel) {
      if (entry.el !== el) continue;
      dismiss(entry);
      byChannel.delete(channel);
      break;
    }
  }
}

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
  trimStack();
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
  /**
   * One channel per KIND of screen, not one for capturing in general.
   *
   * Sharing a channel made each read erase the one before it, so a sequence —
   * which is exactly what automatic mode produces — confirmed only whatever
   * came last. The kick-off card has to survive long enough to be read even
   * if the table is captured straight after it.
   */
  reading: (what: string): Toast => ({
    kind: "busy", icon: "◴", title: `Lendo ${what}…`, channel: "cap:reading", ttl: 0,
  }),

  /** Names the fixture, because "lida" alone does not say whether it got the
   *  right match — and checking means leaving the game. */
  kickoff: (home: string, away: string, venue: string, players: number): Toast => ({
    kind: "ok", icon: "⚽", title: "Início de partida registrado",
    detail: `${home} × ${away}`,
    hint: `${venue === "casa" ? "Em casa" : "Fora de casa"} · ${players} jogadores lidos`,
    channel: "cap:kickoff",
  }),

  gamePlan: (club: string, formation: string, starters: number): Toast => ({
    kind: "ok", icon: "▦", title: "Escalação registrada",
    detail: `${club} · ${formation}`,
    hint: `${starters} titulares`,
    channel: "cap:gamePlan",
  }),

  players: (name: string, done: number): Toast => ({
    kind: "ok", icon: "👤", title: "Jogador registrado", detail: name,
    count: String(done), channel: "cap:players",
  }),

  matchEvents: (goals: number, subs: number, score: string): Toast => ({
    kind: "ok", icon: "⚡", title: "Eventos registrados", detail: score,
    hint: `${goals} ${goals === 1 ? "gol" : "gols"} · ${subs} ${subs === 1 ? "substituição" : "substituições"}`,
    channel: "cap:events",
  }),

  /**
   * `rows` is how many rows were actually read; `to` is the highest position
   * printed. They are not the same number and must not be swapped. Positions
   * skip whenever clubs tie — 21, 21, 23 — so a twenty-team league with one
   * tie ends at 19 and would have been announced as having nineteen teams.
   *
   * Nothing here assumes a league size: Série C has twenty, the Premier
   * League twenty, a Brazilian state cup far fewer.
   */
  /**
   * `rows` is how many rows were read; `to` is the highest position printed.
   * They are not the same number and must not be swapped — positions skip
   * whenever clubs tie (21, 21, 23), so a twenty-team league with one tie ends
   * at 19th.
   *
   * `missing` comes from the competition's known size when there is one, and
   * is null when there is not. Saying how many are left is far more use than
   * a range the user has to subtract in their head, but inventing that number
   * would be worse than staying quiet.
   */
  leagueTable: (
    competition: string, from: number, to: number, rows: number,
    complete: boolean, missing: number | null,
  ): Toast => ({
    kind: "ok", icon: "☰", title: "Tabela registrada",
    detail: competition || "Classificação",
    hint: complete
      ? `${rows} ${rows === 1 ? "time" : "times"}`
      : missing != null && missing > 0
        ? `${from}º ao ${to}º — faltam ${missing}`
        : `${from}º ao ${to}º — role para ler o resto`,
    channel: "cap:table",
  }),

  fullTime: (score: string): Toast => ({
    kind: "ok", icon: "⏱", title: "Fim de jogo registrado", detail: score, channel: "cap:fullTime",
  }),

  registered: (summary: string): Toast => ({
    kind: "ok", icon: "🏁", title: "Partida registrada", detail: summary, channel: "cap:saved",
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

  /**
   * In automatic mode nothing was pressed, so a failure that says nothing
   * leaves the user believing a screen was recorded when it was not. This is
   * the only sign they get.
   */
  failed: (what: string): Toast => ({
    kind: "error", icon: "×", title: `Não consegui ler ${what}`,
    hint: "Tente de novo com a tela parada.", channel: "cap:failed",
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
