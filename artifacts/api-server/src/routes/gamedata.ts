import { Router } from "express";
import { db, seasonDataTable, careerDataTable, careersTable, seasonsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middleware/auth";

const router = Router();

// ── Destructive-write protection ─────────────────────────────────────────────
// Every value here is a whole collection replaced in one shot, so a client
// holding a partial list silently destroys the rest. That is how a user lost
// most of their news: a write built from an empty in-memory cache replaced the
// season's entire feed before the sync had loaded it.
//
// The server cannot tell an intentional deletion from a bug, so it does not
// block ordinary shrinking. It does two things instead: it refuses the one
// shape that is never legitimate (a populated collection replaced by an empty
// one), and it keeps a copy of the largest version it has seen before any
// shrink, so nothing is ever unrecoverable.

const SNAPSHOT_SUFFIX = "__prev";

function arrayLength(raw: unknown): number | null {
  return Array.isArray(raw) ? raw.length : null;
}

function parseJson(raw: string): unknown {
  try { return JSON.parse(raw); } catch { return undefined; }
}

/** True when the write wipes a populated collection outright. Deleting the
 *  last few items one by one still passes; a jump from many to zero does not. */
function isMassWipe(prevLen: number | null, nextLen: number | null): boolean {
  return prevLen !== null && nextLen === 0 && prevLen > 3;
}

interface GuardOutcome { proceed: boolean; note?: string }

/**
 * Runs before a value is overwritten.
 * @param readCurrent   loads the stored row for a key, or null
 * @param writeSnapshot persists the previous value under `${key}__prev`
 */
async function guardOverwrite(
  key: string,
  nextValue: unknown,
  readCurrent: (k: string) => Promise<string | null>,
  writeSnapshot: (k: string, valueJson: string) => Promise<void>,
): Promise<GuardOutcome> {
  if (key.endsWith(SNAPSHOT_SUFFIX)) return { proceed: true };

  const currentJson = await readCurrent(key);
  if (!currentJson) return { proceed: true };

  const prevLen = arrayLength(parseJson(currentJson));
  const nextLen = arrayLength(nextValue);
  if (prevLen === null || nextLen === null || nextLen >= prevLen) return { proceed: true };

  if (isMassWipe(prevLen, nextLen)) {
    return { proceed: false, note: `refused wipe of "${key}" (${prevLen} → 0)` };
  }

  // Keep the largest pre-shrink version, so repeated shrinking cannot erode
  // the safety copy down to the already-damaged state.
  const snapshotKey = key + SNAPSHOT_SUFFIX;
  const snapshotJson = await readCurrent(snapshotKey);
  const snapshotLen = snapshotJson ? arrayLength(parseJson(snapshotJson)) : null;
  if (snapshotLen === null || prevLen > snapshotLen) {
    await writeSnapshot(snapshotKey, currentJson);
  }
  return { proceed: true, note: `"${key}" shrank ${prevLen} → ${nextLen}; kept a copy in "${snapshotKey}"` };
}

async function ownsCareer(careerId: string, userId: number): Promise<boolean> {
  const rows = await db
    .select({ userId: careersTable.userId })
    .from(careersTable)
    .where(eq(careersTable.id, careerId));
  if (rows.length === 0) return false;
  const careerUserId = rows[0].userId;
  return careerUserId === null || careerUserId === userId;
}

async function ownsSeason(seasonId: string, userId: number): Promise<boolean> {
  const seasons = await db
    .select({ careerId: seasonsTable.careerId })
    .from(seasonsTable)
    .where(eq(seasonsTable.id, seasonId));
  if (seasons.length === 0) return false;
  return ownsCareer(seasons[0].careerId, userId);
}

router.get("/data/season/:seasonId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const rows = await db
      .select()
      .from(seasonDataTable)
      .where(eq(seasonDataTable.seasonId, seasonId));
    const data: Record<string, unknown> = {};
    for (const row of rows) {
      if (row.key.endsWith(SNAPSHOT_SUFFIX)) continue; // recovery copies stay server-side
      try { data[row.key] = JSON.parse(row.valueJson); } catch { data[row.key] = row.valueJson; }
    }
    res.json({ data });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar dados da temporada", details: String(err) });
  }
});

router.put("/data/season/:seasonId/:key", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  const key = String(req.params.key);
  const { value } = req.body as { value: unknown };
  if (value === undefined) { res.status(400).json({ error: "value é obrigatório" }); return; }
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const guard = await guardOverwrite(
      key,
      value,
      async (k) => {
        const rows = await db.select({ v: seasonDataTable.valueJson }).from(seasonDataTable)
          .where(and(eq(seasonDataTable.seasonId, seasonId), eq(seasonDataTable.key, k)));
        return rows[0]?.v ?? null;
      },
      async (k, valueJson) => {
        await db.insert(seasonDataTable)
          .values({ seasonId, key: k, valueJson, updatedAt: Date.now() })
          .onConflictDoUpdate({
            target: [seasonDataTable.seasonId, seasonDataTable.key],
            set: { valueJson, updatedAt: Date.now() },
          });
      },
    );
    if (guard.note) console.warn(`[gamedata] season ${seasonId}: ${guard.note}`);
    if (!guard.proceed) {
      // Reported as success so the client does not retry the bad payload
      // forever; its next sync pulls the intact list back.
      res.json({ ok: true, ignored: true }); return;
    }

    await db
      .insert(seasonDataTable)
      .values({ seasonId, key, valueJson: JSON.stringify(value), updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: [seasonDataTable.seasonId, seasonDataTable.key],
        set: { valueJson: JSON.stringify(value), updatedAt: Date.now() },
      });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao salvar dados da temporada", details: String(err) });
  }
});

router.delete("/data/season/:seasonId", requireAuth, async (req: AuthRequest, res) => {
  const seasonId = String(req.params.seasonId);
  try {
    if (!await ownsSeason(seasonId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    await db.delete(seasonDataTable).where(eq(seasonDataTable.seasonId, seasonId));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao deletar dados da temporada", details: String(err) });
  }
});

router.get("/data/career/:careerId", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.careerId);
  try {
    if (!await ownsCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const rows = await db
      .select()
      .from(careerDataTable)
      .where(eq(careerDataTable.careerId, careerId));
    const data: Record<string, unknown> = {};
    for (const row of rows) {
      if (row.key.endsWith(SNAPSHOT_SUFFIX)) continue; // recovery copies stay server-side
      try { data[row.key] = JSON.parse(row.valueJson); } catch { data[row.key] = row.valueJson; }
    }
    res.json({ data });
  } catch (err) {
    res.status(500).json({ error: "Erro ao carregar dados da carreira", details: String(err) });
  }
});

router.put("/data/career/:careerId/:key", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.careerId);
  const key = String(req.params.key);
  const { value } = req.body as { value: unknown };
  if (value === undefined) { res.status(400).json({ error: "value é obrigatório" }); return; }
  try {
    if (!await ownsCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }

    const guard = await guardOverwrite(
      key,
      value,
      async (k) => {
        const rows = await db.select({ v: careerDataTable.valueJson }).from(careerDataTable)
          .where(and(eq(careerDataTable.careerId, careerId), eq(careerDataTable.key, k)));
        return rows[0]?.v ?? null;
      },
      async (k, valueJson) => {
        await db.insert(careerDataTable)
          .values({ careerId, key: k, valueJson, updatedAt: Date.now() })
          .onConflictDoUpdate({
            target: [careerDataTable.careerId, careerDataTable.key],
            set: { valueJson, updatedAt: Date.now() },
          });
      },
    );
    if (guard.note) console.warn(`[gamedata] career ${careerId}: ${guard.note}`);
    if (!guard.proceed) {
      res.json({ ok: true, ignored: true }); return;
    }

    await db
      .insert(careerDataTable)
      .values({ careerId, key, valueJson: JSON.stringify(value), updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: [careerDataTable.careerId, careerDataTable.key],
        set: { valueJson: JSON.stringify(value), updatedAt: Date.now() },
      });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao salvar dados da carreira", details: String(err) });
  }
});

router.delete("/data/career/:careerId", requireAuth, async (req: AuthRequest, res) => {
  const careerId = String(req.params.careerId);
  try {
    if (!await ownsCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    await db.delete(careerDataTable).where(eq(careerDataTable.careerId, careerId));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Erro ao deletar dados da carreira", details: String(err) });
  }
});

export default router;
