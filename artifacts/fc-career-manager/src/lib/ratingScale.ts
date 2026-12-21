import type { CareerGame } from "@/types/career";

/**
 * PES and EA FC rate a match on different scales, and every colour, label and
 * judgement on the site was written for EA FC's.
 *
 * In PES every player starts at 6.0 and the number moves little: 6.0 is an
 * ordinary game, 7.0 a good one, 7.5 a very good one, and 8.0 or more is rare
 * (a hat-trick, a match-winning display). On EA FC's scale a 7.5 is merely
 * fine, so a PES 7.5 came out amber or red, as if the player had played badly.
 *
 * `ratingTier` turns a PES rating into the EA FC rating that means the same,
 * and leaves an EA FC rating as it is. Use it only to judge a rating (colour,
 * label, threshold): the number shown stays the one the game gave.
 *
 *   PES    → EA FC
 *   ≤ 5.0  → same       (a bad game is bad on both)
 *   5.0–6.0 → 5.0–6.5   (below par → ordinary)
 *   6.0–7.0 → 6.5–7.6   (ordinary → good)
 *   7.0–8.0 → 7.6–8.8   (good → excellent)
 *   8.0–10  → 8.8–10
 */
const PES_TO_EAFC: [number, number][] = [
  [0, 0], [5, 5], [6, 6.5], [7, 7.6], [8, 8.8], [10, 10],
];

let activeGame: CareerGame = "eafc";

/** Called by the career's provider, so code with no React context can tell. */
export function setActiveCareerGame(game: CareerGame): void {
  activeGame = game;
}

/** The game of the career on screen; EA FC outside a career. */
export function activeCareerGame(): CareerGame {
  return activeGame;
}

export function ratingTier(rating: number, game: CareerGame = activeGame): number {
  if (game !== "pes" || !isFinite(rating) || rating <= 0) return rating;
  for (let i = 1; i < PES_TO_EAFC.length; i++) {
    const [p1, e1] = PES_TO_EAFC[i];
    if (rating <= p1) {
      const [p0, e0] = PES_TO_EAFC[i - 1];
      return Math.round((e0 + ((rating - p0) / (p1 - p0)) * (e1 - e0)) * 100) / 100;
    }
  }
  return 10;
}
