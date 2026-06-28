import { Router } from "express";
import OpenAI from "openai";

const router = Router();

// Cheapest OpenAI vision model that reads the attribute numbers reliably.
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
    max_tokens: 700,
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
    config: { maxOutputTokens: 700 },
  });
  return response.text ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return { text: await tryGPT(base64Image, mimeType, prompt), provider: OPENAI_MODEL };
    } catch (err) {
      console.warn("[scanPlayerAttributes] OpenAI failed:", err instanceof Error ? err.message : err);
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      return { text: await tryGemini(base64Image, mimeType, prompt), provider: "gemini-2.5-flash" };
    } catch (err) {
      if (!isSoftGeminiError(err)) throw err;
      console.warn("[scanPlayerAttributes] Gemini failed (soft):", err instanceof Error ? err.message : err);
    }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// key → [0-99] attribute; star keys → [1-5]
const ATTR_KEYS = [
  "agility", "balance", "reactions", "ballControl", "dribbling", "composure",
  "attPosition", "finishing", "shotPower", "longShots", "volleys", "penalties",
  "vision", "crossing", "freeKick", "shortPass", "longPass", "curve",
  "interceptions", "heading", "defAwareness", "standingTackle", "slidingTackle",
  "acceleration", "sprintSpeed", "jumping", "strength", "stamina", "aggression",
];
const STAR_KEYS = ["skillMoves", "weakFoot"];

const PROMPT = `You are reading a PLAYER ATTRIBUTES screen from the EA FC / FIFA video game.
Attributes are grouped in categories, each attribute has an integer value from 1 to 99 next to its label.
There are also two STAR ratings (1 to 5 gold stars): "Skill moves" and "Weak foot".
Read the numbers EXACTLY as shown. Ignore any small green/red up/down arrows next to labels.

Return ONLY a single JSON object mapping these exact keys to the integer you read.
Map each label (Portuguese / English) to its key:
agility = Agilidade / Agility
balance = Equilíbrio / Balance
reactions = Reação / Reactions
ballControl = Contr. bola / Ball control
dribbling = Condução / Dribbling
composure = Frieza / Composure
attPosition = Pos. ataque / Att. position
finishing = Finalização / Finishing
shotPower = F. do chute / Shot power
longShots = Ch. de longe / Long shots
volleys = Voleio / Volleys
penalties = Pênaltis / Penalties
vision = Visão / Vision
crossing = Cruzamento / Crossing
freeKick = Cobr. falta / FK accuracy
shortPass = Passe curto / Short passing
longPass = Lançamento / Long passing
curve = Curva / Curve
interceptions = Intercept. / Interceptions
heading = Cabeceio / Heading accuracy
defAwareness = Noção def. / Defensive awareness
standingTackle = Div. em pé / Standing tackle
slidingTackle = Carrinho / Sliding tackle
acceleration = Aceleração / Acceleration
sprintSpeed = Pique / Sprint speed
jumping = Impulsão / Jumping
strength = Força / Strength
stamina = Fôlego / Stamina
aggression = Combativ. / Aggression
skillMoves = Finta / Skill moves (count gold stars, 1-5)
weakFoot = Perna ruim / Weak foot (count gold stars, 1-5)

Only include keys whose value you can clearly read. Do not invent or guess values.
Output JSON only, no extra text.`;

interface Body { image: string; mimeType?: string }

router.post("/player/attributes/scan", async (req, res) => {
  const { image, mimeType = "image/jpeg" } = req.body as Body;
  if (!image) { res.status(400).json({ error: "image is required" }); return; }

  try {
    const { text, provider } = await callVision(image, mimeType, PROMPT);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) { res.status(422).json({ error: "Could not read attributes from image", raw: text }); return; }

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const attributes: Record<string, number> = {};
    for (const k of ATTR_KEYS) {
      const v = parsed[k];
      if (v != null && !isNaN(Number(v))) attributes[k] = Math.max(1, Math.min(99, Math.round(Number(v))));
    }
    for (const k of STAR_KEYS) {
      const v = parsed[k];
      if (v != null && !isNaN(Number(v))) attributes[k] = Math.max(1, Math.min(5, Math.round(Number(v))));
    }

    res.json({ attributes, provider, count: Object.keys(attributes).length });
  } catch (err) {
    console.error("[scanPlayerAttributes]", err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Scan failed" });
  }
});

export default router;
