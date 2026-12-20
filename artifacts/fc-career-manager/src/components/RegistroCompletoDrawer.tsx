import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import { StatScanner } from "./StatScanner";
import { useLang } from "@/hooks/useLang";
import type { Lang } from "@/hooks/useLang";
import type { ScanTab } from "@/lib/statScannerConfig";
import { getUserPlan, getPlanLimits } from "@/lib/userPlan";
import { useIsPes } from "@/hooks/useCareerGame";
import { PES_FIELDS, PES_GROUPS, PES_GROUP_LABEL, pesLabel, type PesGroup } from "@/lib/pesStats";

interface Props {
  playerName: string;
  isGK: boolean;
  stats: PlayerMatchStats;
  onUpdate: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
  nextPlayerName?: string;
  scanQueuePos?: { current: number; total: number };
  autoOpenScanner?: boolean;
}

type DrawerTab = "resumo" | "posse" | "finalizacoes" | "passes" | "defesa" | "gl";

// ─── i18n ─────────────────────────────────────────────────────────────────────

const DRAWER_UI: Record<Lang, {
  title: string;
  scan: string;
  scanLocked: string;
  confirm: string;
  nextPlayer: string;
  // section titles
  general: string;
  duelsAndFouls: string;
  possessionAndDistance: string;
  dribbleType: string;
  shotType: string;
  crosses: string;
  underPressure: string;
  standingTacklesSection: string;
  slidingTacklesSection: string;
  other: string;
  duels: string;
  penalties: string;
  savedShotType: string;
}> = {
  pt: {
    title: "Registro Completo",
    scan: "📷 Escanear",
    scanLocked: "Disponível apenas no Ultra",
    confirm: "Confirmar",
    nextPlayer: "Próximo jogador →",
    general: "Geral",
    duelsAndFouls: "Disputas & Faltas",
    possessionAndDistance: "Posse & Distância",
    dribbleType: "Tipo de Condução",
    shotType: "Tipo de Finalização",
    crosses: "Cruzamentos",
    underPressure: "Sob Pressão",
    standingTacklesSection: "Disputas em Pé",
    slidingTacklesSection: "Carrinhos",
    other: "Outras",
    duels: "Duelos",
    penalties: "Pênaltis",
    savedShotType: "Tipo de Finalização Defendida",
  },
  en: {
    title: "Full Stats",
    scan: "📷 Scan",
    scanLocked: "Available on Ultra only",
    confirm: "Confirm",
    nextPlayer: "Next player →",
    general: "General",
    duelsAndFouls: "Duels & Fouls",
    possessionAndDistance: "Possession & Distance",
    dribbleType: "Dribble Type",
    shotType: "Shot Type",
    crosses: "Crosses",
    underPressure: "Under Pressure",
    standingTacklesSection: "Standing Tackles",
    slidingTacklesSection: "Sliding Tackles",
    other: "Other",
    duels: "Duels",
    penalties: "Penalties",
    savedShotType: "Saved Shot Type",
  },
  de: {
    title: "Vollständige Stats",
    scan: "📷 Scannen",
    scanLocked: "Nur im Ultra-Plan verfügbar",
    confirm: "Bestätigen",
    nextPlayer: "Nächster Spieler →",
    general: "Allgemein",
    duelsAndFouls: "Zweikämpfe & Fouls",
    possessionAndDistance: "Ballbesitz & Distanz",
    dribbleType: "Dribbling-Typ",
    shotType: "Schusstyp",
    crosses: "Flanken",
    underPressure: "Unter Druck",
    standingTacklesSection: "Stehende Zweikämpfe",
    slidingTacklesSection: "Grätsche",
    other: "Sonstiges",
    duels: "Duelle",
    penalties: "Elfmeter",
    savedShotType: "Verteidigter Schusstyp",
  },
  es: {
    title: "Estadísticas completas",
    scan: "📷 Escanear",
    scanLocked: "Disponible solo en Ultra",
    confirm: "Confirmar",
    nextPlayer: "Siguiente jugador →",
    general: "General",
    duelsAndFouls: "Duelos y faltas",
    possessionAndDistance: "Posesión y distancia",
    dribbleType: "Tipo de conducción",
    shotType: "Tipo de remate",
    crosses: "Centros",
    underPressure: "Bajo presión",
    standingTacklesSection: "Entradas en pie",
    slidingTacklesSection: "Entradas en plancha",
    other: "Otros",
    duels: "Duelos",
    penalties: "Penaltis",
    savedShotType: "Tipo de remate detenido",
  },
};

const FIELD_LABELS: Record<Lang, Record<string, string>> = {
  pt: {
    // Resumo
    assists: "Assistências",
    shots: "Finalizações",
    shotsOnTargetPct: "Precisão nas finalizações (%)",
    passes: "Passes",
    passAccuracy: "Precisão nos passes (%)",
    dribbles: "Dribles",
    dribblesShortPct: "Taxa de dribles certos (%)",
    dividasTotal: "Divididas",
    dividasTotalWonPct: "Taxa de divididas ganhas (%)",
    offsides: "Impedimentos",
    foulsCommitted: "Faltas cometidas",
    foulsSuffered: "Faltas sofridas",
    ballLosses: "Perdas de posse de bola",
    minutesPlayed: "Minutos jogados",
    distanceDribbled: "Distância percorrida (km)",
    // Posse
    possession: "Posse de bola (%)",
    dribblesShort: "Dribles completos",
    tacklesLost: "Divididas perdidas",
    cornersWon: "Escanteios conquistados",
    penaltiesSuffered: "Pênaltis sofridos",
    dribbleAssists: "Assistências de dribles",
    conductionNormalPct: "Condução normal (%)",
    conductionProtectedPct: "Condução com proteção (%)",
    conductionLateralPct: "Condução lateral (%)",
    conductionAgilePct: "Condução agilidade (%)",
    // Finalizações
    goalsNoPenalty: "Gols (sem pênalti)",
    xGNoPenalty: "Gols esperados (sem pênalti)",
    shotsOnTarget: "Certas",
    shotsErradas: "Erradas",
    shotsBlocked: "Bloqueadas",
    shotsOnTargetPctFin: "Precisão (%)",
    freeKickGoals: "Gols de falta",
    penaltyGoalsScored: "Gols de pênalti",
    shotAssists: "Assistências de finalizações",
    shotTypeNormal: "Normal",
    shotTypeColocada: "Colocada",
    shotTypeHeader: "Cabeçada",
    // Passes
    expectedAssists: "Assistências esperadas",
    preAssists: "Pré-assistências",
    keyPasses: "Passes importantes",
    passesWithDribbles: "Superações com passes",
    shortPasses: "Certos",
    interceptedPasses: "Interceptados",
    forwardPasses: "Para impedimento",
    crossAttempts: "Tentativas de cruzamento",
    successfulCrosses: "Cruzamentos certos",
    blockedCrosses: "Cruzamentos bloqueados",
    crossAccuracyPct: "Precisão de cruzamentos certos (%)",
    passesUnderPressure: "Total de passes sob pressão",
    accuratePassesUnderPressure: "Passes certos sob pressão",
    // Defesa
    standingTackles: "Divididas em pé",
    standingTacklesWon: "Divididas em pé vencidas",
    standingTackleWonPct: "Taxa de divididas em pé vencidas (%)",
    slidingTackles: "Carrinhos",
    slidingTackleWonPct: "Taxa de carrinhos certos (%)",
    interceptions: "Interceptações",
    defensiveBlocks: "Bloqueios",
    clearances: "Afastadas",
    forcedOffsides: "Impedimentos provocados",
    attackDuels: "Disputas no ataque",
    attackDuelsWon: "Disputas no ataque vencidas",
    attackDuelWonPct: "Taxa de disputas no ataque vencidas (%)",
    defenseDuels: "Disputas na defesa",
    defenseDuelsWon: "Disputas na defesa vencidas",
    defenseDuelWonPct: "Taxa de disputas na defesa vencidas (%)",
    // Goleiro
    shotsFaced: "Finalizações contra",
    shotsOnTargetFaced: "Finalizações certas",
    accurateSaves: "Defesas",
    goalsConceded: "Gols sofridos",
    saveRatePct: "Taxa de defesas (%)",
    punchSaves: "Defesas de soco",
    rushSaves: "Defesas em saídas do gol",
    penaltiesSaved: "Pênaltis defendidos",
    penaltyGoalsConceded: "Gols sofridos de pênalti",
    penaltyShootoutSaves: "Defesas na disputa de pênaltis",
    penaltyShootoutGoalsConceded: "Gols sofridos na disputa de pênalti",
    punchClearances: "Afastar de soco",
    crossesCaught: "Agarrar cruzamento",
    savedTypeNormal: "Normal",
    savedTypeColocada: "Colocada",
    savedTypeHeader: "Cabeçada",
  },
  en: {
    assists: "Assists",
    shots: "Shots",
    shotsOnTargetPct: "Shot Accuracy (%)",
    passes: "Passes",
    passAccuracy: "Pass Accuracy (%)",
    dribbles: "Dribbles",
    dribblesShortPct: "Dribble Success (%)",
    dividasTotal: "Tackles",
    dividasTotalWonPct: "Tackle Win Rate (%)",
    offsides: "Offsides",
    foulsCommitted: "Fouls Committed",
    foulsSuffered: "Fouls Won",
    ballLosses: "Ball Lost",
    minutesPlayed: "Minutes Played",
    distanceDribbled: "Distance Covered (km)",
    possession: "Ball Possession (%)",
    dribblesShort: "Completed Dribbles",
    tacklesLost: "Failed Tackles",
    cornersWon: "Corners Won",
    penaltiesSuffered: "Penalties Won",
    dribbleAssists: "Dribble Assists",
    conductionNormalPct: "Normal (%)",
    conductionProtectedPct: "Protected (%)",
    conductionLateralPct: "Lateral (%)",
    conductionAgilePct: "Agile (%)",
    goalsNoPenalty: "Goals (excl. Pen)",
    xGNoPenalty: "Exp. Goals (excl. Pen)",
    shotsOnTarget: "On Target",
    shotsErradas: "Off Target",
    shotsBlocked: "Blocked",
    shotsOnTargetPctFin: "Accuracy (%)",
    freeKickGoals: "Free Kick Goals",
    penaltyGoalsScored: "Penalty Goals",
    shotAssists: "Shot Assists",
    shotTypeNormal: "Normal",
    shotTypeColocada: "Finesse Shot",
    shotTypeHeader: "Header",
    expectedAssists: "Expected Assists",
    preAssists: "Pre-Assists",
    keyPasses: "Key Passes",
    passesWithDribbles: "Passes Beating a Man",
    shortPasses: "Accurate",
    interceptedPasses: "Intercepted",
    forwardPasses: "Into Offside",
    crossAttempts: "Cross Attempts",
    successfulCrosses: "Accurate Crosses",
    blockedCrosses: "Blocked Crosses",
    crossAccuracyPct: "Cross Accuracy (%)",
    passesUnderPressure: "Under Pressure Passes",
    accuratePassesUnderPressure: "Accurate Under Pressure",
    standingTackles: "Standing Tackles",
    standingTacklesWon: "Standing Tackles Won",
    standingTackleWonPct: "Standing Tackle Win Rate (%)",
    slidingTackles: "Sliding Tackles",
    slidingTackleWonPct: "Sliding Tackle Win Rate (%)",
    interceptions: "Interceptions",
    defensiveBlocks: "Defensive Blocks",
    clearances: "Clearances",
    forcedOffsides: "Forced Offsides",
    attackDuels: "Attacking Duels",
    attackDuelsWon: "Attacking Duels Won",
    attackDuelWonPct: "Attacking Duel Win Rate (%)",
    defenseDuels: "Defensive Duels",
    defenseDuelsWon: "Defensive Duels Won",
    defenseDuelWonPct: "Defensive Duel Win Rate (%)",
    shotsFaced: "Shots Against",
    shotsOnTargetFaced: "Shots on Target Against",
    accurateSaves: "Saves",
    goalsConceded: "Goals Conceded",
    saveRatePct: "Save Rate (%)",
    punchSaves: "Punch Saves",
    rushSaves: "Rush Saves",
    penaltiesSaved: "Penalties Saved",
    penaltyGoalsConceded: "Penalty Goals Conceded",
    penaltyShootoutSaves: "Pen. Shootout Saves",
    penaltyShootoutGoalsConceded: "Pen. Shootout Goals Conceded",
    punchClearances: "Punch Clearances",
    crossesCaught: "Catches",
    savedTypeNormal: "Normal",
    savedTypeColocada: "Finesse Shot",
    savedTypeHeader: "Header",
  },
  de: {
    assists: "Torvorlagen",
    shots: "Torschüsse",
    shotsOnTargetPct: "Schussgenauigkeit (%)",
    passes: "Pässe",
    passAccuracy: "Passgenauigkeit (%)",
    dribbles: "Dribblings",
    dribblesShortPct: "Dribbling-Erfolgsrate (%)",
    dividasTotal: "Zweikämpfe",
    dividasTotalWonPct: "Zweikampfquote (%)",
    offsides: "Abseits",
    foulsCommitted: "Begangene Fouls",
    foulsSuffered: "Erzielte Fouls",
    ballLosses: "Ballverluste",
    minutesPlayed: "Gespielte Minuten",
    distanceDribbled: "Gelaufene Strecke (km)",
    possession: "Ballbesitz (%)",
    dribblesShort: "Abgeschlossene Dribblings",
    tacklesLost: "Verlorene Zweikämpfe",
    cornersWon: "Gewonnene Ecken",
    penaltiesSuffered: "Gewonnene Elfmeter",
    dribbleAssists: "Dribbling-Torvorlagen",
    conductionNormalPct: "Normal (%)",
    conductionProtectedPct: "Mit Körperschutz (%)",
    conductionLateralPct: "Lateral (%)",
    conductionAgilePct: "Wendig (%)",
    goalsNoPenalty: "Tore (o. Elfm.)",
    xGNoPenalty: "Erwartete Tore (o. Elfm.)",
    shotsOnTarget: "Aufs Tor",
    shotsErradas: "Daneben",
    shotsBlocked: "Geblockt",
    shotsOnTargetPctFin: "Genauigkeit (%)",
    freeKickGoals: "Freistoßtore",
    penaltyGoalsScored: "Elfmetertore",
    shotAssists: "Torschuss-Vorlagen",
    shotTypeNormal: "Normal",
    shotTypeColocada: "Platzierter Schuss",
    shotTypeHeader: "Kopfball",
    expectedAssists: "Erwartete Torvorlagen",
    preAssists: "Vorvorlagen",
    keyPasses: "Schlüsselpässe",
    passesWithDribbles: "Pässe an einem Gegner vorbei",
    shortPasses: "Genau",
    interceptedPasses: "Abgefangen",
    forwardPasses: "Ins Abseits",
    crossAttempts: "Flankenversuche",
    successfulCrosses: "Genaue Flanken",
    blockedCrosses: "Geblockte Flanken",
    crossAccuracyPct: "Flankengenauigkeit (%)",
    passesUnderPressure: "Pässe unter Druck",
    accuratePassesUnderPressure: "Genaue Pässe unter Druck",
    standingTackles: "Stehende Zweikämpfe",
    standingTacklesWon: "Gew. stehende Zweikämpfe",
    standingTackleWonPct: "Erfolgsquote std. ZK (%)",
    slidingTackles: "Grätsche",
    slidingTackleWonPct: "Erfolgsquote Grätsche (%)",
    interceptions: "Abfangaktionen",
    defensiveBlocks: "Defensivblöcke",
    clearances: "Klärungsaktionen",
    forcedOffsides: "Provozierte Abseits",
    attackDuels: "Angriffsduelle",
    attackDuelsWon: "Gew. Angriffsduelle",
    attackDuelWonPct: "Angriffsduell-Quote (%)",
    defenseDuels: "Abwehrduelle",
    defenseDuelsWon: "Gew. Abwehrduelle",
    defenseDuelWonPct: "Abwehrduell-Quote (%)",
    shotsFaced: "Torschüsse gegen",
    shotsOnTargetFaced: "Torschüsse aufs Tor gegen",
    accurateSaves: "Paraden",
    goalsConceded: "Kassierte Tore",
    saveRatePct: "Paraden-Quote (%)",
    punchSaves: "Faustabwehren",
    rushSaves: "Paraden nach Herauslaufen",
    penaltiesSaved: "Gehaltene Elfmeter",
    penaltyGoalsConceded: "Kassierte Elfmetertore",
    penaltyShootoutSaves: "Elfmeterschießen-Paraden",
    penaltyShootoutGoalsConceded: "Kassierte ES-Tore",
    punchClearances: "Faustklärungen",
    crossesCaught: "Abgefangene Flanken",
    savedTypeNormal: "Normal",
    savedTypeColocada: "Platzierter Schuss",
    savedTypeHeader: "Kopfball",
  },
  es: {
    assists: "Asistencias",
    shots: "Tiros",
    shotsOnTargetPct: "Precisión de tiros (%)",
    passes: "Pases",
    passAccuracy: "Precisión de pases (%)",
    dribbles: "Regates",
    dribblesShortPct: "Tasa de regates (%)",
    dividasTotal: "Duelos",
    dividasTotalWonPct: "Tasa de duelos ganados (%)",
    offsides: "Fueras de juego",
    foulsCommitted: "Faltas cometidas",
    foulsSuffered: "Faltas recibidas",
    ballLosses: "Pérdidas de balón",
    minutesPlayed: "Minutos jugados",
    distanceDribbled: "Distancia recorrida (km)",
    possession: "Posesión (%)",
    dribblesShort: "Regates completados",
    tacklesLost: "Duelos perdidos",
    cornersWon: "Córners ganados",
    penaltiesSuffered: "Penaltis recibidos",
    dribbleAssists: "Asistencias de regate",
    conductionNormalPct: "Conducción normal (%)",
    conductionProtectedPct: "Conducción con protección (%)",
    conductionLateralPct: "Conducción lateral (%)",
    conductionAgilePct: "Conducción ágil (%)",
    goalsNoPenalty: "Goles (sin penalti)",
    xGNoPenalty: "Goles esperados (sin penalti)",
    shotsOnTarget: "A puerta",
    shotsErradas: "Fuera",
    shotsBlocked: "Bloqueados",
    shotsOnTargetPctFin: "Precisión (%)",
    freeKickGoals: "Goles de falta",
    penaltyGoalsScored: "Goles de penalti",
    shotAssists: "Asistencias de tiro",
    shotTypeNormal: "Normal",
    shotTypeColocada: "Tiro colocado",
    shotTypeHeader: "Cabezazo",
    expectedAssists: "Asistencias esperadas",
    preAssists: "Preasistencias",
    keyPasses: "Pases clave",
    passesWithDribbles: "Pases superando rival",
    shortPasses: "Precisos",
    interceptedPasses: "Interceptados",
    forwardPasses: "En fuera de juego",
    crossAttempts: "Intentos de centro",
    successfulCrosses: "Centros precisos",
    blockedCrosses: "Centros bloqueados",
    crossAccuracyPct: "Precisión de centros (%)",
    passesUnderPressure: "Pases bajo presión",
    accuratePassesUnderPressure: "Pases precisos bajo presión",
    standingTackles: "Entradas en pie",
    standingTacklesWon: "Entradas en pie ganadas",
    standingTackleWonPct: "Tasa de entradas en pie (%)",
    slidingTackles: "Entradas en plancha",
    slidingTackleWonPct: "Tasa de entradas en plancha (%)",
    interceptions: "Intercepciones",
    defensiveBlocks: "Bloqueos defensivos",
    clearances: "Despejes",
    forcedOffsides: "Fueras de juego provocados",
    attackDuels: "Duelos en ataque",
    attackDuelsWon: "Duelos en ataque ganados",
    attackDuelWonPct: "Tasa de duelos en ataque (%)",
    defenseDuels: "Duelos en defensa",
    defenseDuelsWon: "Duelos en defensa ganados",
    defenseDuelWonPct: "Tasa de duelos en defensa (%)",
    shotsFaced: "Tiros recibidos",
    shotsOnTargetFaced: "Tiros a puerta recibidos",
    accurateSaves: "Paradas",
    goalsConceded: "Goles encajados",
    saveRatePct: "Tasa de paradas (%)",
    punchSaves: "Paradas con puños",
    rushSaves: "Paradas en salida",
    penaltiesSaved: "Penaltis detenidos",
    penaltyGoalsConceded: "Goles de penalti encajados",
    penaltyShootoutSaves: "Paradas en tanda de penaltis",
    penaltyShootoutGoalsConceded: "Goles en tanda de penaltis",
    punchClearances: "Despejes con puños",
    crossesCaught: "Centros atrapados",
    savedTypeNormal: "Normal",
    savedTypeColocada: "Tiro colocado",
    savedTypeHeader: "Cabezazo",
  },
};

const TAB_LABELS: Record<Lang, Record<DrawerTab, string>> = {
  pt: { resumo: "Resumo", posse: "Posse", finalizacoes: "Finalizações", passes: "Passes", defesa: "Defesa", gl: "Goleiro" },
  en: { resumo: "Summary", posse: "Possession", finalizacoes: "Shooting", passes: "Passing", defesa: "Defending", gl: "Goalkeeper" },
  de: { resumo: "Zusammenfassung", posse: "Ballbesitz", finalizacoes: "Torschüsse", passes: "Pässe", defesa: "Verteidigung", gl: "Torwart" },
  es: { resumo: "Resumen", posse: "Posesión", finalizacoes: "Remates", passes: "Pases", defesa: "Defensa", gl: "Portero" },
};

// ─── Sub-components ────────────────────────────────────────────────────────────

function NumericField({
  label,
  value,
  onChange,
  isPct,
  isDecimal,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  isPct?: boolean;
  isDecimal?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
      <span className="text-white/50 text-xs flex-1 leading-snug">{label}</span>
      <div className="flex items-center gap-1 flex-shrink-0">
        <input
          type="number"
          step={isDecimal ? "0.1" : "1"}
          min={0}
          max={isPct ? 100 : undefined}
          value={value ?? ""}
          onChange={(e) => {
            const v = e.target.value === "" ? undefined : parseFloat(e.target.value);
            onChange(isPct && v != null ? Math.min(100, v) : v);
          }}
          placeholder="—"
          className="w-16 text-right text-xs font-semibold bg-transparent text-white focus:outline-none"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.12)" }}
        />
        {isPct && <span className="text-white/30 text-xs">%</span>}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest pt-3 pb-1 first:pt-0">
      {children}
    </p>
  );
}

// ─── Tab content components ────────────────────────────────────────────────────

function ResumoTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.general}</SectionTitle>
      <NumericField label={L.assists} value={stats.assists} onChange={(v) => onUpdate({ assists: v })} />
      <NumericField label={L.shots} value={stats.shots} onChange={(v) => onUpdate({ shots: v })} />
      <NumericField label={L.shotsOnTargetPct} value={stats.shotsOnTargetPct} onChange={(v) => onUpdate({ shotsOnTargetPct: v })} isPct />
      <NumericField label={L.passes} value={stats.passes} onChange={(v) => onUpdate({ passes: v })} />
      <NumericField label={L.passAccuracy} value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v })} isPct />
      <NumericField label={L.dribbles} value={stats.dribbles} onChange={(v) => onUpdate({ dribbles: v })} />
      <NumericField label={L.dribblesShortPct} value={stats.dribblesShortPct} onChange={(v) => onUpdate({ dribblesShortPct: v })} isPct />
      <SectionTitle>{t.duelsAndFouls}</SectionTitle>
      <NumericField label={L.dividasTotal} value={stats.dividasTotal} onChange={(v) => onUpdate({ dividasTotal: v })} />
      <NumericField label={L.dividasTotalWonPct} value={stats.dividasTotalWonPct} onChange={(v) => onUpdate({ dividasTotalWonPct: v })} isPct />
      <NumericField label={L.offsides} value={stats.offsides} onChange={(v) => onUpdate({ offsides: v })} />
      <NumericField label={L.foulsCommitted} value={stats.foulsCommitted} onChange={(v) => onUpdate({ foulsCommitted: v })} />
      <NumericField label={L.foulsSuffered} value={stats.foulsSuffered} onChange={(v) => onUpdate({ foulsSuffered: v })} />
      <SectionTitle>{t.possessionAndDistance}</SectionTitle>
      <NumericField label={L.ballLosses} value={stats.ballLosses} onChange={(v) => onUpdate({ ballLosses: v })} />
      <NumericField label={L.minutesPlayed} value={stats.minutesPlayed} onChange={(v) => onUpdate({ minutesPlayed: v })} />
      <NumericField label={L.distanceDribbled} value={stats.distanceDribbled} onChange={(v) => onUpdate({ distanceDribbled: v })} isDecimal />
    </div>
  );
}

function PosseTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.general}</SectionTitle>
      <NumericField label={L.possession} value={stats.possession} onChange={(v) => onUpdate({ possession: v })} isPct />
      <NumericField label={L.dribbles} value={stats.dribbles} onChange={(v) => onUpdate({ dribbles: v })} />
      <NumericField label={L.dribblesShort} value={stats.dribblesShort} onChange={(v) => onUpdate({ dribblesShort: v })} />
      <NumericField label={L.dribblesShortPct} value={stats.dribblesShortPct} onChange={(v) => onUpdate({ dribblesShortPct: v })} isPct />
      <NumericField label={L.distanceDribbled} value={stats.distanceDribbled} onChange={(v) => onUpdate({ distanceDribbled: v })} isDecimal />
      <NumericField label={L.tacklesLost} value={stats.tacklesLost} onChange={(v) => onUpdate({ tacklesLost: v })} />
      <NumericField label={L.cornersWon} value={stats.cornersWon} onChange={(v) => onUpdate({ cornersWon: v })} />
      <NumericField label={L.foulsSuffered} value={stats.foulsSuffered} onChange={(v) => onUpdate({ foulsSuffered: v })} />
      <NumericField label={L.penaltiesSuffered} value={stats.penaltiesSuffered} onChange={(v) => onUpdate({ penaltiesSuffered: v })} />
      <NumericField label={L.dribbleAssists} value={stats.dribbleAssists} onChange={(v) => onUpdate({ dribbleAssists: v })} />
      <SectionTitle>{t.dribbleType}</SectionTitle>
      <NumericField label={L.conductionNormalPct} value={stats.conductionNormalPct} onChange={(v) => onUpdate({ conductionNormalPct: v })} isPct />
      <NumericField label={L.conductionProtectedPct} value={stats.conductionProtectedPct} onChange={(v) => onUpdate({ conductionProtectedPct: v })} isPct />
      <NumericField label={L.conductionLateralPct} value={stats.conductionLateralPct} onChange={(v) => onUpdate({ conductionLateralPct: v })} isPct />
      <NumericField label={L.conductionAgilePct} value={stats.conductionAgilePct} onChange={(v) => onUpdate({ conductionAgilePct: v })} isPct />
    </div>
  );
}

function FinalizacoesTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.general}</SectionTitle>
      <NumericField label={L.goalsNoPenalty} value={stats.goalsNoPenalty} onChange={(v) => onUpdate({ goalsNoPenalty: v })} />
      <NumericField label={L.xGNoPenalty} value={stats.xGNoPenalty} onChange={(v) => onUpdate({ xGNoPenalty: v })} isDecimal />
      <NumericField label={L.shots} value={stats.shots} onChange={(v) => onUpdate({ shots: v })} />
      <NumericField label={L.shotsOnTarget} value={stats.shotsOnTarget} onChange={(v) => onUpdate({ shotsOnTarget: v })} />
      <NumericField label={L.shotsErradas} value={stats.shotsErradas} onChange={(v) => onUpdate({ shotsErradas: v })} />
      <NumericField label={L.shotsBlocked} value={stats.shotsBlocked} onChange={(v) => onUpdate({ shotsBlocked: v })} />
      <NumericField label={L.shotsOnTargetPctFin} value={stats.shotsOnTargetPct} onChange={(v) => onUpdate({ shotsOnTargetPct: v })} isPct />
      <NumericField label={L.freeKickGoals} value={stats.freeKickGoals} onChange={(v) => onUpdate({ freeKickGoals: v })} />
      <NumericField label={L.penaltyGoalsScored} value={stats.penaltyGoalsScored} onChange={(v) => onUpdate({ penaltyGoalsScored: v })} />
      <NumericField label={L.shotAssists} value={stats.shotAssists} onChange={(v) => onUpdate({ shotAssists: v })} />
      <SectionTitle>{t.shotType}</SectionTitle>
      <NumericField label={L.shotTypeNormal} value={stats.shotTypeNormal} onChange={(v) => onUpdate({ shotTypeNormal: v })} />
      <NumericField label={L.shotTypeColocada} value={stats.shotTypeColocada} onChange={(v) => onUpdate({ shotTypeColocada: v })} />
      <NumericField label={L.shotTypeHeader} value={stats.shotTypeHeader} onChange={(v) => onUpdate({ shotTypeHeader: v })} />
    </div>
  );
}

function PassesTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.general}</SectionTitle>
      <NumericField label={L.assists} value={stats.assists} onChange={(v) => onUpdate({ assists: v })} />
      <NumericField label={L.expectedAssists} value={stats.expectedAssists} onChange={(v) => onUpdate({ expectedAssists: v })} isDecimal />
      <NumericField label={L.preAssists} value={stats.preAssists} onChange={(v) => onUpdate({ preAssists: v })} />
      <NumericField label={L.keyPasses} value={stats.keyPasses} onChange={(v) => onUpdate({ keyPasses: v })} />
      <NumericField label={L.passesWithDribbles} value={stats.passesWithDribbles} onChange={(v) => onUpdate({ passesWithDribbles: v })} />
      <NumericField label={L.passes} value={stats.passes} onChange={(v) => onUpdate({ passes: v })} />
      <NumericField label={L.shortPasses} value={stats.shortPasses} onChange={(v) => onUpdate({ shortPasses: v })} />
      <NumericField label={L.interceptedPasses} value={stats.interceptedPasses} onChange={(v) => onUpdate({ interceptedPasses: v })} />
      <NumericField label={L.passAccuracy} value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v })} isPct />
      <NumericField label={L.forwardPasses} value={stats.forwardPasses} onChange={(v) => onUpdate({ forwardPasses: v })} />
      <SectionTitle>{t.crosses}</SectionTitle>
      <NumericField label={L.crossAttempts} value={stats.crossAttempts} onChange={(v) => onUpdate({ crossAttempts: v })} />
      <NumericField label={L.successfulCrosses} value={stats.successfulCrosses} onChange={(v) => onUpdate({ successfulCrosses: v })} />
      <NumericField label={L.blockedCrosses} value={stats.blockedCrosses} onChange={(v) => onUpdate({ blockedCrosses: v })} />
      <NumericField label={L.crossAccuracyPct} value={stats.crossAccuracyPct} onChange={(v) => onUpdate({ crossAccuracyPct: v })} isPct />
      <SectionTitle>{t.underPressure}</SectionTitle>
      <NumericField label={L.passesUnderPressure} value={stats.passesUnderPressure} onChange={(v) => onUpdate({ passesUnderPressure: v })} />
      <NumericField label={L.accuratePassesUnderPressure} value={stats.accuratePassesUnderPressure} onChange={(v) => onUpdate({ accuratePassesUnderPressure: v })} />
    </div>
  );
}

function DefesaTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.standingTacklesSection}</SectionTitle>
      <NumericField label={L.standingTackles} value={stats.standingTackles} onChange={(v) => onUpdate({ standingTackles: v })} />
      <NumericField label={L.standingTacklesWon} value={stats.standingTacklesWon} onChange={(v) => onUpdate({ standingTacklesWon: v })} />
      <NumericField label={L.standingTackleWonPct} value={stats.standingTackleWonPct} onChange={(v) => onUpdate({ standingTackleWonPct: v })} isPct />
      <SectionTitle>{t.slidingTacklesSection}</SectionTitle>
      <NumericField label={L.slidingTackles} value={stats.slidingTackles} onChange={(v) => onUpdate({ slidingTackles: v })} />
      <NumericField label={L.slidingTackleWonPct} value={stats.slidingTackleWonPct} onChange={(v) => onUpdate({ slidingTackleWonPct: v })} isPct />
      <SectionTitle>{t.other}</SectionTitle>
      <NumericField label={L.interceptions} value={stats.interceptions} onChange={(v) => onUpdate({ interceptions: v })} />
      <NumericField label={L.defensiveBlocks} value={stats.defensiveBlocks} onChange={(v) => onUpdate({ defensiveBlocks: v })} />
      <NumericField label={L.clearances} value={stats.clearances} onChange={(v) => onUpdate({ clearances: v })} />
      <NumericField label={L.forcedOffsides} value={stats.forcedOffsides} onChange={(v) => onUpdate({ forcedOffsides: v })} />
      <SectionTitle>{t.duels}</SectionTitle>
      <NumericField label={L.attackDuels} value={stats.attackDuels} onChange={(v) => onUpdate({ attackDuels: v })} />
      <NumericField label={L.attackDuelsWon} value={stats.attackDuelsWon} onChange={(v) => onUpdate({ attackDuelsWon: v })} />
      <NumericField label={L.attackDuelWonPct} value={stats.attackDuelWonPct} onChange={(v) => onUpdate({ attackDuelWonPct: v })} isPct />
      <NumericField label={L.defenseDuels} value={stats.defenseDuels} onChange={(v) => onUpdate({ defenseDuels: v })} />
      <NumericField label={L.defenseDuelsWon} value={stats.defenseDuelsWon} onChange={(v) => onUpdate({ defenseDuelsWon: v })} />
      <NumericField label={L.defenseDuelWonPct} value={stats.defenseDuelWonPct} onChange={(v) => onUpdate({ defenseDuelWonPct: v })} isPct />
    </div>
  );
}

function GLTab({
  stats, onUpdate, lang,
}: { stats: PlayerMatchStats; onUpdate: (p: Partial<PlayerMatchStats>) => void; lang: Lang }) {
  const L = FIELD_LABELS[lang];
  const t = DRAWER_UI[lang];
  return (
    <div>
      <SectionTitle>{t.general}</SectionTitle>
      <NumericField label={L.shotsFaced} value={stats.shotsFaced} onChange={(v) => onUpdate({ shotsFaced: v })} />
      <NumericField label={L.shotsOnTargetFaced} value={stats.shotsOnTargetFaced} onChange={(v) => onUpdate({ shotsOnTargetFaced: v })} />
      <NumericField label={L.accurateSaves} value={stats.accurateSaves} onChange={(v) => onUpdate({ accurateSaves: v })} />
      <NumericField label={L.goalsConceded} value={stats.goalsConceded} onChange={(v) => onUpdate({ goalsConceded: v })} />
      <NumericField label={L.saveRatePct} value={stats.saveRatePct} onChange={(v) => onUpdate({ saveRatePct: v })} isPct />
      <NumericField label={L.punchSaves} value={stats.punchSaves} onChange={(v) => onUpdate({ punchSaves: v })} />
      <NumericField label={L.rushSaves} value={stats.rushSaves} onChange={(v) => onUpdate({ rushSaves: v })} />
      <SectionTitle>{t.penalties}</SectionTitle>
      <NumericField label={L.penaltiesSaved} value={stats.penaltiesSaved} onChange={(v) => onUpdate({ penaltiesSaved: v })} />
      <NumericField label={L.penaltyGoalsConceded} value={stats.penaltyGoalsConceded} onChange={(v) => onUpdate({ penaltyGoalsConceded: v })} />
      <NumericField label={L.penaltyShootoutSaves} value={stats.penaltyShootoutSaves} onChange={(v) => onUpdate({ penaltyShootoutSaves: v })} />
      <NumericField label={L.penaltyShootoutGoalsConceded} value={stats.penaltyShootoutGoalsConceded} onChange={(v) => onUpdate({ penaltyShootoutGoalsConceded: v })} />
      <SectionTitle>{t.other}</SectionTitle>
      <NumericField label={L.punchClearances} value={stats.punchClearances} onChange={(v) => onUpdate({ punchClearances: v })} />
      <NumericField label={L.crossesCaught} value={stats.crossesCaught} onChange={(v) => onUpdate({ crossesCaught: v })} />
      <SectionTitle>{t.savedShotType}</SectionTitle>
      <NumericField label={L.savedTypeNormal} value={stats.savedTypeNormal} onChange={(v) => onUpdate({ savedTypeNormal: v })} />
      <NumericField label={L.savedTypeColocada} value={stats.savedTypeColocada} onChange={(v) => onUpdate({ savedTypeColocada: v })} />
      <NumericField label={L.savedTypeHeader} value={stats.savedTypeHeader} onChange={(v) => onUpdate({ savedTypeHeader: v })} />
    </div>
  );
}

// ─── Tab definitions ───────────────────────────────────────────────────────────

function getTabDefs(lang: Lang, isGK: boolean) {
  const tl = TAB_LABELS[lang];
  const all: { id: DrawerTab; label: string; icon: string }[] = [
    { id: "resumo", label: tl.resumo, icon: "📋" },
    { id: "posse", label: tl.posse, icon: "🏃" },
    { id: "finalizacoes", label: tl.finalizacoes, icon: "⚽" },
    { id: "passes", label: tl.passes, icon: "🎯" },
    { id: "defesa", label: tl.defesa, icon: "🛡️" },
  ];
  const gk: { id: DrawerTab; label: string; icon: string }[] = [
    { id: "gl", label: tl.gl, icon: "🧤" },
  ];
  return isGK ? gk : all;
}

// ─── Main component ────────────────────────────────────────────────────────────

export function RegistroCompletoDrawer({ playerName, isGK, stats, onUpdate, onClose, onNextPlayer, nextPlayerName, autoOpenScanner, scanQueuePos }: Props) {
  const [lang] = useLang();
  const t = DRAWER_UI[lang];
  const tabDefs = getTabDefs(lang, isGK);
  const [activeTab, setActiveTab] = useState<DrawerTab>(tabDefs[0].id);
  // PES mode: PES's own stat line, one tab per group. The screenshot scanner
  // here reads EA FC screens, so it is not offered — PES screens are read by
  // the desktop capture app, whose readers are built for them.
  const isPes = useIsPes();
  const pesGroups = PES_GROUPS.filter((g) => g !== "keeper" || isGK);
  const [pesTab, setPesTab] = useState<PesGroup>(pesGroups[0]);

  const [showScanner, setShowScanner] = useState(!isPes && (autoOpenScanner ?? false));

  useEffect(() => {
    if (autoOpenScanner && !isPes) setShowScanner(true);
  }, [autoOpenScanner, isPes]);

  const scanEnabled = getPlanLimits(getUserPlan()).scanEnabled;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[250]"
        style={{ background: "rgba(0,0,0,0.6)" }}
        onClick={onClose}
      />
      <div
        className="fixed inset-x-0 bottom-0 z-[260] rounded-t-2xl flex flex-col"
        style={{
          background: "#0f0a1e",
          border: "1px solid rgba(255,255,255,0.1)",
          maxHeight: "88vh",
        }}
      >
        {/* Handle + Header */}
        <div className="flex-shrink-0 pt-3 pb-2 px-4">
          <div className="w-10 h-1 rounded-full mx-auto mb-3" style={{ background: "rgba(255,255,255,0.12)" }} />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-white font-bold text-sm">{t.title}</p>
              <p className="text-white/40 text-xs truncate max-w-[180px]">{playerName}</p>
            </div>
            <div className="flex items-center gap-2">
              {isPes ? null : scanEnabled ? (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowScanner(true); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
                  style={{
                    background: "rgba(var(--club-primary-rgb),0.12)",
                    color: "var(--club-primary)",
                    border: "1px solid rgba(var(--club-primary-rgb),0.2)",
                  }}
                >
                  {t.scan}
                </button>
              ) : (
                <div
                  title={t.scanLocked}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{
                    background: "rgba(255,255,255,0.04)",
                    color: "rgba(255,255,255,0.25)",
                    border: "1px solid rgba(255,255,255,0.08)",
                    cursor: "not-allowed",
                  }}
                >
                  🔒 {lang === "pt" ? "Escanear" : lang === "de" ? "Scannen" : "Scan"}
                  <span
                    className="ml-1 font-bold"
                    style={{ color: "#f59e0b", fontSize: 10 }}
                  >
                    Ultra
                  </span>
                </div>
              )}
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/35 hover:text-white transition-colors text-xl leading-none"
              >
                ×
              </button>
            </div>
          </div>
        </div>

        {/* Tab strip */}
        {isPes ? (
          <div className="flex-shrink-0 flex gap-1 px-4 pb-2 overflow-x-auto">
            {pesGroups.map((g) => {
              const active = pesTab === g;
              return (
                <button
                  key={g}
                  onClick={() => setPesTab(g)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all"
                  style={{
                    background: active ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
                    color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                    border: active ? "1px solid rgba(var(--club-primary-rgb),0.25)" : "1px solid rgba(255,255,255,0.07)",
                  }}
                >
                  {PES_GROUP_LABEL[g][lang] ?? PES_GROUP_LABEL[g].pt}
                </button>
              );
            })}
          </div>
        ) : (
        <div className="flex-shrink-0 flex gap-1 px-4 pb-2 overflow-x-auto">
          {tabDefs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all"
                style={{
                  background: active ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
                  color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                  border: active ? "1px solid rgba(var(--club-primary-rgb),0.25)" : "1px solid rgba(255,255,255,0.07)",
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        )}

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }} />

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {isPes && PES_FIELDS.filter((f) => f.group === pesTab).map((f) => (
            <NumericField
              key={String(f.key)}
              label={pesLabel(f, lang)}
              value={stats[f.key] as number | undefined}
              onChange={(v) => onUpdate({ [f.key]: v } as Partial<PlayerMatchStats>)}
              isPct={f.suffix === "%"}
              isDecimal={(f.decimals ?? 0) > 0}
            />
          ))}
          {!isPes && activeTab === "resumo"       && <ResumoTab       stats={stats} onUpdate={onUpdate} lang={lang} />}
          {!isPes && activeTab === "posse"        && <PosseTab        stats={stats} onUpdate={onUpdate} lang={lang} />}
          {!isPes && activeTab === "finalizacoes" && <FinalizacoesTab stats={stats} onUpdate={onUpdate} lang={lang} />}
          {!isPes && activeTab === "passes"       && <PassesTab       stats={stats} onUpdate={onUpdate} lang={lang} />}
          {!isPes && activeTab === "defesa"       && <DefesaTab       stats={stats} onUpdate={onUpdate} lang={lang} />}
          {!isPes && activeTab === "gl"           && <GLTab           stats={stats} onUpdate={onUpdate} lang={lang} />}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 px-4 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex gap-2">
            {onNextPlayer && (
              <button
                onClick={() => { onClose(); onNextPlayer(); }}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all"
                style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}
              >
                {t.nextPlayer}
              </button>
            )}
            <button
              onClick={onClose}
              className="flex-[2] py-2.5 rounded-xl font-bold text-sm"
              style={{ background: "var(--club-primary)", color: "#fff" }}
            >
              {t.confirm}
            </button>
          </div>
        </div>
      </div>

      {showScanner && (
        <StatScanner
          isGK={isGK}
          playerName={playerName}
          currentStats={stats}
          initialTabId={activeTab as ScanTab}
          onPartialSave={(patch) => onUpdate(patch)}
          onConfirm={(patch) => {
            onUpdate(patch);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
          onNextPlayer={onNextPlayer ? () => { onClose(); onNextPlayer(); } : undefined}
          nextPlayerName={nextPlayerName}
          scanQueuePos={scanQueuePos}
        />
      )}
    </>,
    document.body,
  );
}
