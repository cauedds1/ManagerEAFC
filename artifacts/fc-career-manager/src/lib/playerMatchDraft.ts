// In-progress match registration draft (Player Mode). Persisted to localStorage
// so nothing typed is lost when the modal is closed/minimized before saving.
// One draft per career (the active in-progress match).

const KEY = (careerId: number) => `fc-player-match-draft-${careerId}`;

export function savePlayerDraft(careerId: number, data: unknown): void {
  try { localStorage.setItem(KEY(careerId), JSON.stringify(data)); } catch { /* noop */ }
}

export function loadPlayerDraft<T = unknown>(careerId: number): T | null {
  try {
    const raw = localStorage.getItem(KEY(careerId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function clearPlayerDraft(careerId: number): void {
  try { localStorage.removeItem(KEY(careerId)); } catch { /* noop */ }
}

// A draft is worth resuming once an opponent has been entered (the modal needs
// it to save) or a personal goal was added.
export function hasPlayerDraft(careerId: number): boolean {
  const d = loadPlayerDraft<{ form?: { opponentName?: string }; perf?: { goals?: unknown[] } }>(careerId);
  if (!d) return false;
  const opp = d.form?.opponentName?.trim();
  const goals = Array.isArray(d.perf?.goals) ? d.perf!.goals!.length : 0;
  return !!opp || goals > 0;
}
