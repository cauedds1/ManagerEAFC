import { Router } from "express";
import jwt from "jsonwebtoken";
import { db, appUpdatesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { callDiretoriaWithPlan } from "../lib/aiProvider";

const router = Router();

const ADMIN_JWT_SECRET = () => {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) throw new Error("ADMIN_SECRET environment variable is not set");
  return `admin-${secret}`;
};

function validateAdminToken(req: Request, res: Response): boolean {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Token de admin necessário" });
    return false;
  }
  try {
    const payload = jwt.verify(header.slice(7), ADMIN_JWT_SECRET()) as { role?: string };
    if (payload.role !== "admin") throw new Error("not admin");
    return true;
  } catch {
    res.status(401).json({ error: "Token de admin inválido ou expirado" });
    return false;
  }
}

// ── POST /api/admin-panel/app-update/generate ─────────────────────────────────
router.post("/admin-panel/app-update/generate", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  const { rawNotes } = req.body as { rawNotes?: string; version?: string };
  if (!rawNotes?.trim()) {
    return res.status(400).json({ error: "rawNotes é obrigatório" });
  }

  const systemPrompt = `Você é um redator de changelogs de app de gestão de carreira de futebol (EA FC).
Dado o texto bruto de atualizações, extraia os pontos principais, complemente com linguagem clara e amigável para jogadores de FC Career Mode, adicione emoji relevante no início de cada item, e retorne APENAS um JSON válido sem markdown, sem explicações, sem código de bloco.

Formato exato:
{
  "pt": [{"text":"...","badge":null}],
  "en": [{"text":"...","badge":null}],
  "de": [{"text":"...","badge":null}],
  "es": [{"text":"...","badge":null}]
}

Regras:
- Máximo 6 itens por idioma
- badge deve ser a string "Ultra" APENAS para features exclusivas do plano Ultra, ou null caso contrário
- Traduza corretamente para cada idioma: PT (português brasileiro), EN (inglês), DE (alemão), ES (espanhol)
- Use terminologia de futebol adequada para cada idioma
- Mantenha o tom animado e positivo`;

  const userPrompt = `Notas brutas da atualização:\n${rawNotes.trim()}`;

  try {
    const raw = await callDiretoriaWithPlan("ultra", systemPrompt, userPrompt, 2048);

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Resposta da IA não contém JSON válido");

    const content = JSON.parse(jsonMatch[0]) as Record<string, Array<{ text: string; badge?: string | null }>>;

    for (const lang of ["pt", "en", "de", "es"]) {
      if (!Array.isArray(content[lang])) throw new Error(`Campo '${lang}' ausente ou inválido`);
    }

    return res.json({ content });
  } catch (err) {
    console.error("[appUpdate/generate]", err);
    return res.status(500).json({ error: "Falha ao gerar conteúdo com IA", details: String(err) });
  }
});

// ── POST /api/admin-panel/app-update/publish ──────────────────────────────────
router.post("/admin-panel/app-update/publish", async (req: Request, res: Response) => {
  if (!validateAdminToken(req, res)) return;

  const { version, rawNotes, content } = req.body as {
    version?: string;
    rawNotes?: string;
    content?: unknown;
  };

  if (!version?.trim() || !rawNotes?.trim() || !content) {
    return res.status(400).json({ error: "version, rawNotes e content são obrigatórios" });
  }

  try {
    await db.update(appUpdatesTable).set({ active: false });

    await db.insert(appUpdatesTable).values({
      version: version.trim(),
      rawNotes: rawNotes.trim(),
      content: JSON.stringify(content),
      active: true,
      createdAt: Date.now(),
    }).onConflictDoUpdate({
      target: appUpdatesTable.version,
      set: {
        rawNotes: rawNotes.trim(),
        content: JSON.stringify(content),
        active: true,
        createdAt: Date.now(),
      },
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("[appUpdate/publish]", err);
    return res.status(500).json({ error: "Falha ao publicar atualização" });
  }
});

// ── GET /api/app-update/latest ────────────────────────────────────────────────
router.get("/app-update/latest", async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(appUpdatesTable)
      .where(eq(appUpdatesTable.active, true))
      .limit(1);

    if (rows.length === 0) return res.json(null);

    const row = rows[0];
    let content: unknown;
    try {
      content = JSON.parse(row.content);
    } catch {
      content = null;
    }

    return res.json({ version: row.version, content });
  } catch (err) {
    console.error("[appUpdate/latest]", err);
    return res.status(500).json({ error: "Falha ao buscar atualização" });
  }
});

export default router;
