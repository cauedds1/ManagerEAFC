import { getTrophies } from "@/lib/trophyStorage";
import { getMatches } from "@/lib/matchStorage";
import { getTransfers } from "@/lib/transferStorage";

export interface PlayerTrophyEntry {
  trophyId: string;
  competitionName: string;
  seasonLabel: string;
  seasonId: string;
  matchDate: string;
}

function normComp(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function competitionsMatch(trophyComp: string, matchTournament: string): boolean {
  const a = normComp(trophyComp);
  const b = normComp(matchTournament);
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Computes which career trophies a player is eligible to receive.
 *
 * Eligibility rule: the player must have been at the club ON or BEFORE the date
 * of the title-winning match (last recorded match of that competition in that season).
 *
 * - If the player has no "compra" (purchase) transfer at all → original squad member → eligible.
 * - Otherwise: find the most recent "compra" with date ≤ titleDate; if that compra
 *   is not followed by a "venda" (sale) before the titleDate → eligible.
 */
export function computePlayerTrophies(
  playerId: number,
  careerId: string,
  seasons: Array<{ id: string; label: string }>,
): PlayerTrophyEntry[] {
  const trophies = getTrophies(careerId);
  if (trophies.length === 0) return [];

  type TransferRow = { type: string; date: string };
  const allPlayerTransfers: TransferRow[] = [];

  for (const s of seasons) {
    for (const tr of getTransfers(s.id)) {
      if (tr.playerId !== playerId) continue;
      if (!tr.type) continue;
      const date =
        tr.transferDate ??
        (tr.transferredAt ? new Date(tr.transferredAt).toISOString().slice(0, 10) : null);
      if (!date) continue;
      allPlayerTransfers.push({ type: tr.type, date });
    }
  }

  const hasAnyPurchase = allPlayerTransfers.some((t) => t.type === "compra");

  const result: PlayerTrophyEntry[] = [];

  for (const trophy of trophies) {
    const season = seasons.find((s) => s.label === trophy.seasonLabel);
    if (!season) continue;

    const matches = getMatches(season.id);
    const compMatches = matches
      .filter((m) => m.tournament && competitionsMatch(trophy.competitionName, m.tournament) && m.date)
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

    if (compMatches.length === 0) continue;

    const titleDate = compMatches[0].date;

    let eligible = false;

    if (!hasAnyPurchase) {
      eligible = true;
    } else {
      const comprasBeforeTitle = allPlayerTransfers
        .filter((t) => t.type === "compra" && t.date <= titleDate)
        .sort((a, b) => b.date.localeCompare(a.date));

      if (comprasBeforeTitle.length === 0) {
        eligible = false;
      } else {
        const mostRecentCompra = comprasBeforeTitle[0];
        const soldAfterJoin = allPlayerTransfers.some(
          (t) =>
            t.type === "venda" &&
            t.date > mostRecentCompra.date &&
            t.date <= titleDate,
        );
        eligible = !soldAfterJoin;
      }
    }

    if (eligible) {
      result.push({
        trophyId: trophy.id,
        competitionName: trophy.competitionName,
        seasonLabel: trophy.seasonLabel,
        seasonId: season.id,
        matchDate: titleDate,
      });
    }
  }

  return result;
}

export function countPlayerTrophies(
  playerId: number,
  careerId: string,
  seasons: Array<{ id: string; label: string }>,
): number {
  return computePlayerTrophies(playerId, careerId, seasons).length;
}
