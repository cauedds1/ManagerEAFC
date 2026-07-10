import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerCareerEventsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";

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
    const rows = await db
      .select()
      .from(playerCareerEventsTable)
      .where(where)
      .orderBy(desc(playerCareerEventsTable.createdAt));
    // Newest-first by (date, createdAt): events with a game date sort by it;
    // blank-date events keep createdAt ordering.
    type EventRow = typeof playerCareerEventsTable.$inferSelect;
    const events = rows.sort((a: EventRow, b: EventRow) => {
      const da = a.date || "", db_ = b.date || "";
      if (da && db_ && da !== db_) return da < db_ ? 1 : -1;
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
