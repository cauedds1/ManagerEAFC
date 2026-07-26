/** Accent- and case-insensitive comparison key for user-typed names
 *  ("Campeonato Gaucho" must match "Campeonato Gaúcho"). */
export function normText(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

// Popular synonyms for league names, canonicalized to the normText of the
// catalog entry so matches registered as "Brasileirão" count for the
// "Série A" competition (and B/C/D variants likewise).
const LEAGUE_SYNONYMS: Record<string, string> = {
  "brasileirao": "serie a",
  "campeonato brasileiro": "serie a",
  "brasileirao serie a": "serie a",
  "serie a brasil": "serie a",
  "brasileirao serie b": "serie b",
  "serie b brasil": "serie b",
  "brasileirao serie c": "serie c",
  "serie c brasil": "serie c",
  "brasileirao serie d": "serie d",
  "serie d brasil": "serie d",
  "gauchao": "campeonato gaucho",
  "paulistao": "campeonato paulista",
  "cariocao": "campeonato carioca",
  "mineirao": "campeonato mineiro",
  "candangao": "campeonato brasiliense",
};

/** Comparison key for league/competition names: accent-insensitive AND
 *  synonym-aware ("Brasileirão" ≡ "Série A"). */
export function leagueKey(s: string | null | undefined): string {
  const n = normText(s);
  return LEAGUE_SYNONYMS[n] ?? n;
}
