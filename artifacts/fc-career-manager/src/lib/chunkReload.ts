// Recovery for stale-deploy chunk failures.
//
// Every tab/view is a lazy `import()` of a hash-named chunk. After a deploy the
// old chunk files no longer exist on the server, so a session that stayed open
// (especially an installed PWA) dies with a blank screen the moment the user
// opens a tab whose chunk wasn't loaded yet. Reloading fetches the fresh
// index.html + new chunks and recovers transparently.

const KEY = "fc_chunk_reload_at";
const MIN_INTERVAL_MS = 60_000;

export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Failed to load module script|ChunkLoadError|Unable to preload CSS/i.test(msg);
}

// Reloads the page at most once per minute (guards against a reload loop when
// the failure is persistent, e.g. genuinely offline). Returns true if a reload
// was triggered.
export function tryChunkReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? "0");
    if (Date.now() - last < MIN_INTERVAL_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {}
  window.location.reload();
  return true;
}
