import { putSeasonData } from "@/lib/apiStorage";
import { sessionGet, sessionSet } from "@/lib/sessionStore";

export type CompetitionType = "domestic_league" | "domestic_cup" | "european";

export const CUP_PHASES = [
  "Fase de Grupos",
  "Playoff de Acesso",
  "Fase 1",
  "Fase 2",
  "Fase 3",
  "Fase 4",
  "Fase 5",
  "Oitavas de Final",
  "Quartas de Final",
  "Semifinal",
  "Final",
  "Campeão 🏆",
] as const;

export type CupPhase = (typeof CUP_PHASES)[number];

export interface CompetitionStanding {
  id: string;
  name: string;
  type: CompetitionType;
  // ── Domestic league ──────────────────────────────────────────────────
  position?: number;
  totalTeams?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  points?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  // ── Cup / European ───────────────────────────────────────────────────
  /** Current or final phase reached */
  phase?: string;
  /** True when the team has been eliminated in `phase` */
  eliminated?: boolean;
  // ── European group-stage stats ───────────────────────────────────────
  groupWins?: number;
  groupDraws?: number;
  groupLosses?: number;
  groupPoints?: number;
}

// ── Storage helpers ──────────────────────────────────────────────────────────

function compKey(sid: string): string {
  return `fc-career-manager-comp-standings-${sid}`;
}

function lsGet<T>(k: string): T | null {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function lsSet(k: string, v: unknown): void {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ }
}

// ── Public API ───────────────────────────────────────────────────────────────

export function getCompetitionStandings(seasonId: string): CompetitionStanding[] {
  return (
    sessionGet<CompetitionStanding[]>(compKey(seasonId)) ??
    lsGet<CompetitionStanding[]>(compKey(seasonId)) ??
    []
  );
}

export function setCompetitionStandings(
  seasonId: string,
  standings: CompetitionStanding[],
): void {
  sessionSet(compKey(seasonId), standings);
  lsSet(compKey(seasonId), standings);
  void putSeasonData(seasonId, "competition_standings", standings);
}

export function generateCompetitionId(): string {
  return `comp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

/** Returns the domestic_league entry, or null if none exists yet. */
export function getDomesticLeagueEntry(seasonId: string): CompetitionStanding | null {
  return getCompetitionStandings(seasonId).find((s) => s.type === "domestic_league") ?? null;
}
