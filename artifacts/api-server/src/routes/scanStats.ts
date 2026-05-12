import { Router } from "express";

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

async function callGeminiVision(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<{ text: string; provider: string }> {
  if (process.env.GEMINI_API_KEY) {
    try {
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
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
      return { text: response.text ?? "", provider: "Gemini (own key)" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED");
      if (!isQuota) throw err;
      console.warn("[scanStats] GEMINI_API_KEY quota exhausted, falling back to Replit integration...");
    }
  }

  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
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
    return { text: response.text ?? "", provider: "Gemini (Replit)" };
  }

  throw new Error("No Gemini provider available. Configure GEMINI_API_KEY or enable the Replit Gemini integration.");
}

router.post("/api/scan-stats", async (req, res) => {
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

    const prompt = `You are analyzing a screenshot from EA FC (FIFA) player statistics screen.

STEP 1 — Identify which stats tab is currently visible. Use exactly one of these IDs:
- "resumo" → Summary tab (general match stats overview)
- "posse" → Ball Possession tab (dribbles, carries, etc.)
- "finalizacoes" → Shooting tab (goals, shots, etc.)
- "passes" → Passing tab (assists, crosses, etc.)
- "defesa" → Defending tab (tackles, interceptions, etc.)
- "gl" → Goalkeeper tab (saves, goals conceded, etc.)
- "outro" → None of the above

STEP 2 — Extract the PLAYER values (the first numeric column — do NOT use the team average shown in a second column) for each field listed below.
If a field is not visible in the screenshot, omit it completely.
Use a dot as decimal separator (e.g. 8,7 → 8.7).

Expected tab: "${tabLabel}" (ID: "${tabId}")

Fields to extract:
${fieldList}

Respond with ONLY valid JSON, no markdown, no explanation:
{"detectedTab": "resumo", "fields": [{"key": "fieldKey", "value": 123}]}`;

    const { text, provider } = await callGeminiVision(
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
