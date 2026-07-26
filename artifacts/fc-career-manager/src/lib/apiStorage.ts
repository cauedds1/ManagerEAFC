import { getEffectiveToken } from "@/lib/authToken";

const BASE = "/api";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getAiHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", ...authHeader() };
}

// ── Sync outbox ──────────────────────────────────────────────────────────────
// Every PUT below is fire-and-forget at the call sites; a silently lost
// request used to permanently diverge this device from the server (news
// vanishing on refresh, data missing on other devices). Failed PUTs now
// retry with backoff and, if still failing, persist to an outbox that is
// flushed on boot, on regaining connectivity and after any successful PUT.

const OUTBOX_KEY = "fc-sync-outbox-v1";
interface OutboxEntry { type: "season" | "career"; id: string; key: string; value: unknown; ts: number }

function readOutbox(): OutboxEntry[] {
  try { const r = localStorage.getItem(OUTBOX_KEY); return r ? (JSON.parse(r) as OutboxEntry[]) : []; }
  catch { return []; }
}
function writeOutbox(list: OutboxEntry[]): void {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-50))); } catch { /* quota */ }
}

async function rawPut(type: "season" | "career", id: string, key: string, value: unknown): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/data/${type}/${encodeURIComponent(id)}/${encodeURIComponent(key)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ value }),
    });
    return res.ok;
  } catch { return false; }
}

let flushingOutbox = false;
export async function flushSyncOutbox(): Promise<void> {
  if (flushingOutbox) return;
  flushingOutbox = true;
  try {
    let list = readOutbox();
    for (const entry of [...list]) {
      const ok = await rawPut(entry.type, entry.id, entry.key, entry.value);
      if (!ok) break; // still unreachable — keep the rest for the next flush
      list = list.filter((e) => e !== entry);
      writeOutbox(list);
    }
  } finally { flushingOutbox = false; }
}

async function putWithRetry(type: "season" | "career", id: string, key: string, value: unknown): Promise<void> {
  for (const delay of [0, 1500, 4000]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    if (await rawPut(type, id, key, value)) {
      void flushSyncOutbox();
      return;
    }
  }
  // Latest value per (type,id,key) wins — replace any queued older write.
  const list = readOutbox().filter((e) => !(e.type === type && e.id === id && e.key === key));
  list.push({ type, id, key, value, ts: Date.now() });
  writeOutbox(list);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => { void flushSyncOutbox(); });
  window.setTimeout(() => { void flushSyncOutbox(); }, 3000);
}

export async function putSeasonData(seasonId: string, key: string, value: unknown): Promise<void> {
  await putWithRetry("season", seasonId, key, value);
}

export async function putCareerData(careerId: string, key: string, value: unknown): Promise<void> {
  await putWithRetry("career", careerId, key, value);
}

export async function loadSeasonData(seasonId: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(`${BASE}/data/season/${encodeURIComponent(seasonId)}`, {
      headers: authHeader(),
    });
    if (!res.ok) return {};
    const json = await res.json() as { data: Record<string, unknown> };
    return json.data ?? {};
  } catch {
    return {};
  }
}

export async function loadCareerData(careerId: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(`${BASE}/data/career/${encodeURIComponent(careerId)}`, {
      headers: authHeader(),
    });
    if (!res.ok) return {};
    const json = await res.json() as { data: Record<string, unknown> };
    return json.data ?? {};
  } catch {
    return {};
  }
}
