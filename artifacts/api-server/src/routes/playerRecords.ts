import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { db, playerCareersTable, playerMatchesTable, playerClubRecordsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { callNewsWithPlan } from "../lib/aiProvider";

const router = Router();

type StatType = "goals" | "assists" | "appearances" | "cleanSheets";
type Scope = "season" | "career";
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
function positionGroup(pos: string): "GOL" | "DEF" | "MID" | "ATA" {
  const p = (pos || "").toUpperCase().trim();
  if (["GK", "GOL"].includes(p)) return "GOL";
  if (["CB", "LB", "RB", "LWB", "RWB", "WB", "ZAG", "LAT", "DEF"].includes(p)) return "DEF";
  if (["LW", "RW", "CF", "ST", "FW", "ATA", "SA", "CA"].includes(p)) return "ATA";
  return "MID";
}

const DIACRITICS = /[̀-ͯ]/g;
function clubKeyFor(clubId: number, clubName: string): string {
  if (clubId && clubId > 0) return `id:${clubId}`;
  const norm = (clubName || "").toLowerCase().normalize("NFD").replace(DIACRITICS, "").replace(/\s+/g, "_").trim();
  return `name:${norm}`;
}

const GROUP_GUIDANCE: Record<string, string> = {
  GOL: "goleiro: jogos pelo clube, jogos sem sofrer gols (clean sheets) numa temporada e na carreira pelo clube",
  DEF: "defensor: jogos pelo clube, gols de um defensor pelo clube, jogos sem sofrer gols com ele em campo",
  MID: "meio-campista: assistências numa temporada e na carreira pelo clube, gols de um meia, jogos pelo clube",
  ATA: "atacante: gols numa única temporada (artilharia), gols totais pelo clube (artilheiro histórico), jogos, assistências numa temporada",
};

async function generateRecords(plan: string, clubName: string, group: string): Promise<ClubRecord[]> {
  const system = `Você é um historiador de futebol com dados reais e precisos sobre recordes de clubes. Responda APENAS com JSON válido, sem texto fora do JSON, sem markdown.`;
  const user = `Liste de 5 a 6 RECORDES REAIS do clube "${clubName}" relevantes para um ${GROUP_GUIDANCE[group] ?? "jogador"}.
Use jogadores e números reais e históricos do clube. Cada recorde deve ser algo que um jogador novo possa PERSEGUIR e BATER.

Responda com um array JSON onde cada item tem exatamente:
{
  "key": "id_curto_unico",
  "statType": um de ["goals","assists","appearances","cleanSheets"],
  "scope": "season" (recorde de uma única temporada) ou "career" (recorde histórico acumulado no clube),
  "holder": "nome real do recordista",
  "value": número inteiro do recorde,
  "season": "AAAA/AA" (apenas se scope = season; senão omita)
}
Regras:
- statType "goals" = gols, "assists" = assistências, "appearances" = jogos/partidas, "cleanSheets" = jogos sem sofrer gols.
- Escolha recordes adequados à posição (${group}). Para atacante priorize gols (temporada e histórico).
- value sempre número plausível e real. Não invente jogadores.
Retorne SOMENTE o array JSON.`;

  const raw = await callNewsWithPlan(plan, system, user, 1200);
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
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
    out.push({
      key: String(r.key ?? `${statType}_${scope}_${out.length}`),
      statType,
      scope: scope === "season" ? "season" : "career",
      holder,
      value,
      season: typeof r.season === "string" && r.season.trim() ? r.season.trim() : undefined,
    });
  }
  return out.slice(0, 8);
}

const DIACRITICS2 = /[̀-ͯ]/g;
function normClubName(name: string): string {
  return (name || "").toLowerCase().normalize("NFD").replace(DIACRITICS2, "").replace(/\s+/g, "_").trim();
}

// The player's own tallies from registered matches, for progress vs each record.
// When `clubName` is given, only matches played for that club count (per-club
// records); otherwise it's career-wide.
async function playerTallies(careerId: number, currentSeason: string, clubName?: string) {
  const all = await db
    .select({ goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, minutes: playerMatchesTable.minutesPlayed, rating: playerMatchesTable.rating, opponentGoals: playerMatchesTable.opponentGoals, seasonYear: playerMatchesTable.seasonYear, clubName: playerMatchesTable.clubName })
    .from(playerMatchesTable)
    .where(eq(playerMatchesTable.playerCareerId, careerId));
  const matches = clubName ? all.filter((m) => normClubName(m.clubName) === normClubName(clubName)) : all;

  const played = (m: typeof matches[number]) => (m.minutes ?? 0) > 0 || (parseFloat(m.rating) || 0) > 0;
  const career = { goals: 0, assists: 0, appearances: 0, cleanSheets: 0 };
  // Per-season bests (a season record is beaten by the best single season).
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

// In-process backoff for failed AI generations (clubKey|group → last fail ts).
const genFailAt = new Map<string, number>();

// Cache-read / generate / cache-write the AI records for a club+position.
// Returns null when generation is backed off (caller should signal retryLater).
async function resolveClubRecords(clubKey: string, clubName: string, group: string, plan: string): Promise<ClubRecord[] | null> {
  let [row] = await db
    .select()
    .from(playerClubRecordsTable)
    .where(and(eq(playerClubRecordsTable.clubKey, clubKey), eq(playerClubRecordsTable.positionGroup, group)))
    .limit(1);
  if (!row) {
    const failKey = `${clubKey}|${group}`;
    if (Date.now() - (genFailAt.get(failKey) ?? 0) < 10 * 60 * 1000) return null;
    const records = await generateRecords(plan, clubName, group);
    if (records.length === 0) { genFailAt.set(failKey, Date.now()); return []; }
    try {
      [row] = await db
        .insert(playerClubRecordsTable)
        .values({ clubKey, clubName, positionGroup: group, recordsJson: JSON.stringify(records), createdAt: Date.now() })
        .returning();
    } catch {
      [row] = await db
        .select()
        .from(playerClubRecordsTable)
        .where(and(eq(playerClubRecordsTable.clubKey, clubKey), eq(playerClubRecordsTable.positionGroup, group)))
        .limit(1);
    }
  }
  return row ? (JSON.parse(row.recordsJson) as ClubRecord[]) : [];
}

function enrichRecords(records: ClubRecord[], tallies: { career: Record<string, number>; bestSeason: Record<string, number> }) {
  return records.map((r) => {
    const mine = r.scope === "season" ? tallies.bestSeason[r.statType] : tallies.career[r.statType];
    return { ...r, mine, broken: mine >= r.value, progress: Math.max(0, Math.min(1, r.value > 0 ? mine / r.value : 0)) };
  });
}

router.get("/player/:careerId/records", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id)))
      .limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    if (!career.clubName?.trim()) { res.json({ records: [], group: positionGroup(career.position), needsClub: true }); return; }

    const group = positionGroup(career.position);
    const clubKey = clubKeyFor(career.clubId, career.clubName);
    const records = await resolveClubRecords(clubKey, career.clubName, group, req.user!.plan ?? "free");
    if (records === null) { res.json({ records: [], group, clubName: career.clubName, retryLater: true }); return; }

    const tallies = await playerTallies(careerId, career.currentSeason);
    res.json({ records: enrichRecords(records, tallies), group, clubName: career.clubName });
  } catch (err) {
    console.error("[playerRecords] GET:", err);
    res.status(500).json({ error: "Erro ao buscar recordes" });
  }
});

// Records for a SPECIFIC club (used by the Clubs hub for past clubs). Tallies
// are scoped to that club's matches. Pass ?clubId when known (current club) so
// it reuses the id-keyed cache; past clubs key by normalized name.
router.get("/player/:careerId/club-records", requireAuth, async (req: AuthRequest, res) => {
  try {
    const careerId = parseInt(req.params.careerId, 10);
    const [career] = await db
      .select()
      .from(playerCareersTable)
      .where(and(eq(playerCareersTable.id, careerId), eq(playerCareersTable.userId, req.user!.id)))
      .limit(1);
    if (!career) { res.status(403).json({ error: "Acesso negado" }); return; }

    const clubName = String(req.query.clubName ?? "").trim();
    const clubId = parseInt(String(req.query.clubId ?? "0"), 10) || 0;
    if (!clubName) { res.json({ records: [], group: positionGroup(career.position), needsClub: true }); return; }

    const group = positionGroup(career.position);
    const clubKey = clubKeyFor(clubId, clubName);
    const records = await resolveClubRecords(clubKey, clubName, group, req.user!.plan ?? "free");
    if (records === null) { res.json({ records: [], group, clubName, retryLater: true }); return; }

    const tallies = await playerTallies(careerId, career.currentSeason, clubName);
    res.json({ records: enrichRecords(records, tallies), group, clubName });
  } catch (err) {
    console.error("[playerRecords] GET club-records:", err);
    res.status(500).json({ error: "Erro ao buscar recordes do clube" });
  }
});

export default router;
