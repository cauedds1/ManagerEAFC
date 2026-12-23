import { Router } from "express";
import { callVision } from "./scanPesPerformance";
import { cleanGamePlan, cleanRatingsList } from "../lib/pesLineups";

/**
 * Two PES screens that, together, give both line-ups with every name in full.
 *
 * "Plano de jogo" (pre-match): each side's pitch, with the formation, the
 * eleven where they stand, each one's position badge and overall, and the
 * bench as a list beside it. Names on the pitch are often cut short
 * ("Alexand", "Guillerm"), because the badge sits over them.
 *
 * "Pontuação dos jogadores" (full time): everyone who played, both sides,
 * with shirt number and name in full. It is what completes the cut names.
 */

const router = Router();

function gamePlanPrompt(squadNames: string[]): string {
  const roster = squadNames.length
    ? `\nThe user's own squad, for spelling only. When a name you read clearly IS one of these (allowing for
accents, capitals, and a name cut short on screen), return the EXACT string from this list. Never use a
squad name that does not match what is on screen.
${squadNames.map((n) => `  - ${n}`).join("\n")}\n`
    : "";
  return `You are reading the "Plano de jogo" (game plan) screen from Pro Evolution Soccer / eFootball.
The screen is split into two halves: the HOME team on the left, the AWAY team on the right. Each half has:
  - at the top: the club name in large letters and the coach's name under it;
  - a PITCH drawing with the eleven starters. Each starter has a coloured position badge (GO, ZC, LE,
    LD, VOL, MLG, MLE, MLD, MAT, PTE, PTD, SA, CA), the overall number next to the badge, and the name
    under it. A small "C" box marks the captain. The formation is printed at the bottom-left corner of
    the pitch, e.g. "4-2-1-3";
  - beside the pitch, a LIST: these are the SUBSTITUTES (bench), each as
    [POSITION BADGE] NAME OVERALL.

For every starter return:
  "name"     — as printed (it may be cut short — return what is visible, do not invent the rest)
  "position" — the badge code exactly as printed
  "overall"  — the number beside the badge (an integer, usually 40–99)
  "x", "y"   — where the player stands ON THAT PITCH, as fractions from 0 to 1: x from the left edge of
               the pitch drawing to the right edge, y from the TOP of the pitch (the end the team
               attacks) to the BOTTOM (its own goal). The goalkeeper has y close to 1.
  "captain"  — true only for the player with the "C" box
For every bench player return "name", "position", "overall".

NAMES COME ONLY FROM THE SCREEN. This is a game with edited squads: who plays for a club here is not who
plays for it in real life. Never write a footballer's name because you know he plays for that club, and
never "correct" a printed name into a better-known player with a similar first name. A name you cannot
read: return the letters you can see, or "" — never a guess.

Ignore the buttons at the bottom, the team strength badge on the pitch corner (e.g. "64") and the
background. Return ONLY a JSON object, no markdown, compact (one player per line, no extra spaces):
{
  "home": {"team": "...", "coach": "...", "formation": "4-2-1-3",
           "starters": [{"name": "...", "position": "CA", "overall": 77, "x": 0.5, "y": 0.15, "captain": false}],
           "bench": [{"name": "...", "position": "GO", "overall": 73}]},
  "away": { ...same shape... }
}
${roster}`;
}

function ratingsPrompt(): string {
  return `You are reading the "Pontuação dos jogadores" (player ratings) panel from the Pro Evolution Soccer /
eFootball full-time screen ("Fim de jogo"). At the top: the home club (left), the score, the away club
(right). Below, two columns of players: HOME on the left, AWAY on the right. Each row is
    SHIRT NUMBER   PLAYER NAME   RATING
for example "28  Vitinho  8.0". A gold medal reading "MVP" next to one rating marks the man of the match:
add "mvp": true to that row only, and put the name in the top-level "mvp". When no medal is visible
(its row may be scrolled out of view), "mvp" is "" and no row is marked. Never infer it from the ratings.

Return every visible row of each column, in order, as {"number": 28, "name": "Vitinho", "rating": 8.0}.
Ratings use a dot or a comma: "6,6" is 6.6. Also return the two club names and the score.
The list may be scrolled: return only what is visible. Ignore the buttons under the panel.
Return ONLY a JSON object, no markdown:
{"homeTeam": "...", "awayTeam": "...", "homeScore": 1, "awayScore": 6, "mvp": "...",
 "home": [{"number": 1, "name": "...", "rating": 4.6}], "away": [{"number": 1, "name": "...", "rating": 5.0, "mvp": true}]}`;
}

function parseJson(text: string): Record<string, unknown> | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as Record<string, unknown>; } catch { return null; }
}

router.post("/scan-pes-game-plan", async (req, res) => {
  const { image, mimeType = "image/jpeg", squadNames = [] } = req.body as { image?: string; mimeType?: string; squadNames?: string[] };
  if (!image) { res.status(400).json({ error: "image is required" }); return; }
  try {
    const { text, provider } = await callVision(image, mimeType, gamePlanPrompt(Array.isArray(squadNames) ? squadNames.slice(0, 40) : []), 6000);
    const parsed = parseJson(text);
    const plan = parsed ? cleanGamePlan(parsed) : null;
    if (!plan) { res.status(422).json({ error: "Could not read this screen", raw: text }); return; }
    res.json({ provider, ...plan });
  } catch (err) {
    console.error("[scanPesGamePlan] failed:", err);
    res.status(500).json({ error: "Erro ao ler a tela", details: err instanceof Error ? err.message : String(err) });
  }
});

router.post("/scan-pes-ratings", async (req, res) => {
  const { image, mimeType = "image/jpeg" } = req.body as { image?: string; mimeType?: string };
  if (!image) { res.status(400).json({ error: "image is required" }); return; }
  try {
    const { text, provider } = await callVision(image, mimeType, ratingsPrompt(), 4000);
    const parsed = parseJson(text);
    const list = parsed ? cleanRatingsList(parsed) : null;
    if (!list) { res.status(422).json({ error: "Could not read this screen", raw: text }); return; }
    res.json({ provider, ...list });
  } catch (err) {
    console.error("[scanPesRatings] failed:", err);
    res.status(500).json({ error: "Erro ao ler a tela", details: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
