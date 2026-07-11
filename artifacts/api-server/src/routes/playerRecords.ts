import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable, playerClubRecordsTable, playerClubHistoryTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";
import { emitRecordBrokenOnce } from "../lib/playerTimeline";

const router = Router();

type StatType = "goals" | "assists" | "appearances" | "cleanSheets";
type Scope = "season" | "career";
type Group = "GOL" | "DEF" | "MID" | "ATA";
type Tier = "club" | "league" | "continent" | "world";
type Continent = "europe" | "south_america" | "north_america" | "asia" | "africa" | "oceania";

interface ClubRecord {
  key: string;
  statType: StatType;
  scope: Scope;
  holder: string;
  value: number;
  season?: string;
}

const STAT_TYPES: StatType[] = ["goals", "assists", "appearances", "cleanSheets"];

// career.position (GK/CB/.../ST) → position group used as the cache key.
function positionGroup(pos: string): Group {
  const p = (pos || "").toUpperCase().trim();
  if (["GK", "GOL"].includes(p)) return "GOL";
  if (["CB", "LB", "RB", "LWB", "RWB", "WB", "ZAG", "LAT", "DEF"].includes(p)) return "DEF";
  if (["LW", "RW", "CF", "ST", "FW", "ATA", "SA", "CA"].includes(p)) return "ATA";
  return "MID";
}

const DIACRITICS = /[̀-ͯ]/g;
function norm(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(DIACRITICS, "").replace(/\s+/g, "_").trim();
}
function clubKeyFor(clubId: number, clubName: string): string {
  if (clubId && clubId > 0) return `id:${clubId}`;
  return `name:${norm(clubName)}`;
}

// League string → continent. Defaults to Europe (most leagues).
function continentFromLeague(league?: string | null): Continent {
  const l = (league ?? "").toLowerCase();
  if (/(brasileir|brasil|brazil|argentin|libertadores|conmebol|chile|colombia|uruguai|uruguay|peru|ecuad|paraguai|paraguay|boliv|venezuel|s[eé]rie\s*[abcd]\b)/.test(l)) return "south_america";
  if (/(\bmls\b|major league soccer|liga mx|liga bbva|mexico|mexican|usa|united states|canada|concacaf|usl)/.test(l)) return "north_america";
  if (/(saudi|roshn|j1|j2|j-league|japan|japanese|k[\s-]?league|korea|chinese|china|qatar|\buae\b|emirates|iran|\bafc\b|indian super)/.test(l)) return "asia";
  if (/(egypt|egyptian|south africa|\bpsl\b|\bcaf\b|moroc|nigeria|algeria|tunisia|ghana)/.test(l)) return "africa";
  if (/(a-league|australia|australian|new zealand|oceania)/.test(l)) return "oceania";
  return "europe";
}

// Canonical record set per position group — kept SMALL and FIXED so every tier
// exposes the same records and the UI can stack them (club/league/continent/world).
const GROUP_DEFS: Record<Group, Array<{ statType: StatType; scope: Scope }>> = {
  ATA: [{ statType: "goals", scope: "season" }, { statType: "goals", scope: "career" }, { statType: "assists", scope: "season" }, { statType: "appearances", scope: "career" }],
  MID: [{ statType: "assists", scope: "season" }, { statType: "assists", scope: "career" }, { statType: "goals", scope: "career" }, { statType: "appearances", scope: "career" }],
  DEF: [{ statType: "appearances", scope: "career" }, { statType: "goals", scope: "career" }, { statType: "cleanSheets", scope: "season" }, { statType: "appearances", scope: "season" }],
  GOL: [{ statType: "cleanSheets", scope: "season" }, { statType: "cleanSheets", scope: "career" }, { statType: "appearances", scope: "career" }, { statType: "appearances", scope: "season" }],
};
function defKey(d: { statType: StatType; scope: Scope }) { return `${d.statType}_${d.scope}`; }

// PT titles for record-broken timeline events (the timeline UI re-localizes
// from meta; this is the stored English/PT fallback).
const TITLES_PT: Record<string, string> = {
  goals_career: "Artilheiro histórico", goals_season: "Mais gols numa temporada",
  assists_career: "Mais assistências", assists_season: "Mais assistências numa temporada",
  appearances_career: "Mais jogos", appearances_season: "Mais jogos numa temporada",
  cleanSheets_career: "Mais jogos sem sofrer gols", cleanSheets_season: "Mais jogos sem sofrer numa temporada",
};

// ── AI: generate holder values for the canonical records at ONE tier entity ──
const STAT_PT: Record<StatType, string> = { goals: "gols", assists: "assistências", appearances: "jogos/partidas", cleanSheets: "jogos sem sofrer gols" };

function tierScopeText(tier: Tier, entity: string, continentPt: string): string {
  if (tier === "club") return `do clube "${entity}"`;
  if (tier === "league") return `da liga "${entity}" (recorde de toda a história da liga)`;
  if (tier === "continent") return `do futebol de clubes da ${continentPt} (recorde continental — a maior marca já atingida por um jogador na ${continentPt})`;
  return `da história do futebol mundial (o maior recorde absoluto do mundo)`;
}

async function generateTierRecords(plan: string, tier: Tier, entity: string, group: Group, continentPt: string): Promise<Record<string, ClubRecord>> {
  const defs = GROUP_DEFS[group];
  const wanted = defs.map((d) => `- "${defKey(d)}": ${STAT_PT[d.statType]} ${d.scope === "season" ? "numa ÚNICA temporada" : "acumulado (histórico)"}`).join("\n");
  const system = `Você é um historiador de futebol com dados reais e precisos. Responda APENAS com JSON válido, sem markdown, sem texto fora do JSON.`;
  const user = `Informe os RECORDES REAIS ${tierScopeText(tier, entity, continentPt)}, para cada uma das marcas abaixo:
${wanted}

Use jogadores e números REAIS e históricos. Cada recorde deve ser uma marca que um jogador possa PERSEGUIR.
Responda com um objeto JSON onde cada CHAVE é exatamente uma das chaves acima, e o valor é:
{ "holder": "nome real do recordista", "value": número inteiro do recorde, "season": "AAAA/AA" (apenas para marcas de uma temporada; senão omita) }
Se não souber um recorde específico com segurança, omita aquela chave. NÃO invente jogadores nem números.
Retorne SOMENTE o objeto JSON.`;

  const raw = await callNewsWithPlan(plan, system, user, 900);
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < 0) return {};
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>; } catch { return {}; }

  const out: Record<string, ClubRecord> = {};
  for (const d of defs) {
    const k = defKey(d);
    const entry = parsed[k] as Record<string, unknown> | undefined;
    if (!entry) continue;
    const value = Math.round(Number(entry.value));
    const holder = String(entry.holder ?? "").trim();
    if (!holder || !isFinite(value) || value <= 0) continue;
    out[k] = { key: k, statType: d.statType, scope: d.scope, holder, value, season: typeof entry.season === "string" && entry.season.trim() ? entry.season.trim() : undefined };
  }
  return out;
}

// In-process backoff for failed AI generations (scopeKey|group → last fail ts).
const genFailAt = new Map<string, number>();

// Cache-read / generate / cache-write the AI records for a tier entity + group.
// The shared playerClubRecordsTable's clubKey column holds a scoped key:
//   club:id:NN / club:name:xxx / league:xxx / continent:code / world
async function resolveTier(scopeKey: string, tier: Tier, entity: string, group: Group, plan: string, continentPt: string): Promise<Record<string, ClubRecord> | null> {
  const [row] = await db
    .select()
    .from(playerClubRecordsTable)
    .where(and(eq(playerClubRecordsTable.clubKey, scopeKey), eq(playerClubRecordsTable.positionGroup, group)))
    .limit(1);
  if (row) {
    try {
      const arr = JSON.parse(row.recordsJson) as ClubRecord[];
      const map: Record<string, ClubRecord> = {};
      for (const r of arr) map[`${r.statType}_${r.scope}`] = r;
      return map;
    } catch { return {}; }
  }
  const failKey = `${scopeKey}|${group}`;
  if (Date.now() - (genFailAt.get(failKey) ?? 0) < 10 * 60 * 1000) return null;
  const map = await generateTierRecords(plan, tier, entity, group, continentPt);
  if (Object.keys(map).length === 0) { genFailAt.set(failKey, Date.now()); return {}; }
  try {
    await db.insert(playerClubRecordsTable).values({ clubKey: scopeKey, clubName: entity, positionGroup: group, recordsJson: JSON.stringify(Object.values(map)), createdAt: Date.now() });
  } catch { /* race — another request cached it; fine */ }
  return map;
}

type MatchRow = { goals: number; assists: number; minutes: number; rating: string; opponentGoals: number; seasonYear: string; clubName: string };

// career + best-single-season tallies over a filtered match set.
function talliesOf(matches: MatchRow[], currentSeason: string) {
  const played = (m: MatchRow) => (m.minutes ?? 0) > 0 || (parseFloat(m.rating) || 0) > 0;
  const career = { goals: 0, assists: 0, appearances: 0, cleanSheets: 0 };
  const bySeason = new Map<string, { goals: number; assists: number; appearances: number; cleanSheets: number }>();
  for (const m of matches) {
    if (!played(m)) continue;
    career.goals += m.goals || 0;
    career.assists += m.assists || 0;
    career.appearances += 1;
    if ((m.opponentGoals ?? 0) === 0) career.cleanSheets += 1;
    const s = m.seasonYear || currentSeason || "—";
    const acc = bySeason.get(s) ?? { goals: 0, assists: 0, appearances: 0, cleanSheets: 0 };
    acc.goals += m.goals || 0;
    acc.assists += m.assists || 0;
    acc.appearances += 1;
    if ((m.opponentGoals ?? 0) === 0) acc.cleanSheets += 1;
    bySeason.set(s, acc);
  }
  const bestSeason = { goals: 0, assists: 0, appearances: 0, cleanSheets: 0 };
  for (const acc of bySeason.values()) {
    bestSeason.goals = Math.max(bestSeason.goals, acc.goals);
    bestSeason.assists = Math.max(bestSeason.assists, acc.assists);
    bestSeason.appearances = Math.max(bestSeason.appearances, acc.appearances);
    bestSeason.cleanSheets = Math.max(bestSeason.cleanSheets, acc.cleanSheets);
  }
  return { career, bestSeason };
}
function mineFor(tallies: ReturnType<typeof talliesOf>, statType: StatType, scope: Scope): number {
  return scope === "season" ? (tallies.bestSeason as Record<string, number>)[statType] : (tallies.career as Record<string, number>)[statType];
}

// ── Main: layered records (club → league → continent → world) ──
router.get("/player/:careerId/records", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id)))
      .limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const group = positionGroup(career.position);
    if (!career.clubName?.trim()) { res.json({ cards: [], group, needsClub: true }); return; }

    const currentLeague = career.clubLeague ?? "";
    const currentContinent = continentFromLeague(currentLeague);
    const CONTINENT_PT: Record<Continent, string> = { europe: "Europa", south_america: "América do Sul", north_america: "América do Norte", asia: "Ásia", africa: "África", oceania: "Oceania" };

    // Map every club the player has been at → its league (from history + current
    // club), so matches can be scoped to a league / continent.
    const history = await db.select().from(playerClubHistoryTable).where(eq(playerClubHistoryTable.playerCareerId, careerId));
    const leagueOfClub = new Map<string, string>();
    for (const h of history) if (h.clubName) leagueOfClub.set(norm(h.clubName), h.leagueName ?? "");
    if (career.clubName) leagueOfClub.set(norm(career.clubName), currentLeague);

    // All matches once; derive per-tier subsets.
    // Club-football records only — national-team matches never advance them.
    const all = (await db
      .select({ goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, minutes: playerMatchesTable.minutesPlayed, rating: playerMatchesTable.rating, opponentGoals: playerMatchesTable.opponentGoals, seasonYear: playerMatchesTable.seasonYear, clubName: playerMatchesTable.clubName })
      .from(playerMatchesTable)
      .where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.teamContext, "club")))) as MatchRow[];
    const leagueOf = (m: MatchRow) => leagueOfClub.get(norm(m.clubName)) ?? "";
    const currentClubNorm = norm(career.clubName);
    const curLeagueNorm = norm(currentLeague);

    const subsets: Record<Tier, MatchRow[]> = {
      club: all.filter((m) => norm(m.clubName) === currentClubNorm),
      league: currentLeague ? all.filter((m) => norm(leagueOf(m)) === curLeagueNorm) : [],
      continent: all.filter((m) => continentFromLeague(leagueOf(m)) === currentContinent),
      world: all,
    };
    const tallies: Record<Tier, ReturnType<typeof talliesOf>> = {
      club: talliesOf(subsets.club, career.currentSeason),
      league: talliesOf(subsets.league, career.currentSeason),
      continent: talliesOf(subsets.continent, career.currentSeason),
      world: talliesOf(subsets.world, career.currentSeason),
    };

    // Resolve the AI holder values for all four tiers in parallel.
    const plan = req.user!.plan ?? "free";
    const tierEntities: Record<Tier, string> = { club: career.clubName, league: currentLeague || "—", continent: currentContinent, world: "world" };
    const scopeKeys: Record<Tier, string> = {
      club: `club:${clubKeyFor(career.clubId, career.clubName)}`,
      league: `league:${norm(currentLeague)}`,
      continent: `continent:${currentContinent}`,
      world: `world`,
    };
    const [clubMap, leagueMap, continentMap, worldMap] = await Promise.all([
      resolveTier(scopeKeys.club, "club", career.clubName, group, plan, CONTINENT_PT[currentContinent]),
      currentLeague ? resolveTier(scopeKeys.league, "league", currentLeague, group, plan, CONTINENT_PT[currentContinent]) : Promise.resolve({} as Record<string, ClubRecord>),
      resolveTier(scopeKeys.continent, "continent", currentContinent, group, plan, CONTINENT_PT[currentContinent]),
      resolveTier(scopeKeys.world, "world", "world", group, plan, CONTINENT_PT[currentContinent]),
    ]);
    const maps: Record<Tier, Record<string, ClubRecord> | null> = { club: clubMap, league: leagueMap, continent: continentMap, world: worldMap };
    const anyPending = Object.values(maps).some((m) => m === null);

    // Assemble one card per canonical record, with up to 4 tier rows.
    const seen = new Set<string>();
    const cards = [] as Array<{ statType: StatType; scope: Scope; key: string; tiers: Array<{ tier: Tier; entity: string; holder: string; value: number; season?: string; mine: number; broken: boolean; progress: number }> }>;
    for (const d of GROUP_DEFS[group]) {
      const k = defKey(d);
      if (seen.has(k)) continue;
      seen.add(k);
      const tiers: Array<{ tier: Tier; entity: string; holder: string; value: number; season?: string; mine: number; broken: boolean; progress: number }> = [];
      for (const tier of ["club", "league", "continent", "world"] as Tier[]) {
        const rec = maps[tier]?.[k];
        if (!rec) continue;
        const mine = mineFor(tallies[tier], d.statType, d.scope);
        tiers.push({
          tier, entity: tierEntities[tier], holder: rec.holder, value: rec.value, season: rec.season,
          mine, broken: mine >= rec.value, progress: Math.max(0, Math.min(1, rec.value > 0 ? mine / rec.value : 0)),
        });
      }
      if (tiers.length > 0) cards.push({ statType: d.statType, scope: d.scope, key: k, tiers });
    }

    // Record broken → Timeline event (once per tier/record), fire-and-forget.
    void (async () => {
      for (const card of cards) {
        for (const row of card.tiers) {
          if (!row.broken) continue;
          const label = (TITLES_PT[card.key] ?? card.statType);
          const where = row.tier === "world" ? "mundial" : row.tier === "continent" ? `da ${CONTINENT_PT[currentContinent]}` : row.tier === "league" ? `da ${row.entity}` : `do ${row.entity}`;
          await emitRecordBrokenOnce(careerId, { tier: row.tier, statType: card.statType, scope: card.scope, entity: row.entity, value: row.value, season: row.season, seasonYear: career.currentSeason ?? "", title: `Recorde ${where}: ${label}` });
        }
      }
    })().catch((e) => console.error("[playerRecords] record events:", e));

    res.json({ cards, group, clubName: career.clubName, league: currentLeague, continent: currentContinent, retryLater: anyPending && cards.length === 0 });
  } catch (err) {
    console.error("[playerRecords] GET:", err);
    res.status(500).json({ error: "Erro ao buscar recordes" });
  }
});

// ── Per-club records (Clubs hub, past clubs) — unchanged flexible list ──
const GROUP_GUIDANCE: Record<string, string> = {
  GOL: "goleiro: jogos pelo clube, jogos sem sofrer gols numa temporada e na carreira pelo clube",
  DEF: "defensor: jogos pelo clube, gols de um defensor pelo clube, jogos sem sofrer gols com ele em campo",
  MID: "meio-campista: assistências numa temporada e na carreira pelo clube, gols de um meia, jogos pelo clube",
  ATA: "atacante: gols numa única temporada, gols totais pelo clube, jogos, assistências numa temporada",
};

async function generateClubRecords(plan: string, clubName: string, group: string): Promise<ClubRecord[]> {
  const system = `Você é um historiador de futebol com dados reais. Responda APENAS com JSON válido, sem markdown.`;
  const user = `Liste de 5 a 6 RECORDES REAIS do clube "${clubName}" para um ${GROUP_GUIDANCE[group] ?? "jogador"}.
Cada item: { "key":"id", "statType": um de ["goals","assists","appearances","cleanSheets"], "scope":"season"|"career", "holder":"nome real", "value": inteiro, "season":"AAAA/AA" (só se season) }
Use números reais. Retorne SOMENTE o array JSON.`;
  const raw = await callNewsWithPlan(plan, system, user, 1200);
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("["), end = cleaned.lastIndexOf("]");
  if (start < 0 || end < 0) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(cleaned.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const out: ClubRecord[] = [];
  for (const r of parsed as Record<string, unknown>[]) {
    const statType = String(r.statType ?? "") as StatType;
    const scope = String(r.scope ?? "career") as Scope;
    const value = Math.round(Number(r.value));
    const holder = String(r.holder ?? "").trim();
    if (!STAT_TYPES.includes(statType) || !holder || !isFinite(value) || value <= 0) continue;
    out.push({ key: String(r.key ?? `${statType}_${scope}_${out.length}`), statType, scope: scope === "season" ? "season" : "career", holder, value, season: typeof r.season === "string" && r.season.trim() ? r.season.trim() : undefined });
  }
  return out.slice(0, 8);
}

async function resolveClubRecords(clubKey: string, clubName: string, group: string, plan: string): Promise<ClubRecord[] | null> {
  let [row] = await db.select().from(playerClubRecordsTable).where(and(eq(playerClubRecordsTable.clubKey, clubKey), eq(playerClubRecordsTable.positionGroup, group))).limit(1);
  if (!row) {
    const failKey = `${clubKey}|${group}`;
    if (Date.now() - (genFailAt.get(failKey) ?? 0) < 10 * 60 * 1000) return null;
    const records = await generateClubRecords(plan, clubName, group);
    if (records.length === 0) { genFailAt.set(failKey, Date.now()); return []; }
    try {
      [row] = await db.insert(playerClubRecordsTable).values({ clubKey, clubName, positionGroup: group, recordsJson: JSON.stringify(records), createdAt: Date.now() }).returning();
    } catch {
      [row] = await db.select().from(playerClubRecordsTable).where(and(eq(playerClubRecordsTable.clubKey, clubKey), eq(playerClubRecordsTable.positionGroup, group))).limit(1);
    }
  }
  return row ? (JSON.parse(row.recordsJson) as ClubRecord[]) : [];
}

router.get("/player/:careerId/club-records", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db.select().from(playerCareersTable).where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id))).limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }
    const clubName = String(req.query.clubName ?? "").trim();
    const clubId = parseInt(String(req.query.clubId ?? "0"), 10) || 0;
    if (!clubName) { res.json({ records: [], group: positionGroup(career.position), needsClub: true }); return; }
    const group = positionGroup(career.position);
    // Past-club records use the legacy flexible list; the club tier is keyed the
    // same as before (bare clubKey) to reuse any already-cached rows.
    const records = await resolveClubRecords(clubKeyFor(clubId, clubName), clubName, group, req.user!.plan ?? "free");
    if (records === null) { res.json({ records: [], group, clubName, retryLater: true }); return; }
    const all = (await db.select({ goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, minutes: playerMatchesTable.minutesPlayed, rating: playerMatchesTable.rating, opponentGoals: playerMatchesTable.opponentGoals, seasonYear: playerMatchesTable.seasonYear, clubName: playerMatchesTable.clubName }).from(playerMatchesTable).where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.teamContext, "club")))) as MatchRow[];
    const tallies = talliesOf(all.filter((m) => norm(m.clubName) === norm(clubName)), career.currentSeason);
    const enriched = records.map((r) => { const mine = mineFor(tallies, r.statType, r.scope); return { ...r, mine, broken: mine >= r.value, progress: Math.max(0, Math.min(1, r.value > 0 ? mine / r.value : 0)) }; });
    res.json({ records: enriched, group, clubName });
  } catch (err) {
    console.error("[playerRecords] GET club-records:", err);
    res.status(500).json({ error: "Erro ao buscar recordes do clube" });
  }
});

export default router;
