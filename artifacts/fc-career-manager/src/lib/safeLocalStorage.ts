/**
 * Verified localStorage writes with quota recovery.
 *
 * Every write in this app used to be `try { setItem } catch {}`. When the
 * quota filled up (squad caches are permanent and a season of matches is
 * ~2 MB), the data write failed silently while the tiny companion
 * `__ts` freshness marker still succeeded — so a frozen copy got stamped as
 * "fresh" and the sync layer served it over the good server copy, making
 * newly registered matches disappear on every reload.
 *
 * Writes now report success, and a failed write first tries to reclaim space
 * from caches that can be rebuilt from the server before giving up.
 */

/** Key prefixes safe to drop under pressure: all re-fetchable from the API. */
const RECLAIMABLE_PREFIXES = [
  "fc-career-manager-squad-", // per-team squad cache (permanent, no TTL)
];

/** Fired after entries were evicted so in-memory mirrors can invalidate. */
export const STORAGE_RECLAIMED_EVENT = "fc-storage-reclaimed";

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  // Safari throws QUOTA_EXCEEDED_ERR, Firefox NS_ERROR_DOM_QUOTA_REACHED
  return (
    err.name === "QuotaExceededError" ||
    err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    err.name === "QUOTA_EXCEEDED_ERR"
  );
}

function isReclaimable(key: string, exceptKey: string): boolean {
  if (key === exceptKey) return false;
  if (key.endsWith("-lru")) return false; // eviction bookkeeping, not payload
  return RECLAIMABLE_PREFIXES.some((p) => key.startsWith(p));
}

/**
 * Drops reclaimable cache entries, biggest first, until at least `needed`
 * bytes were freed (or nothing is left to drop). Returns bytes freed.
 */
function reclaimSpace(needed: number, exceptKey: string): number {
  const entries: { key: string; size: number }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !isReclaimable(key, exceptKey)) continue;
      entries.push({ key, size: (localStorage.getItem(key)?.length ?? 0) + key.length });
    }
  } catch { return 0; }

  entries.sort((a, b) => b.size - a.size);

  let freed = 0;
  for (const entry of entries) {
    try { localStorage.removeItem(entry.key); } catch { continue; }
    freed += entry.size;
    // Reclaim a healthy margin so the next few writes don't thrash.
    if (freed >= needed * 2) break;
  }

  if (freed > 0 && typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(STORAGE_RECLAIMED_EVENT)); } catch { /* no-op */ }
  }
  return freed;
}

/**
 * Writes to localStorage, reclaiming space on quota errors.
 * @returns true only when the value is actually persisted.
 */
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) return false;
    // UTF-16: 2 bytes per code unit, plus room for the key itself.
    if (reclaimSpace((value.length + key.length) * 2, key) === 0) return false;
    try {
      localStorage.setItem(key, value);
      return true;
    } catch { return false; }
  }
}

/** JSON variant of {@link safeSetItem}. Returns false if the value is unserializable. */
export function safeSetJson(key: string, value: unknown): boolean {
  let raw: string;
  try { raw = JSON.stringify(value); } catch { return false; }
  return safeSetItem(key, raw);
}

/**
 * Writes a value together with its freshness marker. The marker is written
 * ONLY when the value itself landed — a stale copy must never be able to
 * claim it is fresh, because the sync layer trusts that marker over the
 * server's copy.
 * @returns true when both writes succeeded.
 */
export function safeSetJsonWithTs(key: string, value: unknown): boolean {
  if (!safeSetJson(key, value)) return false;
  return safeSetItem(`${key}__ts`, String(Date.now()));
}
