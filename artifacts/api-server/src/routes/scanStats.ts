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

    // Per-tab section header as it appears in the game (PT/EN/ES/IT/DE/FR)
    const TAB_HEADERS: Record<string, string> = {
      resumo:       "RESUMO (GERAL) / SUMMARY (GENERAL) / RESUMEN (GENERAL) / RIEPILOGO (GENERALE) / ZUSAMMENFASSUNG (ALLGEMEIN)",
      posse:        "POSSE (GERAL) / POSSESSION (GENERAL) / POSESIÓN (GENERAL) / POSSESSO (GENERALE) / BALLBESITZ (ALLGEMEIN)",
      finalizacoes: "FINALIZAÇÃO (GERAL) / SHOOTING (GENERAL) / REMATES (GENERAL) / TIRI (GENERALE) / TORSCHÜSSE (ALLGEMEIN)",
      passes:       "PASSES (GERAL) / PASSING (GENERAL) / PASES (GENERAL) / PASSAGGI (GENERALE) / PÄSSE (ALLGEMEIN)",
      defesa:       "DEFESA (GERAL) / DEFENDING (GENERAL) / DEFENSA (GENERAL) / DIFESA (GENERALE) / VERTEIDIGUNG (ALLGEMEIN)",
      gl:           "DEFESAS (GERAL) / GOALKEEPER (GENERAL) / PORTERO (GENERAL) / PORTIERE (GENERALE) / TORWART (ALLGEMEIN)",
    };
    const tabHeaderHint = TAB_HEADERS[tabId] ?? tabLabel;

    const prompt = `You are an OCR system extracting player match statistics from an EA Sports FC / FIFA screenshot.

══ STEP 1 — IDENTIFY THE TAB ══
Look for the BOLD SECTION HEADER at the top of the stats panel. Match it to one of these IDs:
- "resumo"       → header contains: ${TAB_HEADERS.resumo}
- "posse"        → header contains: ${TAB_HEADERS.posse}
- "finalizacoes" → header contains: ${TAB_HEADERS.finalizacoes}
- "passes"       → header contains: ${TAB_HEADERS.passes}
- "defesa"       → header contains: ${TAB_HEADERS.defesa}
- "gl"           → header contains: ${TAB_HEADERS.gl}
- "outro"        → cannot determine

Expected tab for this scan: "${tabLabel}" (ID: "${tabId}")
Header you should see: ${tabHeaderHint}

══ STEP 2 — READING RULES (follow precisely) ══

RULE 1 — LAYOUT: Each row has a label on the left and a value on the right edge.
  Some screens show TWO numbers per row: "PLAYER_VALUE  TEAM_AVERAGE"
  → ALWAYS extract only the FIRST (leftmost) number = the player's own value.
  → IGNORE the second number (team average).

RULE 2 — ZEROS ARE VALID: Zero (0) is extremely common in football stats.
  When a row clearly ends in "0", output 0. NEVER replace a zero with another number.
  NEVER skip a field just because its value is 0.

RULE 3 — DECIMALS: Some fields use comma as decimal separator.
  "1,2" → 1.2   "0,0" → 0.0   "8,7" → 8.7

RULE 4 — PERCENTAGES: For % fields extract the raw number only.
  "100 %" → 100   "74 %" → 74   "0 %" → 0

RULE 5 — ROW ORDER: Read each row INDEPENDENTLY, top-to-bottom.
  Do NOT merge, shift, or borrow values between adjacent rows.
  Each label gets exactly one value — the value on its own row.

RULE 6 — NO HALLUCINATION: Only extract values you can clearly read in the image.
  If a value is unclear, partially hidden, or the row is not visible → OMIT that field.
  Do NOT invent, guess, or infer values.

══ CRITICAL NOTE FOR "resumo" TAB ══
The RESUMO/SUMMARY/ZUSAMMENFASSUNG tab ALWAYS shows TWO columns of numbers per row:
  [Label text]   [PLAYER value]   [TEAM value]
RULE: ALWAYS take the FIRST (left) number — that is the player's own value.

IMPORTANT — the FIRST visible row in the RESUMO tab is:
  PT: "Gols" / EN: "Goals" / DE: "Tore"
This row is NOT in your field list. SKIP IT COMPLETELY. Do not assign its value to any field.
Start matching from the SECOND row:  PT: "Assistências" / EN: "Assists" / DE: "Torvorlagen"

IMPORTANT — there is NO "Faltas sofridas" / "Fouls Won" / "Erzielte Fouls" row in the RESUMO tab.
The row after PT: "Faltas cometidas" / EN: "Fouls Committed" / DE: "Begangene Fouls" is:
  PT: "Posses de bola ganhas" / EN: "Balls Won" / DE: "Gewonnene Bälle" → key: "ballRecoveries"

══ CRITICAL NOTE FOR "finalizacoes" TAB — SUB-SECTIONS ══
This tab has a PARENT row (total shots) followed by 4 INDENTED sub-rows:
  Parent: PT "Finalizações" / EN "Shots" / DE "Torschüsse"
  Sub-row PT "Certas"       / EN "On Target"   / DE "Aufs Tor"   → key: "shotsOnTarget"
  Sub-row PT "Erradas"      / EN "Off Target"  / DE "Daneben"    → key: "shotsErradas"
  Sub-row PT "Bloqueadas"   / EN "Blocked"     / DE "Geblockt"   → key: "shotsBlocked"
  Sub-row PT "Precisão (%)" / EN "Accuracy (%)"/ DE "Genauigkeit (%)" → key: "shotsOnTargetPct"
At the BOTTOM of this tab there is a shot-type section with 3 sub-rows:
  Sub-row PT "Normal"   / EN "Normal"       / DE "Normal"              → key: "shotTypeNormal"
  Sub-row PT "Colocada" / EN "Finesse Shot" / DE "Platzierter Schuss"  → key: "shotTypeColocada"
  Sub-row PT "Cabeçada" / EN "Header"       / DE "Kopfball"            → key: "shotTypeHeader"
IMPORTANT: "On Target"/"Certas"/"Aufs Tor" here = shots on target (NOT accurate passes from passes tab).
Read each sub-row from its OWN line. Do not swap values between sub-rows.

══ CRITICAL NOTE FOR "passes" TAB — SUB-SECTIONS ══
This tab has a PARENT row (total passes) followed by 3 INDENTED sub-rows:
  Parent: PT "Passes" / EN "Passes" / DE "Pässe"
  Sub-row PT "Certos"        / EN "Accurate"    / DE "Genau"      → key: "shortPasses"
  Sub-row PT "Interceptados" / EN "Intercepted" / DE "Abgefangen" → key: "interceptedPasses"
  Sub-row PT "Precisão (%)"  / EN "Accuracy (%)"/ DE "Genauigkeit (%)" → key: "passAccuracy"
There is also a crosses section:
  PT "Tentativas de cruzamento"           / EN "Cross Attempts"         → key: "crossAttempts"
  PT "Cruzamentos certos"                 / EN "Accurate Crosses"       → key: "successfulCrosses"
  PT "Cruzamentos bloqueados"             / EN "Blocked Crosses"        → key: "blockedCrosses"
  PT "Precisão de cruzamentos certos (%)" / EN "Cross Accuracy (%)"     → key: "crossAccuracyPct"
And an under-pressure section at the bottom:
  PT "Total de passes sob pressão" / EN "Under Pressure Passes"         → key: "passesUnderPressure"
  PT "Passes certos sob pressão"   / EN "Accurate Under Pressure"       → key: "accuratePassesUnderPressure"
IMPORTANT: "Accurate"/"Certos"/"Genau" here = accurate passes (NOT shots on target from finalizacoes tab).

══ CRITICAL NOTE FOR "gl" TAB — SUB-SECTIONS ══
At the BOTTOM of the Goalkeeper tab there is a saved-shot-type section with 3 sub-rows:
  Sub-row PT "Normal"   / EN "Normal"       / DE "Normal"             → key: "savedTypeNormal"
  Sub-row PT "Colocada" / EN "Finesse Shot" / DE "Platzierter Schuss" → key: "savedTypeColocada"
  Sub-row PT "Cabeçada" / EN "Header"       / DE "Kopfball"           → key: "savedTypeHeader"
These are SAVE types, NOT shot types. They only appear in the GL/Goalkeeper tab.

══ CRITICAL NOTE FOR "posse" TAB — CARRY SUB-TYPES ══
At the bottom of the Possession tab there are 4 carry-type rows in this EXACT screen order:
  Row 1: PT "Condução normal (%)"       / EN "Normal (%)"              / DE "Normal (%)"              → key: "conductionNormalPct"
  Row 2: PT "Condução com proteção (%)" / EN "Protected (%)"           / DE "Mit Körperschutz (%)"    → key: "conductionProtectedPct"
  Row 3: PT "Condução lateral (%)"      / EN "Lateral (%)"             / DE "Lateral (%)"             → key: "conductionLateralPct"
  Row 4: PT "Condução ágil (%)"         / EN "Agile (%)"               / DE "Wendig (%)"              → key: "conductionAgilePct"
Read each value from its OWN row. These 4 values together sum to 100 (or all 0 if no possession).
"Protected"/"Condução com proteção" and "Lateral"/"Condução lateral" have DIFFERENT values — do NOT swap them.

══ STEP 3 — EXTRACT FIELDS ══
Fields to extract for tab "${tabLabel}" — the label column shows the text to find in the image (may be in any language), the key column is the identifier for the JSON output:

${fieldList}

══ OUTPUT FORMAT ══
Respond with ONLY valid JSON. No markdown, no explanation, no extra text:
{"detectedTab": "${tabId}", "fields": [{"key": "fieldKey", "value": 123}, ...]}

If zero: {"key": "cornersWon", "value": 0}  ← include zeros explicitly
If not visible: omit the field entirely  ← do not guess`;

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
