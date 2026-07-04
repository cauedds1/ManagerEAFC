import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, customPortalsTable, careerDataTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { getPlayerPlanState } from "../lib/playerPlanLimits";

// Player-mode news portals. Reuses the manager's storage tables
// (custom_portals + career_data) with a namespaced career key so both modes
// coexist without colliding — ownership is asserted against player_careers.

const router = Router();

const PHOTO_SOURCES = new Set(["tnt", "espn", "fanpage"]);

function portalCareerKey(careerId: number): string {
  return `player-${careerId}`;
}

function generateId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

async function ownedCareer(careerId: number, userId: number): Promise<boolean> {
  if (!Number.isFinite(careerId)) return false;
  const [c] = await db
    .select({ id: playerCareersTable.id })
    .from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return !!c;
}

router.get("/player/:careerId/portals", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const rows = await db
      .select()
      .from(customPortalsTable)
      .where(eq(customPortalsTable.careerId, portalCareerKey(careerId)))
      .orderBy(customPortalsTable.createdAt);
    res.json({ portals: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      tone: r.tone,
      photo: r.photoUrl ?? undefined,
      createdAt: Number(r.createdAt),
    })) });
  } catch (err) {
    console.error("[playerPortals] GET portals:", err);
    res.status(500).json({ error: "Erro ao buscar portais" });
  }
});

router.post("/player/:careerId/portals", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }

    // Gate by the EFFECTIVE PLAYER plan (paid Jogador/Total plan or manager
    // courtesy) — never by the raw manager plan, which would lock out paid
    // Jogador subscribers.
    const { limits, playerPlan } = await getPlayerPlanState(req.user!.id);
    if (limits.maxCustomPortals === 0) {
      res.status(403).json({ error: "Portais personalizados não estão disponíveis no seu plano", code: "PLAN_LIMIT_REACHED", plan: playerPlan });
      return;
    }

    const { name, description, tone, photo } = req.body as { name?: string; description?: string; tone?: string; photo?: string };
    if (!name?.trim() || !description?.trim() || !tone?.trim()) {
      res.status(400).json({ error: "name, description e tone são obrigatórios" });
      return;
    }

    const key = portalCareerKey(careerId);
    const existing = await db
      .select({ id: customPortalsTable.id })
      .from(customPortalsTable)
      .where(eq(customPortalsTable.careerId, key));
    if (existing.length >= limits.maxCustomPortals) {
      res.status(403).json({ error: `Máximo de ${limits.maxCustomPortals} portal(is) por carreira no seu plano`, code: "PLAN_LIMIT_REACHED", plan: playerPlan, limit: limits.maxCustomPortals });
      return;
    }

    const id = generateId();
    const now = Date.now();
    await db.insert(customPortalsTable).values({
      id, careerId: key, name: name.trim(), description: description.trim(), tone: tone.trim(), photoUrl: photo ?? null, createdAt: now,
    });
    res.status(201).json({ portal: { id, name: name.trim(), description: description.trim(), tone: tone.trim(), photo, createdAt: now } });
  } catch (err) {
    console.error("[playerPortals] POST portals:", err);
    res.status(500).json({ error: "Erro ao criar portal" });
  }
});

router.put("/player/:careerId/portals/:portalId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const { name, description, tone, photo } = req.body as { name?: string; description?: string; tone?: string; photo?: string | null };
    const updates: Partial<typeof customPortalsTable.$inferInsert> = {};
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (tone !== undefined) updates.tone = tone;
    if (photo !== undefined) updates.photoUrl = photo;
    if (Object.keys(updates).length === 0) { res.status(400).json({ error: "Nenhum campo para atualizar" }); return; }
    await db
      .update(customPortalsTable)
      .set(updates)
      .where(and(
        eq(customPortalsTable.id, String(req.params.portalId)),
        eq(customPortalsTable.careerId, portalCareerKey(careerId)),
      ));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerPortals] PUT portal:", err);
    res.status(500).json({ error: "Erro ao atualizar portal" });
  }
});

router.delete("/player/:careerId/portals/:portalId", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    await db
      .delete(customPortalsTable)
      .where(and(
        eq(customPortalsTable.id, String(req.params.portalId)),
        eq(customPortalsTable.careerId, portalCareerKey(careerId)),
      ));
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerPortals] DELETE portal:", err);
    res.status(500).json({ error: "Erro ao remover portal" });
  }
});

// ── Fixed portal photos (TNT / ESPN / FanPage) ──────────────────────────────

router.get("/player/:careerId/portal-photos", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const rows = await db
      .select()
      .from(careerDataTable)
      .where(eq(careerDataTable.careerId, portalCareerKey(careerId)));
    const photos: Record<string, string> = {};
    for (const row of rows) {
      const m = /^portal_photo_(tnt|espn|fanpage)$/.exec(row.key);
      if (!m) continue;
      try {
        const v = JSON.parse(row.valueJson) as unknown;
        if (typeof v === "string" && v) photos[m[1]] = v;
      } catch { /* ignore */ }
    }
    res.json({ photos });
  } catch (err) {
    console.error("[playerPortals] GET portal-photos:", err);
    res.status(500).json({ error: "Erro ao buscar fotos dos portais" });
  }
});

router.put("/player/:careerId/portal-photos/:source", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const source = String(req.params.source);
    if (!PHOTO_SOURCES.has(source)) { res.status(400).json({ error: "Fonte inválida" }); return; }
    const { value } = req.body as { value?: string | null };
    await db
      .insert(careerDataTable)
      .values({ careerId: portalCareerKey(careerId), key: `portal_photo_${source}`, valueJson: JSON.stringify(value ?? null), updatedAt: Date.now() })
      .onConflictDoUpdate({
        target: [careerDataTable.careerId, careerDataTable.key],
        set: { valueJson: JSON.stringify(value ?? null), updatedAt: Date.now() },
      });
    res.json({ ok: true });
  } catch (err) {
    console.error("[playerPortals] PUT portal-photo:", err);
    res.status(500).json({ error: "Erro ao salvar foto do portal" });
  }
});

export default router;
