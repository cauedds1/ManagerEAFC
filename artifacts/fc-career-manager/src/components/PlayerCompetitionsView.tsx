import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import type { Lang } from "@/lib/i18n";
import type { PlayerCareer, PlayerCompetition, PlayerCompetitionType, PlayerMatch } from "@/types/player";
import { playerRawFetch } from "@/lib/playerApi";
import { listSeasons } from "@/lib/playerSeasonsApi";
import {
  listPlayerCompetitions, createPlayerCompetition, updatePlayerCompetition, deletePlayerCompetition,
} from "@/lib/playerCompetitionsApi";
import {
  getCompetitionLogoByName, isEuropeanCompetition, isDomesticCupCompetition, isDomesticLeagueCompetition, ALL_COMPETITIONS,
} from "@/lib/footballApiMap";
import { buildCupRun, computeLeagueRecord, extractPhase, type CupRun } from "@/lib/playerCompetitionEngine";
import { PlayerCompetitionBracket } from "./PlayerCompetitionBracket";

// Player-mode accent (replaces manager's club gradient/primary CSS vars).
const G = "#00e676";
const G_RGB = "0,230,118";
const GRAD = "linear-gradient(135deg, #00e676 0%, #00b894 100%)";

// Champion / group markers (phases are derived from the match log now).
const CHAMPION = "Campeão 🏆";
const GROUPS = "Fase de Grupos";

const PHASE_LABELS: Record<string, Partial<Record<Lang, string>>> = {
  "Fase de Grupos": { en: "Group Stage", de: "Gruppenphase", es: "Fase de Grupos" },
  "Playoff de Acesso": { en: "Play-off Round", de: "Playoff-Runde", es: "Playoff de Acceso" },
  "Oitavas de Final": { en: "Round of 16", de: "Achtelfinale", es: "Octavos de Final" },
  "Quartas de Final": { en: "Quarter-finals", de: "Viertelfinale", es: "Cuartos de Final" },
  "Semifinal": { en: "Semi-finals", de: "Halbfinale", es: "Semifinal" },
  "Final": { en: "Final", de: "Finale", es: "Final" },
  "Campeão 🏆": { en: "Champion 🏆", de: "Meister 🏆", es: "Campeón 🏆" },
};
function phaseLabel(phase: string, lang: Lang): string {
  if (!phase) return "";
  return PHASE_LABELS[phase]?.[lang] ?? phase;
}

const CC_T: Record<Lang, Record<string, string>> = {
  pt: { league: "Liga", cup: "Copa", european: "Europeia", noPosition: "Posição não registrada", eliminated: "Eliminado", noPhase: "Fase não registrada", type: "Tipo", position: "Posição", numTeams: "Nº de times", wins: "Vitórias", draws: "Empates", losses: "Derrotas", points: "Pontos", autoPoints: "ℹ Pontos calculados automaticamente", currentPhase: "Fase alcançada", selectPhase: "Selecionar fase...", eliminatedPhase: "Eliminado nesta fase", group: "Grupo", save: "Salvar", cancel: "Cancelar", remove: "Remover competição", newComp: "Nova competição", compName: "Nome da competição", add: "Adicionar", noComps: "Nenhuma competição registrada", addBtn: "+ Adicionar", title: "Competições", addTitle: "Adicionar competição", editTitle: "Editar competição atual", calcFromMatches: "Calculado das suas partidas", total: "Geral", matches: "jogos", comps: "competições", season: "Temporada", intro: "Registre o desempenho do seu time em cada competição.", cupAutoNote: "A fase, o chaveamento e o campeão são montados automaticamente pelas partidas que você registrar nesta copa.", wAb: "V", dAb: "E", lAb: "D", gfAb: "GM", gaAb: "GS", gdAb: "SG" },
  en: { league: "League", cup: "Cup", european: "European", noPosition: "Position not recorded", eliminated: "Eliminated", noPhase: "Stage not recorded", type: "Type", position: "Position", numTeams: "No. of teams", wins: "Wins", draws: "Draws", losses: "Losses", points: "Points", autoPoints: "ℹ Points calculated automatically", currentPhase: "Stage reached", selectPhase: "Select stage...", eliminatedPhase: "Eliminated at this stage", group: "Group", save: "Save", cancel: "Cancel", remove: "Remove competition", newComp: "New competition", compName: "Competition name", add: "Add", noComps: "No competitions recorded", addBtn: "+ Add", title: "Competitions", addTitle: "Add competition", editTitle: "Edit current competition", calcFromMatches: "Calculated from your matches", total: "Overall", matches: "matches", comps: "competitions", season: "Season", intro: "Record your team's performance in each competition.", cupAutoNote: "The stage, bracket and champion are built automatically from the matches you register in this cup.", wAb: "W", dAb: "D", lAb: "L", gfAb: "GF", gaAb: "GA", gdAb: "GD" },
  de: { league: "Liga", cup: "Pokal", european: "Europäisch", noPosition: "Position nicht eingetragen", eliminated: "Ausgeschieden", noPhase: "Phase nicht eingetragen", type: "Typ", position: "Position", numTeams: "Anz. Teams", wins: "Siege", draws: "Unentschieden", losses: "Niederlagen", points: "Punkte", autoPoints: "ℹ Punkte automatisch berechnet", currentPhase: "Erreichte Phase", selectPhase: "Phase wählen...", eliminatedPhase: "In dieser Phase ausgeschieden", group: "Gruppe", save: "Speichern", cancel: "Abbrechen", remove: "Wettbewerb entfernen", newComp: "Neuer Wettbewerb", compName: "Name des Wettbewerbs", add: "Hinzufügen", noComps: "Keine Wettbewerbe eingetragen", addBtn: "+ Hinzufügen", title: "Wettbewerbe", addTitle: "Wettbewerb hinzufügen", editTitle: "Aktuellen Wettbewerb bearbeiten", calcFromMatches: "Aus deinen Spielen berechnet", total: "Gesamt", matches: "Spiele", comps: "Wettbewerbe", season: "Saison", intro: "Erfasse die Leistung deines Teams in jedem Wettbewerb.", cupAutoNote: "Phase, Turnierbaum und Meister werden automatisch aus den Spielen dieses Pokals erstellt.", wAb: "S", dAb: "U", lAb: "N", gfAb: "T+", gaAb: "T-", gdAb: "TD" },
  es: { league: "Liga", cup: "Copa", european: "Europea", noPosition: "Posición no registrada", eliminated: "Eliminado", noPhase: "Fase no registrada", type: "Tipo", position: "Posición", numTeams: "Nº de equipos", wins: "Victorias", draws: "Empates", losses: "Derrotas", points: "Puntos", autoPoints: "ℹ Puntos calculados automáticamente", currentPhase: "Fase alcanzada", selectPhase: "Seleccionar fase...", eliminatedPhase: "Eliminado en esta fase", group: "Grupo", save: "Guardar", cancel: "Cancelar", remove: "Eliminar competición", newComp: "Nueva competición", compName: "Nombre de la competición", add: "Añadir", noComps: "Ninguna competición registrada", addBtn: "+ Añadir", title: "Competiciones", addTitle: "Añadir competición", editTitle: "Editar competición actual", calcFromMatches: "Calculado de tus partidos", total: "General", matches: "partidos", comps: "competiciones", season: "Temporada", intro: "Registra el rendimiento de tu equipo en cada competición.", cupAutoNote: "La fase, el cuadro y el campeón se arman automáticamente con los partidos que registres en esta copa.", wAb: "V", dAb: "E", lAb: "D", gfAb: "GF", gaAb: "GC", gdAb: "DG" },
};

function getTypeLabels(lang: Lang): Record<PlayerCompetitionType, string> {
  const t = CC_T[lang] ?? CC_T.pt;
  return { domestic_league: t.league, domestic_cup: t.cup, european: t.european };
}
function classifyComp(name: string, clubLeague: string): PlayerCompetitionType {
  if (name.toLowerCase() === (clubLeague || "").toLowerCase()) return "domestic_league";
  if (isEuropeanCompetition(name)) return "european";
  if (isDomesticCupCompetition(name)) return "domestic_cup";
  if (isDomesticLeagueCompetition(name)) return "domestic_league";
  // The suggestion picker shows displayName, which the name-based helpers above
  // don't match — resolve via the catalog entry so the type preselects right.
  const entry = ALL_COMPETITIONS.find((c) => (c.displayName ?? c.name).toLowerCase() === name.toLowerCase());
  if (entry) return entry.type === "international" ? "european" : "domestic_league";
  return "domestic_cup";
}

// ── Deleted-competition tombstones ───────────────────────────────────────────
// Auto-create rebuilds competitions from the match log; without a tombstone,
// deleting a cup that still has matches would resurrect it on the next load
// (wiping its manual bracket). Adding it back manually clears the tombstone.
function tombKey(careerId: number, season: string): string { return `fc_comp_tomb_${careerId}_${season}`; }
function getTombstones(careerId: number, season: string): Set<string> {
  try { return new Set((JSON.parse(localStorage.getItem(tombKey(careerId, season)) || "[]") as string[]).map((x) => x.toLowerCase())); }
  catch { return new Set(); }
}
function setTombstone(careerId: number, season: string, name: string, on: boolean): void {
  try {
    const cur = getTombstones(careerId, season);
    if (on) cur.add(name.toLowerCase()); else cur.delete(name.toLowerCase());
    localStorage.setItem(tombKey(careerId, season), JSON.stringify([...cur]));
  } catch { /* ignore */ }
}

// ── Competition logo ─────────────────────────────────────────────────────────
function CompLogo({ name, size = 36 }: { name: string; size?: number }) {
  const logo = getCompetitionLogoByName(name);
  const [err, setErr] = useState(false);
  if (!logo || err) {
    return (
      <div className="rounded-lg flex items-center justify-center" style={{ width: size, height: size, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", flexShrink: 0, fontSize: size * 0.45 }}>🏆</div>
    );
  }
  return <img src={logo} alt={name} onError={() => setErr(true)} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />;
}

// ── Stacked logos for the Total slide ───────────────────────────────────────
function StackedLogos({ standings }: { standings: PlayerCompetition[] }) {
  const visible = standings.slice(0, 5);
  return (
    <div className="flex items-center" style={{ flexShrink: 0 }}>
      {visible.map((s, i) => (
        <div key={s.id} style={{ marginLeft: i === 0 ? 0 : -10, zIndex: visible.length - i, position: "relative", borderRadius: 8, background: "rgba(255,255,255,0.04)", border: "1.5px solid rgba(255,255,255,0.08)", width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CompLogo name={s.name} size={26} />
        </div>
      ))}
    </div>
  );
}

interface TotalStats { goalsFor: number; goalsAgainst: number; matchCount: number; wins: number; draws: number; losses: number }
interface Goals { goalsFor: number; goalsAgainst: number; matchCount: number }

// ── Slide: total across all competitions ─────────────────────────────────────
function TotalContent({ stats, standings, lang }: { stats: TotalStats; standings: PlayerCompetition[]; lang: Lang }) {
  const t = CC_T[lang] ?? CC_T.pt;
  const diff = stats.goalsFor - stats.goalsAgainst;
  return (
    <div className="flex flex-col gap-1.5 mt-1">
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{stats.wins}{t.wAb}</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{stats.draws}{t.dAb}</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{stats.losses}{t.lAb}</span>
        <span className="text-white/15 text-xs">·</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.4)" }}>{stats.matchCount} {t.matches}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{stats.goalsFor}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gfAb}</span></span>
        <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{stats.goalsAgainst}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gaAb}</span></span>
        <span className="text-white/15 text-xs">·</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}>{diff > 0 ? "+" : ""}{diff} {t.gdAb}</span>
      </div>
      <p className="text-white/20 text-[10px]">{standings.length} {t.comps}</p>
    </div>
  );
}

// ── Slide: domestic league ───────────────────────────────────────────────────
function LeagueContent({ s, autoGoals, lang }: { s: PlayerCompetition; autoGoals: Goals | null; lang: Lang }) {
  const t = CC_T[lang] ?? CC_T.pt;
  const gf = autoGoals?.goalsFor ?? 0;
  const ga = autoGoals?.goalsAgainst ?? 0;
  const diff = gf - ga;
  const hasGoals = autoGoals != null;
  const hasRecord = (s.wins ?? 0) + (s.draws ?? 0) + (s.losses ?? 0) > 0;
  // No position AND nothing else recorded → the placeholder; otherwise always
  // show whatever exists (record/goals shouldn't hide behind a missing position).
  if (s.position == null && !hasRecord && !hasGoals) return <p className="text-white/25 text-xs py-2">{t.noPosition}</p>;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-end gap-2">
        <span className="text-4xl font-black text-white tabular-nums leading-none">{s.position != null ? `${s.position}°` : "—"}</span>
        <span className="text-white/35 text-xs mb-1">/ {s.totalTeams ?? 20}</span>
      </div>
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{s.wins ?? 0}{t.wAb}</span>
        <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{s.draws ?? 0}{t.dAb}</span>
        <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{s.losses ?? 0}{t.lAb}</span>
        <span className="text-white/15 text-xs">·</span>
        <span className="text-xs font-black text-white tabular-nums">{s.points ?? 0} pts</span>
      </div>
      {hasGoals && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{gf}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gfAb}</span></span>
          <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{ga}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gaAb}</span></span>
          <span className="text-white/15 text-xs">·</span>
          <span className="text-xs font-semibold tabular-nums" style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}>{diff > 0 ? "+" : ""}{diff} {t.gdAb}</span>
          <span className="text-white/15 text-[10px] ml-auto" title={t.calcFromMatches}>⚡</span>
        </div>
      )}
    </div>
  );
}

// ── Slide: cup / european (DERIVED from the match log) ───────────────────────
const DC_T: Record<Lang, { champion: string; running: string; noRun: string; viewBracket: string; groupPhase: string }> = {
  pt: { champion: "Campeão 🏆", running: "Em andamento", noRun: "Registre partidas para montar o chaveamento", viewBracket: "Ver chaveamento", groupPhase: "Grupos" },
  en: { champion: "Champion 🏆", running: "In progress", noRun: "Register matches to build the bracket", viewBracket: "View bracket", groupPhase: "Groups" },
  de: { champion: "Meister 🏆", running: "Läuft", noRun: "Erfasse Spiele, um den Baum zu bauen", viewBracket: "Baum ansehen", groupPhase: "Gruppen" },
  es: { champion: "Campeón 🏆", running: "En curso", noRun: "Registra partidos para armar el cuadro", viewBracket: "Ver cuadro", groupPhase: "Grupos" },
};

function DerivedCupContent({ run, goals, groupRec, lang, onOpenBracket }: {
  run: CupRun | undefined; goals?: Goals | null;
  groupRec: { w: number; d: number; l: number; points: number } | null;
  lang: Lang; onOpenBracket: () => void;
}) {
  const t = CC_T[lang] ?? CC_T.pt;
  const dt = DC_T[lang] ?? DC_T.pt;
  const gf = goals?.goalsFor ?? 0;
  const ga = goals?.goalsAgainst ?? 0;
  const diff = gf - ga;
  const status = run?.status ?? "empty";
  const hasRun = (run?.rounds.length ?? 0) > 0;

  const pill = status === "champion"
    ? { text: dt.champion, style: { background: "rgba(251,191,36,0.12)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.2)" } }
    : status === "eliminated"
    ? { text: `${t.eliminated} · ${phaseLabel(run?.eliminatedStage ?? "", lang)}`, style: { background: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.2)" } }
    : hasRun
    ? { text: phaseLabel(run?.currentStage ?? "", lang) || dt.running, style: { background: "rgba(52,211,153,0.10)", color: "#34d399", border: "1px solid rgba(52,211,153,0.18)" } }
    : null;

  return (
    <div className="flex flex-col gap-2 mt-1">
      {pill ? (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold" style={pill.style}>{pill.text}</span>
        </div>
      ) : groupRec ? null : (
        <p className="text-white/25 text-xs">{dt.noRun}</p>
      )}
      {groupRec && (
        <div className="flex items-center gap-2.5">
          <span className="text-white/30 text-[10px] font-bold uppercase">{dt.groupPhase}</span>
          <span className="text-xs font-semibold tabular-nums" style={{ color: "#34d399" }}>{groupRec.w}{t.wAb}</span>
          <span className="text-xs tabular-nums" style={{ color: "rgba(255,255,255,0.35)" }}>{groupRec.d}{t.dAb}</span>
          <span className="text-xs font-semibold tabular-nums" style={{ color: "#f87171" }}>{groupRec.l}{t.lAb}</span>
          <span className="text-white/15 text-xs">·</span>
          <span className="text-xs font-black text-white tabular-nums">{groupRec.points} pts</span>
        </div>
      )}
      {goals != null && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{gf}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gfAb}</span></span>
          <span className="text-xs tabular-nums"><span className="font-semibold" style={{ color: "rgba(255,255,255,0.65)" }}>{ga}</span><span style={{ color: "rgba(255,255,255,0.25)" }}> {t.gaAb}</span></span>
          <span className="text-white/15 text-xs">·</span>
          <span className="text-xs font-semibold tabular-nums" style={{ color: diff > 0 ? "#34d399" : diff < 0 ? "#f87171" : "rgba(255,255,255,0.3)" }}>{diff > 0 ? "+" : ""}{diff} {t.gdAb}</span>
        </div>
      )}
      {hasRun && (
        <button onClick={onOpenBracket} className="mt-1 self-start px-3 py-1.5 rounded-lg text-xs font-bold transition-all hover:opacity-90 active:scale-95 flex items-center gap-1.5" style={{ background: `rgba(${G_RGB},0.12)`, color: G, border: `1px solid rgba(${G_RGB},0.28)` }}>
          🏆 {dt.viewBracket}
        </button>
      )}
    </div>
  );
}

// ── Edit form ────────────────────────────────────────────────────────────────
type EditDraft = {
  id: number; name: string; type: PlayerCompetitionType;
  position?: number | null; totalTeams?: number | null; wins?: number | null; draws?: number | null; losses?: number | null; points?: number | null;
  phase?: string; eliminated?: boolean;
  groupWins?: number | null; groupDraws?: number | null; groupLosses?: number | null; groupPoints?: number | null;
};

function EditForm({ draft, onChange, onSave, onDelete, onCancel, canDelete, lang, saving }: {
  draft: EditDraft; onChange: (patch: Partial<EditDraft>) => void; onSave: () => void; onDelete: () => void; onCancel: () => void; canDelete: boolean; lang: Lang; saving: boolean;
}) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  const numInput = (label: string, field: keyof EditDraft, min = 0, max = 99) => (
    <div className="flex flex-col gap-1">
      <label className="text-white/40 text-xs">{label}</label>
      <input type="number" min={min} max={max} value={(draft[field] as number | null) ?? ""} onChange={(e) => onChange({ [field]: e.target.value === "" ? null : Math.max(min, Math.min(max, Number(e.target.value) || 0)) })} className="w-full px-2.5 py-1.5 rounded-lg text-white text-sm font-semibold focus:outline-none glass tabular-nums" />
    </div>
  );
  const isLeague = draft.type === "domestic_league";
  const isCup = draft.type !== "domestic_league";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label className="text-white/40 text-xs">{t.type}</label>
        <div className="flex gap-1.5">
          {(["domestic_league", "domestic_cup", "european"] as PlayerCompetitionType[]).map((ct) => (
            <button key={ct} onClick={() => onChange({ type: ct })} className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all" style={draft.type === ct ? { background: GRAD, color: "#09090f" } : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>{TYPE_LABELS[ct]}</button>
          ))}
        </div>
      </div>
      {isLeague && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {numInput(t.position, "position", 1, 40)}
            {numInput(t.numTeams, "totalTeams", 2, 40)}
            {numInput(t.wins, "wins", 0, 99)}
            {numInput(t.draws, "draws", 0, 99)}
            {numInput(t.losses, "losses", 0, 99)}
          </div>
          <p className="text-white/30 text-xs">{t.autoPoints} ({(draft.wins ?? 0) * 3 + (draft.draws ?? 0)} pts)</p>
        </>
      )}
      {isCup && (
        <div className="rounded-lg px-3 py-2.5 text-xs leading-relaxed" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.5)" }}>
          🏆 {t.cupAutoNote}
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button onClick={onSave} disabled={saving} className="flex-1 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-90 active:scale-95 disabled:opacity-50" style={{ background: GRAD, color: "#09090f" }}>{saving ? "…" : t.save}</button>
        {canDelete && (
          <button onClick={onDelete} disabled={saving} className="px-3 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-80 active:scale-95 disabled:opacity-50" style={{ background: "rgba(248,113,113,0.12)", color: "#f87171" }} title={t.remove}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </button>
        )}
        <button onClick={onCancel} className="px-3 py-2 rounded-xl text-xs transition-all glass" style={{ color: "rgba(255,255,255,0.35)" }}>{t.cancel}</button>
      </div>
    </div>
  );
}

// ── Add form ─────────────────────────────────────────────────────────────────
function AddForm({ clubLeague, onAdd, onCancel, lang, saving }: {
  clubLeague: string; onAdd: (name: string, type: PlayerCompetitionType) => void; onCancel: () => void; lang: Lang; saving: boolean;
}) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  const [name, setName] = useState("");
  const [type, setType] = useState<PlayerCompetitionType>("domestic_cup");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const allNames = useMemo(() => ALL_COMPETITIONS.map((c) => c.displayName ?? c.name), []);
  useEffect(() => {
    if (name.length < 2) { setSuggestions([]); return; }
    const q = name.toLowerCase();
    setSuggestions(allNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 6));
  }, [name, allNames]);
  const pick = (n: string) => { setName(n); setType(classifyComp(n, clubLeague)); setSuggestions([]); setShowSuggestions(false); };
  const submit = () => { if (!name.trim()) return; onAdd(name.trim(), type); };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-white/50 text-xs font-semibold uppercase tracking-wide">{t.newComp}</p>
      <div className="relative">
        <input type="text" placeholder={t.compName} value={name} onChange={(e) => { setName(e.target.value); setShowSuggestions(true); }} onFocus={() => setShowSuggestions(true)} onBlur={() => setTimeout(() => setShowSuggestions(false), 150)} className="w-full px-2.5 py-1.5 rounded-lg text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.08)" }} autoFocus />
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute z-20 top-full left-0 right-0 mt-1 rounded-xl overflow-hidden" style={{ background: "#15131f", border: "1px solid rgba(255,255,255,0.1)" }}>
            {suggestions.map((sug) => (
              <button key={sug} onMouseDown={() => pick(sug)} className="w-full text-left px-3 py-2 text-xs transition-colors flex items-center gap-2" style={{ color: "rgba(255,255,255,0.7)" }} onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.06)")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                <CompLogo name={sug} size={18} /> {sug}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        {(["domestic_league", "domestic_cup", "european"] as PlayerCompetitionType[]).map((ct) => (
          <button key={ct} onClick={() => setType(ct)} className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all" style={type === ct ? { background: GRAD, color: "#09090f" } : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>{TYPE_LABELS[ct]}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={submit} disabled={saving || !name.trim()} className="flex-1 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-90 active:scale-95 disabled:opacity-50" style={{ background: GRAD, color: "#09090f" }}>{saving ? "…" : t.add}</button>
        <button onClick={onCancel} className="px-3 py-2 rounded-xl text-xs glass transition-all" style={{ color: "rgba(255,255,255,0.35)" }}>{t.cancel}</button>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

export function PlayerCompetitionsView({ careerId, career, lang }: Props) {
  const t = CC_T[lang] ?? CC_T.pt;
  const TYPE_LABELS = getTypeLabels(lang);
  const clubLeague = career?.clubLeague ?? "";
  const clubName = career?.clubName ?? "";
  const rawClubLogo = career?.clubLogo ?? "";
  const clubLogo = rawClubLogo ? (/^(https?:|data:|blob:)/.test(rawClubLogo) ? rawClubLogo : `/api/storage${rawClubLogo}`) : undefined;
  const [bracketComp, setBracketComp] = useState<PlayerCompetition | null>(null);

  const [season, setSeason] = useState<string>(career?.currentSeason ?? "");
  const [seasonOpts, setSeasonOpts] = useState<string[]>([]);
  const [standings, setStandings] = useState<PlayerCompetition[]>([]);
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [mode, setMode] = useState<"view" | "edit" | "add">("view");
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  // Desktop shows every competition at once (grid); the carousel is mobile-only.
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const h = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);

  // ── Season list ──
  useEffect(() => {
    void listSeasons(careerId).then((ss) => {
      const labels = ss.map((x) => x.label);
      setSeasonOpts(labels);
      setSeason((cur) => cur || career?.currentSeason || labels[0] || "");
    }).catch(() => {});
  }, [careerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load standings + matches for the active season ──
  const load = useCallback(async () => {
    if (!season) return;
    setLoading(true);
    try {
      const mres = await playerRawFetch(`/api/player/${careerId}/matches`);
      const all = mres.ok ? ((await mres.json() as { matches: PlayerMatch[] }).matches ?? []) : [];
      // CLUB competitions tab — national-team matches (World Cup etc.) live in
      // the national context and must not auto-create club competitions.
      const seasonMatches = all.filter((m) => (m.seasonYear ?? "") === season && (m.teamContext ?? "club") === "club");
      setMatches(seasonMatches);

      let cs = await listPlayerCompetitions(careerId, season);
      // Auto-create competitions the user already has matches for but hasn't added
      // yet, so a competition appears the moment a match is registered in it.
      // Tombstoned names (explicitly deleted by the user) are skipped.
      const tombs = getTombstones(careerId, season);
      const have = new Set(cs.map((c) => c.name.trim().toLowerCase()));
      const missing = new Map<string, string>();
      for (const m of seasonMatches) {
        const nm = (m.competition ?? "").trim();
        if (nm && !have.has(nm.toLowerCase()) && !tombs.has(nm.toLowerCase())) missing.set(nm.toLowerCase(), nm);
      }
      if (missing.size > 0) {
        for (const nm of missing.values()) {
          try { await createPlayerCompetition(careerId, { season, name: nm, type: classifyComp(nm, clubLeague) } as never); }
          catch { /* ignore */ }
        }
        cs = await listPlayerCompetitions(careerId, season);
      }
      setStandings(cs);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId, season, clubLeague]);
  useEffect(() => { void load(); setCurrentIndex(0); setMode("view"); }, [load]);

  const showTotal = standings.length >= 2;
  const totalSlides = standings.length + (showTotal ? 1 : 0);

  // ── Carousel auto-advance ──
  // Stops for good after the FIRST manual interaction (acting on a card that
  // auto-rotated away is worse than no rotation), and pauses while hovered.
  const userNavRef = useRef(false);
  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (totalSlides <= 1 || userNavRef.current) return;
    timerRef.current = setInterval(() => setCurrentIndex((i) => (i + 1) % totalSlides), 6000);
  }, [totalSlides]);
  const pauseTimer = () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };
  useEffect(() => {
    if (mode !== "view") { pauseTimer(); return; }
    startTimer();
    return () => pauseTimer();
  }, [mode, startTimer]);

  // ── Goals per competition, from the season's match log (by name) ──
  const goalsByName = useMemo<Record<string, Goals>>(() => {
    const out: Record<string, Goals> = {};
    for (const m of matches) {
      const key = (m.competition ?? "").trim().toLowerCase();
      if (!key) continue;
      const g = (out[key] ??= { goalsFor: 0, goalsAgainst: 0, matchCount: 0 });
      g.goalsFor += m.myGoals; g.goalsAgainst += m.opponentGoals; g.matchCount += 1;
    }
    return out;
  }, [matches]);
  const goalsOf = (name: string): Goals | null => goalsByName[(name || "").trim().toLowerCase()] ?? null;

  const matchesOfComp = useCallback((name: string): PlayerMatch[] =>
    matches.filter((m) => (m.competition ?? "").trim().toLowerCase() === (name || "").trim().toLowerCase()), [matches]);

  // Derive each cup/european run (bracket) straight from its matches.
  const runs = useMemo<Record<number, CupRun>>(() => {
    const out: Record<number, CupRun> = {};
    for (const c of standings) {
      if (c.type === "domestic_league") continue;
      out[c.id] = buildCupRun(matchesOfComp(c.name), clubName);
    }
    return out;
  }, [standings, matchesOfComp, clubName]);

  // Group-stage record (round-robin) per competition, when the user logged group games.
  const groupRecOf = (name: string) => {
    const gm = matchesOfComp(name).filter((m) => (extractPhase(m.stage || "") ?? extractPhase(m.competition)) === "Fase de Grupos");
    return gm.length ? computeLeagueRecord(gm) : null;
  };

  // Bracket modal (opened from a cup slide).
  const bracketOverlay = bracketComp ? (
    <div onClick={(e) => { if (e.target === e.currentTarget) setBracketComp(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", backdropFilter: "blur(14px)", zIndex: 220, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))" }}>
      <div style={{ width: "100%", maxWidth: 760, borderRadius: 20, background: "#0b0b12", border: "1px solid rgba(255,255,255,0.1)", maxHeight: "88dvh", overflow: "auto", boxShadow: "0 32px 96px rgba(0,0,0,0.7)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <div style={{ display: "flex", justifyContent: "flex-end", padding: "12px 12px 0" }}>
          <button onClick={() => setBracketComp(null)} style={{ width: 40, height: 40, borderRadius: 9, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 18 }}>×</button>
        </div>
        <div style={{ padding: "4px 20px 22px" }}>
          <PlayerCompetitionBracket run={runs[bracketComp.id]} comp={bracketComp} careerId={careerId} clubName={clubName} clubLogo={clubLogo} lang={lang} onSaved={() => void load()} />
        </div>
      </div>
    </div>
  ) : null;

  const totalStats = useMemo<TotalStats>(() => {
    let gf = 0, ga = 0, w = 0, d = 0, l = 0;
    for (const m of matches) {
      gf += m.myGoals; ga += m.opponentGoals;
      if (m.myGoals > m.opponentGoals) w++; else if (m.myGoals === m.opponentGoals) d++; else l++;
    }
    return { goalsFor: gf, goalsAgainst: ga, matchCount: matches.length, wins: w, draws: d, losses: l };
  }, [matches]);

  const safeIdx = Math.min(currentIndex, Math.max(0, totalSlides - 1));
  const isOnTotalSlide = showTotal && safeIdx === standings.length;
  const current = isOnTotalSlide ? null : (standings[safeIdx] ?? null);

  const goTo = (idx: number) => { userNavRef.current = true; pauseTimer(); setCurrentIndex(idx); };
  const prev = () => goTo((safeIdx - 1 + totalSlides) % totalSlides);
  const next = () => goTo((safeIdx + 1) % totalSlides);

  // ── Mutations (server-backed) ──
  const openEdit = () => { if (!current) return; setEditDraft({ ...current }); setMode("edit"); };

  const saveEdit = async () => {
    if (!editDraft) return;
    setSaving(true);
    const isLeague = editDraft.type === "domestic_league";
    const inGroups = editDraft.phase === GROUPS;
    const payload: Record<string, unknown> = isLeague
      ? { name: editDraft.name, type: editDraft.type, position: editDraft.position ?? null, totalTeams: editDraft.totalTeams ?? null, wins: editDraft.wins ?? null, draws: editDraft.draws ?? null, losses: editDraft.losses ?? null, phase: "", eliminated: false }
      : { name: editDraft.name, type: editDraft.type, phase: editDraft.phase ?? "", eliminated: editDraft.phase === CHAMPION ? false : (editDraft.eliminated ?? false),
          groupWins: editDraft.type === "european" && inGroups ? (editDraft.groupWins ?? null) : null,
          groupDraws: editDraft.type === "european" && inGroups ? (editDraft.groupDraws ?? null) : null,
          groupLosses: editDraft.type === "european" && inGroups ? (editDraft.groupLosses ?? null) : null,
          groupPoints: editDraft.type === "european" && inGroups ? (editDraft.groupPoints ?? null) : null };
    try { await updatePlayerCompetition(careerId, editDraft.id, payload); await load(); }
    catch { /* ignore */ }
    finally { setSaving(false); setMode("view"); setEditDraft(null); }
  };

  const deleteComp = async () => {
    if (!editDraft) return;
    setSaving(true);
    try {
      // Tombstone the name so auto-create doesn't resurrect it from its matches.
      setTombstone(careerId, season, editDraft.name, true);
      await deletePlayerCompetition(careerId, editDraft.id);
      await load();
      if (safeIdx >= standings.length - 1) setCurrentIndex(0);
    }
    catch { /* ignore */ }
    finally { setSaving(false); setMode("view"); setEditDraft(null); }
  };

  const addComp = async (name: string, type: PlayerCompetitionType) => {
    setSaving(true);
    try {
      setTombstone(careerId, season, name, false); // re-adding clears the tombstone
      await createPlayerCompetition(careerId, { season, name, type } as never);
      await load();
      setCurrentIndex(standings.length);
      setMode("view");
    }
    catch { /* ignore */ }
    finally { setSaving(false); }
  };

  // Season switcher (player-mode adaptation — the manager card lives on a dashboard
  // that already has a season context; here the tab owns it).
  const seasonSwitcher = seasonOpts.length > 1 ? (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-white/30 text-xs">{t.season}</span>
      <select value={season} onChange={(e) => setSeason(e.target.value)} className="px-2.5 py-1 rounded-lg text-white text-xs font-semibold focus:outline-none" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}>
        {seasonOpts.map((o) => <option key={o} value={o} style={{ background: "#0b0b12" }}>{o}</option>)}
      </select>
    </div>
  ) : null;

  // Wrap the manager-style card centered in the full-width tab.
  const shell = (inner: React.ReactNode) => (
    <div style={{ padding: "20px 24px 48px" }}>
      <div style={{ maxWidth: isDesktop ? 1080 : 460, margin: "0 auto" }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 22, margin: "0 0 4px", letterSpacing: "-0.02em" }}>{t.title}</h2>
        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, margin: "0 0 16px" }}>{t.intro}</p>
        {seasonSwitcher}
        {inner}
      </div>
    </div>
  );

  if (loading) {
    return shell(
      <div className="glass rounded-2xl p-5 flex justify-center" style={{ minHeight: 160, alignItems: "center" }}>
        <div style={{ width: 30, height: 30, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
      </div>
    );
  }

  // ── Edit mode ──
  if (mode === "edit" && editDraft) {
    return shell(
      <div className="glass rounded-2xl p-5 flex flex-col gap-4">
        <style>{`@keyframes compSlideIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}`}</style>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CompLogo name={editDraft.name} size={24} />
            <span className="text-white/75 text-sm font-bold truncate max-w-[160px]">{editDraft.name}</span>
          </div>
          <button onClick={() => { setMode("view"); setEditDraft(null); }} className="text-white/25 hover:text-white/55 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <EditForm draft={editDraft} onChange={(patch) => setEditDraft((d) => d ? { ...d, ...patch } : d)} onSave={() => void saveEdit()} onDelete={() => void deleteComp()} onCancel={() => { setMode("view"); setEditDraft(null); }} canDelete={standings.length > 1} lang={lang} saving={saving} />
      </div>
    );
  }

  // ── Add mode ──
  if (mode === "add") {
    return shell(
      <div className="glass rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="text-white/50 text-xs font-bold uppercase tracking-wide">{t.title}</span>
          <button onClick={() => setMode("view")} className="text-white/25 hover:text-white/55 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <AddForm clubLeague={clubLeague} onAdd={(n, ty) => void addComp(n, ty)} onCancel={() => setMode("view")} lang={lang} saving={saving} />
      </div>
    );
  }

  // ── Empty ──
  if (standings.length === 0) {
    return shell(
      <div className="glass rounded-2xl p-5 flex flex-col gap-3 items-center justify-center text-center" style={{ minHeight: 160 }}>
        <span className="text-white/50 text-xs font-bold uppercase tracking-wide">{t.title}</span>
        <p className="text-white/25 text-xs">{t.noComps}</p>
        <button onClick={() => setMode("add")} className="px-4 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-80" style={{ background: `rgba(${G_RGB},0.15)`, color: G }}>{t.addBtn}</button>
      </div>
    );
  }

  // ── Desktop: grid of cards (all competitions at once, no carousel) ──
  if (isDesktop) {
    return (<>{shell(
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
        {standings.map((c) => (
          <div key={c.id} className="glass rounded-2xl p-5 flex flex-col gap-2 relative" style={{ minHeight: 170 }}>
            <div className="flex items-center gap-2.5" style={{ paddingRight: 36 }}>
              <CompLogo name={c.name} size={36} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug truncate">{c.name}</span>
                <span className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md" style={c.type === "domestic_league" ? { background: `rgba(${G_RGB},0.12)`, color: G } : c.type === "european" ? { background: "rgba(52,211,153,0.10)", color: "#34d399" } : { background: "rgba(251,191,36,0.10)", color: "#fbbf24" }}>{TYPE_LABELS[c.type]}</span>
              </div>
            </div>
            <button onClick={() => { setEditDraft({ ...c }); setMode("edit"); }} title={t.editTitle} className="absolute rounded-lg text-white/25 hover:text-white/60 hover:bg-white/5 transition-colors" style={{ top: 10, right: 10, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
            </button>
            {c.type === "domestic_league" ? (
              <LeagueContent s={c} autoGoals={goalsOf(c.name)} lang={lang} />
            ) : (
              <DerivedCupContent run={runs[c.id]} goals={goalsOf(c.name)} groupRec={groupRecOf(c.name)} lang={lang} onOpenBracket={() => setBracketComp(c)} />
            )}
          </div>
        ))}
        {showTotal && (
          <div className="glass rounded-2xl p-5 flex flex-col gap-2" style={{ minHeight: 170 }}>
            <div className="flex items-center gap-2.5">
              <StackedLogos standings={standings} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug">{t.total}</span>
                <span className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)" }}>{standings.length} {t.comps}</span>
              </div>
            </div>
            <TotalContent stats={totalStats} standings={standings} lang={lang} />
          </div>
        )}
        <button onClick={() => setMode("add")} className="rounded-2xl flex flex-col items-center justify-center gap-2 text-white/30 hover:text-white/60 transition-colors" style={{ minHeight: 170, border: "1px dashed rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.02)", cursor: "pointer" }}>
          <span style={{ fontSize: 26, lineHeight: 1 }}>+</span>
          <span className="text-xs font-semibold">{t.addTitle}</span>
        </button>
      </div>
    )}{bracketOverlay}</>);
  }

  // ── Mobile: carousel (manager-style card) ──
  return (<>{shell(
    <div className="glass rounded-2xl p-5 flex flex-col gap-3 relative" style={{ minHeight: 180 }}
      onMouseEnter={pauseTimer}
      onMouseLeave={() => { if (mode === "view") startTimer(); }}
      onTouchStart={(e) => { pauseTimer(); touchStartX.current = e.touches[0]?.clientX ?? null; touchStartY.current = e.touches[0]?.clientY ?? null; }}
      onTouchEnd={(e) => {
        const sx = touchStartX.current, sy = touchStartY.current;
        touchStartX.current = null; touchStartY.current = null;
        if (mode === "view") startTimer();
        if (sx === null || totalSlides <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? sx) - sx;
        const dy = (e.changedTouches[0]?.clientY ?? (sy ?? 0)) - (sy ?? 0);
        // Only treat as a slide swipe when clearly horizontal (not a page scroll).
        if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
        if (dx < 0) next(); else prev();
      }}
    >
      <style>{`@keyframes compSlideIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}`}</style>
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-white/40 text-xs font-bold uppercase tracking-widest">{t.title}</span>
        <div className="flex items-center">
          {/* 40px hit areas (touch), icons stay small */}
          <button onClick={() => setMode("add")} className="text-white/25 hover:text-white/55 transition-colors flex items-center justify-center" style={{ width: 40, height: 40, margin: -8 }} title={t.addTitle}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
          </button>
          {!isOnTotalSlide && (
            <button onClick={openEdit} className="text-white/25 hover:text-white/55 transition-colors flex items-center justify-center" style={{ width: 40, height: 40, margin: -8, marginLeft: 0 }} title={t.editTitle}>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
            </button>
          )}
        </div>
      </div>
      {/* Slide */}
      <div key={isOnTotalSlide ? "total" : `${safeIdx}-${current?.id ?? ""}`} className="flex flex-col gap-2 flex-1" style={{ animation: "compSlideIn 0.28s ease" }}>
        {isOnTotalSlide ? (
          <>
            <div className="flex items-center gap-2.5">
              <StackedLogos standings={standings} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug">{t.total}</span>
                <span className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)" }}>{standings.length} {t.comps}</span>
              </div>
            </div>
            <TotalContent stats={totalStats} standings={standings} lang={lang} />
          </>
        ) : current ? (
          <>
            <div className="flex items-center gap-2.5">
              <CompLogo name={current.name} size={36} />
              <div className="flex flex-col min-w-0">
                <span className="text-white/85 text-sm font-bold leading-snug truncate">{current.name}</span>
                <span className="text-[10px] font-semibold mt-0.5 w-fit px-1.5 py-px rounded-md" style={current.type === "domestic_league" ? { background: `rgba(${G_RGB},0.12)`, color: G } : current.type === "european" ? { background: "rgba(52,211,153,0.10)", color: "#34d399" } : { background: "rgba(251,191,36,0.10)", color: "#fbbf24" }}>{TYPE_LABELS[current.type]}</span>
              </div>
            </div>
            {current.type === "domestic_league" ? (
              <LeagueContent s={current} autoGoals={goalsOf(current.name)} lang={lang} />
            ) : (
              <DerivedCupContent run={runs[current.id]} goals={goalsOf(current.name)} groupRec={groupRecOf(current.name)} lang={lang} onOpenBracket={() => setBracketComp(current)} />
            )}
          </>
        ) : null}
      </div>
      {/* Navigation */}
      {totalSlides > 1 && (
        <div className="flex items-center justify-between mt-auto pt-0.5">
          <div className="flex items-center">
            {Array.from({ length: totalSlides }).map((_, i) => {
              const isTotal = showTotal && i === standings.length;
              const isActive = i === safeIdx;
              // Dot buttons get a tall invisible hit area; the visual dot is the inner span.
              return (
                <button key={i} onClick={() => goTo(i)} className="flex items-center justify-center" style={{ padding: "12px 4px" }}>
                  <span className="rounded-full transition-all duration-300 block" style={{ width: isActive ? 18 : 6, height: 6, background: isActive ? (isTotal ? "rgba(255,255,255,0.55)" : G) : "rgba(255,255,255,0.15)" }} />
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-0.5">
            <button onClick={prev} className="rounded-lg transition-colors flex items-center justify-center" style={{ width: 40, height: 40, color: "rgba(255,255,255,0.3)" }} onMouseEnter={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")} onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.3)")}>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
            </button>
            <button onClick={next} className="rounded-lg transition-colors flex items-center justify-center" style={{ width: 40, height: 40, color: "rgba(255,255,255,0.3)" }} onMouseEnter={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.7)")} onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.3)")}>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
      )}
    </div>
  )}{bracketOverlay}</>);
}
