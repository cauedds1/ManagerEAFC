import { Router } from "express";
import OpenAI from "openai";

const router = Router();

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

async function tryGeminiOwnKey(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-pro",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 512 },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 512 },
  });
  return response.text ?? "";
}

async function tryGPT41(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");
  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4.1",
    max_tokens: 512,
    messages: [{
      role: "user",
      content: [
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}`, detail: "auto" } },
        { type: "text", text: prompt },
      ],
    }],
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return { text: await tryGPT41(base64Image, mimeType, prompt), provider: "gpt-4.1" };
    } catch (err) {
      console.warn("[scanMatchStats] GPT-4.1 failed:", err instanceof Error ? err.message : err);
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      return { text: await tryGeminiOwnKey(base64Image, mimeType, prompt), provider: "gemini-2.5-pro" };
    } catch (err) {
      if (isSoftGeminiError(err)) {
        console.warn("[scanMatchStats] Own Gemini failed (soft):", err instanceof Error ? err.message : err);
      } else {
        throw err;
      }
    }
  }
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try {
      return { text: await tryGeminiReplit(base64Image, mimeType, prompt), provider: "gemini-replit" };
    } catch (err) {
      console.warn("[scanMatchStats] Replit Gemini failed:", err instanceof Error ? err.message : err);
    }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

const PROMPT = `You are reading a post-match statistics screen from a football video game
(EA Sports FC / FIFA, or Pro Evolution Soccer / eFootball).
The screen shows statistics for two teams side by side:
- LEFT column = HOME team (left side of the screen)
- RIGHT column = AWAY team (right side of the screen)

Also read, when they are visible on this screen:
- "homeTeam" / "awayTeam": the club name printed under or beside each crest, left one first.
- "homeScore" / "awayScore": the final score, the large number on each side. Omit both keys if no
  score is shown; never return 0 as a stand-in for "not visible".
These let the caller confirm which column belongs to which club, so read the side each name and
number sits on carefully.

Extract ALL visible statistics rows. Common rows (in Portuguese/English/German):
- Posse de bola / Possession / Ballbesitz → key: possession (integer %, extract the number without %)
- Finalizações / Shots / Schüsse → key: shots (integer)
- Finalizações no alvo / Shots on target / Schüsse aufs Tor → key: shotsOnTarget (integer)
- Tentativas de passe / Pass attempts / Passversuche → key: passAttempts (integer)
- Precisão no passe % / Pass accuracy % / Passgenauigkeit % → key: passAccuracy (integer 0-100)
- "Passes (Certos)" printed as TOTAL (COMPLETED), e.g. "133 (115)" → the first number is passAttempts;
  the number in brackets is a COUNT, not a percentage: return it as homePassesCompleted /
  awayPassesCompleted and omit the passAccuracy keys
- Divididas / Duels / Zweikämpfe → key: duels (integer)
- Escanteios / Corners / Ecken → key: corners (integer)
- Faltas / Fouls / Fouls → key: fouls (integer)
- Impedimentos / Offsides / Abseits → key: offsides (integer)

Rules:
- Extract only values that are CLEARLY VISIBLE in the image
- For percentage values (possession, pass accuracy), output the number only (e.g., 56 not "56%")
- If a row is not visible or unreadable, omit it from the output
- Do NOT hallucinate values
- Return ONLY a JSON object, no explanation

Output format (include only rows you can read):
{
  "homeTeam": "<club name on the left>",
  "awayTeam": "<club name on the right>",
  "homeScore": <number>,
  "awayScore": <number>,
  "homePossession": <number>,
  "awayPossession": <number>,
  "homeShots": <number>,
  "awayShots": <number>,
  "homeShotsOnTarget": <number>,
  "awayShotsOnTarget": <number>,
  "homePassAttempts": <number>,
  "awayPassAttempts": <number>,
  "homePassAccuracy": <number>,
  "awayPassAccuracy": <number>,
  "homeDuels": <number>,
  "awayDuels": <number>,
  "homeCorners": <number>,
  "awayCorners": <number>,
  "homeFouls": <number>,
  "awayFouls": <number>,
  "homeOffsides": <number>,
  "awayOffsides": <number>
}`;

interface ScanMatchStatsBody {
  image: string;
  mimeType?: string;
}

interface MatchStatsResult {
  homePossession?: number;
  awayPossession?: number;
  homeShots?: number;
  awayShots?: number;
  homeShotsOnTarget?: number;
  awayShotsOnTarget?: number;
  homePassAttempts?: number;
  awayPassAttempts?: number;
  homePassAccuracy?: number;
  awayPassAccuracy?: number;
  homeDuels?: number;
  awayDuels?: number;
  homeCorners?: number;
  awayCorners?: number;
  homeFouls?: number;
  awayFouls?: number;
  homeOffsides?: number;
  awayOffsides?: number;
}

router.post("/scan-match-stats", async (req, res) => {
  const { image, mimeType = "image/jpeg" } = req.body as ScanMatchStatsBody;
  if (!image) {
    res.status(400).json({ error: "image is required" });
    return;
  }

  try {
    const { text, provider } = await callVision(image, mimeType, PROMPT);

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(422).json({ error: "Could not parse stats from image", raw: text });
      return;
    }

    const raw = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const stats: MatchStatsResult = {};

    const numericKeys: (keyof MatchStatsResult)[] = [
      "homePossession", "awayPossession",
      "homeShots", "awayShots",
      "homeShotsOnTarget", "awayShotsOnTarget",
      "homePassAttempts", "awayPassAttempts",
      "homePassAccuracy", "awayPassAccuracy",
      "homeDuels", "awayDuels",
      "homeCorners", "awayCorners",
      "homeFouls", "awayFouls",
      "homeOffsides", "awayOffsides",
    ];

    for (const key of numericKeys) {
      const val = raw[key];
      if (val != null && !isNaN(Number(val))) {
        stats[key] = Math.round(Number(val));
      }
    }

    // Completed passes (PES) become the percentage the site shows.
    for (const s of ["home", "away"] as const) {
      const done = raw[`${s}PassesCompleted`] == null ? NaN : Number(raw[`${s}PassesCompleted`]);
      const tried = stats[`${s}PassAttempts`];
      if (isFinite(done) && tried && done <= tried) stats[`${s}PassAccuracy`] = Math.round((done / tried) * 100);
    }

    // Club names and score ride alongside the numbers so the caller can check
    // which column is its own team rather than assuming the left one is.
    const teamName = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const score = (v: unknown) => (v != null && !isNaN(Number(v)) ? Math.round(Number(v)) : undefined);
    const homeScore = score(raw.homeScore);
    const awayScore = score(raw.awayScore);

    res.json({
      stats,
      provider,
      homeTeam: teamName(raw.homeTeam),
      awayTeam: teamName(raw.awayTeam),
      ...(homeScore != null && awayScore != null ? { homeScore, awayScore } : {}),
    });
  } catch (err) {
    console.error("[scanMatchStats]", err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Scan failed" });
  }
});

export default router;
