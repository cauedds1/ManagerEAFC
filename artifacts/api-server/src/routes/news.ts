import { Router } from "express";
import { db, seasonDataTable, careersTable, seasonsTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";

/**
 * News storage, one row per post.
 *
 * News used to live in season_data as a single JSON blob holding the whole
 * feed, so every save replaced the entire season's news in one statement. A
 * client that happened to hold a partial list — for instance one whose
 * in-memory cache was still empty right after a page load — wiped everything
 * else, and a user lost most of their feed that way.
 *
 * Here a post is a row. Adding one is an INSERT that cannot touch its
 * neighbours, and the only way a post leaves the feed is an explicit DELETE of
 * that specific id. There is no operation capable of losing the collection.
 */

const router = Router();

// ── Ownership ────────────────────────────────────────────────────────────────

async function ownsSeason(seasonId: string, userId: number): Promise<boolean> {
  const seasons = await db
    .select({ careerId: seasonsTable.careerId })
    .from(seasonsTable)
    .where(eq(seasonsTable.id, seasonId));
  if (seasons.length === 0) return false;

  const careers = await db
    .select({ userId: careersTable.userId })
    .from(careersTable)
    .where(eq(careersTable.id, seasons[0].careerId));
  if (careers.length === 0) return false;

  const owner = careers[0].userId;
  return owner === null || owner === userId;
}

// ── Types ────────────────────────────────────────────────────────────────────

interface StoredRow {
  id: string;
  post_json: string;
  deleted_at: string | number | null;
}

interface IncomingPost {
  id?: unknown;
  createdAt?: unknown;
  careerId?: unknown;
}

function postId(p: IncomingPost): string | null {
  return typeof p?.id === "string" && p.id.trim() ? p.id : null;
}

function createdAt(p: IncomingPost): number {
  return typeof p?.createdAt === "number" ? p.createdAt : Date.now();
}

function careerIdOf(p: IncomingPost): string {
  return typeof p?.careerId === "string" ? p.careerId : "";
}

// ── Writes ───────────────────────────────────────────────────────────────────

/** Upserts one post. Never touches any other row. */
async function upsertPost(seasonId: string, post: IncomingPost): Promise<boolean> {
  const id = postId(post);
  if (!id) return false;
  const now = Date.now();
  await db.execute(sql`
    INSERT INTO "news_posts" ("season_id", "id", "career_id", "post_json", "created_at", "updated_at", "deleted_at")
    VALUES (${seasonId}, ${id}, ${careerIdOf(post)}, ${JSON.stringify(post)}, ${createdAt(post)}, ${now}, NULL)
    ON CONFLICT ("season_id", "id") DO UPDATE
      SET "post_json" = EXCLUDED."post_json",
          "updated_at" = EXCLUDED."updated_at"
  `);
  return true;
}

/**
 * Imports the legacy season_data blob the first time a season is read.
 * Idempotent: it only runs while the season has no rows, and it preserves
 * deletions recorded under the old "news_deleted" key.
 */
async function importLegacyBlob(seasonId: string): Promise<number> {
  const existing = await db.execute(sql`
    SELECT 1 FROM "news_posts" WHERE "season_id" = ${seasonId} LIMIT 1
  `);
  if (existing.rows.length > 0) return 0;

  const rows = await db
    .select({ key: seasonDataTable.key, valueJson: seasonDataTable.valueJson })
    .from(seasonDataTable)
    .where(eq(seasonDataTable.seasonId, seasonId));

  const blob = rows.find((r) => r.key === "news");
  if (!blob) return 0;

  let posts: IncomingPost[];
  try {
    const parsed = JSON.parse(blob.valueJson);
    posts = Array.isArray(parsed) ? parsed : [];
  } catch { return 0; }
  if (posts.length === 0) return 0;

  let tombstones: Record<string, number> = {};
  const delBlob = rows.find((r) => r.key === "news_deleted");
  if (delBlob) {
    try {
      const parsed = JSON.parse(delBlob.valueJson);
      if (parsed && typeof parsed === "object") tombstones = parsed as Record<string, number>;
    } catch { /* ignore malformed */ }
  }

  let imported = 0;
  for (const post of posts) {
    const id = postId(post);
    if (!id || tombstones[id]) continue;
    if (await upsertPost(seasonId, post)) imported++;
  }
  return imported;
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get("/news/:seasonId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const imported = await importLegacyBlob(seasonId);
    if (imported > 0) {
      console.info(`[news] season ${seasonId}: imported ${imported} posts from the legacy blob`);
    }

    const result = await db.execute(sql`
      SELECT "id", "post_json", "deleted_at" FROM "news_posts"
      WHERE "season_id" = ${seasonId}
      ORDER BY "created_at" DESC
    `);

    const posts: unknown[] = [];
    const deleted: string[] = [];
    for (const raw of result.rows as unknown as StoredRow[]) {
      if (raw.deleted_at != null) { deleted.push(raw.id); continue; }
      try { posts.push(JSON.parse(raw.post_json)); } catch { /* skip corrupt row */ }
    }

    res.json({ posts, deleted });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar notícias", details: String(err) });
  }
});

/** Upserts posts without removing anything. Safe to call with a partial list. */
router.post("/news/:seasonId/bulk", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const { posts } = req.body as { posts?: IncomingPost[] };
  if (!Array.isArray(posts)) { res.status(400).json({ error: "posts é obrigatório" }); return; }
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    // Make sure the legacy feed is in place before adding to it, otherwise the
    // import would later be skipped and older posts would never arrive.
    await importLegacyBlob(seasonId);

    let saved = 0;
    for (const post of posts.slice(0, 500)) {
      if (await upsertPost(seasonId, post)) saved++;
    }
    res.json({ ok: true, saved });
  } catch (err) {
    res.status(500).json({ error: "Erro ao salvar notícias", details: String(err) });
  }
});

/** The only way a post leaves the feed. Soft delete doubles as a synced
 *  tombstone, so a device that still holds the post cannot resurrect it. */
router.delete("/news/:seasonId/:postId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const id = String(req.params.postId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    await db.execute(sql`
      INSERT INTO "news_posts" ("season_id", "id", "career_id", "post_json", "created_at", "updated_at", "deleted_at")
      VALUES (${seasonId}, ${id}, '', '{}', ${Date.now()}, ${Date.now()}, ${Date.now()})
      ON CONFLICT ("season_id", "id") DO UPDATE
        SET "deleted_at" = ${Date.now()}, "updated_at" = ${Date.now()}
    `);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao excluir notícia", details: String(err) });
  }
});

export default router;
