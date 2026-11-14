import { Router } from "express";
import { db, careersTable, seasonsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { deleteFileFromR2 } from "../lib/r2Storage";

/**
 * Screenshots a player took during a match.
 *
 * The capture client already has the screen in hand, so a key press can keep a
 * moment — a goal, a last-minute save — and the web app shows it with the
 * match it belongs to. The image itself goes through the normal upload route;
 * this only records which match it belongs to.
 *
 * Kept in its own table rather than inside the match record. A match's JSON is
 * rewritten whenever anything about it changes, and attaching screenshots
 * there would mean two writers racing over one blob on exactly the path that
 * has already cost this project data once.
 */

const router = Router();

/** Screenshots per match. A cap exists because every one of these is a file
 *  that is stored and served forever, and a held-down key would otherwise fill
 *  a bucket. */
export const MAX_MEDIA_PER_MATCH = 7;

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

interface MediaRow {
  id: string;
  url: string;
  storage_key: string | null;
  caption: string | null;
  taken_at: string | number | null;
  created_at: string | number;
}

function rowToMedia(r: MediaRow) {
  return {
    id: r.id,
    url: r.url,
    caption: r.caption ?? "",
    takenAt: r.taken_at != null ? Number(r.taken_at) : null,
    createdAt: Number(r.created_at),
  };
}

function generateId(): string {
  return `med-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get("/matches/:seasonId/:matchId/media", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const matchId = String(req.params.matchId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const result = await db.execute(sql`
      SELECT "id", "url", "storage_key", "caption", "taken_at", "created_at"
      FROM "match_media"
      WHERE "season_id" = ${seasonId} AND "match_id" = ${matchId}
      ORDER BY "created_at" ASC
    `);
    const media = (result.rows as unknown as MediaRow[]).map(rowToMedia);
    res.json({ media, limit: MAX_MEDIA_PER_MATCH, remaining: Math.max(0, MAX_MEDIA_PER_MATCH - media.length) });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar imagens", details: String(err) });
  }
});

/**
 * Attaches an already-uploaded image to a match.
 *
 * The limit is enforced here and nowhere else that matters. A client-side
 * check is a convenience; this is the one a second device, a retry, or a
 * capture client that lost track of the count has to get past.
 *
 * Going over does not replace the oldest. Every one of these was a deliberate
 * key press, and quietly discarding the first to make room for the eighth
 * destroys something the user chose to keep. It is refused, and the refusal
 * says what to do.
 */
router.post("/matches/:seasonId/:matchId/media", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const matchId = String(req.params.matchId);
  const { url, storageKey, caption, takenAt } = req.body as {
    url?: string; storageKey?: string; caption?: string; takenAt?: number;
  };

  if (typeof url !== "string" || !/^https?:\/\//.test(url)) {
    res.status(400).json({ error: "url é obrigatória" }); return;
  }

  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const countRes = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM "match_media"
      WHERE "season_id" = ${seasonId} AND "match_id" = ${matchId}
    `);
    const used = Number((countRes.rows[0] as { n?: number } | undefined)?.n ?? 0);
    if (used >= MAX_MEDIA_PER_MATCH) {
      res.status(409).json({
        error: `Esta partida já tem ${MAX_MEDIA_PER_MATCH} imagens. Apague uma para adicionar outra.`,
        code: "MEDIA_LIMIT_REACHED",
        limit: MAX_MEDIA_PER_MATCH,
      });
      return;
    }

    const id = generateId();
    const now = Date.now();
    await db.execute(sql`
      INSERT INTO "match_media"
        ("season_id", "match_id", "id", "url", "storage_key", "caption", "taken_at", "created_at")
      VALUES (${seasonId}, ${matchId}, ${id}, ${url}, ${storageKey ?? null},
              ${typeof caption === "string" ? caption.slice(0, 200) : null},
              ${typeof takenAt === "number" ? takenAt : null}, ${now})
    `);

    res.json({
      ok: true,
      media: { id, url, caption: caption ?? "", takenAt: takenAt ?? null, createdAt: now },
      remaining: MAX_MEDIA_PER_MATCH - (used + 1),
    });
  } catch (err) {
    res.status(500).json({ error: "Erro ao anexar imagem", details: String(err) });
  }
});

/** Removes the row and the stored file together, so deleting the last
 *  reference to an image does not leave it paid for and unreachable. */
router.delete("/matches/:seasonId/:matchId/media/:mediaId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const matchId = String(req.params.matchId);
  const mediaId = String(req.params.mediaId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const found = await db.execute(sql`
      SELECT "storage_key" FROM "match_media"
      WHERE "season_id" = ${seasonId} AND "match_id" = ${matchId} AND "id" = ${mediaId}
      LIMIT 1
    `);
    const key = (found.rows[0] as { storage_key?: string | null } | undefined)?.storage_key ?? null;

    await db.execute(sql`
      DELETE FROM "match_media"
      WHERE "season_id" = ${seasonId} AND "match_id" = ${matchId} AND "id" = ${mediaId}
    `);

    // The row is gone either way: a storage failure must not leave the user
    // looking at a picture the app has already said it deleted.
    if (key) {
      try { await deleteFileFromR2(key); }
      catch (err) { console.warn("[matchMedia] row deleted, R2 object remains:", key, err); }
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao excluir imagem", details: String(err) });
  }
});

export default router;
