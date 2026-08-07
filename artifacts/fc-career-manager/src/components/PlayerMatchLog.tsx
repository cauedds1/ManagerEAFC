import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerMatch, PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { RegistrarPartidaJogadorModal } from "./RegistrarPartidaJogadorModal";
import { PlayerMatchDetail } from "./PlayerMatchDetail";
import { ClubBadge } from "./PlayerMatchPickers";
import { playerAggregateInfo } from "@/lib/playerMatchAutoFill";
import { hasPlayerDraft, clearPlayerDraft } from "@/lib/playerMatchDraft";
import { isAppearance } from "@/lib/playerAppearance";

const G = "#00e676";
const G_RGB = "0,230,118";
const VIEW_KEY = "fc-player-matches-view-mode";


type Filter = "todos" | "vitoria" | "empate" | "derrota" | "favoritos";
const LOC_ICON: Record<string, string> = { casa: "🏟️", fora: "✈️", neutro: "🏳️" };
const RS: Record<string, { color: string; bg: string }> = {
  vitoria: { color: G, bg: `rgba(${G_RGB},0.15)` },
  empate: { color: "#fbbf24", bg: "rgba(251,191,36,0.15)" },
  derrota: { color: "#f87171", bg: "rgba(248,113,113,0.15)" },
};

interface Props { careerId: number; lang: Lang; currentSeason?: string; career?: PlayerCareer | null; teamContext?: "club" | "national" }

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Partidas", add: "Registrar", noMatches: "Nenhuma partida registrada", noFilter: "Nenhuma partida com esse filtro", all: "Todos", wins: "Vitórias", draws: "Empates", losses: "Derrotas", gf: "Gols Pró", ga: "Gols Con.", tournament: "Torneio", favorites: "Favoritas", draftTitle: "Registro em andamento", draftSub: "Você tem um rascunho salvo de registro de partida.", draftDiscard: "Descartar", draftContinue: "Continuar registro", list: "Modo lista", grid: "Modo grade", edit: "Editar", del: "Excluir", vsh: "Casa", vsa: "Fora", round: "Rodada", dnp: "Não jogou" },
  en: { title: "Matches", add: "Register", noMatches: "No matches registered", noFilter: "No matches with this filter", all: "All", wins: "Wins", draws: "Draws", losses: "Losses", gf: "Goals For", ga: "Goals Ag.", tournament: "Tournament", favorites: "Favorites", draftTitle: "Registration in progress", draftSub: "You have a saved match registration draft.", draftDiscard: "Discard", draftContinue: "Continue", list: "List view", grid: "Grid view", edit: "Edit", del: "Delete", vsh: "Home", vsa: "Away", round: "Round", dnp: "Did not play" },
  de: { title: "Spiele", add: "Erfassen", noMatches: "Keine Spiele erfasst", noFilter: "Keine Spiele mit diesem Filter", all: "Alle", wins: "Siege", draws: "Unent.", losses: "Niederl.", gf: "Tore", ga: "Gegentore", tournament: "Wettbewerb", favorites: "Favoriten", draftTitle: "Erfassung läuft", draftSub: "Du hast einen gespeicherten Spielentwurf.", draftDiscard: "Verwerfen", draftContinue: "Fortsetzen", list: "Listenansicht", grid: "Rasteransicht", edit: "Bearbeiten", del: "Löschen", vsh: "Heim", vsa: "Auswärts", round: "Runde", dnp: "Nicht gespielt" },
  es: { title: "Partidos", add: "Registrar", noMatches: "Sin partidos registrados", noFilter: "Sin partidos con este filtro", all: "Todos", wins: "Victorias", draws: "Empates", losses: "Derrotas", gf: "Goles a favor", ga: "Goles en contra", tournament: "Torneo", favorites: "Favoritos", draftTitle: "Registro en curso", draftSub: "Tienes un borrador de registro de partido guardado.", draftDiscard: "Descartar", draftContinue: "Continuar", list: "Vista lista", grid: "Vista cuadrícula", edit: "Editar", del: "Eliminar", vsh: "Local", vsa: "Visitante", round: "Jornada", dnp: "No jugó" },
};

function resultLetter(r: string, lang: Lang) {
  const m: Record<string, Record<Lang, string>> = {
    vitoria: { pt: "V", en: "W", de: "S", es: "V" }, derrota: { pt: "D", en: "L", de: "N", es: "D" }, empate: { pt: "E", en: "D", de: "U", es: "E" },
  };
  return m[r]?.[lang] ?? "?";
}

function Star({ on, onClick }: { on: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(e); }} className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-all hover:scale-110 active:scale-95" style={{ background: on ? "rgba(234,179,8,0.18)" : "rgba(255,255,255,0.05)" }}>
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill={on ? "#fbbf24" : "none"} stroke={on ? "#fbbf24" : "rgba(255,255,255,0.3)"} strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
      </svg>
    </button>
  );
}

function MatchCard({ m, lang, allMatches, onClick, onFav, onDelete }: { m: PlayerMatch; lang: Lang; allMatches: PlayerMatch[]; onClick: () => void; onFav: () => void; onDelete: () => void }) {
  const t = T[lang] ?? T.pt;
  const rs = RS[m.result] ?? RS.empate;
  const isHome = m.location !== "fora";
  const leftName = isHome ? (m.clubName || "?") : m.opponentName;
  const rightName = isHome ? m.opponentName : (m.clubName || "?");
  const leftLogo = isHome ? (m.clubLogo || null) : (m.opponentLogo || null);
  const rightLogo = isHome ? (m.opponentLogo || null) : (m.clubLogo || null);
  const leftScore = isHome ? m.myGoals : m.opponentGoals;
  const rightScore = isHome ? m.opponentGoals : m.myGoals;
  const agg = m.legType === "second_leg" ? playerAggregateInfo(m, allMatches) : null;
  const dateShort = m.date ? m.date.slice(8, 10) + "/" + m.date.slice(5, 7) : "";

  return (
    <div onClick={onClick} className="group rounded-2xl flex flex-col overflow-hidden cursor-pointer transition-transform duration-150 hover:scale-[1.01] active:scale-[0.99]"
      style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)", borderLeft: `3px solid ${rs.color}` }}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {m.competition && <span className="text-white/65 text-xs font-semibold truncate">{m.competition}</span>}
          {agg && <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black flex-shrink-0 tabular-nums" style={{ background: `rgba(${G_RGB},0.12)`, color: G }}>🔗 {agg.myTotal}–{agg.opponentTotal}</span>}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {dateShort && <span className="text-white/25 text-xs">{dateShort}</span>}
          <Star on={!!m.favorited} onClick={onFav} />
        </div>
      </div>
      {/* Score */}
      <div className="flex items-center px-3.5 py-3 gap-2">
        <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
          <ClubBadge src={leftLogo} name={leftName} size={40} />
          <span className="text-white/55 text-[11px] font-semibold text-center w-full leading-tight truncate">{leftName}</span>
        </div>
        <div className="flex flex-col items-center gap-1 flex-shrink-0 px-1">
          <div className="flex items-center gap-2.5">
            <span className="text-3xl font-black tabular-nums leading-none" style={{ color: leftScore >= rightScore ? "white" : "rgba(255,255,255,0.4)" }}>{leftScore}</span>
            <span className="text-base font-light" style={{ color: "rgba(255,255,255,0.15)" }}>:</span>
            <span className="text-3xl font-black tabular-nums leading-none" style={{ color: rightScore >= leftScore ? "white" : "rgba(255,255,255,0.4)" }}>{rightScore}</span>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black tracking-widest" style={{ background: rs.bg, color: rs.color }}>{resultLetter(m.result, lang)}</span>
        </div>
        <div className="flex flex-col items-center gap-1.5 flex-1 min-w-0">
          <ClubBadge src={rightLogo} name={rightName} size={40} />
          <span className="text-white/55 text-[11px] font-semibold text-center w-full leading-tight truncate">{rightName}</span>
        </div>
      </div>
      {/* Footer */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
        <span className="text-white/30 text-[11px] truncate">{m.stage || "—"}</span>
        <div className="flex items-center gap-2 flex-shrink-0">
          {!isAppearance(m) && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>{t.dnp}</span>
          )}
          {(m.goals > 0 || m.assists > 0) && <span className="text-[10px] font-semibold" style={{ color: `rgba(${G_RGB},0.7)` }}>{m.goals > 0 ? `${m.goals}G` : ""} {m.assists > 0 ? `${m.assists}A` : ""}</span>}
          {m.rating && parseFloat(m.rating) > 0 && <span className="text-[10px] font-bold text-yellow-400/80">★ {parseFloat(m.rating).toFixed(1)}</span>}
          <span className="text-xs opacity-50" title={m.location === "fora" ? t.vsa : t.vsh}>{LOC_ICON[m.location ?? "casa"]}</span>
          <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="w-5 h-5 flex items-center justify-center text-white/25 hover:text-red-400 transition-colors">×</button>
        </div>
      </div>
    </div>
  );
}

export function PlayerMatchLog({ careerId, lang, currentSeason, career, teamContext = "club" }: Props) {
  const t = T[lang] ?? T.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PlayerMatch | null>(null);
  // Read-only match summary opened by clicking a card.
  const [viewing, setViewing] = useState<PlayerMatch | null>(null);
  const [filter, setFilter] = useState<Filter>("todos");
  const [compFilter, setCompFilter] = useState("");
  const [compMenu, setCompMenu] = useState(false);
  const [viewMode, setViewMode] = useState<"lista" | "grade">(() => { try { return (localStorage.getItem(VIEW_KEY) as "lista" | "grade") || "grade"; } catch { return "grade"; } });
  const [hasDraft, setHasDraft] = useState(() => hasPlayerDraft(careerId, teamContext));
  const compMenuRef = useRef<HTMLDivElement>(null);

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/matches`);
      if (res.ok) { const data = await res.json() as { matches: PlayerMatch[] }; setMatches(data.matches); }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchMatches(); }, [fetchMatches]);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, viewMode); } catch { /* noop */ } }, [viewMode]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (compMenuRef.current && !compMenuRef.current.contains(e.target as Node)) setCompMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete match?" : lang === "de" ? "Spiel löschen?" : lang === "es" ? "¿Eliminar partido?" : "Excluir partida?")) return;
    try { await playerRawFetch(`/api/player/${careerId}/matches/${id}`, { method: "DELETE" }); setMatches((p) => p.filter(m => m.id !== id)); } catch { /* ignore */ }
  };
  const toggleFav = async (m: PlayerMatch) => {
    const next = !m.favorited;
    setMatches((p) => p.map(x => x.id === m.id ? { ...x, favorited: next } : x));
    try { await playerRawFetch(`/api/player/${careerId}/matches/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorited: next }) }); } catch { /* ignore */ }
  };

  // Scope to the active context (club vs national) so their stats stay separate.
  const ctxMatches = useMemo(() => matches.filter(m => (m.teamContext ?? "club") === teamContext), [matches, teamContext]);
  // Scope to the active season (like the manager's per-season Partidas).
  const seasonMatches = useMemo(() => (currentSeason ? ctxMatches.filter(m => !m.seasonYear || m.seasonYear === currentSeason) : ctxMatches), [ctxMatches, currentSeason]);
  const compMatches = useMemo(() => (compFilter ? seasonMatches.filter(m => m.competition === compFilter) : seasonMatches), [seasonMatches, compFilter]);
  const availableComps = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of seasonMatches) if (m.competition) counts.set(m.competition, (counts.get(m.competition) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [seasonMatches]);
  const favorites = useMemo(() => seasonMatches.filter(m => m.favorited), [seasonMatches]);

  const stats = useMemo(() => ({
    wins: compMatches.filter(m => m.result === "vitoria").length,
    draws: compMatches.filter(m => m.result === "empate").length,
    losses: compMatches.filter(m => m.result === "derrota").length,
    gf: compMatches.reduce((s, m) => s + m.myGoals, 0),
    ga: compMatches.reduce((s, m) => s + m.opponentGoals, 0),
  }), [compMatches]);

  const filtered = filter === "favoritos" ? favorites : filter === "todos" ? compMatches : compMatches.filter(m => m.result === filter);
  const sorted = [...filtered].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));

  const closeModal = () => { setShowModal(false); setEditing(null); setHasDraft(hasPlayerDraft(careerId, teamContext)); };

  return (
    <div style={{ padding: "16px" }}>
      {/* Header row */}
      <div className="flex items-center justify-between gap-3 mb-4">
        <p className="text-white/30 text-xs font-semibold uppercase tracking-widest">{t.title}{currentSeason ? ` — ${currentSeason}` : ""}</p>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.1)" }}>
            {(["lista", "grade"] as const).map((vm) => (
              <button key={vm} onClick={() => setViewMode(vm)} title={vm === "lista" ? t.list : t.grid} className="px-2.5 py-1.5" style={{ background: viewMode === vm ? `rgba(${G_RGB},0.18)` : "rgba(255,255,255,0.04)", color: viewMode === vm ? G : "rgba(255,255,255,0.35)" }}>
                {vm === "lista" ? (
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="0" y="1" width="14" height="2.5" rx="1.25" /><rect x="0" y="5.75" width="14" height="2.5" rx="1.25" /><rect x="0" y="10.5" width="14" height="2.5" rx="1.25" /></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="0" y="0" width="6" height="6" rx="1.25" /><rect x="8" y="0" width="6" height="6" rx="1.25" /><rect x="0" y="8" width="6" height="6" rx="1.25" /><rect x="8" y="8" width="6" height="6" rx="1.25" /></svg>
                )}
              </button>
            ))}
          </div>
          <button onClick={() => { setEditing(null); setShowModal(true); }} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm transition-all hover:scale-[1.02] active:scale-[0.98]" style={{ background: G, color: "#09090f" }}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>{t.add}
          </button>
        </div>
      </div>

      {/* Stats header */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 mb-4">
        {[
          { label: t.wins, value: stats.wins, color: G },
          { label: t.draws, value: stats.draws, color: "#fbbf24" },
          { label: t.losses, value: stats.losses, color: "#f87171" },
          { label: t.gf, value: stats.gf, color: "white" },
          { label: t.ga, value: stats.ga, color: "white" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl p-3 flex flex-col gap-1" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <span className="text-white/40 text-[10px] font-medium uppercase tracking-wider truncate">{s.label}</span>
            <p className="text-2xl font-black tabular-nums" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
        {/* Tournament filter */}
        <div className="rounded-2xl p-3 relative" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }} ref={compMenuRef}>
          <span className="text-white/40 text-[10px] font-medium uppercase tracking-wider">{t.tournament}</span>
          <button onClick={() => setCompMenu(v => !v)} className="flex items-center gap-1 mt-0.5 text-sm font-bold text-white w-full">
            <span className="truncate">{compFilter || t.all}</span>
            <svg className="w-3.5 h-3.5 flex-shrink-0 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
          </button>
          {compMenu && (
            <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl py-1 max-h-60 overflow-y-auto" style={{ background: "#12121c", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>
              {["", ...availableComps].map((c) => (
                <button key={c || "all"} onClick={() => { setCompFilter(c); setCompMenu(false); }} className="w-full text-left px-3 py-1.5 text-xs hover:bg-white/5" style={{ color: compFilter === c ? G : "rgba(255,255,255,0.7)" }}>{c || t.all}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter chips */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" as const }}>
        {(["todos", "vitoria", "empate", "derrota"] as const).map((f) => {
          const active = filter === f;
          const label = f === "todos" ? t.all : f === "vitoria" ? t.wins : f === "empate" ? t.draws : t.losses;
          const count = f === "todos" ? compMatches.length : compMatches.filter(m => m.result === f).length;
          const c = f === "todos" ? G : RS[f].color;
          return (
            <button key={f} onClick={() => setFilter(f)} className="px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex-shrink-0" style={{ background: active ? (f === "todos" ? `rgba(${G_RGB},0.2)` : RS[f].bg) : "rgba(255,255,255,0.06)", color: active ? c : "rgba(255,255,255,0.35)" }}>
              {label}{f !== "todos" ? ` (${count})` : ""}
            </button>
          );
        })}
        <button onClick={() => setFilter(filter === "favoritos" ? "todos" : "favoritos")} className="px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex-shrink-0 flex items-center gap-1.5" style={{ background: filter === "favoritos" ? "rgba(234,179,8,0.18)" : "rgba(255,255,255,0.06)", color: filter === "favoritos" ? "#fbbf24" : "rgba(255,255,255,0.35)", border: filter === "favoritos" ? "1px solid rgba(234,179,8,0.3)" : "1px solid transparent" }}>
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill={filter === "favoritos" ? "#fbbf24" : "none"} stroke="currentColor" strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.562.562 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" /></svg>
          {t.favorites}{favorites.length > 0 ? ` (${favorites.length})` : ""}
        </button>
      </div>

      {/* Draft banner */}
      {hasDraft && (
        <div className="flex items-center gap-3 rounded-2xl px-4 py-3 mb-4" style={{ background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.25)` }}>
          <span className="text-lg flex-shrink-0">📝</span>
          <div className="flex-1 min-w-0">
            <p className="text-white/80 text-sm font-bold leading-tight">{t.draftTitle}</p>
            <p className="text-white/40 text-xs mt-0.5">{t.draftSub}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={() => { clearPlayerDraft(careerId, teamContext); setHasDraft(false); }} className="text-white/30 text-xs hover:text-white/60 px-2 py-1">{t.draftDiscard}</button>
            <button onClick={() => { setEditing(null); setShowModal(true); }} className="px-3 py-1.5 rounded-xl font-bold text-xs" style={{ background: G, color: "#09090f" }}>{t.draftContinue}</button>
          </div>
        </div>
      )}

      {/* List / grid */}
      {loading ? (
        <div className="flex justify-center p-10"><div className="animate-spin" style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-4xl mb-3">⚽</div>
          <p className="text-white/30 text-sm">{seasonMatches.length === 0 ? t.noMatches : t.noFilter}</p>
        </div>
      ) : (
        <div className={viewMode === "grade" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" : "grid grid-cols-1 gap-3 max-w-2xl"}>
          {sorted.map((m) => (
            <MatchCard key={m.id} m={m} lang={lang} allMatches={ctxMatches}
              onClick={() => setViewing(m)}
              onFav={() => void toggleFav(m)}
              onDelete={() => void handleDelete(m.id)} />
          ))}
        </div>
      )}

      {viewing && !showModal && (
        <PlayerMatchDetail
          match={viewing}
          career={career ?? null}
          lang={lang}
          onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setShowModal(true); }}
        />
      )}

      {showModal && (
        <RegistrarPartidaJogadorModal
          careerId={careerId}
          editMatch={editing}
          allMatches={ctxMatches}
          lang={lang}
          teamContext={teamContext}
          onClose={() => { closeModal(); setViewing(null); }}
          onSaved={(match) => {
            setMatches((prev) => editing ? prev.map(m => m.id === match.id ? match : m) : [match, ...prev]);
            setShowModal(false); setEditing(null); setViewing(null); setHasDraft(hasPlayerDraft(careerId, teamContext));
            void fetchMatches();
          }}
        />
      )}
    </div>
  );
}
