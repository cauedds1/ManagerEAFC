import { getEffectiveToken } from "@/lib/authToken";

function authHeaders(): Record<string, string> {
  const token = getEffectiveToken();
  return token
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { "Content-Type": "application/json" };
}

const DRAFT_KEY = "match-draft";

export async function saveDraftToServer(seasonId: string, draft: unknown): Promise<void> {
  try {
    const token = getEffectiveToken();
    if (!token) return;
    await fetch(`/api/data/season/${encodeURIComponent(seasonId)}/${DRAFT_KEY}`, {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ value: draft }),
    });
  } catch {
    // non-fatal: localStorage is the primary source
  }
}

export async function deleteDraftFromServer(seasonId: string): Promise<void> {
  try {
    const token = getEffectiveToken();
    if (!token) return;
    await fetch(`/api/data/season/${encodeURIComponent(seasonId)}/${DRAFT_KEY}`, {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ value: null }),
    });
  } catch {
    // non-fatal
  }
}

export async function loadDraftFromServer(seasonId: string): Promise<unknown | null> {
  try {
    const token = getEffectiveToken();
    if (!token) return null;
    const res = await fetch(`/api/data/season/${encodeURIComponent(seasonId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Record<string, unknown> };
    const draft = json.data?.[DRAFT_KEY];
    if (!draft || draft === null) return null;
    return draft;
  } catch {
    return null;
  }
}

export async function hasServerDraft(seasonId: string): Promise<boolean> {
  const draft = await loadDraftFromServer(seasonId);
  if (!draft || typeof draft !== "object") return false;
  const d = draft as Record<string, unknown>;
  return !!(
    (typeof d.opponent === "string" && d.opponent.trim()) ||
    (Array.isArray(d.starterIds) && (d.starterIds as unknown[]).length > 0) ||
    (typeof d.myScore === "number" && d.myScore > 0) ||
    (typeof d.opponentScore === "number" && d.opponentScore > 0)
  );
}
