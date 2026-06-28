// Player Mode season helpers. The first season of a career is always 2025/26.
export const FIRST_SEASON = "2025/26";

// "2025/26" -> "2026/27". Falls back to FIRST_SEASON for malformed input.
export function nextSeasonLabel(label: string | undefined | null): string {
  const m = (label ?? "").match(/^(\d{4})\/(\d{2})$/);
  if (!m) return FIRST_SEASON;
  const startYear = parseInt(m[1], 10) + 1;
  return `${startYear}/${String(startYear + 1).slice(2)}`;
}
