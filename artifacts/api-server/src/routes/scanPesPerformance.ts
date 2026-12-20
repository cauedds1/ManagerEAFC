import { Router } from "express";
import OpenAI from "openai";

/**
 * Reads the Pro Evolution Soccer "Registro individual de jogo" screen.
 *
 * This one screen is worth more than its EA FC equivalent. The left panel
 * lists every player with position and match rating, so a single capture
 * settles the whole team's ratings; the right panel holds the full stat line
 * for whichever player is currently highlighted.
 *
 * So the client captures it once per player it wants detail on, and the
 * ratings arrive redundantly but for free. A user who only wants ratings takes
 * one screenshot and is done.
 *
 * The two panels are read as separate things on purpose. Conflating them —
 * attaching the right-hand stat line to every name on the left — would file
 * one player's numbers against all eleven.
 */

const router = Router();

function isSoftGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("API_KEY_INVALID") || msg.includes("key expired") ||
    msg.includes("INVALID_ARGUMENT") || msg.includes("403") || msg.includes("401")
  );
}

async function tryGPT41(base64Image: string, mimeType: string, prompt: string, maxTokens = 1536): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");
  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4.1",
    max_tokens: maxTokens,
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

async function tryGeminiOwnKey(base64Image: string, mimeType: string, prompt: string, maxTokens = 1536): Promise<string> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-pro",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: maxTokens },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(base64Image: string, mimeType: string, prompt: string, maxTokens = 1536): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: maxTokens },
  });
  return response.text ?? "";
}

/** @param maxTokens room for the answer: two full line-ups need far more than one player's record. */
export async function callVision(base64Image: string, mimeType: string, prompt: string, maxTokens = 1536): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try { return { text: await tryGPT41(base64Image, mimeType, prompt, maxTokens), provider: "gpt-4.1" }; }
    catch (err) { console.warn("[scanPes] GPT-4.1 failed:", err instanceof Error ? err.message : err); }
  }
  if (process.env.GEMINI_API_KEY) {
    try { return { text: await tryGeminiOwnKey(base64Image, mimeType, prompt, maxTokens), provider: "gemini-2.5-pro" }; }
    catch (err) {
      if (isSoftGeminiError(err)) console.warn("[scanPes] Own Gemini failed (soft):", err instanceof Error ? err.message : err);
      else throw err;
    }
  }
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try { return { text: await tryGeminiReplit(base64Image, mimeType, prompt, maxTokens), provider: "gemini-replit" }; }
    catch (err) { console.warn("[scanPes] Replit Gemini failed:", err instanceof Error ? err.message : err); }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// ── Stat rows, in the order the screen prints them ───────────────────────────

/**
 * Keys match the existing PlayerMatchStats shape wherever one already covers
 * the same thing, so a PES capture and an EA FC capture land in the same
 * columns. Where PES measures something EA FC does not, the key is new rather
 * than forced into an approximate neighbour.
 */
const OUTFIELD_ROWS: { key: string; label: string; kind: "int" | "pair" | "decimal" }[] = [
  { key: "goalsTotal",       label: "Gols marcados",          kind: "int" },
  { key: "penaltyGoals",     label: "Gols de pênalti",        kind: "int" },
  { key: "freeKickGoals",    label: "Gols de falta",          kind: "int" },
  { key: "assists",          label: "Assistências",           kind: "int" },
  { key: "shots",            label: "Chutes (a gol)",         kind: "pair" },
  { key: "passes",           label: "Passes (Certos)",        kind: "pair" },
  { key: "crosses",          label: "Cruzamentos",            kind: "int" },
  { key: "foulsCommitted",   label: "Faltas (impedimento)",   kind: "pair" },
  { key: "freeKicksTaken",   label: "Cobranças de falta",     kind: "int" },
  { key: "cornersTaken",     label: "Escanteios",             kind: "int" },
  { key: "interceptions",    label: "Interceptações",         kind: "int" },
  { key: "minutesPlayed",    label: "Tempo em campo",         kind: "int" },
  { key: "touches",          label: "Toques",                 kind: "int" },
  { key: "distanceDribbled", label: "Distância de drible",    kind: "decimal" },
  { key: "averageSpeed",     label: "Velocidade média",       kind: "decimal" },
  { key: "tackles",          label: "Desarmes (certos)",      kind: "pair" },
  { key: "clearances",       label: "Afastamentos",           kind: "int" },
];

const KEEPER_ROWS: { key: string; label: string; kind: "pair" | "int" }[] = [
  { key: "shotsFaced", label: "Chutes sofridos (a gol)", kind: "pair" },
  { key: "saves",      label: "Defesas",                 kind: "int" },
];

function rowGuide(): string {
  const outfield = OUTFIELD_ROWS.map((r, i) => {
    const hint =
      r.kind === "pair" ? ' — printed as "TOTAL (SUB)", e.g. "13 (10)": return both, as {"value": 13, "sub": 10}'
      : r.kind === "decimal" ? ' — decimal, may carry a unit ("21.1 m", "10.6 km/h"): return the number only'
      : " — integer";
    return `  [${i + 1}] "${r.key}" — ${r.label}${hint}`;
  }).join("\n");

  const keeper = KEEPER_ROWS.map((r, i) => {
    const hint = r.kind === "pair" ? ' — "TOTAL (SUB)" pair' : " — integer";
    return `  [${i + 1}] "${r.key}" — ${r.label}${hint}`;
  }).join("\n");

  return `OUTFIELD ROWS ("Jogadores de campo"), in screen order:\n${outfield}\n\nGOALKEEPER ROWS ("Goleiro"):\n${keeper}`;
}

// ── Prompt ───────────────────────────────────────────────────────────────────

function buildPrompt(squadNames: string[]): string {
  const roster = squadNames.length
    ? `\nThese are the players registered in the user's squad. When a name you read clearly refers to
one of them — allowing for accents, capitals and abbreviations — return the EXACT string from this
list. Otherwise return the name as printed. Never substitute a squad name that does not match what
is actually on screen.
${squadNames.map((n) => `  - ${n}`).join("\n")}\n`
    : "";

  return `You are reading the "Registro individual de jogo" screen from Pro Evolution Soccer /
eFootball. It has two distinct parts, and they must NOT be mixed.

═ PART 1 — THE RATINGS LIST (left panel) ═
A club name sits at the top, with a page indicator such as "1/2" or "2/2" beside it. Below it, under
"Pontuação dos jogadores", every player is listed as:
    [POSITION BADGE]  PLAYER NAME   RATING
for example "GO  FABRÍCIO SANTANA  5.7", "ZC  ANDERSON CONCEIÇÃO  6.2", "VOL  BRENO  6.7".

Return every row in "ratings", in the order printed, each as:
  {"name": "...", "position": "GO", "rating": 5.7}
The position badge is the short code exactly as printed (GO, ZC, LE, LD, VOL, MAT, PTE, PTD, CA, SA,
ATA, MD, ME…). Ratings use a comma or a dot as the decimal separator: "6,2" and "6.2" are both 6.2.

Also return:
  "teamName"  — the club name at the top of that panel
  "pageLabel" — the page indicator as printed ("1/2"), or an empty string if absent

═ PART 2 — THE SELECTED PLAYER (right panel) ═
EXACTLY ONE row in the left list is highlighted — its background is darker or lighter than every
other row. The right panel shows that player's stats and nobody else's.

Return the highlighted player's name in "selectedPlayer". If you genuinely cannot tell which row is
highlighted, return an empty string for "selectedPlayer" and omit "stats" entirely. Do NOT guess:
attaching these numbers to the wrong player writes bad data that the user then has to hunt down.

Read the rows into "stats", using the keys below.
${rowGuide()}

Values printed as "TOTAL (SUB)" — "13 (10)", "0 (0)", "1 (1)" — carry two numbers: return
{"value": <total>, "sub": <in brackets>}. Every other row returns a plain number.
A dash "—" or "-" means the row does not apply (a goalkeeper row on an outfield player, or the other
way round): OMIT that key rather than returning 0.
${roster}
══ RULES ══
- Zero is a real value and very common on this screen. Never skip or round up a 0.
- Comma is a decimal separator: "21,1" → 21.1
- Strip units: "21.1 m" → 21.1, "10.6 km/h" → 10.6
- Only extract what is CLEARLY VISIBLE. Omit unreadable rows rather than guessing.
- Ignore the pitch and crowd behind the panels, the heat map ("Área de jogo"), and the button hints
  at the edges ("Voltar", "LB", "RB").
- Return ONLY a JSON object. No markdown fence, no explanation.

Output format:
{
  "teamName": "<clube no topo do painel>",
  "pageLabel": "1/2",
  "ratings": [{"name": "...", "position": "GO", "rating": 5.7}],
  "selectedPlayer": "...",
  "stats": {"passes": {"value": 13, "sub": 10}, "minutesPlayed": 90, "touches": 14}
}`;
}

// ── Parsing ──────────────────────────────────────────────────────────────────

interface RatingRow { name: string; position: string; rating: number }

export function cleanRatings(raw: unknown): RatingRow[] {
  if (!Array.isArray(raw)) return [];
  const out: RatingRow[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as { name?: unknown; position?: unknown; rating?: unknown };
    const name = String(e.name ?? "").trim();
    const rating = Number(e.rating);
    if (!name || !isFinite(rating)) continue;
    // PES ratings run 0.0–10.0; anything outside that is a misread, most often
    // a stat value picked up from the panel next door.
    if (rating < 0 || rating > 10) continue;
    out.push({ name, position: String(e.position ?? "").trim().toUpperCase(), rating });
    if (out.length >= 30) break;
  }
  return out;
}

/** "13 (10)" pairs arrive as an object; everything else as a number. */
export function cleanStats(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const known = new Set([...OUTFIELD_ROWS, ...KEEPER_ROWS].map((r) => r.key));
  const out: Record<string, number> = {};

  /**
   * Number(null), Number(undefined) and Number("") are 0, 0 and 0 — and
   * isFinite accepts all three. Reading a dash row that way would record
   * "Defesas: 0" for every outfield player on the pitch, which is not what the
   * screen said: it said the row does not apply to them.
   */
  const num = (v: unknown): number | null => {
    if (v == null) return null;
    if (typeof v === "string" && v.trim() === "") return null;
    const n = Number(v);
    return isFinite(n) ? n : null;
  };

  for (const [key, value] of Object.entries(src)) {
    if (!known.has(key)) continue;

    if (value != null && typeof value === "object") {
      const pair = value as { value?: unknown; sub?: unknown };
      const total = num(pair.value);
      const sub = num(pair.sub);
      if (total != null) out[key] = total;
      // The bracketed half is the one that matters most of the time — passes
      // completed, shots on target, tackles won — so it is kept under its own
      // key rather than thrown away.
      if (sub != null) out[`${key}Accurate`] = sub;
      continue;
    }

    const n = num(value);
    if (n != null) out[key] = n;
  }
  return out;
}

interface ScanPesBody {
  image: string;
  mimeType?: string;
  squadNames?: string[];
}

router.post("/scan-pes-performance", async (req, res) => {
  const { image, mimeType = "image/jpeg", squadNames = [] } = req.body as ScanPesBody;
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
      res.status(422).json({ error: "Could not read this screen", raw: text });
      return;
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      teamName?: string;
      pageLabel?: string;
      ratings?: unknown;
      selectedPlayer?: string;
      stats?: unknown;
    };

    const ratings = cleanRatings(parsed.ratings);
    const selectedPlayer = String(parsed.selectedPlayer ?? "").trim();

    // Stats belong to one player. Without a confident selection they belong to
    // nobody, and filing them against a guess is worse than dropping them.
    const selectionKnown = selectedPlayer.length > 0;
    const stats = selectionKnown ? cleanStats(parsed.stats) : {};

    res.json({
      provider,
      teamName: String(parsed.teamName ?? "").trim(),
      pageLabel: String(parsed.pageLabel ?? "").trim(),
      ratings,
      selectedPlayer: selectionKnown ? selectedPlayer : null,
      stats,
      ...(selectionKnown ? {} : { warning: "no_selection" }),
    });
  } catch (err) {
    console.error("[scanPes] failed:", err);
    res.status(500).json({ error: "Erro ao ler a tela", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
