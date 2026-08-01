// Shared by the news and boardroom routes: both used to describe every
// competition as if it were still being played.

/** Per-competition standing, so the AI knows which ones are still alive.
 *  Without this it only saw a list of names and happily wrote that the club
 *  "segue na briga" for a cup it had already been knocked out of. */
export interface CompetitionStatusPayload {
  name: string;
  type?: "domestic_league" | "domestic_cup" | "european";
  /** Cup: knocked out. */
  eliminated?: boolean;
  /** Cup: current or final phase reached ("Semifinal", "Campeão 🏆"…). */
  phase?: string;
  /** League: current table position. */
  position?: number;
  totalTeams?: number;
}

export function isChampionPhase(phase?: string): boolean {
  return !!phase && /campe[ãa]o|champion/i.test(phase);
}

/**
 * Renders the competition block for the prompt. Falls back to the bare name
 * list when the caller sent no standings (older clients).
 */
export function buildCompetitionsLine(
  currentCompetitions?: string[],
  competitionsStatus?: CompetitionStatusPayload[],
): string {
  if (competitionsStatus && competitionsStatus.length > 0) {
    const lines = competitionsStatus.map((c) => {
      const kind = c.type === "domestic_league" ? "liga" : c.type === "european" ? "competição continental" : "copa";
      if (isChampionPhase(c.phase)) {
        return `- ${c.name} (${kind}) — ENCERRADA: o clube foi CAMPEÃO. Trate sempre no passado, como conquista.`;
      }
      if (c.eliminated) {
        const where = c.phase ? ` na fase "${c.phase}"` : "";
        return `- ${c.name} (${kind}) — ENCERRADA para o clube: ELIMINADO${where}. NÃO trate como disputa em andamento.`;
      }
      if (c.type === "domestic_league" && c.position) {
        const of = c.totalTeams ? ` de ${c.totalTeams}` : "";
        return `- ${c.name} (${kind}) — EM DISPUTA, atualmente em ${c.position}º${of}.`;
      }
      const phase = c.phase ? `, fase atual: ${c.phase}` : "";
      return `- ${c.name} (${kind}) — EM DISPUTA${phase}.`;
    });
    const alive = competitionsStatus.filter((c) => !c.eliminated && !isChampionPhase(c.phase));
    const aliveNote = alive.length > 0
      ? `Ao falar de objetivos em aberto, cite APENAS: ${alive.map((c) => c.name).join(", ")}.`
      : "O clube NÃO tem mais nenhuma competição em aberto nesta temporada — não escreva sobre brigas por título em andamento.";
    return `\nCompetições desta temporada e SITUAÇÃO ATUAL de cada uma:\n${lines.join("\n")}` +
      `\nREGRA OBRIGATÓRIA: nunca escreva que o clube "segue na briga", "disputa", "sonha com o título" ou equivalente a respeito de uma competição marcada como ENCERRADA. ${aliveNote}`;
  }
  if (currentCompetitions && currentCompetitions.length > 0) {
    return `\nCompetições desta temporada: ${currentCompetitions.join(", ")} — ao gerar notícias e comentários, leve em conta que o clube está disputando essas competições e mencione-as quando relevante.`;
  }
  return "";
}
