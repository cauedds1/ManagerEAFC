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

async function tryGPT41(
  base64Image: string,
  mimeType: string,
  prompt: string,
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim().startsWith("sk-")) throw new Error("No valid OPENAI_API_KEY");

  const client = new OpenAI({ apiKey: apiKey.trim() });
  const completion = await client.chat.completions.create({
    model: "gpt-4.1-nano",
    max_tokens: 1024,
    messages: [{
      role: "user",
      content: [
        {
          type: "image_url",
          image_url: {
            url: `data:${mimeType};base64,${base64Image}`,
            detail: "auto",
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
): Promise<{ text: string; provider: string }> {
  // 1. GPT-4.1 — primary (best instruction-following for structured OCR)
  if (process.env.OPENAI_API_KEY) {
    try {
      const text = await tryGPT41(base64Image, mimeType, prompt);
      return { text, provider: "gpt-4.1-nano" };
    } catch (err) {
      console.warn("[scanStats] GPT-4.1 failed, trying Gemini fallback:", err instanceof Error ? err.message : err);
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
        { key: "minutesPlayed",      hint: "Minutos jogados x média do time / Minutes Played vs team avg — label contains 'x média do time'. Both values are SIMILAR (e.g. 71 | 70, or 45 | 68). Take the LEFT value (the player's actual minutes). Integer." },
        { key: "distanceDribbled",   hint: "Distância percorrida x média do time (km) / Distance Covered vs avg — label contains 'x média do time'. Both values are SIMILAR decimals (e.g. 8,8 | 8,7). Take the LEFT decimal. Comma = decimal point: 8,8 → 8.8" },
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

    const rows = POSITIONAL_ROWS[tabId] ?? [];
    const positionalGuide = rows.map((row, i) => {
      if ("skip" in row)   return `  [Row ${i + 1}] SKIP — ${row.skip}`;
      if ("header" in row) return `  [Row ${i + 1}] SECTION HEADER — ${row.header} — skip this, resume counting`;
      const meta = fieldMeta[row.key];
      const typeHint = meta?.isPct ? " → % value (0-100, no symbol)" : meta?.isDecimal ? " → decimal number" : " → integer";
      return `  [Row ${i + 1}] key: "${row.key}" — ${row.hint}${typeHint}`;
    }).join("\n");

    const resumoTwoColumnBlock = tabId === "resumo" ? `
══ RESUMO TAB — TWO-COLUMN READING (READ THIS FIRST — MOST CRITICAL RULE) ══

Every row in the RESUMO tab shows EXACTLY two numbers:
   [STAT LABEL]    [PLAYER_VALUE]    [TEAM_VALUE]

VISUAL COLUMN IDENTIFIER — look at the TOP of the stats table:
  • LEFT column header  = player's face/headshot photo  → this is the PLAYER column
  • RIGHT column header = team badge / club shield logo  → this is the TEAM column
The PLAYER column is always the one closer to the stat labels (left of the two numbers).
The TEAM column is always the number further to the right.

⛔ ABSOLUTE RULE — ZERO PRESERVATION:
A player value of 0 (zero) is completely normal and MUST be output as 0.
When you see "LABEL   0   [nonzero]", the player's value IS 0 — output 0.
You are FORBIDDEN from "upgrading" a 0 to the team's non-zero value.

Column layout examples (PVal = player's value, TVal = team's value):
  "Finalizações    0    9"    → {"key":"shots","value":0}               // player had 0 shots; 9 is team total
  "Precisão fin.  100   56"  → {"key":"shotsOnTargetPct","value":100}  // player LEFT=100; team RIGHT=56
  "Assistências    0    1"   → {"key":"assists","value":0}              // player=0, team=1 → OUTPUT 0, not 1
  "Passes        [PVal] [TVal]" → extract PVal (the LEFT number), ignore TVal
  "Dribles       [PVal] [TVal]" → extract PVal (the LEFT number), ignore TVal

PROPORTION CHECK — use as verification:
  A single player's stats are typically much lower than the team total (1 player vs ~11).
  Passes, dribbles, tackles: player value is usually a SMALL fraction of the team value.
  Exception: percentages (%) — both columns show a % between 0 and 100.
  If the value you extracted is EQUAL to the larger of the two numbers, you likely took the TEAM value — go back and take the LEFT (smaller) number instead.

⚠️ DO NOT USE EXAMPLE NUMBERS AS DEFAULTS:
  Only output numbers you can actually READ in the image.
  If a value is blurry or unclear → OMIT that key entirely. Never guess or invent a number.

If you cannot clearly see the LEFT (player) value for a row: OMIT that key.
Do NOT substitute the team value as a stand-in.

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

══ POSITIONAL ROW MAP FOR TAB "${tabId}" ══
Rows appear in a FIXED ORDER top-to-bottom. Use BOTH the row number AND the label hint:
  1. Find row N by counting from the top of the stats table
  2. Confirm the label hint matches what you see (it should match)
  3. Extract the value (RESUMO: LEFT/player column only; all other tabs: single column)
  4. If the visible label does NOT match the hint at all → omit that key, do not guess

${positionalGuide}

══ OUTPUT FORMAT ══
Respond with ONLY valid JSON. No markdown, no explanation:
{"detectedTab": "${tabId}", "fields": [{"key": "fieldKey", "value": 123}, ...]}

Example with zero: {"key": "offsides", "value": 0}
If a row is not visible or unreadable: omit that key entirely — do not guess.`;

    const { text, provider } = await callVisionWithFallback(
      image,
      mimeType || "image/jpeg",
      prompt,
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

export default router;
