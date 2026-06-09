import type { NewsPost } from "@/types/noticias";
import type { Career } from "@/types/career";
import { putSeasonData } from "@/lib/apiStorage";
import { sessionGet, sessionSet, sessionDel } from "@/lib/sessionStore";
import { getEffectiveToken } from "@/lib/authToken";

function postsKey(seasonId: string): string {
  return `fc-career-noticias-${seasonId}`;
}

function lsGet<T>(key: string): T | null {
  try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T) : null; } catch { return null; }
}
function lsSet(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function lsSetTs(key: string): void {
  try { localStorage.setItem(key + "__ts", String(Date.now())); } catch {}
}

export function getPosts(seasonId: string): NewsPost[] {
  return sessionGet<NewsPost[]>(postsKey(seasonId)) ?? lsGet<NewsPost[]>(postsKey(seasonId)) ?? [];
}

export function getPostsEn(seasonId: string): NewsPost[] {
  return sessionGet<NewsPost[]>(postsKey(seasonId) + "_en") ?? [];
}

export function savePosts(seasonId: string, posts: NewsPost[]): void {
  sessionSet(postsKey(seasonId), posts);
  lsSet(postsKey(seasonId), posts);
  lsSetTs(postsKey(seasonId));
  void putSeasonData(seasonId, "news", posts);
}

export function addPost(seasonId: string, post: NewsPost): void {
  const posts = getPosts(seasonId);
  posts.unshift(post);
  savePosts(seasonId, posts);
}

export function removePost(seasonId: string, postId: string): void {
  const posts = getPosts(seasonId).filter((p) => p.id !== postId);
  savePosts(seasonId, posts);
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
