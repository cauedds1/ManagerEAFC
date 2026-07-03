// Player Mode season helpers. The first season of a career is always 2025/26
// (the EA FC 26 game season).
export const FIRST_SEASON = "2025/26";

// "2025/26" -> "2026/27". For a custom (non YYYY/YY) label we return "" so the
// new-season modal asks the user instead of defaulting to a colliding label.
export function nextSeasonLabel(label: string | undefined | null): string {
  const m = (label ?? "").match(/^(\d{4})\/(\d{2})$/);
  if (!m) return "";
  const startYear = parseInt(m[1], 10) + 1;
  return `${startYear}/${String(startYear + 1).slice(2)}`;
}
