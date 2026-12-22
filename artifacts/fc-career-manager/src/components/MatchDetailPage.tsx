import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useOpponentColor } from "@/lib/opponentColor";
import { resolveOpponentLogo } from "@/lib/clubLogoResolver";
import { createPortal } from "react-dom";
import type { MatchRecord, PlayerMatchStats, GoalEntry } from "@/types/match";
import { getMatchResult, getMatchResultFull, RESULT_STYLE, LOCATION_ICONS, GOAL_TYPE_ICONS } from "@/types/match";
import { PARTIDAS, getLocationLabel, getGoalTypeLabel, getResultPill, matchDateLocale } from "@/lib/i18n";
import { useLang } from "@/hooks/useLang";
import { getAllMatchesForCareer, getMatchesWithDrafts, updateMatch, deleteMatch } from "@/lib/matchStorage";
import { getEffectiveToken } from "@/lib/authToken";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { PT_BR_TO_POSITION, getAllCachedPlayers } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { setCustomTeamLogo } from "@/lib/customTeamLogos";
import { getClubColors } from "@/lib/clubColors";
import { FootballPitch, pickBestEleven } from "./FootballPitch";
import { DEFAULT_FORMATION, isFormationKey } from "@/lib/formations";
import { RegistrarPartidaModal } from "./RegistrarPartidaModal";
import { isRival } from "@/lib/rivalsStorage";
import { getPosts } from "@/lib/noticiaStorage";
import type { NewsPost } from "@/types/noticias";
import { MatchGallery } from "./MatchGallery";
import { useIsPes } from "@/hooks/useCareerGame";
import { PesLineupsPanel } from "@/components/PesLineupsPanel";
import { pesFormationFor } from "@/lib/pesFormation";
import { PES_FIELDS, PES_GROUPS, PES_GROUP_LABEL, formatPes, pesLabel, type PesGroup } from "@/lib/pesStats";
import { ratingTier } from "@/lib/ratingScale";

/**
 * Photos are keyed by api-sports player id, so any positive id has a derivable
 * CDN URL even when the stored/snapshot photo is empty. Used as a last resort so
 * starters in old matches don't fall back to a bare jersey number just because
 * the snapshot captured an empty photo (or the player was later sold). If the
 * player genuinely has no CDN image, the <img onError> still falls back to the
 * number/initials, so this is strictly an improvement.
 */
function derivePhotoFromId(id: number): string {
  return id > 0 ? proxyImageUrl(`https://media.api-sports.io/football/players/${id}.png`) : "";
}


function ratingColor(r: number): string {
  r = ratingTier(r);
  if (r > 8.5) return "#60a5fa";
  if (r >= 7.6) return "#34d399";
  if (r >= 6.5) return "#fbbf24";
  return "#f87171";
}

function ratingBg(r: number): string {
  r = ratingTier(r);
  if (r > 8.5) return "rgba(96,165,250,0.18)";
  if (r >= 7.6) return "rgba(52,211,153,0.18)";
  if (r >= 6.5) return "rgba(251,191,36,0.18)";
  return "rgba(248,113,113,0.18)";
}

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? (parts.at(-1) ?? name) : name;
}

function hexToRgb(hex: string): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `${r},${g},${b}`;
}

function calcMinutes(
  playerId: number,
  stats: PlayerMatchStats,
  match: MatchRecord,
): number {
  if (!stats.startedOnBench) {
    return stats.substituted && stats.substitutedAtMinute != null
      ? stats.substitutedAtMinute
      : 90;
  }
  for (const sid of match.starterIds) {
    const s = match.playerStats[sid];
    if (s && s.substitutedInPlayerId === playerId && s.substitutedAtMinute != null) {
      return 90 - s.substitutedAtMinute;
    }
  }
  return 0;
}

function PlayerPhoto({
  photo,
  name,
  size,
  borderColor,
}: {
  photo: string;
  name: string;
  size: number;
  borderColor: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  if (!photo || failed) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          border: `2.5px solid ${borderColor}`,
          background: "rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: size * 0.28,
          fontWeight: 900,
          color: "rgba(255,255,255,0.6)",
          flexShrink: 0,
        }}
      >
        {initials}
      </div>
    );
  }
  return (
    <img
      src={photo}
      alt={name}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        border: `2.5px solid ${borderColor}`,
        objectFit: "cover",
        flexShrink: 0,
      }}
      onError={() => setFailed(true)}
    />
  );
}


function StatRow({ label, leftVal, rightVal, leftHigher }: {
  label: string;
  leftVal: string | number;
  rightVal: string | number;
  leftHigher?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="text-sm font-bold tabular-nums w-10 text-right"
        style={{ color: leftHigher === true ? "white" : leftHigher === false ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.7)" }}
      >
        {leftVal}
      </span>
      <span className="text-xs text-white/40 flex-1 text-center">{label}</span>
      <span
        className="text-sm font-bold tabular-nums w-10"
        style={{ color: leftHigher === false ? "white" : leftHigher === true ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.7)" }}
      >
        {rightVal}
      </span>
    </div>
  );
}

const POS_BADGE: Record<string, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

function PlayerDetailPanel({
  player,
  match,
  allPlayers,
  onClose,
}: {
  player: SquadPlayer;
  match: MatchRecord;
  allPlayers: SquadPlayer[];
  onClose: () => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [viewMode, setViewMode] = useState<"simples" | "completo">("simples");
  const stats = match.playerStats[player.id];
  const isStarter = match.starterIds.includes(player.id);
  const minutes = stats ? calcMinutes(player.id, stats, match) : 0;
  const rating = stats?.rating ?? 0;
  const ratingC = rating > 0 ? ratingColor(rating) : "rgba(255,255,255,0.3)";
  const ratingB = rating > 0 ? ratingBg(rating) : "rgba(255,255,255,0.06)";

  const goalsScored = stats?.goals?.length ?? 0;
  const assists = (() => {
    let count = 0;
    for (const pid of [...match.starterIds, ...match.subIds]) {
      const s = match.playerStats[pid];
      if (s?.goals) for (const g of s.goals) if (g.assistPlayerId === player.id) count++;
    }
    return count;
  })();

  const subEntryMinute = (() => {
    if (!isStarter && stats) {
      for (const sid of match.starterIds) {
        const s = match.playerStats[sid];
        if (s && s.substitutedInPlayerId === player.id && s.substitutedAtMinute != null)
          return s.substitutedAtMinute;
      }
    }
    return null;
  })();

  const replacedPlayer = !isStarter && stats?.substitutedForPlayerId != null
    ? allPlayers.find((p) => p.id === stats.substitutedForPlayerId)
    : null;

  const inPlayerForStarter = isStarter && stats?.substituted && stats.substitutedInPlayerId != null
    ? allPlayers.find((p) => p.id === stats.substitutedInPlayerId)
    : null;

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", h);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const events: { label: string; minute?: number; color: string }[] = [
    ...(stats?.yellowCard ? [{ label: t.yellowCardEvent, minute: stats.yellowCardMinute, color: "#fbbf24" }] : []),
    ...(stats?.yellowCard2 ? [{ label: t.yellowCard2Event, minute: stats.yellowCard2Minute, color: "#fbbf24" }] : []),
    ...(stats?.redCard ? [{ label: t.redCardEvent, minute: stats.yellowCard2 ? stats.yellowCard2Minute : stats.redCardMinute, color: "#ef4444" }] : []),
    ...(stats?.ownGoal ? [{ label: t.ownGoalEvent, minute: stats.ownGoalMinute, color: "#f87171" }] : []),
    ...(stats?.missedPenalty ? [{ label: t.missedPenaltyEvent, minute: stats.missedPenaltyMinute, color: "#f97316" }] : []),
    ...(stats?.injured ? [{ label: t.injuryEvent, minute: stats.injuryMinute, color: "#fb923c" }] : []),
  ];

  // PES mode: the sections come from PES's own stat line instead.
  const isPes = useIsPes();

  const STAT_LABELS: Record<"pt" | "en" | "de", Record<string, string>> = {
    pt: {
      goalsNoPenalty: "Gols (sem pênalti)", xGNoPenalty: "xG (sem pênalti)", shots: "Finalizações",
      shotsOnTarget: "No gol", shotsErradas: "Erradas", shotsBlocked: "Bloqueadas",
      shotsOnTargetPct: "Precisão (%)", freeKickGoals: "Gols de falta",
      penaltyGoalsScored: "Gols de pênalti", shotAssists: "Assist. de finalização",
      shotTypeNormal: "Normal", shotTypeColocada: "Colocada", shotTypeHeader: "Cabeçada",
      assists: "Assistências", expectedAssists: "xA", preAssists: "Pré-assistências",
      keyPasses: "Passes importantes", passesWithDribbles: "Superações c/ passe",
      passes: "Passes", shortPasses: "Certos", interceptedPasses: "Interceptados",
      passAccuracy: "Precisão no passe (%)", forwardPasses: "Para impedimento",
      crossAttempts: "Tentativas cruzam.", successfulCrosses: "Cruzamentos certos",
      blockedCrosses: "Cruzamentos bloqueados", crossAccuracyPct: "Precisão cruzam. (%)",
      passesUnderPressure: "Passes sob pressão", accuratePassesUnderPressure: "Certos sob pressão",
      possession: "Posse de bola (%)", dribbles: "Dribles",
      dribblesShort: "Dribles completos", dribblesShortPct: "Taxa dribles (%)",
      distanceDribbled: "Distância cond. (km)", tacklesLost: "Divididas perdidas",
      cornersWon: "Escanteios conq.", foulsSuffered: "Faltas sofridas",
      penaltiesSuffered: "Pênaltis sofridos", dribbleAssists: "Assist. de dribles",
      conductionNormalPct: "Condução normal (%)", conductionProtectedPct: "Condução c/ prot. (%)",
      conductionLateralPct: "Condução lateral (%)", conductionAgilePct: "Condução agilidade (%)",
      dividasTotal: "Divididas totais", dividasTotalWonPct: "Taxa divididas (%)",
      foulsCommitted: "Faltas cometidas", offsides: "Impedimentos", minutesPlayed: "Minutos jogados",
      standingTackles: "Divididas em pé", standingTacklesWon: "Divididas em pé venc.",
      standingTackleWonPct: "Taxa div. em pé (%)", slidingTackles: "Carrinhos",
      slidingTackleWonPct: "Taxa carrinhos (%)", interceptions: "Interceptações",
      defensiveBlocks: "Bloqueios", clearances: "Afastadas",
      forcedOffsides: "Impedimentos prov.", attackDuels: "Disputas no ataque",
      attackDuelsWon: "Disputas ataque venc.", attackDuelWonPct: "Taxa disp. ataque (%)",
      defenseDuels: "Disputas na defesa", defenseDuelsWon: "Disputas defesa venc.",
      defenseDuelWonPct: "Taxa disp. defesa (%)", ballRecoveries: "Recuperações de bola",
      ballLosses: "Perdas de bola",
      shotsFaced: "Finalizações contra", shotsOnTargetFaced: "No gol (contra)",
      accurateSaves: "Defesas", goalsConceded: "Gols sofridos",
      saveRatePct: "Taxa de defesas (%)", punchSaves: "Defesas de soco",
      rushSaves: "Defesas em saídas", penaltiesSaved: "Pênaltis defendidos",
      penaltyGoalsConceded: "Gols de pênalti sof.", penaltyShootoutSaves: "Defesas na disputa",
      penaltyShootoutGoalsConceded: "Gols sof. na disputa", punchClearances: "Afastar de soco",
      crossesCaught: "Agarrar cruzamento", savedTypeNormal: "Normal (tipo def.)",
      savedTypeColocada: "Colocada (tipo def.)", savedTypeHeader: "Cabeçada (tipo def.)",
    },
    en: {
      goalsNoPenalty: "Goals (no pen.)", xGNoPenalty: "xG (no pen.)", shots: "Shots",
      shotsOnTarget: "On target", shotsErradas: "Off target", shotsBlocked: "Blocked",
      shotsOnTargetPct: "Accuracy (%)", freeKickGoals: "Free kick goals",
      penaltyGoalsScored: "Penalty goals", shotAssists: "Shot assists",
      shotTypeNormal: "Normal", shotTypeColocada: "Finesse", shotTypeHeader: "Header",
      assists: "Assists", expectedAssists: "xA", preAssists: "Pre-assists",
      keyPasses: "Key passes", passesWithDribbles: "Dribble passes",
      passes: "Passes", shortPasses: "Completed", interceptedPasses: "Intercepted",
      passAccuracy: "Pass accuracy (%)", forwardPasses: "Forward passes",
      crossAttempts: "Cross attempts", successfulCrosses: "Successful crosses",
      blockedCrosses: "Blocked crosses", crossAccuracyPct: "Cross accuracy (%)",
      passesUnderPressure: "Passes u. pressure", accuratePassesUnderPressure: "Accurate u. press.",
      possession: "Possession (%)", dribbles: "Dribbles",
      dribblesShort: "Completed dribbles", dribblesShortPct: "Dribble rate (%)",
      distanceDribbled: "Distance dribbled (km)", tacklesLost: "Duels lost",
      cornersWon: "Corners won", foulsSuffered: "Fouls suffered",
      penaltiesSuffered: "Penalties won", dribbleAssists: "Dribble assists",
      conductionNormalPct: "Normal carry (%)", conductionProtectedPct: "Protected carry (%)",
      conductionLateralPct: "Lateral carry (%)", conductionAgilePct: "Agile carry (%)",
      dividasTotal: "Total duels", dividasTotalWonPct: "Duel win rate (%)",
      foulsCommitted: "Fouls committed", offsides: "Offsides", minutesPlayed: "Minutes played",
      standingTackles: "Standing tackles", standingTacklesWon: "Standing tackles won",
      standingTackleWonPct: "Standing tackle rate (%)", slidingTackles: "Sliding tackles",
      slidingTackleWonPct: "Sliding tackle rate (%)", interceptions: "Interceptions",
      defensiveBlocks: "Blocks", clearances: "Clearances",
      forcedOffsides: "Forced offsides", attackDuels: "Attack duels",
      attackDuelsWon: "Attack duels won", attackDuelWonPct: "Attack duel rate (%)",
      defenseDuels: "Defense duels", defenseDuelsWon: "Defense duels won",
      defenseDuelWonPct: "Defense duel rate (%)", ballRecoveries: "Ball recoveries",
      ballLosses: "Ball losses",
      shotsFaced: "Shots faced", shotsOnTargetFaced: "On-target shots",
      accurateSaves: "Saves", goalsConceded: "Goals conceded",
      saveRatePct: "Save rate (%)", punchSaves: "Punch saves",
      rushSaves: "Rush saves", penaltiesSaved: "Penalties saved",
      penaltyGoalsConceded: "Pen. goals conc.", penaltyShootoutSaves: "Shootout saves",
      penaltyShootoutGoalsConceded: "Shootout goals conc.", punchClearances: "Punch clearances",
      crossesCaught: "Crosses caught", savedTypeNormal: "Normal (save type)",
      savedTypeColocada: "Finesse (save type)", savedTypeHeader: "Header (save type)",
    },
    de: {
      goalsNoPenalty: "Tore (o. Elfm.)", xGNoPenalty: "xG (o. Elfm.)", shots: "Schüsse",
      shotsOnTarget: "Aufs Tor", shotsErradas: "Daneben", shotsBlocked: "Geblockt",
      shotsOnTargetPct: "Genauigkeit (%)", freeKickGoals: "Freistoßtore",
      penaltyGoalsScored: "Elfmetertore", shotAssists: "Torschussvorlagen",
      shotTypeNormal: "Normal", shotTypeColocada: "Flatterball", shotTypeHeader: "Kopfball",
      assists: "Vorlagen", expectedAssists: "xA", preAssists: "Vorvorlagen",
      keyPasses: "Schlüsselpässe", passesWithDribbles: "Dribbling-Pässe",
      passes: "Pässe", shortPasses: "Angekommen", interceptedPasses: "Abgefangen",
      passAccuracy: "Passgenauigkeit (%)", forwardPasses: "Vorwärtspässe",
      crossAttempts: "Flankenversuche", successfulCrosses: "Erfolg. Flanken",
      blockedCrosses: "Geblockte Flanken", crossAccuracyPct: "Flankengenauigkeit (%)",
      passesUnderPressure: "Pässe u. Druck", accuratePassesUnderPressure: "Genau u. Druck",
      possession: "Ballbesitz (%)", dribbles: "Dribblings",
      dribblesShort: "Erfolg. Dribblings", dribblesShortPct: "Dribblingsrate (%)",
      distanceDribbled: "Dribbelstrecke (km)", tacklesLost: "Zweikämpfe verl.",
      cornersWon: "Ecken gewonnen", foulsSuffered: "Fouls erlitten",
      penaltiesSuffered: "Elfmeter erhalten", dribbleAssists: "Dribbling-Vorlagen",
      conductionNormalPct: "Normal-Führung (%)", conductionProtectedPct: "Geschützte Führung (%)",
      conductionLateralPct: "Seitliche Führung (%)", conductionAgilePct: "Agile Führung (%)",
      dividasTotal: "Zweikämpfe gesamt", dividasTotalWonPct: "Zweikampfrate (%)",
      foulsCommitted: "Fouls begangen", offsides: "Abseits", minutesPlayed: "Spielminuten",
      standingTackles: "Steh. Zweikämpfe", standingTacklesWon: "Steh. Zweikämpfe gew.",
      standingTackleWonPct: "Steh. Zweikampfrate (%)", slidingTackles: "Grätschen",
      slidingTackleWonPct: "Grätschrate (%)", interceptions: "Abfangaktionen",
      defensiveBlocks: "Blocks", clearances: "Klärungsaktionen",
      forcedOffsides: "Offside provoziert", attackDuels: "Angriffszweikämpfe",
      attackDuelsWon: "Angriffszweik. gew.", attackDuelWonPct: "Angriffszweikampfrate (%)",
      defenseDuels: "Defensivzweikämpfe", defenseDuelsWon: "Defensivzweik. gew.",
      defenseDuelWonPct: "Defensivzweikampfrate (%)", ballRecoveries: "Balleroberungen",
      ballLosses: "Ballverluste",
      shotsFaced: "Schüsse gegen", shotsOnTargetFaced: "Schüsse aufs Tor",
      accurateSaves: "Paraden", goalsConceded: "Gegentore",
      saveRatePct: "Paradenquote (%)", punchSaves: "Faust-Paraden",
      rushSaves: "Herauslaufen", penaltiesSaved: "Elfm. gehalten",
      penaltyGoalsConceded: "Elfmeter-Gegentore", penaltyShootoutSaves: "Schießen-Paraden",
      penaltyShootoutGoalsConceded: "Schießen-Gegentore", punchClearances: "Faust-Klärungen",
      crossesCaught: "Flanken gefangen", savedTypeNormal: "Normal (Paradentyp)",
      savedTypeColocada: "Flatterball (Paradentyp)", savedTypeHeader: "Kopfball (Paradentyp)",
    },
    es: {
      goalsNoPenalty: "Goles (sin penalti)", xGNoPenalty: "xG (sin penalti)", shots: "Finalizaciones",
      shotsOnTarget: "Al arco", shotsErradas: "Erradas", shotsBlocked: "Bloqueadas",
      shotsOnTargetPct: "Precisión (%)", freeKickGoals: "Goles de falta",
      penaltyGoalsScored: "Goles de penalti", shotAssists: "Asist. de finalización",
      shotTypeNormal: "Normal", shotTypeColocada: "Colocada", shotTypeHeader: "Cabezazo",
      assists: "Asistencias", expectedAssists: "xA", preAssists: "Pre-asistencias",
      keyPasses: "Pases clave", passesWithDribbles: "Superaciones c/ pase",
      passes: "Pases", shortPasses: "Completados", interceptedPasses: "Interceptados",
      passAccuracy: "Precisión de pase (%)", forwardPasses: "Pases al fuera de juego",
      crossAttempts: "Intentos de centro", successfulCrosses: "Centros completados",
      blockedCrosses: "Centros bloqueados", crossAccuracyPct: "Precisión centros (%)",
      passesUnderPressure: "Pases bajo presión", accuratePassesUnderPressure: "Precisos bajo presión",
      possession: "Posesión (%)", dribbles: "Regates",
      dribblesShort: "Regates completados", dribblesShortPct: "Tasa de regates (%)",
      distanceDribbled: "Distancia cond. (km)", tacklesLost: "Duelos perdidos",
      cornersWon: "Córners ganados", foulsSuffered: "Faltas sufridas",
      penaltiesSuffered: "Penaltis ganados", dribbleAssists: "Asist. de regate",
      conductionNormalPct: "Conducción normal (%)", conductionProtectedPct: "Conducción proteg. (%)",
      conductionLateralPct: "Conducción lateral (%)", conductionAgilePct: "Conducción ágil (%)",
      dividasTotal: "Duelos totales", dividasTotalWonPct: "Tasa de duelos (%)",
      foulsCommitted: "Faltas cometidas", offsides: "Fuera de juego", minutesPlayed: "Minutos jugados",
      standingTackles: "Entradas en pie", standingTacklesWon: "Entradas en pie gan.",
      standingTackleWonPct: "Tasa entradas pie (%)", slidingTackles: "Entradas en plancha",
      slidingTackleWonPct: "Tasa entradas plancha (%)", interceptions: "Intercepciones",
      defensiveBlocks: "Bloqueos", clearances: "Despejes",
      forcedOffsides: "Fueras de juego prov.", attackDuels: "Duelos en ataque",
      attackDuelsWon: "Duelos ataque gan.", attackDuelWonPct: "Tasa duelos ataque (%)",
      defenseDuels: "Duelos en defensa", defenseDuelsWon: "Duelos defensa gan.",
      defenseDuelWonPct: "Tasa duelos defensa (%)", ballRecoveries: "Recuperaciones",
      ballLosses: "Pérdidas de balón",
      shotsFaced: "Tiros recibidos", shotsOnTargetFaced: "Al arco (contra)",
      accurateSaves: "Paradas", goalsConceded: "Goles encajados",
      saveRatePct: "Tasa de paradas (%)", punchSaves: "Paradas de puño",
      rushSaves: "Paradas en salida", penaltiesSaved: "Penaltis detenidos",
      penaltyGoalsConceded: "Goles de penalti enc.", penaltyShootoutSaves: "Paradas en la tanda",
      penaltyShootoutGoalsConceded: "Goles enc. en tanda", punchClearances: "Despejes de puño",
      crossesCaught: "Centros atrapados", savedTypeNormal: "Normal (tipo parada)",
      savedTypeColocada: "Colocada (tipo parada)", savedTypeHeader: "Cabezazo (tipo parada)",
    },
  };

  const sl = (STAT_LABELS as Record<string, Record<string, string>>)[lang] ?? STAT_LABELS.pt;

  type StatEntry = { label: string; value: string };
  type SectionDef = { title: string; icon: string; color: string; bg: string; items: StatEntry[] };

  function si(key: string, v: number | undefined | null, isDecimal = false): StatEntry | null {
    if (v == null) return null;
    return { label: sl[key] ?? key, value: isDecimal ? v.toFixed(2) : String(v) };
  }

  function siSimple(key: string, v: number | undefined | null, isDecimal = false): StatEntry {
    const value = v == null ? "—" : isDecimal ? v.toFixed(2) : String(v);
    return { label: sl[key] ?? key, value };
  }

  const PES_STYLE: Record<PesGroup, { icon: string; color: string; bg: string }> = {
    attack:     { icon: "⚽", color: "#f87171", bg: "rgba(248,113,113,0.07)" },
    passing:    { icon: "🎯", color: "#60a5fa", bg: "rgba(96,165,250,0.07)" },
    defense:    { icon: "🛡️", color: "#4ade80", bg: "rgba(74,222,128,0.07)" },
    physical:   { icon: "🏃", color: "#fbbf24", bg: "rgba(251,191,36,0.07)" },
    discipline: { icon: "🟨", color: "#fb923c", bg: "rgba(251,146,60,0.07)" },
    keeper:     { icon: "🧤", color: "#a78bfa", bg: "rgba(167,139,250,0.07)" },
  };
  const pesSections = (onlyPresent: boolean): SectionDef[] => PES_GROUPS.map((g) => ({
    title: PES_GROUP_LABEL[g][lang] ?? PES_GROUP_LABEL[g].pt,
    ...PES_STYLE[g],
    items: PES_FIELDS
      .filter((f) => f.group === g)
      .filter((f) => !onlyPresent || typeof stats?.[f.key] === "number")
      .map((f) => ({ label: pesLabel(f, lang), value: formatPes(f, stats?.[f.key] as number | undefined) })),
  })).filter((s) => s.items.length > 0);

  const advancedSections: SectionDef[] = isPes ? pesSections(true) : [
    {
      title: lang === "de" ? "Angriff" : lang === "en" ? "Attack" : "Ataque",
      icon: "⚽", color: "#f87171", bg: "rgba(248,113,113,0.07)",
      items: [
        si("goalsNoPenalty", stats?.goalsNoPenalty),
        si("xGNoPenalty", stats?.xGNoPenalty, true),
        si("shots", stats?.shots),
        si("shotsOnTarget", stats?.shotsOnTarget),
        si("shotsErradas", stats?.shotsErradas),
        si("shotsBlocked", stats?.shotsBlocked),
        si("shotsOnTargetPct", stats?.shotsOnTargetPct),
        si("freeKickGoals", stats?.freeKickGoals),
        si("penaltyGoalsScored", stats?.penaltyGoalsScored),
        si("shotAssists", stats?.shotAssists),
        si("shotTypeNormal", stats?.shotTypeNormal),
        si("shotTypeColocada", stats?.shotTypeColocada),
        si("shotTypeHeader", stats?.shotTypeHeader),
      ].filter(Boolean) as StatEntry[],
    },
    {
      title: lang === "de" ? "Mittelfeld" : lang === "en" ? "Midfield" : "Intermediário",
      icon: "🎯", color: "#60a5fa", bg: "rgba(96,165,250,0.07)",
      items: [
        si("assists", stats?.assists),
        si("expectedAssists", stats?.expectedAssists, true),
        si("preAssists", stats?.preAssists),
        si("keyPasses", stats?.keyPasses),
        si("passesWithDribbles", stats?.passesWithDribbles),
        si("passes", stats?.passes),
        si("shortPasses", stats?.shortPasses),
        si("interceptedPasses", stats?.interceptedPasses),
        si("passAccuracy", stats?.passAccuracy),
        si("forwardPasses", stats?.forwardPasses),
        si("crossAttempts", stats?.crossAttempts),
        si("successfulCrosses", stats?.successfulCrosses),
        si("blockedCrosses", stats?.blockedCrosses),
        si("crossAccuracyPct", stats?.crossAccuracyPct),
        si("passesUnderPressure", stats?.passesUnderPressure),
        si("accuratePassesUnderPressure", stats?.accuratePassesUnderPressure),
        si("possession", stats?.possession),
        si("dribbles", stats?.dribbles),
        si("dribblesShort", stats?.dribblesShort),
        si("dribblesShortPct", stats?.dribblesShortPct),
        si("distanceDribbled", stats?.distanceDribbled, true),
        si("tacklesLost", stats?.tacklesLost),
        si("cornersWon", stats?.cornersWon),
        si("foulsSuffered", stats?.foulsSuffered),
        si("penaltiesSuffered", stats?.penaltiesSuffered),
        si("dribbleAssists", stats?.dribbleAssists),
        si("conductionNormalPct", stats?.conductionNormalPct),
        si("conductionProtectedPct", stats?.conductionProtectedPct),
        si("conductionLateralPct", stats?.conductionLateralPct),
        si("conductionAgilePct", stats?.conductionAgilePct),
        si("dividasTotal", stats?.dividasTotal),
        si("dividasTotalWonPct", stats?.dividasTotalWonPct),
        si("foulsCommitted", stats?.foulsCommitted),
        si("offsides", stats?.offsides),
        si("minutesPlayed", stats?.minutesPlayed),
      ].filter(Boolean) as StatEntry[],
    },
    {
      title: lang === "de" ? "Abwehr" : lang === "en" ? "Defense" : "Defesa",
      icon: "🛡️", color: "#4ade80", bg: "rgba(74,222,128,0.07)",
      items: [
        si("standingTackles", stats?.standingTackles),
        si("standingTacklesWon", stats?.standingTacklesWon),
        si("standingTackleWonPct", stats?.standingTackleWonPct),
        si("slidingTackles", stats?.slidingTackles),
        si("slidingTackleWonPct", stats?.slidingTackleWonPct),
        si("interceptions", stats?.interceptions),
        si("defensiveBlocks", stats?.defensiveBlocks),
        si("clearances", stats?.clearances),
        si("forcedOffsides", stats?.forcedOffsides),
        si("attackDuels", stats?.attackDuels),
        si("attackDuelsWon", stats?.attackDuelsWon),
        si("attackDuelWonPct", stats?.attackDuelWonPct),
        si("defenseDuels", stats?.defenseDuels),
        si("defenseDuelsWon", stats?.defenseDuelsWon),
        si("defenseDuelWonPct", stats?.defenseDuelWonPct),
        si("ballRecoveries", stats?.ballRecoveries),
        si("ballLosses", stats?.ballLosses),
      ].filter(Boolean) as StatEntry[],
    },
    {
      title: lang === "de" ? "Torwart" : lang === "en" ? "Goalkeeper" : "Goleiro",
      icon: "🧤", color: "#a78bfa", bg: "rgba(167,139,250,0.07)",
      items: [
        si("shotsFaced", stats?.shotsFaced),
        si("shotsOnTargetFaced", stats?.shotsOnTargetFaced),
        si("accurateSaves", stats?.accurateSaves),
        si("goalsConceded", stats?.goalsConceded),
        si("saveRatePct", stats?.saveRatePct),
        si("punchSaves", stats?.punchSaves),
        si("rushSaves", stats?.rushSaves),
        si("penaltiesSaved", stats?.penaltiesSaved),
        si("penaltyGoalsConceded", stats?.penaltyGoalsConceded),
        si("penaltyShootoutSaves", stats?.penaltyShootoutSaves),
        si("penaltyShootoutGoalsConceded", stats?.penaltyShootoutGoalsConceded),
        si("punchClearances", stats?.punchClearances),
        si("crossesCaught", stats?.crossesCaught),
        si("savedTypeNormal", stats?.savedTypeNormal),
        si("savedTypeColocada", stats?.savedTypeColocada),
        si("savedTypeHeader", stats?.savedTypeHeader),
      ].filter(Boolean) as StatEntry[],
    },
  ].filter((s) => s.items.length > 0);

  const hasAdvanced = advancedSections.length > 0;

  const simpleSections: SectionDef[] = stats && isPes ? pesSections(false).filter((s) => s.title !== (PES_GROUP_LABEL.keeper[lang] ?? PES_GROUP_LABEL.keeper.pt) || player.positionPtBr === "GOL") : stats ? [
    {
      title: lang === "de" ? "Angriff" : lang === "en" ? "Attack" : lang === "es" ? "Ataque" : "Ataque",
      icon: "⚽", color: "#f87171", bg: "rgba(248,113,113,0.07)",
      items: [
        siSimple("shots", stats.shots),
        siSimple("shotsOnTargetPct", stats.shotsOnTargetPct),
      ],
    },
    {
      title: lang === "de" ? "Mittelfeld" : lang === "en" ? "Midfield" : lang === "es" ? "Intermediario" : "Intermediário",
      icon: "🎯", color: "#60a5fa", bg: "rgba(96,165,250,0.07)",
      items: [
        siSimple("passes", stats.passes),
        siSimple("passAccuracy", stats.passAccuracy),
        siSimple("keyPasses", stats.keyPasses),
        siSimple("dribbles", stats.dribbles),
        siSimple("dribblesShortPct", stats.dribblesShortPct),
      ],
    },
    {
      title: lang === "de" ? "Abwehr" : lang === "en" ? "Defense" : lang === "es" ? "Defensa" : "Defesa",
      icon: "🛡️", color: "#4ade80", bg: "rgba(74,222,128,0.07)",
      items: [
        siSimple("ballRecoveries", stats.ballRecoveries),
        siSimple("ballLosses", stats.ballLosses),
      ],
    },
  ] : [];

  const viewToggleLabel = {
    simples: lang === "en" ? "Simple" : lang === "de" ? "Einfach" : lang === "es" ? "Simple" : "Simples",
    completo: lang === "en" ? "Full" : lang === "de" ? "Vollständig" : lang === "es" ? "Completo" : "Completo",
  };

  const pos = POS_BADGE[player.positionPtBr] ?? POS_BADGE.MID;
  const hasGoals = stats?.goals && stats.goals.length > 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center sm:p-4"
      style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", background: "rgba(0,0,0,0.65)" }}
      onClick={onClose}
    >
      <div
        className="w-full flex flex-col rounded-t-2xl sm:rounded-2xl overflow-hidden"
        style={{
          maxWidth: 460,
          maxHeight: "92dvh",
          margin: "0 auto",
          background: "var(--app-bg-lighter, #141024)",
          border: "1px solid var(--surface-border)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.7)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Mobile drag handle ── */}
        <div className="flex justify-center pt-3 pb-1 sm:hidden flex-shrink-0">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(255,255,255,0.2)" }} />
        </div>

        {/* ── Scrollable body ── */}
        <div className="flex flex-col overflow-y-auto flex-1 min-h-0">

        {/* ── Header ── */}
        <div
          className="flex items-start justify-between px-5 pt-4 sm:pt-5 pb-4 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--surface-border)" }}
        >
          <div className="flex items-center gap-4 min-w-0">
            <PlayerPhoto photo={player.photo} name={player.name} size={68} borderColor={ratingC} />
            <div className="flex-1 min-w-0">
              <h2 className="text-white text-base font-black leading-tight truncate">{player.name}</h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                {rating > 0 && (
                  <span className="text-sm font-black px-2 py-0.5 rounded-lg tabular-nums" style={{ background: ratingB, color: ratingC }}>
                    {rating.toFixed(1)}
                  </span>
                )}
                {player.number != null && (
                  <span className="text-white/35 text-xs font-semibold">#{player.number}</span>
                )}
                {player.id === match.motmPlayerId && (
                  <span className="text-xs px-2 py-0.5 rounded-lg font-semibold" style={{ background: "rgba(234,179,8,0.15)", color: "#fbbf24" }}>
                    {t.motmShortBadge}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.55)" }}>
                  {isStarter ? t.starterBadge : `${t.enteredBadge}${subEntryMinute != null ? ` ${subEntryMinute}'` : ""}`}
                </span>
                {replacedPlayer && (
                  <span className="text-white/35 text-[11px]">↑ {lastName(replacedPlayer.name)}</span>
                )}
                {inPlayerForStarter && (
                  <span className="text-white/35 text-[11px]">↓ {lastName(inPlayerForStarter.name)}{stats?.substitutedAtMinute != null ? ` ${stats.substitutedAtMinute}'` : ""}</span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex-shrink-0 ml-2 flex items-center justify-center rounded-lg text-white/50 hover:text-white transition-colors"
            style={{ minWidth: 44, minHeight: 44, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── 4-col stats row (2×2 on mobile) ── */}
        <div className="px-5 pt-4 pb-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: t.ratingStatLabel, value: rating > 0 ? rating.toFixed(1) : "—", accent: rating > 0 ? ratingC : undefined, sub: rating > 0 ? (ratingTier(rating) > 8.5 ? t.ratingExcellent : ratingTier(rating) >= 7.6 ? t.ratingGood : ratingTier(rating) >= 6.5 ? t.ratingAverage : t.ratingBelow) : undefined, subColor: ratingB },
            { label: t.minutesLabel, value: minutes > 0 ? `${minutes}'` : "—" },
            { label: t.goalsLabel, value: goalsScored > 0 ? goalsScored : "—" },
            { label: t.assistsLabel, value: assists > 0 ? assists : "—" },
          ].map((item, i) => (
            <div
              key={i}
              className="flex flex-col items-center gap-1 rounded-xl py-3"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <span className="text-xl font-black tabular-nums leading-none" style={{ color: item.accent ?? "white" }}>
                {item.value}
              </span>
              {item.sub && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: item.subColor, color: item.accent }}>
                  {item.sub}
                </span>
              )}
              <span className="text-white/35 text-[10px] font-semibold">{item.label}</span>
            </div>
          ))}
        </div>

        {/* ── View mode toggle ── */}
        {!!stats && (
          <div className="px-5 pb-3 flex gap-1.5">
            {(["simples", "completo"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className="px-3 py-1 rounded-lg text-[11px] font-bold transition-all"
                style={viewMode === mode
                  ? { background: "rgba(255,255,255,0.12)", color: "white", border: "1px solid rgba(255,255,255,0.18)" }
                  : { background: "transparent", color: "rgba(255,255,255,0.35)", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                {viewToggleLabel[mode]}
              </button>
            ))}
          </div>
        )}

        {/* ── Stats simples ── */}
        {!!stats && viewMode === "simples" && (
          <div className="px-5 pb-4 flex flex-col gap-3">
            <p className="text-white/25 text-[10px] font-bold tracking-widest uppercase pt-1">
              {lang === "de" ? "Statistiken" : lang === "en" ? "Statistics" : lang === "es" ? "Estadísticas" : "Estatísticas"}
            </p>
            {simpleSections.map((section) => (
              <div
                key={section.title}
                className="rounded-xl overflow-hidden"
                style={{ border: `1px solid ${section.color}28` }}
              >
                <div
                  className="flex items-center gap-2 px-3 py-2"
                  style={{ background: section.bg, borderBottom: `1px solid ${section.color}22` }}
                >
                  <span className="text-sm">{section.icon}</span>
                  <span className="text-xs font-bold tracking-wide" style={{ color: section.color }}>
                    {section.title}
                  </span>
                </div>
                <div>
                  {section.items.map((item, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3 py-1.5"
                      style={{ borderTop: i === 0 ? "none" : "1px solid rgba(255,255,255,0.04)" }}
                    >
                      <span className="text-white/40 text-xs">{item.label}</span>
                      <span
                        className="font-bold text-sm tabular-nums"
                        style={{ color: item.value === "—" ? "rgba(255,255,255,0.2)" : "white" }}
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Stats completo — Ataque / Intermediário / Defesa / Goleiro ── */}
        {viewMode === "completo" && (
          <div className="px-5 pb-4 flex flex-col gap-3">
            <p className="text-white/25 text-[10px] font-bold tracking-widest uppercase pt-1">
              {lang === "de" ? "Erweiterte Statistiken" : lang === "en" ? "Advanced Stats" : lang === "es" ? "Estadísticas Avanzadas" : "Estatísticas Avançadas"}
            </p>
            {hasAdvanced ? advancedSections
              .map((sec) => ({ ...sec, items: sec.items.filter((item) => item.value !== "0" && item.value !== "0.00") }))
              .filter((sec) => sec.items.length > 0)
              .map((section) => (
              <div
                key={section.title}
                className="rounded-xl overflow-hidden"
                style={{ border: `1px solid ${section.color}28` }}
              >
                <div
                  className="flex items-center gap-2 px-3 py-2"
                  style={{ background: section.bg, borderBottom: `1px solid ${section.color}22` }}
                >
                  <span className="text-sm">{section.icon}</span>
                  <span className="text-xs font-bold tracking-wide" style={{ color: section.color }}>
                    {section.title}
                  </span>
                </div>
                <div>
                  {section.items.map((item, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3 py-1.5"
                      style={{ borderTop: i === 0 ? "none" : "1px solid rgba(255,255,255,0.04)" }}
                    >
                      <span className="text-white/40 text-xs">{item.label}</span>
                      <span className="text-white font-bold text-sm tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )) : (
              <p className="text-white/20 text-xs text-center py-4">
                {lang === "en" ? "No scanner data for this match" : lang === "de" ? "Keine Scanner-Daten für dieses Spiel" : lang === "es" ? "Sin datos del scanner para este partido" : "Sem dados do scanner para esta partida"}
              </p>
            )}
          </div>
        )}

        {/* ── Goals + events list ── */}
        {(hasGoals || events.length > 0) && (
          <div
            className="mx-5 mb-4 rounded-xl overflow-hidden"
            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            {hasGoals && stats!.goals.map((g, i) => {
              const assister = g.assistPlayerId != null ? allPlayers.find((p) => p.id === g.assistPlayerId) : null;
              const isLast = i === stats!.goals.length - 1 && events.length === 0;
              const typeIcon = g.goalType ? GOAL_TYPE_ICONS[g.goalType] : "⚽";
              const typeLabel = g.goalType && g.goalType !== "normal" ? getGoalTypeLabel(lang, g.goalType) : null;
              return (
                <div key={g.id ?? i} className="flex items-center gap-2 px-3 py-2.5" style={{ borderBottom: isLast ? "none" : "1px solid rgba(255,255,255,0.05)" }}>
                  <span className="text-sm">{typeIcon}</span>
                  <span className="text-white/80 text-sm font-semibold tabular-nums">{g.minute}'</span>
                  {typeLabel && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>
                      {typeLabel}
                    </span>
                  )}
                  {assister && <span className="text-white/35 text-xs ml-auto">👟 {lastName(assister.name)}</span>}
                </div>
              );
            })}
            {events.map((ev, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2.5" style={{ borderBottom: i < events.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none" }}>
                <span className="text-sm font-bold" style={{ color: ev.color }}>{ev.label}</span>
                {ev.minute != null && <span className="ml-auto text-xs tabular-nums font-semibold" style={{ color: ev.color }}>{ev.minute}'</span>}
              </div>
            ))}
          </div>
        )}

        </div>{/* end scrollable body */}

        {/* ── Close button ── */}
        <div className="px-5 pb-5 flex-shrink-0" style={{ borderTop: "1px solid var(--surface-border)", paddingTop: 14 }}>
          <button
            onClick={onClose}
            className="w-full rounded-xl text-sm font-semibold text-white/60 hover:text-white transition-colors"
            style={{ minHeight: 44, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            {t.closeBtn}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function OpponentCrestButton({
  src,
  name,
  uploading,
  onPick,
  title,
}: {
  src?: string;
  name: string;
  uploading: boolean;
  onPick: () => void;
  title: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const missing = !src || failed;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  // A crest that is there can still be the wrong club's, so it stays clickable.
  if (!missing) {
    return (
      <button
        onClick={onPick}
        disabled={uploading}
        title={title}
        style={{ position: "relative", background: "none", border: "none", padding: 0, cursor: "pointer", flexShrink: 0, opacity: uploading ? 0.5 : 1 }}
      >
        <img src={src} alt={name} onError={() => setFailed(true)} style={{ width: 60, height: 60, objectFit: "contain" }} />
        <span
          className="flex items-center justify-center"
          style={{ position: "absolute", right: -4, bottom: -4, width: 20, height: 20, borderRadius: 10, background: "var(--club-primary, #00e676)", color: "#fff", fontSize: 11, lineHeight: 1, boxShadow: "0 2px 6px rgba(0,0,0,0.5)" }}
        >
          {uploading ? "…" : "✎"}
        </span>
      </button>
    );
  }
  return (
    <button
      onClick={onPick}
      disabled={uploading}
      title={title}
      style={{ position: "relative", background: "none", border: "none", padding: 0, cursor: "pointer" }}
    >
      <div style={{ width: 60, height: 60, borderRadius: 12, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 900, color: "rgba(255,255,255,0.4)", flexShrink: 0 }}>
        {initials}
      </div>
      <span
        className="flex items-center justify-center"
        style={{ position: "absolute", right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, background: "var(--club-primary, #00e676)", color: "#000", fontSize: 13, fontWeight: 900, lineHeight: 1, boxShadow: "0 2px 6px rgba(0,0,0,0.5)" }}
      >
        {uploading ? "…" : "+"}
      </span>
    </button>
  );
}

function ClubLogo({
  logoUrl,
  name,
  size,
}: {
  logoUrl?: string | null;
  name: string;
  size: number;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  if (!logoUrl || failed) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.1)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: size * 0.3,
          fontWeight: 900,
          color: "rgba(255,255,255,0.4)",
          flexShrink: 0,
        }}
      >
        {initials}
      </div>
    );
  }
  return (
    <img
      src={logoUrl}
      alt={name}
      style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  );
}

const SOURCE_EMOJI: Record<string, string> = {
  tnt: "📺",
  espn: "🏆",
  fanpage: "⚽",
  custom: "✍️",
};

const SOURCE_COLOR: Record<string, string> = {
  tnt: "#E8002D",
  espn: "#E67E22",
  fanpage: "var(--club-primary)",
  custom: "#a78bfa",
};

const CATEGORY_EMOJI: Record<string, string> = {
  resultado: "🎯",
  lesao: "🩺",
  transferencia: "🔄",
  renovacao: "✍️",
  treino: "⚙️",
  conquista: "🏆",
  base_promotion: "🌟",
  geral: "📋",
};

function LinkedNewsCard({
  post,
  onClick,
  lang,
}: {
  post: NewsPost;
  onClick: () => void;
  lang: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  function formatDate(ts: number): string {
    const locale = lang === "de" ? "de-DE" : lang === "en" ? "en-US" : "pt-BR";
    return new Date(ts).toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
  }

  const srcColor = SOURCE_COLOR[post.source] ?? "var(--club-primary)";
  const srcEmoji = SOURCE_EMOJI[post.source] ?? "📰";
  const catEmoji = CATEGORY_EMOJI[post.category] ?? "📋";
  const hasImage = !!post.imageUrl && !imgFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left rounded-2xl overflow-hidden transition-all duration-150 hover:scale-[1.01] active:scale-[0.99]"
      style={{
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.08)",
        boxShadow: "0 2px 12px rgba(0,0,0,0.25)",
      }}
    >
      {/* Image banner (optional) */}
      {hasImage && (
        <div className="w-full overflow-hidden" style={{ height: 130, position: "relative" }}>
          <img
            src={post.imageUrl!}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: post.imageFit === "contain" ? "contain" : "cover",
              display: "block",
            }}
            onError={() => setImgFailed(true)}
          />
          {/* gradient overlay */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(to bottom, transparent 40%, rgba(0,0,0,0.65) 100%)",
            }}
          />
        </div>
      )}

      {/* Body */}
      <div className="px-4 py-3.5 flex flex-col gap-2">

        {/* Source row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm flex-shrink-0">{srcEmoji}</span>
            <span
              className="text-[11px] font-bold truncate"
              style={{ color: srcColor }}
            >
              {post.sourceName}
            </span>
            {post.sourceHandle && (
              <span className="text-white/25 text-[10px] truncate">{post.sourceHandle}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="text-sm">{catEmoji}</span>
            <span className="text-white/30 text-[10px]">{formatDate(post.createdAt)}</span>
          </div>
        </div>

        {/* Title */}
        {post.title && (
          <p className="text-white/90 text-sm font-bold leading-snug line-clamp-2">{post.title}</p>
        )}

        {/* Content snippet */}
        <p
          className="text-white/50 text-xs leading-relaxed"
          style={{
            display: "-webkit-box",
            WebkitLineClamp: post.title ? 2 : 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {post.content}
        </p>

        {/* Footer: engagement + read arrow */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-[10px] text-white/30">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
              </svg>
              {post.likes >= 1000 ? `${(post.likes / 1000).toFixed(1)}k` : post.likes}
            </span>
            <span className="flex items-center gap-1 text-[10px] text-white/30">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3 h-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
              </svg>
              {post.commentsCount}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-semibold" style={{ color: srcColor }}>
            <span>{lang === "de" ? "Lesen" : lang === "en" ? "Read" : "Ler notícia"}</span>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </div>

      </div>
    </button>
  );
}

export function MatchDetailPage({
  match: initialMatch,
  clubName,
  clubLogoUrl,
  allPlayers,
  squadPlayers,
  onBack,
  careerId,
  seasonId,
  season,
  competitions,
  onMatchUpdated,
  onMatchDeleted,
  onSelectMatch,
  isReadOnly,
  onNavigateToPost,
}: {
  match: MatchRecord;
  clubName: string;
  clubLogoUrl?: string | null;
  allPlayers: SquadPlayer[];
  squadPlayers?: SquadPlayer[];
  onBack: () => void;
  careerId?: string;
  seasonId?: string;
  season?: string;
  competitions?: string[];
  onMatchUpdated?: (match: MatchRecord) => void;
  onMatchDeleted?: (matchId: string) => void;
  onSelectMatch?: (match: MatchRecord) => void;
  isReadOnly?: boolean;
  onNavigateToPost?: (postId: string) => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [match, setMatch] = useState<MatchRecord>(initialMatch);
  const [selectedPlayer, setSelectedPlayer] = useState<SquadPlayer | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [rivalCrestFlipped, setRivalCrestFlipped] = useState(false);
  const [showH2H, setShowH2H] = useState(false);
  const [h2hHeaderCollapsed, setH2hHeaderCollapsed] = useState(false);
  const h2hScrollBodyRef = useRef<HTMLDivElement>(null);
  const h2hLastScrollRef = useRef(0);
  const handleH2hBodyScroll = useCallback(() => {
    const el = h2hScrollBodyRef.current;
    if (!el) return;
    const now = el.scrollTop;
    if (now <= 0) { setH2hHeaderCollapsed(false); }
    else if (now > h2hLastScrollRef.current + 8) { setH2hHeaderCollapsed(true); }
    else if (now < h2hLastScrollRef.current - 8) { setH2hHeaderCollapsed(false); }
    h2hLastScrollRef.current = now;
  }, []);

  // IMMUTABILITY: when the match has a playerSnapshot, the snapshot wins for
  // every field (name, photo, position, number) — even for players that still
  // exist in the current squad. This guarantees that retraining a player or
  // editing their info on the Elenco screen does NOT alter how they appear in
  // matches that were already registered. Past matches are frozen records.
  const resolvedPlayers = useMemo<SquadPlayer[]>(() => {
    if (!match.playerSnapshot) return allPlayers;
    const snapshotMap = match.playerSnapshot;
    const knownIds = new Set(allPlayers.map((p) => p.id));
    // Global cache lookup so sold players (no longer in the squad) can still
    // recover a photo by id when the snapshot froze an empty one.
    const globalById = new Map<number, SquadPlayer>(
      getAllCachedPlayers().map((p) => [p.id, p]),
    );
    const validPosOf = (pos: string): PositionPtBr =>
      (["GOL", "DEF", "MID", "ATA"] as const).includes(pos as PositionPtBr)
        ? (pos as PositionPtBr)
        : "MID";
    // Override known players with snapshot fields when present.
    const merged: SquadPlayer[] = allPlayers.map((p) => {
      const snap = snapshotMap[p.id];
      if (!snap) return p;
      const pos = validPosOf(snap.positionPtBr);
      return {
        ...p,
        name: snap.name || p.name,
        photo: proxyImageUrl(snap.photo) || p.photo || derivePhotoFromId(p.id),
        positionPtBr: pos,
        position: PT_BR_TO_POSITION[pos] ?? p.position,
        number: snap.number ?? p.number,
      };
    });
    // Add players that no longer exist in the current squad as "extras".
    const extras: SquadPlayer[] = [];
    for (const [idStr, snap] of Object.entries(snapshotMap)) {
      const id = Number(idStr);
      if (!knownIds.has(id)) {
        const pos = validPosOf(snap.positionPtBr);
        extras.push({
          id,
          name: snap.name,
          photo: proxyImageUrl(snap.photo) || globalById.get(id)?.photo || derivePhotoFromId(id),
          positionPtBr: pos,
          position: PT_BR_TO_POSITION[pos] ?? "Midfielder",
          number: snap.number,
          age: 0,
        });
      }
    }
    return extras.length > 0 ? [...merged, ...extras] : merged;
  }, [allPlayers, match.playerSnapshot]);

  const h2hMatches = useMemo(() => {
    if (!careerId) return [];
    const opponent = match.opponent.toLowerCase().trim();
    return getAllMatchesForCareer(careerId)
      .filter((m) => m.opponent.toLowerCase().trim() === opponent)
      .sort((a, b) => {
        const aT = a.date ? new Date(a.date + "T12:00:00").getTime() : a.createdAt;
        const bT = b.date ? new Date(b.date + "T12:00:00").getTime() : b.createdAt;
        return bT - aT;
      });
  }, [careerId, match.id, match.opponent]);

  const h2hStats = useMemo(() => {
    let wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0;
    let totalPoss = 0, possCount = 0;
    let totalShotsFor = 0, totalShotsAgainst = 0, shotsCount = 0;
    let cleanSheets = 0, cleanSheetsAgainst = 0;
    let homeW = 0, homeD = 0, homeL = 0, awayW = 0, awayD = 0, awayL = 0;
    const myGoalsMap = new Map<number, number>();
    const oppGoalsMap = new Map<string, number>();
    let bestWinMargin = 0, worstLossMargin = 0;
    let bestWin: MatchRecord | null = null, worstLoss: MatchRecord | null = null;

    for (const m of h2hMatches) {
      const r = getMatchResult(m.myScore, m.opponentScore);
      goalsFor += m.myScore;
      goalsAgainst += m.opponentScore;
      if (r === "vitoria") wins++; else if (r === "empate") draws++; else losses++;
      if (m.opponentScore === 0) cleanSheets++;
      if (m.myScore === 0) cleanSheetsAgainst++;

      const poss = m.matchStats?.possessionPct ?? 0;
      if (poss > 0) { totalPoss += poss; possCount++; }
      const sf = m.matchStats?.myShots ?? 0, sa = m.matchStats?.opponentShots ?? 0;
      if (sf > 0 || sa > 0) { totalShotsFor += sf; totalShotsAgainst += sa; shotsCount++; }

      const loc = m.location ?? "neutro";
      if (loc === "casa") { if (r === "vitoria") homeW++; else if (r === "empate") homeD++; else homeL++; }
      else if (loc === "fora") { if (r === "vitoria") awayW++; else if (r === "empate") awayD++; else awayL++; }

      for (const [pid, ps] of Object.entries(m.playerStats ?? {})) {
        const g = ps.goals?.length ?? 0;
        if (g > 0) myGoalsMap.set(Number(pid), (myGoalsMap.get(Number(pid)) ?? 0) + g);
      }
      for (const og of m.opponentGoals ?? []) {
        const key = og.playerName?.trim();
        if (key) oppGoalsMap.set(key, (oppGoalsMap.get(key) ?? 0) + 1);
      }

      const margin = m.myScore - m.opponentScore;
      if (margin > bestWinMargin) { bestWinMargin = margin; bestWin = m; }
      if (-margin > worstLossMargin) { worstLossMargin = -margin; worstLoss = m; }
    }

    let myTopId: number | null = null, myTopGoals = 0;
    for (const [pid, g] of myGoalsMap) { if (g > myTopGoals) { myTopGoals = g; myTopId = pid; } }
    const myTopScorerName = myTopId != null ? (resolvedPlayers.find(p => p.id === myTopId)?.name ?? null) : null;

    let carrascoName: string | null = null, carrascoGoals = 0;
    for (const [name, g] of oppGoalsMap) { if (g > carrascoGoals) { carrascoGoals = g; carrascoName = name; } }

    let streak = 0;
    let streakType: "vitoria" | "empate" | "derrota" | null = null;
    if (h2hMatches.length > 0) {
      streakType = getMatchResult(h2hMatches[0].myScore, h2hMatches[0].opponentScore);
      for (const m of h2hMatches) {
        if (getMatchResult(m.myScore, m.opponentScore) === streakType) streak++; else break;
      }
    }

    const total = wins + draws + losses;
    return {
      wins, draws, losses, goalsFor, goalsAgainst, total,
      avgPossession: possCount > 0 ? Math.round(totalPoss / possCount) : null,
      avgShotsFor: shotsCount > 0 ? +(totalShotsFor / shotsCount).toFixed(1) : null,
      avgShotsAgainst: shotsCount > 0 ? +(totalShotsAgainst / shotsCount).toFixed(1) : null,
      cleanSheets, cleanSheetsAgainst,
      homeW, homeD, homeL, awayW, awayD, awayL,
      myTopScorerName, myTopGoals, myTopScorerId: myTopId,
      carrascoName, carrascoGoals,
      bestWin, worstLoss,
      streak, streakType,
    };
  }, [h2hMatches, resolvedPlayers]);

  // Posts linked to this match via matchId
  const linkedPosts = useMemo<NewsPost[]>(() => {
    if (!seasonId) return [];
    return getPosts(seasonId).filter((p) => p.matchId === match.id);
  }, [seasonId, match.id]);

  const handleMatchUpdated = (updated: MatchRecord) => {
    setMatch(updated);
    onMatchUpdated?.(updated);
    setIsEditModalOpen(false);
  };

  // Custom crest upload for opponents missing from the club catalog: the
  // uploaded image becomes this team's logo everywhere (saved on the match
  // AND in the global custom-logo map for other matches vs the same team).
  const crestInputRef = useRef<HTMLInputElement>(null);
  const [crestUploading, setCrestUploading] = useState(false);
  const handleCrestFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file || crestUploading) return;
    setCrestUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getEffectiveToken();
      const res = await fetch("/api/storage/uploads/file?folder=clublogos", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "upload failed");
      setCustomTeamLogo(match.opponent, data.url);
      // A crest saved on a match wins over the map, so the season's other
      // matches against this team would go on showing the wrong one.
      // Done first: the parent opens the last match it is told about.
      if (seasonId) {
        const team = match.opponent.trim().toLowerCase();
        for (const m of getMatchesWithDrafts(seasonId)) {
          if (m.id === match.id || !m.opponentLogoUrl || m.opponent.trim().toLowerCase() !== team) continue;
          const other = { ...m, opponentLogoUrl: data.url };
          updateMatch(seasonId, other);
          // With a table position on it, the parent would take it as the current one.
          if (m.tablePositionBefore == null) onMatchUpdated?.(other);
        }
      }
      const updated = { ...match, opponentLogoUrl: data.url };
      if (seasonId) updateMatch(seasonId, updated);
      setMatch(updated);
      onMatchUpdated?.(updated);
    } catch {
      alert(lang === "en" ? "Could not upload the crest. Try again." : lang === "es" ? "No se pudo subir el escudo. Inténtalo de nuevo." : lang === "de" ? "Wappen-Upload fehlgeschlagen. Erneut versuchen." : "Não foi possível enviar o escudo. Tente novamente.");
    } finally { setCrestUploading(false); }
  };

  const result = getMatchResultFull(match.myScore, match.opponentScore, match.penaltyShootout);
  const rs = RESULT_STYLE[result];
  const isHome = match.location !== "fora";
  const oppLogo = resolveOpponentLogo(match.opponent, match.opponentLogoUrl);

  // Dual-club ambient colors for H2H modal
  const oppClubColors = useMemo(() => getClubColors(match.opponent), [match.opponent]);
  const oppPrimary = oppClubColors?.primary ?? "#a78bfa";
  const oppRgb     = hexToRgb(oppPrimary);

  const isRivalWin  = result === "vitoria" && isRival(seasonId ?? "", match.opponent);
  const isRivalLoss = result === "derrota" && isRival(seasonId ?? "", match.opponent);

  useEffect(() => {
    if (isRivalWin) {
      const t = setTimeout(() => setRivalCrestFlipped(true), 300);
      return () => clearTimeout(t);
    }
    setRivalCrestFlipped(false);
    return undefined;
  }, [isRivalWin]);

  const myScore = match.myScore;
  const oppScore = match.opponentScore;

  // Posicionamento: home = meu time à esquerda; away = meu time à direita
  const leftLogoUrl  = isHome ? clubLogoUrl : oppLogo;
  const leftName     = isHome ? clubName    : match.opponent;
  const leftScore    = isHome ? myScore     : oppScore;
  const rightLogoUrl = isHome ? oppLogo     : clubLogoUrl;
  const rightName    = isHome ? match.opponent : clubName;
  const rightScore   = isHome ? oppScore    : myScore;
  const leftWon  = leftScore > rightScore;
  const rightWon = rightScore > leftScore;
  const isDraw   = leftScore === rightScore;

  const glowColor = isRivalWin
    ? "rgba(234,88,12,0.26)"
    : isRivalLoss
      ? "rgba(88,0,0,0.40)"
      : result === "vitoria"
        ? "rgba(16,185,129,0.14)"
        : result === "derrota"
          ? "rgba(239,68,68,0.14)"
          : "rgba(148,163,184,0.06)";

  // Gradiente vem do lado do meu escudo (esquerda=casa, direita=fora)
  // The scoreline is rendered home-left / away-right. The stats block below it
  // must use the SAME order, otherwise each column sits under the other club's
  // name — an away match showed our numbers beneath the opponent's crest.
  // The opponent half of comparison bars was always plain grey. Their crest is
  // the only colour source available for an arbitrary club, so it is sampled
  // once and cached; neutral remains the fallback when the crest yields
  // nothing or the colour would be indistinguishable from ours.
  const opponentColor = useOpponentColor(match.opponent, oppLogo);
  const opponentBarColor = opponentColor ?? "rgba(255,255,255,0.15)";

  const statPair = (mine: number, opp: number, suffix = "") => ({
    leftVal: `${isHome ? mine : opp}${suffix}`,
    rightVal: `${isHome ? opp : mine}${suffix}`,
    leftHigher: mine === opp ? undefined : isHome ? mine > opp : opp > mine,
  });

  const gradientAngle = isHome ? 135 : 225;

  const dateStr = match.date
    ? new Date(match.date + "T12:00:00").toLocaleDateString(matchDateLocale(lang), {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "";

  const motmPlayer =
    match.motmPlayerId != null
      ? resolvedPlayers.find((p) => p.id === match.motmPlayerId)
      : null;
  const motmDisplayName = motmPlayer?.name ?? match.motmPlayerName ?? null;
  const motmPhoto = motmPlayer?.photo;

  const starters = match.starterIds
    .map((id) => resolvedPlayers.find((p) => p.id === id))
    .filter((p): p is SquadPlayer => !!p);

  // A captured PES match with no formation of its own: drawn as the game plan
  // screen showed it (see pesFormationFor).
  const pesShape = useMemo(
    // A draft keeps the server's plain formation only as a stand-in.
    () => ((!match.formation || match.isDraft) && careerId ? pesFormationFor(careerId, match.pesLineups, allPlayers) : null),
    [match.formation, match.isDraft, match.pesLineups, careerId, allPlayers],
  );
  const matchFormation = pesShape
    ? pesShape.formation
    : match.formation && isFormationKey(match.formation)
      ? match.formation
      : undefined;
  const sortedStarterIds = pesShape
    ? pesShape.starterIds
    : matchFormation
      ? match.starterIds
      : pickBestEleven(starters);

  const playerRatings: Record<number, number> = {};
  for (const [pidStr, stats] of Object.entries(match.playerStats)) {
    if (stats.rating > 0) playerRatings[Number(pidStr)] = stats.rating;
  }

  const subs = match.subIds
    .map((id) => resolvedPlayers.find((p) => p.id === id))
    .filter((p): p is SquadPlayer => !!p);

  const myPoss = match.matchStats?.possessionPct ?? 0;
  const oppPoss = myPoss > 0 ? 100 - myPoss : 0;

  const goalsByPlayer: { player: SquadPlayer; goals: GoalEntry[] }[] = [];
  for (const pid of match.starterIds) {
    const stats = match.playerStats[pid];
    const player = resolvedPlayers.find((p) => p.id === pid);
    if (stats && player && stats.goals.length > 0) {
      goalsByPlayer.push({ player, goals: stats.goals });
    }
  }
  for (const pid of match.subIds) {
    const stats = match.playerStats[pid];
    const player = resolvedPlayers.find((p) => p.id === pid);
    if (stats && player && stats.goals.length > 0) {
      goalsByPlayer.push({ player, goals: stats.goals });
    }
  }

  interface SubEvent { goingOff: SquadPlayer; comingOn: SquadPlayer; minute: number }
  const subEvents: SubEvent[] = [];
  for (const sid of match.starterIds) {
    const stats = match.playerStats[sid];
    if (stats?.substituted && stats.substitutedAtMinute != null && stats.substitutedInPlayerId != null) {
      const goingOff = resolvedPlayers.find((p) => p.id === sid);
      const comingOn = resolvedPlayers.find((p) => p.id === stats.substitutedInPlayerId);
      if (goingOff && comingOn) {
        subEvents.push({ goingOff, comingOn, minute: stats.substitutedAtMinute });
      }
    }
  }
  subEvents.sort((a, b) => a.minute - b.minute);

  return (
    <div className="animate-fade-up space-y-5">
      {/* Back + Actions row */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-white/50 hover:text-white/90 transition-colors text-sm font-semibold"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          {t.back}
        </button>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {careerId && h2hMatches.length > 0 && (
            <button
              onClick={() => setShowH2H(true)}
              title={t.h2hTitle}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors text-sm font-semibold"
              style={{
                border: "1px solid rgba(255,255,255,0.09)",
                color: "rgba(255,255,255,0.55)",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = "rgba(255,255,255,0.9)"; (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.05)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = "rgba(255,255,255,0.55)"; (e.currentTarget as HTMLButtonElement).style.background = ""; }}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4" />
              </svg>
              {t.directMatches} ({h2hMatches.length})
            </button>
          )}
          {!isReadOnly && seasonId && (
            <button
              onClick={() => {
                const msg = lang === "en"
                  ? "Delete this match? Every player's stats recorded in it will be reverted. This cannot be undone."
                  : lang === "de"
                  ? "Dieses Spiel löschen? Alle darin erfassten Spielerstatistiken werden zurückgesetzt. Nicht rückgängig zu machen."
                  : lang === "es"
                  ? "¿Eliminar este partido? Las estadísticas de todos los jugadores registradas en él serán revertidas. No se puede deshacer."
                  : "Excluir esta partida? As estatísticas de todos os jogadores registradas nela serão anuladas. Não dá para desfazer.";
                if (!confirm(msg)) return;
                deleteMatch(seasonId, match.id);
                onMatchDeleted?.(match.id);
                onBack();
              }}
              title={lang === "en" ? "Delete match" : lang === "es" ? "Eliminar partido" : lang === "de" ? "Spiel löschen" : "Excluir partida"}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors text-sm font-semibold"
              style={{ border: "1px solid rgba(248,113,113,0.25)", color: "#f87171", background: "rgba(248,113,113,0.08)" }}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
          {!isReadOnly && careerId && seasonId && season && (
            <button
              onClick={() => setIsEditModalOpen(true)}
              title={t.edit}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white/50 hover:text-white/90 hover:bg-white/08 transition-colors text-sm font-semibold"
              style={{ border: "1px solid rgba(255,255,255,0.09)" }}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487a2.1 2.1 0 1 1 2.97 2.97L8.122 19.167 4 20l.833-4.122 12.03-11.391z" />
              </svg>
              {t.edit}
            </button>
          )}
        </div>
      </div>

      {/* H2H Full-Screen Panel */}
      {showH2H && createPortal(
        <div className="fixed inset-0 z-50 flex flex-col" style={{ background: `radial-gradient(ellipse 80% 55% at 5% 18%, rgba(var(--club-primary-rgb),0.22) 0%, transparent 100%), radial-gradient(ellipse 80% 55% at 95% 18%, rgba(${oppRgb},0.22) 0%, transparent 100%), #07040f`, paddingTop: "env(safe-area-inset-top, 0px)" }}>

          {/* ═══════════════════════════════════════════════════════
              STICKY HEADER — logos + record
          ═══════════════════════════════════════════════════════ */}
          <div className="flex-shrink-0" style={{ background: `linear-gradient(90deg, rgba(var(--club-primary-rgb),0.11) 0%, transparent 38%, transparent 62%, rgba(${oppRgb},0.11) 100%)`, boxShadow: "0 8px 40px rgba(0,0,0,0.5)" }}>

            {/* Top bar */}
            <div className="flex items-center justify-between px-5 pt-5 pb-1">
              <span className="text-white/25 text-[9px] font-black uppercase tracking-[0.22em]">{t.h2hTitle}</span>
              <button
                onClick={() => setShowH2H(false)}
                className="w-8 h-8 flex items-center justify-center rounded-xl transition-all active:scale-95"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "rgba(255,255,255,0.45)" }}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Hero: logos + giant W·D·L + bar — collapses on scroll down */}
            <div style={{ overflow: "hidden", maxHeight: h2hHeaderCollapsed ? 0 : "320px", opacity: h2hHeaderCollapsed ? 0 : 1, transition: "max-height 0.32s ease, opacity 0.22s ease", pointerEvents: h2hHeaderCollapsed ? "none" : undefined }}>
            <div className="flex items-center gap-2 px-5 py-4">

              {/* My club */}
              <div className="flex flex-col items-center gap-2 w-20 flex-shrink-0">
                <ClubLogo logoUrl={clubLogoUrl} name={clubName} size={60} />
                <span className="text-white/50 text-[10px] font-semibold text-center leading-tight line-clamp-2 w-full">{clubName}</span>
              </div>

              {/* Centre: numbers + bar + goals */}
              <div className="flex-1 flex flex-col items-center gap-2.5">

                {/* W · D · L giant */}
                <div className="flex items-end gap-5">
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[38px] font-black leading-none tabular-nums" style={{ color: "#34d399", textShadow: "0 0 24px rgba(52,211,153,0.4)" }}>{h2hStats.wins}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: "rgba(52,211,153,0.45)" }}>{t.resultV}</span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[38px] font-black leading-none tabular-nums" style={{ color: "#fbbf24", textShadow: "0 0 24px rgba(251,191,36,0.35)" }}>{h2hStats.draws}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: "rgba(251,191,36,0.45)" }}>{t.resultE}</span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[38px] font-black leading-none tabular-nums" style={{ color: "#f87171", textShadow: "0 0 24px rgba(248,113,113,0.4)" }}>{h2hStats.losses}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: "rgba(248,113,113,0.45)" }}>{t.resultD}</span>
                  </div>
                </div>

                {/* Distribution bar */}
                {h2hStats.total > 0 && (
                  <div className="w-full flex rounded-full overflow-hidden gap-px" style={{ height: 5 }}>
                    {h2hStats.wins > 0 && (
                      <div style={{ width: `${(h2hStats.wins / h2hStats.total) * 100}%`, background: "linear-gradient(90deg,#34d399,#10b981)" }} />
                    )}
                    {h2hStats.draws > 0 && (
                      <div style={{ width: `${(h2hStats.draws / h2hStats.total) * 100}%`, background: "#fbbf24" }} />
                    )}
                    {h2hStats.losses > 0 && (
                      <div style={{ width: `${(h2hStats.losses / h2hStats.total) * 100}%`, background: "linear-gradient(90deg,#f87171,#ef4444)" }} />
                    )}
                  </div>
                )}

                {/* Goals aggregate */}
                <div className="flex items-center gap-2">
                  <span className="text-white font-black text-xl tabular-nums leading-none">{h2hStats.goalsFor}</span>
                  <span className="text-white/25 text-base">⚽</span>
                  <span className="text-white/20 text-lg">—</span>
                  <span className="text-white/25 text-base">⚽</span>
                  <span className="text-white font-black text-xl tabular-nums leading-none">{h2hStats.goalsAgainst}</span>
                </div>

                <span className="text-white/22 text-[9px] tabular-nums">{h2hStats.total} {h2hStats.total !== 1 ? t.confrontoPlural : t.confrontoSingular}</span>
              </div>

              {/* Opponent — crest is clickable to upload a custom one when the
                  team has no logo in the catalog */}
              <div className="flex flex-col items-center gap-2 w-20 flex-shrink-0">
                <OpponentCrestButton
                  src={resolveOpponentLogo(match.opponent, match.opponentLogoUrl)}
                  name={match.opponent}
                  uploading={crestUploading}
                  onPick={() => crestInputRef.current?.click()}
                  title={lang === "en" ? "Add or change this team's crest" : lang === "es" ? "Añadir o cambiar el escudo de este equipo" : lang === "de" ? "Wappen dieses Teams hinzufügen oder ändern" : "Adicionar ou trocar o escudo deste time"}
                />
                <span className="text-white/50 text-[10px] font-semibold text-center leading-tight line-clamp-2 w-full">{match.opponent}</span>
                <input ref={crestInputRef} type="file" accept="image/*" onChange={(e) => { void handleCrestFile(e); }} style={{ display: "none" }} />
              </div>
            </div>

            {/* Streak pill */}
            {h2hStats.streak >= 2 && h2hStats.streakType && (() => {
              const isWin  = h2hStats.streakType === "vitoria";
              const isDraw = h2hStats.streakType === "empate";
              const bg     = isWin ? "rgba(52,211,153,0.1)"  : isDraw ? "rgba(251,191,36,0.1)"  : "rgba(248,113,113,0.1)";
              const border = isWin ? "rgba(52,211,153,0.3)"  : isDraw ? "rgba(251,191,36,0.3)"  : "rgba(248,113,113,0.3)";
              const color  = isWin ? "#34d399"               : isDraw ? "#fbbf24"               : "#f87171";
              const emoji  = isWin ? "🔥" : isDraw ? "➖" : "⚠️";
              const label  = isWin ? t.h2hWinStreak : isDraw ? t.h2hDrawStreak : t.h2hLossStreak;
              return (
                <div className="mx-5 mb-4 flex items-center justify-center gap-2 py-2 px-4 rounded-xl" style={{ background: bg, border: `1px solid ${border}` }}>
                  <span className="text-sm">{emoji}</span>
                  <span className="text-xs font-bold" style={{ color }}>{h2hStats.streak}× {label}</span>
                </div>
              );
            })()}

            </div>{/* end collapsible hero wrapper */}

            {/* Gradient divider — dual club colors */}
            <div style={{ height: 1, background: `linear-gradient(90deg, rgba(var(--club-primary-rgb),0.5) 0%, rgba(255,255,255,0.05) 45%, rgba(255,255,255,0.05) 55%, rgba(${oppRgb},0.5) 100%)` }} />
          </div>

          {/* ═══════════════════════════════════════════════════════
              SCROLLABLE BODY
          ═══════════════════════════════════════════════════════ */}
          <div ref={h2hScrollBodyRef} onScroll={handleH2hBodyScroll} className="flex-1 overflow-y-auto">

            {/* ── SECTION: Comparativo ── */}
            {(h2hStats.avgPossession != null || h2hStats.avgShotsFor != null || h2hStats.total > 0) && (
              <div className="px-5 pt-7 pb-5">
                <p className="text-white/22 text-[9px] font-black uppercase tracking-[0.22em] mb-5">{t.h2hComparison}</p>
                <div className="space-y-5">

                  {/* Club labels row (shown once above bars) */}
                  <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.22)" }}>
                    <span>{clubName}</span>
                    <span>{match.opponent}</span>
                  </div>

                  {/* Gols/jogo */}
                  {h2hStats.total > 0 && (() => {
                    const myAvg  = h2hStats.goalsFor  / h2hStats.total;
                    const oppAvg = h2hStats.goalsAgainst / h2hStats.total;
                    const tot    = myAvg + oppAvg || 1;
                    const myPct  = (myAvg / tot) * 100;
                    const iWin   = myAvg >= oppAvg;
                    return (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-base font-black tabular-nums" style={{ color: iWin ? "var(--club-primary)" : "rgba(255,255,255,0.35)" }}>{myAvg.toFixed(1)}</span>
                          <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.3)" }}>{t.h2hGoalsPerGame}</span>
                          <span className="text-base font-black tabular-nums" style={{ color: !iWin ? oppPrimary : "rgba(255,255,255,0.35)" }}>{oppAvg.toFixed(1)}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden flex" style={{ background: "rgba(255,255,255,0.06)" }}>
                          <div style={{ width: `${myPct}%`,     background: iWin  ? `linear-gradient(90deg,rgba(var(--club-primary-rgb),0.9),rgba(var(--club-primary-rgb),0.45))` : `rgba(var(--club-primary-rgb),0.2)` }} />
                          <div style={{ width: `${100-myPct}%`, background: !iWin ? `linear-gradient(90deg,rgba(${oppRgb},0.45),rgba(${oppRgb},0.9))` : `rgba(${oppRgb},0.18)` }} />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Posse de bola */}
                  {h2hStats.avgPossession != null && (() => {
                    const myPct  = h2hStats.avgPossession!;
                    const oppPct = 100 - myPct;
                    const iWin   = myPct >= oppPct;
                    return (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-base font-black tabular-nums" style={{ color: iWin ? "var(--club-primary)" : "rgba(255,255,255,0.35)" }}>{myPct}%</span>
                          <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.3)" }}>{t.h2hPossession}</span>
                          <span className="text-base font-black tabular-nums" style={{ color: !iWin ? oppPrimary : "rgba(255,255,255,0.35)" }}>{oppPct}%</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden flex" style={{ background: "rgba(255,255,255,0.06)" }}>
                          <div style={{ width: `${myPct}%`,   background: iWin  ? `linear-gradient(90deg,rgba(var(--club-primary-rgb),0.9),rgba(var(--club-primary-rgb),0.45))` : `rgba(var(--club-primary-rgb),0.2)` }} />
                          <div style={{ width: `${oppPct}%`,  background: !iWin ? `linear-gradient(90deg,rgba(${oppRgb},0.45),rgba(${oppRgb},0.9))` : `rgba(${oppRgb},0.18)` }} />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Finalizações */}
                  {h2hStats.avgShotsFor != null && (() => {
                    const sf  = h2hStats.avgShotsFor!;
                    const sa  = h2hStats.avgShotsAgainst!;
                    const tot = sf + sa || 1;
                    const myPct = (sf / tot) * 100;
                    const iWin  = sf >= sa;
                    return (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-base font-black tabular-nums" style={{ color: iWin ? "var(--club-primary)" : "rgba(255,255,255,0.35)" }}>{sf}</span>
                          <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.3)" }}>{t.h2hShots}</span>
                          <span className="text-base font-black tabular-nums" style={{ color: !iWin ? oppPrimary : "rgba(255,255,255,0.35)" }}>{sa}</span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden flex" style={{ background: "rgba(255,255,255,0.06)" }}>
                          <div style={{ width: `${myPct}%`,     background: iWin  ? `linear-gradient(90deg,rgba(var(--club-primary-rgb),0.9),rgba(var(--club-primary-rgb),0.45))` : `rgba(var(--club-primary-rgb),0.2)` }} />
                          <div style={{ width: `${100-myPct}%`, background: !iWin ? `linear-gradient(90deg,rgba(${oppRgb},0.45),rgba(${oppRgb},0.9))` : `rgba(${oppRgb},0.18)` }} />
                        </div>
                      </div>
                    );
                  })()}

                </div>
              </div>
            )}

            {/* ── SECTION: Cenário ── */}
            <div className="px-5 pb-6">
              <div style={{ height: 1, background: `linear-gradient(90deg, rgba(var(--club-primary-rgb),0.25) 0%, rgba(255,255,255,0.04) 45%, rgba(255,255,255,0.04) 55%, rgba(${oppRgb},0.25) 100%)` }} className="mb-6" />
              <p className="text-white/22 text-[9px] font-black uppercase tracking-[0.22em] mb-4">{t.h2hScenario}</p>
              <div className="grid grid-cols-2 gap-2.5">

                {/* Em casa */}
                <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <span className="text-2xl flex-shrink-0">🏠</span>
                  <div>
                    <p className="text-white/30 text-[9px] font-bold uppercase tracking-wide mb-1">{t.h2hHome}</p>
                    <p className="font-black text-sm tabular-nums leading-none">
                      <span style={{ color: "#34d399" }}>{h2hStats.homeW}{t.resultV} </span>
                      <span style={{ color: "#fbbf24" }}>{h2hStats.homeD}{t.resultE} </span>
                      <span style={{ color: "#f87171" }}>{h2hStats.homeL}{t.resultD}</span>
                    </p>
                  </div>
                </div>

                {/* Fora */}
                <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <span className="text-2xl flex-shrink-0">✈️</span>
                  <div>
                    <p className="text-white/30 text-[9px] font-bold uppercase tracking-wide mb-1">{t.h2hAway}</p>
                    <p className="font-black text-sm tabular-nums leading-none">
                      <span style={{ color: "#34d399" }}>{h2hStats.awayW}{t.resultV} </span>
                      <span style={{ color: "#fbbf24" }}>{h2hStats.awayD}{t.resultE} </span>
                      <span style={{ color: "#f87171" }}>{h2hStats.awayL}{t.resultD}</span>
                    </p>
                  </div>
                </div>

                {/* Clean sheets */}
                <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <span className="text-2xl flex-shrink-0">🧤</span>
                  <div>
                    <p className="text-white/30 text-[9px] font-bold uppercase tracking-wide mb-1">{t.h2hCleanSheets}</p>
                    <p className="text-white font-black text-lg tabular-nums leading-none">{h2hStats.cleanSheets}</p>
                  </div>
                </div>

                {/* Aproveitamento */}
                {h2hStats.total > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                    <span className="text-2xl flex-shrink-0">📊</span>
                    <div>
                      <p className="text-white/30 text-[9px] font-bold uppercase tracking-wide mb-1">{t.h2hWinRate}</p>
                      <p className="text-white font-black text-lg tabular-nums leading-none">
                        {Math.round(((h2hStats.wins + h2hStats.draws * 0.5) / h2hStats.total) * 100)}%
                      </p>
                    </div>
                  </div>
                )}

                {/* Maior vitória */}
                {h2hStats.bestWin && (
                  <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(52,211,153,0.05)", border: "1px solid rgba(52,211,153,0.18)" }}>
                    <span className="text-2xl flex-shrink-0">🏆</span>
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: "rgba(52,211,153,0.55)" }}>{t.h2hBiggestWin}</p>
                      <p className="text-white font-black text-lg tabular-nums leading-none">{h2hStats.bestWin.myScore}–{h2hStats.bestWin.opponentScore}</p>
                    </div>
                  </div>
                )}

                {/* Pior derrota */}
                {h2hStats.worstLoss && (
                  <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "rgba(248,113,113,0.05)", border: "1px solid rgba(248,113,113,0.18)" }}>
                    <span className="text-2xl flex-shrink-0">💀</span>
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: "rgba(248,113,113,0.55)" }}>{t.h2hWorstLoss}</p>
                      <p className="text-white font-black text-lg tabular-nums leading-none">{h2hStats.worstLoss.myScore}–{h2hStats.worstLoss.opponentScore}</p>
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* ── SECTION: Destaques ── */}
            {(h2hStats.myTopScorerName || h2hStats.carrascoName) && (
              <div className="px-5 pb-6">
                <div style={{ height: 1, background: `linear-gradient(90deg, rgba(var(--club-primary-rgb),0.25) 0%, rgba(255,255,255,0.04) 45%, rgba(255,255,255,0.04) 55%, rgba(${oppRgb},0.25) 100%)` }} className="mb-6" />
                <p className="text-white/22 text-[9px] font-black uppercase tracking-[0.22em] mb-4">{t.h2hHighlights}</p>
                <div className="flex gap-3">

                  {h2hStats.myTopScorerName && (
                    <div className="flex-1 flex flex-col items-center gap-3 rounded-2xl py-6 px-4" style={{ background: "rgba(52,211,153,0.06)", border: "1px solid rgba(52,211,153,0.2)" }}>
                      <span className="text-[9px] font-black uppercase tracking-[0.18em]" style={{ color: "rgba(52,211,153,0.5)" }}>{t.h2hTopScorer}</span>
                      <PlayerPhoto
                        photo={resolvedPlayers.find(p => p.id === h2hStats.myTopScorerId)?.photo ?? ""}
                        name={h2hStats.myTopScorerName}
                        size={52}
                        borderColor="#34d399"
                      />
                      <div className="text-center">
                        <p className="text-white/90 text-base font-bold leading-tight">{lastName(h2hStats.myTopScorerName)}</p>
                        <p className="text-white/28 text-[10px] mt-0.5 leading-tight truncate">{clubName}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-black text-3xl tabular-nums leading-none" style={{ color: "#34d399" }}>{h2hStats.myTopGoals}</span>
                        <span className="text-xl">⚽</span>
                      </div>
                    </div>
                  )}

                  {h2hStats.carrascoName && (
                    <div className="flex-1 flex flex-col items-center gap-3 rounded-2xl py-6 px-4" style={{ background: "rgba(248,113,113,0.06)", border: "1px solid rgba(248,113,113,0.2)" }}>
                      <span className="text-[9px] font-black uppercase tracking-[0.18em]" style={{ color: "rgba(248,113,113,0.55)" }}>{t.h2hNemesis}</span>
                      <PlayerPhoto
                        photo={getAllCachedPlayers().find(p => p.name.toLowerCase() === h2hStats.carrascoName!.toLowerCase())?.photo ?? ""}
                        name={h2hStats.carrascoName}
                        size={52}
                        borderColor="#f87171"
                      />
                      <div className="text-center">
                        <p className="text-white/90 text-base font-bold leading-tight">{lastName(h2hStats.carrascoName)}</p>
                        <p className="text-white/28 text-[10px] mt-0.5 leading-tight truncate">{match.opponent}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-black text-3xl tabular-nums leading-none" style={{ color: "#f87171" }}>{h2hStats.carrascoGoals}</span>
                        <span className="text-xl">⚽</span>
                      </div>
                    </div>
                  )}

                </div>
              </div>
            )}

            {/* ── SECTION: Histórico ── */}
            <div className="px-5 pb-20">
              <div style={{ height: 1, background: `linear-gradient(90deg, rgba(var(--club-primary-rgb),0.25) 0%, rgba(255,255,255,0.04) 45%, rgba(255,255,255,0.04) 55%, rgba(${oppRgb},0.25) 100%)` }} className="mb-6" />
              <p className="text-white/22 text-[9px] font-black uppercase tracking-[0.22em] mb-4">{t.h2hHistory}</p>

              {h2hMatches.length === 0 && (
                <div className="flex flex-col items-center justify-center py-14 gap-3">
                  <p className="text-white/25 text-sm">{t.noPreviousMatches}</p>
                </div>
              )}

              <div className="space-y-2.5">
                {h2hMatches.map((m, idx) => {
                  const r = getMatchResult(m.myScore, m.opponentScore);
                  const resultLabel = r === "vitoria" ? t.resultV : r === "empate" ? t.resultE : t.resultD;
                  const resultColor = r === "vitoria" ? "#34d399" : r === "empate" ? "#fbbf24" : "#f87171";
                  const resultBg    = r === "vitoria" ? "rgba(52,211,153,0.14)" : r === "empate" ? "rgba(251,191,36,0.14)" : "rgba(248,113,113,0.14)";
                  const dateFormatted = m.date
                    ? new Date(m.date + "T12:00:00").toLocaleDateString(matchDateLocale(lang), { day: "2-digit", month: "short", year: "numeric" })
                    : "—";
                  const competition = [m.tournament, m.stage].filter(Boolean).join(" · ");
                  const isBestWin   = h2hStats.bestWin?.id   === m.id && r === "vitoria";
                  const isWorstLoss = h2hStats.worstLoss?.id === m.id && r === "derrota";
                  const isLatest    = idx === 0;

                  const myScorers: string[] = [];
                  const snapshotMap = m.playerSnapshot ?? {};
                  for (const [pid, ps] of Object.entries(m.playerStats ?? {})) {
                    const numId = Number(pid);
                    const snap  = snapshotMap[numId];
                    const pName = snap?.name ?? resolvedPlayers.find(p => p.id === numId)?.name;
                    for (const g of ps.goals ?? []) {
                      myScorers.push(`${lastName(pName ?? "?")} ${g.minute}'`);
                    }
                  }
                  const oppScorers = (m.opponentGoals ?? [])
                    .filter(og => og.playerName)
                    .map(og => `${lastName(og.playerName!)} ${og.minute}'`);

                  return (
                    <button
                      key={m.id}
                      onClick={() => { setShowH2H(false); onSelectMatch?.(m); }}
                      className="w-full text-left rounded-2xl overflow-hidden transition-all active:scale-[0.99]"
                      style={{
                        background: isBestWin ? "rgba(52,211,153,0.04)" : isWorstLoss ? "rgba(248,113,113,0.04)" : "rgba(255,255,255,0.025)",
                        border: `1px solid ${isBestWin ? "rgba(52,211,153,0.22)" : isWorstLoss ? "rgba(248,113,113,0.22)" : "rgba(255,255,255,0.07)"}`,
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.05)"; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = isBestWin ? "rgba(52,211,153,0.04)" : isWorstLoss ? "rgba(248,113,113,0.04)" : "rgba(255,255,255,0.025)"; }}
                    >
                      {/* Main row */}
                      <div className="flex items-center gap-3.5 px-4 py-3.5">

                        {/* Result chip — winner's crest */}
                        <div className="w-10 h-10 rounded-xl flex-shrink-0 flex items-center justify-center overflow-hidden" style={{ background: resultBg, border: `1px solid ${resultColor}30` }}>
                          {r === "empate" ? (
                            <div className="flex items-center gap-0.5">
                              <ClubLogo logoUrl={clubLogoUrl} name={clubName} size={18} />
                              <ClubLogo logoUrl={oppLogo} name={match.opponent} size={18} />
                            </div>
                          ) : r === "vitoria" ? (
                            <ClubLogo logoUrl={clubLogoUrl} name={clubName} size={30} />
                          ) : (
                            <ClubLogo logoUrl={oppLogo} name={match.opponent} size={30} />
                          )}
                        </div>

                        {/* Score */}
                        <div className="font-black text-2xl tabular-nums text-white leading-none w-14 text-center flex-shrink-0">
                          {m.myScore}–{m.opponentScore}
                        </div>

                        {/* Date + competition */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-white/55 text-sm font-medium">{dateFormatted}</span>
                            {isLatest && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-md font-bold" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.32)" }}>
                                {t.h2hLatest}
                              </span>
                            )}
                            {isBestWin && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-md font-bold" style={{ background: "rgba(52,211,153,0.14)", color: "#34d399" }}>🏆</span>
                            )}
                            {isWorstLoss && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-md font-bold" style={{ background: "rgba(248,113,113,0.14)", color: "#f87171" }}>💀</span>
                            )}
                          </div>
                          {competition && (
                            <p className="text-white/28 text-xs truncate mt-0.5">{competition}</p>
                          )}
                        </div>

                        <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ color: "rgba(255,255,255,0.18)" }}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </div>

                      {/* Scorers footer */}
                      {(myScorers.length > 0 || oppScorers.length > 0) && (
                        <div className="px-4 pb-3.5 -mt-1 space-y-0.5">
                          {myScorers.length > 0 && (
                            <p className="text-[10px] leading-relaxed truncate" style={{ color: "rgba(255,255,255,0.38)" }}>
                              ⚽ {myScorers.join("  ·  ")}
                            </p>
                          )}
                          {oppScorers.length > 0 && (
                            <p className="text-[10px] leading-relaxed truncate" style={{ color: "rgba(248,113,113,0.48)" }}>
                              ⚽ {oppScorers.join("  ·  ")}
                            </p>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>,
        document.body,
      )}

      {isEditModalOpen && careerId && seasonId && season && (
        <RegistrarPartidaModal
          careerId={careerId}
          seasonId={seasonId}
          season={season}
          clubName={clubName}
          clubLogoUrl={clubLogoUrl}
          allPlayers={squadPlayers ?? allPlayers}
          globalPlayers={allPlayers}
          competitions={competitions}
          editMatch={match}
          onMatchAdded={() => {}}
          onMatchUpdated={handleMatchUpdated}
          onClose={() => setIsEditModalOpen(false)}
        />
      )}

      {/* Main 2-col layout: pitch left, info right */}
      <div className="grid gap-5 items-start grid-cols-1 lg:grid-cols-[320px_1fr]">

        {/* LEFT: Pitch */}
        <div>
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2">{t.startersSection}</p>
          {starters.length > 0 ? (
            <FootballPitch
              players={resolvedPlayers}
              starterIds={sortedStarterIds}
              ratings={playerRatings}
              formation={matchFormation ?? DEFAULT_FORMATION}
              onPlayerClick={setSelectedPlayer}
              className="w-full"
            />
          ) : (
            <div
              className="rounded-2xl flex items-center justify-center py-16"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <span className="text-white/25 text-sm">{t.noStartersRegistered}</span>
            </div>
          )}
        </div>

        {/* RIGHT: All match info */}
        <div className="space-y-4">

          {/* Match header */}
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: isRivalWin
                ? `linear-gradient(${gradientAngle}deg, rgba(154,52,18,0.30) 0%, rgba(234,88,12,0.08) 55%, rgba(0,0,0,0.18) 100%)`
                : isRivalLoss
                  ? `linear-gradient(${gradientAngle}deg, rgba(40,0,0,0.55) 0%, rgba(88,0,0,0.20) 60%, rgba(0,0,0,0.25) 100%)`
                  : `linear-gradient(${gradientAngle}deg, ${glowColor} 0%, rgba(255,255,255,0.02) 55%)`,
              border: isRivalWin
                ? "1px solid rgba(249,115,22,0.60)"
                : isRivalLoss
                  ? "1px solid rgba(127,29,29,0.65)"
                  : "1px solid rgba(255,255,255,0.08)",
            }}
          >
        {/* Meta */}
        <div className="flex items-center justify-between flex-wrap px-5 pt-4 pb-1 gap-3">
          <div className="flex items-center gap-2">
            <span className="opacity-50 text-sm" title={getLocationLabel(lang, match.location)}>
              {LOCATION_ICONS[match.location]}
            </span>
            {match.tournament && (
              <span className="text-white/65 text-sm font-semibold">{match.tournament}</span>
            )}
            {match.stage && <span className="text-white/30 text-xs">{match.stage}</span>}
            {match.tablePositionBefore != null && (
              <span className="text-white/20 text-xs">· #{match.tablePositionBefore}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-white/30 text-xs capitalize">{dateStr}</span>
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-black tracking-widest"
              style={{ background: rs.bg, color: rs.color }}
            >
              {getResultPill(lang, result)}
            </span>
          </div>
        </div>

        {/* Clássico banner */}
        {(isRivalWin || isRivalLoss) && (
          <div style={{
            textAlign: "center",
            padding: "7px 20px",
            fontSize: 11,
            fontVariant: "small-caps",
            letterSpacing: "0.09em",
            fontWeight: 700,
            background: isRivalWin ? "rgba(154,52,18,0.30)" : "rgba(40,0,0,0.45)",
            color: isRivalWin ? "#fb923c" : "#fca5a5",
            borderTop: isRivalWin ? "1px solid rgba(249,115,22,0.2)" : "1px solid rgba(127,29,29,0.3)",
            borderBottom: isRivalWin ? "1px solid rgba(249,115,22,0.2)" : "1px solid rgba(127,29,29,0.3)",
          }}>
            {isRivalWin ? t.classicWin : t.classicLoss}
          </div>
        )}

        {/* Score */}
        <div className="flex items-center gap-4 px-5 py-5">
          {/* Left team */}
          <div className="flex flex-col items-center gap-2 flex-1 min-w-0">
            <div style={{
              transform: isRivalWin && !isHome ? (rivalCrestFlipped ? "rotate(180deg)" : "rotate(0deg)") : "none",
              transition: isRivalWin && !isHome ? "transform 0.6s cubic-bezier(0.34,1.56,0.64,1)" : undefined,
              opacity: isRivalLoss && isHome ? 0.4 : 1,
            }}>
              <ClubLogo logoUrl={leftLogoUrl} name={leftName} size={72} />
            </div>
            <span className="text-white/70 text-sm font-bold text-center leading-tight">{leftName}</span>
          </div>

          <div className="flex flex-col items-center gap-2 flex-shrink-0">
            <div className="flex items-center gap-3">
              <span
                className="text-5xl font-black tabular-nums leading-none"
                style={{
                  color: isDraw
                    ? "rgba(255,255,255,0.85)"
                    : isRivalWin
                      ? (isHome ? "#f97316" : "rgba(255,255,255,0.15)")
                      : isRivalLoss
                        ? (isHome ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.85)")
                        : leftWon ? rs.color : "rgba(255,255,255,0.2)",
                }}
              >
                {leftScore}
              </span>
              <span className="text-2xl font-light" style={{ color: "rgba(255,255,255,0.15)" }}>:</span>
              <span
                className="text-5xl font-black tabular-nums leading-none"
                style={{
                  color: isDraw
                    ? "rgba(255,255,255,0.85)"
                    : isRivalWin
                      ? (!isHome ? "#f97316" : "rgba(255,255,255,0.15)")
                      : isRivalLoss
                        ? (!isHome ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.85)")
                        : rightWon ? rs.color : "rgba(255,255,255,0.2)",
                }}
              >
                {rightScore}
              </span>
            </div>

            {/* Extra time / penalty score */}
            {match.hasExtraTime && !match.penaltyShootout && (
              <span className="text-xs font-semibold" style={{ color: "rgba(251,191,36,0.75)" }}>{t.afterExtraTime}</span>
            )}
            {match.penaltyShootout && (() => {
              const leftPen = isHome ? match.penaltyShootout.myScore : match.penaltyShootout.opponentScore;
              const rightPen = isHome ? match.penaltyShootout.opponentScore : match.penaltyShootout.myScore;
              const penWon = leftPen > rightPen;
              return (
                <div className="flex flex-col items-center gap-0.5 mt-1">
                  <span className="text-[10px] font-medium" style={{ color: "rgba(192,132,252,0.55)" }}>{t.penaltiesLabel}</span>
                  <span
                    className="text-xl font-black tabular-nums leading-none"
                    style={{ color: "rgba(192,132,252,0.9)", letterSpacing: "0.04em" }}
                  >
                    {leftPen} × {rightPen}
                  </span>
                  <span className="text-[10px] font-medium" style={{ color: penWon ? "rgba(52,211,153,0.7)" : "rgba(248,113,113,0.7)" }}>
                    {penWon ? `${leftName} ${t.winsOnPenalties}` : `${rightName} ${t.winsOnPenalties}`}
                  </span>
                </div>
              );
            })()}

            {/* Goal scorers — two-column layout */}
            {(goalsByPlayer.length > 0 || (match.opponentGoals?.length ?? 0) > 0) && (() => {
              const myGoalEntries = goalsByPlayer
                .flatMap((entry) =>
                  entry.goals.map((g) => ({
                    name: lastName(entry.player.name),
                    minute: g.minute,
                    isPenalty: g.goalType === "penalti",
                  }))
                )
                .sort((a, b) => a.minute - b.minute);
              const oppGoalEntries = (match.opponentGoals ?? [])
                .map((g) => ({ name: g.playerName ? lastName(g.playerName) : match.opponent.split(" ")[0], minute: g.minute, isPenalty: false }))
                .sort((a, b) => a.minute - b.minute);
              const leftGoals = isHome ? myGoalEntries : oppGoalEntries;
              const rightGoals = isHome ? oppGoalEntries : myGoalEntries;
              return (
                <div className="flex gap-3 mt-1.5 w-full">
                  {/* Left team goals — name right, minute left */}
                  <div className="flex-1 flex flex-col items-end gap-0.5">
                    {leftGoals.map((g, i) => (
                      <div key={i} className="flex items-baseline justify-between gap-2 text-[10px] text-white/50 leading-tight w-full">
                        <span className="shrink-0">{g.minute}&apos;{g.isPenalty ? ` ${t.penaltyMarker}` : ""}</span>
                        <span>{g.name}</span>
                      </div>
                    ))}
                  </div>
                  {/* Thin vertical divider */}
                  <div className="w-px self-stretch bg-white/10 flex-shrink-0" />
                  {/* Right team goals — name left, minute right */}
                  <div className="flex-1 flex flex-col items-start gap-0.5">
                    {rightGoals.map((g, i) => (
                      <div key={i} className="flex items-baseline justify-between gap-2 text-[10px] text-white/50 leading-tight w-full">
                        <span>{g.name}</span>
                        <span className="shrink-0">{g.minute}&apos;{g.isPenalty ? ` ${t.penaltyMarker}` : ""}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Right team */}
          <div className="flex flex-col items-center gap-2 flex-1 min-w-0">
            <div style={{
              transform: isRivalWin && isHome ? (rivalCrestFlipped ? "rotate(180deg)" : "rotate(0deg)") : "none",
              transition: isRivalWin && isHome ? "transform 0.6s cubic-bezier(0.34,1.56,0.64,1)" : undefined,
              opacity: isRivalLoss && !isHome ? 0.4 : 1,
            }}>
              <ClubLogo logoUrl={rightLogoUrl} name={rightName} size={72} />
            </div>
            <span className="text-white/70 text-sm font-bold text-center leading-tight">{rightName}</span>
          </div>
        </div>

        {/* MOTM */}
        {motmDisplayName && (
          <div
            className="mx-5 mb-4 flex items-center gap-3 rounded-xl px-4 py-2.5"
            style={{ background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.15)" }}
          >
            <span className="text-sm">⭐</span>
            <span className="text-xs font-semibold" style={{ color: "#fbbf24" }}>{t.motmBadge}</span>
            <div className="flex items-center gap-2 ml-auto">
              <PlayerPhoto photo={motmPhoto ?? ""} name={motmDisplayName} size={28} borderColor="#fbbf24" />
              <span className="text-white/80 text-sm font-bold">{motmDisplayName}</span>
              {motmPlayer && (match.playerStats[motmPlayer.id]?.rating ?? 0) > 0 && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded" style={{ background: "#fbbf24", color: "#000" }}>
                  {match.playerStats[motmPlayer.id].rating.toFixed(1)}
                </span>
              )}
            </div>
          </div>
        )}
          </div>

          {/* Stats + subs + bench */}
          <div className="flex flex-col gap-4">

          {/* Match stats */}
          {(myPoss > 0
            || (match.matchStats?.myShots ?? 0) > 0 || (match.matchStats?.opponentShots ?? 0) > 0
            || (match.matchStats?.myShotsOnTarget ?? 0) > 0 || (match.matchStats?.opponentShotsOnTarget ?? 0) > 0
            || (match.matchStats?.myPassAttempts ?? 0) > 0 || (match.matchStats?.opponentPassAttempts ?? 0) > 0
            || (match.matchStats?.myPassAccuracy ?? 0) > 0 || (match.matchStats?.opponentPassAccuracy ?? 0) > 0
            || (match.matchStats?.myDuels ?? 0) > 0 || (match.matchStats?.opponentDuels ?? 0) > 0
            || (match.matchStats?.myCorners ?? 0) > 0 || (match.matchStats?.opponentCorners ?? 0) > 0
            || (match.matchStats?.myFouls ?? 0) > 0 || (match.matchStats?.opponentFouls ?? 0) > 0
            || (match.matchStats?.myOffsides ?? 0) > 0 || (match.matchStats?.opponentOffsides ?? 0) > 0
          ) && (
            <div
              className="rounded-2xl p-4 space-y-3"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase">{t.statsDetail}</p>

              {/* Team labels */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-white/60 w-10 text-right truncate">{leftName.split(" ")[0]}</span>
                <span className="flex-1" />
                <span className="text-xs font-bold text-white/60 w-10 truncate">{rightName.split(" ")[0]}</span>
              </div>

              {myPoss > 0 && (
                <div className="space-y-1.5">
                  <StatRow
                    label={t.possessionStat}
                    {...statPair(myPoss, oppPoss, "%")}
                  />
                  <div className="flex rounded-full overflow-hidden" style={{ height: 5 }}>
                    <div
                      style={{
                        width: `${isHome ? myPoss : oppPoss}%`,
                        background: isHome ? "var(--club-primary)" : opponentBarColor,
                        transition: "width 0.4s",
                      }}
                    />
                    <div style={{ width: 2, background: "rgba(0,0,0,0.5)", flexShrink: 0 }} />
                    <div style={{ flex: 1, background: isHome ? opponentBarColor : "var(--club-primary)" }} />
                  </div>
                </div>
              )}

              {((match.matchStats?.myShots ?? 0) > 0 || (match.matchStats?.opponentShots ?? 0) > 0) && (
                <StatRow
                  label={t.shotsStat}
                  {...statPair(match.matchStats?.myShots ?? 0, match.matchStats?.opponentShots ?? 0)}
                />
              )}

              {((match.matchStats?.myShotsOnTarget ?? 0) > 0 || (match.matchStats?.opponentShotsOnTarget ?? 0) > 0) && (
                <StatRow
                  label={t.shotsOnTargetStat}
                  {...statPair(match.matchStats?.myShotsOnTarget ?? 0, match.matchStats?.opponentShotsOnTarget ?? 0)}
                />
              )}

              {((match.matchStats?.myPassAttempts ?? 0) > 0 || (match.matchStats?.opponentPassAttempts ?? 0) > 0) && (
                <StatRow
                  label={t.passAttemptsStat}
                  {...statPair(match.matchStats?.myPassAttempts ?? 0, match.matchStats?.opponentPassAttempts ?? 0)}
                />
              )}

              {((match.matchStats?.myPassAccuracy ?? 0) > 0 || (match.matchStats?.opponentPassAccuracy ?? 0) > 0) && (
                <StatRow
                  label={t.passAccuracyStat}
                  {...statPair(match.matchStats?.myPassAccuracy ?? 0, match.matchStats?.opponentPassAccuracy ?? 0, "%")}
                />
              )}

              {((match.matchStats?.myDuels ?? 0) > 0 || (match.matchStats?.opponentDuels ?? 0) > 0) && (
                <StatRow
                  label={t.duelsStat}
                  {...statPair(match.matchStats?.myDuels ?? 0, match.matchStats?.opponentDuels ?? 0)}
                />
              )}

              {((match.matchStats?.myCorners ?? 0) > 0 || (match.matchStats?.opponentCorners ?? 0) > 0) && (
                <StatRow
                  label={t.cornersStat}
                  {...statPair(match.matchStats?.myCorners ?? 0, match.matchStats?.opponentCorners ?? 0)}
                />
              )}

              {((match.matchStats?.myFouls ?? 0) > 0 || (match.matchStats?.opponentFouls ?? 0) > 0) && (
                <StatRow
                  label={t.foulsStat}
                  {...statPair(match.matchStats?.myFouls ?? 0, match.matchStats?.opponentFouls ?? 0)}
                />
              )}

              {((match.matchStats?.myOffsides ?? 0) > 0 || (match.matchStats?.opponentOffsides ?? 0) > 0) && (
                <StatRow
                  label={t.offsidesStat}
                  {...statPair(match.matchStats?.myOffsides ?? 0, match.matchStats?.opponentOffsides ?? 0)}
                />
              )}
            </div>
          )}

          {/* Substitutions */}
          {subEvents.length > 0 && (
            <div
              className="rounded-2xl p-4"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">{t.substitutions}</p>
              <div className="space-y-3">
                {subEvents.map((ev, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-[10px] text-white/30 tabular-nums w-6 text-right flex-shrink-0">
                      {ev.minute}&apos;
                    </span>
                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                      {/* Entrou */}
                      <button
                        onClick={() => setSelectedPlayer(ev.comingOn)}
                        className="flex items-center gap-1.5 hover:opacity-80 transition-opacity text-left"
                      >
                        <span className="text-green-400 text-[9px] font-bold w-10 text-right flex-shrink-0">{t.subIn}</span>
                        <PlayerPhoto photo={ev.comingOn.photo} name={ev.comingOn.name} size={22} borderColor={
                          (match.playerStats[ev.comingOn.id]?.rating ?? 0) > 0
                            ? ratingColor(match.playerStats[ev.comingOn.id].rating)
                            : "rgba(255,255,255,0.25)"
                        } />
                        <span className="text-white/75 text-xs font-semibold truncate">{ev.comingOn.name}</span>
                        {(match.playerStats[ev.comingOn.id]?.rating ?? 0) > 0 && (
                          <span className="ml-auto text-[10px] font-bold flex-shrink-0" style={{ color: ratingColor(match.playerStats[ev.comingOn.id].rating) }}>
                            {match.playerStats[ev.comingOn.id].rating.toFixed(1)}
                          </span>
                        )}
                      </button>
                      {/* Saiu */}
                      <button
                        onClick={() => setSelectedPlayer(ev.goingOff)}
                        className="flex items-center gap-1.5 hover:opacity-80 transition-opacity text-left"
                      >
                        <span className="text-red-400 text-[9px] font-bold w-10 text-right flex-shrink-0">{t.subOut}</span>
                        <PlayerPhoto photo={ev.goingOff.photo} name={ev.goingOff.name} size={22} borderColor={
                          (match.playerStats[ev.goingOff.id]?.rating ?? 0) > 0
                            ? ratingColor(match.playerStats[ev.goingOff.id].rating)
                            : "rgba(255,255,255,0.25)"
                        } />
                        <span className="text-white/40 text-xs truncate">{ev.goingOff.name}</span>
                        {(match.playerStats[ev.goingOff.id]?.rating ?? 0) > 0 && (
                          <span className="ml-auto text-[10px] font-bold flex-shrink-0" style={{ color: ratingColor(match.playerStats[ev.goingOff.id].rating) }}>
                            {match.playerStats[ev.goingOff.id].rating.toFixed(1)}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unused subs */}
          {subs.filter((s) => !subEvents.some((ev) => ev.comingOn.id === s.id)).length > 0 && (
            <div
              className="rounded-2xl p-4"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">{t.bench}</p>
              <div className="space-y-2">
                {subs
                  .filter((s) => !subEvents.some((ev) => ev.comingOn.id === s.id))
                  .map((player) => (
                    <button
                      key={player.id}
                      onClick={() => setSelectedPlayer(player)}
                      className="flex items-center gap-2 w-full hover:opacity-80 transition-opacity"
                    >
                      <PlayerPhoto
                        photo={player.photo}
                        name={player.name}
                        size={28}
                        borderColor="rgba(255,255,255,0.2)"
                      />
                      <span className="text-white/50 text-xs font-semibold">{player.name}</span>
                      <span className="text-white/20 text-[10px] ml-auto">{player.positionPtBr}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          </div>

          {/* Ratings table (all players who played) */}
          {(starters.length > 0 || subs.filter((s) => subEvents.some((ev) => ev.comingOn.id === s.id)).length > 0) && (
        <div
          className="rounded-2xl overflow-hidden"
          style={{ border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)", background: "rgba(255,255,255,0.02)" }}>
            <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase">{t.playerRatings}</p>
          </div>
          <div className="divide-y" style={{ "--tw-divide-opacity": 1 } as React.CSSProperties}>
            {[
              ...starters,
              ...subs.filter((s) => subEvents.some((ev) => ev.comingOn.id === s.id)),
            ]
              .sort((a, b) => {
                const ra = match.playerStats[a.id]?.rating ?? 0;
                const rb = match.playerStats[b.id]?.rating ?? 0;
                return rb - ra;
              })
              .map((player) => {
                const stats = match.playerStats[player.id];
                const rating = stats?.rating ?? 0;
                const color = rating > 0 ? ratingColor(rating) : undefined;
                const mins = stats ? calcMinutes(player.id, stats, match) : 0;
                return (
                  <button
                    key={player.id}
                    onClick={() => setSelectedPlayer(player)}
                    className="w-full flex items-center gap-3 px-5 py-2.5 hover:bg-white/[0.03] transition-colors text-left"
                    style={{ borderColor: "rgba(255,255,255,0.05)" }}
                  >
                    <PlayerPhoto photo={player.photo} name={player.name} size={32} borderColor={color ?? "rgba(255,255,255,0.15)"} />
                    <div className="flex-1 min-w-0">
                      <p className="text-white/80 text-sm font-semibold truncate">{player.name}</p>
                      <p className="text-white/30 text-[10px]">
                        {player.positionPtBr}
                        {mins > 0 && <span> · {mins}&apos;</span>}
                        {stats?.goals && stats.goals.length > 0 && (
                          <span className="ml-1">· {stats.goals.length} ⚽</span>
                        )}
                        {stats?.yellowCard && !stats?.yellowCard2 && <span className="ml-1">🟨</span>}
                        {stats?.yellowCard2 && <span className="ml-1">🟨🟨</span>}
                        {stats?.redCard && !stats?.yellowCard2 && <span className="ml-1">🟥</span>}
                      </p>
                    </div>
                    {rating > 0 ? (
                      <span
                        className="text-sm font-black tabular-nums px-2.5 py-1 rounded-lg"
                        style={{ background: ratingBg(rating), color: ratingColor(rating) }}
                      >
                        {rating.toFixed(1)}
                      </span>
                    ) : (
                      <span className="text-white/15 text-sm">—</span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
          )}

        </div>
      </div>

      {/* ── PES: both line-ups from the game plan ── */}
      {match.pesLineups && <PesLineupsPanel lineups={match.pesLineups} ownPlayers={allPlayers} onPlayerClick={setSelectedPlayer} starterIds={match.starterIds} ratings={Object.fromEntries(Object.entries(match.playerStats ?? {}).map(([k, s]) => [Number(k), s?.rating ?? 0]))} />}

      {/* ── Pictures kept during the match, from the capture client ── */}
      {seasonId && <MatchGallery seasonId={seasonId} matchId={match.id} />}

      {/* ── Linked news section ── */}
      {linkedPosts.length > 0 && (
        <div className="space-y-3">
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase px-1">
            📰 {lang === "de" ? "Verknüpfte Nachrichten" : lang === "en" ? "Linked News" : "Notícias da Partida"}
          </p>
          <div className="space-y-3">
            {linkedPosts.map((post) => (
              <LinkedNewsCard
                key={post.id}
                post={post}
                onClick={() => onNavigateToPost?.(post.id)}
                lang={lang}
              />
            ))}
          </div>
        </div>
      )}

      {/* Penalty kicks detail */}
      {match.penaltyShootout && (match.penaltyShootout.kicks.length > 0 || (match.penaltyShootout.goalkeeperSaves ?? 0) > 0) && (
        <div
          className="mx-4 mb-4 rounded-2xl p-4 space-y-3"
          style={{ background: "rgba(168,85,247,0.06)", border: "1px solid rgba(168,85,247,0.18)" }}
        >
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold tracking-widest uppercase" style={{ color: "rgba(192,132,252,0.6)" }}>{t.penaltyKickers}</p>
            {(match.penaltyShootout?.goalkeeperSaves ?? 0) > 0 && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-lg" style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80" }}>
                🧤 {match.penaltyShootout!.goalkeeperSaves} {match.penaltyShootout!.goalkeeperSaves !== 1 ? t.penDefesaPlural : t.penDefesaSingular}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            {match.penaltyShootout.kicks.map((kick, i) => {
              const kPlayer = kick.playerId != null ? resolvedPlayers.find((p) => p.id === kick.playerId) : null;
              const kName = kPlayer ? kPlayer.name : t.unknownPlayer;
              return (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-white/20 text-xs w-4 flex-shrink-0 tabular-nums">{i + 1}.</span>
                  <span className="text-white/70 text-xs flex-1 font-medium">{kName}</span>
                  <span
                    className="text-xs font-bold px-2 py-0.5 rounded-lg"
                    style={{
                      background: kick.scored ? "rgba(34,197,94,0.18)" : "rgba(239,68,68,0.18)",
                      color: kick.scored ? "#4ade80" : "#f87171",
                    }}
                  >
                    {kick.scored ? t.penGoal : t.penMiss}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Observations */}
      {match.observations && (
        <div
          className="mx-4 mb-4 rounded-2xl p-4 space-y-2"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase">{t.observationsLabel}</p>
          <p className="text-white/60 text-sm leading-relaxed whitespace-pre-wrap">{match.observations}</p>
        </div>
      )}

      {/* Player detail panel */}
      {selectedPlayer && (
        <PlayerDetailPanel
          player={selectedPlayer}
          match={match}
          allPlayers={resolvedPlayers}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
    </div>
  );
}
