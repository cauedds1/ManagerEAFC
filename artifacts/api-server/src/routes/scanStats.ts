import { Router } from "express";
import OpenAI from "openai";

const router = Router();

interface FieldDef {
  key: string;
  label: string;
  isDecimal?: boolean;
  isPct?: boolean;
}

interface ScanStatsBody {
  image: string;
  mimeType?: string;
  tabId: string;
  tabLabel: string;
  fields: FieldDef[];
  lang?: string;
}

interface ScannedField {
  key: string;
  value: number;
}

// ── Helper: classify Gemini errors ───────────────────────────────────────────

function isSoftGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("key expired") ||
    msg.includes("INVALID_ARGUMENT") ||
    msg.includes("403") ||
    msg.includes("401")
  );
}

// ── Vision providers ──────────────────────────────────────────────────────────

async function tryGeminiOwnKey(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<string> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const response = await ai.models.generateContent({
    model: "gemini-2.0-flash",
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType, data: base64Image } },
        { text: prompt },
      ],
    }],
    config: { maxOutputTokens: 1024 },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType, data: base64Image } },
        { text: prompt },
      ],
    }],
    config: { maxOutputTokens: 1024 },
  });
  return response.text ?? "";
}

async function tryOpenAIVision(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");

  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4o-mini",
    max_tokens: 1024,
    messages: [{
      role: "user",
      content: [
        {
          type: "image_url",
          image_url: {
            url: `data:${mimeType};base64,${base64Image}`,
            detail: "low",
          },
        },
        { type: "text", text: prompt },
      ],
    }],
  });
  return completion.choices[0]?.message?.content ?? "";
}

// ── Provider waterfall ────────────────────────────────────────────────────────

async function callVisionWithFallback(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<{ text: string; provider: string }> {
  // 1. Own Gemini key (cheapest, fastest)
  if (process.env.GEMINI_API_KEY) {
    try {
      const text = await tryGeminiOwnKey(base64Image, mimeType, prompt);
      return { text, provider: "gemini-own" };
    } catch (err) {
      if (isSoftGeminiError(err)) {
        console.warn("[scanStats] Own Gemini key failed (soft error), trying Replit Gemini:", err instanceof Error ? err.message : err);
      } else {
        throw err;
      }
    }
  }

  // 2. Replit Gemini integration
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try {
      const text = await tryGeminiReplit(base64Image, mimeType, prompt);
      return { text, provider: "gemini-replit" };
    } catch (err) {
      console.warn("[scanStats] Replit Gemini failed, trying OpenAI fallback:", err instanceof Error ? err.message : err);
    }
  }

  // 3. OpenAI GPT-4o-mini vision (fallback — low detail to keep cost minimal)
  if (process.env.OPENAI_API_KEY) {
    try {
      const text = await tryOpenAIVision(base64Image, mimeType, prompt);
      return { text, provider: "gpt-4o-mini" };
    } catch (err) {
      console.warn("[scanStats] OpenAI vision fallback also failed:", err instanceof Error ? err.message : err);
    }
  }

  throw new Error(
    "Nenhum provedor de visão disponível. Configure GEMINI_API_KEY ou OPENAI_API_KEY.",
  );
}

// ── Route — FIX: /scan-stats (not /api/scan-stats) — router is already mounted at /api ──

router.post("/scan-stats", async (req, res) => {
  try {
    const { image, mimeType, tabId, tabLabel, fields } = req.body as ScanStatsBody;

    if (!image || !fields?.length) {
      return res.status(400).json({ error: "image and fields are required" });
    }

    const fieldList = fields
      .map((f) =>
        `- "${f.label}" → key: "${f.key}"${f.isPct ? " (percentage 0-100)" : ""}${f.isDecimal ? " (decimal number)" : " (integer)"}`,
      )
      .join("\n");

    const prompt = `You are analyzing a screenshot from EA FC / FIFA player match statistics screen.

IMPORTANT: The game UI may be in ANY language (English, Portuguese, Spanish, Italian, French, German, Arabic, Japanese, etc.). Match fields by their SEMANTIC MEANING, not by exact text. For example, "Asistencias", "Assistenze", "Assists", "Torvorlagen", "Assistances" all mean the same stat.

STEP 1 — Identify which stats tab is currently visible. Use exactly one of these IDs:
- "resumo" → Summary / Resumen / Riepilogo / Zusammenfassung / Résumé (general overview tab)
- "posse" → Ball Possession / Posesión / Possesso / Ballbesitz / Possession (dribbles, carries, distance)
- "finalizacoes" → Shooting / Remates / Tiri / Torschüsse / Tirs (goals, shots on/off target)
- "passes" → Passing / Pases / Passaggi / Pässe / Passes (assists, key passes, crosses)
- "defesa" → Defending / Defensa / Difesa / Verteidigung / Défense (tackles, interceptions, clearances)
- "gl" → Goalkeeper / Portero / Portiere / Torwart / Gardien (saves, goals conceded)
- "outro" → None of the above / cannot determine

STEP 2 — Extract the PLAYER values (the first numeric column). If two columns are shown, use the FIRST one (player value), NOT the second (team average).
- Use dot as decimal separator (e.g. 8,7 → 8.7 or 8.7)
- Percentages: extract the raw number (e.g. "75%" → 75)
- If a field is not visible in this screenshot, omit it completely

Expected tab: "${tabLabel}" (ID: "${tabId}")

Fields to extract — label is a hint for semantic matching across languages, key is the identifier to use in output:
${fieldList}

Respond with ONLY valid JSON, no markdown, no extra text:
{"detectedTab": "resumo", "fields": [{"key": "fieldKey", "value": 123}]}`;

    const { text, provider } = await callVisionWithFallback(
      image,
      mimeType || "image/jpeg",
      prompt,
    );

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("AI did not return valid JSON");

    const parsed = JSON.parse(jsonMatch[0]) as { detectedTab?: string; fields: ScannedField[] };

    const detectedTab = parsed.detectedTab ?? "outro";
    const tabMismatch = detectedTab !== "outro" && detectedTab !== tabId;

    const validFields = (parsed.fields || [])
      .filter((f) => typeof f.key === "string" && typeof f.value === "number" && !isNaN(f.value))
      .map((f) => {
        const fieldDef = fields.find((fd) => fd.key === f.key);
        const value = fieldDef?.isPct
          ? Math.min(100, Math.max(0, f.value))
          : f.value;
        return { key: f.key, value };
      });

    return res.json({ fields: validFields, provider, detectedTab, tabMismatch });
  } catch (err) {
    console.error("[scanStats] Error:", err);
    const msg = err instanceof Error ? err.message : "Internal error";
    return res.status(500).json({ error: msg });
  }
});

export default router;
