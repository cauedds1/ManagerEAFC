import type { MatchRecord } from "@/types/match";
import { getMatchResultFull } from "@/types/match";
import type { NewsPost } from "@/types/noticias";
import type { SquadPlayer } from "@/lib/squadCache";
import type { LeaguePosition } from "@/lib/leagueStorage";
import type { CustomPortal } from "@/lib/customPortalStorage";
import { detectMatchEvents } from "@/lib/autoNewsEngine";
import { wasEventHandled, markEventHandled } from "@/lib/autoNewsStorage";
import { getAllPlayerStats, getAllPlayerOverrides } from "@/lib/playerStatsStorage";
import { fetchPortals } from "@/lib/customPortalStorage";
import { attachAutoArt } from "@/lib/matchArt";
import { getPosts, addPost, generatePostId, generateCommentId } from "@/lib/noticiaStorage";
import { buildPlayerPerformanceContext, buildPlayerContextString, buildSquadOvrContext, buildStartingXIContext, buildLoanContextString, buildPlayerHistoryContextString } from "@/lib/playerContext";
import type { TransferRecord } from "@/types/transfer";
import { getAiHeaders } from "@/lib/apiStorage";
import { getFanPersonas, updatePersonaComment } from "@/lib/fanPersonaStorage";
import { getFanMoodTrend } from "@/lib/fanMoodStorage";
import { getPlayerHistory, buildClubRecordsContext, recordSeasonEnd } from "@/lib/playerHistoryStorage";
import type { PlayerEndOfSeasonStats } from "@/lib/playerHistoryStorage";
import { activeCareerGame } from "@/lib/ratingScale";

/** Mirrors CompetitionStatusPayload on the server: tells the AI which
 *  competitions are still alive, so it stops writing that the club is
 *  "still fighting" for a cup it was already knocked out of. */
export interface CompetitionStatusPayload {
  name: string;
  type?: "domestic_league" | "domestic_cup" | "european";
  eliminated?: boolean;
  phase?: string;
  position?: number;
  totalTeams?: number;
}

function rumorStateKey(seasonId: string): string {
  return `fc-rumor-state-${seasonId}`;
}

function getLastRumorMatchCount(seasonId: string): number {
  try {
    const raw = localStorage.getItem(rumorStateKey(seasonId));
    if (!raw) return -99;
    return (JSON.parse(raw) as { lastRumorAtMatchCount: number }).lastRumorAtMatchCount ?? -99;
  } catch {
    return -99;
  }
}

function setLastRumorMatchCount(seasonId: string, count: number): void {
  try {
    localStorage.setItem(rumorStateKey(seasonId), JSON.stringify({ lastRumorAtMatchCount: count }));
  } catch {}
}

interface AiResult {
  source: string;
  sourceHandle: string;
  sourceName: string;
  category: string;
  title?: string;
  content: string;
  likes: number;
  commentsCount: number;
  sharesCount: number;
  comments: Array<{
    username: string;
    displayName: string;
    content: string;
    likes: number;
    personality?: string;
    replies?: unknown[];
  }>;
}

export interface RumorContext {
  careerId: string;
  seasonId: string;
  season: string;
  clubName: string;
  clubLeague?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  clubDescription?: string;
  projeto?: string;
  backstory?: string;
  allMatches: MatchRecord[];
  allPlayers: SquadPlayer[];
  transfers?: TransferRecord[];
  customPortals: CustomPortal[];
  fanMoodScore?: number;
  fanMoodLabel?: string;
  onNewPost?: (post: NewsPost) => void;
}

export interface AutoNewsContext {
  careerId: string;
  seasonId: string;
  season: string;
  clubName: string;
  /** For the full-time art. */
  clubCrest?: string | null;
  clubColor?: string;
  clubLeague?: string;
  currentCompetitions?: string[];
  competitionsStatus?: CompetitionStatusPayload[];
  clubTitles?: { name: string; count: number }[];
  clubDescription?: string;
  projeto?: string;
  backstory?: string;
  allMatches: MatchRecord[];
  allPlayers: SquadPlayer[];
  transfers?: TransferRecord[];
  leaguePosition: LeaguePosition | null;
  rivals?: string[];
  fanMoodScore?: number;
  fanMoodLabel?: string;
  onNewPost?: (post: NewsPost) => void;
  onError?: (message: string) => void;
}

const MAX_POSTS_PER_MATCH = 1;

function pickPortalForEvent(
  portals: CustomPortal[],
  eventIndex: number,
  totalEvents: number,
): CustomPortal | null {
  if (portals.length === 0) return null;
  if (totalEvents === 0) return null;
  const useCustom = eventIndex === Math.floor(totalEvents / 2);
  if (!useCustom) return null;
  return portals[Math.floor(Math.random() * portals.length)];
}

function buildRecentCommentsContext(
  seasonId: string,
  maxPosts = 5,
  maxPerPost = 2,
): Array<{ postTitle: string; comment: string; username: string }> {
  const posts = getPosts(seasonId).slice(0, maxPosts);
  const result: Array<{ postTitle: string; comment: string; username: string }> = [];
  for (const post of posts) {
    const top = [...post.comments].sort((a, b) => b.likes - a.likes).slice(0, maxPerPost);
    for (const c of top) {
      result.push({
        postTitle: post.title ?? post.category,
        comment: c.content.slice(0, 140),
        username: c.displayName,
      });
    }
  }
  return result;
}

export function buildTeamFormContext(allMatches: MatchRecord[], currentMatch?: MatchRecord): string {
  const others = allMatches
    .filter((m) => !currentMatch || m.id !== currentMatch.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, currentMatch ? 7 : 8);

  const recent = currentMatch ? [currentMatch, ...others] : others;

  if (recent.length === 0) return "";

  const lines = recent.map((m) => {
    const r = getMatchResultFull(m.myScore, m.opponentScore, m.penaltyShootout);
    const base = r === "vitoria" ? "V" : r === "derrota" ? "D" : "E";
    const suffix = m.penaltyShootout ? "(pen.)" : m.hasExtraTime ? "(prorr.)" : "";
    const label = suffix ? `${base}${suffix}` : base;
    return `${label} ${m.opponent} (${m.myScore}-${m.opponentScore}${m.penaltyShootout ? ` | pen. ${m.penaltyShootout.myScore}-${m.penaltyShootout.opponentScore}` : ""})`;
  });

  return `Sequência recente (mais recente primeiro): ${lines.join(" | ")}`;
}

export async function runAutoNews(
  newMatch: MatchRecord,
  ctx: AutoNewsContext,
): Promise<void> {
  try {
    const { careerId, seasonId, season, clubName, clubLeague, currentCompetitions, competitionsStatus, clubTitles, clubDescription, projeto, backstory, allMatches, allPlayers, transfers, leaguePosition, rivals, fanMoodScore, fanMoodLabel, onNewPost, onError } = ctx;

    const seasonPlayerStats = getAllPlayerStats(seasonId);
    const customPortals = await fetchPortals(careerId);
    const allOverrides = getAllPlayerOverrides(careerId);
    const playerHistory = getPlayerHistory(careerId);
    const clubRecordsCtx = buildClubRecordsContext(careerId);

    const allEvents = detectMatchEvents({
      newMatch,
      allMatches,
      seasonPlayerStats,
      allPlayers,
      allOverrides,
      leaguePosition,
      clubName,
      season,
      rivals,
      backstory,
    });

    const unhandled = allEvents.filter((e) => !wasEventHandled(seasonId, e.key));

    if (unhandled.length === 0) return;

    const top = unhandled.slice(0, MAX_POSTS_PER_MATCH);

    const playerContextStr = buildPlayerContextString(
      buildPlayerPerformanceContext(seasonId, allPlayers, careerId),
      playerHistory,
    );

    const playerHistoryContextStr = buildPlayerHistoryContextString(
      playerHistory,
      new Set(allPlayers.map((p) => p.name)),
    );

    const loanContextStr = buildLoanContextString(transfers ?? []);
    const squadOvrContext = buildSquadOvrContext(allPlayers, allOverrides);
    const teamFormContext = buildTeamFormContext(allMatches, newMatch);
    const startingXIContext = buildStartingXIContext(allMatches, newMatch, allPlayers, seasonPlayerStats, allOverrides);

    const recentPosts = getPosts(seasonId)
      .slice(0, 6)
      .map((p) => ({
        title: p.title,
        category: p.category,
        headline:
          p.content
            .split("\n")
            .find((l) => l.trim().length > 10)
            ?.trim()
            .slice(0, 120) ?? p.content.slice(0, 120),
      }));

    const headers = getAiHeaders();
    const personas = getFanPersonas(careerId);
    const fanMoodTrend = getFanMoodTrend(seasonId);
    const recentCommentsData = buildRecentCommentsContext(seasonId);

    for (let i = 0; i < top.length; i++) {
      const event = top[i];
      try {
        const selectedPortal = pickPortalForEvent(customPortals, i, top.length);
        const isCustom = selectedPortal != null;

        const body: Record<string, unknown> = {
          description: event.aiDescription,
          clubName,
          season,
          source: !isCustom ? event.source : undefined,
          category: event.category,
          clubLeague: clubLeague || undefined,
          currentCompetitions: currentCompetitions?.length ? currentCompetitions : undefined,
          competitionsStatus: competitionsStatus?.length ? competitionsStatus : undefined,
          squadRoster: allPlayers.map((p) => p.name),
          clubTitles: clubTitles?.length ? clubTitles : undefined,
          clubDescription: clubDescription || undefined,
          projeto: projeto || undefined,
          backstory: backstory || undefined,
          loanContext: loanContextStr || undefined,
          playersContext: playerContextStr || undefined,
          playerHistoryContext: playerHistoryContextStr || undefined,
          squadOvrContext: squadOvrContext || undefined,
          teamFormContext: teamFormContext || undefined,
          startingXIContext: startingXIContext || undefined,
          recentPostsContext: recentPosts.length > 0 ? recentPosts : undefined,
          isClassico: event.isClassico || undefined,
          rivalName: event.rivalName || undefined,
          rivals: rivals?.length ? rivals : undefined,
          fanMoodScore: fanMoodScore ?? undefined,
          fanMoodLabel: fanMoodLabel ?? undefined,
          customPortal: isCustom
            ? {
                id: selectedPortal.id,
                name: selectedPortal.name,
                description: selectedPortal.description,
                tone: selectedPortal.tone,
              }
            : undefined,
          fanMoodTrend: fanMoodTrend || undefined,
          recentCommentsContext: recentCommentsData.length > 0 ? recentCommentsData : undefined,
          fanPersonas: personas.length > 0 ? personas.map((p) => ({ username: p.username, displayName: p.displayName, personality: p.personality, trait: p.trait, recentComment: p.recentComment, recentPostTitle: p.recentPostTitle })) : undefined,
          clubRecordsContext: clubRecordsCtx || undefined,
          lang: (typeof localStorage !== "undefined" ? localStorage.getItem("fc_lang") : null) ?? "pt",
        };

        const res = await fetch("/api/noticias/generate", {
          method: "POST",
          headers,
          body: JSON.stringify({ ...body, game: activeCareerGame() }),
        });

        if (!res.ok) {
          const errBody = await res.text().catch(() => "(sem body)");
          console.error(`[autoNews] Falha HTTP ${res.status} ao gerar notícia para evento "${event.key}":`, errBody);
          if (res.status === 401) {
            onError?.("Motor de notícias: sessão expirada. Faça login novamente.");
          } else if (res.status === 403) {
            onError?.("Motor de notícias: limite de gerações atingido.");
          } else {
            onError?.(`Motor de notícias: falha ao gerar notícia (${res.status}). Tente salvar a próxima partida.`);
          }
          continue;
        }

        const data = (await res.json()) as AiResult;

        const post: NewsPost = {
          id: generatePostId(),
          careerId,
          source: (data.source as NewsPost["source"]) ?? event.source,
          sourceHandle: data.sourceHandle,
          sourceName: data.sourceName,
          title: event.title,
          content: data.content,
          likes: data.likes ?? 0,
          commentsCount: data.commentsCount ?? 0,
          sharesCount: data.sharesCount ?? 0,
          comments: (data.comments ?? []).map((c) => ({
            id: generateCommentId(),
            username: c.username,
            displayName: c.displayName,
            content: c.content,
            likes: c.likes ?? 0,
            personality: c.personality as NewsPost["comments"][number]["personality"],
            replies: [],
            createdAt: Date.now(),
          })),
          matchId: newMatch.id,
          category: (data.category as NewsPost["category"]) ?? event.category,
          createdAt: Date.now(),
          ...(isCustom ? { customPortalId: selectedPortal.id } : {}),
        };

        addPost(seasonId, post);
        for (const comment of post.comments) {
          const matched = personas.find((p) => p.username === comment.username);
          if (matched) {
            updatePersonaComment(careerId, matched.username, comment.content, post.title ?? post.category ?? "notícia");
          }
        }
        markEventHandled(seasonId, event.key);
        if (onNewPost) onNewPost(post);
        // Not awaited: the art follows the post, and may wait for screenshots.
        void attachAutoArt({
          seasonId, careerId, postId: post.id, match: newMatch, customPortals,
          club: { name: clubName, crest: ctx.clubCrest ?? null, color: ctx.clubColor },
          playerName: (id) => allPlayers.find((p) => p.id === id)?.name,
        });

        await new Promise((r) => setTimeout(r, 500));
      } catch (err) {
        console.error(`[autoNews] Exceção ao gerar notícia para evento "${event.key}":`, err instanceof Error ? err.message : err);
      }
    }
  } catch (err) {
    console.error("[autoNews] Erro inesperado em runAutoNews:", err instanceof Error ? err.message : err);
  }
}

export function leagueTierLevel(league: string): number {
  const l = league.toLowerCase();
  if (
    l.includes("série d") || l.includes("serie d") ||
    l.includes("quarta") ||
    l.includes("league two") || l.includes("league 2") ||
    l.includes("4. liga") || l.includes("cuarta")
  ) return 4;
  if (
    l.includes("série c") || l.includes("serie c") ||
    l.includes("terceira") ||
    l.includes("league one") || l.includes("league 1") ||
    l.includes("3. liga") || l.includes("tercera")
  ) return 3;
  if (
    l.includes("série b") || l.includes("serie b") ||
    l.includes("segunda") || l.includes("2ª divisão") || l.includes("2a divisao") ||
    l.includes("championship") ||
    l.includes("2. bundesliga") || l.includes("2.bundesliga") ||
    l.includes("ligue 2") ||
    l.includes("serie b") ||
    l.includes("segunda división") || l.includes("segunda division") || l.includes("laliga 2") || l.includes("la liga 2") ||
    l.includes("eredivisie") === false && l.includes("eerste divisie") ||
    l.includes("segunda liga") ||
    l.includes("promotion league") ||
    l.includes("super lig b") ||
    l.includes("tff 1")
  ) return 2;
  return 1;
}

export interface PromotionRelegationContext {
  careerId: string;
  newSeasonId: string;
  newSeasonLabel: string;
  clubName: string;
  clubDescription?: string;
  projeto?: string;
  oldLeague: string;
  newLeague: string;
  onNewPost?: (post: NewsPost) => void;
}

export async function runPromotionRelegationNews(ctx: PromotionRelegationContext): Promise<void> {
  const { careerId, newSeasonId, newSeasonLabel, clubName, clubDescription, projeto, oldLeague, newLeague, onNewPost } = ctx;

  const oldTier = leagueTierLevel(oldLeague);
  const newTier = leagueTierLevel(newLeague);

  if (oldTier === newTier) return;

  const isPromotion = newTier < oldTier;

  const description = isPromotion
    ? `O clube ${clubName} foi PROMOVIDO de "${oldLeague}" para "${newLeague}"! Uma conquista histórica que leva o clube a uma divisão superior na temporada ${newSeasonLabel}. Gere uma notícia especial de destaque celebrando essa promoção de divisão com muito entusiasmo.`
    : `O clube ${clubName} foi REBAIXADO de "${oldLeague}" para "${newLeague}". Uma temporada decepcionante que resultou na queda de divisão; o clube disputará "${newLeague}" na temporada ${newSeasonLabel}. Gere uma notícia especial anunciando esse rebaixamento com tom dramático e análise das consequências.`;

  try {
    const headers = getAiHeaders();

    const body: Record<string, unknown> = {
      description,
      clubName,
      season: newSeasonLabel,
      category: "conquista",
      clubLeague: newLeague,
      clubDescription: clubDescription || undefined,
      projeto: projeto || undefined,
      lang: (typeof localStorage !== "undefined" ? localStorage.getItem("fc_lang") : null) ?? "pt",
    };

    const res = await fetch("/api/noticias/generate", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "(sem body)");
      console.error(`[autoNews] Falha HTTP ${res.status} em runPromotionRelegationNews:`, errBody);
      return;
    }

    const data = (await res.json()) as AiResult;

    const post: NewsPost = {
      id: generatePostId(),
      careerId,
      source: (data.source as NewsPost["source"]) ?? "espn",
      sourceHandle: data.sourceHandle,
      sourceName: data.sourceName,
      title: isPromotion
        ? `PROMOÇÃO: ${clubName} sobe para ${newLeague}!`
        : `REBAIXAMENTO: ${clubName} cai para ${newLeague}`,
      content: data.content,
      likes: data.likes ?? 0,
      commentsCount: data.commentsCount ?? 0,
      sharesCount: data.sharesCount ?? 0,
      comments: (data.comments ?? []).map((c) => ({
        id: generateCommentId(),
        username: c.username,
        displayName: c.displayName,
        content: c.content,
        likes: c.likes ?? 0,
        personality: c.personality as NewsPost["comments"][number]["personality"],
        replies: [],
        createdAt: Date.now(),
      })),
      category: (data.category as NewsPost["category"]) ?? "conquista",
      createdAt: Date.now(),
    };

    addPost(newSeasonId, post);
    if (onNewPost) onNewPost(post);
  } catch (err) {
    console.error("[autoNews] Erro em runPromotionRelegationNews:", err instanceof Error ? err.message : err);
  }
}

export async function runRumorNews(ctx: RumorContext): Promise<void> {
  const { careerId, seasonId, season, clubName, clubLeague, currentCompetitions, competitionsStatus, clubDescription, projeto, backstory, allMatches, allPlayers, transfers, customPortals, fanMoodScore, fanMoodLabel, onNewPost } = ctx;

  const matchCount = allMatches.length;
  if (matchCount < 2) return;

  const lastRumorAt = getLastRumorMatchCount(seasonId);
  const matchesSinceLast = matchCount - lastRumorAt;
  if (matchesSinceLast < 2) return;

  if (Math.random() >= 0.30) return;

  try {
    const rumorPlayerHistory = getPlayerHistory(careerId);
    const rumorClubRecordsCtx = buildClubRecordsContext(careerId);
    const playerContextStr = buildPlayerContextString(
      buildPlayerPerformanceContext(seasonId, allPlayers, careerId),
      rumorPlayerHistory,
    );
    const rumorPlayerHistoryCtx = buildPlayerHistoryContextString(
      rumorPlayerHistory,
      new Set(allPlayers.map((p) => p.name)),
    );
    const rumorLoanContextStr = buildLoanContextString(transfers ?? []);

    const positionCounts: Record<string, number> = {};
    for (const p of allPlayers) {
      const pos = p.position ?? "GK";
      positionCounts[pos] = (positionCounts[pos] ?? 0) + 1;
    }
    const needyPositions = Object.entries(positionCounts)
      .filter(([, cnt]) => cnt <= 1)
      .map(([pos]) => pos);
    const squadPositionNeeds = needyPositions.length > 0
      ? `Posições com apenas 1 jogador (possível necessidade de reforço): ${needyPositions.join(", ")}`
      : "";

    const selectedPortal = customPortals.length > 0 && Math.random() < 0.5
      ? customPortals[Math.floor(Math.random() * customPortals.length)]
      : null;

    const headers = getAiHeaders();
    const rumorPersonas = getFanPersonas(careerId);
    const rumorFanMoodTrend = getFanMoodTrend(seasonId);
    const rumorRecentCommentsData = buildRecentCommentsContext(seasonId);

    const body: Record<string, unknown> = {
      clubName,
      season,
      clubLeague: clubLeague || undefined,
      currentCompetitions: currentCompetitions?.length ? currentCompetitions : undefined,
      competitionsStatus: competitionsStatus?.length ? competitionsStatus : undefined,
      squadRoster: allPlayers.map((p) => p.name),
      clubDescription: clubDescription || undefined,
      projeto: projeto || undefined,
      backstory: backstory || undefined,
      loanContext: rumorLoanContextStr || undefined,
      playersContext: playerContextStr || undefined,
      playerHistoryContext: rumorPlayerHistoryCtx || undefined,
      squadPositionNeeds: squadPositionNeeds || undefined,
      fanMoodScore: fanMoodScore ?? undefined,
      fanMoodLabel: fanMoodLabel ?? undefined,
      fanMoodTrend: rumorFanMoodTrend || undefined,
      recentCommentsContext: rumorRecentCommentsData.length > 0 ? rumorRecentCommentsData : undefined,
      fanPersonas: rumorPersonas.length > 0 ? rumorPersonas.map((p) => ({ username: p.username, displayName: p.displayName, personality: p.personality, trait: p.trait, recentComment: p.recentComment, recentPostTitle: p.recentPostTitle })) : undefined,
      clubRecordsContext: rumorClubRecordsCtx || undefined,
      customPortal: selectedPortal
        ? { id: selectedPortal.id, name: selectedPortal.name, description: selectedPortal.description, tone: selectedPortal.tone }
        : undefined,
      lang: (typeof localStorage !== "undefined" ? localStorage.getItem("fc_lang") : null) ?? "pt",
    };

    const res = await fetch("/api/noticias/generate-rumor", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "(sem body)");
      console.error(`[autoNews] Falha HTTP ${res.status} em runRumorNews:`, errBody);
      return;
    }

    const data = (await res.json()) as AiResult & { customPortalId?: string };

    const post: NewsPost = {
      id: generatePostId(),
      careerId,
      source: (data.source as NewsPost["source"]) ?? (selectedPortal ? "custom" : "espn"),
      sourceHandle: data.sourceHandle,
      sourceName: data.sourceName,
      title: data.title,
      content: data.content,
      likes: data.likes ?? 0,
      commentsCount: data.commentsCount ?? 0,
      sharesCount: data.sharesCount ?? 0,
      comments: (data.comments ?? []).map((c) => ({
        id: generateCommentId(),
        username: c.username,
        displayName: c.displayName,
        content: c.content,
        likes: c.likes ?? 0,
        personality: c.personality as NewsPost["comments"][number]["personality"],
        replies: [],
        createdAt: Date.now(),
      })),
      category: "transferencia",
      createdAt: Date.now(),
      postTag: "rumor",
      ...(selectedPortal ? { customPortalId: selectedPortal.id } : {}),
    };

    addPost(seasonId, post);
    for (const comment of post.comments) {
      const matched = rumorPersonas.find((p) => p.username === comment.username);
      if (matched) {
        updatePersonaComment(careerId, matched.username, comment.content, post.title ?? "rumor");
      }
    }
    setLastRumorMatchCount(seasonId, matchCount);
    if (onNewPost) onNewPost(post);
  } catch (err) {
    console.error("[autoNews] Erro em runRumorNews:", err instanceof Error ? err.message : err);
  }
}

export function runSeasonEndRecording(
  careerId: string,
  seasonId: string,
  seasonName: string,
  allPlayers: SquadPlayer[],
): void {
  try {
    const seasonStats = getAllPlayerStats(seasonId);
    const statsForHistory: Record<string, PlayerEndOfSeasonStats> = {};
    for (const player of allPlayers) {
      const stats = seasonStats[player.id];
      if (!stats) continue;
      const appearances = (stats.matchesAsStarter ?? 0) + (stats.matchesAsSubstitute ?? 0);
      const ratings = stats.recentRatings ?? [];
      const avgRating =
        ratings.length > 0
          ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
          : 6.5;
      statsForHistory[player.name ?? String(player.id)] = {
        goals: stats.goals ?? 0,
        assists: stats.assists ?? 0,
        appearances,
        avgRating,
        position: player.position,
      };
    }
    recordSeasonEnd(careerId, seasonId, seasonName, statsForHistory);
    console.info(`[autoNews] Histórico da temporada "${seasonName}" registrado.`);
  } catch (err) {
    console.error("[autoNews] Erro em runSeasonEndRecording:", err instanceof Error ? err.message : err);
  }
}
