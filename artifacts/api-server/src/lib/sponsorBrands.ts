// ─────────────────────────────────────────────────────────────────────────────
// Fictional sponsor brand catalog. Names are original (no real trademarks) but
// evocative of each category, Football-Manager style. Tiers gate on the
// player's marketability score; personality decides WHICH stat the brand cares
// about when ranking candidates, so a striker gets the boots brand before the
// bank and a young talent gets the games brand before the watchmaker.
// ─────────────────────────────────────────────────────────────────────────────

export type SponsorCategory =
  | "boots" | "apparel" | "energy" | "bank" | "telecom"
  | "games" | "auto" | "watch" | "airline" | "food";

export interface SponsorBrand {
  key: string;
  name: string;
  category: SponsorCategory;
  tier: 1 | 2 | 3 | 4;          // 1 local → 4 global icon
  // Relative appetite for each marketability ingredient (used to rank brands
  // for a given player, NOT to change the offer value).
  loves: Partial<Record<"goals" | "rating" | "titles" | "young" | "national" | "consistency", number>>;
}

// Minimum marketability score to unlock each tier.
export const TIER_MIN_SCORE: Record<1 | 2 | 3 | 4, number> = { 1: 15, 2: 38, 3: 60, 4: 78 };

// Base value per season in € thousands, before score/league multipliers.
export const TIER_BASE_VALUE: Record<1 | 2 | 3 | 4, number> = { 1: 90, 2: 400, 3: 1400, 4: 4500 };

export const SPONSOR_BRANDS: SponsorBrand[] = [
  // ── Boots / performance ──
  { key: "vortex",    name: "Vortex",          category: "boots",   tier: 4, loves: { goals: 3, rating: 2 } },
  { key: "strida",    name: "Strida",          category: "boots",   tier: 3, loves: { goals: 3, rating: 1 } },
  { key: "rapace",    name: "Rapace",          category: "boots",   tier: 2, loves: { goals: 2, young: 1 } },
  { key: "kikk",      name: "Kikk",            category: "boots",   tier: 1, loves: { goals: 1, young: 2 } },
  // ── Apparel / lifestyle ──
  { key: "nordika",   name: "Nordika",         category: "apparel", tier: 4, loves: { titles: 2, rating: 2, national: 1 } },
  { key: "urbanoct",  name: "Urban Octane",    category: "apparel", tier: 3, loves: { young: 2, goals: 1 } },
  { key: "solaria",   name: "Solaria Wear",    category: "apparel", tier: 2, loves: { young: 1, consistency: 1 } },
  { key: "loclothes", name: "Bairro Athletic", category: "apparel", tier: 1, loves: { consistency: 1 } },
  // ── Energy / drinks ──
  { key: "voltbull",  name: "Voltra Energy",   category: "energy",  tier: 4, loves: { goals: 2, young: 2 } },
  { key: "ignis",     name: "Ignis",           category: "energy",  tier: 3, loves: { goals: 2, rating: 1 } },
  { key: "kinetic",   name: "Kinetic Drink",   category: "energy",  tier: 2, loves: { young: 2 } },
  // ── Banking / finance ──
  { key: "aurea",     name: "Aurea Bank",      category: "bank",    tier: 4, loves: { titles: 3, consistency: 2 } },
  { key: "meridian",  name: "Meridian Capital",category: "bank",    tier: 3, loves: { consistency: 2, titles: 1 } },
  { key: "caixaforte",name: "CaixaForte",      category: "bank",    tier: 2, loves: { consistency: 2 } },
  // ── Telecom ──
  { key: "nexafone",  name: "Nexafone",        category: "telecom", tier: 4, loves: { national: 2, titles: 1, rating: 1 } },
  { key: "orbitel",   name: "Orbitel",         category: "telecom", tier: 3, loves: { national: 2, consistency: 1 } },
  { key: "linkaza",   name: "Linkaza",         category: "telecom", tier: 2, loves: { consistency: 1, national: 1 } },
  // ── Games / tech ──
  { key: "pixelfc",   name: "PixelFC",         category: "games",   tier: 3, loves: { young: 3, goals: 1 } },
  { key: "hyperplay", name: "HyperPlay",       category: "games",   tier: 2, loves: { young: 3 } },
  { key: "arcadia",   name: "Arcadia Games",   category: "games",   tier: 1, loves: { young: 2 } },
  // ── Auto ──
  { key: "veloce",    name: "Veloce Motors",   category: "auto",    tier: 4, loves: { titles: 2, rating: 2 } },
  { key: "atlascar",  name: "Atlas Automóveis",category: "auto",    tier: 3, loves: { consistency: 2, titles: 1 } },
  // ── Watches / luxury ──
  { key: "chronos",   name: "Chronos & Cie",   category: "watch",   tier: 4, loves: { titles: 3, consistency: 1 } },
  { key: "tempus",    name: "Tempus",          category: "watch",   tier: 3, loves: { titles: 2, rating: 1 } },
  // ── Airline ──
  { key: "azimuth",   name: "Azimuth Air",     category: "airline", tier: 3, loves: { national: 2, titles: 1 } },
  { key: "connectair",name: "ConnectAir",      category: "airline", tier: 2, loves: { national: 1, consistency: 1 } },
  // ── Food ──
  { key: "sabor",     name: "Sabor Real",      category: "food",    tier: 2, loves: { consistency: 1, national: 1 } },
  { key: "granfit",   name: "GranFit Foods",   category: "food",    tier: 1, loves: { young: 1, consistency: 1 } },
];
