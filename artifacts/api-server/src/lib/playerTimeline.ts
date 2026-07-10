import { db, playerCareerEventsTable, playerMatchesTable } from "@workspace/db";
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

  if (match.goals >= 3) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⚽", category: "resultado", title: `${match.goals} goals vs ${match.opponentName}`, meta: { ...meta, kind: "hattrick" } });
  } else if (rating >= 9.0) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "⭐", category: "resultado", title: `${match.rating} rating vs ${match.opponentName}`, meta: { ...meta, kind: "gala" } });
  } else if (match.motm) {
    // MOTM only counts when the player themselves was MOTM (matched upstream).
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🌟", category: "resultado", title: `Man of the match vs ${match.opponentName}`, meta: { ...meta, kind: "motm" } });
  }
  if (redCard) {
    await emitCareerEvent(careerId, { ...base, eventType: "performance", icon: "🟥", category: "resultado", title: `Sent off vs ${match.opponentName}`, meta: { ...meta, kind: "redcard" } });
  }

  // Season milestones (goals/assists), fired once when newly crossed.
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

// Remove a match's timeline events when the match is deleted (mirrors the news
// back-link cleanup). Milestones stay — they reflect a threshold once crossed.
export async function removeMatchTimelineEvents(careerId: number, matchId: number): Promise<void> {
  try {
    await db.delete(playerCareerEventsTable).where(and(eq(playerCareerEventsTable.playerCareerId, careerId), eq(playerCareerEventsTable.matchId, matchId), eq(playerCareerEventsTable.eventType, "performance")));
  } catch (err) {
    console.error("[playerTimeline] removeMatchTimelineEvents failed:", err);
  }
}
