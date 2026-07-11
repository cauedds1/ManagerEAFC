import { db, playerAwardsTable, playerSponsorshipsTable, playerCareersTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { buildPlayerPerfContext, type PlayerPerfContext } from "./playerPerfContext";
import { SPONSOR_BRANDS, TIER_MIN_SCORE, TIER_BASE_VALUE, type SponsorBrand } from "./sponsorBrands";

// ─────────────────────────────────────────────────────────────────────────────
// Sponsorship engine. Deterministic money math (marketability × brand tier ×
// league) computed ONLY from the player's own registered data — same philosophy
// as the awards engine: nothing fabricated. AI is used downstream only for
// flavor (signing news via generatePlayerNewsPost), never for values.
// ─────────────────────────────────────────────────────────────────────────────

type SponsorRow = typeof playerSponsorshipsTable.$inferSelect;

// League visibility multiplier + score points. Matching is fuzzy on purpose —
// league names are free text typed by users.
const TOP_LEAGUES = ["premier league", "la liga", "laliga", "serie a", "bundesliga", "ligue 1"];
const STRONG_LEAGUES = ["eredivisie", "primeira liga", "liga portugal", "brasileir", "championship", "mls", "saudi", "roshn", "süper lig", "super lig", "liga mx", "pro league", "argentin"];

export function leagueTier(league: string): "top" | "strong" | "other" {
  const l = (league || "").toLowerCase();
  if (TOP_LEAGUES.some((n) => l.includes(n))) return "top";
  if (STRONG_LEAGUES.some((n) => l.includes(n))) return "strong";
  return "other";
}

export interface MarketabilityBreakdown {
  performance: number; visibility: number; overall: number;
  achievements: number; national: number; momentum: number;
  score: number;
}

// Season labels: "2025/26" + 2 → "2027/28". Labels are free text — anything
// carrying a 4-digit year ("2025-26", "Season 2025") normalizes to the
// standard form so multi-season deals keep a real end date; yearless labels
// return unchanged (expiry then simply never fires for them).
export function addSeasonsToLabel(label: string, n: number): string {
  const m = /(\d{4})/.exec(label || "");
  if (!m) return label;
  const y = parseInt(m[1], 10) + n;
  return `${y}/${String((y + 1) % 100).padStart(2, "0")}`;
}

function seasonStartYear(label: string): number {
  const m = /(\d{4})/.exec(label || "");
  const y = m ? parseInt(m[1], 10) : NaN;
  return isFinite(y) ? y : 0;
}

export function computeMarketability(
  ctx: PlayerPerfContext,
  awards: { individual: number; trophies: number },
): MarketabilityBreakdown {
  // Performance (0-35): season rating + goal involvement, appearance-weighted so
  // 2 lucky games don't read as stardom.
  const avg = ctx.avgRating ?? 0;
  const ratingPts = Math.max(0, Math.min(20, (avg - 6.0) * 12));
  const gaPts = Math.min(10, (ctx.goals + ctx.assists) * 0.45);
  const appsPts = Math.min(5, ctx.apps * 0.2);
  const performance = Math.round((ratingPts + gaPts + appsPts) * Math.min(1, ctx.apps / 8) * 10) / 10;

  // Visibility (0-18): the league the player plays in.
  const lt = leagueTier(ctx.league);
  const visibility = lt === "top" ? 18 : lt === "strong" ? 11 : 5;

  // Overall (0-12): registered attribute snapshot.
  const overall = ctx.ovr ? Math.max(0, Math.min(12, (ctx.ovr - 62) * 0.55)) : 0;

  // Achievements (0-18): confirmed individual awards + team trophies.
  const achievements = Math.min(18, awards.individual * 3 + awards.trophies * 2);

  // National team (0-9): being a current international multiplies reach.
  const national = 0; // filled by caller (needs career row)

  // Momentum (0-8): recent form label from perf context.
  const momentum = ctx.form ? (ctx.form.avg >= 7.8 ? 8 : ctx.form.avg >= 7.2 ? 5 : ctx.form.avg >= 6.5 ? 2 : 0) : 0;

  const score = Math.max(0, Math.min(100, Math.round(performance + visibility + overall + achievements + national + momentum)));
  return { performance: Math.round(performance), visibility, overall: Math.round(overall), achievements, national, momentum, score };
}

// Lightweight fame proxy for other systems (social engagement, agent talk):
// the same 0-100 marketability score, without loading the full sponsor state.
export async function marketabilityScore(careerId: number): Promise<number> {
  const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
  if (!career) return 0;
  const ctx = await buildPlayerPerfContext(careerId, { recentLimit: 5 });
  if (!ctx) return 0;
  const mk = computeMarketability(ctx, await awardCounts(careerId));
  if (career.nationalTeamName) mk.national = 9;
  return Math.max(0, Math.min(100, mk.score + mk.national));
}

export interface SponsorState {
  marketability: MarketabilityBreakdown;
  offers: SponsorRow[];
  active: SponsorRow[];
  history: SponsorRow[];
}

async function awardCounts(careerId: number): Promise<{ individual: number; trophies: number }> {
  const rows = await db
    .select({ type: playerAwardsTable.awardType })
    .from(playerAwardsTable)
    .where(eq(playerAwardsTable.playerCareerId, careerId));
  let individual = 0, trophies = 0;
  for (const r of rows) {
    if ((r.type || "").includes("trophy")) trophies++;
    else individual++;
  }
  return { individual, trophies };
}

// Expire deals whose end season is behind the career's current season.
async function expireStale(careerId: number, currentSeason: string, rows: SponsorRow[]): Promise<void> {
  const nowY = seasonStartYear(currentSeason);
  if (!nowY) return;
  for (const r of rows) {
    if (r.status === "active") {
      const endY = seasonStartYear(r.endSeason);
      if (endY && endY < nowY) {
        await db.update(playerSponsorshipsTable)
          .set({ status: "expired", decidedAt: Date.now() })
          .where(eq(playerSponsorshipsTable.id, r.id));
        r.status = "expired";
      }
    } else if (r.status === "offer") {
      // An undedecided offer from a past season is stale — the snapshot value
      // no longer reflects the player. Expire it instead of keeping it live.
      const offY = seasonStartYear(r.offerSeason);
      if (offY && offY < nowY) {
        await db.update(playerSponsorshipsTable)
          .set({ status: "expired", decidedAt: Date.now() })
          .where(eq(playerSponsorshipsTable.id, r.id));
        r.status = "expired";
      }
    }
  }
}

export async function getSponsorState(careerId: number): Promise<SponsorState | null> {
  const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
  if (!career) return null;
  const ctx = await buildPlayerPerfContext(careerId, { recentLimit: 5 });
  if (!ctx) return null;

  const awards = await awardCounts(careerId);
  const mk = computeMarketability(ctx, awards);
  if (career.nationalTeamName) mk.national = 9;
  mk.score = Math.max(0, Math.min(100, mk.score + mk.national));

  const rows = await db.select().from(playerSponsorshipsTable)
    .where(eq(playerSponsorshipsTable.playerCareerId, careerId));
  await expireStale(careerId, career.currentSeason ?? "", rows);

  return {
    marketability: mk,
    offers: rows.filter((r) => r.status === "offer"),
    active: rows.filter((r) => r.status === "active"),
    history: rows.filter((r) => r.status === "declined" || r.status === "expired"),
  };
}

// Deterministic-ish pick without fabricating rivals: rank eligible brands by
// how much their personality matches this player's profile.
function brandAffinity(b: SponsorBrand, ctx: PlayerPerfContext, awards: { individual: number; trophies: number }, isNational: boolean): number {
  const l = b.loves;
  let s = 0;
  s += (l.goals ?? 0) * Math.min(10, ctx.goals + ctx.assists * 0.5);
  s += (l.rating ?? 0) * Math.max(0, ((ctx.avgRating ?? 0) - 6.5) * 4);
  s += (l.titles ?? 0) * Math.min(6, awards.trophies * 2 + awards.individual);
  s += (l.young ?? 0) * ((ctx.age ?? 30) <= 21 ? 6 : (ctx.age ?? 30) <= 23 ? 3 : 0);
  s += (l.national ?? 0) * (isNational ? 5 : 0);
  s += (l.consistency ?? 0) * Math.min(6, ctx.apps * 0.25);
  return s;
}

// Value formula: tier base × score curve × league. Rounded to a "clean" number.
function offerValue(tier: 1 | 2 | 3 | 4, score: number, league: string): number {
  const base = TIER_BASE_VALUE[tier];
  const scoreMult = 0.6 + (score / 100) * 1.4;             // 0.6× a 2.0×
  const lt = leagueTier(league);
  const leagueMult = lt === "top" ? 1.25 : lt === "strong" ? 1.0 : 0.8;
  const raw = base * scoreMult * leagueMult;               // € thousands
  // Round: <500k → nearest 10k; <2M → nearest 50k; else nearest 100k.
  const step = raw < 500 ? 10 : raw < 2000 ? 50 : 100;
  return Math.max(step, Math.round(raw / step) * step);
}

// Structured bonus clause: "kind:threshold:pct" — localized by the UI.
function bonusFor(b: SponsorBrand, ctx: PlayerPerfContext): string {
  const l = b.loves;
  if ((l.goals ?? 0) >= 2) return `goals:${Math.max(10, Math.min(30, ctx.goals + 5))}:10`;
  if ((l.titles ?? 0) >= 2) return "title:1:15";
  if ((l.rating ?? 0) >= 2) return "rating:7.5:10";
  return "";
}

export interface GeneratedOffer { row: SponsorRow; }

const MAX_PENDING_OFFERS = 2;
const MAX_OFFERS_PER_SEASON = 3;

// Generate new offers if the player's profile warrants them. Idempotent-ish:
// caps per season, never re-offers a brand this career has already seen, and
// never exceeds MAX_PENDING_OFFERS outstanding.
export async function generateSponsorOffers(careerId: number, trigger: string): Promise<SponsorRow[]> {
  const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
  if (!career) return [];
  const ctx = await buildPlayerPerfContext(careerId, { recentLimit: 5 });
  if (!ctx) return [];
  const awards = await awardCounts(careerId);
  const mk = computeMarketability(ctx, awards);
  const isNational = !!career.nationalTeamName;
  if (isNational) mk.national = 9;
  mk.score = Math.max(0, Math.min(100, mk.score + mk.national));

  const existing = await db.select().from(playerSponsorshipsTable)
    .where(eq(playerSponsorshipsTable.playerCareerId, careerId));

  const season = career.currentSeason ?? "";
  const pending = existing.filter((r) => r.status === "offer");
  const offeredThisSeason = existing.filter((r) => r.offerSeason === season && r.status !== "declined").length;
  if (pending.length >= MAX_PENDING_OFFERS || offeredThisSeason >= MAX_OFFERS_PER_SEASON) return [];

  const seenBrands = new Set(existing.map((r) => r.brandKey));
  const activeCategories = new Set(existing.filter((r) => r.status === "active" || r.status === "offer").map((r) => r.category));

  const eligible = SPONSOR_BRANDS
    .filter((b) => mk.score >= TIER_MIN_SCORE[b.tier])
    .filter((b) => !seenBrands.has(b.key))
    .filter((b) => !activeCategories.has(b.category))
    .map((b) => ({ b, aff: brandAffinity(b, ctx, awards, isNational) }))
    .sort((a, z) => (z.b.tier - a.b.tier) || (z.aff - a.aff));

  if (eligible.length === 0) return [];

  const slots = Math.min(MAX_PENDING_OFFERS - pending.length, MAX_OFFERS_PER_SEASON - offeredThisSeason, 2);
  const picks = eligible.slice(0, slots);

  const created: SponsorRow[] = [];
  const batchCategories = new Set<string>();
  for (const { b } of picks) {
    // One offer per category also WITHIN a batch (two boots brands at once
    // read as a glitch).
    if (batchCategories.has(b.category)) continue;
    batchCategories.add(b.category);
    const value = offerValue(b.tier, mk.score, ctx.league);
    const seasons = b.tier >= 3 ? (mk.score >= 85 ? 3 : 2) : (mk.score >= 55 ? 2 : 1);
    const [row] = await db.insert(playerSponsorshipsTable).values({
      playerCareerId: careerId,
      brandKey: b.key,
      brandName: b.name,
      category: b.category,
      tier: b.tier,
      status: "offer",
      valuePerSeason: value,
      bonusText: bonusFor(b, ctx),
      seasons,
      offerSeason: season,
      trigger,
      marketability: mk.score,
      createdAt: Date.now(),
    }).onConflictDoNothing().returning();
    if (row) created.push(row);
  }
  return created;
}
