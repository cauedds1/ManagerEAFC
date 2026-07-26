import { leagueKey } from "@/lib/textNormalize";
import { useState, useMemo, useCallback } from "react";
import { CompetitionsCard } from "./CompetitionsCard";
import type { CompetitionStanding } from "@/lib/competitionStandingsStorage";
import { getCompetitionStandings } from "@/lib/competitionStandingsStorage";
import { matchTournamentToCompetition } from "@/lib/competitionMatchEngine";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { getAllPlayerStats } from "@/lib/playerStatsStorage";
import { type LeaguePosition } from "@/lib/leagueStorage";
import type { MatchRecord } from "@/types/match";
import { getMatchResultFull, RESULT_STYLE } from "@/types/match";
import { getCachedClubList } from "@/lib/clubListCache";
import { getCustomTeamLogo } from "@/lib/customTeamLogos";
import { searchStaticClubs } from "@/lib/staticClubList";
import { isRival } from "@/lib/rivalsStorage";
import { MatchDetailPage } from "./MatchDetailPage";
import { useLang } from "@/hooks/useLang";
import { PAINEL } from "@/lib/i18n";
import { SectionHelp } from "./SectionHelp";
import type { SeasonObjective } from "@/lib/seasonObjectivesStorage";
import { SeasonObjectivesCard } from "./SeasonObjectivesCard";

function resolveOpponentLogo(name: string, stored?: string): string | undefined {
  if (stored) return stored;
  const custom = getCustomTeamLogo(name);
  if (custom) return custom;
  const q = name.toLowerCase().trim();
  const cached = getCachedClubList();
  if (cached && cached.length > 0) {
    const exact = cached.find((c) => c.name.toLowerCase() === q);
    if (exact?.logo) return exact.logo;
    const partial = cached.find((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()));
    if (partial?.logo) return partial.logo;
  }
  const statics = searchStaticClubs(name);
  return statics[0]?.logo ?? undefined;
}

function MiniCrest({ logoUrl, name, size = 26, themed = false }: { logoUrl?: string | null; name: string; size?: number; themed?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  if (!logoUrl || failed) {
    return (
      <div style={{
        width: size, height: size, borderRadius: "50%", flexShrink: 0,
        background: themed ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.08)",
        border: themed ? "1px solid rgba(var(--club-primary-rgb),0.3)" : "1px solid rgba(255,255,255,0.1)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: size * 0.36, fontWeight: 900,
        color: themed ? "var(--club-primary)" : "rgba(255,255,255,0.5)",
      }}>{initials}</div>
    );
  }
  return <img src={logoUrl} alt={name} width={size} height={size} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} onError={() => setFailed(true)} />;
}

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)",  color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)",  color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)",  color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)",   color: "#f87171" },
};

interface PainelViewProps {
  careerId: string;
  seasonId: string;
  clubName: string;
  clubLeague?: string;
  clubLogoUrl?: string | null;
  allPlayers: SquadPlayer[];
  squadPlayers?: SquadPlayer[];
  squadSize?: number;
  season: string;
  matches: MatchRecord[];
  transferCount: number;
  competitions?: string[];
  isReadOnly?: boolean;
  onNavigateToSettings?: () => void;
  leaguePosition?: LeaguePosition | null;
  seasonObjectives?: SeasonObjective[];
  standingsVersion?: number;
}

function FeedbackCard({ onNavigateToSettings }: { onNavigateToSettings?: () => void }) {
  const [lang] = useLang();
  const t = PAINEL[lang];
  return (
    <div
      className="glass rounded-2xl p-4 flex items-center gap-4"
      style={{ border: "1px solid rgba(255,255,255,0.06)" }}
    >
      <img
        src="/fcm-logo.png"
        alt="FC Career Manager"
        style={{
          width: 40,
          height: 40,
          objectFit: "contain",
          flexShrink: 0,
          filter: "drop-shadow(0 2px 10px rgba(124,92,252,0.35))",
        }}
      />
      <div className="flex-1 min-w-0">
        <p className="text-white/80 text-sm font-bold leading-tight">{t.feedbackTitle}</p>
        <p className="text-white/40 text-xs mt-0.5 leading-snug">{t.feedbackMsg}</p>
      </div>
      {onNavigateToSettings && (
        <button
          onClick={onNavigateToSettings}
          className="flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all hover:opacity-80 active:scale-95"
          style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.25)" }}
        >
          {t.feedbackCta}
        </button>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-white/35 text-xs font-bold tracking-widest uppercase mb-3">
      {children}
    </h2>
  );
}

function PlayerPhoto({ src, name, size = 8 }: { src: string; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  const dim = `w-${size} h-${size}`;
  return (
    <div
      className={`${dim} rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center`}
      style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}
    >
      {!err ? (
        <img
          src={src}
          alt={name}
          className={`${dim} object-cover`}
          onError={() => setErr(true)}
        />
      ) : (
        <svg viewBox="0 0 40 40" className="w-4 h-4 text-white/20" fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
        </svg>
      )}
    </div>
  );
}

function TopPerformers({
  seasonId,
  allPlayers,
  type,
  matchCount,
  filteredMatches,
  compName,
}: {
  seasonId: string;
  allPlayers: SquadPlayer[];
  type: "goals" | "assists";
  matchCount: number;
  /** When set, compute rankings from these matches instead of season-wide stats. */
  filteredMatches?: MatchRecord[];
  /** Competition name shown as subtitle (only when filteredMatches is set). */
  compName?: string;
}) {
  const playerMap = useMemo(
    () => new Map(allPlayers.map((p) => [p.id, p])),
    [allPlayers]
  );

  const ranked = useMemo(() => {
    // ── Per-competition mode: compute from match records ──────────────
    if (filteredMatches !== undefined) {
      const counts = new Map<number, number>();
      if (type === "goals") {
        for (const m of filteredMatches) {
          for (const [pIdStr, stats] of Object.entries(m.playerStats)) {
            const g = stats.goals?.length ?? 0;
            if (g > 0) {
              const pid = Number(pIdStr);
              counts.set(pid, (counts.get(pid) ?? 0) + g);
            }
          }
        }
      } else {
        // assists: scan every scorer's goal list for assistPlayerId
        for (const m of filteredMatches) {
          for (const stats of Object.values(m.playerStats)) {
            for (const goal of stats.goals ?? []) {
              if (goal.assistPlayerId) {
                counts.set(goal.assistPlayerId, (counts.get(goal.assistPlayerId) ?? 0) + 1);
              }
            }
          }
        }
      }
      return [...counts.entries()]
        .filter(([, c]) => c > 0)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 3)
        .map(([id, count]) => ({ count, player: playerMap.get(id) ?? null }))
        .filter((r) => r.player !== null);
    }

    // ── Season-wide mode: use aggregated stats ────────────────────────
    const allStats = getAllPlayerStats(seasonId);
    return Object.entries(allStats)
      .filter(([, s]) => s[type] > 0)
      .sort(([, a], [, b]) => b[type] - a[type])
      .slice(0, 3)
      .map(([key, s]) => ({
        count: s[type] as number,
        player: playerMap.get(s.playerId ?? Number(key)) ?? null,
      }))
      .filter((r) => r.player !== null);
  }, [seasonId, playerMap, type, matchCount, filteredMatches]);

  const [lang] = useLang();
  const t = PAINEL[lang];
  const label = type === "goals" ? t.topScorers : t.topAssists;
  const statLabel = type === "goals" ? t.goals : t.assists;
  const emptyMsg = type === "goals" ? t.noGoals : t.noAssists;

  return (
    <div className="glass rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <SectionTitle>{label}</SectionTitle>
        {compName && (
          <p className="text-white/25 text-[10px] -mt-2 mb-1 truncate">{compName}</p>
        )}
      </div>
      {ranked.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-5 gap-2 text-center">
          <svg
            className="w-7 h-7 text-white/12"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            {type === "goals" ? (
              <>
                <circle cx="12" cy="12" r="10" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a10 10 0 0110 10M12 2C6.477 2 2 6.477 2 12m10-10l2 6H10l2-6zM2 12l4.5-3 3 5-3 5L2 12zm20 0l-4.5-3-3 5 3 5L22 12z" />
              </>
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
            )}
          </svg>
          <p className="text-white/25 text-xs">{emptyMsg}</p>
          <p className="text-white/15 text-xs">
            {t.logMatchesHint}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {ranked.map(({ count, player }, idx) => {
            if (!player) return null;
            const pos = POS_STYLE[player.positionPtBr] ?? POS_STYLE.MID;
            const medals = ["🥇", "🥈", "🥉"];
            return (
              <div key={player.id} className="flex items-center gap-3">
                <span className="text-base leading-none w-5 text-center flex-shrink-0">{medals[idx]}</span>
                <PlayerPhoto src={player.photo} name={player.name} size={8} />
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">{player.name}</p>
                  <span
                    className="text-xs font-bold px-1.5 py-0.5 rounded-md"
                    style={{ background: pos.bg, color: pos.color }}
                  >
                    {player.positionPtBr}
                  </span>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="text-white font-black text-lg tabular-nums">{count}</span>
                  <p className="text-white/35 text-xs">{statLabel}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function LastMatches({
  seasonId,
  matches,
  clubName,
  clubLogoUrl,
  onMatchClick,
}: {
  seasonId: string;
  matches: MatchRecord[];
  clubName: string;
  clubLogoUrl?: string | null;
  onMatchClick?: (match: MatchRecord) => void;
}) {
  const [lang] = useLang();
  const t = PAINEL[lang];
  const last5 = [...matches].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);

  const LOCATION_LABEL: Record<string, string> = { casa: t.locationHome, fora: t.locationAway, neutro: t.locationNeutral };
  const LOCATION_ICON: Record<string, string> = { casa: "🏠", fora: "✈️", neutro: "⚖️" };

  if (matches.length === 0) {
    return (
      <div className="glass rounded-2xl p-5 flex flex-col gap-3">
        <SectionTitle>{t.lastMatches}</SectionTitle>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl flex flex-col items-center justify-center gap-3 p-4"
              style={{
                minHeight: 168,
                background: "rgba(255,255,255,0.025)",
                border: "1px dashed rgba(255,255,255,0.07)",
              }}
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }} />
                <div className="w-8 h-8 rounded-full" style={{ background: "rgba(255,255,255,0.04)" }} />
              </div>
              <div className="w-14 h-3 rounded" style={{ background: "rgba(255,255,255,0.05)" }} />
              <div className="w-8 h-2 rounded-full" style={{ background: "rgba(255,255,255,0.04)" }} />
            </div>
          ))}
        </div>
        <p className="text-white/20 text-xs text-center">{t.noMatches}</p>
      </div>
    );
  }

  return (
    <div className="glass rounded-2xl p-5 flex flex-col gap-3">
      <SectionTitle>{t.lastMatches}</SectionTitle>
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {last5.map((m) => {
          const result = getMatchResultFull(m.myScore, m.opponentScore, m.penaltyShootout);
          const rs = RESULT_STYLE[result];
          const isRivalWin = result === "vitoria" && isRival(seasonId, m.opponent);
          const isRivalLoss = result === "derrota" && isRival(seasonId, m.opponent);
          const oppLogoUrl = resolveOpponentLogo(m.opponent, m.opponentLogoUrl);
          const dateStr = m.date
            ? new Date(m.date + "T12:00:00").toLocaleDateString(lang === "de" ? "de-DE" : lang === "en" ? "en-US" : "pt-BR", { day: "2-digit", month: "2-digit" })
            : null;
          const shortOpp = m.opponent.length > 14 ? m.opponent.split(" ").slice(0, 2).join(" ") : m.opponent;
          const shortClub = clubName.length > 14 ? clubName.split(" ").slice(0, 2).join(" ") : clubName;
          const isHome = m.location !== "fora";
          const leftLogo = isHome ? clubLogoUrl : oppLogoUrl;
          const leftName = isHome ? shortClub : shortOpp;
          const leftThemed = isHome;
          const leftScore = isHome ? m.myScore : m.opponentScore;
          const rightLogo = isHome ? oppLogoUrl : clubLogoUrl;
          const rightName = isHome ? shortOpp : shortClub;
          const rightThemed = !isHome;
          const rightScore = isHome ? m.opponentScore : m.myScore;
          const cardBorderLeft = isRivalWin
            ? "3px solid #f97316"
            : isRivalLoss
              ? "3px solid rgba(127,29,29,0.9)"
              : `3px solid ${rs.color}`;
          const cardBorderRest = isRivalWin
            ? "1px solid rgba(249,115,22,0.30)"
            : isRivalLoss
              ? "1px solid rgba(127,29,29,0.45)"
              : `1px solid ${rs.border}`;
          const cardBg = isRivalWin
            ? "linear-gradient(160deg, rgba(154,52,18,0.30) 0%, rgba(0,0,0,0.18) 100%)"
            : isRivalLoss
              ? "linear-gradient(160deg, rgba(40,0,0,0.55) 0%, rgba(0,0,0,0.25) 100%)"
              : `linear-gradient(160deg, ${rs.bg} 0%, rgba(0,0,0,0.18) 100%)`;
          const tournamentColor = isRivalWin
            ? "#fb923c"
            : isRivalLoss
              ? "rgba(252,165,165,0.6)"
              : rs.color;
          const tournamentPrefix = isRivalWin ? "⚔️ " : isRivalLoss ? "💀 " : "";

          return (
            <button
              key={m.id}
              onClick={() => onMatchClick?.(m)}
              className="rounded-2xl flex flex-col overflow-hidden text-left w-full transition-all duration-150 active:scale-95 hover:brightness-110"
              style={{
                borderTop: cardBorderRest,
                borderRight: cardBorderRest,
                borderBottom: cardBorderRest,
                borderLeft: cardBorderLeft,
                background: cardBg,
                cursor: onMatchClick ? "pointer" : "default",
              }}
            >
              {/* Header: tournament (full) + date */}
              <div
                className="flex items-start justify-between gap-2 px-3.5 pt-3 pb-2.5"
                style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
              >
                <span
                  className="text-xs font-bold leading-tight"
                  style={{ color: tournamentColor, flex: 1, minWidth: 0, wordBreak: "break-word" }}
                >
                  {tournamentPrefix}{m.tournament || t.friendly}
                </span>
                {dateStr && (
                  <span className="text-white/35 text-xs flex-shrink-0 font-medium tabular-nums">{dateStr}</span>
                )}
              </div>

              {/* Middle: crests + score — perfectly symmetric 3 columns */}
              <div className="flex items-center justify-between px-3 py-4 gap-1">
                {/* Left club */}
                <div className="flex flex-col items-center gap-1.5" style={{ width: 46 }}>
                  <MiniCrest logoUrl={leftLogo} name={leftName} size={36} themed={leftThemed} />
                  <span
                    className="text-white/40 text-center leading-tight w-full"
                    style={{ fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  >
                    {leftName}
                  </span>
                </div>

                {/* Score + badge — center column. whiteSpace nowrap: inline
                    text wraps BETWEEN elements when the column is tight,
                    stacking the two numbers vertically. Font shrinks for
                    double-digit scores instead. */}
                <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
                  <span
                    className="text-white font-black tabular-nums leading-none"
                    style={{
                      fontSize: String(leftScore).length + String(rightScore).length > 2 ? 18 : 24,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {leftScore}
                    <span className="text-white/20 font-light" style={{ fontSize: 14, margin: "0 2px" }}>–</span>
                    {rightScore}
                  </span>
                  <span
                    className="px-2.5 py-0.5 rounded-full font-black"
                    style={{ background: "rgba(0,0,0,0.3)", color: rs.color, fontSize: 10, letterSpacing: "0.05em" }}
                  >
                    {rs.label}
                  </span>
                </div>

                {/* Right club */}
                <div className="flex flex-col items-center gap-1.5" style={{ width: 46 }}>
                  <MiniCrest logoUrl={rightLogo} name={rightName} size={36} themed={rightThemed} />
                  <span
                    className="text-white/40 text-center leading-tight w-full"
                    style={{ fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                  >
                    {rightName}
                  </span>
                </div>
              </div>

              {/* Footer: stage (left) + location (right) */}
              <div
                className="flex items-center justify-between px-3.5 py-2.5 gap-2"
                style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
              >
                <span className="text-white/30 text-xs font-medium truncate">
                  {m.stage || "—"}
                </span>
                <span className="text-white/35 flex-shrink-0" style={{ fontSize: 12 }} title={LOCATION_LABEL[m.location]}>
                  {LOCATION_ICON[m.location]}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MessagesSection() {
  const [lang] = useLang();
  const t = PAINEL[lang];
  const senders = [
    { role: t.rolePresident, icon: "🏛️", color: "rgba(245,158,11,0.18)", text: "#fbbf24" },
    { role: t.roleAssistant, icon: "📋", color: "rgba(59,130,246,0.18)", text: "#60a5fa" },
    { role: t.roleMarket, icon: "💼", color: "rgba(16,185,129,0.18)", text: "#34d399" },
  ];

  return (
    <div className="glass rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <SectionTitle>{t.boardMessages}</SectionTitle>
        <span
          className="text-xs font-semibold px-2.5 py-1 rounded-full"
          style={{ background: "rgba(var(--club-primary-rgb),0.12)", color: "var(--club-primary)" }}
        >
          {t.comingSoon}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {senders.map((s) => (
          <div
            key={s.role}
            className="flex items-center gap-3 px-4 py-3 rounded-xl"
            style={{ background: "rgba(255,255,255,0.02)", border: "1px dashed rgba(255,255,255,0.06)" }}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
              style={{ background: s.color }}
            >
              {s.icon}
            </div>
            <div className="flex-1 min-w-0">
              <span
                className="text-xs font-bold px-2 py-0.5 rounded-md"
                style={{ background: s.color, color: s.text }}
              >
                {s.role}
              </span>
              <p className="text-white/20 text-xs mt-1.5 italic">
                {t.noMessages}
              </p>
            </div>
          </div>
        ))}
      </div>
      <p className="text-white/15 text-xs text-center">
        {t.messagesHint}
      </p>
    </div>
  );
}

export function PainelView({
  careerId: careerIdProp,
  seasonId,
  clubName,
  clubLeague,
  clubLogoUrl,
  allPlayers,
  squadPlayers,
  squadSize,
  season,
  matches,
  transferCount,
  competitions,
  isReadOnly,
  onNavigateToSettings,
  leaguePosition: externalLeaguePosition,
  seasonObjectives,
  standingsVersion,
}: PainelViewProps) {
  const careerId = careerIdProp ?? seasonId;
  const [lang] = useLang();
  const t = PAINEL[lang];
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);
  const [currentCarouselComp, setCurrentCarouselComp] = useState<CompetitionStanding | null>(null);

  const handleCarouselCompChange = useCallback((comp: CompetitionStanding | null) => {
    setCurrentCarouselComp(comp);
  }, []);

  // Filter matches to only those belonging to the currently visible competition
  const compFilteredMatches = useMemo<MatchRecord[] | undefined>(() => {
    if (!currentCarouselComp) return undefined;
    if (currentCarouselComp.type === "domestic_league") {
      return matches.filter((m) => leagueKey(m.tournament) === leagueKey(currentCarouselComp.name));
    }
    // For cups / european: use the engine's fuzzy matcher
    const standings = getCompetitionStandings(seasonId);
    return matches.filter((m) => {
      const matched = matchTournamentToCompetition(m.tournament, standings);
      return matched?.id === currentCarouselComp.id;
    });
  }, [matches, currentCarouselComp, seasonId]);
  const quickStats = [
    {
      label: t.statMatches,
      value: matches.length,
      sub: t.subLogged,
      icon: (
        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <circle cx="12" cy="12" r="10" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a10 10 0 0110 10" />
        </svg>
      ),
    },
    {
      label: t.statSeason,
      value: season,
      sub: t.subInProgress,
      icon: (
        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      label: t.statSquad,
      value: squadSize ?? allPlayers.length,
      sub: t.subPlayers,
      icon: (
        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
    {
      label: t.statTransfers,
      value: transferCount,
      sub: t.subMovements,
      icon: (
        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
        </svg>
      ),
    },
  ];

  if (selectedMatch) {
    return (
      <MatchDetailPage
        key={selectedMatch.id}
        match={selectedMatch}
        clubName={clubName}
        clubLogoUrl={clubLogoUrl}
        allPlayers={allPlayers}
        squadPlayers={squadPlayers}
        onBack={() => setSelectedMatch(null)}
        onSelectMatch={(m) => setSelectedMatch(m)}
        careerId={careerId}
        seasonId={seasonId}
        season={season}
        competitions={competitions}
        isReadOnly={isReadOnly}
        onMatchUpdated={(updated) => setSelectedMatch(updated)}
      />
    );
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex justify-end">
        <SectionHelp section="painel" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickStats.map((s) => (
          <div
            key={s.label}
            className="glass rounded-2xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-white/40 text-xs font-medium">{s.label}</span>
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center"
                style={{ background: "rgba(var(--club-primary-rgb),0.1)", color: "var(--club-primary)" }}
              >
                {s.icon}
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-white">{s.value}</p>
              <p className="text-white/30 text-xs mt-0.5">{s.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {seasonObjectives && seasonObjectives.length > 0 && (
        <SeasonObjectivesCard objectives={seasonObjectives} seasonLabel={season} />
      )}

      <LastMatches
        seasonId={seasonId}
        matches={matches}
        clubName={clubName}
        clubLogoUrl={clubLogoUrl}
        onMatchClick={setSelectedMatch}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <CompetitionsCard
          seasonId={seasonId}
          clubLeague={clubLeague ?? ""}
          competitions={competitions}
          isReadOnly={isReadOnly}
          externalLeaguePosition={externalLeaguePosition}
          matches={matches}
          lang={lang}
          onCurrentStandingChange={handleCarouselCompChange}
          standingsVersion={standingsVersion}
        />
        <TopPerformers
          seasonId={seasonId}
          allPlayers={allPlayers}
          type="goals"
          matchCount={matches.length}
          filteredMatches={compFilteredMatches}
          compName={currentCarouselComp?.name}
        />
        <TopPerformers
          seasonId={seasonId}
          allPlayers={allPlayers}
          type="assists"
          matchCount={matches.length}
          filteredMatches={compFilteredMatches}
          compName={currentCarouselComp?.name}
        />
      </div>

      <MessagesSection />

      <FeedbackCard onNavigateToSettings={onNavigateToSettings} />
    </div>
  );
}
