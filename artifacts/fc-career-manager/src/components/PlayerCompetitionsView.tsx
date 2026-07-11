import { useState, useEffect, useCallback, useMemo } from "react";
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

const G = "#00e676";
const G_RGB = "0,230,118";

/* Canonical phase keys — stored identically to manager mode, localized for display. */
const CUP_PHASES = [
  "Fase de Grupos", "Playoff de Acesso", "Fase 1", "Fase 2", "Fase 3", "Fase 4", "Fase 5",
  "Oitavas de Final", "Quartas de Final", "Semifinal", "Final", "Campeão 🏆",
] as const;
const CHAMPION = "Campeão 🏆";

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

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Competições", sub: "Registre o desempenho do seu time em cada competição da temporada.", season: "Temporada", add: "Adicionar", addComp: "Adicionar competição", editComp: "Editar competição", empty: "Nenhuma competição registrada", emptySub: "Adicione as competições que seu time disputou para acompanhar os resultados do clube.", total: "Geral", comps: "competições", matches: "jogos", league: "Liga", cup: "Copa", european: "Europeia", type: "Tipo", position: "Posição", numTeams: "Nº de times", wins: "Vitórias", draws: "Empates", losses: "Derrotas", points: "Pontos", autoPoints: "Pontos calculados automaticamente", phase: "Fase alcançada", selectPhase: "Selecionar fase...", eliminated: "Eliminado nesta fase", champion: "Campeão", group: "Fase de grupos", save: "Salvar", cancel: "Cancelar", del: "Excluir", confirmDel: "Excluir esta competição?", name: "Nome da competição", noPosition: "Posição não registrada", noPhase: "Fase não registrada", goalsFor: "GM", goalsAgainst: "GS", autoGoals: "Gols calculados das suas partidas" },
  en: { title: "Competitions", sub: "Record your team's performance in each competition of the season.", season: "Season", add: "Add", addComp: "Add competition", editComp: "Edit competition", empty: "No competitions recorded", emptySub: "Add the competitions your team played to track the club's results.", total: "Overall", comps: "competitions", matches: "matches", league: "League", cup: "Cup", european: "European", type: "Type", position: "Position", numTeams: "No. of teams", wins: "Wins", draws: "Draws", losses: "Losses", points: "Points", autoPoints: "Points calculated automatically", phase: "Stage reached", selectPhase: "Select stage...", eliminated: "Eliminated at this stage", champion: "Champion", group: "Group stage", save: "Save", cancel: "Cancel", del: "Delete", confirmDel: "Delete this competition?", name: "Competition name", noPosition: "Position not recorded", noPhase: "Stage not recorded", goalsFor: "GF", goalsAgainst: "GA", autoGoals: "Goals calculated from your matches" },
  de: { title: "Wettbewerbe", sub: "Erfasse die Leistung deines Teams in jedem Wettbewerb der Saison.", season: "Saison", add: "Hinzufügen", addComp: "Wettbewerb hinzufügen", editComp: "Wettbewerb bearbeiten", empty: "Keine Wettbewerbe erfasst", emptySub: "Füge die Wettbewerbe hinzu, die dein Team gespielt hat, um die Ergebnisse zu verfolgen.", total: "Gesamt", comps: "Wettbewerbe", matches: "Spiele", league: "Liga", cup: "Pokal", european: "Europäisch", type: "Typ", position: "Position", numTeams: "Anz. Teams", wins: "Siege", draws: "Unentsch.", losses: "Niederl.", points: "Punkte", autoPoints: "Punkte automatisch berechnet", phase: "Erreichte Phase", selectPhase: "Phase wählen...", eliminated: "In dieser Phase ausgeschieden", champion: "Meister", group: "Gruppenphase", save: "Speichern", cancel: "Abbrechen", del: "Löschen", confirmDel: "Diesen Wettbewerb löschen?", name: "Name des Wettbewerbs", noPosition: "Position nicht eingetragen", noPhase: "Phase nicht eingetragen", goalsFor: "TE", goalsAgainst: "GT", autoGoals: "Tore aus deinen Spielen berechnet" },
  es: { title: "Competiciones", sub: "Registra el rendimiento de tu equipo en cada competición de la temporada.", season: "Temporada", add: "Añadir", addComp: "Añadir competición", editComp: "Editar competición", empty: "Ninguna competición registrada", emptySub: "Añade las competiciones que jugó tu equipo para seguir los resultados del club.", total: "General", comps: "competiciones", matches: "partidos", league: "Liga", cup: "Copa", european: "Europea", type: "Tipo", position: "Posición", numTeams: "Nº de equipos", wins: "Victorias", draws: "Empates", losses: "Derrotas", points: "Puntos", autoPoints: "Puntos calculados automáticamente", phase: "Fase alcanzada", selectPhase: "Seleccionar fase...", eliminated: "Eliminado en esta fase", champion: "Campeón", group: "Fase de grupos", save: "Guardar", cancel: "Cancelar", del: "Eliminar", confirmDel: "¿Eliminar esta competición?", name: "Nombre de la competición", noPosition: "Posición no registrada", noPhase: "Fase no registrada", goalsFor: "GF", goalsAgainst: "GC", autoGoals: "Goles calculados de tus partidos" },
};

function typeLabel(t: PlayerCompetitionType, s: Record<string, string>): string {
  return t === "domestic_league" ? s.league : t === "european" ? s.european : s.cup;
}
function classify(name: string, clubLeague: string): PlayerCompetitionType {
  if (name.toLowerCase() === (clubLeague || "").toLowerCase()) return "domestic_league";
  if (isEuropeanCompetition(name)) return "european";
  if (isDomesticCupCompetition(name)) return "domestic_cup";
  if (isDomesticLeagueCompetition(name)) return "domestic_league";
  return "domestic_cup";
}

/* Competition logo (crest) with graceful trophy fallback. */
function CompLogo({ name, size = 40 }: { name: string; size?: number }) {
  const logo = getCompetitionLogoByName(name);
  const [err, setErr] = useState(false);
  if (!logo || err) {
    return (
      <div style={{ width: size, height: size, borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: size * 0.45 }}>🏆</div>
    );
  }
  return <img src={logo} alt={name} onError={() => setErr(true)} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />;
}

interface Goals { gf: number; ga: number; n: number }

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

export function PlayerCompetitionsView({ careerId, career, lang }: Props) {
  const s = T[lang] ?? T.pt;
  const [season, setSeason] = useState<string>(career?.currentSeason ?? "");
  const [seasonOpts, setSeasonOpts] = useState<string[]>([]);
  const [comps, setComps] = useState<PlayerCompetition[]>([]);
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PlayerCompetition | null>(null);
  const [adding, setAdding] = useState(false);

  // Season list for the switcher.
  useEffect(() => {
    void listSeasons(careerId).then((ss) => {
      const labels = ss.map((x) => x.label);
      setSeasonOpts(labels);
      if (!season && labels.length) setSeason(career?.currentSeason ?? labels[0]);
    }).catch(() => {});
  }, [careerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!season) return;
    setLoading(true);
    try {
      const [cs, mres] = await Promise.all([
        listPlayerCompetitions(careerId, season),
        playerRawFetch(`/api/player/${careerId}/matches`),
      ]);
      setComps(cs);
      if (mres.ok) {
        const all = (await mres.json() as { matches: PlayerMatch[] }).matches ?? [];
        setMatches(all.filter((m) => (m.seasonYear ?? "") === season));
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId, season]);

  useEffect(() => { void load(); }, [load]);

  // Auto-goals per competition, computed from the season's match log by name.
  const goalsByName = useMemo<Record<string, Goals>>(() => {
    const out: Record<string, Goals> = {};
    for (const m of matches) {
      const key = (m.competition ?? "").trim().toLowerCase();
      if (!key) continue;
      const g = (out[key] ??= { gf: 0, ga: 0, n: 0 });
      g.gf += m.myGoals; g.ga += m.opponentGoals; g.n += 1;
    }
    return out;
  }, [matches]);
  const goalsFor = (name: string): Goals | null => goalsByName[(name || "").trim().toLowerCase()] ?? null;

  // Overall totals across the whole season match log.
  const totals = useMemo(() => {
    let gf = 0, ga = 0, w = 0, d = 0, l = 0;
    for (const m of matches) {
      gf += m.myGoals; ga += m.opponentGoals;
      if (m.myGoals > m.opponentGoals) w++; else if (m.myGoals === m.opponentGoals) d++; else l++;
    }
    return { gf, ga, w, d, l, n: matches.length };
  }, [matches]);

  const handleDelete = async (id: number) => {
    if (!confirm(s.confirmDel)) return;
    const prev = comps;
    setComps((p) => p.filter((c) => c.id !== id));
    try { await deletePlayerCompetition(careerId, id); }
    catch { setComps(prev); }
  };

  const clubLeague = career?.clubLeague ?? "";

  return (
    <div style={{ padding: "20px 24px 48px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <div>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 22, margin: 0, letterSpacing: "-0.02em" }}>{s.title}</h2>
          <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, margin: "4px 0 0", maxWidth: 520 }}>{s.sub}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {seasonOpts.length > 1 && (
            <select value={season} onChange={(e) => setSeason(e.target.value)} style={{ padding: "9px 12px", borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 13, fontWeight: 600, outline: "none" }}>
              {seasonOpts.map((o) => <option key={o} value={o} style={{ background: "#0b0b12" }}>{o}</option>)}
            </select>
          )}
          <button onClick={() => setAdding(true)} style={{ padding: "10px 18px", borderRadius: 12, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> {s.add}
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 80 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
        </div>
      ) : comps.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 8px" }}>
          <div style={{ fontSize: 40, marginBottom: 10, opacity: 0.5 }}>🏆</div>
          <p style={{ color: "rgba(255,255,255,0.6)", fontWeight: 800, fontSize: 16, margin: "0 0 6px" }}>{s.empty}</p>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, margin: "0 auto 24px", maxWidth: 380, lineHeight: 1.5 }}>{s.emptySub}</p>
          <button onClick={() => setAdding(true)} style={{ padding: "11px 26px", borderRadius: 12, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>+ {s.add}</button>
        </div>
      ) : (
        <>
          {/* Overall summary */}
          {totals.n > 0 && (
            <div style={{ marginTop: 20, marginBottom: 18, padding: "14px 18px", borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em" }}>{s.total}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <b style={{ color: "#34d399", fontSize: 13 }}>{totals.w}V</b>
                <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 13 }}>{totals.d}E</span>
                <b style={{ color: "#f87171", fontSize: 13 }}>{totals.l}D</b>
                <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
                <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 13 }}>{totals.n} {s.matches}</span>
              </span>
              <span style={{ display: "flex", gap: 8, alignItems: "center", marginLeft: "auto" }}>
                <span style={{ color: "rgba(255,255,255,0.6)", fontSize: 13 }}><b>{totals.gf}</b> {s.goalsFor}</span>
                <span style={{ color: "rgba(255,255,255,0.6)", fontSize: 13 }}><b>{totals.ga}</b> {s.goalsAgainst}</span>
                <span style={{ color: (totals.gf - totals.ga) >= 0 ? "#34d399" : "#f87171", fontSize: 13, fontWeight: 700 }}>{totals.gf - totals.ga >= 0 ? "+" : ""}{totals.gf - totals.ga}</span>
              </span>
            </div>
          )}

          {/* Competition cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
            {comps.map((c) => (
              <CompCard key={c.id} c={c} goals={goalsFor(c.name)} lang={lang} s={s} onEdit={() => setEditing(c)} onDelete={() => void handleDelete(c.id)} />
            ))}
          </div>
        </>
      )}

      {(adding || editing) && (
        <CompModal
          careerId={careerId}
          season={season}
          clubLeague={clubLeague}
          existing={editing}
          lang={lang}
          s={s}
          onClose={() => { setAdding(false); setEditing(null); }}
          onSaved={() => { setAdding(false); setEditing(null); void load(); }}
        />
      )}
    </div>
  );
}

/* ── Competition card ─────────────────────────────────────────────────────── */
function CompCard({ c, goals, lang, s, onEdit, onDelete }: {
  c: PlayerCompetition; goals: Goals | null; lang: Lang; s: Record<string, string>;
  onEdit: () => void; onDelete: () => void;
}) {
  const isLeague = c.type === "domestic_league";
  const isChampion = c.phase === CHAMPION;
  const inGroups = c.phase === "Fase de Grupos";
  const typeColor = isLeague ? G : c.type === "european" ? "#38bdf8" : "#fbbf24";
  const diff = goals ? goals.gf - goals.ga : 0;

  return (
    <div style={{ position: "relative", borderRadius: 18, padding: "16px 16px 14px", background: "rgba(255,255,255,0.03)", border: `1px solid ${isChampion ? "rgba(251,191,36,0.35)" : "rgba(255,255,255,0.07)"}` }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 12 }}>
        <CompLogo name={c.name} size={40} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: "white", fontWeight: 800, fontSize: 14, lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</div>
          <span style={{ display: "inline-block", marginTop: 4, fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 6, background: `${typeColor}22`, color: typeColor }}>{typeLabel(c.type, s)}</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button onClick={onEdit} title={s.editComp} style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
          </button>
          <button onClick={onDelete} title={s.del} style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.22)", color: "rgba(239,68,68,0.8)", cursor: "pointer", fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
        </div>
      </div>

      {/* Body */}
      {isLeague ? (
        c.position == null ? (
          <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, margin: 0 }}>{s.noPosition}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
              <span style={{ fontSize: 34, fontWeight: 900, color: "white", lineHeight: 1 }}>{c.position}°</span>
              <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, marginBottom: 3 }}>/ {c.totalTeams ?? 20}</span>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ color: "#34d399", fontSize: 12 }}>{c.wins ?? 0}V</b>
              <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12 }}>{c.draws ?? 0}E</span>
              <b style={{ color: "#f87171", fontSize: 12 }}>{c.losses ?? 0}D</b>
              <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
              <b style={{ color: "white", fontSize: 12 }}>{c.points ?? 0} pts</b>
            </div>
            {goals && <GoalLine g={goals} diff={diff} s={s} />}
          </div>
        )
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {c.phase ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {c.eliminated && !isChampion && (
                <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.2)" }}>{s.eliminated.split(" ")[0]}</span>
              )}
              <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, ...(isChampion
                ? { background: "rgba(251,191,36,0.14)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.28)" }
                : c.eliminated
                ? { background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.08)" }
                : { background: "rgba(52,211,153,0.1)", color: "#34d399", border: "1px solid rgba(52,211,153,0.18)" }) }}>{phaseLabel(c.phase, lang)}</span>
            </div>
          ) : (
            <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, margin: 0 }}>{s.noPhase}</p>
          )}
          {c.type === "european" && inGroups && (c.groupWins != null || c.groupDraws != null || c.groupLosses != null) && (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ color: "#34d399", fontSize: 12 }}>{c.groupWins ?? 0}V</b>
              <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12 }}>{c.groupDraws ?? 0}E</span>
              <b style={{ color: "#f87171", fontSize: 12 }}>{c.groupLosses ?? 0}D</b>
              <span style={{ color: "rgba(255,255,255,0.15)" }}>·</span>
              <b style={{ color: "white", fontSize: 12 }}>{c.groupPoints ?? 0} pts</b>
            </div>
          )}
          {goals && <GoalLine g={goals} diff={diff} s={s} />}
        </div>
      )}
    </div>
  );
}

function GoalLine({ g, diff, s }: { g: Goals; diff: number; s: Record<string, string> }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }} title={s.autoGoals}>
      <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 12 }}><b>{g.gf}</b> {s.goalsFor}</span>
      <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 12 }}><b>{g.ga}</b> {s.goalsAgainst}</span>
      <span style={{ color: diff >= 0 ? "#34d399" : "#f87171", fontSize: 12, fontWeight: 700 }}>{diff >= 0 ? "+" : ""}{diff}</span>
      <span style={{ marginLeft: "auto", color: "rgba(255,255,255,0.2)", fontSize: 11 }}>⚡</span>
    </div>
  );
}

/* ── Add / Edit modal ─────────────────────────────────────────────────────── */
type Draft = {
  name: string; type: PlayerCompetitionType;
  position: string; totalTeams: string; wins: string; draws: string; losses: string;
  phase: string; eliminated: boolean;
  groupWins: string; groupDraws: string; groupLosses: string; groupPoints: string;
};
const numOrNull = (v: string): number | null => v.trim() === "" ? null : Math.max(0, Math.round(Number(v) || 0));

function CompModal({ careerId, season, clubLeague, existing, lang, s, onClose, onSaved }: {
  careerId: number; season: string; clubLeague: string; existing: PlayerCompetition | null;
  lang: Lang; s: Record<string, string>; onClose: () => void; onSaved: () => void;
}) {
  const [d, setD] = useState<Draft>(() => existing ? {
    name: existing.name, type: existing.type,
    position: existing.position?.toString() ?? "", totalTeams: existing.totalTeams?.toString() ?? "20",
    wins: existing.wins?.toString() ?? "", draws: existing.draws?.toString() ?? "", losses: existing.losses?.toString() ?? "",
    phase: existing.phase ?? "", eliminated: existing.eliminated,
    groupWins: existing.groupWins?.toString() ?? "", groupDraws: existing.groupDraws?.toString() ?? "", groupLosses: existing.groupLosses?.toString() ?? "", groupPoints: existing.groupPoints?.toString() ?? "",
  } : { name: "", type: "domestic_cup", position: "", totalTeams: "20", wins: "", draws: "", losses: "", phase: "", eliminated: false, groupWins: "", groupDraws: "", groupLosses: "", groupPoints: "" });
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSug, setShowSug] = useState(false);

  const patch = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const allNames = useMemo(() => ALL_COMPETITIONS.map((c) => c.displayName ?? c.name), []);
  useEffect(() => {
    if (d.name.length < 2) { setSuggestions([]); return; }
    const q = d.name.toLowerCase();
    setSuggestions(allNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 6));
  }, [d.name, allNames]);

  const isLeague = d.type === "domestic_league";
  const inGroups = d.phase === "Fase de Grupos";
  const points = (numOrNull(d.wins) ?? 0) * 3 + (numOrNull(d.draws) ?? 0);

  const save = async () => {
    if (!d.name.trim()) return;
    setSaving(true);
    const payload: Record<string, unknown> = {
      season, name: d.name.trim(), type: d.type,
      ...(isLeague
        ? { position: numOrNull(d.position), totalTeams: numOrNull(d.totalTeams), wins: numOrNull(d.wins), draws: numOrNull(d.draws), losses: numOrNull(d.losses), phase: "", eliminated: false }
        : { phase: d.phase, eliminated: d.phase === CHAMPION ? false : d.eliminated,
            groupWins: d.type === "european" && inGroups ? numOrNull(d.groupWins) : null,
            groupDraws: d.type === "european" && inGroups ? numOrNull(d.groupDraws) : null,
            groupLosses: d.type === "european" && inGroups ? numOrNull(d.groupLosses) : null,
            groupPoints: d.type === "european" && inGroups ? numOrNull(d.groupPoints) : null }),
    };
    try {
      if (existing) await updatePlayerCompetition(careerId, existing.id, payload);
      else await createPlayerCompetition(careerId, payload as never);
      onSaved();
    } catch { setSaving(false); }
  };

  const inp: React.CSSProperties = { width: "100%", padding: "9px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" };
  const numField = (label: string, key: keyof Draft, ph = "") => (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600 }}>{label}</label>
      <input type="number" min={0} value={d[key] as string} placeholder={ph} onChange={(e) => patch({ [key]: e.target.value } as Partial<Draft>)} style={inp} />
    </div>
  );

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 210, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, paddingTop: "max(20px, env(safe-area-inset-top))" }}>
      <div style={{ width: "100%", maxWidth: 460, borderRadius: 22, background: "#0b0b12", border: `1px solid rgba(${G_RGB},0.18)`, maxHeight: "88vh", overflowY: "auto", boxShadow: "0 32px 96px rgba(0,0,0,0.7)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, margin: 0 }}>{existing ? s.editComp : s.addComp}</h3>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 8, background: "transparent", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 20 }}>×</button>
        </div>

        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Name + autocomplete */}
          <div style={{ position: "relative" }}>
            <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 5 }}>{s.name}</label>
            <input value={d.name} autoFocus placeholder="Champions League" onChange={(e) => { patch({ name: e.target.value }); setShowSug(true); }} onFocus={() => setShowSug(true)} onBlur={() => setTimeout(() => setShowSug(false), 150)} style={inp} />
            {showSug && suggestions.length > 0 && (
              <div style={{ position: "absolute", zIndex: 30, top: "100%", left: 0, right: 0, marginTop: 4, borderRadius: 12, overflow: "hidden", background: "#15131f", border: "1px solid rgba(255,255,255,0.12)" }}>
                {suggestions.map((n) => (
                  <button key={n} onMouseDown={() => { patch({ name: n, type: classify(n, clubLeague) }); setShowSug(false); }} style={{ width: "100%", textAlign: "left", padding: "9px 13px", fontSize: 13, color: "rgba(255,255,255,0.75)", background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 9 }}>
                    <CompLogo name={n} size={20} /> {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Type selector */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6 }}>{s.type}</label>
            <div style={{ display: "flex", gap: 6 }}>
              {(["domestic_league", "domestic_cup", "european"] as PlayerCompetitionType[]).map((ct) => (
                <button key={ct} onClick={() => patch({ type: ct })} style={{ flex: 1, padding: "8px 0", borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: "pointer", border: "none", background: d.type === ct ? G : "rgba(255,255,255,0.06)", color: d.type === ct ? "#09090f" : "rgba(255,255,255,0.45)" }}>{typeLabel(ct, s)}</button>
              ))}
            </div>
          </div>

          {isLeague ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {numField(s.position, "position", "1")}
                {numField(s.numTeams, "totalTeams", "20")}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                {numField(s.wins, "wins")}
                {numField(s.draws, "draws")}
                {numField(s.losses, "losses")}
              </div>
              <div style={{ padding: "8px 12px", borderRadius: 10, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.15)`, color: G, fontSize: 12, fontWeight: 600 }}>ℹ {s.autoPoints}: <b>{points} pts</b></div>
            </>
          ) : (
            <>
              <div>
                <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 5 }}>{s.phase}</label>
                <select value={d.phase} onChange={(e) => patch({ phase: e.target.value })} style={inp}>
                  <option value="" style={{ background: "#0b0b12" }}>{s.selectPhase}</option>
                  {CUP_PHASES.map((p) => <option key={p} value={p} style={{ background: "#0b0b12" }}>{phaseLabel(p, lang)}</option>)}
                </select>
              </div>
              {d.phase !== CHAMPION && (
                <label style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer" }}>
                  <input type="checkbox" checked={d.eliminated} onChange={(e) => patch({ eliminated: e.target.checked })} />
                  <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 13 }}>{s.eliminated}</span>
                </label>
              )}
              {d.type === "european" && inGroups && (
                <>
                  <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{s.group}</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                    {numField(s.wins, "groupWins")}
                    {numField(s.draws, "groupDraws")}
                    {numField(s.losses, "groupLosses")}
                    {numField(s.points, "groupPoints")}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 10, padding: "14px 20px 18px", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <button onClick={onClose} disabled={saving} style={{ flex: 1, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{s.cancel}</button>
          <button onClick={() => void save()} disabled={saving || !d.name.trim()} style={{ flex: 2, padding: 12, borderRadius: 12, background: G, color: "#09090f", fontSize: 14, fontWeight: 900, cursor: saving || !d.name.trim() ? "not-allowed" : "pointer", border: "none", opacity: saving || !d.name.trim() ? 0.5 : 1 }}>{saving ? "…" : s.save}</button>
        </div>
      </div>
    </div>
  );
}
