import { normText } from "@/lib/textNormalize";
import { proxyImageUrl } from "./proxyImage";

export interface LeagueInfo {
  id: number;
  name: string;
  displayName?: string;
  /** Popular synonyms accepted when resolving by name (logo/autocomplete). */
  aliases?: string[];
  country: string;
  flag: string;
  type: "domestic" | "international";
  logo: string;
}

const _leagueLogoOverrides = new Map<number, string>();

/**
 * Returns the logo URL for a given league.
 * Uses R2 URL when available (populated by prefetchLeagueLogos), falls back to api-sports.io.
 */
export function getLeagueLogoUrl(leagueId: number): string {
  const raw = _leagueLogoOverrides.get(leagueId) ?? `https://media.api-sports.io/football/leagues/${leagueId}.png`;
  return proxyImageUrl(raw);
}

/**
 * Fetches league logo URLs from the backend (prefers R2 when configured) and caches them.
 * Also updates the `logo` field in ALL_LEAGUES in-place so components that reference the
 * static arrays will pick up R2 URLs on their next render.
 * Safe to call multiple times — subsequent calls are no-ops if already loaded.
 * Fire-and-forget from app startup; display never blocks on this.
 */
export async function prefetchLeagueLogos(apiBase = "/api"): Promise<void> {
  if (_leagueLogoOverrides.size > 0) return;
  try {
    const res = await fetch(`${apiBase}/league-logos`);
    if (!res.ok) return;
    const map = (await res.json()) as Record<string, string>;
    for (const [idStr, url] of Object.entries(map)) {
      const id = Number(idStr);
      if (id && url) _leagueLogoOverrides.set(id, proxyImageUrl(url));
    }
    for (const league of ALL_LEAGUES) {
      const override = _leagueLogoOverrides.get(league.id);
      if (override) league.logo = override;
    }
  } catch {
    // Silently ignore — app works fine with api-sports.io fallback URLs
  }
}

function leaguelogo(id: number): string {
  return proxyImageUrl(`https://media.api-sports.io/football/leagues/${id}.png`);
}

export const DOMESTIC_LEAGUES: LeagueInfo[] = [
  { id: 39,  name: "Premier League",      country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(39) },
  { id: 40,  name: "Championship",        country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(40) },
  { id: 41,  name: "League One",          country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(41) },
  { id: 42,  name: "League Two",          country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(42) },
  { id: 78,  name: "Bundesliga",          country: "Alemanha",       flag: "🇩🇪", type: "domestic", logo: leaguelogo(78) },
  { id: 79,  name: "2. Bundesliga",       country: "Alemanha",       flag: "🇩🇪", type: "domestic", logo: leaguelogo(79) },
  { id: 80,  name: "3. Liga",             country: "Alemanha",       flag: "🇩🇪", type: "domestic", logo: leaguelogo(80) },
  { id: 61,  name: "Ligue 1",             country: "França",         flag: "🇫🇷", type: "domestic", logo: leaguelogo(61) },
  { id: 62,  name: "Ligue 2",             country: "França",         flag: "🇫🇷", type: "domestic", logo: leaguelogo(62) },
  { id: 135, name: "Serie A",             country: "Itália",         flag: "🇮🇹", type: "domestic", logo: leaguelogo(135) },
  { id: 136, name: "Serie B",             country: "Itália",         flag: "🇮🇹", type: "domestic", logo: leaguelogo(136) },
  { id: 140, name: "LaLiga",              country: "Espanha",        flag: "🇪🇸", type: "domestic", logo: leaguelogo(140) },
  { id: 141, name: "LaLiga 2",            country: "Espanha",        flag: "🇪🇸", type: "domestic", logo: leaguelogo(141) },
  { id: 88,  name: "Eredivisie",          country: "Holanda",        flag: "🇳🇱", type: "domestic", logo: leaguelogo(88) },
  { id: 94,  name: "Liga Portugal",       country: "Portugal",       flag: "🇵🇹", type: "domestic", logo: leaguelogo(94) },
  { id: 128, name: "Liga Profesional",    country: "Argentina",      flag: "🇦🇷", type: "domestic", logo: leaguelogo(128) },
  { id: 144, name: "Pro League",          displayName: "Belgian Pro League", country: "Bélgica", flag: "🇧🇪", type: "domestic", logo: leaguelogo(144) },
  { id: 169, name: "Super League",        displayName: "Chinese Super League", country: "China", flag: "🇨🇳", type: "domestic", logo: leaguelogo(169) },
  { id: 179, name: "Premiership",         displayName: "Scottish Premiership", country: "Escócia", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", type: "domestic", logo: leaguelogo(179) },
  { id: 188, name: "A-League",            country: "Austrália",      flag: "🇦🇺", type: "domestic", logo: leaguelogo(188) },
  { id: 207, name: "Super League",        displayName: "Super League Suica", country: "Suica", flag: "🇨🇭", type: "domestic", logo: leaguelogo(207) },
  { id: 218, name: "Bundesliga",          displayName: "Bundesliga Austria", country: "Austria", flag: "🇦🇹", type: "domestic", logo: leaguelogo(218) },
  { id: 253, name: "MLS",                 country: "EUA",            flag: "🇺🇸", type: "domestic", logo: leaguelogo(253) },
  { id: 283, name: "Liga 1",              displayName: "Liga 1 Romania", country: "Romania", flag: "🇷🇴", type: "domestic", logo: leaguelogo(283) },
  { id: 292, name: "K League 1",          country: "Coreia do Sul",  flag: "🇰🇷", type: "domestic", logo: leaguelogo(292) },
  { id: 307, name: "Saudi Pro League",    country: "Arabia Saudita", flag: "🇸🇦", type: "domestic", logo: leaguelogo(307) },
  { id: 357, name: "League of Ireland",   country: "Irlanda",        flag: "🇮🇪", type: "domestic", logo: leaguelogo(357) },
  { id: 106, name: "Ekstraklasa",         country: "Polonia",        flag: "🇵🇱", type: "domestic", logo: leaguelogo(106) },
  { id: 113, name: "Allsvenskan",         country: "Suecia",         flag: "🇸🇪", type: "domestic", logo: leaguelogo(113) },
  { id: 103, name: "Eliteserien",         country: "Noruega",        flag: "🇳🇴", type: "domestic", logo: leaguelogo(103) },
  { id: 119, name: "Superliga",           displayName: "Superliga Dinamarca", country: "Dinamarca", flag: "🇩🇰", type: "domestic", logo: leaguelogo(119) },
  { id: 203, name: "Süper Lig",           country: "Turquia",        flag: "🇹🇷", type: "domestic", logo: leaguelogo(203) },
  // Restante da Europa
  { id: 197, name: "Super League",        displayName: "Super League Grécia",   country: "Grécia",         flag: "🇬🇷", type: "domestic", logo: leaguelogo(197) },
  { id: 271, name: "Nemzeti Bajnokság I", country: "Hungria",        flag: "🇭🇺", type: "domestic", logo: leaguelogo(271) },
  { id: 419, name: "Premyer Liqa",        country: "Azerbaijão",     flag: "🇦🇿", type: "domestic", logo: leaguelogo(419) },
  { id: 210, name: "HNL",                 displayName: "Hrvatska Nogometna Liga", country: "Croácia",      flag: "🇭🇷", type: "domestic", logo: leaguelogo(210) },
  { id: 318, name: "1. Division",         displayName: "Division Chipre",        country: "Chipre",        flag: "🇨🇾", type: "domestic", logo: leaguelogo(318) },
  { id: 345, name: "První liga",          country: "República Tcheca", flag: "🇨🇿", type: "domestic", logo: leaguelogo(345) },
  { id: 244, name: "Veikkausliiga",       country: "Finlândia",      flag: "🇫🇮", type: "domestic", logo: leaguelogo(244) },
  { id: 333, name: "Premier League",      displayName: "Premier League Ucrânia", country: "Ucrânia",       flag: "🇺🇦", type: "domestic", logo: leaguelogo(333) },
  // Américas
  { id: 71,  name: "Série A",             displayName: "Série A Brasil",         aliases: ["Brasileirão", "Campeonato Brasileiro", "Brasileirão Série A"], country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(71) },
  { id: 72,  name: "Série B",             displayName: "Série B Brasil",         aliases: ["Brasileirão Série B"], country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(72) },
  { id: 75,  name: "Série C",             displayName: "Série C Brasil",         aliases: ["Brasileirão Série C"], country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(75) },
  { id: 76,  name: "Série D",             displayName: "Série D Brasil",         aliases: ["Brasileirão Série D"], country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(76) },
  { id: 265, name: "Primera División",    displayName: "Primera División Chile",  country: "Chile",         flag: "🇨🇱", type: "domestic", logo: leaguelogo(265) },
  { id: 239, name: "Categoría Primera A", country: "Colômbia",       flag: "🇨🇴", type: "domestic", logo: leaguelogo(239) },
  { id: 250, name: "División Profesional",displayName: "División Profesional Paraguai", country: "Paraguai", flag: "🇵🇾", type: "domestic", logo: leaguelogo(250) },
  { id: 268, name: "Primera División",    displayName: "Primera División Uruguai", country: "Uruguai",     flag: "🇺🇾", type: "domestic", logo: leaguelogo(268) },
  { id: 344, name: "División Profesional",displayName: "División Profesional Bolívia", country: "Bolívia",  flag: "🇧🇴", type: "domestic", logo: leaguelogo(344) },
  { id: 242, name: "Serie A",             displayName: "Serie A Equador",        country: "Equador",       flag: "🇪🇨", type: "domestic", logo: leaguelogo(242) },
  { id: 281, name: "Liga 1",              displayName: "Liga 1 Peru",            country: "Peru",          flag: "🇵🇪", type: "domestic", logo: leaguelogo(281) },
  { id: 299, name: "Primera División",    displayName: "Primera División Venezuela", country: "Venezuela",  flag: "🇻🇪", type: "domestic", logo: leaguelogo(299) },
  // Ásia e Oceania
  { id: 301, name: "Pro League",          displayName: "UAE Pro League",         country: "Emirados Árabes", flag: "🇦🇪", type: "domestic", logo: leaguelogo(301) },
  { id: 323, name: "Super League",        displayName: "Indian Super League",    country: "Índia",         flag: "🇮🇳", type: "domestic", logo: leaguelogo(323) },
  { id: 296, name: "Thai League 1",       country: "Tailândia",      flag: "🇹🇭", type: "domestic", logo: leaguelogo(296) },
];

// International league IDs from API-Football (confirmed in pre-testing, season=2025):
//   id:2   = UEFA Champions League    → 82 teams (82 is team count, NOT the league ID)
//   id:3   = UEFA Europa League       → 77 teams
//   id:848 = UEFA Conference League   → 164 teams
//   id:13  = CONMEBOL Libertadores    → 47 teams
// ID 14 (CONMEBOL Sudamericana) is intentionally EXCLUDED — returns European U19 youth
// teams (bad data confirmed across season 2024 and 2025).
export const INTERNATIONAL_LEAGUES: LeagueInfo[] = [
  { id: 2,   name: "UEFA Champions League",    displayName: "Champions League",  country: "Europa",         flag: "🏆", type: "international", logo: leaguelogo(2) },
  { id: 3,   name: "UEFA Europa League",       displayName: "Europa League",     country: "Europa",         flag: "🥈", type: "international", logo: leaguelogo(3) },
  { id: 848, name: "UEFA Conference League",   displayName: "Conference League", country: "Europa",         flag: "🥉", type: "international", logo: leaguelogo(848) },
  { id: 13,  name: "CONMEBOL Libertadores",    displayName: "Libertadores",      country: "America do Sul", flag: "🌎", type: "international", logo: leaguelogo(13) },
];

export const DOMESTIC_CUPS: LeagueInfo[] = [
  // England
  { id: 45,  name: "FA Cup",              country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(45) },
  { id: 48,  name: "Carabao Cup",         country: "Inglaterra",     flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", type: "domestic", logo: leaguelogo(48) },
  // Spain
  { id: 143, name: "Copa del Rey",        country: "Espanha",        flag: "🇪🇸", type: "domestic", logo: leaguelogo(143) },
  // Italy
  { id: 137, name: "Coppa Italia",        country: "Itália",         flag: "🇮🇹", type: "domestic", logo: leaguelogo(137) },
  // Germany
  { id: 81,  name: "DFB-Pokal",           country: "Alemanha",       flag: "🇩🇪", type: "domestic", logo: leaguelogo(81) },
  // France
  { id: 66,  name: "Coupe de France",     country: "França",         flag: "🇫🇷", type: "domestic", logo: leaguelogo(66) },
  // Portugal
  { id: 79,  name: "Taça de Portugal",    country: "Portugal",       flag: "🇵🇹", type: "domestic", logo: leaguelogo(79) },
  // Netherlands
  { id: 90,  name: "KNVB Beker",          country: "Holanda",        flag: "🇳🇱", type: "domestic", logo: leaguelogo(90) },
  // Scotland
  { id: 572, name: "Scottish Cup",        country: "Escócia",        flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", type: "domestic", logo: leaguelogo(572) },
  { id: 573, name: "Scottish League Cup", country: "Escócia",        flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", type: "domestic", logo: leaguelogo(573) },
  // Brazil
  { id: 73,  name: "Copa do Brasil",      country: "Brasil",         flag: "🇧🇷", type: "domestic", logo: leaguelogo(73) },
  // Argentina
  { id: 131, name: "Copa Argentina",      country: "Argentina",      flag: "🇦🇷", type: "domestic", logo: leaguelogo(131) },
  // Turkey
  { id: 156, name: "Turkish Cup",         country: "Turquia",        flag: "🇹🇷", type: "domestic", logo: leaguelogo(156) },
  // Belgium
  { id: 526, name: "Croky Cup",           country: "Bélgica",        flag: "🇧🇪", type: "domestic", logo: leaguelogo(526) },
  // USA
  { id: 686, name: "US Open Cup",         country: "EUA",            flag: "🇺🇸", type: "domestic", logo: leaguelogo(686) },
  // CONMEBOL
  { id: 13,  name: "CONMEBOL Libertadores", country: "América do Sul", flag: "🌎", type: "international", logo: leaguelogo(13) },
];

// Brazilian state championships + regional/national cups — COMPETITION-ONLY
// entries (registration autocomplete + logos); they never drive club fetching.
// Every id below was verified against /admin/football-leagues?country=Brazil.
export const BRAZIL_STATE_AND_REGIONAL: LeagueInfo[] = [
  // Estaduais (1ª divisão)
  { id: 475, name: "Campeonato Paulista",        displayName: "Paulistão",  country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(475) },
  { id: 624, name: "Campeonato Carioca",         country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(624) },
  { id: 629, name: "Campeonato Mineiro",         country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(629) },
  { id: 477, name: "Campeonato Gaúcho",          country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(477) },
  { id: 606, name: "Campeonato Paranaense",      country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(606) },
  { id: 604, name: "Campeonato Catarinense",     country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(604) },
  { id: 602, name: "Campeonato Baiano",          country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(602) },
  { id: 622, name: "Campeonato Pernambucano",    country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(622) },
  { id: 609, name: "Campeonato Cearense",        country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(609) },
  { id: 628, name: "Campeonato Goiano",          country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(628) },
  { id: 627, name: "Campeonato Paraense",        country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(627) },
  { id: 616, name: "Campeonato Potiguar",        country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(616) },
  { id: 603, name: "Campeonato Paraibano",       country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(603) },
  { id: 626, name: "Campeonato Sergipano",       country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(626) },
  { id: 77,  name: "Campeonato Alagoano",        country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(77) },
  { id: 608, name: "Campeonato Maranhense",      country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(608) },
  { id: 621, name: "Campeonato Piauiense",       country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(621) },
  { id: 610, name: "Campeonato Brasiliense",     displayName: "Candangão",  country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(610) },
  { id: 611, name: "Campeonato Capixaba",        country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(611) },
  { id: 630, name: "Campeonato Matogrossense",   country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(630) },
  { id: 623, name: "Campeonato Sul-Matogrossense", country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(623) },
  { id: 522, name: "Campeonato Amazonense",      country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(522) },
  { id: 520, name: "Campeonato Acreano",         country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(520) },
  { id: 521, name: "Campeonato Amapaense",       country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(521) },
  { id: 615, name: "Campeonato Rondoniense",     country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(615) },
  { id: 607, name: "Campeonato Roraimense",      country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(607) },
  { id: 631, name: "Campeonato Tocantinense",    country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(631) },
  // Copas regionais e nacionais
  { id: 612,  name: "Copa do Nordeste",          country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(612) },
  { id: 843,  name: "Copa Verde",                country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(843) },
  { id: 632,  name: "Supercopa do Brasil",       country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(632) },
  { id: 1223, name: "Copa Norte",                country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(1223) },
  { id: 1224, name: "Copa Sul-Sudeste",          country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(1224) },
  { id: 1225, name: "Copa Centro-Oeste",         country: "Brasil", flag: "🇧🇷", type: "domestic", logo: leaguelogo(1225) },
  // Continental — competition-only here: the old id:14 TEAM data problem was
  // about club fetching, which this list never does.
  { id: 14,   name: "CONMEBOL Sudamericana",     displayName: "Sudamericana", country: "América do Sul", flag: "🌎", type: "international", logo: leaguelogo(14) },
];

export const ALL_LEAGUES: LeagueInfo[] = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];

export const ALL_COMPETITIONS: LeagueInfo[] = [
  ...DOMESTIC_LEAGUES,
  ...INTERNATIONAL_LEAGUES,
  ...DOMESTIC_CUPS,
  ...BRAZIL_STATE_AND_REGIONAL,
];

export const LEAGUE_BY_ID: Map<number, LeagueInfo> = new Map(
  ALL_LEAGUES.map((l) => [l.id, l])
);

// ── Competition lookup helpers ────────────────────────────────────────────────

let _byNameMap: Map<string, LeagueInfo> | null = null;

function getByNameMap(): Map<string, LeagueInfo> {
  if (_byNameMap) return _byNameMap;
  _byNameMap = new Map<string, LeagueInfo>();
  // Pass 1 — EXACT lowercase keys (accents kept). These always win: "Série A"
  // (Brasil) and "Serie A" (Itália) are different competitions and normalizing
  // both to "serie a" made Italy (earlier in the catalog) shadow Brazil.
  for (const l of ALL_COMPETITIONS) {
    const nameKey = l.name.toLowerCase();
    if (!_byNameMap.has(nameKey)) _byNameMap.set(nameKey, l);
    if (l.displayName) {
      const displayKey = l.displayName.toLowerCase();
      if (!_byNameMap.has(displayKey)) _byNameMap.set(displayKey, l);
    }
  }
  // Pass 2 — accent-stripped keys as FALLBACK only (typed without accents,
  // e.g. "campeonato gaucho"), never overriding an exact key.
  for (const l of ALL_COMPETITIONS) {
    const nameKey = normText(l.name);
    if (!_byNameMap.has(nameKey)) _byNameMap.set(nameKey, l);
    if (l.displayName) {
      const displayKey = normText(l.displayName);
      if (!_byNameMap.has(displayKey)) _byNameMap.set(displayKey, l);
    }
  }
  // Pass 3 — explicit aliases ("Brasileirão" → Série A Brasil).
  for (const l of ALL_COMPETITIONS) {
    for (const alias of l.aliases ?? []) {
      const aliasKey = normText(alias);
      if (!_byNameMap.has(aliasKey)) _byNameMap.set(aliasKey, l);
    }
  }
  return _byNameMap;
}

/** Returns the LeagueInfo for a competition matched by name (case-insensitive), or null. */
export function getCompetitionByName(name: string): LeagueInfo | null {
  return getByNameMap().get(name.toLowerCase()) ?? getByNameMap().get(normText(name)) ?? null;
}

/** Returns the logo URL for a competition matched by name, or null. */
export function getCompetitionLogoByName(name: string): string | null {
  return (getByNameMap().get(name.toLowerCase()) ?? getByNameMap().get(normText(name)))?.logo ?? null;
}

export function isEuropeanCompetition(name: string): boolean {
  return INTERNATIONAL_LEAGUES.some((l) => l.name.toLowerCase() === name.toLowerCase());
}

export function isDomesticCupCompetition(name: string): boolean {
  return DOMESTIC_CUPS.some((l) => l.name.toLowerCase() === name.toLowerCase());
}

export function isDomesticLeagueCompetition(name: string): boolean {
  return DOMESTIC_LEAGUES.some((l) => l.name.toLowerCase() === name.toLowerCase());
}

export const APIFOOTBALL_TO_FC26_NAME: Record<string, string> = {
  // ── Serie A ───────────────────────────────────────────────────────────────
  "Lazio":                       "Latium",          // ainda usa nome genérico no EA FC 26
  "Atalanta":                    "Bergamo Calcio",
  "AC Milan":                    "Milan",            // licença real no EA FC 26
  // "Inter" é match direto em msmc.cc (sem mapeamento necessário)
  // ── Ligue 1 ───────────────────────────────────────────────────────────────
  "Paris Saint Germain":         "Paris SG",
  "Paris Saint-Germain":         "Paris SG",
  "Olympique de Marseille":      "Marseille",
  "Olympique Lyonnais":          "Lyon",
  "OGC Nice":                    "Nice",
  "Stade Rennais FC":            "Stade Rennais",
  "RC Strasbourg Alsace":        "Strasbourg",
  "AS Saint-Étienne":            "AS Saint-Etienne",
  // ── Premier League ────────────────────────────────────────────────────────
  "Tottenham":                   "Spurs",
  "Tottenham Hotspur":           "Spurs",
  "Manchester United":           "Manchester Utd",
  "Newcastle United":            "Newcastle",
  "West Ham United":             "West Ham",
  "West Ham":                    "West Ham",
  "Wolverhampton Wanderers":     "Wolves",
  "Wolves":                      "Wolves",
  "AFC Bournemouth":             "Bournemouth",
  "Brighton & Hove Albion":      "Brighton",
  "Nottingham Forest":           "Nottm Forest",
  "Sheffield United":            "Sheffield Utd",
  "Leeds United":                "Leeds Utd",
  "Leicester":                   "Leicester City",
  // ── Bundesliga ────────────────────────────────────────────────────────────
  "Bayern München":              "Bayern",
  "Bayer Leverkusen":            "Leverkusen",
  "Eintracht Frankfurt":         "Frankfurt",
  "Borussia Mönchengladbach":    "Borussia M'gladbach",
  "Union Berlin":                "1. FC Union Berlin",
  "SC Freiburg":                 "SC Freiburg",
  "FC Augsburg":                 "FC Augsburg",
  // ── La Liga ───────────────────────────────────────────────────────────────
  "Atletico Madrid":             "Atlético de Madrid",
  "Atlético de Madrid":          "Atlético de Madrid",
  // ── Eredivisie ────────────────────────────────────────────────────────────
  "PSV Eindhoven":               "PSV",
  "AZ Alkmaar":                  "AZ",
  // ── Primeira Liga ─────────────────────────────────────────────────────────
  "SL Benfica":                  "Benfica",
  "Los Angeles FC":              "LAFC",
  "Vasco DA Gama":               "Vasco",
  "Botafogo FR":                 "Botafogo",
  "Cruzeiro":                    "Cruzeiro",
  "EC Bahia":                    "Bahia",
  "Fortaleza EC":                "Fortaleza",
  "Celta de Vigo":               "Celta Vigo",
  "Derby County":                "Derby County",
  "Derby":                       "Derby County",
  "Stoke City":                  "Stoke City",
  "Coventry City":               "Coventry City",
  "Blackburn Rovers":            "Blackburn Rovers",
  "Swansea City":                "Swansea City",
  "Bristol City":                "Bristol City",
  "Queens Park Rangers":         "QPR",
  "West Bromwich":               "West Brom",
  "West Bromwich Albion":        "West Brom",
  "Hull City":                   "Hull City",
  "Preston North End":           "Preston North End",
  "Plymouth Argyle":             "Plymouth Argyle",
  "Cardiff City":                "Cardiff City",
  "Sheffield Wednesday":         "Sheffield Wednesday",
  "Portsmouth FC":               "Portsmouth",
  "Oxford United":               "Oxford United",
  "Birmingham City":             "Birmingham City",
  "Wigan Athletic":              "Wigan Athletic",
  "Bolton Wanderers":            "Bolton Wanderers",
  "Charlton Athletic":           "Charlton Athletic",
  "Peterborough United":         "Peterborough United",
  "Cambridge United":            "Cambridge United",
  "Huddersfield Town":           "Huddersfield Town",
  "Rotherham United":            "Rotherham United",
  "Wycombe Wanderers":           "Wycombe Wanderers",
  "Exeter City":                 "Exeter City",
  "Northampton Town":            "Northampton Town",
  "Shrewsbury Town":             "Shrewsbury Town",
  "Fleetwood Town":              "Fleetwood Town",
  "Burton Albion":               "Burton Albion",
  "Mansfield Town":              "Mansfield Town",
  "Stockport County":            "Stockport County",
  "Doncaster Rovers":            "Doncaster Rovers",
  "Crewe Alexandra":             "Crewe Alexandra",
  "Crawley Town":                "Crawley Town",
  "Newport County":              "Newport County",
  "Tranmere Rovers":             "Tranmere Rovers",
  "Harrogate Town":              "Harrogate Town",
  "Accrington Stanley":          "Accrington Stanley",
  "Colchester United":           "Colchester United",
  "Barrow AFC":                  "Barrow",
  "Sutton United":               "Sutton United",
  "Wrexham AFC":                 "Wrexham",

  // 2. Bundesliga
  "Hamburger SV":                "Hamburger SV",
  "FC Schalke 04":               "Schalke 04",
  "Hertha Berlin":               "Hertha BSC",
  "1. FC Nürnberg":              "1. FC Nürnberg",
  "Fortuna Dusseldorf":          "Fortuna Düsseldorf",
  "Fortuna Düsseldorf":          "Fortuna Düsseldorf",
  "SC Paderborn 07":             "SC Paderborn 07",
  "1. FC Kaiserslautern":        "1. FC Kaiserslautern",
  "Karlsruher SC":               "Karlsruher SC",
  "SV Darmstadt 98":             "SV Darmstadt 98",
  "SpVgg Greuther Furth":        "SpVgg Greuther Fürth",
  "Dynamo Dresden":              "Dynamo Dresden",
  "SG Dynamo Dresden":           "Dynamo Dresden",
  "1. FC Magdeburg":             "FC Magdeburg",
  "Eintracht Braunschweig":      "Eintracht Braunschweig",
  "SV Elversberg":               "SV Elversberg",
  "SSV Ulm 1846":                "SSV Ulm 1846",
  "Preussen Munster":            "Preußen Münster",
  "Jahn Regensburg":             "Jahn Regensburg",

  // Ligue 1
  "Stade de Reims":              "Stade de Reims",
  "Montpellier HSC":             "Montpellier HSC",
  "FC Nantes":                   "FC Nantes",
  "Toulouse FC":                 "Toulouse FC",
  "AJ Auxerre":                  "AJ Auxerre",
  "Angers SCO":                  "Angers SCO",
  "Le Havre AC":                 "Le Havre AC",
  "Stade Brestois 29":           "Stade Brestois 29",

  // Serie B (2025/26)
  "Sampdoria":                   "Sampdoria",
  "UC Sampdoria":                "Sampdoria",
  "Bari":                        "SSC Bari",
  "SSC Bari":                    "SSC Bari",
  "Cesena":                      "Cesena",
  "AC Cesena":                   "Cesena",
  "Empoli":                      "Empoli FC",
  "Empoli FC":                   "Empoli FC",
  "Frosinone":                   "Frosinone Calcio",
  "Frosinone Calcio":            "Frosinone Calcio",
  "Spezia":                      "Spezia Calcio",
  "Spezia Calcio":               "Spezia Calcio",
  "Venezia":                     "Venezia FC",
  "Venezia FC":                  "Venezia FC",
  "Palermo":                     "Palermo",
  "US Palermo":                  "Palermo",
  "Pescara":                     "Pescara",
  "Delfino Pescara 1936":        "Pescara",
  "Virtus Entella":              "Virtus Entella",
  "AC Virtus Entella":           "Virtus Entella",
  "Avellino":                    "US Avellino",
  "US Avellino":                 "US Avellino",
  "Juve Stabia":                 "Juve Stabia",
  "SS Juve Stabia":              "Juve Stabia",
  "Padova":                      "Calcio Padova",
  "Calcio Padova":               "Calcio Padova",
  "FC Padova":                   "Calcio Padova",
  "Reggiana":                    "AC Reggiana",
  "AC Reggiana":                 "AC Reggiana",
  "Modena":                      "Modena FC",
  "Modena FC":                   "Modena FC",
  "Sudtirol":                    "FC Sudtirol",
  "FC Sudtirol":                 "FC Sudtirol",
  "Monza":                       "AC Monza",
  "AC Monza":                    "AC Monza",
  "Carrarese":                   "Carrarese Calcio",
  "Carrarese Calcio":            "Carrarese Calcio",
  "Catanzaro":                   "US Catanzaro 1929",
  "US Catanzaro 1929":           "US Catanzaro 1929",
  "Mantova":                     "Mantova 1911",
  "Mantova 1911":                "Mantova 1911",

  // Serie A extra aliases
  "Hellas Verona":               "Hellas Verona",
  "US Lecce":                    "US Lecce",
  "Como 1907":                   "Como 1907",
  "US Salernitana 1919":         "US Salernitana",
  "Parma Calcio 1913":           "Parma Calcio 1913",

  // LaLiga
  "Deportivo Alaves":            "Deportivo Alavés",
  "CA Osasuna":                  "CA Osasuna",
  "Getafe CF":                   "Getafe CF",
  "Rayo Vallecano":              "Rayo Vallecano",
  "UD Las Palmas":               "UD Las Palmas",
  "Cadiz CF":                    "Cádiz CF",
  "Real Valladolid":             "Real Valladolid",
  "RCD Espanyol":                "RCD Espanyol",
  "CD Leganes":                  "CD Leganés",

  // Eredivisie
  "FC Twente":                   "FC Twente",
  "FC Utrecht":                  "FC Utrecht",
  "SC Heerenveen":               "SC Heerenveen",
  "FC Groningen":                "FC Groningen",
  "Sparta Rotterdam":            "Sparta Rotterdam",
  "NEC Nijmegen":                "NEC Nijmegen",
  "Go Ahead Eagles":             "Go Ahead Eagles",
  "Heracles Almelo":             "Heracles Almelo",
  "RKC Waalwijk":                "RKC Waalwijk",
  "Fortuna Sittard":             "Fortuna Sittard",
  "PEC Zwolle":                  "PEC Zwolle",
  "Almere City FC":              "Almere City FC",
  "NAC Breda":                   "NAC Breda",

  // Liga Portugal
  "Vitoria de Guimaraes":        "Vitória SC",
  "Vitória SC":                  "Vitória SC",
  "Boavista FC":                 "Boavista FC",
  "Gil Vicente FC":              "Gil Vicente",
  "Moreirense FC":               "Moreirense",
  "FC Famalicao":                "Famalicão",
  "Rio Ave FC":                  "Rio Ave FC",
  "Casa Pia AC":                 "Casa Pia AC",
  "Estoril Praia":               "Estoril Praia",
  "FC Arouca":                   "FC Arouca",
  "CD Nacional":                 "CD Nacional",
  "Estrela Amadora":             "Estrela Amadora",
  "FC Vizela":                   "FC Vizela",
  "Santa Clara":                 "Santa Clara",

  // Belgian Pro League
  "KRC Genk":                    "KRC Genk",
  "Standard Liege":              "Standard Liège",
  "Standard de Liege":           "Standard Liège",
  "KAA Gent":                    "KAA Gent",
  "Royal Antwerp FC":            "Royal Antwerp FC",
  "Union Saint-Gilloise":        "Union Saint-Gilloise",
  "Cercle Brugge":               "Cercle Brugge",
  "KV Mechelen":                 "KV Mechelen",
  "OH Leuven":                   "OH Leuven",
  "Sporting Charleroi":          "Sporting Charleroi",
  "Sint-Truidense VV":           "Sint-Truiden",
  "KV Kortrijk":                 "KV Kortrijk",

  // Scottish Premiership
  "Heart Of Midlothian":         "Heart of Midlothian",
  "Hibernian FC":                "Hibernian",
  "Dundee United":               "Dundee United",
  "Dundee FC":                   "Dundee FC",
  "Motherwell FC":               "Motherwell",
  "St Mirren":                   "St Mirren",
  "Kilmarnock FC":               "Kilmarnock",
  "Ross County":                 "Ross County",
  "St Johnstone":                "St Johnstone",
  "Livingston FC":               "Livingston",

  // Turkish Süper Lig
  "Besiktas":                    "Beşiktaş",
  "Beşiktaş":                    "Beşiktaş",
  "Istanbul Basaksehir":         "İstanbul Başakşehir",
  "Başakşehir":                  "İstanbul Başakşehir",
  "Adana Demirspor":             "Adana Demirspor",
  "Galatasaray":                 "Galatasaray",
  "Fenerbahçe":                  "Fenerbahçe",
  "Trabzonspor":                 "Trabzonspor",
  "Alanyaspor":                  "Alanyaspor",
  "Antalyaspor":                 "Antalyaspor",
  "Kasımpaşa":                   "Kasımpaşa",
  "Kayserispor":                 "Kayserispor",
  "Konyaspor":                   "Konyaspor",
  "Gaziantep FK":                "Gaziantep FK",
  "Rizespor":                    "Rizespor",
  "Göztepe":                     "Göztepe",
  "Eyüpspor":                    "Eyüpspor",
  "Fatih Karagümrük":            "Fatih Karagümrük",
  "Samsunspor":                  "Samsunspor",
  "Gençlerbirliği S.K.":         "Gençlerbirliği",
  "Gençlerbirliği":              "Gençlerbirliği",
  "Kocaelispor":                 "Kocaelispor",

  // Saudi Pro League
  "Al-Shabab":                   "Al Shabab",
  "Al-Fateh":                    "Al Fateh",
  "Al-Taawoun":                  "Al Taawoun",
  "Al-Raed":                     "Al Raed",
  "Al-Feiha":                    "Al Feiha",
  "Al-Ettifaq":                  "Al Ettifaq",
  "Al-Khaleej":                  "Al Khaleej",
  "Al-Wehda":                    "Al Wehda",
  "Al-Okhdood":                  "Al Okhdood",

  // Argentine
  "Racing Club":                 "Racing Club",
  "Club Atletico Independiente": "Independiente",
  "San Lorenzo":                 "San Lorenzo",
  "Velez Sarsfield":             "Vélez Sarsfield",
  "Rosario Central":             "Rosario Central",
  "Newell's Old Boys":           "Newell's Old Boys",
  "Estudiantes de La Plata":     "Estudiantes",
  "Club Atletico Lanus":         "Lanús",
  "Talleres Cordoba":            "Talleres Córdoba",
  "Defensa Y Justicia":          "Defensa y Justicia",
  "Argentinos Juniors":          "Argentinos Juniors",
  "Godoy Cruz":                  "Godoy Cruz",

  // Swiss Super League
  "BSC Young Boys":              "BSC Young Boys",
  "FC Basel 1893":               "FC Basel",
  "FC Zurich":                   "FC Zürich",
  "Grasshopper Club Zurich":     "Grasshopper Club",
  "FC Lugano":                   "FC Lugano",
  "FC Luzern":                   "FC Luzern",
  "Servette FC":                 "Servette FC",
  "FC St. Gallen":               "FC St. Gallen",
  "FC Sion":                     "FC Sion",
  "FC Winterthur":               "FC Winterthur",

  // Austrian Bundesliga
  "Red Bull Salzburg":           "RB Salzburg",
  "SK Sturm Graz":               "SK Sturm Graz",
  "SK Rapid Wien":               "SK Rapid Wien",
  "FK Austria Wien":             "FK Austria Wien",
  "LASK Linz":                   "LASK",
  "Wolfsberger AC":              "Wolfsberger AC",
  "TSV Hartberg":                "TSV Hartberg",
  "SCR Altach":                  "SCR Altach",
  "WSG Tirol":                   "WSG Tirol",
  "SV Ried":                     "SV Ried",
  "Blau-Weiß Linz":             "Blau-Weiß Linz",
  "Grazer AK 1902":              "Grazer AK",

  // Scandinavia
  "Malmo FF":                    "Malmö FF",
  "Djurgardens IF":              "Djurgårdens IF",
  "IF Elfsborg":                 "IF Elfsborg",
  "Hammarby IF":                 "Hammarby IF",
  "BK Hacken":                   "BK Häcken",
  "Bodo/Glimt":                  "Bodø/Glimt",
  "FK Bodo/Glimt":               "Bodø/Glimt",
  "Molde FK":                    "Molde FK",
  "Viking FK":                   "Viking FK",
  "FC Kobenhavn":                "FC København",
  "FC Copenhagen":               "FC København",
  "FC Midtjylland":              "FC Midtjylland",
  "Brondby IF":                  "Brøndby IF",
  "FC Nordsjaelland":            "FC Nordsjælland",

  // Polish Ekstraklasa
  "Legia Warszawa":              "Legia Warszawa",
  "Lech Poznan":                 "Lech Poznań",
  "Rakow Czestochowa":           "Raków Częstochowa",
  "Jagiellonia Bialystok":       "Jagiellonia Białystok",
  "Pogon Szczecin":              "Pogoń Szczecin",

  // MLS
  "New York Red Bulls":          "New York Red Bulls",
  "Columbus Crew":               "Columbus Crew",
  "Toronto FC":                  "Toronto FC",
  "CF Montreal":                 "CF Montréal",
  "Philadelphia Union":          "Philadelphia Union",
  "DC United":                   "D.C. United",
  "Chicago Fire FC":             "Chicago Fire",
  "Nashville SC":                "Nashville SC",
  "Charlotte FC":                "Charlotte FC",
  "Austin FC":                   "Austin FC",
  "Houston Dynamo FC":           "Houston Dynamo",
  "FC Dallas":                   "FC Dallas",
  "Colorado Rapids":             "Colorado Rapids",
  "Real Salt Lake":              "Real Salt Lake",
  "Sporting Kansas City":        "Sporting KC",
  "Minnesota United FC":         "Minnesota United",
  "San Jose Earthquakes":        "San Jose Earthquakes",
  "Vancouver Whitecaps FC":      "Vancouver Whitecaps",
  "Orlando City SC":             "Orlando City",
  "St. Louis City SC":           "St. Louis City SC",
  "FC Cincinnati":               "FC Cincinnati",

  // Brasileirão
  "Athletico Paranaense":        "Athletico-PR",
  "Cuiaba":                      "Cuiabá",
  "Red Bull Bragantino":         "Red Bull Bragantino",
  "Ceara SC":                    "Ceará SC",
  "Sport Recife":                "Sport Recife",
  "EC Vitoria":                  "Vitória",
  "Mirassol FC":                 "Mirassol",

  // Romanian Liga 1
  "FCSB":                        "FCSB",
  "CFR Cluj":                    "CFR Cluj",
  "Rapid Bucuresti":             "Rapid Bucuresti",
  "FC U Craiova":                "Universitatea Craiova",

  // Liga MX
  "CF Monterrey":                "CF Monterrey",
  "Tigres UANL":                 "Tigres UANL",
  "Club Universidad Nacional":   "UNAM Pumas",
  "Santos Laguna":               "Santos Laguna",
  "Deportivo Toluca":            "Deportivo Toluca",
  "Club Leon":                   "Club León",
  "CF Pachuca":                  "CF Pachuca",
  "Puebla FC":                   "Puebla FC",
  "Mazatlan FC":                 "Mazatlán FC",

  // Bundesliga (remaining)
  "1. FSV Mainz 05":             "1. FSV Mainz 05",
  "TSG 1899 Hoffenheim":         "TSG Hoffenheim",
  "TSG Hoffenheim":              "TSG Hoffenheim",
  "1. FC Heidenheim 1846":       "FC Heidenheim",
  "FC Heidenheim":               "FC Heidenheim",
  "VfL Bochum 1848":             "VfL Bochum",
  "VfL Bochum":                  "VfL Bochum",
  "Holstein Kiel":               "SV Holstein Kiel",
};
