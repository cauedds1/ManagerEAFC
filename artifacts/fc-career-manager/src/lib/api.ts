export function getCurrentSeason(): string {
  const now = new Date();
  const year = now.getFullYear();
  const startYear = now.getMonth() < 7 ? year - 1 : year;
  return `${startYear}/${String(startYear + 1).slice(2)}`;
}
