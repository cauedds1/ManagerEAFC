/** Accent- and case-insensitive comparison key for user-typed names
 *  ("Campeonato Gaucho" must match "Campeonato Gaúcho"). */
export function normText(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}
