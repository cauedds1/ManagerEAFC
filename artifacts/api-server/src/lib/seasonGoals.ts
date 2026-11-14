/**
 * Turning a conversation with the staff into season objectives.
 *
 * The user talks to their assistant manager about what the season should look
 * like, and the reply can carry proposals the user then accepts. Those
 * proposals become `SeasonObjective` rows, which the cup engine and the board's
 * mood both read — so a proposal that the rest of the app cannot evaluate is
 * worse than no proposal at all. Two things make that impossible here.
 *
 * The competition must be one the season actually holds. An objective for a cup
 * the club is not playing can never be achieved or failed; it would sit pending
 * forever and quietly drag the board's patience down.
 *
 * The target must be one the engine understands. `normalizeRound` recognises a
 * fixed set of knockout stages and returns -1 for anything else, and a cup
 * objective whose target it cannot read is never evaluated. Rather than parse
 * free text here — duplicating the frontend's parser in a place where it would
 * drift — the vocabulary is enumerated, and a target outside it is refused.
 */

export type GoalType = "league_position" | "cup_round" | "custom";

export interface GoalProposal {
  type: GoalType;
  /** Always the competition's name as the season stores it, never as typed. */
  competition?: string;
  target: string;
}

export interface RejectedProposal {
  raw: unknown;
  why: string;
}

/**
 * League targets the frontend's `parseLeaguePositionThreshold` can read.
 *
 * "Não ser rebaixado" resolves against the league size, the rest are fixed.
 * A bare position ("8º") is accepted separately, once it has been checked
 * against the number of clubs.
 */
const LEAGUE_TARGETS = ["campeão", "pódio", "top 4", "top 6", "top 10", "não ser rebaixado"];

/**
 * Cup targets `normalizeRound` can rank.
 *
 * "Final" is the furthest the engine can express; there is no separate "win the
 * cup" target, so proposing one would create an objective that is never
 * evaluated.
 */
const CUP_TARGETS = ["fase de grupos", "oitavas", "quartas", "semifinal", "final"];

function fold(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds the competition a proposal refers to among the ones the season holds.
 *
 * @returns the name exactly as the season stores it, so the objective matches
 *          the fixtures later; null when the season has no such competition.
 */
export function resolveCompetition(name: string | undefined, known: string[]): string | null {
  const needle = fold(name ?? "");
  if (!needle) return null;

  for (const k of known) {
    if (fold(k) === needle) return k;
  }
  // Containment covers "Copa do Brasil" against "Copa do Brasil 2025" and the
  // reverse, but only for names long enough that it means something.
  let best: string | null = null;
  for (const k of known) {
    const f = fold(k);
    if (f.length < 4) continue;
    if (f.includes(needle) || needle.includes(f)) {
      if (!best || f.length > fold(best).length) best = k;
    }
  }
  return best;
}

/** The vocabulary, rendered for the prompt so the model is not guessing at it. */
export function buildGoalVocabulary(competitions: string[], totalTeams: number | null): string {
  if (competitions.length === 0) {
    return "\nA temporada ainda não tem competições cadastradas — não proponha nenhum objetivo, " +
      "peça ao treinador para cadastrar as competições primeiro.";
  }

  const sizeNote = totalTeams
    ? ` A liga tem ${totalTeams} times, então uma posição proposta precisa estar entre 1º e ${totalTeams}º.`
    : "";

  return `\nCOMPETIÇÕES DESTA TEMPORADA (lista fechada — só estas existem):\n` +
    competitions.map((c) => `- ${c}`).join("\n") +
    `\n\nVOCABULÁRIO DE METAS (lista fechada — só estes alvos funcionam):\n` +
    `- Para a liga (type "league_position"): ${LEAGUE_TARGETS.join(", ")}, ou uma posição como "8º".${sizeNote}\n` +
    `- Para copas (type "cup_round"): ${CUP_TARGETS.join(", ")}. Não existe alvo "ganhar a copa" — a meta mais alta é "Final".\n` +
    `- Para qualquer outra coisa (type "custom"): texto livre e curto, mas o sistema não acompanha sozinho.\n` +
    `\nREGRA: não proponha meta para competição fora da lista, nem alvo fora do vocabulário. ` +
    `Uma meta que o sistema não sabe avaliar fica pendente para sempre.`;
}

const MAX_TARGET = 60;
const MAX_PROPOSALS = 6;

/**
 * Keeps only the proposals the rest of the app can act on.
 *
 * @param totalTeams the league's size, when known. A bare position is refused
 *        without it: "18º" in a competition that might have twelve clubs is a
 *        relegation target dressed as a mid-table one.
 */
export function validateProposals(
  raw: unknown,
  args: { competitions: string[]; totalTeams?: number | null },
): { accepted: GoalProposal[]; rejected: RejectedProposal[] } {
  const accepted: GoalProposal[] = [];
  const rejected: RejectedProposal[] = [];
  const seen = new Set<string>();

  if (!Array.isArray(raw)) return { accepted, rejected };

  for (const item of raw.slice(0, MAX_PROPOSALS)) {
    const p = item as { type?: string; competition?: string; target?: string };
    const target = (p?.target ?? "").trim();
    const type = p?.type as GoalType;

    if (type !== "league_position" && type !== "cup_round" && type !== "custom") {
      rejected.push({ raw: item, why: "tipo desconhecido" });
      continue;
    }
    if (!target || target.length > MAX_TARGET) {
      rejected.push({ raw: item, why: "alvo vazio ou longo demais" });
      continue;
    }

    // A custom goal has no engine behind it, so it needs no competition and
    // gets no vocabulary check — it is a note to the user, not a trigger.
    let competition: string | undefined;
    if (type !== "custom") {
      const resolved = resolveCompetition(p.competition, args.competitions);
      if (!resolved) {
        rejected.push({ raw: item, why: "competição não está na temporada" });
        continue;
      }
      competition = resolved;
    }

    const t = fold(target);
    if (type === "league_position") {
      const position = t.match(/^(\d+)\s*[º°]?$/);
      if (position) {
        const n = parseInt(position[1], 10);
        if (!args.totalTeams || n < 1 || n > args.totalTeams) {
          rejected.push({ raw: item, why: "posição fora do tamanho da liga" });
          continue;
        }
      } else if (!LEAGUE_TARGETS.some((v) => fold(v) === t)) {
        rejected.push({ raw: item, why: "alvo de liga fora do vocabulário" });
        continue;
      }
    }
    if (type === "cup_round" && !CUP_TARGETS.some((v) => fold(v) === t)) {
      rejected.push({ raw: item, why: "fase de copa que o sistema não sabe avaliar" });
      continue;
    }

    // One objective per competition per type: two league targets for the same
    // league contradict each other, and the engine would mark both.
    const key = `${type}|${fold(competition ?? target)}`;
    if (seen.has(key)) {
      rejected.push({ raw: item, why: "meta repetida" });
      continue;
    }
    seen.add(key);

    accepted.push({ type, competition, target });
  }

  return { accepted, rejected };
}
