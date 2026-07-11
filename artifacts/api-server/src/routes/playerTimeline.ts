import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerCareerEventsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { backfillCareerTimeline } from "../lib/playerTimeline";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

// GET /player/:careerId/timeline?season=<label>
// Returns the career events newest-first. Sorted by date (game clock) then
// createdAt, so match-dated events interleave correctly and season-level
// events (blank date) fall back to insertion order.
router.get("/player/:careerId/timeline", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const season = req.query.season as string | undefined;
    const where = season
      ? and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.seasonYear, season))
      : eq(playerCareerEventsTable.playerCareerId, careerId);
    let rows = await db
      .select()
      .from(playerCareerEventsTable)
      .where(where)
      .orderBy(desc(playerCareerEventsTable.createdAt));
    // Careers older than the timeline open empty — rebuild once from history.
    if (rows.length === 0) {
      const built = await backfillCareerTimeline(careerId);
      if (built) {
        rows = await db.select().from(playerCareerEventsTable).where(where).orderBy(desc(playerCareerEventsTable.createdAt));
      }
    }
    // Newest-first on a SINGLE total-order key: the game date when present,
    // else the real-world insertion day as a proxy (transitive; createdAt
    // breaks ties). Avoids the unstable mixed comparator.
    type EventRow = typeof playerCareerEventsTable.$inferSelect;
    const sortKey = (e: EventRow) => e.date || new Date(e.createdAt).toISOString().slice(0, 10);
    const events = rows.sort((a: EventRow, b: EventRow) => {
      const ka = sortKey(a), kb = sortKey(b);
      if (ka !== kb) return ka < kb ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
    res.json({ events });
  } catch (err) {
    console.error("[playerTimeline] GET:", err);
    res.status(500).json({ error: "Erro ao buscar a trajetória" });
  }
});

// DELETE /player/:careerId/timeline/:id — let the user hide a noisy auto event.
router.delete("/player/:careerId/timeline/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    await db.delete(playerCareerEventsTable).where(and(eq(playerCareerEventsTable.id, id), eq(playerCareerEventsTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerTimeline] DELETE:", err);
    res.status(500).json({ error: "Erro ao remover evento" });
  }
});

export default router;
