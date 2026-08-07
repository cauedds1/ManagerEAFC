import { db, playerCareersTable, playerMatchesTable, playerAttributesTable, playerInjuriesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";

// ─────────────────────────────────────────────────────────────────────────────
// Single source of truth for "who is this player and how is he doing", reused by
// every player-mode AI feature (news, social, chat, objectives) so the narrative
// is consistent and grounded. It answers three questions the story hinges on:
//   1. Is he the squad's star or a nobody?  → player OVR vs squad avg/max
//   2. Is he experienced or a kid?          → age
//   3. Is the team strong or weak?          → squad average OVR (tier)
// ...then layers the actual on-pitch performance (season totals, form, cards).
// ─────────────────────────────────────────────────────────────────────────────

// Fallback OVR when no attribute snapshot exists: rough average of the 6 stats.
function overallFromAttrs(json: string | null | undefined): number | null {
  try {
    const v = JSON.parse(json || "{}") as Record<string, number>;
    const nums = Object.values(v).filter((n) => typeof n === "number" && n > 0);
    if (nums.length < 5) return null;
    return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
  } catch { return null; }
}

function teamTier(avg: number | null): string {
  if (avg == null || avg <= 0) return "";
  if (avg >= 83) return "de elite";
  if (avg >= 78) return "forte";
  if (avg >= 72) return "mediano";
  return "modesto";
}

function experienceStage(age: number | null): string {
  if (age == null) return "fase de carreira indefinida";
  if (age < 20) return "joia / muito jovem";
  if (age <= 23) return "jovem em ascensão";
  if (age <= 29) return "no auge da carreira";
  if (age <= 32) return "experiente";
  return "veterano / reta final";
}

function standing(ovr: number | null, squadAvg: number | null, squadMax: number | null, startsShare: number): string {
  if (ovr == null || squadAvg == null || squadAvg <= 0) {
    return startsShare >= 0.6 ? "titular na prática" : "ainda buscando seu espaço";
  }
  const gap = ovr - squadAvg;
  let base: string;
  if ((squadMax && ovr >= squadMax - 1) || gap >= 7) base = "craque, a maior estrela do elenco";
  else if (gap >= 3) base = "peça-chave, um dos melhores do elenco";
  else if (gap >= -2) base = "titular na média do elenco";
  else if (gap >= -5) base = "jogador de rotação buscando se firmar";
  else base = "reserva / promessa em desenvolvimento";
  if (startsShare >= 0.7 && gap < 3) base += ", mas é titular absoluto na prática";
  else if (startsShare <= 0.2 && gap >= 3) base += ", porém vem sendo pouco aproveitado";
  return base;
}

function formLabel(avg: number, count: number): string {
  if (count < 2) return "poucos jogos";
  if (avg >= 7.8) return "ótima";
  if (avg >= 7.0) return "boa";
  if (avg >= 6.0) return "regular";
  if (avg >= 5.0) return "ruim";
  return "péssima";
}

export interface RecentMatch { date: string; opponent: string; result: string; myGoals: number; opGoals: number; goals: number; assists: number; rating: string; minutes: number; motm: boolean; competition: string; seasonYear: string }

export interface PlayerPerfContext {
  name: string; position: string; age: number | null; nationality: string;
  club: string; league: string; season: string;
  ovr: number | null; squadAvgOvr: number | null; squadMaxOvr: number | null; squadSize: number;
  standingLabel: string; teamTierLabel: string; experienceLabel: string;
  apps: number; goals: number; assists: number; minutes: number; avgRating: number | null;
  motm: number; cleanSheets: number; wins: number; draws: number; losses: number; yellows: number; reds: number;
  startsShare: number;
  form: { w: number; d: number; l: number; goals: number; assists: number; avg: number; label: string; count: number } | null;
  injured: boolean; injuredSince: string;
  recent: RecentMatch[];
  /** Ready-to-inject PT block: identity + standing + performance + recent. */
  block: string;
}

export async function buildPlayerPerfContext(
  careerId: number,
  opts: { seasonYear?: string; recentLimit?: number; fetchLimit?: number } = {},
): Promise<PlayerPerfContext | null> {
  const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
  if (!career) return null;

  const season = opts.seasonYear ?? career.currentSeason ?? "";
  const recentLimit = opts.recentLimit ?? 5;
  const fetchLimit = opts.fetchLimit ?? 12;

  // Player OVR from the latest attribute snapshot (user-entered in Atributos);
  // fall back to a rough attributes average only if no snapshot exists.
  const [latestAttr] = await db
    .select({ overall: playerAttributesTable.overall })
    .from(playerAttributesTable)
    .where(eq(playerAttributesTable.playerCareerId, careerId))
    .orderBy(desc(playerAttributesTable.date))
    .limit(1);
  const ovr = latestAttr?.overall && latestAttr.overall > 0 ? latestAttr.overall : overallFromAttrs(career.attributesDetail);
  const squadAvg = career.squadAvgOvr > 0 ? career.squadAvgOvr : null;
  const squadMax = career.squadMaxOvr > 0 ? career.squadMaxOvr : null;

  // CLUB context only — national-team games have their own separate story and
  // must not skew the club narrative (form, season totals, awards suggestions).
  const rows = await db
    .select({ date: playerMatchesTable.date, opponent: playerMatchesTable.opponentName, result: playerMatchesTable.result, myGoals: playerMatchesTable.myGoals, opGoals: playerMatchesTable.opponentGoals, goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, rating: playerMatchesTable.rating, minutes: playerMatchesTable.minutesPlayed, motm: playerMatchesTable.motm, competition: playerMatchesTable.competition, seasonYear: playerMatchesTable.seasonYear, yellow: playerMatchesTable.yellowCards, red: playerMatchesTable.redCards })
    .from(playerMatchesTable)
    .where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.teamContext, "club")))
    .orderBy(desc(playerMatchesTable.date))
    .limit(fetchLimit);

  const nameLc = career.playerName.trim().toLowerCase();
  const isMotm = (mm: string | null) => (mm || "").trim().toLowerCase() === nameLc && nameLc.length > 0;

  const played = rows.filter((m) => (m.minutes ?? 0) > 0);
  const recent: RecentMatch[] = played.slice(0, recentLimit).map((m) => ({
    date: m.date, opponent: m.opponent, result: m.result, myGoals: m.myGoals, opGoals: m.opGoals,
    goals: m.goals, assists: m.assists, rating: m.rating, minutes: m.minutes, motm: isMotm(m.motm),
    competition: m.competition, seasonYear: m.seasonYear,
  }));

  // Season aggregate.
  const seasonRows = rows.filter((m) => (m.seasonYear || "") === season || (!m.seasonYear && season === (career.currentSeason ?? "")));
  // For starts share and totals we prefer a full-season read when available.
  const seasonAll = await db
    .select({ result: playerMatchesTable.result, goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, rating: playerMatchesTable.rating, minutes: playerMatchesTable.minutesPlayed, motm: playerMatchesTable.motm, opGoals: playerMatchesTable.opponentGoals, yellow: playerMatchesTable.yellowCards, red: playerMatchesTable.redCards, seasonYear: playerMatchesTable.seasonYear })
    .from(playerMatchesTable)
    .where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.teamContext, "club")));
  // Blank-season legacy rows only count toward the CURRENT season (otherwise
  // they'd inflate every past/future season's totals and award suggestions).
  const isCurrent = season === (career.currentSeason ?? "");
  const inSeason = (sy: string | null | undefined) => (sy || "") === season || (!sy && isCurrent);
  // Zero minutes means the player did not feature (injured, suspended, unused
  // sub). The fixture is the club's; it is not an appearance of theirs.
  const sm = seasonAll.filter((m) => inSeason(m.seasonYear) && (m.minutes ?? 0) > 0);

  let goals = 0, assists = 0, minutes = 0, wins = 0, draws = 0, losses = 0, cleanSheets = 0, motm = 0, rSum = 0, rN = 0, yellows = 0, reds = 0, starts = 0;
  for (const m of sm) {
    goals += m.goals; assists += m.assists; minutes += m.minutes; yellows += m.yellow ?? 0; reds += m.red ?? 0;
    if (m.result === "vitoria") wins++; else if (m.result === "empate") draws++; else losses++;
    if (m.opGoals === 0) cleanSheets++;
    if (m.minutes >= 60) starts++;
    if (isMotm(m.motm)) motm++;
    const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { rSum += r; rN++; }
  }
  const apps = sm.length;
  const avgRating = rN ? rSum / rN : null;
  const startsShare = apps ? starts / apps : 0;

  // Recent form (last 5 overall, chronological-agnostic — most recent slice).
  const last5 = played.slice(0, 5);
  let fw = 0, fd = 0, fl = 0, fg = 0, fa = 0, frs = 0, frn = 0;
  for (const m of last5) {
    if (m.result === "vitoria") fw++; else if (m.result === "empate") fd++; else fl++;
    fg += m.goals; fa += m.assists; const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { frs += r; frn++; }
  }
  const favg = frn ? frs / frn : 0;
  const form = last5.length ? { w: fw, d: fd, l: fl, goals: fg, assists: fa, avg: favg, label: formLabel(favg, last5.length), count: last5.length } : null;

  // The national team is kept out of the club numbers above on purpose — it is
  // a separate story and would skew form and season totals. But leaving it out
  // entirely meant the AI had no idea the player had ever been capped, and
  // wrote as if the call-ups never happened. It gets its own line instead.
  const capRows = await db
    .select({ date: playerMatchesTable.date, opponent: playerMatchesTable.opponentName, goals: playerMatchesTable.goals, assists: playerMatchesTable.assists, minutes: playerMatchesTable.minutesPlayed, competition: playerMatchesTable.competition })
    .from(playerMatchesTable)
    .where(and(eq(playerMatchesTable.playerCareerId, careerId), eq(playerMatchesTable.teamContext, "national")))
    .orderBy(desc(playerMatchesTable.date));
  const capped = capRows.filter((m) => (m.minutes ?? 0) > 0);
  const natGoals = capped.reduce((s, m) => s + m.goals, 0);
  const natAssists = capped.reduce((s, m) => s + m.assists, 0);
  const natTeam = (career.nationalTeamName || "").trim();
  const nationalStr = capped.length
    ? `- SELEÇÃO${natTeam ? ` (${natTeam})` : ""}: ${capped.length} jogo(s), ${natGoals} gol(s), ${natAssists} assist. Último: ${capped[0].date} vs ${capped[0].opponent}${capped[0].competition ? ` [${capped[0].competition}]` : ""}. É um jogador convocado — trate as convocações como parte real da carreira.`
    : natTeam
      ? `- SELEÇÃO: vinculado a ${natTeam}, mas ainda sem jogos registrados pela seleção.`
      : "";

  const activeInjuries = await db.select({ date: playerInjuriesTable.date }).from(playerInjuriesTable).where(and(eq(playerInjuriesTable.playerCareerId, careerId), eq(playerInjuriesTable.status, "active")));
  const injured = activeInjuries.length > 0;
  const injuredSince = injured ? (activeInjuries[0].date ?? "") : "";

  // Age relative to the IN-GAME season ("2029/30" → 2029), not the real-world
  // year — long careers would otherwise freeze the player's age.
  const seasonStartYear = parseInt((season || "").slice(0, 4), 10);
  const refYear = isFinite(seasonStartYear) && seasonStartYear > 1900 ? seasonStartYear : new Date().getFullYear();
  const age = career.birthYear ? refYear - career.birthYear : null;
  const standingLabel = standing(ovr, squadAvg, squadMax, startsShare);
  const teamTierLabel = teamTier(squadAvg);
  const experienceLabel = experienceStage(age);

  // ── Rendered block ──
  const recentStr = recent.length
    ? recent.map((m) => {
        const r = m.result === "vitoria" ? "V" : m.result === "derrota" ? "D" : "E";
        const motmTag = m.motm ? " (MELHOR EM CAMPO)" : "";
        return `- ${m.date} ${r} ${m.myGoals}x${m.opGoals} vs ${m.opponent} [${m.competition || "—"}]: ${m.goals}G ${m.assists}A, nota ${m.rating}, ${m.minutes}min${motmTag}`;
      }).join("\n")
    : "Sem partidas registradas ainda.";

  const seasonLine = apps > 0
    ? `- Temporada ${season}: ${apps} jogos, ${goals} gols, ${assists} assist., ${minutes} min, nota média ${avgRating ? avgRating.toFixed(2) : "—"} | ${motm}x melhor em campo, ${cleanSheets} sem sofrer gol | ${wins}V ${draws}E ${losses}D${yellows || reds ? ` | ${yellows} amarelo(s), ${reds} vermelho(s)` : ""}`
    : "- Ainda sem jogos nesta temporada.";
  const formStr = form ? `- Forma recente (últimos ${form.count}): ${form.w}V ${form.d}E ${form.l}D, ${form.goals}G ${form.assists}A, nota média ${form.avg ? form.avg.toFixed(2) : "—"} → fase ${form.label}.` : "";
  const injuryStr = injured ? `- ATENÇÃO: está LESIONADO atualmente${injuredSince ? ` (desde ${injuredSince})` : ""}.` : "";
  const ovrStr = ovr != null ? ` (OVR ${ovr}${squadAvg ? `, elenco média ~${squadAvg}${squadMax ? `, melhor ~${squadMax}` : ""}` : ""})` : "";

  const block = `QUEM É O JOGADOR — use para CALIBRAR o tom (destaque, expectativa, cobrança), mas NUNCA escreva o número do overall/OVR:
- ${career.playerName}, ${career.position || "posição indefinida"}, ${age != null ? `${age} anos` : "idade ?"}, ${career.nationality || "nacionalidade ?"}
- Clube: ${career.clubName || "?"} (${career.clubLeague || "?"})${teamTierLabel ? ` — elenco ${teamTierLabel}` : ""}
- Papel no elenco: ${standingLabel}${ovrStr}
- Fase de carreira: ${experienceLabel}
DESEMPENHO:
${seasonLine}
${formStr ? formStr + "\n" : ""}${nationalStr ? nationalStr + "\n" : ""}${injuryStr ? injuryStr + "\n" : ""}PARTIDAS RECENTES (mais recente primeiro):
${recentStr}`;

  return {
    name: career.playerName, position: career.position ?? "", age, nationality: career.nationality ?? "",
    club: career.clubName ?? "", league: career.clubLeague ?? "", season,
    ovr, squadAvgOvr: squadAvg, squadMaxOvr: squadMax, squadSize: career.squadSize ?? 0,
    standingLabel, teamTierLabel, experienceLabel,
    apps, goals, assists, minutes, avgRating, motm, cleanSheets, wins, draws, losses, yellows, reds, startsShare,
    form, injured, injuredSince, recent, block,
  };
}
