/**
 * The always-on indicator for automatic mode.
 *
 * Automatic mode is, by design, silent while it waits: nothing happens until a
 * known screen appears. That makes "it is working" and "it died" look the same
 * — a quiet corner of the screen — and the user would only find out at the end
 * of the match, when there is nothing to register.
 *
 * So the loop proves it is alive. This turns what it knows into one line and a
 * colour, from a clock and a handful of timestamps, so the rules for "alive",
 * "cannot see the game" and "stalled" can be checked without a game.
 */

export interface PillInput {
  now: number;
  running: boolean;
  /** When the last look at the screen actually produced an image. */
  lastProbeAt: number | null;
  /** The last screen that was recognised and read, and when. */
  lastRead: { what: string; at: number; ok: boolean } | null;
  reads: number;
  failures: number;
  spent: number;
  limit: number;
  /** How long the loop currently waits between looks. */
  intervalMs?: number;
}

export type PillTone = "live" | "blind" | "warn" | "off";

export interface Pill {
  tone: PillTone;
  /** The first line: what state it is in. */
  title: string;
  /** The second: what it last did, or why it is not. */
  detail: string;
}

/**
 * Silence long enough to be two missed looks. It scales with the pacing: the
 * loop now waits anywhere from two and a half to fifteen seconds between looks,
 * and a fixed four seconds would turn the indicator red on a perfectly healthy
 * loop that was simply taking its time.
 */
export const BLIND_AFTER_MS = 4000;

export function blindAfter(intervalMs: number | undefined): number {
  return Math.max(BLIND_AFTER_MS, Math.round((intervalMs ?? 0) * 2.5));
}

export function pillFor(i: PillInput): Pill {
  if (!i.running) return { tone: "off", title: "Automático desligado", detail: "" };

  // No image means no reading, ever. This is the state a user needs told: the
  // game window was closed or renamed, and the loop would otherwise sit there
  // looking healthy while seeing nothing.
  const lastSeen = i.lastProbeAt;
  if (lastSeen == null || i.now - lastSeen > blindAfter(i.intervalMs)) {
    return {
      tone: "blind",
      title: "Automático: sem ver o jogo",
      detail: "Não consigo capturar a janela. Confira em Configurações.",
    };
  }

  const counts = `${i.reads} ${i.reads === 1 ? "leitura" : "leituras"}`
    + (i.failures > 0 ? ` · ${i.failures} ${i.failures === 1 ? "falha" : "falhas"}` : "");

  if (i.limit > 0 && i.spent >= i.limit) {
    return { tone: "warn", title: "Automático: limite da partida", detail: `${counts} · parou de ler` };
  }

  if (i.lastRead) {
    const ago = Math.max(0, Math.round((i.now - i.lastRead.at) / 1000));
    const when = ago < 60 ? `há ${ago}s` : `há ${Math.round(ago / 60)} min`;
    return {
      tone: i.lastRead.ok ? "live" : "warn",
      title: "Automático: vigiando",
      detail: `${counts} · última: ${i.lastRead.what} ${when}`,
    };
  }

  return { tone: "live", title: "Automático: vigiando", detail: "nenhuma tela lida ainda" };
}
