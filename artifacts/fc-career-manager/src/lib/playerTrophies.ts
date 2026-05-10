import { getTrophies } from "@/lib/trophyStorage";
import { getMatches } from "@/lib/matchStorage";
import { getTransfers } from "@/lib/transferStorage";
import type { MatchRecord } from "@/types/match";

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

const MIN_MINUTES_FOR_TITLE = 30;

/**
 * Calculates the total minutes a player participated in across a list of matches.
 * Mirrors the logic in applyMatchToPlayerStats.
 */
function getPlayerMinutesInMatches(playerId: number, matches: MatchRecord[]): number {
  let total = 0;
  for (const match of matches) {
    const pStats = match.playerStats?.[playerId];
    if (!pStats) continue;

    const isStarter = (match.starterIds ?? []).filter((id) => id !== 0).includes(playerId);
    const isSub = (match.subIds ?? []).includes(playerId);

    if (!isStarter && !isSub) continue;

    let minutes: number;
    if (isStarter) {
      minutes = 90;
      if (pStats.substituted && pStats.substitutedAtMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.substitutedAtMinute));
      } else if (pStats.injured && pStats.injuryMinute != null) {
        minutes = Math.min(90, Math.max(0, pStats.injuryMinute));
      }
    } else {
      minutes = 0;
      for (const starterId of (match.starterIds ?? []).filter((id) => id !== 0)) {
        const sStats = match.playerStats?.[starterId];
        if (sStats?.substitutedInPlayerId === playerId && sStats.substitutedAtMinute != null) {
          minutes = Math.min(90, Math.max(0, 90 - sStats.substitutedAtMinute));
          break;
        }
      }
    }

    total += Math.max(0, minutes);
  }
  return total;
}

function competitionsMatch(trophyComp: string, matchTournament: string): boolean {
  const a = normComp(trophyComp);
  const b = normComp(matchTournament);
  if (a === b || a.includes(b) || b.includes(a)) return true;

  // Word-level match: if both strings share a short token (2-3 chars) that is likely
  // an abbreviation/acronym (e.g. "fa" in "copa fa" ↔ "fa cup", "ca", "cf", etc.).
  // Excludes common prepositions/articles to avoid false positives.
  const stopwords = new Set(["do", "da", "de", "dos", "das", "the", "of", "la", "le", "el", "os", "as"]);
  const wordsA = new Set(a.split(/\s+/).filter((w) => w.length >= 2 && w.length <= 3 && !stopwords.has(w)));
  for (const w of b.split(/\s+/)) {
    if (w.length >= 2 && w.length <= 3 && !stopwords.has(w) && wordsA.has(w)) return true;
  }
  return false;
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
 *
 * Fallback (no match data found for the competition): eligibility is determined by
 * whether the player's most recent transfer in the career is a "compra" (still at club),
 * or if they have no transfers at all (original member). This ensures trophies without
 * match records still appear.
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

  /**
   * Checks transfer eligibility for a given reference date (the title-winning date).
   * - Original members (no purchase transfer): eligible unless sold on/before titleDate.
   * - Purchased players: eligible if most recent purchase is on/before titleDate and not
   *   followed by a sale on/before titleDate.
   */
  function isTransferEligible(titleDate: string): boolean {
    if (!hasAnyPurchase) {
      return !allPlayerTransfers.some((t) => t.type === "venda" && t.date <= titleDate);
    }
    const comprasBeforeTitle = allPlayerTransfers
      .filter((t) => t.type === "compra" && t.date <= titleDate)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (comprasBeforeTitle.length === 0) return false;
    const mostRecentCompra = comprasBeforeTitle[0];
    const soldAfterJoin = allPlayerTransfers.some(
      (t) =>
        t.type === "venda" &&
        t.date > mostRecentCompra.date &&
        t.date <= titleDate,
    );
    return !soldAfterJoin;
  }

  const result: PlayerTrophyEntry[] = [];

  for (const trophy of trophies) {
    const season = seasons.find((s) => s.label === trophy.seasonLabel);
    if (!season) continue;

    const matches = getMatches(season.id);
    const compMatches = matches
      .filter((m) => m.tournament && competitionsMatch(trophy.competitionName, m.tournament) && m.date)
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

    // No match data for this competition — use a date proxy from any match in the
    // season so we can still apply the correct sold-before-title check.
    if (compMatches.length === 0) {
      const anySeasonMatch = matches
        .filter((m) => m.date)
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];

      const eligible = anySeasonMatch
        ? isTransferEligible(anySeasonMatch.date!)
        : // Absolute fallback (no match data at all): eligible only if still at club
          !hasAnyPurchase
          ? !allPlayerTransfers.some((t) => t.type === "venda")
          : (() => {
              const sorted = [...allPlayerTransfers].sort((a, b) => b.date.localeCompare(a.date));
              return sorted.length > 0 && sorted[0].type === "compra";
            })();

      if (eligible) {
        result.push({
          trophyId: trophy.id,
          competitionName: trophy.competitionName,
          seasonLabel: trophy.seasonLabel,
          seasonId: season.id,
          matchDate: "",
        });
      }
      continue;
    }

    const titleDate = compMatches[0].date;

    // Check if the player accumulated at least MIN_MINUTES_FOR_TITLE minutes
    // in this specific competition during this specific season.
    const minutesInComp = getPlayerMinutesInMatches(playerId, compMatches);
    if (minutesInComp < MIN_MINUTES_FOR_TITLE) continue;

    if (!isTransferEligible(titleDate)) continue;

    result.push({
      trophyId: trophy.id,
      competitionName: trophy.competitionName,
      seasonLabel: trophy.seasonLabel,
      seasonId: season.id,
      matchDate: titleDate,
    });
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
