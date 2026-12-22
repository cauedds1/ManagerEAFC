import { Router } from "express";
import { db, seasonDataTable, careersTable, seasonsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { buildMatch, competitionFor, missingForMatch, crucialMissing, hasAnything, type CaptureDraft } from "../lib/captureToMatch";
import type { SquadMember } from "../lib/squadMatch";
import { opponentSquad, fillMissingPhotos } from "../lib/pesOpponent";
import type { PesLineupSide } from "../lib/pesLineups";

/**
 * Manager-mode match storage, one row per match.
 *
 * Matches used to live in season_data as a single JSON blob holding the whole
 * season, so every save replaced the entire list in one statement. Any client
 * holding a stale copy silently dropped the matches it had never seen — the
 * same shape of bug that once cost a user most of their news feed.
 *
 * That was survivable while the web app was the only writer. It stops being
 * survivable the moment a second one exists: the desktop capture client
 * registers a match the open browser tab knows nothing about, and the next
 * save from that tab would erase it.
 *
 * Here a match is a row. Writing one is an upsert that cannot touch its
 * neighbours, and a match only leaves the season through an explicit delete of
 * that id, recorded as a tombstone so a device still holding the match cannot
 * bring it back.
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
  match_json: string;
  deleted_at: string | number | null;
}

interface IncomingMatch {
  id?: unknown;
  careerId?: unknown;
  createdAt?: unknown;
  date?: unknown;
}

function matchId(m: IncomingMatch): string | null {
  return typeof m?.id === "string" && m.id.trim() ? m.id : null;
}

function createdAt(m: IncomingMatch): number {
  return typeof m?.createdAt === "number" ? m.createdAt : Date.now();
}

function careerIdOf(m: IncomingMatch): string {
  return typeof m?.careerId === "string" ? m.careerId : "";
}

function playedAt(m: IncomingMatch): string {
  return typeof m?.date === "string" ? m.date : "";
}

// ── Writes ───────────────────────────────────────────────────────────────────

/**
 * The "already counted" marks of the stored copy, kept when a write would drop them.
 *
 * Each device counts a captured match into the season totals once and marks it
 * (statsApplied, effectsApplied). A device writing from a copy taken before
 * that mark would otherwise clear it here, and the next device to sync would
 * count the match again. A mark only ever goes from false to true.
 */
async function keepCountedFlags(seasonId: string, id: string, match: IncomingMatch): Promise<IncomingMatch> {
  const m = match as IncomingMatch & { statsApplied?: boolean; effectsApplied?: boolean; pesTournamentId?: number; source?: string };
  const whole = m.source !== "capture" || m.pesTournamentId != null;
  if (m.statsApplied === true && m.effectsApplied === true && whole) return match;
  const prev = await db.execute<{ match_json: string }>(sql`
    SELECT "match_json" FROM "season_matches"
     WHERE "season_id" = ${seasonId} AND "id" = ${id} AND "deleted_at" IS NULL
  `);
  const raw = prev.rows[0]?.match_json;
  if (!raw) return match;
  let old: { statsApplied?: boolean; effectsApplied?: boolean; pesTournamentId?: number };
  try { old = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return match; }
  return {
    ...m,
    ...(old.statsApplied === true && m.statsApplied !== true ? { statsApplied: true } : {}),
    ...(old.effectsApplied === true && m.effectsApplied !== true ? { effectsApplied: true } : {}),
    // The competition's number is not on any form, so an edit may not send it.
    ...(old.pesTournamentId != null && m.pesTournamentId == null ? { pesTournamentId: old.pesTournamentId } : {}),
  };
}

/** Upserts one match. Never touches any other row. */
async function upsertMatch(seasonId: string, incoming: IncomingMatch): Promise<boolean> {
  const id = matchId(incoming);
  if (!id) return false;
  const match = await keepCountedFlags(seasonId, id, incoming);
  const now = Date.now();
  await db.execute(sql`
    INSERT INTO "season_matches"
      ("season_id", "id", "career_id", "match_json", "played_at", "created_at", "updated_at", "deleted_at")
    VALUES (${seasonId}, ${id}, ${careerIdOf(match)}, ${JSON.stringify(match)}, ${playedAt(match)}, ${createdAt(match)}, ${now}, NULL)
    ON CONFLICT ("season_id", "id") DO UPDATE
      SET "match_json" = EXCLUDED."match_json",
          "played_at"  = EXCLUDED."played_at",
          "updated_at" = EXCLUDED."updated_at"
  `);
  return true;
}

/**
 * Imports the legacy season_data blob the first time a season is read.
 * Idempotent: it only runs while the season has no rows at all.
 */
async function importLegacyBlob(seasonId: string): Promise<number> {
  const existing = await db.execute(sql`
    SELECT 1 FROM "season_matches" WHERE "season_id" = ${seasonId} LIMIT 1
  `);
  if (existing.rows.length > 0) return 0;

  const rows = await db
    .select({ key: seasonDataTable.key, valueJson: seasonDataTable.valueJson })
    .from(seasonDataTable)
    .where(eq(seasonDataTable.seasonId, seasonId));

  const blob = rows.find((r) => r.key === "matches");
  if (!blob) return 0;

  let matches: IncomingMatch[];
  try {
    const parsed = JSON.parse(blob.valueJson);
    matches = Array.isArray(parsed) ? parsed : [];
  } catch { return 0; }
  if (matches.length === 0) return 0;

  let imported = 0;
  for (const match of matches) {
    if (await upsertMatch(seasonId, match)) imported++;
  }
  return imported;
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get("/matches/:seasonId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const imported = await importLegacyBlob(seasonId);
    if (imported > 0) {
      console.info(`[matches] season ${seasonId}: imported ${imported} matches from the legacy blob`);
    }

    const result = await db.execute(sql`
      SELECT "id", "match_json", "deleted_at" FROM "season_matches"
      WHERE "season_id" = ${seasonId}
      ORDER BY "created_at" ASC
    `);

    const matches: unknown[] = [];
    const deleted: string[] = [];
    for (const raw of result.rows as unknown as StoredRow[]) {
      if (raw.deleted_at != null) { deleted.push(raw.id); continue; }
      try { matches.push(JSON.parse(raw.match_json)); } catch { /* skip corrupt row */ }
    }

    res.json({ matches, deleted });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar partidas", details: String(err) });
  }
});

/** Upserts matches without removing anything. Safe to call with a partial list. */
router.post("/matches/:seasonId/bulk", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const { matches } = req.body as { matches?: IncomingMatch[] };
  if (!Array.isArray(matches)) { res.status(400).json({ error: "matches é obrigatório" }); return; }
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    // Make sure the legacy season is in place before adding to it, otherwise
    // the import would later be skipped and older matches would never arrive.
    await importLegacyBlob(seasonId);

    let saved = 0;
    for (const match of matches.slice(0, 500)) {
      if (await upsertMatch(seasonId, match)) saved++;
    }
    res.json({ ok: true, saved });
  } catch (err) {
    res.status(500).json({ error: "Erro ao salvar partidas", details: String(err) });
  }
});

/**
 * Registers a single match. This is the endpoint the desktop capture client
 * uses, and the reason the whole table exists: one match in, nothing else
 * touched, whatever any other device happens to be holding.
 */
router.post("/matches/:seasonId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const { match } = req.body as { match?: IncomingMatch };
  if (!match || typeof match !== "object") { res.status(400).json({ error: "match é obrigatório" }); return; }
  if (!matchId(match)) { res.status(400).json({ error: "match.id é obrigatório" }); return; }
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    await importLegacyBlob(seasonId);
    await upsertMatch(seasonId, match);
    res.json({ ok: true, id: matchId(match) });
  } catch (err) {
    res.status(500).json({ error: "Erro ao registrar partida", details: String(err) });
  }
});

/** The only way a match leaves the season. The soft delete doubles as a synced
 *  tombstone, so a device that still holds the match cannot resurrect it. */
router.delete("/matches/:seasonId/:matchId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const id = String(req.params.matchId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const now = Date.now();
    await db.execute(sql`
      INSERT INTO "season_matches"
        ("season_id", "id", "career_id", "match_json", "played_at", "created_at", "updated_at", "deleted_at")
      VALUES (${seasonId}, ${id}, '', '{}', '', ${now}, ${now}, ${now})
      ON CONFLICT ("season_id", "id") DO UPDATE
        SET "deleted_at" = ${now}, "updated_at" = ${now}
    `);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao excluir partida", details: String(err) });
  }
});

/**
 * Registers a match the capture client read off the screen.
 *
 * This is the step the client cannot take on its own. It has NAMES — read from
 * a team sheet and a performance screen — and a match in this product is
 * player ids. The squad lives here, so the resolution happens here; asking the
 * user to open the web app before a captured match counted would defeat the
 * point of capturing it.
 *
 * Nothing is forced through. A draft missing the things a match cannot do
 * without is refused with a list of them, and names the squad cannot account
 * for come back in the response rather than being quietly dropped — the client
 * says so on screen, while the user is still at the keyboard.
 */
router.post("/matches/:seasonId/from-capture", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const { draft, clubId, game: clientGame } = req.body as { draft?: CaptureDraft; clubId?: number; game?: string };

  if (!draft || typeof draft !== "object") {
    res.status(400).json({ error: "draft é obrigatório" });
    return;
  }

  // An incomplete draft is no longer refused: it is filed as a draft the user
  // finishes in the web app, with everything that was read kept. Only a draft
  // with nothing in it is turned away, since there would be nothing to finish.
  if (!hasAnything(draft)) {
    res.status(422).json({
      error: "Nada foi lido ainda para registrar",
      code: "NOTHING_READ",
      missing: missingForMatch(draft),
    });
    return;
  }

  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      // Named, because the desktop client used to read every 403 as "this key
      // is too old". Here it means the season is not this account's — or no
      // longer exists, which `ownsSeason` cannot tell apart from it.
      res.status(403).json({ error: "Acesso negado", code: "SEASON_DENIED" });
      return;
    }

    const [season] = await db
      .select({ label: seasonsTable.label, careerId: seasonsTable.careerId })
      .from(seasonsTable)
      .where(eq(seasonsTable.id, seasonId));
    if (!season) {
      res.status(404).json({ error: "Temporada não encontrada" });
      return;
    }

    // The club comes from the career rather than the request when the caller
    // did not send one: a client that guessed the wrong team would resolve the
    // eleven against somebody else's squad.
    const [career] = await db
      .select({ clubId: careersTable.clubId, game: careersTable.game })
      .from(careersTable)
      .where(eq(careersTable.id, season.careerId));
    const careerGame: "pes" | "eafc" = career?.game === "pes" ? "pes" : "eafc";

    // A match read with one game's readers does not belong in a career of the
    // other: the fields would not line up. Clients that say nothing (older
    // versions) are not refused.
    if ((clientGame === "pes" || clientGame === "eafc") && clientGame !== careerGame) {
      res.status(409).json({
        error: careerGame === "pes"
          ? "Esta carreira é do PES, mas o app está configurado para EA FC"
          : "Esta carreira é do EA FC, mas o app está configurado para PES",
        code: "GAME_MISMATCH",
        careerGame,
      });
      return;
    }

    let teamId = typeof clubId === "number" && clubId > 0 ? clubId : 0;
    if (!teamId) teamId = Number(career?.clubId ?? 0);

    const squadRows = await db.execute<{ player_id: number; name: string; position: string; photo: string }>(sql`
      SELECT "player_id", "name", "position", "photo"
        FROM "squad_players"
       WHERE "team_id" = ${teamId}
    `);
    const squad: SquadMember[] = squadRows.rows.map((r: { player_id: number; name: string; position: string; photo: string }) => ({
      id: Number(r.player_id),
      name: r.name,
      position: r.position,
      photo: r.photo || undefined,
    }));

    const goneIds = new Set<number>();
    // The club's stored squad is the real-world one. Players signed in the
    // career live in the season's transfers, so without them a signing read
    // off the screen matched nobody — or, worse, a namesake already in the
    // squad (Bruno Praxedes registered as Bruno Henrique). Signings join the
    // pool; players sold or loaned out leave it.
    try {
      const tr = await db.execute<{ value_json: unknown }>(sql`
        SELECT "value_json" FROM "season_data" WHERE "season_id" = ${seasonId} AND "key" = 'transfers'
      `);
      const raw = tr.rows[0]?.value_json;
      const list: Array<Record<string, unknown>> = Array.isArray(raw) ? raw : (typeof raw === "string" ? JSON.parse(raw) : []);
      for (const t of list) {
        const id = Number(t.playerId);
        const name = typeof t.playerName === "string" ? t.playerName : "";
        if (!id || !name) continue;
        const leaving = t.type === "venda" || t.loanDirection === "saida";
        const idx = squad.findIndex((p) => p.id === id);
        if (leaving || t.loanEnded === true) {
          goneIds.add(id);
          if (idx >= 0 && leaving) squad.splice(idx, 1);
          continue;
        }
        if (idx < 0) {
          squad.push({
            id,
            name,
            positionPtBr: typeof t.playerPositionPtBr === "string" ? t.playerPositionPtBr : undefined,
            photo: typeof t.playerPhoto === "string" ? t.playerPhoto : undefined,
          });
        }
      }
    } catch (err) {
      console.error("[from-capture] transferências não lidas:", err);
    }

    // Players the user created by hand are kept with the career, not in the
    // transfers. The ones sold or loaned out since were noted above.
    try {
      const cp = await db.execute<{ value_json: unknown }>(sql`
        SELECT "value_json" FROM "career_data" WHERE "career_id" = ${season.careerId} AND "key" = 'customPlayers'
      `);
      const raw = cp.rows[0]?.value_json;
      const list: Array<Record<string, unknown>> = Array.isArray(raw) ? raw : (typeof raw === "string" ? JSON.parse(raw) : []);
      for (const p of list) {
        const id = Number(p.id);
        const name = typeof p.name === "string" ? p.name.trim() : "";
        if (!id || !name || goneIds.has(id) || squad.some((q) => q.id === id)) continue;
        // The same person can be there twice, created by hand and signed.
        if (squad.some((q) => q.name.trim().toLowerCase() === name.toLowerCase())) continue;
        squad.push({
          id,
          name,
          positionPtBr: typeof p.positionPtBr === "string" ? p.positionPtBr : undefined,
          photo: typeof p.photo === "string" ? p.photo : undefined,
        });
      }
    } catch (err) {
      console.error("[from-capture] jogadores criados não lidos:", err);
    }

    if (squad.length === 0) {
      // Without a squad every name is unresolved, and the match would be
      // stored as an empty eleven. Better to say why.
      res.status(409).json({
        error: "O elenco deste clube ainda não foi carregado no servidor",
        code: "SQUAD_EMPTY",
      });
      return;
    }

    // PES: the opponent's squad, for the pictures on its line-up. Looked up
    // only when there is a line-up to put them on.
    let opponentSquadRows: SquadMember[] = [];
    if (careerGame === "pes" && draft.pesGamePlan && typeof draft.pesGamePlan === "object") {
      const plan = draft.pesGamePlan as { home?: { team?: string }; away?: { team?: string } };
      const theirs = draft.location === "casa" ? plan.away?.team : draft.location === "fora" ? plan.home?.team : draft.opponent;
      opponentSquadRows = await opponentSquad(String(theirs ?? draft.opponent ?? ""), teamId);
    }

    // PES: no screen names the competition, but the game gives its number. The
    // name is the one the user gave it in this career's latest match with that
    // number, so naming it once on the site is enough, and correcting it there
    // is what later matches follow. An unknown number leaves the match a draft.
    const tournamentId = Number(draft.pesTournamentId);
    if (careerGame === "pes" && !draft.competition?.trim() && Number.isInteger(tournamentId) && tournamentId > 0) {
      const past = await db.execute<{ match_json: string }>(sql`
        SELECT "match_json" FROM "season_matches"
         WHERE "career_id" = ${season.careerId} AND "deleted_at" IS NULL
           AND "match_json" LIKE ${`%"pesTournamentId":${tournamentId}%`}
         ORDER BY "created_at" DESC LIMIT 200
      `);
      const parsed = past.rows.map((r: { match_json: string }) => { try { return JSON.parse(r.match_json) as unknown; } catch { return null; } });
      const name = competitionFor(tournamentId, parsed);
      if (name) draft.competition = name;
    }

    const built = buildMatch({
      draft,
      squad,
      opponentSquad: opponentSquadRows,
      careerId: season.careerId,
      season: season.label,
      game: careerGame,
    });

    // PES: players still without a picture (moved clubs in the Master League,
    // or not in the club the game shows) are looked up by full name in the
    // whole database. Strict: one clear match, or none.
    const lineups = built.match.pesLineups as { home: PesLineupSide; away: PesLineupSide } | undefined;
    if (lineups) await fillMissingPhotos(lineups);

    // Same guard the other writers use: the legacy blob has to be imported
    // before anything is added, or this match would be lost when it is.
    await importLegacyBlob(seasonId);
    await upsertMatch(seasonId, built.match as IncomingMatch);

    res.json({
      ok: true,
      draft: crucialMissing(draft).length > 0,
      missing: missingForMatch(draft),
      matchId: built.match.id,
      matchedCount: built.matchedCount,
      unresolved: built.unresolved,
    });
  } catch (err) {
    res.status(500).json({ error: "Erro ao registrar a partida", details: String(err) });
  }
});

export default router;
