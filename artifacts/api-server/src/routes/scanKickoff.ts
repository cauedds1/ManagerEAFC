import { Router } from "express";
import OpenAI from "openai";

/**
 * Reads the pre-match team sheet — the screen shown before kick-off, with both
 * crests, the competition badge and each side's starting eleven.
 *
 * This is the first capture the desktop client sends: one screenshot is enough
 * to open a match (competition, opponent, venue) and fill the starting eleven,
 * which is otherwise the longest piece of manual typing in the whole product.
 *
 * On venue: the screen says nothing about home and away directly. The side a
 * crest sits on does — left is home, right is away — so the venue is derived
 * from where the user's own crest appears. The endpoint resolves that here and
 * returns `location` outright, rather than handing the caller two unlabelled
 * columns to work out for itself. Making each caller redo that mapping is what
 * previously put an away match's statistics under the wrong club.
 */

const router = Router();

// ── Vision providers (same waterfall the other scanners use) ────────────────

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

async function tryGPT41(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");
  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4.1",
    max_tokens: 1024,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } },
      ],
    }],
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function tryGeminiOwnKey(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-pro",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 1024 },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 1024 },
  });
  return response.text ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return { text: await tryGPT41(base64Image, mimeType, prompt), provider: "gpt-4.1" };
    } catch (err) {
      console.warn("[scanKickoff] GPT-4.1 failed:", err instanceof Error ? err.message : err);
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      return { text: await tryGeminiOwnKey(base64Image, mimeType, prompt), provider: "gemini-2.5-pro" };
    } catch (err) {
      if (isSoftGeminiError(err)) {
        console.warn("[scanKickoff] Own Gemini failed (soft):", err instanceof Error ? err.message : err);
      } else {
        throw err;
      }
    }
  }
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try {
      return { text: await tryGeminiReplit(base64Image, mimeType, prompt), provider: "gemini-replit" };
    } catch (err) {
      console.warn("[scanKickoff] Replit Gemini failed:", err instanceof Error ? err.message : err);
    }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// ── Prompt ───────────────────────────────────────────────────────────────────

function buildPrompt(squadNames: string[]): string {
  const roster = squadNames.length
    ? `\n═ SQUAD LIST ═
These are the players registered in the user's squad. When a name you read clearly refers to one of
them — allowing for accents, abbreviations ("A. CONCEIÇÃO" → "Anderson Conceição"), nicknames and
upper case — return the EXACT string from this list. When it matches none of them, return the name
exactly as it appears on screen and leave it at that. Never swap in a squad name that does not match
what you can actually read.
${squadNames.map((n) => `  - ${n}`).join("\n")}\n`
    : "";

  return `You are reading the pre-match TEAM SHEET screen of a football video game (EA Sports FC / FIFA,
or Pro Evolution Soccer / eFootball). It shows two clubs facing each other: a crest and a club name on
the left, a crest and a club name on the right, usually a competition badge or title between them, and
under each club its starting eleven.

Extract the following.

═ 1. CLUBS AND SIDES ═
"homeTeam" — the club on the LEFT of the screen.
"awayTeam" — the club on the RIGHT of the screen.
Read the names as printed. The left side is always the home team and the right side the away team;
this is the only thing on screen that tells us where the match is played, so be precise about which
name sits on which side. Do not infer the sides from anything else.

═ 2. COMPETITION ═
"competition" — the competition shown between or above the crests (for example "Brasileirão Série C",
"Catarinense", "Premier League", "UEFA Champions League"). Read it as printed, without the word
"logo" or any surrounding decoration. If no competition is visible, use an empty string.

═ 3. STAGE ═
"stage" — the round or phase if one is printed (e.g. "Rodada 8", "Oitavas de Final", "Semi Final",
"Matchday 3"). Empty string when nothing of the sort is shown.

═ 4. LINE-UPS ═
"homeLineup" and "awayLineup" — the starting eleven listed under each club, in the order printed on
screen, top to bottom. For each player return:
  - "name": the player's name as read (or the matching squad name, per the list below)
  - "isGk": true when the entry is marked as the goalkeeper (GO / GK / POR / TW marker), else false
  - "isCaptain": true when the entry is marked as captain ((C) marker), else false
Return every player you can read. Do not pad the list to eleven if fewer are legible, and never
invent a name to fill a gap — a short list is far better than a wrong one.
${roster}
═ 5. SCORE ═
"homeScore" and "awayScore" — only if a final or current score is displayed on this screen. The
pre-match sheet normally has none; in that case omit both keys entirely rather than returning 0.

══ RULES ══
- Extract only what is CLEARLY VISIBLE. Omit anything unreadable rather than guessing.
- Names are usually printed in capitals. Return them in the capitalisation of the squad list when
  they match it, otherwise as printed.
- Ignore substitutes, the bench, formation labels and menu items at the bottom of the screen
  ("Uniforme", "Estádio", "Início", "Plano de jogo", "Confirmar", "Voltar" and the like).
- Return ONLY a JSON object. No markdown fence, no explanation.

Output format:
{
  "competition": "...",
  "stage": "...",
  "homeTeam": "...",
  "awayTeam": "...",
  "homeLineup": [{"name": "...", "isGk": true, "isCaptain": false}],
  "awayLineup": [{"name": "...", "isGk": true, "isCaptain": false}]
}`;
}

// ── Side resolution ──────────────────────────────────────────────────────────

function norm(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Which side the user's club is on.
 *
 * Club names rarely match character for character between the game's team sheet
 * and what the user typed when creating the career ("Inter de Limeira" against
 * "A.A. Internacional Limeira"), so this accepts containment either way and
 * falls back to a shared-word count before giving up. Returning null is a valid
 * answer: the caller then asks rather than guessing the venue wrong.
 */
export function resolveMySide(myClub: string, homeTeam: string, awayTeam: string): "home" | "away" | null {
  const mine = norm(myClub);
  if (!mine) return null;

  const home = norm(homeTeam);
  const away = norm(awayTeam);

  const contains = (a: string, b: string) => a.length > 0 && b.length > 0 && (a.includes(b) || b.includes(a));
  const homeHit = contains(home, mine);
  const awayHit = contains(away, mine);
  if (homeHit && !awayHit) return "home";
  if (awayHit && !homeHit) return "away";

  // Both or neither matched outright — score on distinctive shared words.
  const STOP = new Set(["fc", "ec", "sc", "ac", "aa", "cf", "de", "do", "da", "club", "clube", "futebol", "esporte"]);
  const words = (s: string) => new Set(s.split(" ").filter((w) => w.length > 2 && !STOP.has(w)));
  const mineWords = words(mine);
  const overlap = (s: string) => [...words(s)].filter((w) => mineWords.has(w)).length;

  const homeScore = overlap(home);
  const awayScore = overlap(away);
  if (homeScore > awayScore) return "home";
  if (awayScore > homeScore) return "away";
  return null;
}

// ── Types ────────────────────────────────────────────────────────────────────

interface LineupEntry { name: string; isGk?: boolean; isCaptain?: boolean }

interface ScanKickoffBody {
  image: string;
  mimeType?: string;
  /** The club the user manages, used to work out which side of the screen is theirs. */
  myClubName?: string;
  /** Registered squad names, so the reader returns ids the client can match. */
  squadNames?: string[];
}

function cleanLineup(raw: unknown): LineupEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LineupEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const name = String((entry as LineupEntry).name ?? "").trim();
    if (!name) continue;
    out.push({
      name,
      isGk: (entry as LineupEntry).isGk === true,
      isCaptain: (entry as LineupEntry).isCaptain === true,
    });
    if (out.length >= 11) break; // starters only; anything beyond is a misread bench
  }
  return out;
}

// ── Route ────────────────────────────────────────────────────────────────────

router.post("/scan-kickoff", async (req, res) => {
  const { image, mimeType = "image/jpeg", myClubName = "", squadNames = [] } = req.body as ScanKickoffBody;
  if (!image) {
    res.status(400).json({ error: "image is required" });
    return;
  }

  try {
    const { text, provider } = await callVision(
      image,
      mimeType,
      buildPrompt(Array.isArray(squadNames) ? squadNames.slice(0, 40) : []),
    );

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(422).json({ error: "Could not read the team sheet from this image", raw: text });
      return;
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      competition?: string;
      stage?: string;
      homeTeam?: string;
      awayTeam?: string;
      homeLineup?: unknown;
      awayLineup?: unknown;
      homeScore?: number;
      awayScore?: number;
    };

    const homeTeam = String(parsed.homeTeam ?? "").trim();
    const awayTeam = String(parsed.awayTeam ?? "").trim();
    const mySide = resolveMySide(myClubName, homeTeam, awayTeam);

    const homeLineup = cleanLineup(parsed.homeLineup);
    const awayLineup = cleanLineup(parsed.awayLineup);

    // The caller wants its own eleven and its own opponent, not two anonymous
    // columns. When the side cannot be resolved both lists are still returned,
    // with mySide null, so the client can ask instead of assuming.
    const lineup = mySide === "home" ? homeLineup : mySide === "away" ? awayLineup : [];
    const opponent = mySide === "home" ? awayTeam : mySide === "away" ? homeTeam : "";

    res.json({
      provider,
      competition: String(parsed.competition ?? "").trim(),
      stage: String(parsed.stage ?? "").trim(),
      homeTeam,
      awayTeam,
      mySide,
      location: mySide === "home" ? "casa" : mySide === "away" ? "fora" : null,
      opponent,
      lineup,
      homeLineup,
      awayLineup,
      ...(typeof parsed.homeScore === "number" && typeof parsed.awayScore === "number"
        ? { homeScore: parsed.homeScore, awayScore: parsed.awayScore }
        : {}),
    });
  } catch (err) {
    console.error("[scanKickoff] failed:", err);
    res.status(500).json({ error: "Erro ao ler a escalação", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
