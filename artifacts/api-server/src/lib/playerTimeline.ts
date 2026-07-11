import { db, playerCareerEventsTable, playerMatchesTable, playerCareersTable, playerClubHistoryTable, playerAwardsTable, playerInjuriesTable, playerSeasonsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

type PlayerMatchRow = typeof playerMatchesTable.$inferSelect;

// Structured, LANGUAGE-NEUTRAL event input. Display text is built in the UI
// from eventType + meta so the timeline localizes to pt/en/de/es. `title`
// holds an English fallback for safety/debugging and older clients.
export interface CareerEventInput {
  eventType: string;   // transfer|trophy|award|record|injury|recovery|milestone|performance|season|debut|contract
  title: string;       // English fallback
  icon: string;
  category?: string;
  date?: string;       // YYYY-MM-DD; blank → ordered by createdAt
  seasonYear?: string;
  matchId?: number;
  meta?: Record<string, unknown>;
}

// Insert one timeline event (fire-and-forget from route hooks). Never throws to
// the caller — a timeline failure must not break a match save or a transfer.
export async function emitCareerEvent(careerId: number, ev: CareerEventInput): Promise<void> {
  try {
    await db.insert(playerCareerEventsTable).values({
      playerCareerId: careerId,
      seasonYear: ev.seasonYear ?? "",
      date: ev.date ?? "",
      eventType: ev.eventType,
      title: ev.title,
      description: "",
      icon: ev.icon,
      category: ev.category ?? "",
      matchId: ev.matchId ?? 0,
      metaJson: ev.meta ? JSON.stringify(ev.meta) : "",
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error("[playerTimeline] emitCareerEvent failed:", err);
  }
}

// True if a career already has an event of this type carrying this meta.kind
// and value — used to fire milestones only once even if a match is re-saved.
async function milestoneExists(careerId: number, eventType: string, kind: string, value: number): Promise<boolean> {
  const rows = await db
    .select({ id: playerCareerEventsTable.id, metaJson: playerCareerEventsTable.metaJson })
    .from(playerCareerEventsTable)
    .where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.eventType, eventType)));
  for (const r of rows) {
    try {
      const m = JSON.parse(r.metaJson || "{}") as { kind?: string; value?: number };
      if (m.kind === kind && m.value === value) return true;
    } catch { /* ignore */ }
  }
  return false;
}

// Emit a "record broken" timeline event once per (tier, statType, scope).
// Called fire-and-forget from the records endpoint when a tier is beaten.
export async function emitRecordBrokenOnce(careerId: number, opts: { tier: string; statType: string; scope: string; title: string; entity: string; value: number; season?: string; seasonYear?: string }): Promise<void> {
  const kind = `record:${opts.tier}:${opts.statType}_${opts.scope}`;
  try {
    const rows = await db
      .select({ id: playerCareerEventsTable.id, metaJson: playerCareerEventsTable.metaJson })
      .from(playerCareerEventsTable)
      .where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.eventType, "record")));
    for (const r of rows) {
      try { if ((JSON.parse(r.metaJson || "{}") as { kind?: string }).kind === kind) return; } catch { /* ignore */ }
    }
    const icon = opts.tier === "world" ? "🌐" : opts.tier === "continent" ? "🌍" : opts.tier === "league" ? "🏆" : "🏟️";
    await emitCareerEvent(careerId, {
      eventType: "record", icon, category: "conquista", seasonYear: opts.seasonYear ?? "",
      title: opts.title,
      meta: { kind, tier: opts.tier, statType: opts.statType, scope: opts.scope, entity: opts.entity, value: opts.value, season: opts.season },
    });
  } catch (err) {
    console.error("[playerTimeline] emitRecordBrokenOnce failed:", err);
  }
}

const SEASON_GOAL_MARKS = [10, 20, 30, 40, 50];
const SEASON_ASSIST_MARKS = [10, 15, 20, 25];
const CAREER_GOAL_MARKS = [50, 100, 150, 200, 250, 300, 400, 500];
const CAREER_APP_MARKS = [100, 200, 300, 400, 500];
const STREAK_MARKS = [5, 7, 10, 15];

// Emit the timeline-worthy events for a freshly-saved match: standout
// performances + milestones (season and career). Deduped so editing/re-saving
// a match doesn't spam the timeline. Injuries are emitted by the match route's
// syncInjuryFromMatch, not here.
export async function emitMatchTimelineEvents(
  careerId: number,
  match: PlayerMatchRow,
  seasonMatches: PlayerMatchRow[],
  careerMatches: PlayerMatchRow[],
  playerName: string,
): Promise<void> {
  const base = { date: match.date, seasonYear: match.seasonYear, matchId: match.id };

  // Standout performances tied to THIS match — refresh on re-save by clearing
  // this match's performance rows first.
  try {
    const existing = await db
      .select({ id: playerCareerEventsTable.id })
      .from(playerCareerEventsTable)
      .where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.matchId, match.id), eq(playerCareerEventsTable.eventType, "performance")));
    if (existing.length > 0) {
      await db.delete(playerCareerEventsTable).where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.matchId, match.id), eq(playerCareerEventsTable.eventType, "performance")));
    }
  } catch { /* ignore */ }

  const rating = parseFloat(match.rating) || 0;
  const meta = { opponent: match.opponentName, goals: match.goals, assists: match.assists, rating: match.rating, competition: match.competition || "" };
  let redCard = false;
  try { redCard = !!(JSON.parse(match.eventsJson || "{}") as { redCard?: boolean }).redCard; } catch { /* ignore */ }

  // MOTM only counts when the USER was man of the match — the column stores a
  // free-text player name that can be a teammate's.
  const isOwnMotm = (match.motm || "").trim().toLowerCase() === (playerName || "").trim().toLowerCase() && !!(match.motm || "").trim();
  if (match.goals >= 3) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⚽", category: "resultado", title: `${match.goals} goals vs ${match.opponentName}`, meta: { ...meta, kind: "hattrick" } });
  } else if (rating >= 9.0) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⭐", category: "resultado", title: `${match.rating} rating vs ${match.opponentName}`, meta: { ...meta, kind: "gala" } });
  } else if (isOwnMotm) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🌟", category: "resultado", title: `Man of the match vs ${match.opponentName}`, meta: { ...meta, kind: "motm" } });
  }
  if (redCard) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🟥", category: "resultado", title: `Sent off vs ${match.opponentName}`, meta: { ...meta, kind: "redcard" } });
  }

  // Season milestones (goals/assists), fired once when newly crossed.
  // Club-context only: national matches keep their performance events above but
  // must not advance (or dedup-block) the club's goal/app/streak marks.
  if ((match.teamContext ?? "club") !== "club") return;
  const seasonChrono = seasonMatches
    .filter((m) => m.date < match.date || (m.date === match.date && m.id <= match.id));
  const seasonGoals = seasonChrono.reduce((s, m) => s + m.goals, 0);
  const seasonAssists = seasonChrono.reduce((s, m) => s + m.assists, 0);
  for (const mark of SEASON_GOAL_MARKS) {
    if (match.goals > 0 && seasonGoals >= mark && seasonGoals - match.goals < mark) {
      if (!await milestoneExists(careerId, "milestone", `season_goals_${match.seasonYear}`, mark)) {
        await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🎯", category: "conquista", title: `${mark} goals this season`, meta: { kind: `season_goals_${match.seasonYear}`, value: mark, season: match.seasonYear } });
      }
      break;
    }
  }
  for (const mark of SEASON_ASSIST_MARKS) {
    if (match.assists > 0 && seasonAssists >= mark && seasonAssists - match.assists < mark) {
      if (!await milestoneExists(careerId, "milestone", `season_assists_${match.seasonYear}`, mark)) {
        await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🅰️", category: "conquista", title: `${mark} assists this season`, meta: { kind: `season_assists_${match.seasonYear}`, value: mark, season: match.seasonYear } });
      }
      break;
    }
  }

  // Career milestones (all-time goals/appearances) — computed up to this match.
  const careerChrono = careerMatches
    .filter((m) => m.date < match.date || (m.date === match.date && m.id <= match.id));
  const careerGoals = careerChrono.reduce((s, m) => s + m.goals, 0);
  const careerApps = careerChrono.length;
  for (const mark of CAREER_GOAL_MARKS) {
    if (match.goals > 0 && careerGoals >= mark && careerGoals - match.goals < mark) {
      if (!await milestoneExists(careerId, "milestone", "career_goals", mark)) {
        await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🏅", category: "conquista", title: `${mark} career goals`, meta: { kind: "career_goals", value: mark } });
      }
      break;
    }
  }
  for (const mark of CAREER_APP_MARKS) {
    if (careerApps >= mark && careerApps - 1 < mark) {
      if (!await milestoneExists(careerId, "milestone", "career_apps", mark)) {
        await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "👕", category: "conquista", title: `${mark} career appearances`, meta: { kind: "career_apps", value: mark } });
      }
      break;
    }
  }

  // Scoring streak reaching a notable length.
  let streak = 0;
  for (let i = seasonChrono.length - 1; i >= 0; i--) { if (seasonChrono[i].goals > 0) streak++; else break; }
  for (const mark of STREAK_MARKS) {
    if (streak === mark && match.goals > 0) {
      if (!await milestoneExists(careerId, "milestone", `streak_${match.seasonYear}`, mark)) {
        await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🔥", category: "resultado", title: `Scored in ${mark} straight games`, meta: { kind: `streak_${match.seasonYear}`, value: mark } });
      }
      break;
    }
  }
}

// ─── Backfill ─────────────────────────────────────────────────────────────────
// Careers registered BEFORE the timeline existed would open an empty Journey.
// When the timeline is first read and has no events but the career has data,
// this rebuilds it from history: matches (performances + milestones, computed
// chronologically in memory), club history (debut + transfers), injuries,
// awards and finalized seasons. Runs once — afterwards the event count is > 0
// so it never re-runs; live hooks keep it current from then on.
const backfillInFlight = new Set<number>();

export async function backfillCareerTimeline(careerId: number): Promise<boolean> {
  if (backfillInFlight.has(careerId)) return false;
  backfillInFlight.add(careerId);
  try {
    const existing = await db
      .select({ id: playerCareerEventsTable.id })
      .from(playerCareerEventsTable)
      .where(eq(playerCareerEventsTable.playerCareerId, careerId))
      .limit(1);
    if (existing.length > 0) return false;

    const [career] = await db.select().from(playerCareersTable).where(eq(playerCareersTable.id, careerId)).limit(1);
    if (!career) return false;
    const playerName = career.playerName ?? "";

    const matches = (await db.select().from(playerMatchesTable).where(eq(playerMatchesTable.playerCareerId, careerId)))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const history = (await db.select().from(playerClubHistoryTable).where(eq(playerClubHistoryTable.playerCareerId, careerId)))
      .sort((a, b) => a.id - b.id);
    const awards = await db.select().from(playerAwardsTable).where(eq(playerAwardsTable.playerCareerId, careerId));
    const injuries = await db.select().from(playerInjuriesTable).where(eq(playerInjuriesTable.playerCareerId, careerId));
    const seasons = await db.select().from(playerSeasonsTable).where(eq(playerSeasonsTable.playerCareerId, careerId));

    if (matches.length === 0 && history.length === 0 && awards.length === 0) return false;

    // Debut + transfers from club history.
    if (history.length > 0) {
      const first = history[0];
      await emitCareerEvent(careerId, {
        eventType: "debut", icon: "🎬", category: "geral", seasonYear: first.startSeason ?? "",
        title: first.clubName ? `Career started at ${first.clubName}` : "Career started",
        meta: { club: first.clubName ?? "", playerName },
      });
      for (let i = 1; i < history.length; i++) {
        const h = history[i];
        await emitCareerEvent(careerId, {
          eventType: "transfer", icon: "✈️", category: "transferencia", seasonYear: h.startSeason ?? "",
          title: `${history[i - 1].clubName || "—"} → ${h.clubName}`,
          meta: { fromClub: history[i - 1].clubName ?? "", toClub: h.clubName ?? "", fee: h.transferFee ?? "", type: h.transferType ?? "" },
        });
      }
    }

    // Matches: single chronological pass with in-memory milestone tracking
    // (no per-check DB scans during backfill).
    let careerGoals = 0, careerApps = 0;
    const seasonGoals = new Map<string, number>();
    const seasonAssists = new Map<string, number>();
    const seasonStreak = new Map<string, number>();
    const fired = new Set<string>();
    const nameLc = playerName.trim().toLowerCase();

    for (const m of matches) {
      // Milestone counters are CLUB-context only — national games still emit
      // per-match performance events but never advance club goal/app marks.
      const isClubMatch = (m.teamContext ?? "club") === "club";
      const sy = m.seasonYear ?? "";
      if (isClubMatch) {
        careerApps += 1;
        careerGoals += m.goals;
        seasonGoals.set(sy, (seasonGoals.get(sy) ?? 0) + m.goals);
        seasonAssists.set(sy, (seasonAssists.get(sy) ?? 0) + m.assists);
        seasonStreak.set(sy, m.goals > 0 ? (seasonStreak.get(sy) ?? 0) + 1 : 0);
      }

      const base = { date: m.date, seasonYear: sy, matchId: m.id };
      const rating = parseFloat(m.rating) || 0;
      const meta = { opponent: m.opponentName, goals: m.goals, assists: m.assists, rating: m.rating, competition: m.competition || "" };
      let redCard = false;
      try { redCard = !!(JSON.parse(m.eventsJson || "{}") as { redCard?: boolean }).redCard; } catch { /* ignore */ }
      const isOwnMotm = (m.motm || "").trim().toLowerCase() === nameLc && !!(m.motm || "").trim();

      if (m.goals >= 3) {
        await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⚽", category: "resultado", title: `${m.goals} goals vs ${m.opponentName}`, meta: { ...meta, kind: "hattrick" } });
      } else if (rating >= 9.0) {
        await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⭐", category: "resultado", title: `${m.rating} rating vs ${m.opponentName}`, meta: { ...meta, kind: "gala" } });
      } else if (isOwnMotm) {
        await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🌟", category: "resultado", title: `Man of the match vs ${m.opponentName}`, meta: { ...meta, kind: "motm" } });
      }
      if (redCard) {
        await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🟥", category: "resultado", title: `Sent off vs ${m.opponentName}`, meta: { ...meta, kind: "redcard" } });
      }

      if (!isClubMatch) continue; // milestones below are club-context only
      const sg = seasonGoals.get(sy) ?? 0;
      for (const mark of SEASON_GOAL_MARKS) {
        const key = `sg:${sy}:${mark}`;
        if (m.goals > 0 && sg >= mark && sg - m.goals < mark && !fired.has(key)) {
          fired.add(key);
          await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🎯", category: "conquista", title: `${mark} goals this season`, meta: { kind: `season_goals_${sy}`, value: mark, season: sy } });
          break;
        }
      }
      const sa = seasonAssists.get(sy) ?? 0;
      for (const mark of SEASON_ASSIST_MARKS) {
        const key = `sa:${sy}:${mark}`;
        if (m.assists > 0 && sa >= mark && sa - m.assists < mark && !fired.has(key)) {
          fired.add(key);
          await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🅰️", category: "conquista", title: `${mark} assists this season`, meta: { kind: `season_assists_${sy}`, value: mark, season: sy } });
          break;
        }
      }
      for (const mark of CAREER_GOAL_MARKS) {
        const key = `cg:${mark}`;
        if (m.goals > 0 && careerGoals >= mark && careerGoals - m.goals < mark && !fired.has(key)) {
          fired.add(key);
          await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🏅", category: "conquista", title: `${mark} career goals`, meta: { kind: "career_goals", value: mark } });
          break;
        }
      }
      for (const mark of CAREER_APP_MARKS) {
        const key = `ca:${mark}`;
        if (careerApps === mark && !fired.has(key)) {
          fired.add(key);
          await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "👕", category: "conquista", title: `${mark} career appearances`, meta: { kind: "career_apps", value: mark } });
          break;
        }
      }
      const streak = seasonStreak.get(sy) ?? 0;
      for (const mark of STREAK_MARKS) {
        const key = `st:${sy}:${mark}`;
        if (streak === mark && m.goals > 0 && !fired.has(key)) {
          fired.add(key);
          await emitCareerEvent(careerId, { ...base, eventType: "milestone", icon: "🔥", category: "resultado", title: `Scored in ${mark} straight games`, meta: { kind: `streak_${sy}`, value: mark } });
          break;
        }
      }
    }

    // Injuries (+ recoveries).
    for (const inj of injuries) {
      await emitCareerEvent(careerId, {
        eventType: "injury", icon: "🩹", category: "lesao", date: inj.date ?? "", seasonYear: inj.seasonYear ?? "", matchId: inj.matchId ?? 0,
        title: `Injured vs ${inj.opponent ?? ""}`, meta: { opponent: inj.opponent ?? "", minute: inj.minute ?? 0 },
      });
      if (inj.status === "recovered") {
        await emitCareerEvent(careerId, {
          eventType: "recovery", icon: "💪", category: "lesao", seasonYear: inj.seasonYear ?? "",
          title: "Recovered from injury", meta: { opponent: inj.opponent ?? "" },
        });
      }
    }

    // Awards.
    for (const a of awards) {
      await emitCareerEvent(careerId, {
        eventType: "award", icon: "🏆", category: "conquista", seasonYear: a.season ?? "",
        title: a.awardName || "Award", meta: { awardName: a.awardName, awardType: a.awardType, competition: a.competition ?? "" },
      });
    }

    // Finalized seasons.
    for (const s of seasons) {
      if (!s.finalized) continue;
      let position = 0;
      try { position = Number((JSON.parse(s.summaryJson || "{}") as { league?: { position?: number } }).league?.position ?? 0); } catch { /* ignore */ }
      await emitCareerEvent(careerId, {
        eventType: "season", icon: "🗓️", category: "geral", seasonYear: s.label,
        title: `${s.label} season finished`, meta: { season: s.label, position, titles: [] },
      });
    }

    return true;
  } catch (err) {
    console.error("[playerTimeline] backfill failed:", err);
    return false;
  } finally {
    backfillInFlight.delete(careerId);
  }
}

// Remove a match's timeline events when the match is deleted (mirrors the news
// back-link cleanup). Milestones stay — they reflect a threshold once crossed;
// performance AND injury events are match-bound facts, so both go.
export async function removeMatchTimelineEvents(careerId: number, matchId: number, types: string[] = ["performance", "injury"]): Promise<void> {
  try {
    for (const t of types) {
      await db.delete(playerCareerEventsTable).where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.matchId, matchId), eq(playerCareerEventsTable.eventType, t)));
    }
  } catch (err) {
    console.error("[playerTimeline] removeMatchTimelineEvents failed:", err);
  }
}
