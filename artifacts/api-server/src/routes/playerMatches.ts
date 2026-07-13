import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable, playerInjuriesTable, playerNewsFeedTable, playerTweetsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { applyMatchMood } from "../lib/playerChatMood";
import { runPlayerAutoNews } from "../lib/playerAutoNews";
import { emitCareerEvent, emitMatchTimelineEvents, removeMatchTimelineEvents } from "../lib/playerTimeline";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

// Keep the injuries list in sync with a match's "Lesionado" event: create an
// injury when the match flags one (preserving an existing recovered status),
// or remove the auto-injury when the flag is cleared.
async function syncInjuryFromMatch(match: typeof playerMatchesTable.$inferSelect): Promise<void> {
  let injured = false; let minute = 0;
  try {
    if (match.eventsJson) {
      const e = JSON.parse(match.eventsJson) as { injured?: boolean; injuryMinute?: string | number };
      injured = !!e.injured;
      minute = Math.max(0, Math.min(120, parseInt(String(e.injuryMinute ?? ""), 10) || 0));
    }
  } catch { /* ignore */ }

  const [existing] = await db
    .select({ id: playerInjuriesTable.id })
    .from(playerInjuriesTable)
    .where(and(eq(playerInjuriesTable.playerCareerId, match.playerCareerId), eq(playerInjuriesTable.matchId, match.id)))
    .limit(1);

  if (injured && !existing) {
    await db.insert(playerInjuriesTable).values({
      playerCareerId: match.playerCareerId,
      matchId: match.id,
      seasonYear: match.seasonYear,
      date: match.date,
      opponent: match.opponentName,
      minute,
      status: "active",
      createdAt: Date.now(),
    });
    // One injury event per match: clear any previous one (flag toggled
    // off→on) before emitting, so re-flagging never duplicates.
    await removeMatchTimelineEvents(match.playerCareerId, match.id, ["injury"]).catch(() => {});
    void emitCareerEvent(match.playerCareerId, {
      eventType: "injury", icon: "🩹", category: "lesao", date: match.date, seasonYear: match.seasonYear, matchId: match.id,
      title: `Injured vs ${match.opponentName}`, meta: { opponent: match.opponentName, minute },
    }).catch(() => {});
  } else if (injured && existing) {
    await db.update(playerInjuriesTable)
      .set({ seasonYear: match.seasonYear, date: match.date, opponent: match.opponentName, minute })
      .where(eq(playerInjuriesTable.id, existing.id));
  } else if (!injured && existing) {
    await db.delete(playerInjuriesTable).where(eq(playerInjuriesTable.id, existing.id));
    // The injury was un-flagged — its timeline event must go too.
    await removeMatchTimelineEvents(match.playerCareerId, match.id, ["injury"]).catch(() => {});
  }
}

router.get("/player/:careerId/matches", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const seasonYear = req.query.seasonYear as string | undefined;
    const where = seasonYear
      ? and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.seasonYear, seasonYear))
      : eq(playerMatchesTable.playerCareerId, careerId);
    const matches = await db
      .select()
      .from(playerMatchesTable)
      .where(where)
      .orderBy(desc(playerMatchesTable.date));
    res.json({ matches });
  } catch (err) {
    console.error("[playerMatches] GET:", err);
    res.status(500).json({ error: "Erro ao buscar partidas" });
  }
});

router.post("/player/:careerId/matches", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const body = req.body as Partial<typeof playerMatchesTable.$inferInsert>;
    const [match] = await db
      .insert(playerMatchesTable)
      .values({ ...body, playerCareerId: careerId })
      .returning();
    await syncInjuryFromMatch(match).catch(() => {});
    // Coach + agent moods drift with performances — CLUB matches only; the club
    // coach doesn't sulk over a national-team game.
    const [pc] = await db.select({ name: playerCareersTable.playerName }).from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
    if (pc && (match.teamContext ?? "club") === "club") await applyMatchMood(careerId, pc.name, { result: match.result, rating: match.rating, goals: match.goals, assists: match.assists, minutesPlayed: match.minutesPlayed, motm: match.motm }).catch(() => {});
    // Auto news: media reaction to this match, generated in the background so
    // the save responds immediately. ?autoNews=0 (user toggle) opts out.
    if (req.query.autoNews !== "0") {
      const userId = req.user!.id;
      // Current UI language from the client — users.lang in the DB can be
      // stale (checkout signups, failed syncs) and would mix feed languages.
      const q = req.query.lang;
      const uiLang = q === "pt" || q === "en" || q === "de" || q === "es" ? q : undefined;
      void runPlayerAutoNews(careerId, userId, match, uiLang).catch((e) => console.error("[playerAutoNews]", e));
    }
    // Career timeline: standout performances + milestones (fire-and-forget).
    // Milestone counters (season/career goal marks etc.) only accumulate within
    // the match's OWN context, so national games never inflate club milestones.
    void (async () => {
      const ctx = match.teamContext ?? "club";
      const all = (await db.select().from(playerMatchesTable).where(eq(playerMatchesTable.playerCareerId, careerId)))
        .filter((m) => (m.teamContext ?? "club") === ctx);
      const season = all.filter((m) => m.seasonYear === match.seasonYear);
      await emitMatchTimelineEvents(careerId, match, season, all, pc?.name ?? "");
    })().catch((e) => console.error("[playerTimeline] match hook:", e));
    res.json({ match });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[playerMatches] POST:", detail, err);
    res.status(500).json({ error: `Erro ao criar partida: ${detail}` });
  }
});

router.patch("/player/:careerId/matches/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerMatchesTable.$inferInsert>;
    delete (body as Record<string, unknown>).playerCareerId;
    delete (body as Record<string, unknown>).id;
    const [updated] = await db
      .update(playerMatchesTable)
      .set(body)
      .where(and(eq(playerMatchesTable.id, id), eq(playerMatchesTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Partida não encontrada" }); return; }
    await syncInjuryFromMatch(updated).catch(() => {});
    // Re-run the timeline for this match: the emitter clears the match's old
    // performance events first, so corrected goals/ratings replace stale cards
    // and newly-crossed milestones fire (dedup keeps already-fired ones).
    void (async () => {
      const [pc] = await db.select({ name: playerCareersTable.playerName }).from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
      const ctx = updated.teamContext ?? "club";
      const all = (await db.select().from(playerMatchesTable).where(eq(playerMatchesTable.playerCareerId, careerId)))
        .filter((m) => (m.teamContext ?? "club") === ctx);
      const season = all.filter((m) => m.seasonYear === updated.seasonYear);
      await emitMatchTimelineEvents(careerId, updated, season, all, pc?.name ?? "");
    })().catch((e) => console.error("[playerTimeline] match edit hook:", e));
    res.json({ match: updated });
  } catch (err) {
    console.error("[playerMatches] PATCH:", err);
    res.status(500).json({ error: "Erro ao atualizar partida" });
  }
});

router.delete("/player/:careerId/matches/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const id = parseInt(req.params.id, 10);
    await db
      .delete(playerMatchesTable)
      .where(and(eq(playerMatchesTable.id, id), eq(playerMatchesTable.playerCareerId, careerId)));
    await db.delete(playerInjuriesTable).where(and(eq(playerInjuriesTable.playerCareerId, careerId), eq(playerInjuriesTable.matchId, id))).catch(() => {});
    // Clear dangling references on generated content (posts stay, link dies).
    await db.update(playerNewsFeedTable).set({ matchId: 0 }).where(and(eq(playerNewsFeedTable.playerCareerId, careerId), eq(playerNewsFeedTable.matchId, id))).catch(() => {});
    await db.update(playerTweetsTable).set({ relatedMatchId: null }).where(and(eq(playerTweetsTable.playerCareerId, careerId), eq(playerTweetsTable.relatedMatchId, id))).catch(() => {});
    await removeMatchTimelineEvents(careerId, id).catch(() => {});
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerMatches] DELETE:", err);
    res.status(500).json({ error: "Erro ao deletar partida" });
  }
});

export default router;
