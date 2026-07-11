// ─────────────────────────────────────────────────────────────────────────────
// Self-contained catalog of national teams. We DON'T rely on a live api-football
// search here (it can be empty when the key is missing/exhausted) — this list is
// instant, offline and reliable. Crests are country flags (flagcdn), which is
// exactly how national teams are represented anyway. The api-football team id is
// resolved best-effort elsewhere (for the auto-squad), independent of this.
// ─────────────────────────────────────────────────────────────────────────────

import { proxyImageUrl } from "./proxyImage";
import { getEffectiveToken } from "./authToken";

export interface NationalTeamEntry {
  code: string;          // ISO 3166-1 alpha-2 (lowercase)
  en: string;
  pt: string;
  aliases?: string[];    // extra spellings/demonyms for matching a player's nationality
}

// Flag image (reliable CDN, no API key). h60 keeps it crisp at crest sizes.
export function flagUrl(code: string): string {
  return `https://flagcdn.com/h120/${code.toLowerCase()}.png`;
}

// api-football team ids for national teams. The crest CDN (media.api-sports.io)
// serves these WITHOUT an API key, so we get the real federation badge (CBF, FA,
// etc.) offline; the id also lets us pull the current squad when the key is live.
const AF_IDS: Record<string, number> = {
  br: 6, ar: 26, fr: 2, "gb-eng": 10, es: 9, de: 25, pt: 27, it: 768, nl: 1118, be: 1,
  hr: 3, uy: 7, co: 8, mx: 16, us: 2384, jp: 12, kr: 17, pl: 24, ch: 15, dk: 21,
  "gb-wls": 767, sn: 13, rs: 14, ma: 31, ng: 19, gh: 1504, cm: 1530, eg: 32, au: 20,
  ca: 2385, sa: 23, ir: 22, ec: 2382, cl: 2379,
};

export function nationalTeamAfId(code: string): number {
  return AF_IDS[code] ?? 0;
}

// Real federation crest when we know the api-football id; flag otherwise.
// media.api-sports.io blocks direct browser requests (hotlink protection), so
// the crest MUST go through the backend image proxy — the raw URL renders as a
// broken image in production.
export function crestUrl(code: string): string {
  const id = AF_IDS[code];
  return id ? proxyImageUrl(`https://media.api-sports.io/football/teams/${id}.png`) : flagUrl(code);
}

// Emoji flag from the ISO code (fallback when the image can't load).
export function emojiFlag(code: string): string {
  try {
    return code.toUpperCase().replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
  } catch { return "🏳️"; }
}

export const NATIONAL_TEAMS: NationalTeamEntry[] = [
  { code: "br", en: "Brazil", pt: "Brasil", aliases: ["brasileiro", "brasileira", "brazilian"] },
  { code: "ar", en: "Argentina", pt: "Argentina", aliases: ["argentino", "argentina", "argentine"] },
  { code: "pt", en: "Portugal", pt: "Portugal", aliases: ["portugues", "português", "portuguese", "luso"] },
  { code: "es", en: "Spain", pt: "Espanha", aliases: ["espanhol", "spanish", "españa", "espana"] },
  { code: "fr", en: "France", pt: "França", aliases: ["frances", "francês", "french", "francia"] },
  { code: "de", en: "Germany", pt: "Alemanha", aliases: ["alemao", "alemão", "german", "deutschland"] },
  { code: "gb-eng", en: "England", pt: "Inglaterra", aliases: ["ingles", "inglês", "english", "england"] },
  { code: "it", en: "Italy", pt: "Itália", aliases: ["italiano", "italian", "italia"] },
  { code: "nl", en: "Netherlands", pt: "Holanda", aliases: ["holandes", "holandês", "dutch", "paises baixos", "países baixos", "netherlands"] },
  { code: "be", en: "Belgium", pt: "Bélgica", aliases: ["belga", "belgian", "belgica"] },
  { code: "hr", en: "Croatia", pt: "Croácia", aliases: ["croata", "croatian", "croacia"] },
  { code: "uy", en: "Uruguay", pt: "Uruguai", aliases: ["uruguaio", "uruguayan"] },
  { code: "co", en: "Colombia", pt: "Colômbia", aliases: ["colombiano", "colombian", "colombia"] },
  { code: "mx", en: "Mexico", pt: "México", aliases: ["mexicano", "mexican", "mexico"] },
  { code: "us", en: "United States", pt: "Estados Unidos", aliases: ["americano", "american", "usa", "eua", "united states"] },
  { code: "cl", en: "Chile", pt: "Chile", aliases: ["chileno", "chilean"] },
  { code: "pe", en: "Peru", pt: "Peru", aliases: ["peruano", "peruvian"] },
  { code: "ec", en: "Ecuador", pt: "Equador", aliases: ["equatoriano", "ecuadorian", "ecuador"] },
  { code: "py", en: "Paraguay", pt: "Paraguai", aliases: ["paraguaio", "paraguayan"] },
  { code: "bo", en: "Bolivia", pt: "Bolívia", aliases: ["boliviano", "bolivian", "bolivia"] },
  { code: "ve", en: "Venezuela", pt: "Venezuela", aliases: ["venezuelano", "venezuelan"] },
  { code: "pl", en: "Poland", pt: "Polônia", aliases: ["polones", "polonês", "polish", "polonia", "polônia"] },
  { code: "ch", en: "Switzerland", pt: "Suíça", aliases: ["suico", "suíço", "swiss", "suica", "suíça"] },
  { code: "dk", en: "Denmark", pt: "Dinamarca", aliases: ["dinamarques", "dinamarquês", "danish"] },
  { code: "se", en: "Sweden", pt: "Suécia", aliases: ["sueco", "swedish", "suecia"] },
  { code: "no", en: "Norway", pt: "Noruega", aliases: ["norueges", "norueguês", "norwegian"] },
  { code: "at", en: "Austria", pt: "Áustria", aliases: ["austriaco", "austríaco", "austrian", "austria"] },
  { code: "gb-wls", en: "Wales", pt: "País de Gales", aliases: ["gales", "welsh", "wales"] },
  { code: "gb-sct", en: "Scotland", pt: "Escócia", aliases: ["escoces", "escocês", "scottish", "scotland"] },
  { code: "ie", en: "Ireland", pt: "Irlanda", aliases: ["irlandes", "irlandês", "irish"] },
  { code: "rs", en: "Serbia", pt: "Sérvia", aliases: ["servio", "sérvio", "serbian", "servia"] },
  { code: "ua", en: "Ukraine", pt: "Ucrânia", aliases: ["ucraniano", "ukrainian", "ucrania"] },
  { code: "tr", en: "Turkey", pt: "Turquia", aliases: ["turco", "turkish", "türkiye"] },
  { code: "gr", en: "Greece", pt: "Grécia", aliases: ["grego", "greek", "grecia"] },
  { code: "cz", en: "Czech Republic", pt: "República Tcheca", aliases: ["tcheco", "czech", "chequia"] },
  { code: "hu", en: "Hungary", pt: "Hungria", aliases: ["hungaro", "húngaro", "hungarian"] },
  { code: "ro", en: "Romania", pt: "Romênia", aliases: ["romeno", "romanian", "romenia"] },
  { code: "ru", en: "Russia", pt: "Rússia", aliases: ["russo", "russian", "russia"] },
  { code: "gb-nir", en: "Northern Ireland", pt: "Irlanda do Norte", aliases: ["northern ireland"] },
  { code: "is", en: "Iceland", pt: "Islândia", aliases: ["islandes", "icelandic", "islandia"] },
  { code: "fi", en: "Finland", pt: "Finlândia", aliases: ["finlandes", "finnish"] },
  { code: "sk", en: "Slovakia", pt: "Eslováquia", aliases: ["eslovaco", "slovak"] },
  { code: "si", en: "Slovenia", pt: "Eslovênia", aliases: ["esloveno", "slovenian"] },
  { code: "ba", en: "Bosnia", pt: "Bósnia", aliases: ["bosnio", "bosnian", "bosnia"] },
  { code: "al", en: "Albania", pt: "Albânia", aliases: ["albanes", "albanian"] },
  { code: "mk", en: "North Macedonia", pt: "Macedônia do Norte", aliases: ["macedonio", "macedonian", "macedonia"] },
  { code: "ma", en: "Morocco", pt: "Marrocos", aliases: ["marroquino", "moroccan"] },
  { code: "sn", en: "Senegal", pt: "Senegal", aliases: ["senegales", "senegalese"] },
  { code: "ci", en: "Ivory Coast", pt: "Costa do Marfim", aliases: ["marfinense", "ivorian", "cote d'ivoire"] },
  { code: "ng", en: "Nigeria", pt: "Nigéria", aliases: ["nigeriano", "nigerian"] },
  { code: "gh", en: "Ghana", pt: "Gana", aliases: ["ganes", "ghanaian"] },
  { code: "cm", en: "Cameroon", pt: "Camarões", aliases: ["camaronês", "cameroonian", "camaroes"] },
  { code: "eg", en: "Egypt", pt: "Egito", aliases: ["egipcio", "egyptian"] },
  { code: "dz", en: "Algeria", pt: "Argélia", aliases: ["argelino", "algerian", "argelia"] },
  { code: "tn", en: "Tunisia", pt: "Tunísia", aliases: ["tunisiano", "tunisian"] },
  { code: "ml", en: "Mali", pt: "Mali", aliases: ["malines", "malian"] },
  { code: "za", en: "South Africa", pt: "África do Sul", aliases: ["sul-africano", "south african"] },
  { code: "jp", en: "Japan", pt: "Japão", aliases: ["japones", "japonês", "japanese", "japao"] },
  { code: "kr", en: "South Korea", pt: "Coreia do Sul", aliases: ["coreano", "korean", "south korea"] },
  { code: "au", en: "Australia", pt: "Austrália", aliases: ["australiano", "australian"] },
  { code: "sa", en: "Saudi Arabia", pt: "Arábia Saudita", aliases: ["saudita", "saudi"] },
  { code: "ir", en: "Iran", pt: "Irã", aliases: ["iraniano", "iranian", "ira"] },
  { code: "qa", en: "Qatar", pt: "Catar", aliases: ["catariano", "qatari"] },
  { code: "ca", en: "Canada", pt: "Canadá", aliases: ["canadense", "canadian", "canada"] },
  { code: "cr", en: "Costa Rica", pt: "Costa Rica", aliases: ["costarriquenho", "costa rican"] },
  { code: "jm", en: "Jamaica", pt: "Jamaica", aliases: ["jamaicano", "jamaican"] },
  { code: "pa", en: "Panama", pt: "Panamá", aliases: ["panamenho", "panamanian", "panama"] },
  { code: "cd", en: "DR Congo", pt: "RD Congo", aliases: ["congoles", "congolese", "congo"] },
  { code: "ao", en: "Angola", pt: "Angola", aliases: ["angolano", "angolan"] },
  { code: "cv", en: "Cape Verde", pt: "Cabo Verde", aliases: ["cabo-verdiano", "cape verdean"] },
];

function norm(s: string): string {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const CATALOG = NATIONAL_TEAMS.filter((n) => n.en && n.pt);

export function searchNationalTeams(q: string, limit = 12): NationalTeamEntry[] {
  const nq = norm(q);
  if (nq.length < 1) return [];
  const scored = CATALOG.map((n) => {
    const hay = [n.en, n.pt, n.code, ...(n.aliases ?? [])].map(norm);
    let score = 0;
    for (const h of hay) {
      if (h === nq) { score = Math.max(score, 100); }
      else if (h.startsWith(nq)) { score = Math.max(score, 60); }
      else if (h.includes(nq)) { score = Math.max(score, 30); }
    }
    return { n, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score || a.n.pt.localeCompare(b.n.pt));
  return scored.slice(0, limit).map((x) => x.n);
}

export function findNationalTeamByNationality(nationality: string): NationalTeamEntry | null {
  const nn = norm(nationality);
  if (!nn) return null;
  // Pass 1 — EXACT match on names/aliases across the whole catalog first, so
  // "Argélia" (alias "argelino") never loses to a prefix hit on Argentina.
  for (const n of CATALOG) {
    const hay = [n.en, n.pt, ...(n.aliases ?? [])].map(norm);
    if (hay.includes(nn)) return n;
  }
  // Pass 2 — prefix on NAMES only (min 4 chars; never the 2-letter ISO codes,
  // which produced "China"→Switzerland style false positives).
  if (nn.length >= 4) {
    for (const n of CATALOG) {
      const hay = [n.en, n.pt, ...(n.aliases ?? [])].map(norm);
      if (hay.some((h) => h.startsWith(nn) || nn.startsWith(h))) return n;
    }
  }
  return null;
}

export function nationalTeamName(entry: NationalTeamEntry, lang: string): string {
  return lang === "pt" ? entry.pt : entry.en;
}

// Server-side id resolution for nations missing from AF_IDS. The backend asks
// api-football /teams?search= (national:true entries only, exact-name-first) and
// caches the answer permanently, so any selection can get the real federation
// crest + auto-squad without hardcoding every id here.
export async function resolveNationalTeamAfId(englishName: string): Promise<{ id: number; logo: string } | null> {
  const name = (englishName || "").trim();
  if (name.length < 3) return null;
  try {
    const res = await fetch(`/api/national-team/resolve?name=${encodeURIComponent(name)}`, {
      headers: { ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) },
    });
    if (res.status === 204 || !res.ok) return null;
    const data = await res.json() as { id?: number; logo?: string };
    if (!data.id || data.id <= 0) return null;
    // Proxied — api-sports blocks direct browser loads of these images.
    return { id: data.id, logo: proxyImageUrl(data.logo || `https://media.api-sports.io/football/teams/${data.id}.png`) };
  } catch { return null; }
}
