import type { MatchRecord } from "@/types/match";

/**
 * Who started a match, when the record's own list cannot be trusted.
 *
 * A match registered from the desktop capture carries no saved formation, and
 * the editor used to open such a match with an EMPTY pitch — then, on save,
 * write that empty pitch back as eleven zeros, erasing the starters. The match
 * page then read "Nenhum titular registrado" and the players' performance
 * vanished from the editor, though their ratings were still on the record.
 *
 * The record keeps the evidence: every player with stats carries
 * `startedOnBench`, and a player whose is false started. So a match whose list
 * was wiped can be put back from its own data, which is what makes the damage
 * already done repairable rather than only preventable.
 */

/** The ids that are actual players: `0` is an empty pitch slot, not a player. */
export function realStarterIds(ids: readonly number[] | undefined | null): number[] {
  return (ids ?? []).filter((id) => Number.isFinite(id) && id > 0);
}

/**
 * The starters to show, and save, for a match being edited.
 *
 * A list that holds real players is returned as it is — including its zeros,
 * which are the pitch's empty slots in their order. Only a list with no real
 * player in it is rebuilt, and only from players whose own stats say they
 * started. At most eleven, and in the order the stats are held; the user is
 * shown the pitch and can complete it.
 */
export function recoverStarterIds(
  match: Pick<MatchRecord, "starterIds" | "playerStats">,
): number[] {
  const own = match.starterIds ?? [];
  if (realStarterIds(own).length > 0) return own;

  const fromStats = Object.entries(match.playerStats ?? {})
    .filter(([, s]) => s != null && s.startedOnBench === false)
    .map(([id]) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  return fromStats.slice(0, 11);
}
