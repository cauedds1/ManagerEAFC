import { Router } from "express";
import { db, careersTable, seasonsTable, seasonDataTable, careerDataTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";

/**
 * Read-only career sharing.
 *
 * A share is an unguessable token pointing at one career. Anyone holding the
 * link can read that career — every season, match, news post — without an
 * account, and nothing about the link grants write access: the public endpoint
 * only ever SELECTs, and the owner can revoke it at any time.
 *
 * The payload deliberately carries game data only. Nothing identifying the
 * owner (email, plan, user id) crosses this boundary.
 */

const router = Router();

const TOKEN_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 22 chars from a 57-symbol alphabet ≈ 128 bits — not enumerable. */
function generateToken(): string {
  let out = "";
  for (let i = 0; i < 22; i++) {
    out += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)];
  }
  return out;
}

interface ShareRow {
  token: string;
  career_id: string;
  revoked_at: string | number | null;
}

async function ownedCareer(careerId: string, userId: number) {
  const [career] = await db.select().from(careersTable).where(eq(careersTable.id, careerId)).limit(1);
  if (!career || career.userId !== userId) return null;
  return career;
}

// ── Owner endpoints ──────────────────────────────────────────────────────────

/** Current share state, so the UI can show the existing link instead of
 *  minting a second one every time the dialog opens. */
router.get("/careers/:id/share", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.id);
  try {
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(404).json({ error: "Carreira não encontrada" }); return;
    }
    const rows = await db.execute(sql`
      SELECT "token" FROM "career_shares"
      WHERE "career_id" = ${careerId} AND "revoked_at" IS NULL
      LIMIT 1
    `);
    const token = (rows.rows[0] as { token?: string } | undefined)?.token ?? null;
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: "Erro ao consultar compartilhamento", details: String(err) });
  }
});

router.post("/careers/:id/share", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.id);
  try {
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(404).json({ error: "Carreira não encontrada" }); return;
    }

    const existing = await db.execute(sql`
      SELECT "token" FROM "career_shares"
      WHERE "career_id" = ${careerId} AND "revoked_at" IS NULL
      LIMIT 1
    `);
    const current = (existing.rows[0] as { token?: string } | undefined)?.token;
    if (current) { res.json({ token: current }); return; }

    const token = generateToken();
    await db.execute(sql`
      INSERT INTO "career_shares" ("token", "career_id", "user_id", "created_at")
      VALUES (${token}, ${careerId}, ${req.user!.id}, ${Date.now()})
    `);
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: "Erro ao criar link", details: String(err) });
  }
});

/** Revoking keeps the row so a leaked link stays permanently dead rather than
 *  being recyclable by a later share. */
router.delete("/careers/:id/share", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.id);
  try {
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(404).json({ error: "Carreira não encontrada" }); return;
    }
    await db.execute(sql`
      UPDATE "career_shares" SET "revoked_at" = ${Date.now()}
      WHERE "career_id" = ${careerId} AND "revoked_at" IS NULL
    `);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao revogar link", details: String(err) });
  }
});

// ── Public read ──────────────────────────────────────────────────────────────

router.get("/share/:token", async (req, res) => {
  const token = String(req.params.token);
  try {
    const shareRows = await db.execute(sql`
      SELECT "token", "career_id", "revoked_at" FROM "career_shares"
      WHERE "token" = ${token} LIMIT 1
    `);
    const share = shareRows.rows[0] as unknown as ShareRow | undefined;
    if (!share || share.revoked_at != null) {
      res.status(404).json({ error: "Link indisponível" }); return;
    }

    const [career] = await db.select().from(careersTable).where(eq(careersTable.id, share.career_id)).limit(1);
    if (!career) { res.status(404).json({ error: "Carreira não encontrada" }); return; }

    const seasons = await db
      .select()
      .from(seasonsTable)
      .where(eq(seasonsTable.careerId, career.id))
      .orderBy(seasonsTable.createdAt);

    const seasonData: Record<string, Record<string, unknown>> = {};
    for (const season of seasons) {
      const rows = await db
        .select({ key: seasonDataTable.key, valueJson: seasonDataTable.valueJson })
        .from(seasonDataTable)
        .where(eq(seasonDataTable.seasonId, season.id));

      const data: Record<string, unknown> = {};
      for (const row of rows) {
        if (row.key.endsWith("__prev")) continue; // recovery copies are internal
        try { data[row.key] = JSON.parse(row.valueJson); } catch { data[row.key] = row.valueJson; }
      }

      // News moved to its own table; fold it back under the key the client
      // hydration already understands so the viewer needs no special case.
      const newsRows = await db.execute(sql`
        SELECT "post_json" FROM "news_posts"
        WHERE "season_id" = ${season.id} AND "deleted_at" IS NULL
        ORDER BY "created_at" DESC
      `);
      if (newsRows.rows.length > 0) {
        const posts: unknown[] = [];
        for (const raw of newsRows.rows as unknown as { post_json: string }[]) {
          try { posts.push(JSON.parse(raw.post_json)); } catch { /* skip */ }
        }
        data.news = posts;
      }

      seasonData[season.id] = data;
    }

    const careerRows = await db
      .select({ key: careerDataTable.key, valueJson: careerDataTable.valueJson })
      .from(careerDataTable)
      .where(eq(careerDataTable.careerId, career.id));
    const careerData: Record<string, unknown> = {};
    for (const row of careerRows) {
      if (row.key.endsWith("__prev")) continue;
      try { careerData[row.key] = JSON.parse(row.valueJson); } catch { careerData[row.key] = row.valueJson; }
    }

    // The career's content is written in the owner's language, so the viewer
    // should read the UI in it too rather than in whatever their browser
    // happens to be set to. This is the only owner attribute exposed, and it
    // identifies nobody.
    let ownerLang: string | null = null;
    if (career.userId != null) {
      const [owner] = await db
        .select({ lang: usersTable.lang })
        .from(usersTable)
        .where(eq(usersTable.id, career.userId))
        .limit(1);
      ownerLang = owner?.lang ?? null;
    }

    // Game data only — no email, plan or user id.
    res.json({
      lang: ownerLang,
      career: {
        id: career.id,
        coachJson: career.coachJson,
        clubId: career.clubId,
        clubName: career.clubName,
        clubLogo: career.clubLogo,
        clubLeague: career.clubLeague,
        clubCountry: career.clubCountry,
        clubStadium: career.clubStadium,
        clubFounded: career.clubFounded,
        clubPrimary: career.clubPrimary,
        clubSecondary: career.clubSecondary,
        clubDescription: career.clubDescription,
        clubTitlesJson: career.clubTitlesJson,
        season: career.season,
        projeto: career.projeto,
        competitionsJson: career.competitionsJson,
        currentSeasonId: career.currentSeasonId,
        backstory: career.backstory,
        nationalTeamName: career.nationalTeamName,
        nationalTeamLogo: career.nationalTeamLogo,
        nationalTeamId: career.nationalTeamId,
        createdAt: career.createdAt,
      },
      seasons: seasons.map((s) => ({
        id: s.id,
        careerId: s.careerId,
        label: s.label,
        competitionsJson: s.competitionsJson,
        isActive: s.isActive,
        finalized: s.finalized,
        createdAt: s.createdAt,
      })),
      seasonData,
      careerData,
    });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar carreira", details: String(err) });
  }
});

export default router;
