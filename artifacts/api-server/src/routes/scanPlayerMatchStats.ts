import { Router } from "express";
import OpenAI from "openai";

const router = Router();

// Cheapest OpenAI vision model that reads the per-match numbers reliably.
const OPENAI_MODEL = "gpt-4o-mini";

function isSoftGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return ["429", "quota", "RESOURCE_EXHAUSTED", "API_KEY_INVALID", "key expired", "INVALID_ARGUMENT", "403", "401"].some((s) => msg.includes(s));
}

async function tryGPT(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");
  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: OPENAI_MODEL,
    max_tokens: 600,
    temperature: 0,
    messages: [{
      role: "user",
      content: [
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}`, detail: "high" } },
        { type: "text", text: prompt },
      ],
    }],
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function tryGemini(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 600 },
  });
  return response.text ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return { text: await tryGPT(base64Image, mimeType, prompt), provider: OPENAI_MODEL };
    } catch (err) {
      console.warn("[scanPlayerMatchStats] OpenAI failed:", err instanceof Error ? err.message : err);
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      return { text: await tryGemini(base64Image, mimeType, prompt), provider: "gemini-2.5-flash" };
    } catch (err) {
      if (!isSoftGeminiError(err)) throw err;
      console.warn("[scanPlayerMatchStats] Gemini failed (soft):", err instanceof Error ? err.message : err);
    }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// Integer stat keys; `rating` is parsed separately as a 0–10 decimal.
const INT_KEYS = [
  "minutesPlayed", "goals", "assists", "yellowCards", "redCards",
  "shots", "shotsOnTarget", "keyPasses", "dribblesAttempted", "dribblesCompleted",
  "passesAccuracy", "tackles", "interceptions", "duelsWon", "duelsTotal",
  "foulsCommitted", "foulsSuffered",
];

const PROMPT = `You are reading a post-match PLAYER PERFORMANCE screen from the EA FC / FIFA video game — the individual statistics of ONE player for a SINGLE match (player match report / performance summary).
The interface may be in Portuguese, English, Spanish OR German — match labels in ANY of these languages.
Read the numbers EXACTLY as shown. Ignore team totals; read only the player's own stats.

Return ONLY a single JSON object mapping these exact keys to the value you read.
Each line lists the key and its label in Portuguese / English / Spanish / German:
minutesPlayed = Minutos jogados / Minutes played / Minutos jugados / Gespielte Minuten (integer; if not shown assume 90)
rating = Nota / Match rating / Nota / Note (decimal 0.0-10.0, e.g. 7.6)
goals = Gols / Goals / Goles / Tore
assists = Assistências / Assists / Asistencias / Vorlagen
yellowCards = Cartões amarelos / Yellow cards / Tarjetas amarillas / Gelbe Karten
redCards = Cartões vermelhos / Red cards / Tarjetas rojas / Rote Karten
shots = Finalizações / Chutes / Shots / Tiros / Disparos / Schüsse
shotsOnTarget = Finalizações no alvo / No alvo / Shots on target / A puerta / Schüsse aufs Tor
keyPasses = Passes-chave / Key passes / Pases clave / Schlüsselpässe
dribblesAttempted = Dribles tentados / Dribbles attempted / Regates intentados / Dribblings versucht
dribblesCompleted = Dribles certos / Dribles completos / Successful dribbles / Regates completados / Erfolgreiche Dribblings
passesAccuracy = Precisão no passe % / Pass accuracy % / Precisión de pase % / Passgenauigkeit % (integer 0-100, number only)
tackles = Desarmes / Divididas / Tackles / Entradas / Tacklings
interceptions = Interceptações / Interceptions / Intercepciones / Abfangen
duelsWon = Divididas ganhas / Duelos vencidos / Duels won / Duelos ganados / Gewonnene Zweikämpfe
duelsTotal = Divididas / Duelos totais / Duels / Duelos / Zweikämpfe
foulsCommitted = Faltas cometidas / Fouls committed / Faltas cometidas / Begangene Fouls
foulsSuffered = Faltas sofridas / Fouls suffered / Faltas recibidas / Erlittene Fouls

Only include keys whose value you can clearly read. Do not invent or guess values. For percentages output the number only (e.g. 87 not "87%").
Output JSON only, no extra text.`;

interface Body { image: string; mimeType?: string }

router.post("/player/match-stats/scan", async (req, res) => {
  const { image, mimeType = "image/jpeg" } = req.body as Body;
  if (!image) { res.status(400).json({ error: "image is required" }); return; }

  try {
    const { text, provider } = await callVision(image, mimeType, PROMPT);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) { res.status(422).json({ error: "Could not read stats from image", raw: text }); return; }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const stats: Record<string, number> = {};

    for (const k of INT_KEYS) {
      const v = parsed[k];
      if (v != null && !isNaN(Number(v))) {
        const max = k === "passesAccuracy" ? 100 : k === "minutesPlayed" ? 120 : 999;
        stats[k] = Math.max(0, Math.min(max, Math.round(Number(v))));
      }
    }
    // Rating is a decimal 0–10.
    const r = parsed.rating;
    let rating: number | undefined;
    if (r != null && !isNaN(Number(r))) {
      rating = Math.max(0, Math.min(10, Math.round(Number(r) * 10) / 10));
    }

    res.json({ stats, rating, provider, count: Object.keys(stats).length + (rating != null ? 1 : 0) });
  } catch (err) {
    console.error("[scanPlayerMatchStats]", err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Scan failed" });
  }
});

export default router;
