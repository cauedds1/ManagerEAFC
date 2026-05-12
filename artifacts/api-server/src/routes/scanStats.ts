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
      return { text: response.text ?? "", provider: "Gemini (chave própria)" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED");
      if (!isQuota) throw err;
      console.warn("[scanStats] GEMINI_API_KEY com cota esgotada, usando integração Replit...");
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

  throw new Error("Nenhum provedor Gemini disponível. Configure GEMINI_API_KEY.");
}

router.post("/api/scan-stats", async (req, res) => {
  try {
    const { image, mimeType, tabLabel, fields } = req.body as ScanStatsBody;

    if (!image || !fields?.length) {
      return res.status(400).json({ error: "image e fields são obrigatórios" });
    }

    const fieldList = fields
      .map((f) =>
        `- "${f.label}" → chave: "${f.key}"${f.isPct ? " (porcentagem, 0-100)" : ""}${f.isDecimal ? " (decimal)" : " (inteiro)"}`,
      )
      .join("\n");

    const prompt = `Esta é uma captura da tela de estatísticas do EA FC.

PASSO 1 — Identifique qual aba está visível na tela. Use exatamente um destes IDs:
- "resumo" → aba Resumo (estatísticas gerais da partida)
- "posse" → aba Posse de Bola (dribles, condução, etc.)
- "finalizacoes" → aba Finalizações (gols, chutes, etc.)
- "passes" → aba Passes (assistências, cruzamentos, etc.)
- "defesa" → aba Defesa (divididas, interceptações, etc.)
- "gl" → aba Goleiro (defesas, gols sofridos, etc.)
- "outro" → se não for nenhuma das abas acima

PASSO 2 — Extraia os valores do JOGADOR (a primeira coluna numérica, NÃO a média do time na segunda coluna) para cada campo abaixo.
Se um campo não estiver visível na tela, omita-o completamente.
Use ponto como separador decimal (ex: 8,7 → 8.7).

Aba esperada: "${tabLabel}" (ID: "${tabId}")

Campos para extrair:
${fieldList}

Responda SOMENTE com JSON válido, sem markdown, sem explicações:
{"detectedTab": "resumo", "fields": [{"key": "nomeChave", "value": 123}]}`;

    const { text, provider } = await callGeminiVision(
      image,
      mimeType || "image/jpeg",
      prompt,
    );

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("A IA não retornou JSON válido");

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
    console.error("[scanStats] Erro:", err);
    const msg = err instanceof Error ? err.message : "Erro interno";
    return res.status(500).json({ error: msg });
  }
});

export default router;
