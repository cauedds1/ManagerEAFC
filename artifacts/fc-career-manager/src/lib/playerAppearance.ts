/**
 * Whether a logged match counts as an appearance for the player.
 *
 * Not every fixture in the log is one. When you are injured, suspended or an
 * unused substitute the match still happened — the club played it, the result
 * matters, and it belongs in your history — but you were not on the pitch, so
 * it must not inflate your apps, minutes, or drag your rating average toward a
 * game you never featured in.
 *
 * Zero minutes is the marker. It is unreachable by accident: the performance
 * card only produces it through the explicit "I did not play" toggle.
 */
export function isAppearance(match: { minutesPlayed?: number | null }): boolean {
  return (match.minutesPlayed ?? 0) > 0;
}

export function appearancesOf<T extends { minutesPlayed?: number | null }>(matches: T[]): T[] {
  return matches.filter(isAppearance);
}
