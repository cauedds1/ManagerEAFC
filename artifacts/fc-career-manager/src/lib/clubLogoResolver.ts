import { getCustomTeamLogo } from "@/lib/customTeamLogos";
import { getCachedClubList } from "@/lib/clubListCache";
import { findStaticClubsByName } from "@/lib/staticClubList";
import { normText } from "@/lib/textNormalize";
import { proxyImageUrl } from "@/lib/proxyImage";

/**
 * Single source of truth for "which crest belongs to this opponent name".
 *
 * This logic used to be copy-pasted into six views, each with the same two
 * defects:
 *
 *  1. Matching compared raw lowercase names, so accented input never matched
 *     the accent-free names the API returns — "Köln", "München" and
 *     "Mönchengladbach" always fell through to the fuzzy branch.
 *  2. The fallback took the FIRST fuzzy hit, so "Bayer" resolved to Bayern
 *     Munich and "Borussia" to Dortmund — silently showing the wrong club's
 *     crest instead of admitting it did not know.
 *
 * Substring matches now only count when exactly one candidate matches. An
 * ambiguous name returns undefined, which renders the neutral letter tile and
 * lets the user upload the right crest.
 */

interface ClubLike {
  name: string;
  logo?: string;
}

/** Exactly-one-match lookup; ambiguity resolves to undefined, never a guess. */
function uniqueMatch<T extends ClubLike>(candidates: T[], query: string): T | undefined {
  const q = normText(query);
  if (!q) return undefined;

  const exact = candidates.filter((c) => normText(c.name) === q);
  if (exact.length === 1) return exact[0];
  // Several clubs share the exact name (different countries) — can't disambiguate.
  if (exact.length > 1) return undefined;

  const partial = candidates.filter((c) => {
    const n = normText(c.name);
    // Require a meaningful stem: "FC" or "SV" must not match half a league.
    if (n.length < 4 || q.length < 4) return false;
    return n.includes(q) || q.includes(n);
  });
  return partial.length === 1 ? partial[0] : undefined;
}

/**
 * Resolves an opponent crest URL.
 * @param name  Opponent name as typed/stored on the match.
 * @param stored  URL already persisted on the match record (always wins).
 */
export function resolveOpponentLogo(name: string, stored?: string | null): string | undefined {
  // Old matches stored raw CDN URLs; proxying bypasses hotlink protection and
  // is a no-op for R2/relative URLs.
  if (stored) return proxyImageUrl(stored);

  const custom = getCustomTeamLogo(name);
  if (custom) return custom;

  const cached = getCachedClubList();
  if (cached && cached.length > 0) {
    const hit = uniqueMatch(cached, name);
    if (hit?.logo) return hit.logo;
  }

  // Static catalog is only a fallback for leagues missing from the DB list.
  const hit = uniqueMatch(findStaticClubsByName(name), name);
  return hit?.logo ?? undefined;
}
