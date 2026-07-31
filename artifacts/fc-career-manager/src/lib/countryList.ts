import type { Lang } from "@/lib/i18n";

export interface Country {
  name: string;
  flag: string;
}

export const COUNTRIES: Country[] = [
  { name: "Brasil", flag: "🇧🇷" },
  { name: "Argentina", flag: "🇦🇷" },
  { name: "Espanha", flag: "🇪🇸" },
  { name: "Portugal", flag: "🇵🇹" },
  { name: "França", flag: "🇫🇷" },
  { name: "Alemanha", flag: "🇩🇪" },
  { name: "Itália", flag: "🇮🇹" },
  { name: "Inglaterra", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿" },
  { name: "Escócia", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿" },
  { name: "País de Gales", flag: "🏴󠁧󠁢󠁷󠁬󠁳󠁿" },
  { name: "Irlanda do Norte", flag: "🇬🇧" },
  { name: "Holanda", flag: "🇳🇱" },
  { name: "Bélgica", flag: "🇧🇪" },
  { name: "Croácia", flag: "🇭🇷" },
  { name: "Sérvia", flag: "🇷🇸" },
  { name: "Polônia", flag: "🇵🇱" },
  { name: "Dinamarca", flag: "🇩🇰" },
  { name: "Suécia", flag: "🇸🇪" },
  { name: "Noruega", flag: "🇳🇴" },
  { name: "Suíça", flag: "🇨🇭" },
  { name: "Áustria", flag: "🇦🇹" },
  { name: "Irlanda", flag: "🇮🇪" },
  { name: "Grécia", flag: "🇬🇷" },
  { name: "Turquia", flag: "🇹🇷" },
  { name: "Ucrânia", flag: "🇺🇦" },
  { name: "Rep. Tcheca", flag: "🇨🇿" },
  { name: "Eslováquia", flag: "🇸🇰" },
  { name: "Hungria", flag: "🇭🇺" },
  { name: "Romênia", flag: "🇷🇴" },
  { name: "Bulgária", flag: "🇧🇬" },
  { name: "Eslovênia", flag: "🇸🇮" },
  { name: "Bósnia", flag: "🇧🇦" },
  { name: "Albânia", flag: "🇦🇱" },
  { name: "Kosovo", flag: "🇽🇰" },
  { name: "Montenegro", flag: "🇲🇪" },
  { name: "Macedônia do Norte", flag: "🇲🇰" },
  { name: "Finlândia", flag: "🇫🇮" },
  { name: "Islândia", flag: "🇮🇸" },
  { name: "Georgia", flag: "🇬🇪" },
  { name: "Rússia", flag: "🇷🇺" },
  { name: "Marrocos", flag: "🇲🇦" },
  { name: "Senegal", flag: "🇸🇳" },
  { name: "Nigéria", flag: "🇳🇬" },
  { name: "Costa do Marfim", flag: "🇨🇮" },
  { name: "Gana", flag: "🇬🇭" },
  { name: "Camarões", flag: "🇨🇲" },
  { name: "Egito", flag: "🇪🇬" },
  { name: "África do Sul", flag: "🇿🇦" },
  { name: "Mali", flag: "🇲🇱" },
  { name: "Guiné", flag: "🇬🇳" },
  { name: "Argélia", flag: "🇩🇿" },
  { name: "Tunísia", flag: "🇹🇳" },
  { name: "Angola", flag: "🇦🇴" },
  { name: "Congo", flag: "🇨🇩" },
  { name: "Tanzânia", flag: "🇹🇿" },
  { name: "Zâmbia", flag: "🇿🇲" },
  { name: "Etiópia", flag: "🇪🇹" },
  { name: "Moçambique", flag: "🇲🇿" },
  { name: "Cabo Verde", flag: "🇨🇻" },
  { name: "Uruguai", flag: "🇺🇾" },
  { name: "Colômbia", flag: "🇨🇴" },
  { name: "Chile", flag: "🇨🇱" },
  { name: "Equador", flag: "🇪🇨" },
  { name: "Peru", flag: "🇵🇪" },
  { name: "Paraguai", flag: "🇵🇾" },
  { name: "Bolívia", flag: "🇧🇴" },
  { name: "Venezuela", flag: "🇻🇪" },
  { name: "México", flag: "🇲🇽" },
  { name: "EUA", flag: "🇺🇸" },
  { name: "Canadá", flag: "🇨🇦" },
  { name: "Costa Rica", flag: "🇨🇷" },
  { name: "Jamaica", flag: "🇯🇲" },
  { name: "Trinidad e Tobago", flag: "🇹🇹" },
  { name: "Panamá", flag: "🇵🇦" },
  { name: "Honduras", flag: "🇭🇳" },
  { name: "Japão", flag: "🇯🇵" },
  { name: "Coreia do Sul", flag: "🇰🇷" },
  { name: "Austrália", flag: "🇦🇺" },
  { name: "Nova Zelândia", flag: "🇳🇿" },
  { name: "Arábia Saudita", flag: "🇸🇦" },
  { name: "Irã", flag: "🇮🇷" },
  { name: "China", flag: "🇨🇳" },
  { name: "Qatar", flag: "🇶🇦" },
  { name: "Emirados Árabes", flag: "🇦🇪" },
  { name: "Índia", flag: "🇮🇳" },
  { name: "Indonésia", flag: "🇮🇩" },
  { name: "Tailândia", flag: "🇹🇭" },
  { name: "Vietname", flag: "🇻🇳" },
  { name: "Iraque", flag: "🇮🇶" },
  { name: "Síria", flag: "🇸🇾" },
  { name: "Israel", flag: "🇮🇱" },
];

/* ─────────────── Localized country names ───────────────
 * Country names are stored canonically in Portuguese (the `name` field).
 * For display we translate using Intl.DisplayNames (derived from the flag's
 * ISO region code). UK subdivisions and territories Intl can't resolve get a
 * manual table. */
const NAME_I18N: Record<string, Record<Lang, string>> = {
  "Inglaterra": { pt: "Inglaterra", en: "England", es: "Inglaterra", de: "England" },
  "Escócia": { pt: "Escócia", en: "Scotland", es: "Escocia", de: "Schottland" },
  "País de Gales": { pt: "País de Gales", en: "Wales", es: "Gales", de: "Wales" },
  "Irlanda do Norte": { pt: "Irlanda do Norte", en: "Northern Ireland", es: "Irlanda del Norte", de: "Nordirland" },
};

function regionCode(flag: string): string | null {
  const letters = Array.from(flag)
    .map((ch) => ch.codePointAt(0) ?? 0)
    .filter((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff)
    .map((cp) => String.fromCharCode(cp - 0x1f1e6 + 65)); // uppercase A–Z
  return letters.length === 2 ? letters.join("") : null;
}

const displayNamesCache: Partial<Record<Lang, Intl.DisplayNames>> = {};
function getDisplayNames(lang: Lang): Intl.DisplayNames | null {
  if (typeof Intl === "undefined" || typeof Intl.DisplayNames === "undefined") return null;
  if (!displayNamesCache[lang]) {
    try {
      displayNamesCache[lang] = new Intl.DisplayNames([lang], { type: "region" });
    } catch {
      return null;
    }
  }
  return displayNamesCache[lang] ?? null;
}

/** Finds a catalog entry from a stored country name. Player Mode persists only
 *  the canonical PT name (no flag), so the flag — and with it the ISO code
 *  countryName() needs — has to be recovered from the catalog. */
export function findCountryByName(name: string | null | undefined): Country | null {
  if (!name) return null;
  const target = name.trim().toLowerCase();
  if (!target) return null;
  return (
    COUNTRIES.find((c) => c.name.toLowerCase() === target) ??
    COUNTRIES.find((c) => c.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === target) ??
    null
  );
}

/** Localizes a country stored as a bare name. Falls back to the stored string
 *  when it isn't in the catalog (custom/manually typed nationalities). */
export function countryNameFromStored(name: string | null | undefined, lang: Lang): string {
  if (!name) return "";
  const country = findCountryByName(name);
  return country ? countryName(country, lang) : name;
}

/** Localized display name for a country, falling back to the canonical PT name. */
export function countryName(country: Country, lang: Lang): string {
  const manual = NAME_I18N[country.name];
  if (manual) return manual[lang] ?? country.name;
  if (lang === "pt") return country.name;
  const code = regionCode(country.flag);
  if (code) {
    const out = getDisplayNames(lang)?.of(code);
    if (out && out !== code) return out;
  }
  return country.name;
}
