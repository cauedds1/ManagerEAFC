// In-progress match registration draft (Player Mode). Persisted to localStorage
// so nothing typed is lost when the modal is closed/minimized before saving.
// One draft per career PER CONTEXT — a half-registered club match must not
// resume (and get saved) as a national-team match after toggling contexts.

export type DraftContext = "club" | "national";

const KEY = (careerId: number, ctx: DraftContext) =>
  ctx === "club" ? `fc-player-match-draft-${careerId}` : `fc-player-match-draft-${careerId}-national`;

export function savePlayerDraft(careerId: number, data: unknown, ctx: DraftContext = "club"): void {
  try { localStorage.setItem(KEY(careerId, ctx), JSON.stringify(data)); } catch { /* noop */ }
}

export function loadPlayerDraft<T = unknown>(careerId: number, ctx: DraftContext = "club"): T | null {
  try {
    const raw = localStorage.getItem(KEY(careerId, ctx));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function clearPlayerDraft(careerId: number, ctx: DraftContext = "club"): void {
  try { localStorage.removeItem(KEY(careerId, ctx)); } catch { /* noop */ }
}

// A draft is worth resuming once an opponent has been entered (the modal needs
// it to save) or a personal goal was added.
export function hasPlayerDraft(careerId: number, ctx: DraftContext = "club"): boolean {
  const d = loadPlayerDraft<{ form?: { opponentName?: string }; perf?: { goals?: unknown[] } }>(careerId, ctx);
  if (!d) return false;
  const opp = d.form?.opponentName?.trim();
  const goals = Array.isArray(d.perf?.goals) ? d.perf!.goals!.length : 0;
  return !!opp || goals > 0;
}
