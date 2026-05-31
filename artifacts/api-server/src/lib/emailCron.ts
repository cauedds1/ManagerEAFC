import { db, usersTable, careersTable, seasonsTable, seasonDataTable } from "@workspace/db";
import { and, lt, isNotNull, eq, inArray } from "drizzle-orm";
import {
  sendInactivityReminderEmail,
  sendCareerPausedEmail,
  sendWeeklySummaryEmail,
} from "./emailClient";

type Lang = "pt" | "en" | "de" | "es";

function isMonday(): boolean {
  return new Date().getDay() === 1;
}

/** Infer language from email domain as a fallback when the stored lang may be wrong.
 *  .de / .at / .ch / .nl / .be → "de"
 *  .pt / .br → "pt"
 *  everything else → "en"
 */
function langFromEmail(email: string): Lang {
  const tld = email.split(".").pop()?.toLowerCase() ?? "";
  if (["de", "at", "ch", "nl", "be", "fr", "es", "it", "pl", "cz", "dk", "fi", "no", "se", "ro", "hu"].includes(tld)) return "de";
  if (["pt", "br"].includes(tld)) return "pt";
  return "en";
}

/** Resolve the best lang for a user: prefer the stored DB value unless it's "pt"
 *  and the email domain strongly suggests another language. */
function resolveUserLang(storedLang: string | null | undefined, email: string): Lang {
  const lang = (storedLang === "en" || storedLang === "de" || storedLang === "pt" || storedLang === "es") ? storedLang as Lang : null;
  if (lang && lang !== "pt") return lang; // explicitly set to en/de/es — trust it
  const detected = langFromEmail(email);
  if (lang === "pt" && detected !== "pt") return detected; // stored "pt" but email domain says otherwise
  return lang ?? detected;
}

// ─── Inactivity reminder (7 days without login) ──────────────────────────────

async function runInactivityCheck(): Promise<void> {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;

  // Users inactive 7-14 days (no login), email not sent in last 14 days
  const users = await db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
      lang: usersTable.lang,
      lastLoginAt: usersTable.lastLoginAt,
      emailNotificationSentAt: usersTable.emailNotificationSentAt,
    })
    .from(usersTable)
    .where(
      and(
        lt(usersTable.lastLoginAt, sevenDaysAgo),
        isNotNull(usersTable.lastLoginAt),
      ),
    );

  for (const user of users) {
    // Skip if notified recently
    if (user.emailNotificationSentAt && user.emailNotificationSentAt > fourteenDaysAgo) continue;

    // Get active career info
    const [career] = await db
      .select({ clubName: careersTable.clubName, season: careersTable.season, currentSeasonId: careersTable.currentSeasonId })
      .from(careersTable)
      .where(eq(careersTable.userId, user.id))
      .limit(1);

    try {
      await db.update(usersTable).set({ emailNotificationSentAt: Date.now() }).where(eq(usersTable.id, user.id));
      await sendInactivityReminderEmail(
        user.email,
        user.name,
        career?.clubName,
        career?.season || undefined,
        resolveUserLang(user.lang, user.email),
      );
      console.log(`[emailCron] inactivity reminder sent to user ${user.id}`);
    } catch (err) {
      console.error(`[emailCron] inactivity reminder failed for user ${user.id}:`, err);
    }
  }
}

// ─── Career paused (career not updated in 10+ days) ──────────────────────────

async function runCareerPausedCheck(): Promise<void> {
  const tenDaysAgo = Date.now() - 10 * 24 * 60 * 60 * 1000;
  const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;

  const careers = await db
    .select({
      id: careersTable.id,
      userId: careersTable.userId,
      clubName: careersTable.clubName,
      season: careersTable.season,
      updatedAt: careersTable.updatedAt,
      currentSeasonId: careersTable.currentSeasonId,
    })
    .from(careersTable)
    .where(
      and(
        lt(careersTable.updatedAt, tenDaysAgo),
        isNotNull(careersTable.userId),
      ),
    );

  for (const career of careers) {
    if (!career.userId) continue;

    const [user] = await db
      .select({ email: usersTable.email, name: usersTable.name, lang: usersTable.lang, emailNotificationSentAt: usersTable.emailNotificationSentAt, lastLoginAt: usersTable.lastLoginAt })
      .from(usersTable)
      .where(eq(usersTable.id, career.userId))
      .limit(1);

    if (!user) continue;
    if (user.emailNotificationSentAt && user.emailNotificationSentAt > fourteenDaysAgo) continue;

    // Get active season label
    let seasonLabel = career.season || "";
    if (career.currentSeasonId) {
      const [season] = await db.select({ label: seasonsTable.label }).from(seasonsTable).where(eq(seasonsTable.id, career.currentSeasonId)).limit(1);
      if (season) seasonLabel = season.label;
    }

    const daysSince = Math.floor((Date.now() - career.updatedAt) / (24 * 60 * 60 * 1000));

    try {
      await db.update(usersTable).set({ emailNotificationSentAt: Date.now() }).where(eq(usersTable.id, career.userId));
      await sendCareerPausedEmail(
        user.email,
        user.name,
        career.clubName,
        seasonLabel,
        daysSince,
        resolveUserLang(user.lang, user.email),
      );
      console.log(`[emailCron] career paused reminder sent to user ${career.userId}`);
    } catch (err) {
      console.error(`[emailCron] career paused reminder failed for user ${career.userId}:`, err);
    }
  }
}

// ─── Weekly summary (every Monday) ───────────────────────────────────────────

async function runWeeklySummary(): Promise<void> {
  if (!isMonday()) return;

  const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const careers = await db
    .select({
      id: careersTable.id,
      userId: careersTable.userId,
      clubName: careersTable.clubName,
      season: careersTable.season,
      currentSeasonId: careersTable.currentSeasonId,
      updatedAt: careersTable.updatedAt,
    })
    .from(careersTable)
    .where(
      and(
        isNotNull(careersTable.userId),
        // only users with activity in the last week
        lt(careersTable.updatedAt, Date.now()),
      ),
    );

  for (const career of careers) {
    if (!career.userId || career.updatedAt < oneWeekAgo - 1000) {
      // Only send if career was updated in the last 7 days (has recent activity)
      if (career.updatedAt < oneWeekAgo) continue;
    }

    const [user] = await db
      .select({ email: usersTable.email, name: usersTable.name, lang: usersTable.lang })
      .from(usersTable)
      .where(eq(usersTable.id, career.userId!))
      .limit(1);

    if (!user) continue;

    // Get current season data for match stats
    let seasonLabel = career.season || "";
    let stats = { matches: 0, wins: 0, draws: 0, losses: 0, position: undefined as number | undefined };

    if (career.currentSeasonId) {
      const [season] = await db.select({ label: seasonsTable.label }).from(seasonsTable).where(eq(seasonsTable.id, career.currentSeasonId)).limit(1);
      if (season) seasonLabel = season.label;

      const dataRows = await db
        .select({ key: seasonDataTable.key, valueJson: seasonDataTable.valueJson })
        .from(seasonDataTable)
        .where(
          and(
            eq(seasonDataTable.seasonId, career.currentSeasonId),
            inArray(seasonDataTable.key, ["matches", "wins", "draws", "losses", "position"]),
          ),
        );

      for (const row of dataRows) {
        try {
          const val = JSON.parse(row.valueJson);
          if (row.key === "matches") stats.matches = Number(val) || 0;
          if (row.key === "wins") stats.wins = Number(val) || 0;
          if (row.key === "draws") stats.draws = Number(val) || 0;
          if (row.key === "losses") stats.losses = Number(val) || 0;
          if (row.key === "position") stats.position = Number(val) || undefined;
        } catch {}
      }
    }

    // Only send if there's meaningful data
    if (stats.matches === 0) continue;

    try {
      await sendWeeklySummaryEmail(
        user.email,
        user.name,
        career.clubName,
        seasonLabel,
        stats,
        resolveUserLang(user.lang, user.email),
      );
      console.log(`[emailCron] weekly summary sent to user ${career.userId}`);
    } catch (err) {
      console.error(`[emailCron] weekly summary failed for user ${career.userId}:`, err);
    }
  }
}

// ─── Main cron runner ─────────────────────────────────────────────────────────

let cronStarted = false;

export function startEmailCron(): void {
  if (cronStarted) return;
  cronStarted = true;

  const INTERVAL_MS = 60 * 60 * 1000; // run every hour

  console.log("[emailCron] Email cron started — runs every hour");

  const run = async () => {
    try {
      await runInactivityCheck();
    } catch (err) {
      console.error("[emailCron] inactivity check error:", err);
    }
    try {
      await runCareerPausedCheck();
    } catch (err) {
      console.error("[emailCron] career paused check error:", err);
    }
    try {
      await runWeeklySummary();
    } catch (err) {
      console.error("[emailCron] weekly summary error:", err);
    }
  };

  // Run once after 5 minutes on startup, then every hour
  setTimeout(() => {
    run();
    setInterval(run, INTERVAL_MS);
  }, 5 * 60 * 1000);
}
