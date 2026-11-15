/**
 * How often automatic mode looks at the screen.
 *
 * It used to be a fixed one and a half seconds, forever. Every look asks the
 * operating system for a picture of the screen and then reads it for text, and
 * on some machines that is enough to make the mouse cursor hitch at every tick
 * — which, in a game, is the one thing nobody forgives.
 *
 * A fixed rate cannot be right for everyone: what a look costs depends on the
 * machine, the number of windows open and the game. So the loop measures what
 * its own looks cost and keeps itself to a small share of the time, and it eases
 * off when nothing it knows has appeared for a while.
 *
 * Pure, so each rule can be checked without a screen: a pacing rule that is
 * wrong shows up as either a stutter or a missed screen, never as an error.
 */

/** The fastest it ever goes. Menus last seconds, so this is already generous. */
export const BASE_MS = 2500;

/**
 * The slowest it goes while nothing is happening. Past this a screen that is
 * only up for a few seconds — a player's record, flicked through — would be
 * missed outright.
 */
export const IDLE_MAX_MS = 5000;

/** Hard ceiling, reached only by a machine where looking is genuinely slow. */
export const HARD_MAX_MS = 15000;

/**
 * The share of time spent looking, as a ratio: a look that takes 400ms is
 * spaced at least 400 × 8 apart, so it occupies about an eighth of the time at
 * the very most — and in practice far less, since most looks are cheaper.
 */
export const DUTY = 8;

/** After a recognised screen, stay quick this long: menus come in bursts. */
export const BURST_MS = 30_000;

/** Looks that found nothing before it starts to ease off. */
export const IDLE_AFTER = 20;

export interface PacingInput {
  /** The recent average cost of one look, in ms (the probe plus the reading). */
  costMs: number;
  /** Looks in a row that recognised nothing. */
  idleLooks: number;
  /** Time since a known screen last appeared; null if none has. */
  sinceRecognisedMs: number | null;
}

export function nextInterval(i: PacingInput): number {
  // The cost governor: never look more often than a small share of the time.
  const governed = Math.max(0, i.costMs) * DUTY;

  // Easing off when idle. Anything recognised recently means the user is in a
  // run of menus, where the next one is likely seconds away.
  const inBurst = i.sinceRecognisedMs != null && i.sinceRecognisedMs < BURST_MS;
  let idle = BASE_MS;
  if (!inBurst && i.idleLooks > IDLE_AFTER) {
    // Linear, one step per ten looks, so the slowdown is gradual and a single
    // quiet minute does not park it at the slowest rate.
    const steps = Math.floor((i.idleLooks - IDLE_AFTER) / 10) + 1;
    idle = Math.min(IDLE_MAX_MS, BASE_MS + steps * 500);
  }

  return Math.round(Math.min(HARD_MAX_MS, Math.max(BASE_MS, idle, governed)));
}

/**
 * A running average that forgets slowly.
 *
 * The first look after startup is the expensive one — the reader is warming up
 * — and one slow look must not leave the loop crawling for the rest of the
 * match, nor one fast one hide a genuinely heavy machine.
 */
export function smoothCost(previous: number | null, sample: number): number {
  if (previous == null) return sample;
  return previous * 0.8 + sample * 0.2;
}
