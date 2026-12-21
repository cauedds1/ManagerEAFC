/**
 * The sounds, as data.
 *
 * Synthesised rather than shipped as audio files: nothing to bundle, nothing
 * to license, no file that can be missing from an installer. A cue is a few
 * notes, and the HUD turns them into a tone.
 *
 * The point of sound here is the one thing the screen cannot do. The game is
 * often fullscreen, where nothing can be drawn over it — so the ear is the only
 * channel that always works, and a cue has to be recognisable without looking.
 * That is why they differ in SHAPE, not just pitch: a rising pair is good news,
 * a falling one is bad, a single tick is "I have started", and nobody should
 * have to think about which is which in the middle of a match.
 */

export type SoundCue =
  /** A capture began. Short and soft — it fires on every single read. */
  | "started"
  /** A read finished and its data was taken. */
  | "done"
  /** The whole match was registered. The one worth a small flourish. */
  | "registered"
  /** Something went wrong and the user has to act. */
  | "failed"
  /** The Alt+Q queue is empty again: the last screen taken has been read. */
  | "queueDone"
  /** Worked, but with something to check. Neither good nor bad news. */
  | "warn"
  | "autoOn"
  | "autoOff";

export interface Note {
  /** Hertz. */
  freq: number;
  /** When it starts, from the start of the cue, in ms. */
  at: number;
  /** How long it sounds, in ms. */
  ms: number;
  wave: "sine" | "triangle" | "square";
  /** 0..1 before the master volume. */
  gain: number;
}

export const CUES: Record<SoundCue, Note[]> = {
  started: [
    { freq: 880, at: 0, ms: 70, wave: "sine", gain: 0.5 },
  ],
  done: [
    { freq: 660, at: 0, ms: 110, wave: "sine", gain: 0.7 },
    { freq: 990, at: 110, ms: 170, wave: "sine", gain: 0.7 },
  ],
  registered: [
    { freq: 523, at: 0, ms: 110, wave: "triangle", gain: 0.75 },
    { freq: 659, at: 110, ms: 110, wave: "triangle", gain: 0.75 },
    { freq: 784, at: 220, ms: 110, wave: "triangle", gain: 0.75 },
    { freq: 1047, at: 330, ms: 280, wave: "triangle", gain: 0.8 },
  ],
  queueDone: [
    { freq: 1568, at: 0, ms: 80, wave: "sine", gain: 0.6 },
    { freq: 1568, at: 140, ms: 80, wave: "sine", gain: 0.6 },
    { freq: 2093, at: 280, ms: 320, wave: "sine", gain: 0.65 },
  ],
  failed: [
    { freq: 330, at: 0, ms: 170, wave: "square", gain: 0.45 },
    { freq: 220, at: 170, ms: 300, wave: "square", gain: 0.45 },
  ],
  warn: [
    { freq: 520, at: 0, ms: 90, wave: "triangle", gain: 0.7 },
    { freq: 520, at: 160, ms: 90, wave: "triangle", gain: 0.7 },
  ],
  autoOn: [
    { freq: 600, at: 0, ms: 90, wave: "sine", gain: 0.6 },
    { freq: 800, at: 90, ms: 90, wave: "sine", gain: 0.6 },
    { freq: 1000, at: 180, ms: 160, wave: "sine", gain: 0.6 },
  ],
  autoOff: [
    { freq: 800, at: 0, ms: 90, wave: "sine", gain: 0.5 },
    { freq: 600, at: 90, ms: 180, wave: "sine", gain: 0.5 },
  ],
};

/** Longest a cue may run. A sound that outlasts the moment becomes noise. */
export const MAX_CUE_MS = 800;

export function cueDuration(cue: SoundCue): number {
  return Math.max(...CUES[cue].map((n) => n.at + n.ms));
}

/** 0–100 from the settings; anything else becomes the default, never silence-by-accident. */
export const DEFAULT_VOLUME = 60;

export function normalizeVolume(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : DEFAULT_VOLUME;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * Which cue a card makes, if any.
 *
 * An explicit `sound` wins. Otherwise the KIND decides, and only for the two
 * that demand attention: an error is always audible, because a failure that is
 * only drawn is invisible exactly when the game covers the screen. Plain
 * confirmations stay silent unless they say otherwise — a sound on every
 * "rascunho" card would teach the user to ignore sound.
 */
export function soundFor(t: { kind: string; sound?: SoundCue | null }): SoundCue | null {
  if (t.sound === null) return null;
  if (t.sound) return t.sound;
  if (t.kind === "error") return "failed";
  if (t.kind === "warn") return "warn";
  return null;
}
