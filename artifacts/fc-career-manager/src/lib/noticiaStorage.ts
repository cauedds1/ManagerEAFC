import type { NewsPost } from "@/types/noticias";
import type { Career } from "@/types/career";
import { putSeasonData } from "@/lib/apiStorage";
import { sessionGet, sessionSet, sessionDel } from "@/lib/sessionStore";
import { getEffectiveToken } from "@/lib/authToken";
import { safeSetJson, safeSetJsonWithTs } from "@/lib/safeLocalStorage";

/** Fired whenever the stored feed changes, from a save or from a sync.
 *  Without it the tab only re-read on a season switch or when the user
 *  generated a post, so news arriving from the server stayed invisible until
 *  a manual refresh. */
export const NEWS_UPDATED_EVENT = "fc:news-updated";

export function notifyNewsChanged(seasonId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(NEWS_UPDATED_EVENT, { detail: { seasonId } }));
  } catch { /* no-op */ }
}

function postsKey(seasonId: string): string {
  return `fc-career-noticias-${seasonId}`;
}

function lsGet<T>(key: string): T | null {
  try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T) : null; } catch { return null; }
}
function lsSet(key: string, value: unknown): boolean {
  return safeSetJson(key, value);
}
/** See matchStorage: the freshness marker must never outlive a failed write. */
function lsSetFresh(key: string, value: unknown): boolean {
  return safeSetJsonWithTs(key, value);
}

/**
 * Reads the feed as the UNION of both caches.
 *
 * It used to pick one — `session ?? localStorage` — which meant the feed
 * showed whatever a single cache happened to hold. The two drift constantly:
 * a localStorage write can fail on quota, a sync writes both but a save that
 * raced it wrote only one, and the in-memory map is empty right after a
 * reload. Picking one made posts blink in and out between loads, which is
 * what users saw as "a notícia de 2h atrás não aparecia e depois do F5
 * apareceu".
 *
 * Merging them means a post is visible while ANY cache still has it, so the
 * tab is stable no matter which one is fresher. Deleted posts stay gone: the
 * tombstone list is applied on the way out, so a stale cache cannot bring one
 * back.
 */
export function getPosts(seasonId: string): NewsPost[] {
  const key = postsKey(seasonId);
  const session = sessionGet<NewsPost[]>(key) ?? [];
  const stored = lsGet<NewsPost[]>(key) ?? [];
  if (session.length === 0 && stored.length === 0) return [];

  const byId = new Map<string, NewsPost>();
  // Session last: it is the more recently written copy, so it wins on ties.
  for (const post of [...stored, ...session]) {
    if (post?.id) byId.set(post.id, post);
  }

  const tombs = getNewsTombstones(seasonId);
  return [...byId.values()]
    .filter((post) => !tombs[post.id])
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function getPostsEn(seasonId: string): NewsPost[] {
  return sessionGet<NewsPost[]>(postsKey(seasonId) + "_en") ?? [];
}

/**
 * Saves the feed, and pushes it to the server as the season's whole news list.
 *
 * Because the push is a full replace, any caller that happens to hold an
 * incomplete list would wipe the rest of the user's news server-side. That is
 * exactly what happened: addPost() reads session-then-localStorage, and on a
 * device where neither was populated yet (fresh browser, or before the season
 * sync finished) it built `[newPost]` from nothing and replaced the server
 * copy with a single article.
 *
 * A post may now only leave the list if it carries a deletion tombstone.
 * Anything that vanished for any other reason is a bug, so it is merged back
 * in rather than persisted as a loss.
 */
function preserveUntombstoned(seasonId: string, posts: NewsPost[]): NewsPost[] {
  // Compare against BOTH caches: whichever one the caller did not read from is
  // exactly the one whose posts would be dropped.
  const previous = [
    ...(lsGet<NewsPost[]>(postsKey(seasonId)) ?? []),
    ...(sessionGet<NewsPost[]>(postsKey(seasonId)) ?? []),
  ];
  if (previous.length === 0) return posts;

  const keptIds = new Set(posts.map((p) => p.id));
  const tombs = getNewsTombstones(seasonId);
  const seen = new Set<string>();
  const droppedWithoutDeletion = previous.filter((p) => {
    if (!p?.id || keptIds.has(p.id) || tombs[p.id] || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
  if (droppedWithoutDeletion.length === 0) return posts;

  return [...posts, ...droppedWithoutDeletion].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

/** Upserts the feed row by row. Posts absent from `list` are left alone on the
 *  server — only removePost() can take one out. */
async function pushPosts(seasonId: string, list: NewsPost[]): Promise<void> {
  if (list.length === 0) return;
  try {
    await fetch(`/api/news/${encodeURIComponent(seasonId)}/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify({ posts: list }),
    });
  } catch { /* offline — localStorage keeps it until the next save */ }
}

export function savePosts(seasonId: string, posts: NewsPost[]): void {
  const safe = preserveUntombstoned(seasonId, posts);
  sessionSet(postsKey(seasonId), safe);
  lsSetFresh(postsKey(seasonId), safe);
  // One row per post. The old whole-feed replace is gone: no save can drop a
  // post it simply did not know about.
  void pushPosts(seasonId, safe);
  notifyNewsChanged(seasonId);
}

export function addPost(seasonId: string, post: NewsPost): void {
  // Build on the union of both caches, never on whichever one answers first.
  // getPosts() prefers the in-memory map, which is empty right after a page
  // load — an add running before the season sync finished would otherwise
  // rebuild the feed from nothing and push that as the complete list.
  const session = sessionGet<NewsPost[]>(postsKey(seasonId)) ?? [];
  const stored = lsGet<NewsPost[]>(postsKey(seasonId)) ?? [];
  const byId = new Map<string, NewsPost>();
  for (const p of [...stored, ...session]) if (p?.id) byId.set(p.id, p);
  const tombs = getNewsTombstones(seasonId);
  const known = [...byId.values()].filter((p) => !tombs[p.id]);
  savePosts(seasonId, [post, ...known.filter((p) => p.id !== post.id)]);
}

// Deletion tombstones (30 days): the sync merge unions local+server posts so
// a lost push can never make news vanish — tombstones stop deleted posts from
// being resurrected by that union.
const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
function tombstonesKey(seasonId: string): string {
  return `fc-career-noticias-del-${seasonId}`;
}
/** Persists deletions so every device agrees on them, not just this one. */
export function saveNewsTombstones(seasonId: string, map: Record<string, number>): void {
  lsSet(tombstonesKey(seasonId), map);
  void putSeasonData(seasonId, "news_deleted", map);
}

/** Merges the server's deletion list into this device's, keeping the earliest
 *  timestamp per id. Returns true when the local copy gained entries. */
export function mergeNewsTombstones(seasonId: string, remote: unknown): boolean {
  if (!remote || typeof remote !== "object") return false;
  const local = getNewsTombstones(seasonId);
  let changed = false;
  for (const [id, ts] of Object.entries(remote as Record<string, unknown>)) {
    const when = typeof ts === "number" ? ts : Date.now();
    if (local[id] == null || when < local[id]) { local[id] = when; changed = true; }
  }
  if (changed) lsSet(tombstonesKey(seasonId), local);
  return changed;
}

export function getNewsTombstones(seasonId: string): Record<string, number> {
  const map = lsGet<Record<string, number>>(tombstonesKey(seasonId)) ?? {};
  const now = Date.now();
  let dirty = false;
  for (const [id, ts] of Object.entries(map)) {
    if (now - ts > TOMBSTONE_TTL_MS) { delete map[id]; dirty = true; }
  }
  if (dirty) lsSet(tombstonesKey(seasonId), map);
  return map;
}

export function removePost(seasonId: string, postId: string): void {
  const posts = getPosts(seasonId).filter((p) => p.id !== postId);
  const tombs = getNewsTombstones(seasonId);
  tombs[postId] = Date.now();
  saveNewsTombstones(seasonId, tombs);
  savePosts(seasonId, posts);
  // Deleting a specific id is now the only server-side removal there is.
  void fetch(`/api/news/${encodeURIComponent(seasonId)}/${encodeURIComponent(postId)}`, {
    method: "DELETE",
    headers: { ...getAuthHeader() },
  }).catch(() => { /* tombstone still guards the local merge */ });
}

/**
 * One-time repair for feeds flooded with the "welcome" article.
 *
 * A regression re-ran the Free-plan unlock on every app open, and the welcome
 * post was created with a fresh random id each time, so it stacked instead of
 * replacing itself. Collapses those duplicates to the earliest one, leaving
 * every other post untouched.
 *
 * @returns how many duplicates were removed.
 */
export function dedupeWelcomePosts(seasonId: string, careerId: string): number {
  const posts = getPosts(seasonId);
  if (posts.length === 0) return 0;

  const isWelcome = (p: NewsPost) =>
    p.id === `welcome-${careerId}` ||
    (p.sourceHandle === "@fccareerapp" && p.category === "conquista");

  const welcomes = posts.filter(isWelcome);
  if (welcomes.length <= 1) return 0;

  const keep = welcomes.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
  const cleaned = posts.filter((p) => !isWelcome(p) || p.id === keep.id);
  const removed = posts.length - cleaned.length;

  // Tombstone the discarded copies so the sync union cannot resurrect them.
  const tombs = getNewsTombstones(seasonId);
  for (const w of welcomes) if (w.id !== keep.id) tombs[w.id] = Date.now();
  saveNewsTombstones(seasonId, tombs);

  savePosts(seasonId, cleaned);
  return removed;
}

export function generatePostId(): string {
  return `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function generateCommentId(): string {
  return `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function clearPosts(seasonId: string): void {
  sessionDel(postsKey(seasonId));
  try { localStorage.removeItem(postsKey(seasonId)); localStorage.removeItem(postsKey(seasonId) + "__ts"); } catch {}
}

export function updatePost(seasonId: string, postId: string, updates: Partial<NewsPost>): void {
  const posts = getPosts(seasonId);
  const idx = posts.findIndex((p) => p.id === postId);
  if (idx === -1) return;
  posts[idx] = { ...posts[idx], ...updates };
  savePosts(seasonId, posts);
}

export function generateNoticia(_career: Career, _trigger: string): null {
  return null;
}

// ── Favorites ─────────────────────────────────────────────────────────────────

function favoritesKey(careerId: string): string {
  return `fc-career-noticias-fav-${careerId}`;
}

export function getFavoritePostIds(careerId: string): Set<string> {
  const arr = lsGet<string[]>(favoritesKey(careerId)) ?? [];
  return new Set(arr);
}

export function toggleFavoritePost(careerId: string, postId: string): boolean {
  const ids = getFavoritePostIds(careerId);
  const nowFav = !ids.has(postId);
  if (nowFav) ids.add(postId); else ids.delete(postId);
  lsSet(favoritesKey(careerId), [...ids]);
  return nowFav;
}

function getAuthHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function deleteMediaFromR2(imageKey?: string, videoKey?: string): Promise<void> {
  const keys = [imageKey, videoKey].filter((k): k is string => !!k);
  await Promise.allSettled(
    keys.map((key) =>
      fetch(`/api/storage/objects?key=${encodeURIComponent(key)}`, {
        method: "DELETE",
        headers: { ...getAuthHeader() },
      }),
    ),
  );
}

/** Loads the feed from its own table, with the server's deletion list. */
export async function fetchNewsFromDb(
  seasonId: string,
): Promise<{ posts: NewsPost[]; deleted: string[] } | null> {
  try {
    const res = await fetch(`/api/news/${encodeURIComponent(seasonId)}`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) return null;
    const json = await res.json() as { posts?: NewsPost[]; deleted?: string[] };
    return { posts: json.posts ?? [], deleted: json.deleted ?? [] };
  } catch {
    return null;
  }
}
