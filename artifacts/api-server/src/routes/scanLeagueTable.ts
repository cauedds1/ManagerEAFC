import { Router } from "express";
import OpenAI from "openai";

/**
 * Reads the league table screen.
 *
 * Two properties of this screen shape the whole design.
 *
 * It scrolls. A capture shows a window onto the table — the reference shot
 * starts at 9th and ends at 24th — so a reader that returned "the table" would
 * be handing the caller two thirds of one. Every response says which slice it
 * saw, and whether the top and bottom are cut off, so the client merges by
 * position instead of replacing. Replacing a 24-row table with a 16-row
 * capture is the same mistake that lost a user's news feed, in a new place.
 *
 * And it marks the user's own club with a controller icon, which is a far
 * better signal than matching a name the user typed months ago against
 * whatever the game prints.
 *
 * The rows also check themselves: points must equal 3·wins + draws, and goal
 * difference must equal scored minus conceded. Both hold on every row of the
 * reference screen, so a row that fails one was misread, and saying so is more
 * use than quietly storing a wrong number.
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

async function tryGPT41(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");
  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4.1",
    max_tokens: 2048,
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
    config: { maxOutputTokens: 2048 },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 2048 },
  });
  return response.text ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try { return { text: await tryGPT41(base64Image, mimeType, prompt), provider: "gpt-4.1" }; }
    catch (err) { console.warn("[scanTable] GPT-4.1 failed:", err instanceof Error ? err.message : err); }
  }
  if (process.env.GEMINI_API_KEY) {
    try { return { text: await tryGeminiOwnKey(base64Image, mimeType, prompt), provider: "gemini-2.5-pro" }; }
    catch (err) {
      if (isSoftGeminiError(err)) console.warn("[scanTable] Own Gemini failed (soft):", err instanceof Error ? err.message : err);
      else throw err;
    }
  }
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try { return { text: await tryGeminiReplit(base64Image, mimeType, prompt), provider: "gemini-replit" }; }
    catch (err) { console.warn("[scanTable] Replit Gemini failed:", err instanceof Error ? err.message : err); }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// ── Prompt ───────────────────────────────────────────────────────────────────

const PROMPT = `You are reading a league table ("Classificação" / "Standings" / "Tabla") from a
football video game. Each row is one club's record in that competition.

═ COMPETITION ═
"competition" — the competition name at the top of the screen, as printed ("Brasileirão Série C").
Empty string if none is visible.

═ ROWS ═
Return every row visible in "rows", top to bottom, each as:
{
  "position": 16,
  "club": "<nome do clube como impresso>",
  "points": 3,
  "wins": 1,
  "draws": 0,
  "losses": 2,
  "goalsFor": 1,
  "goalsAgainst": 5,
  "goalDiff": -4,
  "movement": "up" | "down" | "same",
  "isMine": true,
  "zone": "relegation" | "promotion" | null
}

Column headers are usually: Times (club), Pontos (points), V (wins), E (draws), D (losses),
GF (goals for), GS (goals against), SG (goal difference). In English: Pts, W, D, L, GF, GA, GD.

"movement" is the small arrow beside the position: a green arrow pointing up is "up", a red arrow
pointing down is "down", a dot or dash is "same".

⚠ "isMine" — EXACTLY ONE row usually carries a GAME CONTROLLER icon beside the club name. That icon
marks the team the player controls. Set "isMine": true on that row and false on every other. If no
row carries it, set false everywhere — never guess which club belongs to the user.

"zone" — a large coloured arrow at the FAR RIGHT of a row, outside the statistics, marks a
promotion (up, usually green) or relegation (down, usually red) place. Rows without one get null.
Do not confuse this with the small movement arrow beside the position.

═ WHAT IS CUT OFF ═
This screen scrolls, so the capture usually shows only part of the table.
"startsAtTop"  — true only if the row numbered 1 is visible.
"endsAtBottom" — true only if the last row of the table is visible (nothing is cut off below).
When unsure, answer false. Claiming a complete table that is not complete is worse than admitting a
partial one.

══ RULES ══
- Goal difference is often NEGATIVE. Keep the minus sign: "-4" is -4, not 4.
- Zero is a real value throughout this screen. Never skip or round up a 0.
- Two clubs can genuinely share a position number when level on points (21, 21, 23). Return the
  numbers exactly as printed; do NOT renumber them to be sequential.
- Read club names as printed, including accents.
- Only extract rows that are CLEARLY VISIBLE. A row half cut off at the top or bottom edge should be
  omitted rather than guessed at.
- Ignore the button hints at the bottom ("Voltar", "B").
- Return ONLY a JSON object. No markdown fence, no explanation.

Output:
{"competition": "...", "startsAtTop": false, "endsAtBottom": true, "rows": [...]}`;

// ── Parsing and self-check ───────────────────────────────────────────────────

export interface TableRow {
  position: number;
  club: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number | null;
  goalsAgainst: number | null;
  goalDiff: number | null;
  movement: "up" | "down" | "same";
  isMine: boolean;
  zone: "promotion" | "relegation" | null;
  /** Set when the row fails one of its own arithmetic checks. */
  suspect?: string;
}

function intOrNull(v: unknown): number | null {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return isFinite(n) ? Math.round(n) : null;
}

/**
 * A league row states more than it needs to, and the surplus is a free
 * integrity check: points must be 3·wins + draws, and goal difference must be
 * goalsFor − goalsAgainst. Both hold on every row of the reference screen.
 *
 * A failure is reported rather than corrected. Which of the numbers was
 * misread is not knowable from here, and silently "fixing" one would turn a
 * visible problem into an invisible one.
 */
export function checkRow(row: TableRow): string | null {
  const expectedPoints = row.wins * 3 + row.draws;
  if (row.points !== expectedPoints) {
    return `pontos ${row.points} não batem com ${row.wins}V ${row.draws}E (esperado ${expectedPoints})`;
  }
  if (row.goalsFor != null && row.goalsAgainst != null && row.goalDiff != null) {
    const expectedDiff = row.goalsFor - row.goalsAgainst;
    if (row.goalDiff !== expectedDiff) {
      return `saldo ${row.goalDiff} não bate com ${row.goalsFor}-${row.goalsAgainst} (esperado ${expectedDiff})`;
    }
  }
  return null;
}

export function cleanRows(raw: unknown): TableRow[] {
  if (!Array.isArray(raw)) return [];
  const out: TableRow[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;

    const club = String(e.club ?? "").trim();
    const position = intOrNull(e.position);
    const points = intOrNull(e.points);
    const wins = intOrNull(e.wins);
    const draws = intOrNull(e.draws);
    const losses = intOrNull(e.losses);
    // A row without a club or without its core record is not a row.
    if (!club || position == null || points == null || wins == null || draws == null || losses == null) continue;

    const movementRaw = String(e.movement ?? "same").toLowerCase();
    const zoneRaw = String(e.zone ?? "").toLowerCase();

    const row: TableRow = {
      position,
      club,
      points,
      wins,
      draws,
      losses,
      goalsFor: intOrNull(e.goalsFor),
      goalsAgainst: intOrNull(e.goalsAgainst),
      goalDiff: intOrNull(e.goalDiff),
      movement: movementRaw === "up" ? "up" : movementRaw === "down" ? "down" : "same",
      isMine: e.isMine === true,
      zone: zoneRaw === "promotion" ? "promotion" : zoneRaw === "relegation" ? "relegation" : null,
    };

    const problem = checkRow(row);
    if (problem) row.suspect = problem;
    out.push(row);
    if (out.length >= 40) break;
  }

  // The controller icon marks one club. More than one means the icon was
  // misread, and trusting any of them would file the user's position against
  // the wrong club — so the flag is dropped and the caller falls back.
  const mine = out.filter((r) => r.isMine);
  if (mine.length > 1) for (const r of out) r.isMine = false;

  return out;
}

interface ScanTableBody {
  image: string;
  mimeType?: string;
  /** Fallback for identifying the user's row when the icon is not readable. */
  myClubName?: string;
}

function norm(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

router.post("/scan-league-table", async (req, res) => {
  const { image, mimeType = "image/jpeg", myClubName = "" } = req.body as ScanTableBody;
  if (!image) {
    res.status(400).json({ error: "image is required" });
    return;
  }

  try {
    const { text, provider } = await callVision(image, mimeType, PROMPT);

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(422).json({ error: "Could not read the table", raw: text });
      return;
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      competition?: string;
      startsAtTop?: boolean;
      endsAtBottom?: boolean;
      rows?: unknown;
    };

    const rows = cleanRows(parsed.rows);

    // Name matching only steps in when the icon gave nothing. It is the weaker
    // signal: the club name in a career is whatever the user typed, while the
    // icon is the game's own statement of which team they control.
    if (!rows.some((r) => r.isMine) && myClubName.trim()) {
      const mine = norm(myClubName);
      const hit = rows.find((r) => {
        const club = norm(r.club);
        return club === mine || club.includes(mine) || mine.includes(club);
      });
      if (hit) hit.isMine = true;
    }

    const startsAtTop = parsed.startsAtTop === true;
    const endsAtBottom = parsed.endsAtBottom === true;
    const positions = rows.map((r) => r.position);

    res.json({
      provider,
      competition: String(parsed.competition ?? "").trim(),
      rows,
      myRow: rows.find((r) => r.isMine) ?? null,
      // What slice this capture covers, so the caller merges rather than
      // replaces. A 16-row capture must never overwrite a 24-row table.
      range: positions.length ? { from: Math.min(...positions), to: Math.max(...positions) } : null,
      startsAtTop,
      endsAtBottom,
      complete: startsAtTop && endsAtBottom,
      totalTeams: startsAtTop && endsAtBottom ? rows.length : null,
      suspectRows: rows.filter((r) => r.suspect).map((r) => ({ club: r.club, problem: r.suspect })),
    });
  } catch (err) {
    console.error("[scanTable] failed:", err);
    res.status(500).json({ error: "Erro ao ler a tabela", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
