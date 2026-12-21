import React, { useMemo, useState, useRef, useEffect } from "react";
import { getAllPlayerStats, getAllPlayerOverrides } from "@/lib/playerStatsStorage";
import { getMatches } from "@/lib/matchStorage";
import type { SquadPlayer } from "@/lib/squadCache";
import type { PlayerSeasonStats } from "@/types/playerStats";
import type { GoalEntry } from "@/types/match";
import { useLang } from "@/hooks/useLang";
import { CLUBE, BASE as BASE_I18N, POSITION_DISPLAY } from "@/lib/i18n";
import { getCriaIds, buildCriaTooltipMap } from "@/lib/criaStorage";
import { GoalBreakdownModal } from "./GoalBreakdownModal";
import { PesStatsTable } from "./PesStatsTable";
import { useIsPes } from "@/hooks/useCareerGame";
import { ratingTier } from "@/lib/ratingScale";

const POS_STYLE: Record<string, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)",  color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)",  color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)",  color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)",   color: "#f87171" },
};

interface DerivedStats {
  avgRating: number | null;
  hatTricks: number;
  totalPenScored: number;
  totalShots: number;
  shotAccuracy: number | null;
  totalPasses: number;
  passAccuracy: number | null;
  totalKeyPasses: number;
  totalDribblesCompleted: number;
  totalBallRecoveries: number;
  totalBallLosses: number;
  totalSaves: number;
  totalPenaltiesSaved: number;
  totalGoalsAgainst: number;
  totalMotm: number;
  // ⚽ Ataque — Finalizações
  totalXG: number;
  totalGoalsNoPenalty: number;
  totalShotsErradas: number;
  totalShotsBlocked: number;
  totalHeaderGoals: number;
  totalShotsOnTarget: number;
  totalFreeKickGoals: number;
  totalShotAssists: number;
  // 🎯 Intermediário — Passes + Posse
  totalXA: number;
  totalPreAssists: number;
  totalCrosses: number;
  crossAccuracyAvg: number | null;
  possessionAvg: number | null;
  totalSuccessfulCrosses: number;
  totalPassesWithDribbles: number;
  totalPassesUnderPressure: number;
  totalAccuratePassesUnderPressure: number;
  // 🛡️ Defesa
  totalInterceptions: number;
  totalSlidingTackles: number;
  totalSuccessfulSlidingTackles: number;
  slidingTackleWonPctAvg: number | null;
  totalStandingTackles: number;
  totalStandingTacklesWon: number;
  standingTackleWonPctAvg: number | null;
  totalClearances: number;
  totalDefensiveBlocks: number;
  totalForcedOffsides: number;
  totalAttackDuels: number;
  totalAttackDuelsWon: number;
  attackDuelWonPctAvg: number | null;
  totalDefenseDuels: number;
  totalDefenseDuelsWon: number;
  defenseDuelWonPctAvg: number | null;
  // 📋 Geral (Resumo)
  totalFoulsCommitted: number;
  totalFoulsSuffered: number;
  totalOffsides: number;
  totalDividasTotal: number;
  dividasTotalWonPctAvg: number | null;
  totalCornersWon: number;
  // 🧤 Goleiro
  totalGoalsConceded: number;
  saveRateAvg: number | null;
  totalShotsFaced: number;
  totalShotsOnTargetFaced: number;
  totalPunchSaves: number;
  totalRushSaves: number;
  totalCrossesCaught: number;
  totalPenaltyGoalsConceded: number;
  totalPunchClearances: number;
}

interface Row {
  player: SquadPlayer;
  stats: PlayerSeasonStats;
  derived: DerivedStats;
  shirtNumber: number | undefined;
  overall: number | undefined;
  displayPos: string;
}

type FilterTab = "ataque" | "intermediario" | "defesa" | "goleiro";

type SortCol =
  | "name" | "number" | "pos" | "total" | "starter" | "rating" | "motm"
  | "goals" | "assists" | "ga" | "hat" | "penScored" | "penMissed"
  | "shots" | "shotAcc" | "xg" | "goalsNoPen" | "shotsErradas" | "shotsBlocked" | "headers"
  | "shotsOnTarget" | "freeKickGoals" | "shotAssists"
  | "passes" | "passAcc" | "keyPasses" | "dribbles" | "xa" | "preAssists" | "crosses" | "crossAcc" | "possession"
  | "successfulCrosses" | "passesWithDribbles" | "passesUnderPressure" | "accuratePassesUnderPressure"
  | "recoveries" | "losses" | "yellow" | "red"
  | "foulsCommitted" | "foulsSuffered" | "offsides" | "dividasTotal" | "dividasTotalWonPct" | "cornersWon"
  | "interceptions" | "slidingTackles" | "slidingTackleWon" | "slidingTackleWonPct"
  | "standingTackles" | "standingTacklesWon" | "standingTackleWonPct" | "clearances" | "blocks"
  | "forcedOffsides" | "attackDuels" | "attackDuelsWon" | "attackDuelWonPct"
  | "defenseDuels" | "defenseDuelsWon" | "defenseDuelWonPct"
  | "saves" | "goalsAgainst" | "penSaved" | "saveRate" | "goalsConcededRC" | "shotsFaced"
  | "shotsOnTargetFaced" | "punchSaves" | "rushSaves" | "crossesCaught"
  | "penaltyGoalsConceded" | "punchClearances"
  | "overall";

function PlayerPhoto({ src, name }: { src: string; name: string }) {
  const [err, setErr] = useState(!src);
  return (
    <div
      className="w-8 h-8 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center"
      style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}
    >
      {!err ? (
        <img src={src} alt={name} className="w-8 h-8 object-cover" onError={() => setErr(true)} />
      ) : (
        <svg viewBox="0 0 40 40" className="w-5 h-5 text-white/15" fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M4 36c0-8.837 7.163-16 16-16s16 7.163 16 16" />
        </svg>
      )}
    </div>
  );
}

interface ThProps {
  label: string;
  col: SortCol;
  sortCol: SortCol;
  asc: boolean;
  onSort: (c: SortCol) => void;
  title?: string;
  left?: boolean;
  accent?: string;
}

function Th({ label, col, sortCol, asc, onSort, title, left, accent }: ThProps) {
  const active = sortCol === col;
  return (
    <th
      className={`px-2 py-2 ${left ? "text-left" : "text-center"} cursor-pointer select-none whitespace-nowrap`}
      style={{ color: active ? (accent ?? "rgb(var(--club-primary-rgb))") : "rgba(255,255,255,0.35)" }}
      onClick={() => onSort(col)}
      title={title}
    >
      <span className={`inline-flex items-center gap-1 text-xs font-semibold ${left ? "" : "justify-center"}`}>
        {label}
        {active && <span className="text-[10px]">{asc ? "↑" : "↓"}</span>}
      </span>
    </th>
  );
}

function Dash() {
  return <span className="text-white/20">—</span>;
}

function NumCell({ value, accent, min = 1 }: { value: number; accent?: string; min?: number }) {
  if (value === 0) return <Dash />;
  return (
    <span
      className="font-semibold tabular-nums text-xs"
      style={{ color: value >= min ? (accent ?? "rgba(255,255,255,0.7)") : "rgba(255,255,255,0.35)" }}
    >
      {value}
    </span>
  );
}

function avgRatingColor(value: number): string {
  const v = ratingTier(value);
  return v >= 8 ? "#34d399" : v >= 7 ? "#a3e635" : v >= 6 ? "#fbbf24" : "#f87171";
}

function RatingCell({ value }: { value: number | null }) {
  if (value === null) return <Dash />;
  const color = avgRatingColor(value);
  return <span className="font-bold tabular-nums text-xs" style={{ color }}>{value.toFixed(1)}</span>;
}

function PctCell({ value }: { value: number | null }) {
  if (value === null) return <Dash />;
  const color = value >= 85 ? "#34d399" : value >= 75 ? "#fbbf24" : "#f87171";
  return <span className="tabular-nums text-xs font-semibold" style={{ color }}>{value.toFixed(0)}%</span>;
}

interface Props {
  careerId: string;
  seasonId: string;
  allPlayers: SquadPlayer[];
  statsOverride?: Record<number, PlayerSeasonStats>;
  matchesOverride?: ReturnType<typeof getMatches>;
  formerPlayerIds?: Set<number>;
  loanedPlayerIds?: Set<number>;
  onPlayerProfile?: (player: SquadPlayer) => void;
  trophyCounts?: Record<number, number>;
}

/**
 * The squad's season stats. PES careers get their own table — PES records a
 * different, much shorter stat line — and EA FC careers keep this one as is.
 */
export function PlayerStatsTable(props: Props) {
  const isPes = useIsPes();
  return isPes
    ? <PesStatsTable careerId={props.careerId} seasonId={props.seasonId} allPlayers={props.allPlayers}
        matchesOverride={props.matchesOverride} onPlayerProfile={props.onPlayerProfile} />
    : <FifaPlayerStatsTable {...props} />;
}

function FifaPlayerStatsTable({ careerId, seasonId, allPlayers, statsOverride, matchesOverride, formerPlayerIds, loanedPlayerIds, onPlayerProfile, trophyCounts }: Props) {
  const [lang] = useLang();
  const t = CLUBE[lang];

  const FILTER_TABS: { id: FilterTab; label: string; icon: string }[] = [
    { id: "ataque",        label: t.filterAttack, icon: "⚽" },
    { id: "intermediario", label: t.filterMid,    icon: "🔄" },
    { id: "defesa",        label: t.filterDef,    icon: "🛡️" },
    { id: "goleiro",       label: t.filterGK,     icon: "🧤" },
  ];

  const LEGEND_COMMON: { sigla: string; desc: string }[] = [
    { sigla: "#",           desc: t.legendShirtNo },
    { sigla: "Pos",         desc: t.legendPos },
    { sigla: "J",           desc: t.legendGames },
    { sigla: "S11",         desc: t.legendStarter },
    { sigla: t.siglaRating, desc: t.legendRating },
    { sigla: "MOTM",        desc: t.legendMOTM },
  ];

  const [filter, setFilter] = useState<FilterTab>("ataque");
  const [sortCol, setSortCol] = useState<SortCol>("goals");
  const [asc, setAsc] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [competitionFilter, setCompetitionFilter] = useState("");
  const [statMode, setStatMode] = useState<"basicas" | "completas">("basicas");
  const [goalBreakdown, setGoalBreakdown] = useState<{ goals: GoalEntry[]; playerName: string } | null>(null);

  const full = statMode === "completas";

  const LEGEND_BY_TAB: Record<FilterTab, { sigla: string; desc: string }[]> = {
    ataque: [
      { sigla: "G",    desc: t.legendGoals },
      { sigla: "A",    desc: t.legendAssists },
      { sigla: "G+A",  desc: t.legendGA },
      { sigla: "Hat",  desc: t.legendHat },
      { sigla: t.siglaPenScored,  desc: t.legendPenScored },
      { sigla: t.siglaPenMissed,  desc: t.legendPenMissed },
      { sigla: t.siglaShots,      desc: t.legendShots },
      { sigla: t.siglaShotAcc,    desc: t.legendShotAcc },
      ...(full ? [
        { sigla: t.abXG,   desc: t.fsXG },
        { sigla: t.abGoalsNoPen,  desc: t.fsGoalsNoPen },
        { sigla: t.abHeaders,  desc: t.fsHeaders },
        { sigla: t.abOffTarget,  desc: t.fsOffTarget },
        { sigla: t.abBlocked, desc: t.fsBlocked },
        { sigla: t.abOnTarget, desc: t.fsOnTarget },
        { sigla: t.abFoulsWon, desc: t.fsFoulsWon },
        { sigla: t.abOffsides,  desc: t.fsOffsides },
      ] : []),
      { sigla: "OVR",  desc: t.legendOVR },
    ],
    intermediario: [
      { sigla: "A",      desc: t.legendAssists },
      { sigla: "Passes", desc: t.legendPasses },
      { sigla: "Prec%",  desc: t.legendPassAcc },
      { sigla: "PC",     desc: t.legendKeyPasses },
      { sigla: "Drib",   desc: t.legendDribbles },
      ...(full ? [
        { sigla: t.abXA,    desc: t.fsXA },
        { sigla: t.abPreAssists,   desc: t.fsPreAssists },
        { sigla: t.abCrosses,   desc: t.fsCrosses },
        { sigla: t.abCrossesOk,  desc: t.fsCrossesOk },
        { sigla: t.abCrossAcc,  desc: t.fsCrossAcc },
        { sigla: t.abPossession, desc: t.fsPossession },
        { sigla: t.abFoulsWon,  desc: t.fsFoulsWon },
      ] : []),
      { sigla: "OVR",  desc: t.legendOVR },
    ],
    defesa: [
      { sigla: "Rec", desc: t.legendRecoveries },
      { sigla: "Per", desc: t.legendLosses },
      { sigla: "CA",  desc: t.legendYellow },
      { sigla: "CV",  desc: t.legendRed },
      ...(full ? [
        { sigla: t.abDuels,  desc: t.fsDuels },
        { sigla: t.abDuelsPct, desc: t.fsDuelsPct },
        { sigla: t.abInterceptions,  desc: t.fsInterceptions },
        { sigla: t.abSliding,  desc: t.fsSliding },
        { sigla: t.abSlidingPct, desc: t.fsSlidingPct },
        { sigla: t.abStanding,  desc: t.fsStanding },
        { sigla: t.abStandingPct, desc: t.fsStandingPct },
        { sigla: t.abBlocks, desc: t.fsBlocks },
        { sigla: t.abClearances, desc: t.fsClearances },
        { sigla: t.abForcedOffsides, desc: t.fsForcedOffsides },
        { sigla: t.abFoulsCommitted, desc: t.fsFoulsCommitted },
        { sigla: t.abFoulsWon, desc: t.fsFoulsWon },
        { sigla: t.abAttDuelPct,  desc: t.fsAttDuelPct },
        { sigla: t.abDefDuelPct,  desc: t.fsDefDuelPct },
      ] : []),
      { sigla: "OVR", desc: t.legendOVR },
    ],
    goleiro: [
      { sigla: "Def",            desc: t.legendSaves },
      { sigla: "GS",             desc: t.legendGA2 },
      { sigla: t.siglaPenSaved,  desc: t.legendPenSaved },
      ...(full ? [
        { sigla: t.abShotsFaced,   desc: t.fsShotsFaced },
        { sigla: t.abShotsOnTargetFaced,  desc: t.fsShotsOnTargetFaced },
        { sigla: t.abSavePct,  desc: t.fsSavePct },
        { sigla: t.abPunchSaves,  desc: t.fsPunchSaves },
        { sigla: t.abRushSaves,  desc: t.fsRushSaves },
        { sigla: t.abCatches,  desc: t.fsCatches },
        { sigla: t.abPenConceded, desc: t.fsPenConceded },
      ] : []),
      { sigla: "OVR",  desc: t.legendOVR },
    ],
  };
  const legendRef = useRef<HTMLDivElement>(null);
  const legendBtnRef = useRef<HTMLButtonElement>(null);
  const [legendStyle, setLegendStyle] = useState<{
    top?: number; bottom?: number; left: number; maxHeight: number;
  }>({ left: 0, maxHeight: 400 });

  useEffect(() => {
    if (!showLegend) return;
    function handleClickOutside(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (
        legendRef.current && !legendRef.current.contains(target) &&
        legendBtnRef.current && !legendBtnRef.current.contains(target)
      ) {
        setShowLegend(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [showLegend]);

  const rawStats = useMemo(() => statsOverride ?? getAllPlayerStats(seasonId), [statsOverride, seasonId]);
  const overrides = useMemo(() => getAllPlayerOverrides(careerId), [careerId]);
  const criaSet = useMemo(() => new Set(getCriaIds(careerId)), [careerId]);
  const criaTooltips = useMemo(
    () => buildCriaTooltipMap(careerId, BASE_I18N[lang].criaBadgeTooltip, BASE_I18N[lang].criaBadge),
    [careerId, lang],
  );
  const allMatches = useMemo(() => matchesOverride ?? getMatches(seasonId), [matchesOverride, seasonId]);

  // Available competitions derived from match records
  const competitions = useMemo(() => {
    const seen = new Set<string>();
    for (const m of allMatches) {
      if (m.tournament) seen.add(m.tournament);
    }
    return [...seen].sort();
  }, [allMatches]);

  // Matches filtered by selected competition (or all matches)
  const matches = useMemo(() =>
    competitionFilter ? allMatches.filter(m => m.tournament === competitionFilter) : allMatches
  , [allMatches, competitionFilter]);

  // When competition filter is active, re-compute base stats from match records
  // (rawStats are season-aggregated totals and cannot be split by competition)
  const filteredStats = useMemo<Record<number, import("@/types/playerStats").PlayerSeasonStats> | null>(() => {
    if (!competitionFilter) return null;
    const map: Record<number, import("@/types/playerStats").PlayerSeasonStats> = {};
    for (const p of allPlayers) {
      let goals = 0, assists = 0, starters = 0, subs = 0;
      let yellow = 0, red = 0, missedPen = 0;
      for (const m of matches) {
        const isStarter = m.starterIds.includes(p.id);
        const isSub     = m.subIds.includes(p.id);
        if (!isStarter && !isSub) continue;
        if (isStarter) starters++; else subs++;
        const ps = m.playerStats?.[p.id];
        if (ps) {
          goals     += (ps.goals ?? []).length;
          assists   += Object.values(m.playerStats ?? {}).reduce(
            (a, pms) => a + (pms.goals ?? []).filter((g: { assistPlayerId?: number }) => g.assistPlayerId === p.id).length, 0
          );
          if (ps.yellowCard)  yellow++;
          if (ps.yellowCard2) yellow++;
          if (ps.redCard)     red++;
          if (ps.missedPenalty) missedPen++;
        }
      }
      map[p.id] = {
        playerId: p.id,
        goals, assists, matchesAsStarter: starters, matchesAsSubstitute: subs,
        totalMinutes: 0, yellowCards: yellow, redCards: red,
        totalOwnGoals: 0, totalMissedPenalties: missedPen,
        recentRatings: [], mood: "neutro", fanMoral: "neutro",
        motmCount: undefined,
      };
    }
    return map;
  }, [competitionFilter, allPlayers, matches]);

  const activeStats = filteredStats ?? rawStats;

  function computeDerived(playerList: typeof allPlayers, matchList: typeof matches): Record<number, DerivedStats> {
    const map: Record<number, DerivedStats> = {};
    for (const p of playerList) {
      let ratingSum = 0, ratingCount = 0;
      let hatTricks = 0, totalPenScored = 0, totalMotm = 0;
      let totalShots = 0, shotAccSum = 0, shotAccCount = 0;
      let totalPasses = 0, passAccSum = 0, passAccCount = 0;
      let totalKeyPasses = 0, totalDrib = 0, totalRecov = 0, totalLosses = 0;
      let totalSaves = 0, totalPenSaved = 0, totalGoalsAgainst = 0;
      // ⚽ Ataque
      let totalXG = 0, totalGoalsNoPenalty = 0, totalShotsErradas = 0;
      let totalShotsBlocked = 0, totalHeaderGoals = 0;
      // 🎯 Intermediário
      let totalXA = 0, totalPreAssists = 0, totalCrosses = 0;
      let crossAccSum = 0, crossAccCount = 0;
      let possessionSum = 0, possessionCount = 0;
      // 🛡️ Defesa
      let totalInterceptions = 0, totalSlidingTackles = 0, totalSuccessfulSlidingTackles = 0;
      let totalStandingTackles = 0, standingTackleWonSum = 0, standingTackleWonCount = 0;
      let totalClearances = 0, totalDefensiveBlocks = 0;
      // ⚽ Ataque extras
      let totalShotsOnTarget = 0, totalFreeKickGoals = 0, totalShotAssists = 0;
      // 🎯 Passes extras
      let totalSuccessfulCrosses = 0, totalPassesWithDribbles = 0;
      let totalPassesUnderPressure = 0, totalAccuratePassesUnderPressure = 0;
      // 🛡️ Defesa extras
      let totalStandingTacklesWon = 0;
      let slidingTackleWonPctSum = 0, slidingTackleWonPctCount = 0;
      let totalForcedOffsides = 0;
      let totalAttackDuels = 0, totalAttackDuelsWon = 0, attackDuelWonPctSum = 0, attackDuelWonPctCount = 0;
      let totalDefenseDuels = 0, totalDefenseDuelsWon = 0, defenseDuelWonPctSum = 0, defenseDuelWonPctCount = 0;
      // 📋 Geral
      let totalFoulsCommitted = 0, totalFoulsSuffered = 0, totalOffsides = 0;
      let totalDividasTotal = 0, dividasTotalWonPctSum = 0, dividasTotalWonPctCount = 0;
      let totalCornersWon = 0;
      // 🧤 Goleiro
      let saveRateSum = 0, saveRateCount = 0, totalGoalsConceded = 0;
      let totalShotsFaced = 0, totalShotsOnTargetFaced = 0;
      let totalPunchSaves = 0, totalRushSaves = 0, totalCrossesCaught = 0;
      let totalPenaltyGoalsConceded = 0, totalPunchClearances = 0;

      for (const m of matchList) {
        const ps = m.playerStats[p.id];
        const isInMatch = m.starterIds.includes(p.id) || m.subIds.includes(p.id);
        if (!isInMatch) continue;
        if (m.motmPlayerId === p.id) totalMotm++;
        if (ps) {
          if (ps.rating > 0) { ratingSum += ps.rating; ratingCount++; }
          if (ps.goals.length >= 3) hatTricks++;
          totalPenScored += ps.goals.filter((g) => g.goalType === "penalti").length;
          {
            const effShots = ps.shots != null ? ps.shots :
              Math.max(
                (ps.shotsOnTarget ?? 0) + (ps.shotsErradas ?? 0) + (ps.shotsBlocked ?? 0),
                (ps.shotTypeNormal ?? 0) + (ps.shotTypeColocada ?? 0) + (ps.shotTypeHeader ?? 0),
              );
            if (effShots > 0) {
              totalShots += effShots;
              if (ps.shotsOnTargetPct != null) { shotAccSum += ps.shotsOnTargetPct; shotAccCount++; }
            }
          }
          {
            const effPasses = ps.passes != null ? ps.passes :
              (ps.shortPasses ?? 0) + (ps.interceptedPasses ?? 0) + (ps.forwardPasses ?? 0);
            if (effPasses > 0) totalPasses += effPasses;
          }
          // Precisão de passe: emparelhada com passes efetivos da mesma partida
          {
            const effP = ps.passes != null ? ps.passes :
              (ps.shortPasses ?? 0) + (ps.interceptedPasses ?? 0) + (ps.forwardPasses ?? 0);
            if (effP > 0 && ps.passAccuracy != null) { passAccSum += ps.passAccuracy; passAccCount++; }
          }
          if (ps.keyPasses != null) totalKeyPasses += ps.keyPasses;
          // Dribles: cascata de fallback (dribbles → dribblesShort → dribblesCompleted)
          { const d = ps.dribbles ?? ps.dribblesShort ?? ps.dribblesCompleted; if (d != null) totalDrib += d; }
          if (ps.ballRecoveries != null) totalRecov    += ps.ballRecoveries;
          if (ps.ballLosses != null)     totalLosses   += ps.ballLosses;
          if (ps.penaltiesSaved != null) totalPenSaved += ps.penaltiesSaved;
          // ⚽ Ataque — Finalizações
          if (ps.xGNoPenalty != null)    totalXG             += ps.xGNoPenalty;
          if (ps.goalsNoPenalty != null) totalGoalsNoPenalty += ps.goalsNoPenalty;
          if (ps.shotsErradas != null)   totalShotsErradas   += ps.shotsErradas;
          if (ps.shotsBlocked != null)   totalShotsBlocked   += ps.shotsBlocked;
          if (ps.shotTypeHeader != null) totalHeaderGoals    += ps.shotTypeHeader;
          // 🎯 Intermediário — Passes + Posse
          if (ps.expectedAssists != null) totalXA         += ps.expectedAssists;
          if (ps.preAssists != null)      totalPreAssists += ps.preAssists;
          // Cruzamentos + precisão: fallback + emparelhados
          {
            const effCrosses = ps.crossAttempts != null ? ps.crossAttempts :
              (ps.successfulCrosses ?? 0) + (ps.blockedCrosses ?? 0);
            if (effCrosses > 0) {
              totalCrosses += effCrosses;
              if (ps.crossAccuracyPct != null) { crossAccSum += ps.crossAccuracyPct; crossAccCount++; }
            }
          }
          if (ps.possession != null) { possessionSum += ps.possession; possessionCount++; }
          // 🛡️ Defesa
          if (ps.interceptions != null) totalInterceptions += ps.interceptions;
          // Carrinhos + % ganhos: emparelhados
          if (ps.slidingTackles != null && ps.slidingTackles > 0) {
            totalSlidingTackles += ps.slidingTackles;
            if (ps.successfulSlidingTackles != null) totalSuccessfulSlidingTackles += ps.successfulSlidingTackles;
            if (ps.slidingTackleWonPct != null) { slidingTackleWonPctSum += ps.slidingTackleWonPct; slidingTackleWonPctCount++; }
          }
          // Disputas em pé + ganhos + %: emparelhados
          if (ps.standingTackles != null && ps.standingTackles > 0) {
            totalStandingTackles += ps.standingTackles;
            if (ps.standingTacklesWon != null)  totalStandingTacklesWon += ps.standingTacklesWon;
            if (ps.standingTackleWonPct != null) { standingTackleWonSum += ps.standingTackleWonPct; standingTackleWonCount++; }
          }
          if (ps.clearances != null)      totalClearances      += ps.clearances;
          if (ps.defensiveBlocks != null) totalDefensiveBlocks += ps.defensiveBlocks;
          // 🧤 Goleiro
          if (ps.saveRatePct != null)          { saveRateSum += ps.saveRatePct; saveRateCount++; }
          if (ps.goalsConceded != null)        totalGoalsConceded        += ps.goalsConceded;
          if (ps.shotsFaced != null)           totalShotsFaced           += ps.shotsFaced;
          if (ps.shotsOnTargetFaced != null)   totalShotsOnTargetFaced   += ps.shotsOnTargetFaced;
          if (ps.punchSaves != null)           totalPunchSaves           += ps.punchSaves;
          if (ps.rushSaves != null)            totalRushSaves            += ps.rushSaves;
          if (ps.crossesCaught != null)        totalCrossesCaught        += ps.crossesCaught;
          if (ps.penaltyGoalsConceded != null) totalPenaltyGoalsConceded += ps.penaltyGoalsConceded;
          if (ps.punchClearances != null)      totalPunchClearances      += ps.punchClearances;
          // Goleiro — prefer accurateSaves over legacy saves
          const savesVal = ps.accurateSaves ?? ps.saves;
          if (savesVal != null) totalSaves += savesVal;
          // ⚽ Ataque extras
          if (ps.shotsOnTarget != null) totalShotsOnTarget += ps.shotsOnTarget;
          if (ps.freeKickGoals != null) totalFreeKickGoals += ps.freeKickGoals;
          if (ps.shotAssists != null)   totalShotAssists   += ps.shotAssists;
          // 🎯 Passes extras
          if (ps.successfulCrosses != null)           totalSuccessfulCrosses           += ps.successfulCrosses;
          if (ps.passesWithDribbles != null)          totalPassesWithDribbles          += ps.passesWithDribbles;
          if (ps.passesUnderPressure != null)         totalPassesUnderPressure         += ps.passesUnderPressure;
          if (ps.accuratePassesUnderPressure != null) totalAccuratePassesUnderPressure += ps.accuratePassesUnderPressure;
          // 🛡️ Defesa extras
          if (ps.forcedOffsides != null) totalForcedOffsides += ps.forcedOffsides;
          // Disputas de ataque + ganhos + %: emparelhados
          if (ps.attackDuels != null && ps.attackDuels > 0) {
            totalAttackDuels += ps.attackDuels;
            if (ps.attackDuelsWon != null)   totalAttackDuelsWon += ps.attackDuelsWon;
            if (ps.attackDuelWonPct != null) { attackDuelWonPctSum += ps.attackDuelWonPct; attackDuelWonPctCount++; }
          }
          // Disputas de defesa + ganhos + %: emparelhados
          if (ps.defenseDuels != null && ps.defenseDuels > 0) {
            totalDefenseDuels += ps.defenseDuels;
            if (ps.defenseDuelsWon != null)   totalDefenseDuelsWon += ps.defenseDuelsWon;
            if (ps.defenseDuelWonPct != null) { defenseDuelWonPctSum += ps.defenseDuelWonPct; defenseDuelWonPctCount++; }
          }
          // 📋 Geral
          if (ps.foulsCommitted != null) totalFoulsCommitted += ps.foulsCommitted;
          if (ps.foulsSuffered != null)  totalFoulsSuffered  += ps.foulsSuffered;
          if (ps.offsides != null)       totalOffsides       += ps.offsides;
          // Divididas totais + %: emparelhados
          if (ps.dividasTotal != null && ps.dividasTotal > 0) {
            totalDividasTotal += ps.dividasTotal;
            if (ps.dividasTotalWonPct != null) { dividasTotalWonPctSum += ps.dividasTotalWonPct; dividasTotalWonPctCount++; }
          }
          if (ps.cornersWon != null) totalCornersWon += ps.cornersWon;
        }
        const ov = overrides[p.id];
        const effectivePos = ov?.positionOverride ?? p.positionPtBr;
        if (effectivePos === "GOL" && m.starterIds.includes(p.id)) totalGoalsAgainst += m.opponentScore;
      }
      map[p.id] = {
        avgRating: ratingCount > 0 ? ratingSum / ratingCount : null,
        hatTricks, totalPenScored, totalMotm, totalShots,
        shotAccuracy: shotAccCount > 0 ? shotAccSum / shotAccCount : null,
        totalPasses, passAccuracy: passAccCount > 0 ? passAccSum / passAccCount : null,
        totalKeyPasses, totalDribblesCompleted: totalDrib,
        totalBallRecoveries: totalRecov, totalBallLosses: totalLosses,
        totalSaves, totalPenaltiesSaved: totalPenSaved, totalGoalsAgainst,
        // ⚽ Ataque
        totalXG, totalGoalsNoPenalty, totalShotsErradas, totalShotsBlocked, totalHeaderGoals,
        totalShotsOnTarget, totalFreeKickGoals, totalShotAssists,
        // 🎯 Intermediário
        totalXA, totalPreAssists, totalCrosses,
        crossAccuracyAvg: crossAccCount > 0 ? crossAccSum / crossAccCount : null,
        possessionAvg: possessionCount > 0 ? possessionSum / possessionCount : null,
        totalSuccessfulCrosses, totalPassesWithDribbles,
        totalPassesUnderPressure, totalAccuratePassesUnderPressure,
        // 🛡️ Defesa
        totalInterceptions, totalSlidingTackles, totalSuccessfulSlidingTackles,
        slidingTackleWonPctAvg: slidingTackleWonPctCount > 0 ? slidingTackleWonPctSum / slidingTackleWonPctCount : null,
        totalStandingTackles, totalStandingTacklesWon,
        standingTackleWonPctAvg: standingTackleWonCount > 0 ? standingTackleWonSum / standingTackleWonCount : null,
        totalClearances, totalDefensiveBlocks, totalForcedOffsides,
        totalAttackDuels, totalAttackDuelsWon,
        attackDuelWonPctAvg: attackDuelWonPctCount > 0 ? attackDuelWonPctSum / attackDuelWonPctCount : null,
        totalDefenseDuels, totalDefenseDuelsWon,
        defenseDuelWonPctAvg: defenseDuelWonPctCount > 0 ? defenseDuelWonPctSum / defenseDuelWonPctCount : null,
        // 📋 Geral
        totalFoulsCommitted, totalFoulsSuffered, totalOffsides, totalDividasTotal,
        dividasTotalWonPctAvg: dividasTotalWonPctCount > 0 ? dividasTotalWonPctSum / dividasTotalWonPctCount : null,
        totalCornersWon,
        // 🧤 Goleiro
        totalGoalsConceded, saveRateAvg: saveRateCount > 0 ? saveRateSum / saveRateCount : null,
        totalShotsFaced, totalShotsOnTargetFaced,
        totalPunchSaves, totalRushSaves, totalCrossesCaught,
        totalPenaltyGoalsConceded, totalPunchClearances,
      };
    }
    return map;
  }

  const derivedMap = useMemo<Record<number, DerivedStats>>(
    () => computeDerived(allPlayers, matches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allPlayers, matches, overrides]
  );

  const playerGoalEntries = useMemo<Record<number, GoalEntry[]>>(() => {
    const map: Record<number, GoalEntry[]> = {};
    for (const m of matches) {
      for (const p of allPlayers) {
        const ps = m.playerStats?.[p.id];
        if (!ps) continue;
        if (!map[p.id]) map[p.id] = [];
        map[p.id].push(...(ps.goals ?? []));
      }
    }
    return map;
  }, [matches, allPlayers]);

  const rows: Row[] = useMemo(() => {
    return allPlayers
      .filter((p) => {
        const s = activeStats[p.id];
        if (!s) return false;
        return s.goals > 0 || s.assists > 0 || s.matchesAsStarter > 0 || s.matchesAsSubstitute > 0;
      })
      .map((p) => {
        const ov = overrides[p.id];
        return {
          player: p,
          stats: activeStats[p.id],
          derived: derivedMap[p.id] ?? {
            avgRating: null, hatTricks: 0, totalPenScored: 0, totalMotm: 0,
            totalShots: 0, shotAccuracy: null,
            totalPasses: 0, passAccuracy: null,
            totalKeyPasses: 0, totalDribblesCompleted: 0, totalBallRecoveries: 0,
            totalBallLosses: 0, totalSaves: 0, totalPenaltiesSaved: 0, totalGoalsAgainst: 0,
            totalXG: 0, totalGoalsNoPenalty: 0, totalShotsErradas: 0, totalShotsBlocked: 0, totalHeaderGoals: 0,
            totalShotsOnTarget: 0, totalFreeKickGoals: 0, totalShotAssists: 0,
            totalXA: 0, totalPreAssists: 0, totalCrosses: 0, crossAccuracyAvg: null, possessionAvg: null,
            totalSuccessfulCrosses: 0, totalPassesWithDribbles: 0,
            totalPassesUnderPressure: 0, totalAccuratePassesUnderPressure: 0,
            totalInterceptions: 0, totalSlidingTackles: 0, totalSuccessfulSlidingTackles: 0,
            slidingTackleWonPctAvg: null,
            totalStandingTackles: 0, totalStandingTacklesWon: 0, standingTackleWonPctAvg: null,
            totalClearances: 0, totalDefensiveBlocks: 0, totalForcedOffsides: 0,
            totalAttackDuels: 0, totalAttackDuelsWon: 0, attackDuelWonPctAvg: null,
            totalDefenseDuels: 0, totalDefenseDuelsWon: 0, defenseDuelWonPctAvg: null,
            totalFoulsCommitted: 0, totalFoulsSuffered: 0, totalOffsides: 0,
            totalDividasTotal: 0, dividasTotalWonPctAvg: null, totalCornersWon: 0,
            totalGoalsConceded: 0, saveRateAvg: null, totalShotsFaced: 0, totalShotsOnTargetFaced: 0,
            totalPunchSaves: 0, totalRushSaves: 0, totalCrossesCaught: 0,
            totalPenaltyGoalsConceded: 0, totalPunchClearances: 0,
          },
          shirtNumber: ov?.shirtNumber ?? p.number,
          overall: ov?.overall,
          displayPos: ov?.positionOverride ?? p.positionPtBr,
        };
      });
  }, [allPlayers, activeStats, overrides, derivedMap]);

  const visibleRows = useMemo(() => {
    if (filter === "goleiro") return rows.filter((r) => r.displayPos === "GOL");
    return rows;
  }, [rows, filter]);

  const defaultSortByFilter: Record<FilterTab, SortCol> = {
    ataque: "goals",
    intermediario: "passes",
    defesa: "recoveries",
    goleiro: "saves",
  };

  function handleFilterChange(f: FilterTab) {
    setFilter(f);
    setSortCol(defaultSortByFilter[f]);
    setAsc(false);
  }

  const sorted = useMemo(() => {
    const factor = asc ? 1 : -1;
    return [...visibleRows].sort((a, b) => {
      let diff = 0;
      const tA = a.stats.matchesAsStarter + a.stats.matchesAsSubstitute;
      const tB = b.stats.matchesAsStarter + b.stats.matchesAsSubstitute;
      switch (sortCol) {
        case "name":         diff = a.player.name.localeCompare(b.player.name); break;
        case "number":       diff = (a.shirtNumber ?? 99) - (b.shirtNumber ?? 99); break;
        case "pos":          diff = a.displayPos.localeCompare(b.displayPos); break;
        case "total":        diff = tA - tB; break;
        case "starter":      diff = a.stats.matchesAsStarter - b.stats.matchesAsStarter; break;
        case "rating":       diff = (a.derived.avgRating ?? 0) - (b.derived.avgRating ?? 0); break;
        case "motm":         diff = a.derived.totalMotm - b.derived.totalMotm; break;
        case "goals":        diff = a.stats.goals - b.stats.goals; break;
        case "assists":      diff = a.stats.assists - b.stats.assists; break;
        case "ga":           diff = (a.stats.goals + a.stats.assists) - (b.stats.goals + b.stats.assists); break;
        case "hat":          diff = a.derived.hatTricks - b.derived.hatTricks; break;
        case "penScored":    diff = a.derived.totalPenScored - b.derived.totalPenScored; break;
        case "penMissed":    diff = a.stats.totalMissedPenalties - b.stats.totalMissedPenalties; break;
        // ⚽ Ataque
        case "shots":          diff = a.derived.totalShots - b.derived.totalShots; break;
        case "shotAcc":        diff = (a.derived.shotAccuracy ?? 0) - (b.derived.shotAccuracy ?? 0); break;
        case "xg":             diff = a.derived.totalXG - b.derived.totalXG; break;
        case "goalsNoPen":     diff = a.derived.totalGoalsNoPenalty - b.derived.totalGoalsNoPenalty; break;
        case "shotsErradas":   diff = a.derived.totalShotsErradas - b.derived.totalShotsErradas; break;
        case "shotsBlocked":   diff = a.derived.totalShotsBlocked - b.derived.totalShotsBlocked; break;
        case "headers":        diff = a.derived.totalHeaderGoals - b.derived.totalHeaderGoals; break;
        case "shotsOnTarget":  diff = a.derived.totalShotsOnTarget - b.derived.totalShotsOnTarget; break;
        case "freeKickGoals":  diff = a.derived.totalFreeKickGoals - b.derived.totalFreeKickGoals; break;
        case "shotAssists":    diff = a.derived.totalShotAssists - b.derived.totalShotAssists; break;
        // 🎯 Intermediário
        case "passes":         diff = a.derived.totalPasses - b.derived.totalPasses; break;
        case "passAcc":        diff = (a.derived.passAccuracy ?? 0) - (b.derived.passAccuracy ?? 0); break;
        case "keyPasses":      diff = a.derived.totalKeyPasses - b.derived.totalKeyPasses; break;
        case "dribbles":       diff = a.derived.totalDribblesCompleted - b.derived.totalDribblesCompleted; break;
        case "xa":             diff = a.derived.totalXA - b.derived.totalXA; break;
        case "preAssists":     diff = a.derived.totalPreAssists - b.derived.totalPreAssists; break;
        case "crosses":        diff = a.derived.totalCrosses - b.derived.totalCrosses; break;
        case "crossAcc":       diff = (a.derived.crossAccuracyAvg ?? 0) - (b.derived.crossAccuracyAvg ?? 0); break;
        case "possession":     diff = (a.derived.possessionAvg ?? 0) - (b.derived.possessionAvg ?? 0); break;
        case "successfulCrosses":           diff = a.derived.totalSuccessfulCrosses - b.derived.totalSuccessfulCrosses; break;
        case "passesWithDribbles":          diff = a.derived.totalPassesWithDribbles - b.derived.totalPassesWithDribbles; break;
        case "passesUnderPressure":         diff = a.derived.totalPassesUnderPressure - b.derived.totalPassesUnderPressure; break;
        case "accuratePassesUnderPressure": diff = a.derived.totalAccuratePassesUnderPressure - b.derived.totalAccuratePassesUnderPressure; break;
        // 🛡️ Defesa
        case "recoveries":           diff = a.derived.totalBallRecoveries - b.derived.totalBallRecoveries; break;
        case "losses":               diff = a.derived.totalBallLosses - b.derived.totalBallLosses; break;
        case "yellow":               diff = a.stats.yellowCards - b.stats.yellowCards; break;
        case "red":                  diff = a.stats.redCards - b.stats.redCards; break;
        case "foulsCommitted":       diff = a.derived.totalFoulsCommitted - b.derived.totalFoulsCommitted; break;
        case "foulsSuffered":        diff = a.derived.totalFoulsSuffered - b.derived.totalFoulsSuffered; break;
        case "offsides":             diff = a.derived.totalOffsides - b.derived.totalOffsides; break;
        case "dividasTotal":         diff = a.derived.totalDividasTotal - b.derived.totalDividasTotal; break;
        case "dividasTotalWonPct":   diff = (a.derived.dividasTotalWonPctAvg ?? 0) - (b.derived.dividasTotalWonPctAvg ?? 0); break;
        case "cornersWon":           diff = a.derived.totalCornersWon - b.derived.totalCornersWon; break;
        case "interceptions":        diff = a.derived.totalInterceptions - b.derived.totalInterceptions; break;
        case "slidingTackles":       diff = a.derived.totalSlidingTackles - b.derived.totalSlidingTackles; break;
        case "slidingTackleWon":     diff = a.derived.totalSuccessfulSlidingTackles - b.derived.totalSuccessfulSlidingTackles; break;
        case "slidingTackleWonPct":  diff = (a.derived.slidingTackleWonPctAvg ?? 0) - (b.derived.slidingTackleWonPctAvg ?? 0); break;
        case "standingTackles":      diff = a.derived.totalStandingTackles - b.derived.totalStandingTackles; break;
        case "standingTacklesWon":   diff = a.derived.totalStandingTacklesWon - b.derived.totalStandingTacklesWon; break;
        case "standingTackleWonPct": diff = (a.derived.standingTackleWonPctAvg ?? 0) - (b.derived.standingTackleWonPctAvg ?? 0); break;
        case "clearances":           diff = a.derived.totalClearances - b.derived.totalClearances; break;
        case "blocks":               diff = a.derived.totalDefensiveBlocks - b.derived.totalDefensiveBlocks; break;
        case "forcedOffsides":       diff = a.derived.totalForcedOffsides - b.derived.totalForcedOffsides; break;
        case "attackDuels":          diff = a.derived.totalAttackDuels - b.derived.totalAttackDuels; break;
        case "attackDuelsWon":       diff = a.derived.totalAttackDuelsWon - b.derived.totalAttackDuelsWon; break;
        case "attackDuelWonPct":     diff = (a.derived.attackDuelWonPctAvg ?? 0) - (b.derived.attackDuelWonPctAvg ?? 0); break;
        case "defenseDuels":         diff = a.derived.totalDefenseDuels - b.derived.totalDefenseDuels; break;
        case "defenseDuelsWon":      diff = a.derived.totalDefenseDuelsWon - b.derived.totalDefenseDuelsWon; break;
        case "defenseDuelWonPct":    diff = (a.derived.defenseDuelWonPctAvg ?? 0) - (b.derived.defenseDuelWonPctAvg ?? 0); break;
        // 🧤 Goleiro
        case "saves":                diff = a.derived.totalSaves - b.derived.totalSaves; break;
        case "goalsAgainst":         diff = a.derived.totalGoalsAgainst - b.derived.totalGoalsAgainst; break;
        case "penSaved":             diff = a.derived.totalPenaltiesSaved - b.derived.totalPenaltiesSaved; break;
        case "saveRate":             diff = (a.derived.saveRateAvg ?? 0) - (b.derived.saveRateAvg ?? 0); break;
        case "goalsConcededRC":      diff = a.derived.totalGoalsConceded - b.derived.totalGoalsConceded; break;
        case "shotsFaced":           diff = a.derived.totalShotsFaced - b.derived.totalShotsFaced; break;
        case "shotsOnTargetFaced":   diff = a.derived.totalShotsOnTargetFaced - b.derived.totalShotsOnTargetFaced; break;
        case "punchSaves":           diff = a.derived.totalPunchSaves - b.derived.totalPunchSaves; break;
        case "rushSaves":            diff = a.derived.totalRushSaves - b.derived.totalRushSaves; break;
        case "crossesCaught":        diff = a.derived.totalCrossesCaught - b.derived.totalCrossesCaught; break;
        case "penaltyGoalsConceded": diff = a.derived.totalPenaltyGoalsConceded - b.derived.totalPenaltyGoalsConceded; break;
        case "punchClearances":      diff = a.derived.totalPunchClearances - b.derived.totalPunchClearances; break;
        case "overall":              diff = (a.overall ?? 0) - (b.overall ?? 0); break;
      }
      return diff * factor;
    });
  }, [visibleRows, sortCol, asc]);

  function handleSort(col: SortCol) {
    if (sortCol === col) setAsc((v) => !v);
    else { setSortCol(col); setAsc(false); }
  }

  const hasData = rows.length > 0;

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <span className="text-5xl">📋</span>
        <p className="text-white/40 text-sm">{t.noPlayerStats}</p>
      </div>
    );
  }

  const th = { sortCol, asc, onSort: handleSort };
  const THEAD_BG = { background: "rgba(var(--club-primary-rgb), 0.08)", borderBottom: "1px solid rgba(255,255,255,0.07)" };

  const ALWAYS_HEADER = (
    <>
      <Th label="#"       col="number"  {...th} title={t.legendShirtNo} />
      <Th label={t.playerHeader} col="name" {...th} left />
      <Th label="Pos"     col="pos"     {...th} />
      <Th label={t.siglaMatches}       col="total"   {...th} title={t.legendGames} />
      <Th label="S11"     col="starter" {...th} title={t.legendStarter} />
      <Th label={t.siglaRating} col="rating" {...th} title={t.legendRating} />
      <Th label="MOTM"    col="motm"    {...th} title={t.legendMOTM} accent="#fbbf24" />
    </>
  );

  const currentFilterLabel = FILTER_TABS.find((f) => f.id === filter)?.label ?? "";

  return (
    <div className="w-full pb-6 pt-1">
      <div className="flex items-center gap-1.5 pb-3 flex-wrap">
        {FILTER_TABS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              onClick={() => handleFilterChange(f.id)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold transition-all duration-200"
              style={{
                background: active ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
                color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                border: active
                  ? "1px solid rgba(var(--club-primary-rgb),0.25)"
                  : "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <span>{f.icon}</span>
              <span>{f.label}</span>
            </button>
          );
        })}

        {competitions.length > 0 && (
          <select
            value={competitionFilter}
            onChange={e => setCompetitionFilter(e.target.value)}
            className="ml-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold focus:outline-none transition-all duration-200"
            style={{
              background: competitionFilter ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
              color: competitionFilter ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
              border: competitionFilter
                ? "1px solid rgba(var(--club-primary-rgb),0.25)"
                : "1px solid rgba(255,255,255,0.07)",
              colorScheme: "dark",
            }}
          >
            <option value="">🏆 {t.allCompetitions}</option>
            {competitions.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}

        <button
          onClick={() => setStatMode((m) => m === "basicas" ? "completas" : "basicas")}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-200"
          title={full ? t.fullToggleTitleOn : t.fullToggleTitleOff}
          style={{
            background: full ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
            color: full ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
            border: full ? "1px solid rgba(var(--club-primary-rgb),0.25)" : "1px solid rgba(255,255,255,0.07)",
          }}
        >
          <span>{full ? "📊" : "📋"}</span>
          <span>{full ? t.fullToggleOn : t.fullToggleOff}</span>
        </button>

        <div className="relative">
          <button
            ref={legendBtnRef}
            onClick={() => {
              if (!showLegend && legendBtnRef.current) {
                const rect = legendBtnRef.current.getBoundingClientRect();
                const vw = window.innerWidth;
                const vh = window.innerHeight;
                const boxW = 270;
                const spaceBelow = vh - rect.bottom - 16;
                const spaceAbove = rect.top - 16;
                const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
                const maxH = Math.max(Math.min(openUp ? spaceAbove : spaceBelow, 500), 180);
                setLegendStyle({
                  ...(openUp ? { bottom: vh - rect.top + 8 } : { top: rect.bottom + 8 }),
                  left: Math.max(8, Math.min(rect.left, vw - boxW - 8)),
                  maxHeight: maxH,
                });
              }
              setShowLegend((v) => !v);
            }}
            title={t.legendTitle}
            className="flex items-center justify-center w-6 h-6 rounded-md transition-all duration-200"
            style={{
              background: showLegend ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.05)",
              border: showLegend ? "1px solid rgba(var(--club-primary-rgb),0.3)" : "1px solid rgba(255,255,255,0.08)",
              color: showLegend ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
            }}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </button>

          {showLegend && (
            <div
              ref={legendRef}
              className="z-50 rounded-xl shadow-2xl py-3 px-4 overflow-y-auto"
              style={{
                position: "fixed",
                minWidth: 230,
                maxWidth: "min(280px, calc(100vw - 16px))",
                background: "#141024",
                border: "1px solid rgba(255,255,255,0.1)",
                scrollbarWidth: "thin",
                scrollbarColor: "rgba(255,255,255,0.15) transparent",
                WebkitOverflowScrolling: "touch",
                ...legendStyle,
              } as React.CSSProperties}
            >
              <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest mb-2">
                {t.legendSiglas} {currentFilterLabel}
              </p>
              <div className="space-y-1">
                {LEGEND_COMMON.map(({ sigla, desc }) => (
                  <div key={sigla} className="flex items-baseline gap-2">
                    <span
                      className="text-[11px] font-bold tabular-nums flex-shrink-0 w-10 text-right"
                      style={{ color: "rgba(var(--club-primary-rgb),0.8)" }}
                    >
                      {sigla}
                    </span>
                    <span className="text-white/50 text-[11px]">{desc}</span>
                  </div>
                ))}
              </div>
              <div className="my-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }} />
              <div className="space-y-1">
                {LEGEND_BY_TAB[filter].map(({ sigla, desc }) => (
                  <div key={sigla} className="flex items-baseline gap-2">
                    <span
                      className="text-[11px] font-bold tabular-nums flex-shrink-0 w-10 text-right"
                      style={{ color: "rgba(var(--club-primary-rgb),0.8)" }}
                    >
                      {sigla}
                    </span>
                    <span className="text-white/50 text-[11px]">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {filter === "goleiro" && visibleRows.length === 0 && (
          <span className="text-white/25 text-xs ml-2">{t.noGKData}</span>
        )}
      </div>

      {visibleRows.length === 0 && filter === "goleiro" ? null : (
        <table className="w-full border-collapse text-sm min-w-[700px]">
          <thead>
            {filter === "ataque" && (
              <tr style={THEAD_BG}>
                {ALWAYS_HEADER}
                <Th label="G"    col="goals"    {...th} title={t.legendGoals}    accent="#34d399" />
                <Th label="A"    col="assists"  {...th} title={t.legendAssists}  accent="#60a5fa" />
                <Th label="G+A"  col="ga"       {...th} title={t.legendGA}       accent="#a78bfa" />
                <Th label="Hat"  col="hat"      {...th} title={t.legendHat}      accent="#fbbf24" />
                <Th label={t.siglaPenScored} col="penScored" {...th} title={t.legendPenScored} accent="#34d399" />
                <Th label={t.siglaPenMissed} col="penMissed" {...th} title={t.legendPenMissed} accent="#f87171" />
                <Th label={t.siglaShots}  col="shots"   {...th} title={t.legendShots} />
                <Th label={t.siglaShotAcc} col="shotAcc" {...th} title={t.legendShotAcc} accent="#fb923c" />
                {full && <Th label={t.abXG}   col="xg"          {...th} title={t.fsXG}  accent="#a3e635" />}
                {full && <Th label={t.abGoalsNoPen}  col="goalsNoPen"  {...th} title={t.fsGoalsNoPen}           accent="#34d399" />}
                {full && <Th label={t.abHeaders}  col="headers"      {...th} title={t.fsHeaders}                  accent="#818cf8" />}
                {full && <Th label={t.abOffTarget}  col="shotsErradas" {...th} title={t.fsOffTarget}       accent="#f87171" />}
                {full && <Th label={t.abBlocked} col="shotsBlocked"  {...th} title={t.fsBlocked}    accent="#fb923c" />}
                {full && <Th label={t.abOnTarget} col="shotsOnTarget" {...th} title={t.fsOnTarget} accent="#34d399" />}
                {full && <Th label={t.abFoulsWon} col="foulsSuffered" {...th} title={t.fsFoulsWon}               accent="#60a5fa" />}
                {full && <Th label={t.abOffsides}  col="offsides"      {...th} title={t.fsOffsides}                  accent="#f87171" />}
                <Th label="OVR"  col="overall"  {...th} title={t.legendOVR} />
              </tr>
            )}
            {filter === "intermediario" && (
              <tr style={THEAD_BG}>
                {ALWAYS_HEADER}
                <Th label="A"      col="assists"   {...th} title={t.legendAssists}  accent="#60a5fa" />
                <Th label="Passes" col="passes"    {...th} title={t.legendPasses} />
                <Th label="Prec%"  col="passAcc"   {...th} title={t.legendPassAcc} />
                <Th label="PC"     col="keyPasses" {...th} title={t.legendKeyPasses} accent="#a3e635" />
                <Th label="Drib"   col="dribbles"  {...th} title={t.legendDribbles} accent="#fbbf24" />
                {full && <Th label={t.abXA}    col="xa"         {...th} title={t.fsXA}  accent="#818cf8" />}
                {full && <Th label={t.abPreAssists}   col="preAssists" {...th} title={t.fsPreAssists}             accent="#a78bfa" />}
                {full && <Th label={t.abCrosses}   col="crosses"    {...th} title={t.fsCrosses}         />}
                {full && <Th label={t.abCrossAcc}  col="crossAcc"   {...th} title={t.fsCrossAcc}      accent="#a3e635" />}
                {full && <Th label={t.abPossession} col="possession"        {...th} title={t.fsPossession}      accent="#60a5fa" />}
                {full && <Th label={t.abCrossesOk}  col="successfulCrosses" {...th} title={t.fsCrossesOk}           accent="#34d399" />}
                {full && <Th label={t.abFoulsWon}  col="foulsSuffered"     {...th} title={t.fsFoulsWon}               accent="#60a5fa" />}
                <Th label="OVR"    col="overall"   {...th} title={t.legendOVR} />
              </tr>
            )}
            {filter === "defesa" && (
              <tr style={THEAD_BG}>
                {ALWAYS_HEADER}
                <Th label="Rec"  col="recoveries"        {...th} title={t.legendRecoveries}               accent="#34d399" />
                <Th label="Per"  col="losses"            {...th} title={t.legendLosses}                   accent="#f87171" />
                <Th label="CA"   col="yellow"            {...th} title={t.legendYellow}                   accent="#fbbf24" />
                <Th label="CV"   col="red"               {...th} title={t.legendRed}                      accent="#f87171" />
                {full && <Th label={t.abDuels}  col="dividasTotal"         {...th} title={t.fsDuels}       accent="#60a5fa" />}
                {full && <Th label={t.abDuelsPct} col="dividasTotalWonPct"   {...th} title={t.fsDuelsPct}       accent="#a3e635" />}
                {full && <Th label={t.abInterceptions}  col="interceptions"        {...th} title={t.fsInterceptions}                    accent="#60a5fa" />}
                {full && <Th label={t.abSliding}  col="slidingTackles"       {...th} title={t.fsSliding}         accent="#a78bfa" />}
                {full && <Th label={t.abSlidingPct} col="slidingTackleWonPct"  {...th} title={t.fsSlidingPct}      accent="#34d399" />}
                {full && <Th label={t.abStanding}  col="standingTackles"      {...th} title={t.fsStanding}           />}
                {full && <Th label={t.abStandingPct} col="standingTackleWonPct" {...th} title={t.fsStandingPct}        accent="#a3e635" />}
                {full && <Th label={t.abBlocks} col="blocks"               {...th} title={t.fsBlocks}              accent="#818cf8" />}
                {full && <Th label={t.abClearances} col="clearances"           {...th} title={t.fsClearances}             accent="#fb923c" />}
                {full && <Th label={t.abForcedOffsides} col="forcedOffsides"       {...th} title={t.fsForcedOffsides}           accent="#f87171" />}
                {full && <Th label={t.abFoulsCommitted} col="foulsCommitted"       {...th} title={t.fsFoulsCommitted}                  accent="#fbbf24" />}
                {full && <Th label={t.abFoulsWon} col="foulsSuffered"        {...th} title={t.fsFoulsWon}                   accent="#60a5fa" />}
                {full && <Th label={t.abAttDuelPct}  col="attackDuelWonPct"     {...th} title={t.fsAttDuelPct}    accent="#fb923c" />}
                {full && <Th label={t.abDefDuelPct}  col="defenseDuelWonPct"    {...th} title={t.fsDefDuelPct}    accent="#60a5fa" />}
                <Th label="OVR"  col="overall"           {...th} title={t.legendOVR} />
              </tr>
            )}
            {filter === "goleiro" && (
              <tr style={THEAD_BG}>
                {ALWAYS_HEADER}
                <Th label="Def"           col="saves"       {...th} title={t.legendSaves}   accent="#34d399" />
                <Th label="GS"            col="goalsAgainst" {...th} title={t.legendGA2}    accent="#f87171" />
                <Th label={t.siglaPenSaved} col="penSaved"  {...th} title={t.legendPenSaved} accent="#60a5fa" />
                {full && <Th label={t.abShotsFaced}   col="shotsFaced"          {...th} title={t.fsShotsFaced}          />}
                {full && <Th label={t.abShotsOnTargetFaced}  col="shotsOnTargetFaced"  {...th} title={t.fsShotsOnTargetFaced}      accent="#f87171" />}
                {full && <Th label={t.abSavePct}  col="saveRate"            {...th} title={t.fsSavePct}            accent="#a3e635" />}
                {full && <Th label={t.abPunchSaves}  col="punchSaves"          {...th} title={t.fsPunchSaves}               accent="#818cf8" />}
                {full && <Th label={t.abRushSaves}  col="rushSaves"           {...th} title={t.fsRushSaves}       accent="#a78bfa" />}
                {full && <Th label={t.abCatches}  col="crossesCaught"       {...th} title={t.fsCatches}            accent="#60a5fa" />}
                {full && <Th label={t.abPenConceded} col="penaltyGoalsConceded" {...th} title={t.fsPenConceded}      accent="#f87171" />}
                <Th label="OVR"           col="overall"             {...th} title={t.legendOVR} />
              </tr>
            )}
          </thead>
          <tbody>
            {sorted.map(({ player, stats, derived, shirtNumber, overall, displayPos }, i) => {
              const posStyle = POS_STYLE[displayPos] ?? { bg: "rgba(148,163,184,0.12)", color: "#94a3b8" };
              const totalGames = stats.matchesAsStarter + stats.matchesAsSubstitute;
              const ga = stats.goals + stats.assists;
              const isLoaned = loanedPlayerIds?.has(player.id) ?? false;
              const isFormer = !isLoaned && (formerPlayerIds?.has(player.id) ?? false);

              const rowBg = i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)";

              const AlwaysCells = (
                <>
                  <td className="px-3 py-2.5 text-center">
                    <span className="text-white/40 text-xs tabular-nums font-medium">{shirtNumber ?? "—"}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <PlayerPhoto src={overrides[player.id]?.photoOverride ?? player.photo} name={player.name} />
                      <div className="flex flex-col gap-0.5 min-w-0">
                        {onPlayerProfile ? (
                          <button
                            onClick={() => onPlayerProfile(player)}
                            className={`font-medium text-xs truncate max-w-[130px] text-left hover:underline transition-opacity ${isFormer ? "text-white/45" : isLoaned ? "text-white/60" : "text-white/80"}`}
                          >
                            {player.name}
                            {criaSet.has(player.id) && (
                              <span title={criaTooltips.get(player.id) ?? BASE_I18N[lang].criaBadge} aria-label={BASE_I18N[lang].criaBadge} className="text-[10px] leading-none ml-1" style={{ color: "#86efac" }}>🌱</span>
                            )}
                          </button>
                        ) : (
                          <span className={`font-medium text-xs truncate max-w-[130px] ${isFormer ? "text-white/45" : isLoaned ? "text-white/60" : "text-white/80"}`}>
                            {player.name}
                            {criaSet.has(player.id) && (
                              <span title={criaTooltips.get(player.id) ?? BASE_I18N[lang].criaBadge} aria-label={BASE_I18N[lang].criaBadge} className="text-[10px] leading-none ml-1" style={{ color: "#86efac" }}>🌱</span>
                            )}
                          </span>
                        )}
                        {(trophyCounts?.[player.id] ?? 0) > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md w-fit"
                            style={{ background: "rgba(251,191,36,0.15)", color: "#fbbf24" }}
                            title={`${trophyCounts![player.id]} título${trophyCounts![player.id] > 1 ? "s" : ""} pelo clube`}
                          >
                            🏆 {trophyCounts![player.id]}x
                          </span>
                        )}
                        {isLoaned && (
                          <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: "rgba(96,165,250,0.75)" }}>{t.loanedBadge}</span>
                        )}
                        {isFormer && (
                          <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: "rgba(251,146,60,0.6)" }}>{t.leftSquadBadge}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: posStyle.bg, color: posStyle.color }}>
                      {POSITION_DISPLAY[lang][displayPos] ?? displayPos}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-center text-white/70 text-xs tabular-nums">{totalGames}</td>
                  <td className="px-2 py-2.5 text-center text-white/50 text-xs tabular-nums">{stats.matchesAsStarter}</td>
                  <td className="px-2 py-2.5 text-center"><RatingCell value={derived.avgRating} /></td>
                  <td className="px-2 py-2.5 text-center">
                    {derived.totalMotm > 0
                      ? <span className="font-bold tabular-nums text-xs" style={{ color: "#fbbf24" }}>⭐ {derived.totalMotm}</span>
                      : <span className="text-white/20">—</span>}
                  </td>
                </>
              );

              return (
                <tr
                  key={player.id}
                  style={{ borderBottom: "1px solid rgba(255,255,255,0.04)", background: rowBg, opacity: isFormer ? 0.6 : 1 }}
                >
                  {filter === "ataque" && (
                    <>
                      {AlwaysCells}
                      <td
                        className="px-2 py-2.5 text-center"
                        onClick={stats.goals > 0 ? (e) => { e.stopPropagation(); setGoalBreakdown({ goals: playerGoalEntries[player.id] ?? [], playerName: player.name }); } : undefined}
                        style={stats.goals > 0 ? { cursor: "pointer" } : undefined}
                        title={stats.goals > 0 ? "Ver detalhes dos gols" : undefined}
                      >
                        <NumCell value={stats.goals} accent="#34d399" />
                      </td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={stats.assists} accent="#60a5fa" /></td>
                      <td className="px-2 py-2.5 text-center">
                        {ga > 0 ? <span className="font-bold tabular-nums text-xs" style={{ color: "#a78bfa" }}>{ga}</span> : <Dash />}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        {derived.hatTricks > 0 ? <span className="font-bold tabular-nums text-xs" style={{ color: "#fbbf24" }}>🎩 {derived.hatTricks}</span> : <Dash />}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        {derived.totalPenScored > 0 ? <span className="font-semibold tabular-nums text-xs" style={{ color: "#34d399" }}>{derived.totalPenScored}</span> : <Dash />}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        {stats.totalMissedPenalties > 0 ? <span className="font-semibold tabular-nums text-xs" style={{ color: "#f87171" }}>{stats.totalMissedPenalties}</span> : <Dash />}
                      </td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShots} /></td>
                      <td className="px-2 py-2.5 text-center">
                        {derived.shotAccuracy != null
                          ? <span className="tabular-nums text-xs font-semibold" style={{ color: derived.shotAccuracy >= 50 ? "#34d399" : derived.shotAccuracy >= 35 ? "#fb923c" : "#f87171" }}>{derived.shotAccuracy.toFixed(0)}%</span>
                          : <Dash />}
                      </td>
                      {full && <td className="px-2 py-2.5 text-center">{derived.totalXG > 0 ? <span className="tabular-nums text-xs font-semibold" style={{ color: "#a3e635" }}>{derived.totalXG.toFixed(1)}</span> : <Dash />}</td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalGoalsNoPenalty} accent="#34d399" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalHeaderGoals} accent="#818cf8" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShotsErradas} accent="#f87171" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShotsBlocked}  accent="#fb923c" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShotsOnTarget} accent="#34d399" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalFoulsSuffered} accent="#60a5fa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalOffsides}      accent="#f87171" /></td>}
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {overall != null ? <span className="font-bold" style={{ color: overall >= 80 ? "#34d399" : overall >= 70 ? "#fbbf24" : "#94a3b8" }}>{overall}</span> : <Dash />}
                      </td>
                    </>
                  )}
                  {filter === "intermediario" && (
                    <>
                      {AlwaysCells}
                      <td className="px-2 py-2.5 text-center"><NumCell value={stats.assists} accent="#60a5fa" /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalPasses} /></td>
                      <td className="px-2 py-2.5 text-center"><PctCell value={derived.passAccuracy} /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalKeyPasses} accent="#a3e635" /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalDribblesCompleted} accent="#fbbf24" /></td>
                      {full && <td className="px-2 py-2.5 text-center">{derived.totalXA > 0 ? <span className="tabular-nums text-xs font-semibold" style={{ color: "#818cf8" }}>{derived.totalXA.toFixed(1)}</span> : <Dash />}</td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalPreAssists} accent="#a78bfa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalCrosses} /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.crossAccuracyAvg} /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.possessionAvg} /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalSuccessfulCrosses} accent="#34d399" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalFoulsSuffered}     accent="#60a5fa" /></td>}
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {overall != null ? <span className="font-bold" style={{ color: overall >= 80 ? "#34d399" : overall >= 70 ? "#fbbf24" : "#94a3b8" }}>{overall}</span> : <Dash />}
                      </td>
                    </>
                  )}
                  {filter === "defesa" && (
                    <>
                      {AlwaysCells}
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalBallRecoveries} accent="#34d399" /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalBallLosses}     accent="#f87171" /></td>
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {stats.yellowCards > 0 ? (
                          <span className="inline-flex items-center gap-1 justify-center" style={{ color: "#fbbf24" }}>
                            <span className="inline-block w-2.5 h-3.5 rounded-sm" style={{ background: "#fbbf24" }} />
                            {stats.yellowCards}
                          </span>
                        ) : <Dash />}
                      </td>
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {stats.redCards > 0 ? (
                          <span className="inline-flex items-center gap-1 justify-center" style={{ color: "#f87171" }}>
                            <span className="inline-block w-2.5 h-3.5 rounded-sm" style={{ background: "#f87171" }} />
                            {stats.redCards}
                          </span>
                        ) : <Dash />}
                      </td>
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalDividasTotal}      accent="#60a5fa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.dividasTotalWonPctAvg}  /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalInterceptions}     accent="#60a5fa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalSlidingTackles}    accent="#a78bfa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.slidingTackleWonPctAvg} /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalStandingTackles}   /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.standingTackleWonPctAvg}/></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalDefensiveBlocks}   accent="#818cf8" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalClearances}        accent="#fb923c" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalForcedOffsides}    accent="#f87171" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalFoulsCommitted}    accent="#fbbf24" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalFoulsSuffered}     accent="#60a5fa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.attackDuelWonPctAvg}    /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><PctCell value={derived.defenseDuelWonPctAvg}   /></td>}
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {overall != null ? <span className="font-bold" style={{ color: overall >= 80 ? "#34d399" : overall >= 70 ? "#fbbf24" : "#94a3b8" }}>{overall}</span> : <Dash />}
                      </td>
                    </>
                  )}
                  {filter === "goleiro" && (
                    <>
                      {AlwaysCells}
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalSaves} accent="#34d399" /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalGoalsAgainst} accent="#f87171" /></td>
                      <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalPenaltiesSaved} accent="#60a5fa" /></td>
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShotsFaced}           /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalShotsOnTargetFaced}    accent="#f87171" /></td>}
                      {full && <td className="px-2 py-2.5 text-center">{derived.saveRateAvg != null ? <PctCell value={derived.saveRateAvg} /> : <Dash />}</td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalPunchSaves}            accent="#818cf8" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalRushSaves}             accent="#a78bfa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalCrossesCaught}         accent="#60a5fa" /></td>}
                      {full && <td className="px-2 py-2.5 text-center"><NumCell value={derived.totalPenaltyGoalsConceded}  accent="#f87171" /></td>}
                      <td className="px-2 py-2.5 text-center text-xs tabular-nums">
                        {overall != null ? <span className="font-bold" style={{ color: overall >= 80 ? "#34d399" : overall >= 70 ? "#fbbf24" : "#94a3b8" }}>{overall}</span> : <Dash />}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {goalBreakdown && (
        <GoalBreakdownModal
          goals={goalBreakdown.goals}
          playerName={goalBreakdown.playerName}
          onClose={() => setGoalBreakdown(null)}
        />
      )}
    </div>
  );
}
