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
    rawSetItem.call(localStorage, key, value);
    return true;
  } catch (err) {
    if (!isQuotaError(err)) return false;
    // UTF-16: 2 bytes per code unit, plus room for the key itself.
    if (reclaimSpace((value.length + key.length) * 2, key) === 0) return false;
    try {
      rawSetItem.call(localStorage, key, value);
      return true;
    } catch { return false; }
  }
}

// ── Guard for every other write ──────────────────────────────────────────────

/** The browser's own setItem, kept before the guard below replaces it. */
const rawSetItem: (this: Storage, key: string, value: string) => void =
  typeof Storage !== "undefined" ? Storage.prototype.setItem : function (this: Storage, k: string, v: string) { this[k] = v; };

let reportedFull = false;

/** Logs, once, the biggest keys: what filled the storage. */
function reportFullStorage(failedKey: string): void {
  if (reportedFull) return;
  reportedFull = true;
  try {
    const sizes: { key: string; kb: number }[] = [];
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const kb = Math.round(((localStorage.getItem(k)?.length ?? 0) + k.length) * 2 / 1024);
      total += kb;
      sizes.push({ key: k, kb });
    }
    sizes.sort((a, b) => b.kb - a.kb);
    console.warn(`[storage] localStorage cheio (${total} KB) ao gravar "${failedKey}". Maiores chaves:`,
      sizes.slice(0, 15).map((s) => `${s.key}: ${s.kb} KB`).join(" | "));
  } catch { /* diagnostics only */ }
}

/**
 * Makes a full storage harmless for the ~120 direct `localStorage.setItem`
 * calls across the app. Those caches are rebuilt from the server, but an
 * uncaught QuotaExceededError thrown during render blanked the whole page.
 * Now a failed write first reclaims rebuildable caches and retries; if it
 * still does not fit, the write is dropped with a warning instead of
 * throwing. safeSetItem keeps reporting failure (it uses the raw setter).
 */
export function installStorageQuotaGuard(): void {
  if (typeof Storage === "undefined" || typeof localStorage === "undefined") return;
  const guarded = function (this: Storage, key: string, value: string): void {
    try {
      rawSetItem.call(this, key, value);
    } catch (err) {
      if (this !== localStorage || !isQuotaError(err)) throw err;
      const v = String(value);
      if (reclaimSpace((v.length + key.length) * 2, key) > 0) {
        try { rawSetItem.call(this, key, v); return; } catch { /* still full */ }
      }
      reportFullStorage(key);
    }
  };
  if (Storage.prototype.setItem !== guarded) Storage.prototype.setItem = guarded;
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
