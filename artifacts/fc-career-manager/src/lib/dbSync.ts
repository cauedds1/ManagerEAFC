import { loadSeasonData, loadCareerData, putSeasonData, putCareerData } from "@/lib/apiStorage";
import { getNewsTombstones, mergeNewsTombstones, saveNewsTombstones, fetchNewsFromDb, notifyNewsChanged } from "@/lib/noticiaStorage";
import { fetchMatchesFromDb, reconcileCapturedMatches } from "@/lib/matchStorage";
import { hydrateRivalsCache } from "@/lib/rivalsStorage";
import { hydrateFanMoodCache } from "@/lib/fanMoodStorage";
import { hydrateBoardMoodCache, hydrateBoardCrisisCache } from "@/lib/boardMoodStorage";
import { hydrateSeasonObjectivesCache } from "@/lib/seasonObjectivesStorage";
import { sessionSet, sessionGet } from "@/lib/sessionStore";
import { safeSetJson } from "@/lib/safeLocalStorage";
import { getEffectiveToken } from "@/lib/authToken";
import { hydrateMissionsFromDb, getMissionsLocalState } from "@/lib/missionStorage";
import { hydrateCustomFormations } from "@/lib/customFormations";
import { hydrateNationalMatches } from "@/lib/matchStorage";

function matchesKey(sid: string) { return `fc-career-manager-matches-${sid}`; }
function statsKey(sid: string) { return `fc-career-manager-stats-${sid}`; }
function transfersKey(sid: string) { return `fc-career-manager-transfers-${sid}`; }
function leagueKey(sid: string) { return `fc-career-manager-league-${sid}`; }
function compStandingsKey(sid: string) { return `fc-career-manager-comp-standings-${sid}`; }
function financeKey(sid: string) { return `fc-financeiro-settings-${sid}`; }
function newsKey(sid: string) { return `fc-career-noticias-${sid}`; }
function injuryKey(sid: string) { return `fc-injuries-${sid}`; }
function summaryKey(sid: string) { return `fc-season-summary-${sid}`; }
function windowKey(sid: string) { return `fc-career-manager-transfer-window-${sid}`; }

function overridesKey(cid: string) { return `fc-career-manager-overrides-${cid}`; }
function lineupKey(cid: string) { return `fc-career-manager-lineup-${cid}`; }
function benchKey(cid: string) { return `fc-career-manager-bench-${cid}`; }
function formationKey(cid: string) { return `fc-career-manager-formation-${cid}`; }
function membersKey(cid: string) { return `fc-diretoria-members-${cid}`; }
function meetingsKey(cid: string) { return `fc-diretoria-meetings-${cid}`; }
function notifKey(cid: string) { return `fc-diretoria-notifications-${cid}`; }
function convKey(cid: string, mid: string) { return `fc-diretoria-conv-${cid}-${mid}`; }
function trophiesKey(cid: string) { return `fc-cm-trophies-${cid}`; }
function compResultsKey(cid: string) { return `fc-cm-comp-results-${cid}`; }
function customPlayersKey(cid: string) { return `fc-career-manager-custom-players-${cid}`; }
function formerPlayersKey(cid: string) { return `fc-career-manager-former-players-${cid}`; }
function hiddenKey(cid: string) { return `fc-career-manager-hidden-players-${cid}`; }
function exitSeasonKey(cid: string) { return `fc-career-manager-exit-season-${cid}`; }
function basePlayersKey(cid: string) { return `fc-career-manager-base-players-${cid}`; }
function criaRecordsKey(cid: string) { return `fc-career-manager-cria-records-${cid}`; }
function baseLastAdvanceKey(cid: string) { return `fc-career-manager-base-last-advance-${cid}`; }
function consolidatedSquadCareerKey(cid: string) { return `fc-career-manager-consolidated-squad-${cid}`; }

function getLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch { return null; }
}

function getLocalTs(key: string): number {
  try { return parseInt(localStorage.getItem(key + "__ts") ?? "0", 10); } catch { return 0; }
}

const FRESHNESS_WINDOW_MS = 30_000;

function authHeaders(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function resolveField<T>(
  seasonId: string,
  lsKey: string,
  dbValue: T | undefined,
  onResolved: (value: T) => void,
  dbKey: string,
): void {
  const localData = getLocal<T>(lsKey);
  const localTs = getLocalTs(lsKey);
  const localIsFresh = localData !== null && Date.now() - localTs < FRESHNESS_WINDOW_MS;

  if (localIsFresh) {
    onResolved(localData!);
    if (dbValue === undefined) {
      void putSeasonData(seasonId, dbKey, localData);
    }
  } else if (dbValue !== undefined) {
    onResolved(dbValue);
    safeSetJson(lsKey, dbValue);
  } else if (localData !== null) {
    onResolved(localData);
  }
}

/**
 * Hydrates the local caches for a season.
 *
 * @param providedData  Already-loaded payload. The public share viewer passes
 *   it because it has no auth token and must not fetch or push anything; the
 *   normal path leaves it undefined and loads from the API.
 */
export async function syncSeasonFromDb(
  seasonId: string,
  providedData?: Record<string, unknown>,
): Promise<void> {
  const readOnly = providedData !== undefined;
  const data = providedData ?? await loadSeasonData(seasonId);

  if (Object.keys(data).length === 0) {
    if (readOnly) return;
    await migrateSeasonToDb(seasonId);
    return;
  }

  if (readOnly) {
    // A shared career is a snapshot: adopt it wholesale, never merge it with
    // whatever this browser happens to hold for its own careers.
    if (data.matches !== undefined) sessionSet(matchesKey(seasonId), data.matches);
    if (data.matches_national !== undefined) hydrateNationalMatches(seasonId, data.matches_national);
  } else {
  // Matches now live in their own table, one row per match, so the season log
  // is read from there. The union with the local copy is what carries back
  // anything this device still holds that the table never received — and it is
  // what lets the desktop capture client and an open tab both write without
  // either one erasing the other.
  {
    type MatchLike = { id?: string; createdAt?: number };
    {
      // Awaited, like the news merge: callers read getMatches() as soon as the
      // sync resolves, so returning before the log has landed would hand the
      // dashboard an empty season and let its backfill run on nothing.
      const remote = await fetchMatchesFromDb(seasonId);
      const localMatches = getLocal<MatchLike[]>(matchesKey(seasonId)) ?? [];
      // No table yet and nothing local: fall back to the legacy blob.
      const noSource = !remote && localMatches.length === 0;
      if (noSource && data.matches !== undefined) {
        resolveField(seasonId, matchesKey(seasonId), data.matches as unknown[] | undefined,
          (v) => sessionSet(matchesKey(seasonId), v), "matches");
      }

      const dropped = new Set(remote?.deleted ?? []);
      const byId = new Map<string, MatchLike>();
      for (const m of (remote?.matches ?? []) as MatchLike[]) {
        if (m?.id && !dropped.has(m.id)) byId.set(m.id, m);
      }
      let localOnly = 0;
      for (const m of localMatches) {
        if (m?.id && !dropped.has(m.id) && !byId.has(m.id)) { byId.set(m.id, m); localOnly++; }
      }
      const merged = [...byId.values()].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

      // Same refusal the news merge makes: an empty result must never replace
      // a log that has matches. A failed fetch would otherwise blank the
      // season until the next reload.
      const hadMatches = (sessionGet<MatchLike[]>(matchesKey(seasonId))?.length ?? 0) > 0 || localMatches.length > 0;
      if (!noSource && (merged.length > 0 || !hadMatches)) {
        sessionSet(matchesKey(seasonId), merged);
        safeSetJson(matchesKey(seasonId), merged);
      }

      // This device knows matches the table never received — send them.
      if (!noSource && localOnly > 0) {
        void fetch(`/api/matches/${encodeURIComponent(seasonId)}/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ matches: merged }),
        }).catch(() => { /* retried on the next sync */ });
      }
    }
  }

  // Same freshness guard as club matches: a just-registered national match
  // whose fire-and-forget mirror hasn't landed yet must not be clobbered by
  // the older server copy on a quick reload.
  resolveField(
    seasonId,
    `fc-career-manager-natmatches-${seasonId}`,
    data.matches_national as unknown[] | undefined,
    (v) => hydrateNationalMatches(seasonId, v),
    "matches_national",
  );
  }

  if (data.player_stats !== undefined) {
    sessionSet(statsKey(seasonId), data.player_stats);
    safeSetJson(statsKey(seasonId), data.player_stats);
  }
  // After both the match log and the player totals are in place: matches the
  // capture client filed are counted here, since nothing else counts them.
  if (!readOnly) {
    try { reconcileCapturedMatches(seasonId); } catch (err) { console.error("[sync] contagem de partidas capturadas falhou:", err); }
  }
  if (data.transfers !== undefined) sessionSet(transfersKey(seasonId), data.transfers);
  if (data.league_position !== undefined) sessionSet(leagueKey(seasonId), data.league_position);
  if (data.competition_standings !== undefined) sessionSet(compStandingsKey(seasonId), data.competition_standings);
  if (data.finances !== undefined) sessionSet(financeKey(seasonId), data.finances);

  // News now lives in its own table, one row per post, so the feed is read
  // from there. The union with the local copy stays: it is what pushes back
  // anything a device still holds after an older client dropped it.
  {
    type NewsLike = { id?: string; createdAt?: number };
    const remote = readOnly
      ? { posts: (data.news as NewsLike[] | undefined) ?? [], deleted: [] }
      : await fetchNewsFromDb(seasonId);
    const localNews = getLocal<NewsLike[]>(newsKey(seasonId)) ?? [];

    if (remote || localNews.length > 0) {
      if (remote?.deleted.length) {
        mergeNewsTombstones(seasonId, Object.fromEntries(remote.deleted.map((id) => [id, Date.now()])));
      }
      const tombs = getNewsTombstones(seasonId);
      const byId = new Map<string, NewsLike>();
      for (const post of (remote?.posts ?? []) as NewsLike[]) {
        if (post?.id && !tombs[post.id]) byId.set(post.id, post);
      }
      let localOnly = 0;
      for (const post of localNews) {
        if (post?.id && !tombs[post.id] && !byId.has(post.id)) { byId.set(post.id, post); localOnly++; }
      }
      const merged = [...byId.values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      // Writes straight into the caches, bypassing savePosts and its guard, so
      // it has to refuse the same thing: an empty result must never replace a
      // feed that has posts. A failed fetch or a season the table has not
      // imported yet would otherwise blank the tab until the next reload.
      const hadPosts = (sessionGet<NewsLike[]>(newsKey(seasonId))?.length ?? 0) > 0 || localNews.length > 0;
      if (merged.length > 0 || !hadPosts) {
        sessionSet(newsKey(seasonId), merged);
        safeSetJson(newsKey(seasonId), merged);
        // Tell the open tab, otherwise posts pulled from the server sit in the
        // cache until the user reloads.
        notifyNewsChanged(seasonId);
      }
      // This device knows posts the table never received — send them.
      if (localOnly > 0 && !readOnly) {
        void putSeasonData(seasonId, "news", merged);
        void fetch(`/api/news/${encodeURIComponent(seasonId)}/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ posts: merged }),
        }).catch(() => { /* retried on the next sync */ });
      }
    }
  }

  if (data.news_en !== undefined) sessionSet(newsKey(seasonId) + "_en", data.news_en);
  if (data.injuries !== undefined) sessionSet(injuryKey(seasonId), data.injuries);
  if (data.rivals !== undefined || data.rivalsLocked !== undefined) hydrateRivalsCache(seasonId, data);
  if (data.fan_mood !== undefined) hydrateFanMoodCache(seasonId, data);
  if (data.board_mood !== undefined) hydrateBoardMoodCache(seasonId, data);
  if (data.board_crisis_streak !== undefined) hydrateBoardCrisisCache(seasonId, data);
  if (data.season_objectives !== undefined) hydrateSeasonObjectivesCache(seasonId, data);
  if (data.season_summary !== undefined) sessionSet(summaryKey(seasonId), data.season_summary);
  if (data.transferWindow !== undefined) sessionSet(windowKey(seasonId), data.transferWindow);
}

async function migrateSeasonToDb(seasonId: string): Promise<void> {
  const matches = getLocal(matchesKey(seasonId));
  const stats = getLocal(statsKey(seasonId));
  const transfers = getLocal(transfersKey(seasonId));
  const league = getLocal(leagueKey(seasonId));
  const finances = getLocal(financeKey(seasonId));
  const news = getLocal(newsKey(seasonId));
  const injuries = getLocal(injuryKey(seasonId));

  const tasks: Promise<void>[] = [];
  if (matches) { sessionSet(matchesKey(seasonId), matches); tasks.push(putSeasonData(seasonId, "matches", matches)); }
  const natMatches = getLocal(`fc-career-manager-natmatches-${seasonId}`);
  if (natMatches) { sessionSet(`fc-career-manager-natmatches-${seasonId}`, natMatches); tasks.push(putSeasonData(seasonId, "matches_national", natMatches)); }
  if (stats) { sessionSet(statsKey(seasonId), stats); tasks.push(putSeasonData(seasonId, "player_stats", stats)); }
  if (transfers) { sessionSet(transfersKey(seasonId), transfers); tasks.push(putSeasonData(seasonId, "transfers", transfers)); }
  if (league) { sessionSet(leagueKey(seasonId), league); tasks.push(putSeasonData(seasonId, "league_position", league)); }
  const compStandings = getLocal(compStandingsKey(seasonId));
  if (compStandings) { sessionSet(compStandingsKey(seasonId), compStandings); tasks.push(putSeasonData(seasonId, "competition_standings", compStandings)); }
  if (finances) { sessionSet(financeKey(seasonId), finances); tasks.push(putSeasonData(seasonId, "finances", finances)); }
  if (news) { sessionSet(newsKey(seasonId), news); tasks.push(putSeasonData(seasonId, "news", news)); }
  if (injuries) { sessionSet(injuryKey(seasonId), injuries); tasks.push(putSeasonData(seasonId, "injuries", injuries)); }

  const rivalsRaw = getLocal<string[]>(`fc-rivals-${seasonId}`);
  const rivalsLocked = localStorage.getItem(`fc-rivals-locked-${seasonId}`) === "1";
  if (rivalsRaw) { hydrateRivalsCache(seasonId, { rivals: rivalsRaw }); tasks.push(putSeasonData(seasonId, "rivals", rivalsRaw)); }
  if (rivalsLocked) { hydrateRivalsCache(seasonId, { rivalsLocked: true }); tasks.push(putSeasonData(seasonId, "rivalsLocked", true)); }

  const fanMoodRaw = localStorage.getItem(`fc-fan-mood-${seasonId}`);
  if (fanMoodRaw !== null) {
    const v = Number(fanMoodRaw);
    if (!isNaN(v)) { hydrateFanMoodCache(seasonId, { fan_mood: v }); tasks.push(putSeasonData(seasonId, "fan_mood", v)); }
  }

  const boardMoodRaw = localStorage.getItem(`fc-board-mood-${seasonId}`);
  if (boardMoodRaw !== null) {
    const v = Number(boardMoodRaw);
    if (!isNaN(v)) { hydrateBoardMoodCache(seasonId, { board_mood: v }); tasks.push(putSeasonData(seasonId, "board_mood", v)); }
  } else {
    hydrateBoardMoodCache(seasonId, { board_mood: 50 });
    tasks.push(putSeasonData(seasonId, "board_mood", 50));
  }

  await Promise.all(tasks);
}

export async function syncCareerFromDb(
  careerId: string,
  providedData?: Record<string, unknown>,
): Promise<void> {
  const readOnly = providedData !== undefined;
  const data = providedData ?? await loadCareerData(careerId);

  if (Object.keys(data).length === 0) {
    if (readOnly) return;
    await migrateCareerToDb(careerId);
    return;
  }

  if (data.overrides !== undefined) sessionSet(overridesKey(careerId), data.overrides);
  if (data.lineup !== undefined) {
    if (data.lineup === null) sessionSet(lineupKey(careerId), null);
    else sessionSet(lineupKey(careerId), data.lineup);
  }
  if (data.benchOrder !== undefined) {
    if (data.benchOrder === null) sessionSet(benchKey(careerId), null);
    else sessionSet(benchKey(careerId), data.benchOrder);
  }
  if (data.formation !== undefined && data.formation !== null) {
    sessionSet(formationKey(careerId), data.formation);
  }
  if (data.customFormations !== undefined && data.customFormations !== null) {
    hydrateCustomFormations(careerId, data.customFormations);
  }
  if (data.diretoria_members !== undefined) sessionSet(membersKey(careerId), data.diretoria_members);
  if (data.diretoria_meetings !== undefined) sessionSet(meetingsKey(careerId), data.diretoria_meetings);
  if (data.diretoria_notifications !== undefined) sessionSet(notifKey(careerId), data.diretoria_notifications);
  if (data.trophies !== undefined) sessionSet(trophiesKey(careerId), data.trophies);
  if (data.comp_results !== undefined) sessionSet(compResultsKey(careerId), data.comp_results);
  if (data.customPlayers !== undefined) {
    sessionSet(customPlayersKey(careerId), data.customPlayers);
    safeSetJson(customPlayersKey(careerId), data.customPlayers);
  }
  if (data.formerPlayers !== undefined) {
    sessionSet(formerPlayersKey(careerId), data.formerPlayers);
    safeSetJson(formerPlayersKey(careerId), data.formerPlayers);
  }
  if (data.hiddenPlayerIds !== undefined) {
    sessionSet(hiddenKey(careerId), data.hiddenPlayerIds);
    safeSetJson(hiddenKey(careerId), data.hiddenPlayerIds);
  }
  if (data.consolidatedSquad !== undefined && data.consolidatedSquad !== null) {
    const careerKey = consolidatedSquadCareerKey(careerId);
    try {
      sessionStorage.setItem(careerKey, JSON.stringify(data.consolidatedSquad));
      localStorage.setItem(careerKey, JSON.stringify(data.consolidatedSquad));
    } catch {}
  }
  if (data.exitSeasonMap !== undefined) {
    sessionSet(exitSeasonKey(careerId), data.exitSeasonMap);
    safeSetJson(exitSeasonKey(careerId), data.exitSeasonMap);
  }
  if (data.basePlayers !== undefined) {
    sessionSet(basePlayersKey(careerId), data.basePlayers);
    safeSetJson(basePlayersKey(careerId), data.basePlayers);
  }
  if (data.criaRecords !== undefined) {
    sessionSet(criaRecordsKey(careerId), data.criaRecords);
    safeSetJson(criaRecordsKey(careerId), data.criaRecords);
  }
  if (data.baseLastAdvanceSeasonId !== undefined && data.baseLastAdvanceSeasonId !== null) {
    sessionSet(baseLastAdvanceKey(careerId), data.baseLastAdvanceSeasonId);
    safeSetJson(baseLastAdvanceKey(careerId), data.baseLastAdvanceSeasonId);
  }

  hydrateMissionsFromDb(careerId, {
    missions: data.missions as Record<string, boolean> | undefined,
    teasers: data.teasers as Record<string, boolean> | undefined,
    onboarding_seen: data.onboarding_seen as boolean | undefined,
    seen_plan: data.seen_plan as string | undefined,
  });

  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith("conv_")) {
      const memberId = key.slice(5);
      if (value !== null) {
        sessionSet(convKey(careerId, memberId), value);
      }
    }
  }
}

async function migrateCareerToDb(careerId: string): Promise<void> {
  const overrides = getLocal(overridesKey(careerId));
  const lineup = getLocal(lineupKey(careerId));
  const bench = getLocal(benchKey(careerId));
  const members = getLocal(membersKey(careerId));
  const meetings = getLocal(meetingsKey(careerId));
  const notifs = getLocal(notifKey(careerId));
  const trophies = getLocal(trophiesKey(careerId));
  const compResults = getLocal(compResultsKey(careerId));
  const customPlayers = getLocal(customPlayersKey(careerId));
  const formerPlayers = getLocal(formerPlayersKey(careerId));
  const hiddenPlayerIds = getLocal(hiddenKey(careerId));

  let formation: string | null = null;
  try { formation = localStorage.getItem(formationKey(careerId)); } catch {}

  const tasks: Promise<void>[] = [];

  if (overrides) { sessionSet(overridesKey(careerId), overrides); tasks.push(putCareerData(careerId, "overrides", overrides)); }
  if (lineup) { sessionSet(lineupKey(careerId), lineup); tasks.push(putCareerData(careerId, "lineup", lineup)); }
  if (bench) { sessionSet(benchKey(careerId), bench); tasks.push(putCareerData(careerId, "benchOrder", bench)); }
  if (formation) { sessionSet(formationKey(careerId), formation); tasks.push(putCareerData(careerId, "formation", formation)); }
  if (members) { sessionSet(membersKey(careerId), members); tasks.push(putCareerData(careerId, "diretoria_members", members)); }
  if (meetings) { sessionSet(meetingsKey(careerId), meetings); tasks.push(putCareerData(careerId, "diretoria_meetings", meetings)); }
  if (notifs) { sessionSet(notifKey(careerId), notifs); tasks.push(putCareerData(careerId, "diretoria_notifications", notifs)); }
  if (trophies) { sessionSet(trophiesKey(careerId), trophies); tasks.push(putCareerData(careerId, "trophies", trophies)); }
  if (compResults) { sessionSet(compResultsKey(careerId), compResults); tasks.push(putCareerData(careerId, "comp_results", compResults)); }
  if (customPlayers) { sessionSet(customPlayersKey(careerId), customPlayers); tasks.push(putCareerData(careerId, "customPlayers", customPlayers)); }
  if (formerPlayers) { sessionSet(formerPlayersKey(careerId), formerPlayers); tasks.push(putCareerData(careerId, "formerPlayers", formerPlayers)); }
  if (hiddenPlayerIds) { sessionSet(hiddenKey(careerId), hiddenPlayerIds); tasks.push(putCareerData(careerId, "hiddenPlayerIds", hiddenPlayerIds)); }
  const exitSeasonMapRaw = getLocal<Record<string, string>>(exitSeasonKey(careerId));
  if (exitSeasonMapRaw) { sessionSet(exitSeasonKey(careerId), exitSeasonMapRaw); tasks.push(putCareerData(careerId, "exitSeasonMap", exitSeasonMapRaw)); }
  const basePlayers = getLocal(basePlayersKey(careerId));
  if (basePlayers) { sessionSet(basePlayersKey(careerId), basePlayers); tasks.push(putCareerData(careerId, "basePlayers", basePlayers)); }
  const criaRecords = getLocal(criaRecordsKey(careerId));
  if (criaRecords) { sessionSet(criaRecordsKey(careerId), criaRecords); tasks.push(putCareerData(careerId, "criaRecords", criaRecords)); }
  const baseLast = getLocal<string>(baseLastAdvanceKey(careerId));
  if (baseLast) { sessionSet(baseLastAdvanceKey(careerId), baseLast); tasks.push(putCareerData(careerId, "baseLastAdvanceSeasonId", baseLast)); }

  const missionState = getMissionsLocalState(careerId);
  if (Object.keys(missionState.missions).length > 0) tasks.push(putCareerData(careerId, "missions", missionState.missions));
  if (Object.keys(missionState.teasers).length > 0) tasks.push(putCareerData(careerId, "teasers", missionState.teasers));
  if (missionState.onboarding_seen) tasks.push(putCareerData(careerId, "onboarding_seen", true));
  if (missionState.seen_plan) tasks.push(putCareerData(careerId, "seen_plan", missionState.seen_plan));

  const allKeys = Object.keys(localStorage);
  const convPrefix = `fc-diretoria-conv-${careerId}-`;
  for (const lsKey of allKeys) {
    if (lsKey.startsWith(convPrefix)) {
      const memberId = lsKey.slice(convPrefix.length);
      const conv = getLocal(lsKey);
      if (conv) {
        sessionSet(convKey(careerId, memberId), conv);
        tasks.push(putCareerData(careerId, `conv_${memberId}`, conv));
      }
    }
  }

  await Promise.all(tasks);
}

export function getSessionValue<T>(key: string): T | null {
  return sessionGet<T>(key);
}
