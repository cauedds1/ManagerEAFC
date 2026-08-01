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
    model: "gemini-2.5-pro",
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

async function tryGPTVision(
  base64Image: string,
  mimeType: string,
  prompt: string,
  model: "gpt-4.1" | "gpt-4.1-mini" | "gpt-4.1-nano" = "gpt-4.1-nano",
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");

  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model,
    max_tokens: 1024,
    messages: [{
      role: "user",
      content: [
        {
          type: "image_url",
          image_url: {
            url: `data:${mimeType};base64,${base64Image}`,
            detail: "high",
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
  preferredModel: "gpt-4.1" | "gpt-4.1-mini" | "gpt-4.1-nano" = "gpt-4.1-nano",
): Promise<{ text: string; provider: string }> {
  // 1. OpenAI — primary model (configurable per tab)
  if (process.env.OPENAI_API_KEY) {
    try {
      const text = await tryGPTVision(base64Image, mimeType, prompt, preferredModel);
      return { text, provider: preferredModel };
    } catch (err) {
      console.warn("[scanStats] OpenAI failed, trying Gemini fallback:", err instanceof Error ? err.message : err);
    }
  }

  // 2. Own Gemini key (gemini-2.5-flash) — fallback
  if (process.env.GEMINI_API_KEY) {
    try {
      const text = await tryGeminiOwnKey(base64Image, mimeType, prompt);
      return { text, provider: "gemini-2.5-flash" };
    } catch (err) {
      if (isSoftGeminiError(err)) {
        console.warn("[scanStats] Own Gemini key failed (soft error), trying Replit Gemini:", err instanceof Error ? err.message : err);
      } else {
        throw err;
      }
    }
  }

  // 3. Replit Gemini integration (gemini-2.5-flash) — last resort
  if (process.env.AI_INTEGRATIONS_GEMINI_BASE_URL && process.env.AI_INTEGRATIONS_GEMINI_API_KEY) {
    try {
      const text = await tryGeminiReplit(base64Image, mimeType, prompt);
      return { text, provider: "gemini-replit" };
    } catch (err) {
      console.warn("[scanStats] Replit Gemini also failed:", err instanceof Error ? err.message : err);
    }
  }

  throw new Error(
    "Nenhum provedor de visão disponível. Configure OPENAI_API_KEY ou GEMINI_API_KEY.",
  );
}

// Per-tab section header as it appears in the game (PT/EN/ES/IT/DE/FR)
const TAB_HEADERS: Record<string, string> = {
  resumo:       "RESUMO (GERAL) / SUMMARY (GENERAL) / RESUMEN (GENERAL) / RIEPILOGO (GENERALE) / ZUSAMMENFASSUNG (ALLGEMEIN)",
  posse:        "POSSE (GERAL) / POSSESSION (GENERAL) / POSESIÓN (GENERAL) / POSSESSO (GENERALE) / BALLBESITZ (ALLGEMEIN)",
  finalizacoes: "FINALIZAÇÃO (GERAL) / SHOOTING (GENERAL) / REMATES (GENERAL) / TIRI (GENERALE) / TORSCHÜSSE (ALLGEMEIN)",
  passes:       "PASSES (GERAL) / PASSING (GENERAL) / PASES (GENERAL) / PASSAGGI (GENERALE) / PÄSSE (ALLGEMEIN)",
  defesa:       "DEFESA (GERAL) / DEFENDING (GENERAL) / DEFENSA (GENERAL) / DIFESA (GENERALE) / VERTEIDIGUNG (ALLGEMEIN)",
  gl:           "DEFESAS (GERAL) / GOALKEEPER (GENERAL) / PORTERO (GENERAL) / PORTIERE (GENERALE) / TORWART (ALLGEMEIN)",
};

// ── Positional row guides — each entry is [key, hint] in screen order.
// "SKIP" rows appear in the game but are not extracted.
// "HEADER" rows are section titles — skip and continue counting.
type RowEntry = { key: string; hint: string } | { skip: string } | { header: string };
const POSITIONAL_ROWS: Record<string, RowEntry[]> = {
  resumo: [
    // ⚠ RESUMO always has TWO numbers per row — take the LEFT (player) value, ignore right (team)
    { key: "goalsTotal",         hint: "Gols / Goals / Tore — integer, first row, LEFT value only" },
    { key: "assists",            hint: "Assistências / Assists / Torvorlagen" },
    { key: "shots",              hint: "Finalizações / Shots / Torschüsse" },
    { key: "shotsOnTargetPct",   hint: "Precisão nas finalizações (%) / Shot Accuracy / Schussgenauigkeit — % field" },
    { key: "passes",             hint: "Passes / Passes / Pässe" },
    { key: "passAccuracy",       hint: "Precisão nos passes (%) / Pass Accuracy / Passgenauigkeit — % field" },
    { key: "dribbles",           hint: "Dribles / Dribbles / Dribblings" },
    { key: "dribblesShortPct",   hint: "Taxa de dribles certos (%) / Dribble Success / Dribbling-Erfolgsrate — % field" },
    { key: "dividasTotal",       hint: "Divididas / Tackles / Zweikämpfe" },
    { key: "dividasTotalWonPct", hint: "Taxa de divididas ganhas (%) / Tackle Win Rate / Zweikampfquote — % field" },
    { key: "offsides",           hint: "Impedimentos / Offsides / Abseits" },
    { key: "foulsCommitted",     hint: "Faltas cometidas / Fouls Committed / Begangene Fouls" },
    { key: "ballRecoveries",     hint: "Posses de bola ganhas / Balls Won / Gewonnene Bälle" },
    { key: "ballLosses",         hint: "Perdas de posse de bola / Ball Lost / Ballverluste" },
    { key: "minutesPlayed",      hint: "Minutos jogados x média do time / Minutes Played vs team avg — label contains 'x média do time'. Take the LEFT (first) integer. E.g. '27   77' → 27. '45   68' → 45." },
    { key: "distanceDribbled",   hint: "Distância percorrida x média do time (km) / Distance Covered vs avg — label contains 'x média do time'. Take the LEFT (first) decimal. Comma = decimal point: '3,8   9,3' → 3.8. '8,8   8,7' → 8.8." },
    { skip:   "Distância corrida x média do time / Sprint Distance vs avg — NOT in field list, skip" },
  ],
  finalizacoes: [
    { key: "goalsNoPenalty",     hint: "Gols (sem pênalti) / Goals excl. Pen / Tore o. Elfm." },
    { key: "xGNoPenalty",        hint: "Gols esperados (sem pênalti) / Expected Goals excl. Pen — decimal" },
    { key: "shots",              hint: "Finalizações / Shots / Torschüsse — PARENT row total" },
    { key: "shotsOnTarget",      hint: "Certas / On Target / Aufs Tor — sub-row" },
    { key: "shotsErradas",       hint: "Erradas / Off Target / Daneben — sub-row" },
    { key: "shotsBlocked",       hint: "Bloqueadas / Blocked / Geblockt — sub-row" },
    { key: "shotsOnTargetPct",   hint: "Precisão (%) / Accuracy (%) / Genauigkeit — sub-row % field" },
    { key: "freeKickGoals",      hint: "Gols de falta / Free Kick Goals / Freistoßtore" },
    { key: "penaltyGoalsScored", hint: "Gols de pênalti / Penalty Goals / Elfmetertore" },
    { key: "shotAssists",        hint: "Assistências de finalizações / Shot Assists / Torschuss-Vorlagen" },
    { header: "TIPO DE FINALIZAÇÃO / SHOT TYPE / SCHUSSTYP — section header, skip" },
    { key: "shotTypeNormal",     hint: "Normal / Normal / Normal — shot type sub-row" },
    { key: "shotTypeColocada",   hint: "Colocada / Finesse Shot / Platzierter Schuss — sub-row" },
    { key: "shotTypeHeader",     hint: "Cabeçada / Header / Kopfball — sub-row" },
  ],
  posse: [
    { key: "possession",             hint: "Posse de bola (%) / Ball Possession / Ballbesitz — % field" },
    { key: "dribbles",               hint: "Dribles / Dribbles / Dribblings" },
    { key: "dribblesShort",          hint: "Dribles completos / Completed Dribbles / Abgeschlossene Dribblings" },
    { key: "dribblesShortPct",       hint: "Taxa de dribles certos (%) / Dribble Success / Erfolgsrate — % field" },
    { key: "distanceDribbled",       hint: "Distância percorrida (km) / Distance Covered — decimal e.g. 10,8 → 10.8" },
    { key: "tacklesLost",            hint: "Divididas perdidas / Failed Tackles / Verlorene Zweikämpfe" },
    { key: "cornersWon",             hint: "Escanteios conquistados / Corners Won / Gewonnene Ecken" },
    { key: "foulsSuffered",          hint: "Faltas sofridas / Fouls Won / Erzielte Fouls" },
    { key: "penaltiesSuffered",      hint: "Pênaltis sofridos / Penalties Won / Gewonnene Elfmeter" },
    { key: "dribbleAssists",         hint: "Assistências de dribles / Dribble Assists / Dribbling-Torvorlagen" },
    { header: "TIPO DE CONDUÇÃO / CARRY TYPE / FÜHRUNGSTYP — section header, skip" },
    { key: "conductionNormalPct",    hint: "Condução normal (%) / Normal (%) / Normal (%) — % field" },
    { key: "conductionProtectedPct", hint: "Condução com proteção (%) / Protected (%) / Mit Körperschutz — % field" },
    { key: "conductionLateralPct",   hint: "Condução lateral (%) / Lateral (%) / Lateral (%) — % field" },
    { key: "conductionAgilePct",     hint: "Condução ágil (%) / Agile (%) / Wendig (%) — % field" },
  ],
  passes: [
    { key: "assists",                     hint: "Assistências / Assists / Torvorlagen" },
    { key: "expectedAssists",             hint: "Assistências esperadas / Expected Assists — decimal" },
    { key: "preAssists",                  hint: "Pré-assistências / Pre-Assists / Vorvorlagen" },
    { key: "keyPasses",                   hint: "Passes importantes / Key Passes / Schlüsselpässe" },
    { key: "passesWithDribbles",          hint: "Superações com passes / Passes Beating a Man" },
    { key: "passes",                      hint: "Passes / Passes / Pässe — PARENT row total" },
    { key: "shortPasses",                 hint: "Certos / Accurate / Genau — sub-row under Passes" },
    { key: "interceptedPasses",           hint: "Interceptados / Intercepted / Abgefangen — sub-row" },
    { key: "passAccuracy",                hint: "Precisão no passe (%) / Pass Accuracy — sub-row % field" },
    { key: "forwardPasses",               hint: "Para impedimento / Into Offside / Ins Abseits" },
    { header: "CRUZAMENTOS / CROSSES / FLANKEN — section header, skip" },
    { key: "crossAttempts",               hint: "Tentativas de cruzamento / Cross Attempts / Flankenversuche" },
    { key: "successfulCrosses",           hint: "Cruzamentos certos / Accurate Crosses / Genaue Flanken" },
    { key: "blockedCrosses",              hint: "Cruzamentos bloqueados / Blocked Crosses / Geblockte Flanken" },
    { key: "crossAccuracyPct",            hint: "Precisão de cruzamentos (%) / Cross Accuracy — % field" },
    { header: "PASSES SOB PRESSÃO / UNDER PRESSURE / UNTER DRUCK — section header, skip" },
    { key: "passesUnderPressure",         hint: "Total de passes sob pressão / Under Pressure Passes" },
    { key: "accuratePassesUnderPressure", hint: "Passes certos sob pressão / Accurate Under Pressure" },
  ],
  defesa: [
    { key: "standingTackles",      hint: "Divididas em pé / Standing Tackles / Stehende Zweikämpfe" },
    { key: "standingTacklesWon",   hint: "Divididas em pé vencidas / Standing Tackles Won" },
    { key: "standingTackleWonPct", hint: "Taxa de divididas em pé vencidas (%) — % field" },
    { key: "slidingTackles",       hint: "Carrinhos / Sliding Tackles / Grätsche" },
    { key: "slidingTackleWonPct",  hint: "Taxa de carrinhos certos (%) — % field" },
    { key: "interceptions",        hint: "Interceptações / Interceptions / Abfangaktionen" },
    { key: "defensiveBlocks",      hint: "Bloqueios / Defensive Blocks / Defensivblöcke" },
    { key: "clearances",           hint: "Afastadas / Clearances / Klärungsaktionen" },
    { key: "forcedOffsides",       hint: "Impedimentos provocados / Forced Offsides / Provozierte Abseits" },
    { key: "attackDuels",          hint: "Disputas no ataque / Attacking Duels / Angriffsduelle" },
    { key: "attackDuelsWon",       hint: "Disputas no ataque vencidas / Attacking Duels Won" },
    { key: "attackDuelWonPct",     hint: "Taxa de disputas no ataque vencidas (%) — % field" },
    { key: "defenseDuels",         hint: "Disputas na defesa / Defensive Duels / Abwehrduelle" },
    { key: "defenseDuelsWon",      hint: "Disputas na defesa vencidas / Defensive Duels Won" },
    { key: "defenseDuelWonPct",    hint: "Taxa de disputas na defesa vencidas (%) — % field" },
  ],
  gl: [
    { key: "shotsFaced",                   hint: "Finalizações contra / Shots Against / Torschüsse gegen" },
    { key: "shotsOnTargetFaced",           hint: "Finalizações certas / Shots on Target Against" },
    { key: "accurateSaves",                hint: "Defesas / Saves / Paraden" },
    { key: "goalsConceded",                hint: "Gols sofridos / Goals Conceded / Kassierte Tore" },
    { key: "saveRatePct",                  hint: "Taxa de defesas (%) / Save Rate — % field" },
    { key: "punchSaves",                   hint: "Defesas de soco / Punch Saves / Faustabwehren" },
    { key: "rushSaves",                    hint: "Defesas em saídas do gol / Rush Saves / Herauslaufen" },
    { key: "penaltiesSaved",               hint: "Pênaltis defendidos / Penalties Saved / Gehaltene Elfmeter" },
    { key: "penaltyGoalsConceded",         hint: "Gols sofridos de pênalti / Penalty Goals Conceded" },
    { key: "penaltyShootoutSaves",         hint: "Defesas na disputa de pênaltis / Pen. Shootout Saves" },
    { key: "penaltyShootoutGoalsConceded", hint: "Gols sofridos na disputa / Pen. Shootout Goals Conceded" },
    { key: "punchClearances",              hint: "Afastar de soco / Punch Clearances / Faustklärungen" },
    { key: "crossesCaught",               hint: "Agarrar cruzamento / Catches / Abgefangene Flanken" },
    { header: "TIPO DE DEFESA / SAVE TYPE / ABWEHRTYP — section header, skip" },
    { key: "savedTypeNormal",             hint: "Normal / Normal / Normal — save type sub-row" },
    { key: "savedTypeColocada",           hint: "Colocada / Finesse Shot / Platzierter Schuss — sub-row" },
    { key: "savedTypeHeader",             hint: "Cabeçada / Header / Kopfball — sub-row" },
  ],
};


// ── Route — FIX: /scan-stats (not /api/scan-stats) — router is already mounted at /api ──

router.post("/scan-stats", async (req, res) => {
  try {
    const { image, mimeType, tabId, tabLabel, fields } = req.body as ScanStatsBody;

    if (!image || !fields?.length) {
      return res.status(400).json({ error: "image and fields are required" });
    }

    // Field type lookup for output formatting hints
    const fieldMeta = Object.fromEntries(
      fields.map((f) => [f.key, { isPct: f.isPct, isDecimal: f.isDecimal }]),
    );

    const rows = POSITIONAL_ROWS[tabId] ?? [];
    const positionalGuide = rows.map((row, i) => {
      if ("skip" in row)   return `  [Row ${i + 1}] SKIP — ${row.skip}`;
      if ("header" in row) return `  [Row ${i + 1}] SECTION HEADER — ${row.header} — skip this, resume counting`;
      const meta = fieldMeta[row.key];
      const typeHint = meta?.isPct ? " → % value (0-100, no symbol)" : meta?.isDecimal ? " → decimal number" : " → integer";
      return `  [Row ${i + 1}] key: "${row.key}" — ${row.hint}${typeHint}`;
    }).join("\n");

    const resumoTwoColumnBlock = tabId === "resumo" ? `
══ RESUMO TAB — TWO-COLUMN LAYOUT (CRITICAL — READ BEFORE ANYTHING ELSE) ══

Every row has EXACTLY two numbers side by side:
   [STAT LABEL]   [NUMBER_A]   [NUMBER_B]

NUMBER_A is always the PLAYER's individual stat (left position).
NUMBER_B is always the TEAM average or total (right position).

YOUR ONLY JOB: extract NUMBER_A (the left number). Ignore NUMBER_B entirely.

⛔ ABSOLUTE RULE — LEFT NUMBER ONLY:
  • Take the FIRST number you see on each row (reading left to right).
  • The second number on each row is ALWAYS discarded — do not output it.
  • This applies to EVERY row without exception.
  • Zero (0) is a perfectly valid player value. "0   43" → output 0, not 43.
  • "0   3" → output 0. "2   43" → output 2. "1   3" → output 1.
  • "50   21" → output 50 (first number). "80   89" → output 80 (first number).
  • "27   77" → output 27. "3,8   9,3" → output 3.8.

DO NOT use the PROPORTION CHECK or any heuristic to "correct" your reading.
DO NOT switch to the second (right) number for any reason.
If you cannot clearly read the FIRST number → OMIT that key. Never substitute the second number.

` : "";

    const prompt = `You are an OCR system extracting player match statistics from an EA Sports FC / FIFA screenshot.

══ TAB IDENTIFICATION ══
Expected tab: "${tabLabel}" (ID: "${tabId}")
Look for this section header in the image: ${TAB_HEADERS[tabId] ?? tabLabel}
If a completely different tab header is visible, report detectedTab accordingly.
${resumoTwoColumnBlock}
══ READING RULES ══

RULE 1 — ZEROS: Zero (0) is valid and common. Output 0 when clearly present.
  Do NOT skip, replace, or "upgrade" a 0 to any other value.

RULE 2 — DECIMALS: Comma = decimal separator. "10,5" → 10.5  "0,0" → 0.0

RULE 3 — PERCENTAGES: Extract the raw number only. "74 %" → 74

RULE 4 — DASHES: A dash "—" or "–" in a value cell means zero or no data → output 0.

RULE 5 — NO HALLUCINATION: Only extract values CLEARLY VISIBLE in the image.
  If a row is cut off, blurry, or unreadable → OMIT that key entirely. Do NOT guess.
  NEVER use numbers from this prompt's instructions or examples as values — only what you see in the image.

RULE 6 — RESUMO COLUMN (repeat): Each row has two numbers. ALWAYS take the FIRST (left) number. Ignore the second (right) number. No exceptions.

══ POSITIONAL ROW MAP FOR TAB "${tabId}" ══
Rows appear in a FIXED ORDER top-to-bottom. Use BOTH the row number AND the label hint:
  1. Find row N by counting from the top of the stats table
  2. Confirm the label hint matches what you see (it should match)
  3. Extract the value: for RESUMO take the FIRST/LEFT of the two numbers; for all other tabs take the single number
  4. If the visible label does NOT match the hint at all → omit that key, do not guess

${positionalGuide}

══ OUTPUT FORMAT ══
Respond with ONLY valid JSON. No markdown, no explanation:
{"detectedTab": "${tabId}", "fields": [{"key": "fieldKey", "value": 123}, ...]}

Example with zero: {"key": "offsides", "value": 0}
If a row is not visible or unreadable: omit that key entirely — do not guess.`;

    // RESUMO tab has two columns and needs gpt-4.1 for reliable disambiguation.
    // All other tabs are single-column — gpt-4.1-nano is sufficient and cheaper.
    const visionModel = tabId === "resumo" ? "gpt-4.1-mini" : "gpt-4.1-nano";

    const { text, provider } = await callVisionWithFallback(
      image,
      mimeType || "image/jpeg",
      prompt,
      visionModel,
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


// ── Batch identify route: one screenshot → player + tab + stats ──────────────
// Used by the bulk upload flow: the client sends every tab catalog (outfield +
// GK) and the roster names; the AI reads the player name and active tab off
// the screen, then extracts values with that tab's positional row map.

interface IdentifyTabDef {
  id: string;
  label: string;
  fields: FieldDef[];
}

interface IdentifyBody {
  image: string;
  mimeType?: string;
  tabs: IdentifyTabDef[];
  playerNames?: string[];
}

router.post("/scan-stats/identify", async (req, res) => {
  try {
    const { image, mimeType, tabs, playerNames } = req.body as IdentifyBody;

    if (!image || !tabs?.length) {
      return res.status(400).json({ error: "image and tabs are required" });
    }

    const guides = tabs
      .filter((t) => POSITIONAL_ROWS[t.id])
      .map((t) => {
        const fieldMeta = Object.fromEntries(
          t.fields.map((f) => [f.key, { isPct: f.isPct, isDecimal: f.isDecimal }]),
        );
        const rows = POSITIONAL_ROWS[t.id] ?? [];
        const guide = rows.map((row, i) => {
          if ("skip" in row)   return `  [Row ${i + 1}] SKIP — ${row.skip}`;
          if ("header" in row) return `  [Row ${i + 1}] SECTION HEADER — ${row.header} — skip this, resume counting`;
          const meta = fieldMeta[row.key];
          const typeHint = meta?.isPct ? " → % value (0-100, no symbol)" : meta?.isDecimal ? " → decimal number" : " → integer";
          return `  [Row ${i + 1}] key: "${row.key}" — ${row.hint}${typeHint}`;
        }).join("\n");
        return `▼ TAB "${t.id}" (${t.label}) — section header in game: ${TAB_HEADERS[t.id] ?? t.label}\n${guide}`;
      })
      .join("\n\n");

    const namesBlock = playerNames?.length
      ? `The player shown is most likely one of these (return the EXACT string from this list when it clearly matches what you read on screen; otherwise return the name exactly as you read it):\n${playerNames.map((n) => `  - ${n}`).join("\n")}\n`
      : "";

    const prompt = `You are analyzing a screenshot of the EA Sports FC / FIFA "Player Performance" screen (PT: "Desempenho individual"). Each screenshot shows ONE player's match stats on ONE tab.

Do FOUR things:

═ 1. PLAYER NAME ═
Read the player's name visible on the screen (usually near the top, next to the position and match rating). Return it in "playerName".
${namesBlock}
═ 2. MATCH RATING ═
Read the player's MATCH RATING ("Nota") — a decimal from 0.0 to 10.0 shown prominently near the player name at the top of the screen (e.g. "7,0" → 7.0, "8,3" → 8.3). It often sits in a small colored box/badge. Return it in "rating". If it is not visible or unreadable, omit the "rating" key entirely — never guess it and never confuse it with a stat row value.

═ 3. TAB ═
Identify which stats tab is displayed by matching the visible section header against the tab headers listed below. Return its ID in "detectedTab".

⚠ SPECIAL CASE — TEAM MATCH STATISTICS SCREEN: if the image is NOT a single player's performance screen but the post-match TEAM comparison (two club crests/abbreviations side by side, with rows like "% Posse de bola / Possession", "Finaliz. / Shots", "Tentativas de passe / Pass attempts", "Precisão no passe % / Pass accuracy", "Divididas / Duels", and one number per team on each side), then return exactly:
{"playerName": "", "detectedTab": "team", "fields": []}
Do not attempt to extract those team numbers here — another step handles them.

If neither a player tab nor the team screen matches, return "outro".

═ 4. STATS ═
Extract the values using the positional row map of the DETECTED tab only.

══ READING RULES ══
RULE 1 — ZEROS: Zero (0) is valid and common. Output 0 when clearly present. Never skip or "upgrade" a 0.
RULE 2 — DECIMALS: Comma = decimal separator. "10,5" → 10.5  "0,0" → 0.0
RULE 3 — PERCENTAGES: Extract the raw number only. "74 %" → 74
RULE 4 — DASHES: A dash "—" or "–" in a value cell means zero or no data → output 0.
RULE 5 — NO HALLUCINATION: Only extract values CLEARLY VISIBLE in the image. If a row is cut off, blurry, or unreadable → OMIT that key entirely. NEVER use numbers from this prompt as values.
RULE 6 — RESUMO TWO-COLUMN: the "resumo" tab has TWO numbers per row: [LABEL] [PLAYER_VALUE] [TEAM_VALUE]. ALWAYS take the FIRST (left) number and discard the second. "0   43" → 0. "27   77" → 27. "3,8   9,3" → 3.8. If the first number is unreadable, OMIT the key — never substitute the second number. This applies ONLY to the resumo tab; every other tab has a single number per row.

══ POSITIONAL ROW MAPS (one per tab) ══
Rows appear in a FIXED ORDER top-to-bottom. Find row N by counting from the top of the stats table, confirm the label hint matches, then extract.

${guides}

══ OUTPUT FORMAT ══
Respond with ONLY valid JSON. No markdown, no explanation:
{"playerName": "Name As Read", "rating": 7.5, "detectedTab": "tabId", "fields": [{"key": "fieldKey", "value": 123}, ...]}
If it is the team match-statistics screen: {"playerName": "", "detectedTab": "team", "fields": []}
If the image is neither: {"playerName": "", "detectedTab": "outro", "fields": []}`;

    const { text, provider } = await callVisionWithFallback(
      image,
      mimeType || "image/jpeg",
      prompt,
      "gpt-4.1-mini",
    );

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("AI did not return valid JSON");

    const parsed = JSON.parse(jsonMatch[0]) as {
      playerName?: string;
      rating?: number;
      detectedTab?: string;
      fields?: ScannedField[];
    };

    const rating =
      typeof parsed.rating === "number" && !isNaN(parsed.rating) && parsed.rating >= 0 && parsed.rating <= 10
        ? Math.round(parsed.rating * 10) / 10
        : null;

    const detectedTab = parsed.detectedTab ?? "outro";
    const tabDef = tabs.find((t) => t.id === detectedTab);

    const validFields = (parsed.fields || [])
      .filter((f) => typeof f.key === "string" && typeof f.value === "number" && !isNaN(f.value))
      .map((f) => {
        const fieldDef = tabDef?.fields.find((fd) => fd.key === f.key);
        if (!fieldDef) return null;
        const value = fieldDef.isPct ? Math.min(100, Math.max(0, f.value)) : f.value;
        return { key: f.key, value };
      })
      .filter((f): f is ScannedField => f !== null);

    return res.json({
      playerName: typeof parsed.playerName === "string" ? parsed.playerName.trim() : "",
      rating,
      detectedTab,
      fields: validFields,
      provider,
    });
  } catch (err) {
    console.error("[scanStats identify] Error:", err);
    const msg = err instanceof Error ? err.message : "Internal error";
    return res.status(500).json({ error: msg });
  }
});

export default router;
