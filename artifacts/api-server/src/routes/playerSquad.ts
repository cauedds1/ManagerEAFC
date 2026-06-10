import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import {
  db,
  playerCareersTable,
  clubSavesTable,
  squadMembersTable,
  squadGroupsTable,
  squadMemberRelationsTable,
  squadPlayersTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router = Router();

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

router.get("/player/:careerId/squads", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const saves = await db
      .select()
      .from(clubSavesTable)
      .where(eq(clubSavesTable.playerCareerId, careerId));
    res.json({ saves });
  } catch (err) {
    console.error("[playerSquad] GET squads:", err);
    res.status(500).json({ error: "Erro ao buscar elencos" });
  }
});

router.post("/player/:careerId/squads", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const { clubName, preset = "empty" } = req.body as { clubName: string; preset?: "base" | "empty" };
    if (!clubName?.trim()) { res.status(400).json({ error: "clubName é obrigatório" }); return; }
    const [save] = await db
      .insert(clubSavesTable)
      .values({ playerCareerId: careerId, clubName, preset, savedAt: Date.now() })
      .returning();
    res.json({ save });
  } catch (err) {
    console.error("[playerSquad] POST squads:", err);
    res.status(500).json({ error: "Erro ao criar elenco" });
  }
});

router.get("/player/:careerId/squads/:saveId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const saveId = parseInt(req.params.saveId, 10);
    const [save] = await db
      .select()
      .from(clubSavesTable)
      .where(and(eq(clubSavesTable.id, saveId), eq(clubSavesTable.playerCareerId, careerId)))
      .limit(1);
    if (!save) { res.status(404).json({ error: "Elenco não encontrado" }); return; }

    const [members, groups, relations] = await Promise.all([
      db.select().from(squadMembersTable).where(eq(squadMembersTable.clubSaveId, saveId)),
      db.select().from(squadGroupsTable).where(eq(squadGroupsTable.clubSaveId, saveId)),
      db.select().from(squadMemberRelationsTable).where(eq(squadMemberRelationsTable.clubSaveId, saveId)),
    ]);

    res.json({ save, members, groups, relations });
  } catch (err) {
    console.error("[playerSquad] GET squad detail:", err);
    res.status(500).json({ error: "Erro ao buscar elenco" });
  }
});

router.delete("/player/:careerId/squads/:saveId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const saveId = parseInt(req.params.saveId, 10);
    await db
      .delete(clubSavesTable)
      .where(and(eq(clubSavesTable.id, saveId), eq(clubSavesTable.playerCareerId, careerId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerSquad] DELETE squad:", err);
    res.status(500).json({ error: "Erro ao deletar elenco" });
  }
});

router.put("/player/:careerId/squads/:saveId/members", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const saveId = parseInt(req.params.saveId, 10);
    const { members } = req.body as { members: Array<Omit<typeof squadMembersTable.$inferInsert, "clubSaveId" | "id">> };

    await db.delete(squadMembersTable).where(eq(squadMembersTable.clubSaveId, saveId));
    const inserted = members.length > 0
      ? await db.insert(squadMembersTable).values(members.map((m) => ({ ...m, clubSaveId: saveId }))).returning()
      : [];
    res.json({ members: inserted });
  } catch (err) {
    console.error("[playerSquad] PUT members:", err);
    res.status(500).json({ error: "Erro ao atualizar membros" });
  }
});

router.post("/player/:careerId/squads/:saveId/members", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) {
      res.status(403).json({ error: "Acesso negado" }); return;
    }
    const saveId = parseInt(req.params.saveId, 10);
    const body = req.body as Omit<typeof squadMembersTable.$inferInsert, "clubSaveId" | "id">;
    const [member] = await db
      .insert(squadMembersTable)
      .values({ ...body, clubSaveId: saveId })
      .returning();
    res.json({ member });
  } catch (err) {
    console.error("[playerSquad] POST member:", err);
    res.status(500).json({ error: "Erro ao adicionar membro" });
  }
});

router.delete("/player/:careerId/squads/:saveId/members/:memberId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const saveId = parseInt(req.params.saveId, 10);
    const memberId = parseInt(req.params.memberId, 10);
    await db
      .delete(squadMembersTable)
      .where(and(eq(squadMembersTable.id, memberId), eq(squadMembersTable.clubSaveId, saveId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerSquad] DELETE member:", err);
    res.status(500).json({ error: "Erro ao remover membro" });
  }
});

router.put("/player/:careerId/squads/:saveId/groups", requireAuth, async (req: AuthRequest, res) => {
  try {
    const saveId = parseInt(req.params.saveId, 10);
    const { groups } = req.body as { groups: Array<Omit<typeof squadGroupsTable.$inferInsert, "clubSaveId" | "id">> };
    await db.delete(squadGroupsTable).where(eq(squadGroupsTable.clubSaveId, saveId));
    const inserted = groups.length > 0
      ? await db.insert(squadGroupsTable).values(groups.map((g) => ({ ...g, clubSaveId: saveId }))).returning()
      : [];
    res.json({ groups: inserted });
  } catch (err) {
    console.error("[playerSquad] PUT groups:", err);
    res.status(500).json({ error: "Erro ao atualizar grupos" });
  }
});

router.put("/player/:careerId/squads/:saveId/relations", requireAuth, async (req: AuthRequest, res) => {
  try {
    const saveId = parseInt(req.params.saveId, 10);
    const { relations } = req.body as { relations: Array<Omit<typeof squadMemberRelationsTable.$inferInsert, "clubSaveId" | "id">> };
    await db.delete(squadMemberRelationsTable).where(eq(squadMemberRelationsTable.clubSaveId, saveId));
    const inserted = relations.length > 0
      ? await db.insert(squadMemberRelationsTable).values(relations.map((r) => ({ ...r, clubSaveId: saveId }))).returning()
      : [];
    res.json({ relations: inserted });
  } catch (err) {
    console.error("[playerSquad] PUT relations:", err);
    res.status(500).json({ error: "Erro ao atualizar relações" });
  }
});

// Seed squad from existing player cache
router.get("/player/squad-seed/:teamId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const teamId = parseInt(req.params.teamId, 10);
    if (isNaN(teamId)) { res.status(400).json({ error: "teamId inválido" }); return; }
    const players = await db
      .select({
        playerId: squadPlayersTable.playerId,
        name: squadPlayersTable.name,
        position: squadPlayersTable.positionPtBr,
        photo: squadPlayersTable.photo,
        age: squadPlayersTable.age,
      })
      .from(squadPlayersTable)
      .where(eq(squadPlayersTable.teamId, teamId));
    res.json({ players });
  } catch (err) {
    console.error("[playerSquad] GET squad-seed:", err);
    res.status(500).json({ error: "Erro ao buscar dados do elenco" });
  }
});

export default router;
