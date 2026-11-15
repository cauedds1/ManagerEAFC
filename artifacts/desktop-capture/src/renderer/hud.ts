import { type Toast, type ToastKind, toasts } from "../shared/toastCopy";
import { CUES, MAX_CUE_MS, normalizeVolume, type SoundCue } from "../shared/soundCues";
import type { Pill } from "../shared/autoPill";

export { toasts };
export type { Toast, ToastKind };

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

// ── Sound ────────────────────────────────────────────────────────────────────

let audio: AudioContext | null = null;

/**
 * Plays a cue by synthesising its notes.
 *
 * Done here rather than in the main process because this is where Web Audio
 * lives — and it keeps working when the window is not on screen, which is the
 * case that matters: in exclusive fullscreen nothing can be drawn over the
 * game, and the ear is the only channel left.
 *
 * Each note gets an attack and a release. A tone that starts and stops at full
 * amplitude clicks, and a click on every capture is the first thing a user
 * would turn the whole feature off for.
 */
export function playCue(cue: SoundCue, volume: number): void {
  const notes = CUES[cue];
  if (!notes) return;
  try {
    audio ??= new AudioContext();
    // A context created without a gesture starts suspended in some builds.
    if (audio.state === "suspended") void audio.resume();

    // Headroom: three notes at full gain over a game's own audio is a shout.
    const master = (normalizeVolume(volume) / 100) * 0.3;
    if (master <= 0) return;

    const now = audio.currentTime;
    for (const n of notes) {
      const start = now + n.at / 1000;
      const end = start + Math.min(n.ms, MAX_CUE_MS) / 1000;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = n.wave;
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, n.gain * master), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  } catch {
    // No audio device is not worth a crash in the display; the card still shows.
  }
}

// ── Automatic-mode indicator ─────────────────────────────────────────────────

/**
 * The always-on pill.
 *
 * Small and in the corner OPPOSITE the toasts, so a card never lands on top of
 * it. It exists for one reason: automatic mode is quiet by design, and a quiet
 * corner looks the same whether it is working or dead.
 */
function renderPill(p: Pill | null): void {
  const el = document.getElementById("pill");
  if (!el) return;
  if (!p || p.tone === "off") {
    el.classList.remove("on");
    return;
  }
  el.className = `on ${p.tone}`;
  const title = el.querySelector(".pill-title");
  const detail = el.querySelector(".pill-detail");
  if (title) title.textContent = p.title;
  if (detail) detail.textContent = p.detail;
}

// The main process pushes toasts through the preload bridge.
declare global {
  interface Window {
    hud?: {
      onToast(handler: (t: Toast) => void): void;
      onClear?(handler: (channel: string) => void): void;
      onSound?(handler: (p: { cue: SoundCue; volume: number }) => void): void;
      onStatus?(handler: (p: Pill | null) => void): void;
    };
  }
}
window.hud?.onToast((t) => show(t));
window.hud?.onClear?.((channel) => clearChannel(channel));
window.hud?.onSound?.((p) => playCue(p.cue, p.volume));
window.hud?.onStatus?.((p) => renderPill(p));
