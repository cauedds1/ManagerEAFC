import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerSquadMembersTable } from "@workspace/db";
import { eq, and, asc } from "drizzle-orm";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

// Canonical club identity — mirrors playerRecords.clubKeyFor. Real clubs key
// by id; custom clubs (clubId=0) key by normalized name so they don't collide.
const DIACRITICS = /[̀-ͯ]/g;
function clubKeyFor(clubId: number, clubName: string): string {
  if (clubId && clubId > 0) return `id:${clubId}`;
  const norm = (clubName || "").toLowerCase().normalize("NFD").replace(DIACRITICS, "").replace(/\s+/g, "_").trim();
  return `name:${norm}`;
}

// List the squad deltas for a career, scoped to a club via ?clubId&clubName.
router.get("/player/:careerId/squad-members", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const hasScope = req.query.clubId != null || req.query.clubName != null;
    const where = hasScope
      ? and(
          eq(playerSquadMembersTable.playerCareerId, careerId),
          eq(playerSquadMembersTable.clubKey, clubKeyFor(parseInt(String(req.query.clubId ?? "0"), 10) || 0, String(req.query.clubName ?? ""))),
        )
      : eq(playerSquadMembersTable.playerCareerId, careerId);
    const members = await db
      .select()
      .from(playerSquadMembersTable)
      .where(where)
      .orderBy(asc(playerSquadMembersTable.createdAt));
    res.json({ members });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[playerSquadMembers] GET:", detail, err);
    res.status(500).json({ error: `Erro ao buscar elenco: ${detail}` });
  }
});

// Add a squad delta. kind "added" signs a teammate; kind "removed" hides a
// base-squad player. Re-adding a previously-removed player (or vice-versa) for
// the same externalId in the same club replaces the prior delta.
router.post("/player/:careerId/squad-members", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const body = req.body as Partial<typeof playerSquadMembersTable.$inferInsert>;
    const clubId = body.clubId ?? 0;
    const externalId = body.externalId;
    if (externalId == null) { res.status(400).json({ error: "externalId é obrigatório" }); return; }
    const clubKey = clubKeyFor(clubId, body.clubName ?? "");

    // Drop any existing delta for this player in this club so adding↔removing
    // toggles cleanly (e.g. re-signing a sold player clears the removal).
    await db.delete(playerSquadMembersTable).where(and(
      eq(playerSquadMembersTable.playerCareerId, careerId),
      eq(playerSquadMembersTable.clubKey, clubKey),
      eq(playerSquadMembersTable.externalId, externalId),
    ));

    const [member] = await db
      .insert(playerSquadMembersTable)
      .values({
        ...body,
        playerCareerId: careerId,
        clubId,
        clubKey,
        externalId,
        createdAt: body.createdAt ?? Date.now(),
      })
      .returning();
    res.json({ member });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[playerSquadMembers] POST:", detail, err);
    res.status(500).json({ error: `Erro ao atualizar elenco: ${detail}` });
  }
});

// Update a delta's transfer metadata (origin/destination/fee/type).
router.patch("/player/:careerId/squad-members/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    const body = req.body as Partial<typeof playerSquadMembersTable.$inferInsert>;
    delete (body as Record<string, unknown>).id;
    delete (body as Record<string, unknown>).playerCareerId;
    // Identity fields are immutable via PATCH — changing them would desync the
    // canonical clubKey (use delete+re-add to move a player between clubs).
    delete (body as Record<string, unknown>).clubId;
    delete (body as Record<string, unknown>).clubName;
    delete (body as Record<string, unknown>).clubKey;
    delete (body as Record<string, unknown>).externalId;
    const [updated] = await db
      .update(playerSquadMembersTable)
      .set(body)
      .where(and(eq(playerSquadMembersTable.id, id), eq(playerSquadMembersTable.playerCareerId, careerId)))
      .returning();
    if (!updated) { res.status(404).json({ error: "Registro não encontrado" }); return; }
    res.json({ member: updated });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[playerSquadMembers] PATCH:", detail, err);
    res.status(500).json({ error: `Erro ao atualizar elenco: ${detail}` });
  }
});

// Delete a delta by row id (undo an add/remove).
router.delete("/player/:careerId/squad-members/:id", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const id = parseInt(req.params.id, 10);
    await db.delete(playerSquadMembersTable).where(and(
      eq(playerSquadMembersTable.id, id),
      eq(playerSquadMembersTable.playerCareerId, careerId),
    ));
    res.json({ ok: true });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[playerSquadMembers] DELETE:", detail, err);
    res.status(500).json({ error: `Erro ao remover registro: ${detail}` });
  }
});

export default router;
