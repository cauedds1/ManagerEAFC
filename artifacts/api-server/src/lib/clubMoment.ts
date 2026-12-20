/**
 * The club's moment when a career starts: "just relegated", "champions last
 * season", "broke". Described by the user in their own words, read by the AI,
 * and turned into the starting moods of the board and the fans plus a short
 * text every writer (news, fans, media, board) gets as background.
 *
 * Nothing here calls a model: this file is the contract and the clamping, so
 * it can be tested. The rule that shapes it: a moment sets the starting mood,
 * it never decides the career. Moods start between 25 and 75 — a relegated club
 * starts under pressure, not in an unbearable crisis; champions start happy,
 * not untouchable — and results take over from there.
 */

export const MOOD_MIN = 25;
export const MOOD_MAX = 75;

export type Pressure = "baixa" | "media" | "alta";

export interface ClubMoment {
  /** Board mood the career starts with, 25–75. */
  boardMood: number;
  boardReason: string;
  /** Fan mood the career starts with, 25–75. */
  fanMood: number;
  fanReason: string;
  pressure: Pressure;
  /** What is expected of this season, in a line: "voltar à Série A". */
  expectation: string;
  /** How the press treats the club right now, in a line. */
  mediaTone: string;
  /** Two or three sentences every writer gets as background. */
  summary: string;
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A mood from the model, kept inside the realistic band; 50 when unreadable. */
export function clampMood(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return 50;
  return Math.max(MOOD_MIN, Math.min(MOOD_MAX, Math.round(n)));
}

function pressureOf(v: unknown): Pressure {
  const s = typeof v === "string" ? v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
  if (s.startsWith("alt") || s.startsWith("high")) return "alta";
  if (s.startsWith("baix") || s.startsWith("low")) return "baixa";
  return "media";
}

/** The model's reply (JSON, possibly wrapped in prose or fences) → a moment, or null. */
export function parseClubMoment(text: string): ClubMoment | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>; } catch { return null; }
  const summary = str(raw.summary, 600);
  if (!summary) return null;
  return {
    boardMood: clampMood(raw.boardMood),
    boardReason: str(raw.boardReason, 240),
    fanMood: clampMood(raw.fanMood),
    fanReason: str(raw.fanReason, 240),
    pressure: pressureOf(raw.pressure),
    expectation: str(raw.expectation, 160),
    mediaTone: str(raw.mediaTone, 200),
    summary,
  };
}

export function clubMomentPrompt(args: { clubName: string; league?: string; season?: string; description: string; lang?: string }): { system: string; user: string } {
  const en = args.lang === "en";
  const system = `Você é um analista de futebol que prepara o início de um modo carreira. O técnico descreve o momento do clube com as próprias palavras. Sua tarefa é traduzir isso em humores iniciais REALISTAS e EQUILIBRADOS da diretoria e da torcida, e num contexto curto para a imprensa.

Regras:
- Humores de 0 a 100, mas SEMPRE entre ${MOOD_MIN} e ${MOOD_MAX}. 50 é neutro.
- Seja proporcional: rebaixamento recente ≈ torcida 28–38, diretoria 35–45 (pressão, não crise insuportável). Título recente ≈ torcida 65–75, diretoria 60–70. Momento comum ≈ 45–55.
- A diretoria é mais paciente que a torcida e pensa em finanças e projeto; a torcida reage à emoção.
- Um técnico recém-chegado ganha um pouco de crédito: a cobrança cai sobre a gestão anterior e a diretoria.
- Não invente fatos que o técnico não disse; deduza só o óbvio (rebaixado → objetivo é subir).
- Responda ${en ? "em inglês" : "no mesmo idioma da descrição (normalmente português)"}.

Responda SOMENTE com JSON:
{"boardMood": <25-75>, "boardReason": "<1 frase>", "fanMood": <25-75>, "fanReason": "<1 frase>", "pressure": "baixa|media|alta", "expectation": "<objetivo da temporada, curto>", "mediaTone": "<como a imprensa trata o clube agora, 1 frase>", "summary": "<2-3 frases com o contexto, para jornalistas e torcedores>"}`;
  const user = `Clube: ${args.clubName}${args.league ? ` (${args.league})` : ""}${args.season ? `, temporada ${args.season}` : ""}
Momento descrito pelo técnico: """${args.description.trim().slice(0, 1500)}"""`;
  return { system, user };
}

/**
 * The background line writers get. The moment matters most at the start; as
 * results come in they take over — said to the writer, since every writer
 * already sees the table and the recent form.
 */
export function clubMomentBackstory(m: ClubMoment, season?: string): string {
  return `Momento do clube no início da carreira${season ? ` (temporada ${season})` : ""}: ${m.summary}` +
    `${m.expectation ? ` Expectativa: ${m.expectation}.` : ""}` +
    `${m.mediaTone ? ` Imprensa: ${m.mediaTone}` : ""}` +
    ` (Esse contexto pesa mais nas primeiras partidas; com o passar da temporada, os resultados recentes e a tabela valem mais do que ele.)`;
}
