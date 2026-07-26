import { leagueKey } from "@/lib/textNormalize";
import { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from "react";
import type { Lang } from "@/lib/i18n";
import type { LeaguePosition } from "@/lib/leagueStorage";
import { getLeaguePosition } from "@/lib/leagueStorage";
import {
  getCompetitionStandings,
  setCompetitionStandings,
  generateCompetitionId,
  CUP_PHASES,
  type CompetitionStanding,
  type CompetitionType,
} from "@/lib/competitionStandingsStorage";
import {
  getCompetitionLogoByName,
  isEuropeanCompetition,
  isDomesticCupCompetition,
  isDomesticLeagueCompetition,
  ALL_COMPETITIONS,
} from "@/lib/footballApiMap";
import { computeGoalsForCompetition } from "@/lib/competitionMatchEngine";
import type { MatchRecord } from "@/types/match";

// ── Props ────────────────────────────────────────────────────────────────────

export interface CompetitionsCardProps {
  seasonId: string;
  clubLeague: string;
  competitions?: string[];
  isReadOnly?: boolean;
  externalLeaguePosition?: LeaguePosition | null;
  matches?: MatchRecord[];
  lang?: Lang;
  /** Fires whenever the visible competition slide changes. */
  onCurrentStandingChange?: (comp: CompetitionStanding | null) => void;
  /** Incremented by Dashboard whenever it writes standings externally (backfill, match engine). */
  standingsVersion?: number;
}

// ── Internal helpers ─────────────────────────────────────────────────────────

function classifyComp(name: string, clubLeague: string): CompetitionType {
  if (name.toLowerCase() === clubLeague.toLowerCase()) return "domestic_league";
  if (isEuropeanCompetition(name)) return "european";
  if (isDomesticCupCompetition(name)) return "domestic_cup";
  if (isDomesticLeagueCompetition(name)) return "domestic_league";
  return "domestic_cup";
}

function buildInitial(
  clubLeague: string,
  competitions: string[],
  existingLeague: LeaguePosition | null,
): CompetitionStanding[] {
  const result: CompetitionStanding[] = [];
  const seen = new Set<string>();

  result.push({
    id: generateCompetitionId(),
    name: clubLeague,
    type: "domestic_league",
    position: existingLeague?.position,
    totalTeams: existingLeague?.totalTeams ?? 20,
    wins: existingLeague?.wins ?? 0,
    draws: existingLeague?.draws ?? 0,
    losses: existingLeague?.losses ?? 0,
    points: existingLeague?.points ?? 0,
  });
  seen.add(clubLeague.toLowerCase());

  for (const comp of competitions) {
    if (seen.has(comp.toLowerCase())) continue;
    result.push({
      id: generateCompetitionId(),
      name: comp,
      type: classifyComp(comp, clubLeague),
    });
    seen.add(comp.toLowerCase());
  }

  return result;
}

const CC_T = {
  pt: {
    league: "Liga", cup: "Copa", european: "Europeia",
    noPosition: "Posição não registrada", eliminated: "Eliminado", noPhase: "Fase não registrada",
    type: "Tipo", position: "Posição", numTeams: "Nº de times",
    wins: "Vitórias", draws: "Empates", losses: "Derrotas", points: "Pontos",
    autoPoints: "ℹ Pontos calculados automaticamente",
    currentPhase: "Fase atual", selectPhase: "Selecionar fase...",
    eliminatedPhase: "Eliminado nesta fase", group: "Grupo",
    save: "Salvar", cancel: "Cancelar", remove: "Remover competição",
    newComp: "Nova competição", compName: "Nome da competição",
    add: "Adicionar", noComps: "Nenhuma competição registrada",
    addBtn: "+ Adicionar", title: "Competições",
    addTitle: "Adicionar competição", editTitle: "Editar competição atual",
    calcFromMatches: "Calculado das partidas da liga",
    total: "Total", matches: "jogos", comps: "competições",
  },
  en: {
    league: "League", cup: "Cup", european: "European",
    noPosition: "Position not recorded", eliminated: "Eliminated", noPhase: "Phase not recorded",
    type: "Type", position: "Position", numTeams: "No. of teams",
    wins: "Wins", draws: "Draws", losses: "Losses", points: "Points",
    autoPoints: "ℹ Points calculated automatically",
    currentPhase: "Current phase", selectPhase: "Select phase...",
    eliminatedPhase: "Eliminated at this stage", group: "Group",
    save: "Save", cancel: "Cancel", remove: "Remove competition",
    newComp: "New competition", compName: "Competition name",
    add: "Add", noComps: "No competitions recorded",
    addBtn: "+ Add", title: "Competitions",
    addTitle: "Add competition", editTitle: "Edit current competition",
    calcFromMatches: "Calculated from league matches",
    total: "Total", matches: "matches", comps: "competitions",
  },
  de: {
    league: "Liga", cup: "Pokal", european: "Europäisch",
    noPosition: "Position nicht eingetragen", eliminated: "Ausgeschieden", noPhase: "Phase nicht eingetragen",
    type: "Typ", position: "Position", numTeams: "Anz. Teams",
    wins: "Siege", draws: "Unentschieden", losses: "Niederlagen", points: "Punkte",
    autoPoints: "ℹ Punkte automatisch berechnet",
    currentPhase: "Aktuelle Phase", selectPhase: "Phase wählen...",
    eliminatedPhase: "In dieser Phase ausgeschieden", group: "Gruppe",
    save: "Speichern", cancel: "Abbrechen", remove: "Wettbewerb entfernen",
    newComp: "Neuer Wettbewerb", compName: "Name des Wettbewerbs",
    add: "Hinzufügen", noComps: "Keine Wettbewerbe eingetragen",
    addBtn: "+ Hinzufügen", title: "Wettbewerbe",
    addTitle: "Wettbewerb hinzufügen", editTitle: "Aktuellen Wettbewerb bearbeiten",
    calcFromMatches: "Berechnet aus den Liga-Spielen",
    total: "Gesamt", matches: "Spiele", comps: "Wettbewerbe",
  },
  es: {
    league: "Liga", cup: "Copa", european: "Europea",
    noPosition: "Posición no registrada", eliminated: "Eliminado", noPhase: "Fase no registrada",
    type: "Tipo", position: "Posición", numTeams: "Nº de equipos",
    wins: "Victorias", draws: "Empates", losses: "Derrotas", points: "Puntos",
    autoPoints: "ℹ Puntos calculados automáticamente",
    currentPhase: "Fase actual", selectPhase: "Seleccionar fase...",
    eliminatedPhase: "Eliminado en esta fase", group: "Grupo",
    save: "Guardar", cancel: "Cancelar", remove: "Eliminar competición",
    newComp: "Nueva competición", compName: "Nombre de la competición",
    add: "Añadir", noComps: "Ninguna competición registrada",
    addBtn: "+ Añadir", title: "Competiciones",
    addTitle: "Añadir competición", editTitle: "Editar competición actual",
    calcFromMatches: "Calculado de los partidos de liga",
    total: "Total", matches: "partidos", comps: "competiciones",
  },
};

function getTypeLabels(lang: Lang): Record<CompetitionType, string> {
  const t = CC_T[lang] ?? CC_T.pt;
  return { domestic_league: t.league, domestic_cup: t.cup, european: t.european };
}

// ── Competition logo ─────────────────────────────────────────────────────────

function CompLogo({ name, size = 36 }: { name: string; size?: number }) {
  const logo = getCompetitionLogoByName(name);
  const [err, setErr] = useState(false);

  if (!logo || err) {
    return (
      <div
        className="rounded-lg flex items-center justify-center"
        style={{
          width: size,
          height: size,
          background: "rgba(255,255,255,0.05)",
          border: "1px solid rgba(255,255,255,0.08)",
          flexShrink: 0,
          fontSize: size * 0.45,
        }}
      >
        🏆
      </div>
    );
  }

  return (
    <img
      src={logo}
      alt={name}
      onError={() => setErr(true)}
      style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }}
    />
  );
}

// ── Stacked logos for the Total slide ───────────────────────────────────────

function StackedLogos({ standings }: { standings: CompetitionStanding[] }) {
  // Spaced row (no overlap): overlapping square tiles read as a smudge with
  // 2-3 crests. Up to 4 tiles + a "+N" chip for the rest.
  const visible = standings.slice(0, 4);
  const extra = standings.length - visible.length;
  const tile: React.CSSProperties = {
    borderRadius: 8,
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.09)",
    width: 30,
    height: 30,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  };
  return (
    <div className="flex items-center" style={{ flexShrink: 0, gap: 5 }}>
      {visible.map((s) => (
        <div key={s.id} style={tile}>
          <CompLogo name={s.name} size={20} />
        </div>
      ))}
      {extra > 0 && (
        <div style={{ ...tile, background: "rgba(255,255,255,0.04)" }}>
          <span className="text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.45)" }}>+{extra}</span>
        </div>
      )}
    </div>
  );
}

// ── Slide: total across all competitions ─────────────────────────────────────

interface TotalStats {
  goalsFor: number;
  goalsAgainst: number;
  matchCount: number;
  wins: number;
  draws: number;
  losses: number;
}

function TotalContent({ stats, standings, lang }: { stats: TotalStats; standings: CompetitionStanding[]; lang: Lang }) {
  const t = CC_T[lang] ?? CC_T.pt;
  const diff = stats.goalsFor - stats.goalsAgainst;
  return (
    <div className="flex flex-col gap-1.5 mt-1">
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{stats.wins}V</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{stats.draws}E</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{stats.losses}D</span>
        <span className="text-white/15 text-xs">·</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.4)" }}>
          {stats.matchCount} {t.matches}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="text-xs tabular-nums">
          <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{stats.goalsFor}</span>
          <span style={{ color: "rgba(255,255,255,0.25)" }}> GM</span>
        </span>
        <span className="text-xs tabular-nums">
          <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{stats.goalsAgainst}</span>
          <span style={{ color: "rgba(255,255,255,0.25)" }}> GS</span>
        </span>
        <span className="text-white/15 text-xs">·</span>
        <span
          className="text-xs font-semibold tabular-nums"
          style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}
        >
          {diff > 0 ? "+" : ""}{diff} SG
        </span>
      </div>
      <p className="text-white/20 text-[10px]">
        {standings.length} {t.comps}
      </p>
    </div>
  );
}

// ── Slide: domestic league ───────────────────────────────────────────────────

interface AutoGoals {
  goalsFor: number;
  goalsAgainst: number;
  matchCount: number;
}

function LeagueContent({ s, autoGoals, lang }: { s: CompetitionStanding; autoGoals: AutoGoals | null; lang: Lang }) {
  const t = CC_T[lang] ?? CC_T.pt;
  const gf = autoGoals?.goalsFor ?? 0;
  const ga = autoGoals?.goalsAgainst ?? 0;
  const diff = gf - ga;
  const hasGoals = autoGoals != null;

  if (s.position == null) {
    return (
      <p className="text-white/25 text-xs py-2">{t.noPosition}</p>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end gap-2">
        <span className="text-4xl font-black text-white tabular-nums leading-none">{s.position}°</span>
        <span className="text-white/35 text-xs mb-1">/ {s.totalTeams ?? 20} times</span>
      </div>
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{s.wins ?? 0}V</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{s.draws ?? 0}E</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{s.losses ?? 0}D</span>
        <span className="text-white/15 text-xs">·</span>
        <span className="text-xs font-black text-white tabular-nums">{s.points ?? 0} pts</span>
      </div>
      {hasGoals && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs tabular-nums">
            <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{gf}</span>
            <span style={{ color: "rgba(255,255,255,0.25)" }}> GM</span>
          </span>
          <span className="text-xs tabular-nums">
            <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{ga}</span>
            <span style={{ color: "rgba(255,255,255,0.25)" }}> GS</span>
          </span>
          <span className="text-white/15 text-xs">·</span>
          <span
            className="text-xs font-semibold tabular-nums"
            style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}
          >
            {diff > 0 ? "+" : ""}{diff} SG
          </span>
          <span className="text-white/15 text-[10px] ml-auto" title={t.calcFromMatches}>⚡</span>
        </div>
      )}
    </div>
  );
}

// ── Slide: cup / european ────────────────────────────────────────────────────

interface CupGoals {
  goalsFor: number;
  goalsAgainst: number;
}

function CupContent({ s, goals, lang }: { s: CompetitionStanding; goals?: CupGoals | null; lang: Lang }) {
  const t = CC_T[lang] ?? CC_T.pt;
  const isElim = s.eliminated === true;
  const isChampion = s.phase === "Campeão 🏆";
  const inGroups = s.phase === "Fase de Grupos";
  const hasGroupStats =
    inGroups &&
    s.type === "european" &&
    (s.groupWins != null || s.groupDraws != null || s.groupLosses != null);

  const gf = goals?.goalsFor ?? 0;
  const ga = goals?.goalsAgainst ?? 0;
  const diff = gf - ga;

  return (
    <div className="flex flex-col gap-2 mt-1">
      {s.phase ? (
        <div className="flex items-center gap-2 flex-wrap">
          {isElim && (
            <span
              className="px-2.5 py-1 rounded-full text-xs font-bold"
              style={{
                background: "rgba(248,113,113,0.12)",
                color: "#f87171",
                border: "1px solid rgba(248,113,113,0.2)",
              }}
            >
              {t.eliminated}
            </span>
          )}
          <span
            className="px-2.5 py-1 rounded-full text-xs font-semibold"
            style={
              isChampion
                ? { background: "rgba(251,191,36,0.12)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.2)" }
                : isElim
                ? { background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.35)", border: "1px solid rgba(255,255,255,0.08)" }
                : { background: "rgba(52,211,153,0.10)", color: "#34d399", border: "1px solid rgba(52,211,153,0.18)" }
            }
          >
            {s.phase}
          </span>
        </div>
      ) : (
        <p className="text-white/25 text-xs">{t.noPhase}</p>
      )}
      {hasGroupStats && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{s.groupWins ?? 0}V</span>
          <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{s.groupDraws ?? 0}E</span>
          <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{s.groupLosses ?? 0}D</span>
          <span className="text-white/15 text-xs">·</span>
          <span className="text-xs font-black text-white tabular-nums">{s.groupPoints ?? 0} pts</span>
        </div>
      )}
      {goals != null && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs tabular-nums">
            <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{gf}</span>
            <span style={{ color: "rgba(255,255,255,0.25)" }}> GM</span>
          </span>
          <span className="text-xs tabular-nums">
            <span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{ga}</span>
            <span style={{ color: "rgba(255,255,255,0.25)" }}> GS</span>
          </span>
          <span className="text-white/15 text-xs">·</span>
          <span
            className="text-xs font-semibold tabular-nums"
            style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}
          >
            {diff > 0 ? "+" : ""}{diff} SG
          </span>
        </div>
      )}
    </div>
  );
}

// ── Edit form ────────────────────────────────────────────────────────────────

type EditDraft = CompetitionStanding;

function EditForm({
  draft,
  onChange,
  onSave,
  onDelete,
  onCancel,
  canDelete,
  lang,
}: {
  draft: EditDraft;
  onChange: (patch: Partial<EditDraft>) => void;
  onSave: () => void;
  onDelete: () => void;
  onCancel: () => void;
  canDelete: boolean;
  lang: Lang;
}) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  const numInput = (label: string, field: keyof EditDraft, min = 0, max = 99) => (
    <div className="flex flex-col gap-1">
      <label className="text-white/40 text-xs">{label}</label>
      <input
        type="number"
        min={min}
        max={max}
        value={(draft[field] as number) ?? 0}
        onChange={(e) => onChange({ [field]: Math.max(min, Math.min(max, Number(e.target.value) || 0)) })}
        className="w-full px-2.5 py-1.5 rounded-lg text-white text-sm font-semibold focus:outline-none glass tabular-nums"
      />
    </div>
  );

  const isLeague = draft.type === "domestic_league";
  const isCup = draft.type !== "domestic_league";
  const inGroups = draft.phase === "Fase de Grupos";

  return (
    <div className="flex flex-col gap-3">
      {/* Type selector */}
      <div className="flex flex-col gap-1.5">
        <label className="text-white/40 text-xs">{t.type}</label>
        <div className="flex gap-1.5">
          {(["domestic_league", "domestic_cup", "european"] as CompetitionType[]).map((ct) => (
            <button
              key={ct}
              onClick={() => onChange({ type: ct })}
              className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={
                draft.type === ct
                  ? { background: "var(--club-gradient)", color: "#fff" }
                  : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }
              }
            >
              {TYPE_LABELS[ct]}
            </button>
          ))}
        </div>
      </div>

      {/* League fields */}
      {isLeague && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {numInput(t.position, "position", 1, 40)}
            {numInput(t.numTeams, "totalTeams", 2, 40)}
            {numInput(t.wins, "wins", 0, 99)}
            {numInput(t.draws, "draws", 0, 99)}
            {numInput(t.losses, "losses", 0, 99)}
          </div>
          <p className="text-white/30 text-xs">
            {t.autoPoints} ({(draft.wins ?? 0) * 3 + (draft.draws ?? 0)} pts)
          </p>
        </>
      )}

      {/* Cup / European fields */}
      {isCup && (
        <>
          <div className="flex flex-col gap-1.5">
            <label className="text-white/40 text-xs">{t.currentPhase}</label>
            <select
              value={draft.phase ?? ""}
              onChange={(e) => onChange({ phase: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg text-white text-sm font-semibold focus:outline-none"
              style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <option value="">{t.selectPhase}</option>
              {draft.phase && !(CUP_PHASES as readonly string[]).includes(draft.phase) && (
                <option key={draft.phase} value={draft.phase}>{draft.phase}</option>
              )}
              {[...CUP_PHASES].map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.eliminated ?? false}
              onChange={(e) => onChange({ eliminated: e.target.checked })}
              className="rounded"
            />
            <span className="text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>{t.eliminatedPhase}</span>
          </label>
          {/* Group stage stats for European cups */}
          {draft.type === "european" && inGroups && (
            <>
              <p className="text-white/40 text-xs font-medium tracking-wide uppercase">{t.group}</p>
              <div className="grid grid-cols-2 gap-2">
                {numInput(t.wins, "groupWins", 0, 20)}
                {numInput(t.draws, "groupDraws", 0, 20)}
                {numInput(t.losses, "groupLosses", 0, 20)}
                {numInput(t.points, "groupPoints", 0, 60)}
              </div>
            </>
          )}
        </>
      )}

      {/* Actions */}
      <div className="flex flex-col gap-2 pt-1">
        <div className="flex gap-2">
          <button
            onClick={onSave}
            className="flex-1 py-2 rounded-xl text-xs font-bold text-white transition-all hover:opacity-90 active:scale-95"
            style={{ background: "var(--club-gradient)" }}
          >
            {t.save}
          </button>
          <button
            onClick={onCancel}
            className="px-3 py-2 rounded-xl text-xs transition-all glass"
            style={{ color: "rgba(255,255,255,0.35)" }}
          >
            {t.cancel}
          </button>
        </div>
        {canDelete && (
          <button
            onClick={() => {
              const msg = lang === "en" ? `Remove "${draft.name}" from this season? Registered matches are kept.`
                : lang === "de" ? `"${draft.name}" aus dieser Saison entfernen? Erfasste Spiele bleiben erhalten.`
                : lang === "es" ? `¿Eliminar "${draft.name}" de esta temporada? Los partidos registrados se mantienen.`
                : `Remover "${draft.name}" desta temporada? As partidas registradas são mantidas.`;
              if (confirm(msg)) onDelete();
            }}
            className="w-full py-2 rounded-xl text-xs font-bold transition-all hover:opacity-80 active:scale-95 flex items-center justify-center gap-1.5"
            style={{ background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.25)", color: "#f87171" }}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {t.remove}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Add form ─────────────────────────────────────────────────────────────────

function AddForm({
  clubLeague,
  onAdd,
  onCancel,
  lang,
}: {
  clubLeague: string;
  onAdd: (s: CompetitionStanding) => void;
  onCancel: () => void;
  lang: Lang;
}) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  const [name, setName] = useState("");
  const [type, setType] = useState<CompetitionType>("domestic_cup");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const allNames = useMemo(() => ALL_COMPETITIONS.map((c) => c.displayName ?? c.name), []);

  useEffect(() => {
    if (name.length < 2) { setSuggestions([]); return; }
    const q = name.toLowerCase();
    setSuggestions(allNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 6));
  }, [name, allNames]);

  const pick = (n: string) => {
    setName(n);
    setType(classifyComp(n, clubLeague));
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const submit = () => {
    if (!name.trim()) return;
    onAdd({ id: generateCompetitionId(), name: name.trim(), type });
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-white/50 text-xs font-semibold uppercase tracking-wide">{t.newComp}</p>
      <div className="relative">
        <input
          type="text"
          placeholder={t.compName}
          value={name}
          onChange={(e) => { setName(e.target.value); setShowSuggestions(true); }}
          onFocus={() => setShowSuggestions(true)}
          className="w-full px-2.5 py-1.5 rounded-lg text-white text-sm focus:outline-none"
          style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.08)" }}
          autoFocus
        />
        {showSuggestions && suggestions.length > 0 && (
          <div
            className="absolute z-20 top-full left-0 right-0 mt-1 rounded-xl overflow-hidden"
            style={{ background: "#1a1225", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            {suggestions.map((s) => (
              <button
                key={s}
                onMouseDown={() => pick(s)}
                className="w-full text-left px-3 py-2 text-xs transition-colors"
                style={{ color: "rgba(255,255,255,0.7)" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.06)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        {(["domestic_league", "domestic_cup", "european"] as CompetitionType[]).map((ct) => (
          <button
            key={ct}
            onClick={() => setType(ct)}
            className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={
              type === ct
                ? { background: "var(--club-gradient)", color: "#fff" }
                : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }
            }
          >
            {TYPE_LABELS[ct]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          onClick={submit}
          className="flex-1 py-2 rounded-xl text-xs font-bold text-white transition-all hover:opacity-90 active:scale-95"
          style={{ background: "var(--club-gradient)" }}
        >
          {t.add}
        </button>
        <button
          onClick={onCancel}
          className="px-3 py-2 rounded-xl text-xs glass transition-all"
          style={{ color: "rgba(255,255,255,0.35)" }}
        >
          {t.cancel}
        </button>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function CompetitionsCard({
  seasonId,
  clubLeague,
  competitions = [],
  isReadOnly,
  externalLeaguePosition,
  matches = [],
  lang = "pt",
  onCurrentStandingChange,
  standingsVersion,
}: CompetitionsCardProps) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  // ── Initialize standings ──────────────────────────────────────────────
  const [standings, setStandings] = useState<CompetitionStanding[]>(() => {
    const stored = getCompetitionStandings(seasonId);
    if (stored.length > 0) return stored;
    const existing = getLeaguePosition(seasonId);
    const initial = buildInitial(clubLeague, competitions, existing);
    if (initial.length > 0) setCompetitionStandings(seasonId, initial);
    return initial;
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [mode, setMode] = useState<"view" | "edit" | "add">("view");
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);

  // Re-sync from storage whenever Dashboard updates standings externally
  // (backfill on mount, match engine after each new match). Skip when editing.
  useEffect(() => {
    if (mode !== "view") return;
    const fresh = getCompetitionStandings(seasonId);
    if (fresh.length > 0) setStandings(fresh);
  }, [standingsVersion, seasonId]); // eslint-disable-line react-hooks/exhaustive-deps

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const touchStartX = useRef<number | null>(null);

  // Declared here so startTimer's useCallback dependency array can reference them
  const showTotal = standings.length >= 2;
  const totalSlides = standings.length + (showTotal ? 1 : 0);

  // ── Carousel auto-advance ─────────────────────────────────────────────
  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (totalSlides <= 1) return;
    timerRef.current = setInterval(() => {
      setCurrentIndex((i) => (i + 1) % totalSlides);
    }, 6000);
  }, [totalSlides]);

  useEffect(() => {
    if (mode !== "view") {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    startTimer();
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [mode, startTimer]);

  // ── Sync externalLeaguePosition → domestic_league entry ──────────────
  const prevExtRef = useRef<LeaguePosition | null | undefined>(undefined);
  useEffect(() => {
    if (!externalLeaguePosition) return;
    if (externalLeaguePosition === prevExtRef.current) return;
    prevExtRef.current = externalLeaguePosition;

    setStandings((prev) => {
      const leagueIdx = prev.findIndex((s) => s.type === "domestic_league");
      if (leagueIdx < 0) return prev;
      const updated = prev.map((s, i) =>
        i === leagueIdx
          ? {
              ...s,
              position: externalLeaguePosition.position,
              totalTeams: externalLeaguePosition.totalTeams,
              wins: externalLeaguePosition.wins,
              draws: externalLeaguePosition.draws,
              losses: externalLeaguePosition.losses,
              points: externalLeaguePosition.points,
            }
          : s,
      );
      setCompetitionStandings(seasonId, updated);
      return updated;
    });
  }, [externalLeaguePosition, seasonId]);

  // ── Auto-goals (league matches only, by competition name) ─────────────
  const autoGoals = useMemo<AutoGoals | null>(() => {
    const leagueEntry = standings.find((s) => s.type === "domestic_league");
    if (!leagueEntry || matches.length === 0) return null;
    const lm = matches.filter((m) => leagueKey(m.tournament) === leagueKey(leagueEntry.name));
    if (lm.length === 0) return null;
    return {
      goalsFor: lm.reduce((sum, m) => sum + m.myScore, 0),
      goalsAgainst: lm.reduce((sum, m) => sum + m.opponentScore, 0),
      matchCount: lm.length,
    };
  }, [matches, standings]);

  // ── Goals for all competitions (computed live from match log) ──────────
  const allCompGoals = useMemo<Record<string, CupGoals>>(() => {
    if (matches.length === 0) return {};
    const result: Record<string, CupGoals> = {};
    for (const s of standings) {
      if (s.type === "domestic_league") continue; // league uses autoGoals above
      const g = computeGoalsForCompetition(s, matches, standings);
      if (g) result[s.id] = { goalsFor: g.goalsFor, goalsAgainst: g.goalsAgainst };
    }
    return result;
  }, [matches, standings]);

  // ── Total stats across ALL competitions ──────────────────────────────
  const totalStats = useMemo<TotalStats>(() => {
    let gf = autoGoals?.goalsFor ?? 0;
    let ga = autoGoals?.goalsAgainst ?? 0;
    for (const g of Object.values(allCompGoals)) {
      gf += g.goalsFor;
      ga += g.goalsAgainst;
    }
    let w = 0, d = 0, l = 0;
    for (const m of matches) {
      if (m.myScore > m.opponentScore) w++;
      else if (m.myScore === m.opponentScore) d++;
      else l++;
    }
    return { goalsFor: gf, goalsAgainst: ga, matchCount: matches.length, wins: w, draws: d, losses: l };
  }, [autoGoals, allCompGoals, matches]);

  // ── Safe index ────────────────────────────────────────────────────────
  const safeIdx = Math.min(currentIndex, Math.max(0, totalSlides - 1));
  const isOnTotalSlide = showTotal && safeIdx === standings.length;
  const current = isOnTotalSlide ? null : (standings[safeIdx] ?? null);

  // ── Notify parent of active competition (synchronous, before paint) ───
  useLayoutEffect(() => {
    onCurrentStandingChange?.(current);
  }, [current, onCurrentStandingChange]);

  // ── Navigation ────────────────────────────────────────────────────────
  const goTo = (idx: number) => { setCurrentIndex(idx); startTimer(); };
  const prev = () => goTo((safeIdx - 1 + totalSlides) % totalSlides);
  const next = () => goTo((safeIdx + 1) % totalSlides);

  // ── Edit handlers ─────────────────────────────────────────────────────
  const openEdit = () => {
    if (!current) return;
    setEditDraft({ ...current });
    setMode("edit");
  };

  const saveEdit = () => {
    if (!editDraft) return;
    const updated = standings.map((s) => {
      if (s.id !== editDraft.id) return s;
      const merged = { ...s, ...editDraft };
      if (merged.type === "domestic_league") {
        merged.points = (merged.wins ?? 0) * 3 + (merged.draws ?? 0);
      }
      return merged;
    });
    persist(updated);
    setMode("view");
    setEditDraft(null);
  };

  const deleteComp = () => {
    if (!editDraft) return;
    const updated = standings.filter((s) => s.id !== editDraft.id);
    persist(updated);
    if (safeIdx >= updated.length) setCurrentIndex(Math.max(0, updated.length - 1));
    setMode("view");
    setEditDraft(null);
  };

  const addComp = (s: CompetitionStanding) => {
    let base = [...standings];
    // Only one domestic_league allowed
    if (s.type === "domestic_league") {
      base = base.map((e) =>
        e.type === "domestic_league" ? { ...e, type: "domestic_cup" as CompetitionType } : e,
      );
    }
    const updated = [...base, s];
    persist(updated);
    setCurrentIndex(updated.length - 1);
    setMode("view");
  };

  const persist = (updated: CompetitionStanding[]) => {
    setStandings(updated);
    setCompetitionStandings(seasonId, updated);
  };

  // ── Render: edit mode ─────────────────────────────────────────────────
  if (mode === "edit" && editDraft) {
    return (
      <div className="glass rounded-2xl p-5 flex flex-col gap-4">
        <style>{`@keyframes compSlideIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}`}</style>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CompLogo name={editDraft.name} size={24} />
            <span className="text-white/75 text-sm font-bold truncate max-w-[160px]">{editDraft.name}</span>
          </div>
          <button
            onClick={() => { setMode("view"); setEditDraft(null); }}
            className="text-white/25 hover:text-white/55 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <EditForm
          draft={editDraft}
          onChange={(patch) => setEditDraft((d) => d ? { ...d, ...patch } : d)}
          onSave={saveEdit}
          onDelete={deleteComp}
          onCancel={() => { setMode("view"); setEditDraft(null); }}
          canDelete={true}
          lang={lang}
        />
      </div>
    );
  }

  // ── Render: add mode ──────────────────────────────────────────────────
  if (mode === "add") {
    return (
      <div className="glass rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="text-white/50 text-xs font-bold uppercase tracking-wide">{t.title}</span>
          <button
            onClick={() => setMode("view")}
            className="text-white/25 hover:text-white/55 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <AddForm
          clubLeague={clubLeague}
          onAdd={addComp}
          onCancel={() => setMode("view")}
          lang={lang}
        />
      </div>
    );
  }

  // ── Render: empty ─────────────────────────────────────────────────────
  if (standings.length === 0) {
    return (
      <div className="glass rounded-2xl p-5 flex flex-col gap-3 items-center justify-center text-center" style={{ minHeight: 150 }}>
        <span className="text-white/50 text-xs font-bold uppercase tracking-wide">Competições</span>
        <p className="text-white/25 text-xs">{t.noComps}</p>
        {!isReadOnly && (
          <button
            onClick={() => setMode("add")}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-80"
            style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)" }}
          >
            {t.addBtn}
          </button>
        )}
      </div>
    );
  }

  // ── Render: carousel ─────────────────────────────────────────────────
  return (
    <div
      className="glass rounded-2xl p-5 flex flex-col gap-3 relative"
      style={{ minHeight: 160 }}
      onTouchStart={(e) => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || standings.length <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) < 40) return; // ignore taps / tiny drags
        if (dx < 0) next(); else prev();
      }}
    >
      <style>{`@keyframes compSlideIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}`}</style>

      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-white/40 text-xs font-bold uppercase tracking-widest">
          {t.title}
        </span>
        {!isReadOnly && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMode("add")}
              className="text-white/25 hover:text-white/55 transition-colors"
              title={t.addTitle}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
            <button
              onClick={openEdit}
              className="text-white/25 hover:text-white/55 transition-colors"
              title={t.editTitle}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* Slide — key forces remount + CSS animation on change */}
      <div
        key={isOnTotalSlide ? "total" : `${safeIdx}-${current?.id ?? ""}`}
        className="flex flex-col gap-2 flex-1"
        style={{ animation: "compSlideIn 0.28s ease" }}
      >
        {isOnTotalSlide ? (
          /* ── Total slide ── */
          <>
            <div className="flex items-center gap-2.5">
              <StackedLogos standings={standings} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug">{t.total}</span>
                <span
                  className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md"
                  style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)" }}
                >
                  {standings.length} {t.comps}
                </span>
              </div>
            </div>
            <TotalContent stats={totalStats} standings={standings} lang={lang} />
          </>
        ) : current ? (
          /* ── Individual competition slide ── */
          <>
            <div className="flex items-center gap-2.5">
              <CompLogo name={current.name} size={36} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug truncate">{current.name}</span>
                <span
                  className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md"
                  style={
                    current.type === "domestic_league"
                      ? { background: "rgba(var(--club-primary-rgb),0.12)", color: "var(--club-primary)" }
                      : current.type === "european"
                      ? { background: "rgba(52,211,153,0.10)", color: "#34d399" }
                      : { background: "rgba(251,191,36,0.10)", color: "#fbbf24" }
                  }
                >
                  {TYPE_LABELS[current.type]}
                </span>
              </div>
            </div>
            {current.type === "domestic_league" ? (
              <LeagueContent s={current} autoGoals={autoGoals} lang={lang} />
            ) : (
              <CupContent s={current} goals={allCompGoals[current.id] ?? null} lang={lang} />
            )}
          </>
        ) : null}
      </div>

      {/* Navigation — dots + arrows */}
      {totalSlides > 1 && (
        <div className="flex items-center justify-between mt-auto pt-0.5">
          {/* Dots — individual competitions + total dot */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalSlides }).map((_, i) => {
              const isTotal = showTotal && i === standings.length;
              const isActive = i === safeIdx;
              return (
                <button
                  key={i}
                  onClick={() => goTo(i)}
                  className="rounded-full transition-all duration-300"
                  style={{
                    width: isActive ? 18 : 6,
                    height: 6,
                    background: isActive
                      ? isTotal ? "rgba(255,255,255,0.55)" : "var(--club-primary)"
                      : "rgba(255,255,255,0.15)",
                  }}
                />
              );
            })}
          </div>
          {/* Arrow buttons */}
          <div className="flex items-center gap-0.5">
            <button
              onClick={prev}
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: "rgba(255,255,255,0.3)" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.3)")}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              onClick={next}
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: "rgba(255,255,255,0.3)" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.3)")}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
