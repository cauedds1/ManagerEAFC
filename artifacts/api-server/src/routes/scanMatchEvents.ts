import { Router } from "express";
import OpenAI from "openai";

/**
 * Reads the post-match "Eventos da partida" timeline.
 *
 * This is the screen that saves the most typing. One capture gives the final
 * score, every goal with its scorer and minute, every assist, and every
 * substitution as an on/off pair — the parts of a match record a user would
 * otherwise enter by hand, one field at a time.
 *
 * The whole screen turns on telling four icons apart, and one pair of them is
 * genuinely easy to confuse: the assist marker is a triangle, and so are both
 * halves of a substitution. Reading an assist as a substitution invents a
 * change that never happened and loses the assist, so the prompt separates
 * them by colour, by direction, and by the company they keep — an assist sits
 * directly under a goal in the same minute, a substitution comes as a pair.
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
    max_tokens: 1536,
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
    config: { maxOutputTokens: 1536 },
  });
  return response.text ?? "";
}

async function tryGeminiReplit(base64Image: string, mimeType: string, prompt: string): Promise<string> {
  const { ai } = await import("@workspace/integrations-gemini-ai");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64Image } }, { text: prompt }] }],
    config: { maxOutputTokens: 1536 },
  });
  return response.text ?? "";
}

async function callVision(base64Image: string, mimeType: string, prompt: string): Promise<{ text: string; provider: string }> {
  if (process.env.OPENAI_API_KEY) {
    try { return { text: await tryGPT41(base64Image, mimeType, prompt), provider: "gpt-4.1" }; }
    catch (err) { console.warn("[scanEvents] GPT-4.1 failed:", err instanceof Error ? err.message : err); }
  }
  if (process.env.GEMINI_API_KEY) {
    try { return { text: await tryGeminiOwnKey(base64Image, mimeType, prompt), provider: "gemini-2.5-pro" }; }
    catch (err) {
      if (isSoftGeminiError(err)) console.warn("[scanEvents] Own Gemini failed (soft):", err instanceof Error ? err.message : err);
      else throw err;
    }
  }
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try { return { text: await tryGeminiReplit(base64Image, mimeType, prompt), provider: "gemini-replit" }; }
    catch (err) { console.warn("[scanEvents] Replit Gemini failed:", err instanceof Error ? err.message : err); }
  }
  throw new Error("Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.");
}

// ── Prompt ───────────────────────────────────────────────────────────────────

function buildPrompt(squadNames: string[]): string {
  const roster = squadNames.length
    ? `\n═ SQUAD LIST ═
When a name clearly refers to one of these, return the EXACT string from the list; otherwise return
it as printed. Never substitute a squad name that does not match what you can actually read.
${squadNames.map((n) => `  - ${n}`).join("\n")}\n`
    : "";

  return `You are reading the post-match "Eventos da partida" timeline from Pro Evolution Soccer /
eFootball. A scoreline sits at the top with a crest and club name on each side, and below it a
vertical column of minute markers with events branching left and right.

═ SCORE ═
"homeTeam" / "awayTeam"   — the club on the LEFT, then the club on the RIGHT.
"homeScore" / "awayScore" — the big number under each crest, left first.

═ EVENTS ═
Each minute marker (a circle such as "15'", "62'", "90+1'") carries one or more events. An event
printed to the LEFT of the column belongs to the LEFT club; to the RIGHT, the RIGHT club. This is
the only thing that says whose event it is.

Only two icon shapes appear: a FOOTBALL and a TRIANGLE. Work out what each one means by WHERE it
sits, not by what colour it looks — colour is unreliable over a bright pitch, and the structure is
not.

STEP 1 — find the footballs. A football marks a GOAL and the name beside it is the scorer.
         type: "goal"

STEP 2 — read each triangle by its surroundings:

  (a) A triangle on the line DIRECTLY BELOW a football, same minute, same side
      → ASSIST on that goal.                                        type: "assist"
      One goal takes at most one assist.

  (b) TWO triangles together at the same minute and side, with NO football
      → a SUBSTITUTION. The one pointing UP is the player coming on, the one
        pointing DOWN is the player going off. Colour confirms this when it is
        readable (green up, red down), but DIRECTION decides.
                                            types: "subOn" and "subOff"

That is the whole grammar. A goal is followed by its assist; a substitution is a pair on its own.
A lone triangle beside a goal is an assist, never half a substitution, and a pair of triangles with
no goal is a substitution, never two assists.

If a triangle genuinely fits neither shape — a single one with no goal above it and no partner
beside it — return type "unknown" with the name. Guessing between an assist and a substitution is
the worst available answer: it loses the assist AND invents a change that never happened.

Return every event in "events", top to bottom, as:
  {"minute": "<minuto>", "side": "home", "type": "goal", "player": "<nome como impresso>"}
"minute" is the text in the circle WITHOUT the apostrophe, keeping stoppage time as printed:
"15" stays "15", "90+1" stays "90+1".
"side" is "home" for the left column, "away" for the right.

Markers that are not events — "Intervalo", "Half time", "Fim de jogo", "Início" — are NOT returned.
${roster}
══ RULES ══
- Only return events that are CLEARLY VISIBLE. Omit anything unreadable rather than guessing.
- Read names as printed, including accents.
- Ignore the buttons at the bottom ("Destaques", "Registro individual de jogo", "Jogar novamente",
  "Selecionar time", "Menu Principal") and the hints ("Trocar/Ocultar", "Confirmar").
- Return ONLY a JSON object. No markdown fence, no explanation.

Output:
{
  "homeTeam": "<clube da esquerda>", "awayTeam": "<clube da direita>",
  "homeScore": 2, "awayScore": 1,
  "events": [
    {"minute": "15", "side": "home", "type": "goal", "player": "<scorer>"},
    {"minute": "15", "side": "home", "type": "assist", "player": "<assister>"}
  ]
}`;
}

// ── Parsing ──────────────────────────────────────────────────────────────────

export type EventType = "goal" | "assist" | "subOn" | "subOff" | "unknown";
export type EventSide = "home" | "away";

export interface MatchEvent {
  minute: string;
  side: EventSide;
  type: EventType;
  player: string;
}

export interface GoalWithAssist {
  minute: string;
  side: EventSide;
  scorer: string;
  assist: string | null;
}

export interface Substitution {
  minute: string;
  side: EventSide;
  on: string | null;
  off: string | null;
}

const TYPES = new Set<EventType>(["goal", "assist", "subOn", "subOff", "unknown"]);

export function cleanEvents(raw: unknown): MatchEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: MatchEvent[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const player = String(e.player ?? "").trim();
    // The minute is kept as text so stoppage time survives: "90+1" is a real
    // minute on this screen and collapsing it to 90 or 91 loses which.
    const minute = String(e.minute ?? "").trim().replace(/'/g, "");
    const type = String(e.type ?? "") as EventType;
    if (!player || !minute || !TYPES.has(type)) continue;
    out.push({
      minute,
      side: e.side === "away" ? "away" : "home",
      type,
      player,
    });
    if (out.length >= 40) break;
  }
  return out;
}

/**
 * Applies the screen's own grammar to triangles the reader classified wrongly.
 *
 * A substitution is a PAIR by definition — someone on, someone off. So a lone
 * arrow with no partner, sitting at the same minute and side as a goal that
 * has no assist, is not half a substitution: it is the assist, read as the
 * wrong kind of triangle. The same holds for an arrow the reader could not
 * classify at all.
 *
 * This is not guessing. The structure says what it is, and the structure is
 * more reliable than the colour, which is what the reader was judging — a
 * translucent icon over a bright pitch is exactly the thing a vision model
 * gets wrong. Every reclassification is reported so the user can see it
 * happened rather than finding a changed record later.
 */
export function repairLoneArrows(events: MatchEvent[]): { events: MatchEvent[]; repaired: string[] } {
  const key = (e: MatchEvent) => `${e.side}|${e.minute}`;

  const goalsAt = new Map<string, number>();
  const assistsAt = new Map<string, number>();
  const onAt = new Map<string, number>();
  const offAt = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

  for (const e of events) {
    const k = key(e);
    if (e.type === "goal") bump(goalsAt, k);
    else if (e.type === "assist") bump(assistsAt, k);
    else if (e.type === "subOn") bump(onAt, k);
    else if (e.type === "subOff") bump(offAt, k);
  }

  const repaired: string[] = [];
  const out = events.map((e) => {
    if (e.type !== "subOn" && e.type !== "subOff" && e.type !== "unknown") return e;

    const k = key(e);
    const on = onAt.get(k) ?? 0;
    const off = offAt.get(k) ?? 0;
    // A matched pair is a real substitution; leave it alone.
    if (e.type !== "unknown" && on > 0 && off > 0) return e;

    const goals = goalsAt.get(k) ?? 0;
    const assists = assistsAt.get(k) ?? 0;
    if (goals === 0 || assists >= goals) return e;

    bump(assistsAt, k);
    if (e.type === "subOn") onAt.set(k, on - 1);
    if (e.type === "subOff") offAt.set(k, off - 1);
    repaired.push(`${e.player} (${e.minute}') lido como ${e.type}, corrigido para assistência — seta sozinha ao lado de um gol`);
    return { ...e, type: "assist" as EventType };
  });

  return { events: out, repaired };
}

/**
 * Pairs each goal with the assist printed under it.
 *
 * An assist belongs to the goal above it in the same minute and on the same
 * side — that adjacency is what the screen uses to express it, and there is no
 * other link between the two names. Two goals in one minute for one side would
 * be ambiguous, so the assists are handed out in printed order rather than
 * attached to whichever goal is nearest.
 */
export function pairGoals(events: MatchEvent[]): GoalWithAssist[] {
  const goals: GoalWithAssist[] = [];
  const pending = new Map<string, string[]>();

  const key = (e: MatchEvent) => `${e.side}|${e.minute}`;
  for (const e of events) {
    if (e.type !== "assist") continue;
    const list = pending.get(key(e)) ?? [];
    list.push(e.player);
    pending.set(key(e), list);
  }

  for (const e of events) {
    if (e.type !== "goal") continue;
    const list = pending.get(key(e)) ?? [];
    goals.push({
      minute: e.minute,
      side: e.side,
      scorer: e.player,
      assist: list.shift() ?? null,
    });
    pending.set(key(e), list);
  }
  return goals;
}

/**
 * Pairs each substitution's two halves.
 *
 * A change is one event printed as two lines, so an unmatched half is reported
 * with the missing side null rather than dropped: a player who came on with no
 * record of who went off is still a fact worth keeping.
 */
export function pairSubstitutions(events: MatchEvent[]): Substitution[] {
  const subs: Substitution[] = [];
  const byKey = new Map<string, { on: string[]; off: string[] }>();

  for (const e of events) {
    if (e.type !== "subOn" && e.type !== "subOff") continue;
    const k = `${e.side}|${e.minute}`;
    const slot = byKey.get(k) ?? { on: [], off: [] };
    (e.type === "subOn" ? slot.on : slot.off).push(e.player);
    byKey.set(k, slot);
  }

  for (const [k, slot] of byKey) {
    const [side, minute] = k.split("|");
    const count = Math.max(slot.on.length, slot.off.length);
    for (let i = 0; i < count; i++) {
      subs.push({
        minute,
        side: side === "away" ? "away" : "home",
        on: slot.on[i] ?? null,
        off: slot.off[i] ?? null,
      });
    }
  }
  return subs;
}

/**
 * Checks the events against the scoreline.
 *
 * The screen states the score twice over — once as a number, once as a list of
 * goals — so disagreement means something was misread, and which is not
 * knowable from here. Reporting it lets the user look; silently trusting
 * either one files a match with the wrong scorers or the wrong score.
 */
export function checkScore(
  goals: GoalWithAssist[],
  homeScore: number | null,
  awayScore: number | null,
): string | null {
  if (homeScore == null || awayScore == null) return null;
  const home = goals.filter((g) => g.side === "home").length;
  const away = goals.filter((g) => g.side === "away").length;
  if (home === homeScore && away === awayScore) return null;
  return `placar ${homeScore}x${awayScore} não bate com os gols na linha do tempo (${home}x${away}) — pode haver gol contra, pênaltis ou evento cortado`;
}

interface ScanEventsBody {
  image: string;
  mimeType?: string;
  squadNames?: string[];
}

router.post("/scan-match-events", async (req, res) => {
  const { image, mimeType = "image/jpeg", squadNames = [] } = req.body as ScanEventsBody;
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
      res.status(422).json({ error: "Could not read the timeline", raw: text });
      return;
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      homeTeam?: string; awayTeam?: string;
      homeScore?: unknown; awayScore?: unknown;
      events?: unknown;
    };

    const num = (v: unknown): number | null => {
      if (v == null) return null;
      const n = Number(v);
      return isFinite(n) && n >= 0 ? Math.round(n) : null;
    };

    const { events, repaired } = repairLoneArrows(cleanEvents(parsed.events));
    const goals = pairGoals(events);
    const substitutions = pairSubstitutions(events);
    const homeScore = num(parsed.homeScore);
    const awayScore = num(parsed.awayScore);
    const scoreProblem = checkScore(goals, homeScore, awayScore);
    const unreadable = events.filter((e) => e.type === "unknown");

    res.json({
      provider,
      homeTeam: String(parsed.homeTeam ?? "").trim(),
      awayTeam: String(parsed.awayTeam ?? "").trim(),
      homeScore,
      awayScore,
      events,
      goals,
      substitutions,
      warnings: [
        ...repaired,
        ...(scoreProblem ? [scoreProblem] : []),
        ...(unreadable.length
          ? [`${unreadable.length} evento(s) com ícone ilegível: ${unreadable.map((e) => e.player).join(", ")}`]
          : []),
      ],
    });
  } catch (err) {
    console.error("[scanEvents] failed:", err);
    res.status(500).json({ error: "Erro ao ler os eventos", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
