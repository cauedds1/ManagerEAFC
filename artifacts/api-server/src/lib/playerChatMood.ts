import { db, playerChatMoodTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

export type Persona = "coach" | "agent";

const DEFAULT = 50;
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export async function getMood(careerId: number, persona: Persona): Promise<number> {
  const [row] = await db
    .select({ score: playerChatMoodTable.score })
    .from(playerChatMoodTable)
    .where(and(eq(playerChatMoodTable.playerCareerId, careerId), eq(playerChatMoodTable.persona, persona)))
    .limit(1);
  return row ? row.score : DEFAULT;
}

export async function setMood(careerId: number, persona: Persona, score: number): Promise<number> {
  const v = clamp(score);
  const [row] = await db
    .select({ id: playerChatMoodTable.id })
    .from(playerChatMoodTable)
    .where(and(eq(playerChatMoodTable.playerCareerId, careerId), eq(playerChatMoodTable.persona, persona)))
    .limit(1);
  if (row) {
    await db.update(playerChatMoodTable).set({ score: v, updatedAt: Date.now() }).where(eq(playerChatMoodTable.id, row.id));
  } else {
    await db.insert(playerChatMoodTable).values({ playerCareerId: careerId, persona, score: v, updatedAt: Date.now() });
  }
  return v;
}

// Nudge the stored score toward the bracket the AI declared (NOVO_HUMOR), so a
// conversation can shift the relationship a little (not just match results).
const BRACKET_TARGET: Record<string, number> = { excelente: 90, bom: 70, neutro: 50, tenso: 35, irritado: 20, furioso: 8 };
export async function nudgeMoodToward(careerId: number, persona: Persona, bracket: string): Promise<number> {
  const target = BRACKET_TARGET[bracket];
  if (target == null) return getMood(careerId, persona);
  const cur = await getMood(careerId, persona);
  // Move ~30% of the way toward the declared mood.
  const next = cur + (target - cur) * 0.3;
  return setMood(careerId, persona, next);
}

interface MatchPerf { result: string; rating: string; goals: number; assists: number; minutesPlayed: number; motm: string }

// After a registered match, the coach and agent moods drift with the player's
// performance — exactly like the manager's board mood reacts to results.
export async function applyMatchMood(careerId: number, playerName: string, m: MatchPerf): Promise<void> {
  const rating = parseFloat(m.rating) || 0;
  const played = (m.minutesPlayed ?? 0) > 0 || rating > 0;
  const isMotm = (m.motm || "").trim().toLowerCase() === playerName.trim().toLowerCase();
  const ga = (m.goals || 0) + (m.assists || 0);

  // Shared rating component.
  const ratingComp = rating >= 8 ? 5 : rating >= 7 ? 2 : rating >= 6 ? 0 : rating >= 5 ? -3 : rating > 0 ? -6 : 0;

  // Coach: also weighs the team result + the player's directness on the pitch.
  let coachD = ratingComp + (m.result === "vitoria" ? 2 : m.result === "derrota" ? -2 : 0) + Math.min(ga, 3);
  if (isMotm) coachD += 2;
  // Sat on the bench all game → the coach barely reacts.
  if (!played) coachD = 0;

  // Agent: cares about the player's brilliance / market value.
  let agentD = ratingComp + Math.min((m.goals || 0) * 2 + (m.assists || 0), 4);
  if (isMotm) agentD += 2;
  if (!played) agentD = -1; // not playing hurts the agent (no shop window)

  const coach = await getMood(careerId, "coach");
  const agent = await getMood(careerId, "agent");
  await setMood(careerId, "coach", coach + coachD);
  await setMood(careerId, "agent", agent + agentD);
}

// Mood label + emoji + color, per persona, mirroring the board brackets.
export function moodInfo(persona: Persona, score: number, lang = "pt"): { label: string; emoji: string; color: string } {
  const color = score >= 80 ? "#34d399" : score >= 60 ? "#84cc16" : score >= 40 ? "#eab308" : score >= 20 ? "#f97316" : "#ef4444";
  const COACH: Record<string, string[]> = {
    pt: ["Insatisfeito", "Cobrando", "Observando", "Confiante", "Muito satisfeito"],
    en: ["Unhappy", "Demanding", "Watching", "Confident", "Delighted"],
    de: ["Unzufrieden", "Fordernd", "Beobachtend", "Zuversichtlich", "Begeistert"],
    es: ["Insatisfecho", "Exigente", "Observando", "Confiado", "Encantado"],
  };
  const AGENT: Record<string, string[]> = {
    pt: ["Frustrado", "Preocupado", "Cauteloso", "Otimista", "Empolgado"],
    en: ["Frustrated", "Worried", "Cautious", "Optimistic", "Thrilled"],
    de: ["Frustriert", "Besorgt", "Vorsichtig", "Optimistisch", "Begeistert"],
    es: ["Frustrado", "Preocupado", "Cauteloso", "Optimista", "Entusiasmado"],
  };
  const emojis = persona === "agent"
    ? ["😤", "😟", "😐", "😎", "🤩"]
    : ["😠", "😟", "😐", "🙂", "😄"];
  const arr = (persona === "agent" ? AGENT : COACH)[lang] ?? (persona === "agent" ? AGENT : COACH).pt;
  const idx = score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : score >= 20 ? 1 : 0;
  return { label: arr[idx], emoji: emojis[idx], color };
}

// Tone-calibration block fed into the chat prompt.
export function moodPromptBlock(persona: Persona, score: number, lang = "pt"): string {
  const who = persona === "coach" ? "TREINADOR" : "AGENTE";
  const info = moodInfo(persona, score, "pt");
  return `HUMOR ATUAL DO ${who}: ${info.label} (${score}/100). Este é o seu estado emocional com o jogador e DEVE moldar todo o seu tom:
• ≥80 → muito satisfeito: elogia, celebra, dá moral.
• 60-79 → confiante/otimista: reconhece o bom momento, tom construtivo.
• 40-59 → observando/cauteloso: neutro, pede consistência.
• 20-39 → cobrando/preocupado: exigente, cobra mais minutos/resultados/atuações.
• <20 → insatisfeito/frustrado: tom duro, pressão real, fala o que pensa sem rodeios.
Se o jogador for grosseiro, responda com personalidade (não seja servil). Ao FINAL da resposta, escreva numa linha: NOVO_HUMOR: <excelente|bom|neutro|tenso|irritado|furioso> (refletindo como a conversa te deixou).`;
  void lang;
}
