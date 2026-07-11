import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerSponsorshipsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { getSponsorState, generateSponsorOffers, addSeasonsToLabel } from "../lib/playerSponsors";
import { TIER_MIN_SCORE } from "../lib/sponsorBrands";
import { emitCareerEvent } from "../lib/playerTimeline";
import { generatePlayerNewsPost } from "../lib/playerNewsGen";

const router = Router();

async function ownedCareer(careerId: number, userId: number) {
  const [c] = await db.select().from(playerCareersTable)
    .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, userId)))
    .limit(1);
  return c ?? null;
}

// Full sponsor panel state: marketability + pending offers + active + history.
router.get("/player/:careerId/sponsors", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const state = await getSponsorState(careerId);
    if (!state) { res.status(404).json({ error: "Carreira não encontrada" }); return; }
    res.json(state);
  } catch (err) {
    console.error("[playerSponsors] GET:", err);
    res.status(500).json({ error: "Erro ao buscar patrocínios" });
  }
});

// Run the offer engine (called when the panel opens / after season events).
// Capped per season and by pending count, so calling repeatedly is harmless.
router.post("/player/:careerId/sponsors/check", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const { trigger } = (req.body ?? {}) as { trigger?: string };
    const created = await generateSponsorOffers(careerId, (trigger || "panel").slice(0, 30));
    const state = await getSponsorState(careerId);
    res.json({ created: created.length, ...state });
  } catch (err) {
    console.error("[playerSponsors] check:", err);
    res.status(500).json({ error: "Erro ao gerar ofertas" });
  }
});

router.post("/player/:careerId/sponsors/:id/accept", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const id = parseInt(req.params.id, 10);
    const career = await ownedCareer(careerId, req.user!.id);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const [row] = await db.select().from(playerSponsorshipsTable)
      .where(and(eq(playerSponsorshipsTable.id, id), eq(playerSponsorshipsTable.playerCareerId, careerId)))
      .limit(1);
    if (!row || row.status !== "offer") { res.status(404).json({ error: "Oferta não encontrada" }); return; }

    const start = (career.currentSeason || row.offerSeason || "").trim();
    const end = addSeasonsToLabel(start, Math.max(0, row.seasons - 1));
    const [updated] = await db.update(playerSponsorshipsTable)
      .set({ status: "active", startSeason: start, endSeason: end, decidedAt: Date.now() })
      .where(eq(playerSponsorshipsTable.id, id))
      .returning();

    // Timeline event (language-neutral meta; UI localizes).
    void emitCareerEvent(careerId, {
      eventType: "sponsor",
      title: `Signed sponsorship with ${row.brandName}`,
      icon: "💼",
      seasonYear: start,
      meta: { brand: row.brandName, category: row.category, tier: row.tier, valuePerSeason: row.valuePerSeason, seasons: row.seasons },
    });

    // AI news post about the signing — best-effort, never blocks the accept.
    const lang = typeof (req.body as { lang?: string })?.lang === "string" ? (req.body as { lang?: string }).lang : "pt";
    void generatePlayerNewsPost({
      careerId,
      userId: req.user!.id,
      career,
      lang,
      skipQuota: true,
      category: "geral",
      description: `${career.playerName} assinou um contrato de patrocínio com a marca ${row.brandName} (setor: ${row.category}), no valor de €${row.valuePerSeason} mil por temporada, por ${row.seasons} temporada(s). É um marco comercial na carreira — trate como notícia de negócios/imagem, citando o momento em campo do jogador.`,
    }).catch(() => {});

    res.json({ sponsorship: updated });
  } catch (err) {
    console.error("[playerSponsors] accept:", err);
    res.status(500).json({ error: "Erro ao aceitar oferta" });
  }
});

// One counter-offer per offer (Agent 2.0). Deterministic rule: the further the
// player's marketability sits above the brand's tier floor, the more leverage —
// no leverage, no bump. The offer NEVER gets withdrawn (asking is safe).
router.post("/player/:careerId/sponsors/:id/counter", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const id = parseInt(req.params.id, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const [row] = await db.select().from(playerSponsorshipsTable)
      .where(and(eq(playerSponsorshipsTable.id, id), eq(playerSponsorshipsTable.playerCareerId, careerId)))
      .limit(1);
    if (!row || row.status !== "offer") { res.status(404).json({ error: "Oferta não encontrada" }); return; }
    if (row.counterState) { res.status(409).json({ error: "Contraproposta já usada" }); return; }

    const floor = TIER_MIN_SCORE[(Math.min(4, Math.max(1, row.tier)) as 1 | 2 | 3 | 4)];
    const margin = row.marketability - floor;
    const pct = margin >= 20 ? 18 : margin >= 10 ? 12 : margin >= 4 ? 6 : 0;
    const accepted = pct > 0;
    const step = row.valuePerSeason < 500 ? 10 : row.valuePerSeason < 2000 ? 50 : 100;
    const newValue = accepted
      ? Math.round((row.valuePerSeason * (1 + pct / 100)) / step) * step
      : row.valuePerSeason;

    const [updated] = await db.update(playerSponsorshipsTable)
      .set({ valuePerSeason: newValue, counterState: accepted ? "accepted" : "refused" })
      .where(eq(playerSponsorshipsTable.id, id))
      .returning();
    res.json({ accepted, pct, sponsorship: updated });
  } catch (err) {
    console.error("[playerSponsors] counter:", err);
    res.status(500).json({ error: "Erro na contraproposta" });
  }
});

router.post("/player/:careerId/sponsors/:id/decline", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const id = parseInt(req.params.id, 10);
    if (!await ownedCareer(careerId, req.user!.id)) { res.status(403).json({ error: "Acesso negado" }); return; }
    const [row] = await db.select().from(playerSponsorshipsTable)
      .where(and(eq(playerSponsorshipsTable.id, id), eq(playerSponsorshipsTable.playerCareerId, careerId)))
      .limit(1);
    if (!row || row.status !== "offer") { res.status(404).json({ error: "Oferta não encontrada" }); return; }
    const [updated] = await db.update(playerSponsorshipsTable)
      .set({ status: "declined", decidedAt: Date.now() })
      .where(eq(playerSponsorshipsTable.id, id))
      .returning();
    res.json({ sponsorship: updated });
  } catch (err) {
    console.error("[playerSponsors] decline:", err);
    res.status(500).json({ error: "Erro ao recusar oferta" });
  }
});

export default router;
