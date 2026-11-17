import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useOpponentColor } from "@/lib/opponentColor";
import { resolveOpponentLogo } from "@/lib/clubLogoResolver";
import type { MatchRecord, MatchResult } from "@/types/match";
import { getMatchResult, getMatchResultFull, RESULT_STYLE, LOCATION_ICONS } from "@/types/match";
import { getMatchAggregateInfo, getAggregateResult } from "@/lib/matchAutoFill";
import type { SquadPlayer } from "@/lib/squadCache";
import { toggleMatchFavorite, getAllFavoriteMatchesForCareer } from "@/lib/matchStorage";
import { RegistrarPartidaModal, hasSavedDraft, discardSavedDraft } from "./RegistrarPartidaModal";
import { hasServerDraft, deleteDraftFromServer } from "@/lib/matchDraftSync";
import { MatchDetailPage } from "./MatchDetailPage";
import { isRival } from "@/lib/rivalsStorage";
import { useLang } from "@/hooks/useLang";
import { PARTIDAS, getLocationLabel, getResultPill, matchDateLocale } from "@/lib/i18n";
import { SectionHelp } from "./SectionHelp";
import { proxyImageUrl } from "@/lib/proxyImage";


interface PartidasViewProps {
  careerId: string;
  seasonId: string;
  season: string;
  clubName: string;
  clubLogoUrl?: string | null;
  matches: MatchRecord[];
  /** Matches filed by the desktop client with something crucial missing. */
  draftMatches?: MatchRecord[];
  allPlayers: SquadPlayer[];
  squadPlayers?: SquadPlayer[];
  globalPlayers?: SquadPlayer[];
  onMatchAdded: (match: MatchRecord) => void;
  onMatchUpdated?: (match: MatchRecord) => void;
  onMatchDeleted?: (matchId: string) => void;
  competitions?: string[];
  isReadOnly?: boolean;
  onNavigateToPost?: (postId: string) => void;
}

type Filter = "todos" | "favoritos" | MatchResult;

function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div className="glass rounded-2xl p-4 flex flex-col gap-2 flex-1">
      <span className="text-white/40 text-xs font-medium uppercase tracking-wider">{label}</span>
      <p className="text-2xl font-black tabular-nums" style={{ color: color ?? "white" }}>{value}</p>
      {sub && <p className="text-white/25 text-xs">{sub}</p>}
    </div>
  );
}

function ClubCrest({
  logoUrl,
  name,
  size = 52,
  themed = false,
  flipped = false,
  dimmed = false,
}: {
  logoUrl?: string | null;
  name: string;
  size?: number;
  themed?: boolean;
  flipped?: boolean;
  dimmed?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

  const extraStyle: React.CSSProperties = {
    ...(flipped && { transform: "rotate(180deg)" }),
    ...(dimmed && { opacity: 0.4 }),
  };

  const fallback = (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: themed ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.08)",
        border: themed ? "1px solid rgba(var(--club-primary-rgb),0.35)" : "1px solid rgba(255,255,255,0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.32,
        fontWeight: 900,
        color: themed ? "var(--club-primary)" : "rgba(255,255,255,0.55)",
        letterSpacing: "-0.5px",
        flexShrink: 0,
        ...extraStyle,
      }}
    >
      {initials}
    </div>
  );

  if (!logoUrl || imgFailed) {
    return fallback;
  }

  return (
    <img
      src={proxyImageUrl(logoUrl)}
      alt={name}
      width={size}
      height={size}
      className="object-contain drop-shadow-md"
      style={{ width: size, height: size, flexShrink: 0, ...extraStyle }}
      onError={() => setImgFailed(true)}
    />
  );
}

function MiniCrest({ logoUrl, name, size = 32, themed = false, flipped = false, dimmed = false }: { logoUrl?: string | null; name: string; size?: number; themed?: boolean; flipped?: boolean; dimmed?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const extraStyle: React.CSSProperties = {
    ...(flipped && { transform: "rotate(180deg)" }),
    ...(dimmed && { opacity: 0.4 }),
  };
  if (!logoUrl || failed) {
    return (
      <div style={{
        width: size, height: size, borderRadius: "50%", flexShrink: 0,
        background: themed ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.08)",
        border: themed ? "1px solid rgba(var(--club-primary-rgb),0.3)" : "1px solid rgba(255,255,255,0.1)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: size * 0.36, fontWeight: 900,
        color: themed ? "var(--club-primary)" : "rgba(255,255,255,0.5)",
        ...extraStyle,
      }}>{initials}</div>
    );
  }
  return <img src={proxyImageUrl(logoUrl)} alt={name} width={size} height={size} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0, ...extraStyle }} onError={() => setFailed(true)} />;
}

function StarButton({ favorited, onToggle, tooltip }: { favorited?: boolean; onToggle: (e: React.MouseEvent) => void; tooltip: string }) {
  return (
    <button
      type="button"
      title={tooltip}
      onClick={(e) => { e.stopPropagation(); onToggle(e); }}
      className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95"
      style={{ background: favorited ? "rgba(234,179,8,0.18)" : "rgba(255,255,255,0.05)" }}
    >
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill={favorited ? "#fbbf24" : "none"}
        stroke={favorited ? "#fbbf24" : "rgba(255,255,255,0.3)"}
        strokeWidth={1.8}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
      </svg>
    </button>
  );
}

function MatchCard({
  match,
  clubName,
  clubLogoUrl,
  allPlayers,
  allMatches,
  onClick,
  seasonId,
  onToggleFavorite,
}: {
  match: MatchRecord;
  clubName: string;
  clubLogoUrl?: string | null;
  allPlayers: SquadPlayer[];
  allMatches: MatchRecord[];
  onClick?: () => void;
  seasonId: string;
  onToggleFavorite?: (matchId: string, sid: string) => void;
}) {
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [lang] = useLang();
  const t = PARTIDAS[lang];

  const result = getMatchResultFull(match.myScore, match.opponentScore, match.penaltyShootout);
  const aggregateInfo = getMatchAggregateInfo(match, allMatches);
  const aggregateResult = aggregateInfo ? getAggregateResult(aggregateInfo) : null;
  const effectiveResult = aggregateResult ?? result;
  const rs = RESULT_STYLE[effectiveResult];
  const matchRs = RESULT_STYLE[result];
  const motmSquadPlayer = match.motmPlayerId != null ? allPlayers.find((p) => p.id === match.motmPlayerId) : null;
  const motmDisplayName = motmSquadPlayer?.name ?? match.motmPlayerName ?? null;
  const isHome = match.location !== "fora";
  const oppResolvedLogo = resolveOpponentLogo(match.opponent, match.opponentLogoUrl);

  const isRivalWin  = effectiveResult === "vitoria" && isRival(seasonId, match.opponent);
  const isRivalLoss = effectiveResult === "derrota" && isRival(seasonId, match.opponent);

  const leftLogo   = isHome ? clubLogoUrl    : oppResolvedLogo;
  const leftName   = isHome ? clubName       : match.opponent;
  const leftScore  = isHome ? match.myScore  : match.opponentScore;
  const leftThemed = isHome;
  const rightLogo   = isHome ? oppResolvedLogo : clubLogoUrl;
  const rightName   = isHome ? match.opponent  : clubName;
  const rightScore  = isHome ? match.opponentScore : match.myScore;
  const rightThemed = !isHome;
  // Same treatment as the match detail: the opponent's half of the bar takes
  // their crest colour instead of grey, falling back to neutral when the crest
  // gives nothing usable or the colour would clash with ours.
  const opponentColor = useOpponentColor(match.opponent, oppResolvedLogo);
  const opponentBarColor = opponentColor ?? "rgba(255,255,255,0.18)";

  const myPoss   = match.matchStats?.possessionPct ?? 0;
  const oppPoss  = myPoss > 0 ? 100 - myPoss : 0;
  const leftPoss  = isHome ? myPoss  : oppPoss;
  const rightPoss = isHome ? oppPoss : myPoss;

  const myShots  = match.matchStats?.myShots ?? 0;
  const oppShots = match.matchStats?.opponentShots ?? 0;
  const leftShots  = isHome ? myShots  : oppShots;
  const rightShots = isHome ? oppShots : myShots;

  const myPassAttempts  = match.matchStats?.myPassAttempts ?? 0;
  const oppPassAttempts = match.matchStats?.opponentPassAttempts ?? 0;
  const leftPassAttempts  = isHome ? myPassAttempts  : oppPassAttempts;
  const rightPassAttempts = isHome ? oppPassAttempts : myPassAttempts;

  const myDuels  = match.matchStats?.myDuels ?? 0;
  const oppDuels = match.matchStats?.opponentDuels ?? 0;
  const leftDuels  = isHome ? myDuels  : oppDuels;
  const rightDuels = isHome ? oppDuels : myDuels;

  const allParticipantIds = [...match.starterIds, ...match.subIds];
  const myScorers: { name: string; minute: number }[] = [];
  for (const pid of allParticipantIds) {
    const pStats = match.playerStats[pid];
    const player = allPlayers.find((p) => p.id === pid);
    if (pStats && player) {
      for (const g of pStats.goals) {
        myScorers.push({ name: player.name.split(" ").at(-1) ?? player.name, minute: g.minute });
      }
    }
  }
  myScorers.sort((a, b) => a.minute - b.minute);

  const opponentScorers: { name: string; minute: number }[] = (match.opponentGoals ?? [])
    .map((g) => ({
      name: g.playerName ? g.playerName.split(" ").at(-1)! : match.opponent.split(" ")[0],
      minute: g.minute,
    }))
    .sort((a, b) => a.minute - b.minute);

  const leftScorers  = isHome ? myScorers       : opponentScorers;
  const rightScorers = isHome ? opponentScorers  : myScorers;
  const totalGoals   = myScorers.length + opponentScorers.length;
  const hasGoals     = totalGoals > 0;

  const dateStr = match.date
    ? new Date(match.date + "T12:00:00").toLocaleDateString(matchDateLocale(lang), { day: "2-digit", month: "2-digit", year: "2-digit" })
    : "";

  const hasFooter = !!motmDisplayName || myPoss > 0 || myShots > 0 || oppShots > 0;

  const leftWon  = leftScore > rightScore;
  const rightWon = rightScore > leftScore;
  const isDraw   = leftScore === rightScore;

  const glowColor = isRivalWin
    ? "rgba(234,88,12,0.26)"
    : isRivalLoss
      ? "rgba(88,0,0,0.40)"
      : effectiveResult === "vitoria" ? "rgba(16,185,129,0.22)"
        : effectiveResult === "derrota" ? "rgba(239,68,68,0.22)"
        : "rgba(200,210,220,0.10)";

  const borderColor = isRivalWin
    ? "rgba(249,115,22,0.60)"
    : isRivalLoss
      ? "rgba(127,29,29,0.65)"
      : effectiveResult === "vitoria" ? "rgba(52,211,153,0.35)"
        : effectiveResult === "derrota" ? "rgba(248,113,113,0.35)"
        : "rgba(148,163,184,0.20)";

  const cardBg = isRivalWin
    ? `linear-gradient(${isHome ? 135 : 225}deg, rgba(154,52,18,0.30) 0%, rgba(234,88,12,0.08) 55%, rgba(0,0,0,0.18) 100%)`
    : isRivalLoss
      ? `linear-gradient(${isHome ? 135 : 225}deg, rgba(40,0,0,0.55) 0%, rgba(88,0,0,0.20) 60%, rgba(0,0,0,0.25) 100%)`
      : `linear-gradient(${isHome ? 135 : 225}deg, ${glowColor} 0%, rgba(255,255,255,0.025) 50%)`;

  const leftScoreColor = isDraw
    ? "rgba(255,255,255,0.85)"
    : isRivalWin
      ? (isHome ? "#f97316" : "rgba(255,255,255,0.15)")
      : isRivalLoss
        ? (isHome ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.85)")
        : leftWon ? matchRs.color : "rgba(255,255,255,0.2)";

  const rightScoreColor = isDraw
    ? "rgba(255,255,255,0.85)"
    : isRivalWin
      ? (!isHome ? "#f97316" : "rgba(255,255,255,0.15)")
      : isRivalLoss
        ? (!isHome ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.85)")
        : rightWon ? matchRs.color : "rgba(255,255,255,0.2)";

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{
        background: cardBg,
        border: `1px solid ${borderColor}`,
        cursor: onClick ? "pointer" : "default",
      }}
      onClick={onClick}
    >
      {/* ── Meta row ── */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-0 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span className="text-xs flex-shrink-0 opacity-50" title={getLocationLabel(lang, match.location)}>
            {LOCATION_ICONS[match.location]}
          </span>
          {match.tournament && (
            <span className="text-white/60 text-xs font-semibold flex-shrink-0">
              {match.tournament}
            </span>
          )}
          {match.stage && (
            <span className="text-white/25 text-xs truncate">{match.stage}</span>
          )}
          {match.tablePositionBefore != null && (
            <span className="text-white/20 text-xs flex-shrink-0">· #{match.tablePositionBefore}</span>
          )}
          {isRivalWin && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-black flex-shrink-0"
              style={{ background: "rgba(154,52,18,0.35)", color: "#fb923c", border: "1px solid rgba(249,115,22,0.4)" }}
            >
              ⚔️ {t.classicBadge}
            </span>
          )}
          {isRivalLoss && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-black flex-shrink-0"
              style={{ background: "rgba(40,0,0,0.5)", color: "#fca5a5", border: "1px solid rgba(127,29,29,0.5)" }}
            >
              💀 {t.classicBadge}
            </span>
          )}
          {aggregateInfo && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-black flex-shrink-0 tabular-nums"
              style={{
                background: aggregateResult === "vitoria" ? "rgba(52,211,153,0.15)" : aggregateResult === "derrota" ? "rgba(239,68,68,0.15)" : "rgba(148,163,184,0.12)",
                color: aggregateResult === "vitoria" ? "#34d399" : aggregateResult === "derrota" ? "#f87171" : "#94a3b8",
                border: aggregateResult === "vitoria" ? "1px solid rgba(52,211,153,0.35)" : aggregateResult === "derrota" ? "1px solid rgba(239,68,68,0.35)" : "1px solid rgba(148,163,184,0.2)",
              }}
            >
              {t.aggregateBadge} {aggregateInfo.myTotal}–{aggregateInfo.opponentTotal}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {onToggleFavorite && (
            <StarButton
              favorited={match.favorited}
              tooltip={match.favorited ? t.tooltipUnfavorite : t.tooltipFavorite}
              onToggle={() => onToggleFavorite(match.id, seasonId)}
            />
          )}
          {dateStr && <span className="text-white/25 text-xs">{dateStr}</span>}
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-black tracking-widest"
            style={{ background: matchRs.bg, color: matchRs.color }}
          >
            {getResultPill(lang, result)}
          </span>
        </div>
      </div>

      {/* ── Score zone ── */}
      <div className="flex items-center px-4 py-4 gap-2">
        {/* Left team */}
        <div className="flex flex-col items-center gap-2 flex-1 min-w-0">
          <ClubCrest
            logoUrl={leftLogo} name={leftName} size={48} themed={leftThemed}
            flipped={isRivalWin && !isHome}
            dimmed={isRivalLoss && isHome}
          />
          <span className="text-white/60 text-xs font-semibold text-center w-full leading-tight line-clamp-1">
            {leftName}
          </span>
        </div>

        {/* Score */}
        <div className="flex flex-col items-center gap-1 flex-shrink-0 px-2">
          <div className="flex items-center gap-3">
            <span
              className="text-4xl font-black tabular-nums leading-none"
              style={{ color: leftScoreColor }}
            >
              {leftScore}
            </span>
            <span className="text-xl font-light leading-none select-none" style={{ color: "rgba(255,255,255,0.12)" }}>:</span>
            <span
              className="text-4xl font-black tabular-nums leading-none"
              style={{ color: rightScoreColor }}
            >
              {rightScore}
            </span>
          </div>
          {match.penaltyShootout && (() => {
            const leftPen = isHome ? match.penaltyShootout.myScore : match.penaltyShootout.opponentScore;
            const rightPen = isHome ? match.penaltyShootout.opponentScore : match.penaltyShootout.myScore;
            return (
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold tabular-nums" style={{ color: "rgba(192,132,252,0.8)" }}>
                  ({leftPen} × {rightPen} {t.penaltyAbbr})
                </span>
              </div>
            );
          })()}
          {match.hasExtraTime && !match.penaltyShootout && (
            <span className="text-[10px] font-semibold" style={{ color: "rgba(251,191,36,0.7)" }}>{t.extraTimePill}</span>
          )}
        </div>

        {/* Right team */}
        <div className="flex flex-col items-center gap-2 flex-1 min-w-0">
          <ClubCrest
            logoUrl={rightLogo} name={rightName} size={48} themed={rightThemed}
            flipped={isRivalWin && isHome}
            dimmed={isRivalLoss && !isHome}
          />
          <span className="text-white/60 text-xs font-semibold text-center w-full leading-tight line-clamp-1">
            {rightName}
          </span>
        </div>
      </div>

      {/* ── Goals toggle strip ── */}
      {hasGoals && (
        <button
          onClick={(e) => { e.stopPropagation(); setGoalsOpen((o) => !o); }}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 transition-colors duration-150 select-none"
          style={{
            borderTop: "1px solid rgba(255,255,255,0.06)",
            background: goalsOpen ? "rgba(255,255,255,0.04)" : "transparent",
            color: "rgba(255,255,255,0.28)",
          }}
        >
          <span className="text-[10px] font-semibold">⚽ {totalGoals} {totalGoals === 1 ? t.goalSingular : t.goalPlural}</span>
          <svg
            width="10" height="10" viewBox="0 0 10 10" fill="none"
            style={{ transition: "transform 0.2s", transform: goalsOpen ? "rotate(180deg)" : "rotate(0deg)" }}
          >
            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>
      )}

      {/* ── Expanded scorers ── */}
      {goalsOpen && hasGoals && (
        <div
          className="grid grid-cols-2 px-4 py-2.5 gap-2"
          style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Left team scorers */}
          <div className="flex flex-col gap-1 items-start min-w-0">
            {leftScorers.length > 0 ? leftScorers.map((g, i) => (
              <span key={i} className="flex items-baseline justify-between gap-2 text-[10px] leading-tight w-full" style={{ color: leftThemed ? "rgba(var(--club-primary-rgb),0.9)" : "rgba(255,255,255,0.55)" }}>
                <span className="flex items-baseline gap-1 min-w-0">
                  <span>⚽</span>
                  <span>{g.name}</span>
                </span>
                <span className="shrink-0">{g.minute}&apos;</span>
              </span>
            )) : <span className="text-[10px] text-white/15">—</span>}
          </div>
          {/* Right team scorers */}
          <div className="flex flex-col gap-1 items-end min-w-0">
            {rightScorers.length > 0 ? rightScorers.map((g, i) => (
              <span key={i} className="flex items-baseline justify-between gap-2 text-[10px] leading-tight w-full" style={{ color: rightThemed ? "rgba(var(--club-primary-rgb),0.9)" : "rgba(255,255,255,0.40)" }}>
                <span className="shrink-0">{g.minute}&apos;</span>
                <span className="flex items-baseline gap-1 min-w-0">
                  <span>{g.name}</span>
                  <span>⚽</span>
                </span>
              </span>
            )) : <span className="text-[10px] text-white/15">—</span>}
          </div>
        </div>
      )}

      {/* ── Stats footer ── */}
      {hasFooter && (
        <div style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>

          {/* Possession bar */}
          {myPoss > 0 && (
            <div className="px-4 pt-3 pb-1">
              <div className="flex rounded-full overflow-hidden" style={{ height: 5 }}>
                <div
                  style={{
                    width: `${leftPoss}%`,
                    background: leftThemed ? "var(--club-primary)" : opponentBarColor,
                    transition: "width 0.4s",
                  }}
                />
                <div style={{ width: 2, background: "rgba(0,0,0,0.4)", flexShrink: 0 }} />
                <div
                  style={{
                    flex: 1,
                    background: rightThemed ? "var(--club-primary)" : opponentBarColor,
                  }}
                />
              </div>
              <div className="flex justify-between mt-1">
                <span className="text-[10px] text-white/30 tabular-nums">{leftPoss}%</span>
                <span className="text-[10px]" style={{ color: "rgba(255,255,255,0.18)" }}>{t.possessionLabel}</span>
                <span className="text-[10px] text-white/30 tabular-nums">{rightPoss}%</span>
              </div>
            </div>
          )}

          {/* Three-column stats row */}
          {(leftShots > 0 || rightShots > 0 || !!motmDisplayName || leftPassAttempts != null || leftDuels != null) && (
            <div className="grid grid-cols-3 px-4 pb-3 pt-2 gap-x-2">

              {/* Left team stats */}
              <div className="flex flex-col gap-1 items-start justify-start">
                {leftShots > 0 && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{leftShots}</span>
                    <span className="text-[10px] text-white/25">{t.shotsLabel}</span>
                  </div>
                )}
                {leftPassAttempts != null && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{leftPassAttempts}</span>
                    <span className="text-[10px] text-white/25">passes</span>
                  </div>
                )}
                {leftDuels != null && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{leftDuels}</span>
                    <span className="text-[10px] text-white/25">div.</span>
                  </div>
                )}
              </div>

              {/* Center: MOTM */}
              <div className="flex flex-col items-center gap-1">
                {motmDisplayName && (
                  <span
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{ color: "#fbbf24", background: "rgba(234,179,8,0.1)" }}
                  >
                    ⭐ {motmDisplayName.split(" ").at(-1)}
                  </span>
                )}
              </div>

              {/* Right team stats */}
              <div className="flex flex-col gap-1 items-end justify-start">
                {rightShots > 0 && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/25">{t.shotsLabel}</span>
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{rightShots}</span>
                  </div>
                )}
                {rightPassAttempts != null && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/25">passes</span>
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{rightPassAttempts}</span>
                  </div>
                )}
                {rightDuels != null && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-white/25">div.</span>
                    <span className="text-[10px] text-white/50 font-bold tabular-nums">{rightDuels}</span>
                  </div>
                )}
              </div>

            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CompactMatchCard({
  match,
  clubName,
  clubLogoUrl,
  onClick,
  seasonId,
  onToggleFavorite,
}: {
  match: MatchRecord;
  clubName: string;
  clubLogoUrl?: string | null;
  onClick?: () => void;
  seasonId: string;
  onToggleFavorite?: (matchId: string, sid: string) => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];

  const result = getMatchResultFull(match.myScore, match.opponentScore, match.penaltyShootout);
  const rs = RESULT_STYLE[result];
  const oppLogoUrl = resolveOpponentLogo(match.opponent, match.opponentLogoUrl);

  const dateStr = match.date
    ? new Date(match.date + "T12:00:00").toLocaleDateString(matchDateLocale(lang), { day: "2-digit", month: "2-digit" })
    : null;

  const isHome = match.location !== "fora";
  const shortOpp = match.opponent.length > 14 ? match.opponent.split(" ").slice(0, 2).join(" ") : match.opponent;
  const shortClub = clubName.length > 14 ? clubName.split(" ").slice(0, 2).join(" ") : clubName;

  const isRivalWin  = result === "vitoria" && isRival(seasonId, match.opponent);
  const isRivalLoss = result === "derrota" && isRival(seasonId, match.opponent);

  const leftLogo   = isHome ? clubLogoUrl : oppLogoUrl;
  const leftName   = isHome ? shortClub : shortOpp;
  const leftThemed = isHome;
  const leftScore  = isHome ? match.myScore : match.opponentScore;
  const rightLogo   = isHome ? oppLogoUrl : clubLogoUrl;
  const rightName   = isHome ? shortOpp : shortClub;
  const rightThemed = !isHome;
  const rightScore  = isHome ? match.opponentScore : match.myScore;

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
    <div
      className="rounded-2xl flex flex-col overflow-hidden cursor-pointer hover:scale-[1.01] active:scale-[0.99] transition-transform duration-150"
      style={{
        borderTop: cardBorderRest,
        borderRight: cardBorderRest,
        borderBottom: cardBorderRest,
        borderLeft: cardBorderLeft,
        background: cardBg,
      }}
      onClick={onClick}
    >
      {/* Header: tournament + date */}
      <div
        className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2.5"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        <span
          className="text-xs font-bold leading-tight truncate"
          style={{ color: tournamentColor, flex: 1, minWidth: 0 }}
        >
          {tournamentPrefix}{match.tournament || t.friendly}
        </span>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {dateStr && (
            <span className="text-white/35 text-xs font-medium tabular-nums">{dateStr}</span>
          )}
          {onToggleFavorite && (
            <StarButton
              favorited={match.favorited}
              tooltip={match.favorited ? t.tooltipUnfavorite : t.tooltipFavorite}
              onToggle={() => onToggleFavorite(match.id, seasonId)}
            />
          )}
        </div>
      </div>

      {/* Middle: crests + score */}
      <div className="flex items-center justify-between px-3 py-3.5 gap-1">
        <div className="flex flex-col items-center gap-1.5" style={{ width: 48 }}>
          <MiniCrest
            logoUrl={leftLogo} name={leftName} size={34} themed={leftThemed}
            flipped={isRivalWin && !isHome}
            dimmed={isRivalLoss && isHome}
          />
          <span
            className="text-white/40 text-center leading-tight w-full"
            style={{ fontSize: 9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {leftName}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1 flex-1">
          <span className="text-white font-black tabular-nums leading-none" style={{ fontSize: 22 }}>
            {leftScore}
            <span className="text-white/20 font-light" style={{ fontSize: 14, margin: "0 2px" }}>–</span>
            {rightScore}
          </span>
          {match.penaltyShootout && (() => {
            const leftPen = isHome ? match.penaltyShootout.myScore : match.penaltyShootout.opponentScore;
            const rightPen = isHome ? match.penaltyShootout.opponentScore : match.penaltyShootout.myScore;
            return (
              <span className="font-bold tabular-nums" style={{ fontSize: 9, color: "rgba(192,132,252,0.85)" }}>
                ({leftPen}×{rightPen} {t.penaltyAbbr})
              </span>
            );
          })()}
          {match.hasExtraTime && !match.penaltyShootout && (
            <span className="font-semibold" style={{ fontSize: 9, color: "rgba(251,191,36,0.7)" }}>{t.extraTimePill}</span>
          )}
          <span
            className="px-2 py-0.5 rounded-full font-black"
            style={{ background: "rgba(0,0,0,0.3)", color: rs.color, fontSize: 9, letterSpacing: "0.05em" }}
          >
            {getResultPill(lang, result)}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1.5" style={{ width: 48 }}>
          <MiniCrest
            logoUrl={rightLogo} name={rightName} size={34} themed={rightThemed}
            flipped={isRivalWin && isHome}
            dimmed={isRivalLoss && !isHome}
          />
          <span
            className="text-white/40 text-center leading-tight w-full"
            style={{ fontSize: 9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {rightName}
          </span>
        </div>
      </div>

      {/* Footer: stage + location */}
      <div
        className="flex items-center justify-between px-3.5 py-2 gap-2"
        style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
      >
        <span className="text-white/30 text-xs font-medium truncate">{match.stage || "—"}</span>
        <span className="text-white/35 flex-shrink-0" style={{ fontSize: 12 }} title={getLocationLabel(lang, match.location)}>
          {LOCATION_ICONS[match.location]}
        </span>
      </div>
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4">
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl"
        style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}
      >
        ⚽
      </div>
      <div className="text-center">
        <p className="text-white/60 font-semibold text-sm">{t.emptyTitle}</p>
        <p className="text-white/25 text-xs mt-1">{t.emptySub}</p>
      </div>
      <button
        onClick={onAdd}
        className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
        style={{ background: "var(--club-primary)", color: "white" }}
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        {t.registerMatchBtn}
      </button>
    </div>
  );
}

const VIEW_MODE_KEY = "fc-partidas-view-mode";

export function PartidasView({ careerId, seasonId, season, clubName, clubLogoUrl, matches, draftMatches = [], allPlayers, squadPlayers, globalPlayers, onMatchAdded, onMatchUpdated, onMatchDeleted, competitions, isReadOnly, onNavigateToPost }: PartidasViewProps) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [filter, setFilter] = useState<Filter>("todos");
  const [compFilter, setCompFilter] = useState<string | null>(null);
  const [showCompDropdown, setShowCompDropdown] = useState(false);
  const compDropdownRef = useRef<HTMLDivElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchRecord | null>(null);
  const [hasDraft, setHasDraft] = useState(() => hasSavedDraft(careerId, seasonId));
  const [favRefresh, setFavRefresh] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const localDraft = hasSavedDraft(careerId, seasonId);
      if (localDraft) { if (!cancelled) setHasDraft(true); return; }
      const serverDraft = await hasServerDraft(seasonId);
      if (!cancelled) setHasDraft(serverDraft);
    };
    void check();
    pollRef.current = setInterval(() => { void check(); }, 5000);
    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [careerId, seasonId]);

  const [viewMode, setViewMode] = useState<"lista" | "grade">(() => {
    try { return (localStorage.getItem(VIEW_MODE_KEY) as "lista" | "grade") ?? "lista"; } catch { return "lista"; }
  });

  useEffect(() => {
    try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch { /* noop */ }
  }, [viewMode]);

  // Unique competitions sorted by match count
  const availableComps = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of matches) {
      if (m.tournament) counts.set(m.tournament, (counts.get(m.tournament) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [matches]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!showCompDropdown) return;
    const handler = (e: MouseEvent) => {
      if (compDropdownRef.current && !compDropdownRef.current.contains(e.target as Node)) {
        setShowCompDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showCompDropdown]);

  const handleModalClose = () => {
    setModalOpen(false);
    const localDraft = hasSavedDraft(careerId, seasonId);
    setHasDraft(localDraft);
    if (!localDraft) {
      void hasServerDraft(seasonId).then(setHasDraft);
    }
  };

  const handleDiscardDraft = () => {
    discardSavedDraft(careerId, seasonId);
    void deleteDraftFromServer(seasonId);
    setHasDraft(false);
  };

  const favoriteMatches = useMemo(
    () => getAllFavoriteMatchesForCareer(careerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [careerId, favRefresh],
  );

  const handleToggleFavorite = useCallback((matchId: string, sid: string) => {
    const updated = toggleMatchFavorite(sid, matchId);
    if (updated) {
      onMatchUpdated?.(updated);
    }
    setFavRefresh((n) => n + 1);
  }, [onMatchUpdated]);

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
        onMatchUpdated={(updated) => { setSelectedMatch(updated); onMatchUpdated?.(updated); }}
        onMatchDeleted={(id) => { setSelectedMatch(null); onMatchDeleted?.(id); }}
        onNavigateToPost={onNavigateToPost}
      />
    );
  }

  // Matches scoped to the selected competition (or all)
  const compMatches = compFilter ? matches.filter((m) => m.tournament === compFilter) : matches;

  const wins   = compMatches.filter((m) => getMatchResult(m.myScore, m.opponentScore) === "vitoria").length;
  const draws  = compMatches.filter((m) => getMatchResult(m.myScore, m.opponentScore) === "empate").length;
  const losses = compMatches.filter((m) => getMatchResult(m.myScore, m.opponentScore) === "derrota").length;
  const goalsFor     = compMatches.reduce((s, m) => s + m.myScore, 0);
  const goalsAgainst = compMatches.reduce((s, m) => s + m.opponentScore, 0);

  const isFavoritesFilter = filter === "favoritos";

  const filtered = isFavoritesFilter
    ? favoriteMatches
    : filter === "todos"
      ? compMatches
      : compMatches.filter((m) => getMatchResult(m.myScore, m.opponentScore) === filter);

  const sorted = [...filtered].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex items-center justify-between gap-3">
        <SectionHelp section="partidas" />
        <h2 className="text-white/35 text-xs font-bold tracking-widest uppercase">{t.matchesTitle} — {season}</h2>
        <div className="flex items-center gap-2">
          {/* View mode toggle */}
          {matches.length > 0 && (
            <div
              className="flex rounded-xl overflow-hidden"
              style={{ border: "1px solid rgba(255,255,255,0.1)" }}
            >
              <button
                onClick={() => setViewMode("lista")}
                title={t.viewModeList}
                className="px-2.5 py-1.5 transition-colors duration-150"
                style={{
                  background: viewMode === "lista" ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.04)",
                  color: viewMode === "lista" ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
                }}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="0" y="1" width="14" height="2.5" rx="1.25"/>
                  <rect x="0" y="5.75" width="14" height="2.5" rx="1.25"/>
                  <rect x="0" y="10.5" width="14" height="2.5" rx="1.25"/>
                </svg>
              </button>
              <button
                onClick={() => setViewMode("grade")}
                title={t.viewModeGrid}
                className="px-2.5 py-1.5 transition-colors duration-150"
                style={{
                  background: viewMode === "grade" ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.04)",
                  color: viewMode === "grade" ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
                  borderLeft: "1px solid rgba(255,255,255,0.08)",
                }}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="0" y="0" width="6" height="6" rx="1.25"/>
                  <rect x="8" y="0" width="6" height="6" rx="1.25"/>
                  <rect x="0" y="8" width="6" height="6" rx="1.25"/>
                  <rect x="8" y="8" width="6" height="6" rx="1.25"/>
                </svg>
              </button>
            </div>
          )}
          {!isReadOnly && (
            <button
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
              style={{ background: "var(--club-primary)", color: "white" }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              {t.registerBtn}
            </button>
          )}
        </div>
      </div>

      {/* Draft banner */}
      {hasDraft && !isReadOnly && (
        <div
          className="flex items-center gap-3 rounded-2xl px-4 py-3"
          style={{ background: "rgba(var(--club-primary-rgb),0.10)", border: "1px solid rgba(var(--club-primary-rgb),0.25)" }}
        >
          <span className="text-lg flex-shrink-0">📝</span>
          <div className="flex-1 min-w-0">
            <p className="text-white/80 text-sm font-bold leading-tight">{t.draftTitle}</p>
            <p className="text-white/40 text-xs mt-0.5">{t.draftSub}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleDiscardDraft}
              className="text-white/30 text-xs hover:text-white/60 transition-colors px-2 py-1"
            >
              {t.draftDiscard}
            </button>
            <button
              onClick={() => setModalOpen(true)}
              className="px-3 py-1.5 rounded-xl font-bold text-xs transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{ background: "var(--club-primary)", color: "white" }}
            >
              {t.draftContinue}
            </button>
          </div>
        </div>
      )}

      {draftMatches.length > 0 && !isFavoritesFilter && (
        <div className="rounded-2xl p-4 space-y-2" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.3)" }}>
          <p className="text-amber-300 text-xs font-bold tracking-widest uppercase">
            Rascunhos de partida ({draftMatches.length})
          </p>
          <p className="text-white/50 text-xs">
            Vieram do app de captura com algo faltando. Tudo o que foi lido está salvo: abra, complete e salve para a partida entrar nas estatísticas.
          </p>
          {draftMatches.map((m) => (
            <button
              key={m.id}
              onClick={() => setSelectedMatch(m)}
              className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/5 transition-colors"
              style={{ border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <span className="text-white text-sm font-semibold truncate">
                {m.opponent?.trim() ? `vs ${m.opponent}` : "Adversário não lido"} · {m.myScore}–{m.opponentScore}
              </span>
              <span className="text-amber-300/90 text-xs flex-shrink-0">
                Falta: {(m.draftMissing ?? []).join(", ") || "completar"}
              </span>
            </button>
          ))}
        </div>
      )}

      {(matches.length > 0 || isFavoritesFilter) && (
        <>
          {!isFavoritesFilter && (
            <div className="flex gap-2 flex-wrap items-stretch">
              <StatCard label={t.statWins}         value={wins}          color={RESULT_STYLE.vitoria.color} />
              <StatCard label={t.statDraws}        value={draws}         color={RESULT_STYLE.empate.color} />
              <StatCard label={t.statLosses}       value={losses}        color={RESULT_STYLE.derrota.color} />
              <StatCard label={t.statGoalsFor}     value={goalsFor} />
              <StatCard label={t.statGoalsAgainst} value={goalsAgainst} />

              {/* Competition filter — only shown when there are ≥2 distinct tournaments */}
              {availableComps.length >= 2 && (
                <div ref={compDropdownRef} className="relative glass rounded-2xl p-4 flex flex-col gap-1 min-w-[120px]" style={{ flex: "0 0 auto" }}>
                  <span className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.tournamentLabel}</span>
                  <button
                    onClick={() => setShowCompDropdown((v) => !v)}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <span
                      className="text-sm font-black truncate max-w-[120px]"
                      style={{ color: compFilter ? "var(--club-primary)" : "white" }}
                    >
                      {compFilter ?? t.filterAll}
                    </span>
                    <svg
                      className="w-3.5 h-3.5 flex-shrink-0 transition-transform duration-150"
                      style={{
                        color: "rgba(255,255,255,0.35)",
                        transform: showCompDropdown ? "rotate(180deg)" : "none",
                      }}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {showCompDropdown && (
                    <div
                      className="absolute right-0 top-full mt-1.5 z-30 rounded-2xl overflow-hidden shadow-2xl min-w-[180px]"
                      style={{ background: "rgba(12,12,18,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}
                    >
                      <button
                        onClick={() => { setCompFilter(null); setShowCompDropdown(false); }}
                        className="w-full flex items-center justify-between px-4 py-2.5 text-sm text-left transition-colors hover:bg-white/5"
                        style={{ color: !compFilter ? "var(--club-primary)" : "rgba(255,255,255,0.7)", fontWeight: !compFilter ? 700 : 400 }}
                      >
                        Todas
                        {!compFilter && (
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                      {availableComps.map((comp) => (
                        <button
                          key={comp}
                          onClick={() => { setCompFilter(comp); setShowCompDropdown(false); }}
                          className="w-full flex items-center justify-between px-4 py-2.5 text-sm text-left transition-colors hover:bg-white/5"
                          style={{
                            color: compFilter === comp ? "var(--club-primary)" : "rgba(255,255,255,0.7)",
                            fontWeight: compFilter === comp ? 700 : 400,
                            borderTop: "1px solid rgba(255,255,255,0.05)",
                          }}
                        >
                          <span className="truncate pr-2">{comp}</span>
                          {compFilter === comp && (
                            <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 flex-wrap items-center">
            {(["todos", "vitoria", "empate", "derrota"] as const).map((f) => {
              const active = filter === f;
              const filterLabel = {
                todos:   t.filterAll,
                vitoria: t.filterWins,
                empate:  t.filterDraws,
                derrota: t.filterLosses,
              }[f];
              return (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-150"
                  style={{
                    background: active
                      ? f === "todos" ? "rgba(var(--club-primary-rgb),0.2)"
                        : RESULT_STYLE[f as MatchResult].bg
                      : "rgba(255,255,255,0.06)",
                    color: active
                      ? f === "todos" ? "var(--club-primary)"
                        : RESULT_STYLE[f as MatchResult].color
                      : "rgba(255,255,255,0.35)",
                  }}
                >
                  {filterLabel} {f !== "todos" && `(${compMatches.filter((m) => getMatchResult(m.myScore, m.opponentScore) === f).length})`}
                </button>
              );
            })}
            <button
              onClick={() => setFilter(isFavoritesFilter ? "todos" : "favoritos")}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-150 flex items-center gap-1.5"
              style={{
                background: isFavoritesFilter ? "rgba(234,179,8,0.18)" : "rgba(255,255,255,0.06)",
                color: isFavoritesFilter ? "#fbbf24" : "rgba(255,255,255,0.35)",
                border: isFavoritesFilter ? "1px solid rgba(234,179,8,0.3)" : "1px solid transparent",
              }}
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill={isFavoritesFilter ? "#fbbf24" : "none"} stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
              </svg>
              {t.filterFavorites}
              {favoriteMatches.length > 0 && ` (${favoriteMatches.length})`}
            </button>
          </div>

          {isFavoritesFilter && sorted.length === 0 ? (
            <div className="glass rounded-2xl flex flex-col items-center justify-center py-16 gap-3 text-center">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ background: "rgba(234,179,8,0.1)" }}>
                <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="#fbbf24" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                </svg>
              </div>
              <p className="text-white/40 text-sm max-w-xs">{t.noFavorites}</p>
            </div>
          ) : viewMode === "lista" ? (
            <div className="space-y-3">
              {sorted.length === 0 ? (
                <p className="text-white/25 text-sm text-center py-8">{t.noMatchesFilter}</p>
              ) : (
                sorted.map((m) => {
                  const mSid = (m as MatchRecord & { _seasonId?: string })._seasonId ?? seasonId;
                  return (
                    <MatchCard
                      key={m.id}
                      match={m}
                      clubName={clubName}
                      clubLogoUrl={clubLogoUrl}
                      allPlayers={allPlayers}
                      allMatches={matches}
                      onClick={() => setSelectedMatch(m)}
                      seasonId={mSid}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  );
                })
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {sorted.length === 0 ? (
                <p className="col-span-full text-white/25 text-sm text-center py-8">{t.noMatchesFilter}</p>
              ) : (
                sorted.map((m) => {
                  const mSid = (m as MatchRecord & { _seasonId?: string })._seasonId ?? seasonId;
                  return (
                    <CompactMatchCard
                      key={m.id}
                      match={m}
                      clubName={clubName}
                      clubLogoUrl={clubLogoUrl}
                      onClick={() => setSelectedMatch(m)}
                      seasonId={mSid}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  );
                })
              )}
            </div>
          )}
        </>
      )}

      {matches.length === 0 && !isFavoritesFilter && !isReadOnly && <EmptyState onAdd={() => setModalOpen(true)} />}

      {!isReadOnly && modalOpen && (
        <RegistrarPartidaModal
          careerId={careerId}
          seasonId={seasonId}
          season={season}
          clubName={clubName}
          clubLogoUrl={clubLogoUrl}
          allPlayers={squadPlayers ?? allPlayers}
          globalPlayers={globalPlayers ?? allPlayers}
          onMatchAdded={onMatchAdded}
          onClose={handleModalClose}
          competitions={competitions}
        />
      )}
    </div>
  );
}
