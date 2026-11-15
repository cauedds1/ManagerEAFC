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

export function buildPrompt(squadNames: string[]): string {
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

Three kinds of icon appear: a FOOTBALL, a TRIANGLE and a CARD. Work out what a football or a
triangle means by WHERE it sits, not by what colour it looks — colour is unreliable over a bright
pitch, and the structure is not. A card is the exception: its colour IS its meaning.

GROUPS — every minute circle starts a NEW group of rows. Number the circles from the top, 1, 2,
3…, and give each event the number of the circle it belongs to ("group"). The same minute CAN appear
in two different circles: a goal and a substitution in the same minute are drawn under two separate
circles, one beneath the other. They are two groups.
Everything below is decided INSIDE a group. A triangle under a different circle is never the
assist of a football in another one, even at the same minute and even if it is the very next row.

STEP 1 — find the footballs. A football marks a GOAL and the name beside it is the scorer.
         type: "goal"
         COUNT THEM AGAINST THE SCOREBOARD: if it says 2 for the left club there are two footballs on
         the left. Do not stop at "Intervalo" / "Half time" — that is a divider, not the end, and the
         events continue below it. Look for the second one before you answer.

STEP 2 — read each triangle by its surroundings:

  (a) A triangle on the line DIRECTLY BELOW a football, in the SAME GROUP (same circle), same side
      → ASSIST on that goal.                                        type: "assist"
      One goal takes at most one assist. A goal with nothing under it in its own circle has NO
      assist, and that is common.

  (b) TWO triangles together in the same group and side, with NO football in that group
      → a SUBSTITUTION. The one pointing UP is the player coming on, the one
        pointing DOWN is the player going off. Colour confirms this when it is
        readable (green up, red down), but DIRECTION decides.
                                            types: "subOn" and "subOff"

A worked example of one real screen, left club (the right club had no events):

    circle 1 — 25'   ⚽ YTALO          ▲(blue) IAGO DIAS       → goal YTALO + assist IAGO DIAS
    "Intervalo"                                                → a divider; return nothing for it
    circle 2 — 77'   ⚽ KEKÉ                                   → goal KEKÉ, NO assist
    circle 3 — 77'   ▲(green) ERICK CRISPIM  ▼(red) GABRIEL TERRA
                                                               → substitution: ERICK on, GABRIEL off
    scoreboard 2 – 0                                           → both footballs found, as it must be

Circle 3 sits directly under circle 2 and shows the same minute. Its triangles are a substitution —
they are NOT the assist of KEKÉ's goal, because they belong to a different circle.

That is the whole grammar. A goal is followed by its assist; a substitution is a pair on its own.
A lone triangle beside a goal is an assist, never half a substitution, and a pair of triangles with
no goal is a substitution, never two assists.

STEP 3 — a CARD is a small upright RECTANGLE beside a name. It is not a triangle and not a ball.
         A yellow rectangle                                        → type "yellow"
         A red rectangle                                           → type "red"
         A rectangle half yellow and half red, or a second yellow
         shown for a player who already has one                    → type "secondYellow"
         A card never changes what a triangle or a football means, and it is its own row. Most
         matches have no cards at all: if you cannot clearly see a rectangle, return none. Do NOT
         invent one.

If a triangle genuinely fits neither shape — a single one with no goal above it and no partner
beside it — return type "unknown" with the name. Guessing between an assist and a substitution is
the worst available answer: it loses the assist AND invents a change that never happened.

Return every event in "events", top to bottom, as:
  {"group": 1, "minute": "<minuto>", "side": "home", "type": "goal", "player": "<nome como impresso>"}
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
    {"group": 1, "minute": "15", "side": "home", "type": "goal", "player": "<scorer>"},
    {"group": 1, "minute": "15", "side": "home", "type": "assist", "player": "<assister>"},
    {"group": 4, "minute": "33", "side": "home", "type": "yellow", "player": "<booked player>"}
  ]
}`;
}

// ── Parsing ──────────────────────────────────────────────────────────────────

export type EventType = "goal" | "assist" | "subOn" | "subOff" | "yellow" | "secondYellow" | "red" | "unknown";
export type EventSide = "home" | "away";

export interface MatchEvent {
  minute: string;
  side: EventSide;
  type: EventType;
  player: string;
  /**
   * Which minute circle it sits under, counted from the top. Optional: a reader
   * that does not report it falls back to pairing by minute and side.
   *
   * Two circles can show the same minute — a goal and a substitution in the same
   * minute are drawn one under the other — and minute-and-side alone cannot tell
   * those apart, which is how a substitution gets read as a goal's assist.
   */
  group?: number;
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

const TYPES = new Set<EventType>(["goal", "assist", "subOn", "subOff", "yellow", "secondYellow", "red", "unknown"]);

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
    const g = Number(e.group);
    out.push({
      minute,
      side: e.side === "away" ? "away" : "home",
      type,
      player,
      ...(Number.isInteger(g) && g > 0 ? { group: g } : {}),
    });
    if (out.length >= 40) break;
  }
  return out;
}

/**
 * What makes two events "together": the same side, the same minute AND — when
 * the reader reported it — the same circle. See `MatchEvent.group`.
 */
function pairKey(e: MatchEvent): string {
  return `${e.side}|${e.minute}|${e.group ?? ""}`;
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
  const key = pairKey;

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

  const key = pairKey;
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

export interface CardEvent {
  minute: string;
  side: EventSide;
  player: string;
  kind: "yellow" | "secondYellow" | "red";
}

/**
 * The cards, with a second yellow told from a first.
 *
 * A reader that returns two "yellow" rows for the same player has described a
 * second yellow — which is a sending-off, and the match record keeps it as one
 * (second yellow, and the red it brings). Counted here, in the order printed,
 * rather than trusting the reader to have named it: the same name twice is the
 * structure, and the structure is more reliable than the label.
 */
export function pairCards(events: MatchEvent[]): CardEvent[] {
  const yellows = new Map<string, number>();
  const out: CardEvent[] = [];
  for (const e of events) {
    if (e.type !== "yellow" && e.type !== "secondYellow" && e.type !== "red") continue;
    const who = `${e.side}|${norm(e.player)}`;
    let kind: CardEvent["kind"] = e.type;
    if (e.type === "yellow") {
      const seen = yellows.get(who) ?? 0;
      yellows.set(who, seen + 1);
      if (seen >= 1) kind = "secondYellow";
    } else if (e.type === "secondYellow") {
      yellows.set(who, Math.max(2, (yellows.get(who) ?? 0) + 1));
    }
    out.push({ minute: e.minute, side: e.side, player: e.player, kind });
  }
  return out;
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
    const k = pairKey(e);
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

// ── The scoreboard as referee ────────────────────────────────────────────────

export type VisionFn = (
  base64Image: string, mimeType: string, prompt: string,
) => Promise<{ text: string; provider: string }>;

/** Goals the scoreboard says a side scored that the list does not account for. */
export function missingGoals(
  goals: GoalWithAssist[], homeScore: number | null, awayScore: number | null,
): { side: EventSide; missing: number; found: number }[] {
  if (homeScore == null || awayScore == null) return [];
  const out: { side: EventSide; missing: number; found: number }[] = [];
  for (const [side, score] of [["home", homeScore], ["away", awayScore]] as const) {
    const found = goals.filter((g) => g.side === side).length;
    if (found < score) out.push({ side, missing: score - found, found });
  }
  return out;
}

/**
 * A second, narrower look, asked only when the first came up short.
 *
 * The scoreboard is two large digits and is almost always right; a goal is one
 * row of small text among many, and a reader can drop one — by stopping at the
 * half-time divider, or by reading it as something else. When the list holds
 * fewer goals than the scoreboard says, the disagreement is a question the
 * reader can answer better the second time, because this time it is told
 * exactly what to look for.
 *
 * It is told, as plainly, that finding nothing is an acceptable answer. A
 * reader asked to find a goal that is not there will find one, and an invented
 * scorer filed as fact is worse than a missing one the user is warned about.
 */
export function buildRecountPrompt(
  side: EventSide, club: string, missing: number, already: GoalWithAssist[],
): string {
  const col = side === "home" ? "LEFT" : "RIGHT";
  const have = already.length
    ? already.map((g) => `${g.scorer} (${g.minute}')`).join(", ")
    : "none";
  return `This is the post-match "Eventos da partida" timeline from Pro Evolution Soccer / eFootball.

The scoreboard says the ${col} club${club ? ` (${club})` : ""} scored ${already.length + missing}, but only
${already.length} goal(s) were found so far on that side: ${have}.
Find the ${missing} missing goal(s) for the ${col} club ONLY.

A goal is a FOOTBALL icon beside a name, under a minute circle, in the ${col} column. The events keep
going BELOW a divider such as "Intervalo" or "Half time" — look there too. A triangle is never a goal.
Two circles can show the same minute (for example a goal, then a substitution under its own circle).

Return ONLY a JSON object, no markdown fence:
{"goals": [{"group": 2, "minute": "77", "player": "<name as printed>"}]}

If you cannot clearly see another football in the ${col} column, return {"goals": []}. Do NOT invent
one to make the numbers agree.`;
}

export function parseRecount(text: string, side: EventSide): MatchEvent[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[0]) as { goals?: unknown };
    return cleanEvents(
      (Array.isArray(parsed.goals) ? parsed.goals : []).map((g) => ({ ...(g as object), side, type: "goal" })),
    );
  } catch {
    return [];
  }
}

/** "77" → 77, "90+1" → 91: stoppage time counts as minutes after the 90th. */
export function minuteValue(m: string): number {
  const parts = String(m ?? "").match(/\d+/g);
  if (!parts) return NaN;
  return parts.length > 1 ? Number(parts[0]) + Number(parts[1]) : Number(parts[0]);
}

/**
 * Why a goal cannot be what it claims to be, from the rest of the timeline.
 *
 * A player cannot score before he comes on, nor after he goes off, and he is
 * not the scorer of the goal he is credited with assisting. A name that shows
 * up as a substitute at the very minute it is offered as a scorer is the
 * signature of a substitution row read as a goal: the football icon and the
 * triangles are drawn one beneath the other, and the second look is told to
 * find a goal, which makes it look for one.
 *
 * Returns the reason in words, or null when nothing contradicts it.
 */
export function goalContradiction(others: MatchEvent[], goal: MatchEvent): string | null {
  const when = minuteValue(goal.minute);
  for (const e of others) {
    if (e === goal || e.side !== goal.side || norm(e.player) !== norm(goal.player)) continue;
    const at = minuteValue(e.minute);
    if (e.type === "subOn" && Number.isFinite(when) && Number.isFinite(at) && when <= at) {
      return `aparece entrando em campo aos ${e.minute}'`;
    }
    if (e.type === "subOff" && Number.isFinite(when) && Number.isFinite(at) && when >= at) {
      return `aparece saindo de campo aos ${e.minute}'`;
    }
    if (e.type === "assist" && e.minute === goal.minute) {
      return `aparece como autor da assistência no mesmo minuto`;
    }
  }
  return null;
}

const norm = (v: string) => v.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Takes only what is NEW, and only as many as are missing.
 *
 * A goal already on the list (same minute, same player) is the first reading
 * being repeated, not a find. And the count is capped at what the scoreboard
 * says is missing: a second look that returns three goals for a gap of one has
 * told us it is guessing.
 */
export function mergeRecount(
  events: MatchEvent[], extra: MatchEvent[], missing: number,
): { events: MatchEvent[]; added: MatchEvent[]; rejected: { event: MatchEvent; reason: string }[] } {
  const have = new Set(events.filter((e) => e.type === "goal").map((e) => `${e.minute}|${norm(e.player)}`));
  const added: MatchEvent[] = [];
  const rejected: { event: MatchEvent; reason: string }[] = [];
  for (const e of extra) {
    if (added.length >= missing) break;
    if (have.has(`${e.minute}|${norm(e.player)}`)) continue;
    // The second look is the one place a goal can be INVENTED, so it is the one
    // place that gets checked against the rest of the timeline. A candidate the
    // football contradicts is refused, and the user is told why.
    const why = goalContradiction(events, e);
    if (why) { rejected.push({ event: e, reason: why }); continue; }
    added.push(e);
  }
  return { events: [...events, ...added], added, rejected };
}

export interface EventsReading {
  provider: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  events: MatchEvent[];
  goals: GoalWithAssist[];
  substitutions: Substitution[];
  cards: CardEvent[];
  warnings: string[];
}

const toNum = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/**
 * The whole read, with the vision call passed in so the logic around it can be
 * checked without one.
 */
export async function readEvents(
  image: string, mimeType: string, squadNames: string[], vision: VisionFn = callVision,
): Promise<EventsReading | { unreadable: string }> {
  const first = await vision(image, mimeType, buildPrompt(squadNames));
  const jsonMatch = first.text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return { unreadable: first.text };

  const parsed = JSON.parse(jsonMatch[0]) as {
    homeTeam?: string; awayTeam?: string; homeScore?: unknown; awayScore?: unknown; events?: unknown;
  };
  const homeScore = toNum(parsed.homeScore);
  const awayScore = toNum(parsed.awayScore);
  const homeTeam = String(parsed.homeTeam ?? "").trim();
  const awayTeam = String(parsed.awayTeam ?? "").trim();

  const cleaned = cleanEvents(parsed.events);
  // What the reader actually returned, before anything here touched it. When a
  // goal goes missing this is the one thing that says whether the reader never
  // saw it or something downstream lost it.
  console.info("[scanEvents] lido:", first.provider, `${homeScore}-${awayScore}`,
    JSON.stringify(cleaned.map((e) => `${e.group ?? "?"}:${e.minute}:${e.side}:${e.type}:${e.player}`)));

  let { events, repaired } = repairLoneArrows(cleaned);
  const found: string[] = [];
  const refused: string[] = [];

  // The scoreboard as referee: one narrower look per side that came up short.
  for (const gap of missingGoals(pairGoals(events), homeScore, awayScore)) {
    try {
      const club = gap.side === "home" ? homeTeam : awayTeam;
      const second = await vision(
        image, mimeType,
        buildRecountPrompt(gap.side, club, gap.missing, pairGoals(events).filter((g) => g.side === gap.side)),
      );
      const merged = mergeRecount(events, parseRecount(second.text, gap.side), gap.missing);
      events = merged.events;
      for (const a of merged.added) found.push(`${a.player} (${a.minute}')`);
      for (const r of merged.rejected) refused.push(`${r.event.player} (${r.event.minute}') ${r.reason}`);
      console.info("[scanEvents] segunda leitura:", gap.side, `faltavam ${gap.missing}`,
        `achou ${merged.added.length}`, JSON.stringify(merged.added.map((a) => `${a.minute}:${a.player}`)));
    } catch (err) {
      // The second look is a help, not a requirement: the first reading stands.
      console.warn("[scanEvents] segunda leitura falhou:", err instanceof Error ? err.message : err);
    }
  }

  // A goal in the FIRST reading that the timeline itself contradicts is not
  // dropped — which of the two rows is wrong is not knowable from here — but it
  // is named, so the user checks it before the match is filed.
  const doubtful = events
    .filter((e) => e.type === "goal")
    .map((g) => ({ g, why: goalContradiction(events, g) }))
    .filter((x): x is { g: MatchEvent; why: string } => x.why != null)
    .map(({ g, why }) => `${g.player} (${g.minute}') está como gol, mas ${why} — confira se foi gol mesmo.`);

  const goals = pairGoals(events);
  const substitutions = pairSubstitutions(events);
  const scoreProblem = checkScore(goals, homeScore, awayScore);
  const unreadable = events.filter((e) => e.type === "unknown");

  return {
    provider: first.provider,
    homeTeam, awayTeam, homeScore, awayScore,
    events, goals, substitutions, cards: pairCards(events),
    warnings: [
      ...repaired,
      ...found.map((f) => `Gol de ${f} achado numa segunda leitura — confira.`),
      ...refused.map((r) => `Um possível gol foi descartado: ${r}.`),
      ...doubtful,
      ...(scoreProblem ? [scoreProblem] : []),
      ...(unreadable.length
        ? [`${unreadable.length} evento(s) com ícone ilegível: ${unreadable.map((e) => e.player).join(", ")}`]
        : []),
    ],
  };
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
    const result = await readEvents(
      image, mimeType, Array.isArray(squadNames) ? squadNames.slice(0, 40) : [],
    );
    if ("unreadable" in result) {
      res.status(422).json({ error: "Could not read the timeline", raw: result.unreadable });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error("[scanEvents] failed:", err);
    res.status(500).json({ error: "Erro ao ler os eventos", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
