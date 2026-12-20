import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { callDiretoriaWithPlan } from "../lib/aiProvider";
import { checkDemoRateLimit } from "../lib/demoRateLimit";
import { clubMomentPrompt, parseClubMoment, clubMomentBackstory } from "../lib/clubMoment";

const router = Router();

/**
 * The club's moment, described by the user when creating a career, read into
 * starting moods and a background text. See lib/clubMoment.ts.
 */
router.post("/careers/analyze-club-moment", requireAuth, async (req: AuthRequest, res) => {
  if (req.demo && checkDemoRateLimit(`demo-ai:${req.user!.id}`)) {
    res.status(403).json({ error: "Limite da demo atingido (3 chamadas IA/hora)", code: "DEMO_LIMIT_REACHED" });
    return;
  }
  const { description, clubName, league, season, lang } = req.body as {
    description?: string; clubName?: string; league?: string; season?: string; lang?: string;
  };
  if (!description?.trim() || !clubName?.trim()) {
    res.status(400).json({ error: "description e clubName são obrigatórios" });
    return;
  }
  try {
    const { system, user } = clubMomentPrompt({ clubName, league, season, description, lang });
    const text = await callDiretoriaWithPlan(req.user!.plan, system, user, 700);
    const moment = parseClubMoment(text);
    if (!moment) {
      res.status(502).json({ error: "Não foi possível analisar o momento do clube" });
      return;
    }
    res.json({ ...moment, backstory: clubMomentBackstory(moment, season) });
  } catch (err) {
    console.error("POST /careers/analyze-club-moment error:", err);
    res.status(500).json({ error: "Erro ao analisar o momento do clube" });
  }
});

export default router;
