import { useState, useRef, useEffect } from "react";
import type { PlayerSeason, PlayerMatch } from "@/types/player";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Temporadas", one: "temporada", many: "temporadas", empty: "Nenhuma temporada", current: "Atual", finalized: "Finalizada", view: "Ver", viewSummary: "Ver Resumo", finalize: "Finalizar Temporada", newSeason: "Nova Temporada", noMatches: "Sem partidas", rename: "Renomear", save: "Salvar", cancel: "Cancelar", matches: "jogos" },
  en: { title: "Seasons", one: "season", many: "seasons", empty: "No seasons", current: "Current", finalized: "Finished", view: "View", viewSummary: "View Summary", finalize: "Finalize Season", newSeason: "New Season", noMatches: "No matches", rename: "Rename", save: "Save", cancel: "Cancel", matches: "matches" },
  de: { title: "Saisons", one: "Saison", many: "Saisons", empty: "Keine Saisons", current: "Aktuell", finalized: "Beendet", view: "Ansehen", viewSummary: "Zusammenfassung", finalize: "Saison abschließen", newSeason: "Neue Saison", noMatches: "Keine Spiele", rename: "Umbenennen", save: "Speichern", cancel: "Abbrechen", matches: "Spiele" },
  es: { title: "Temporadas", one: "temporada", many: "temporadas", empty: "Sin temporadas", current: "Actual", finalized: "Finalizada", view: "Ver", viewSummary: "Ver Resumen", finalize: "Finalizar Temporada", newSeason: "Nueva Temporada", noMatches: "Sin partidos", rename: "Renombrar", save: "Guardar", cancel: "Cancelar", matches: "partidos" },
};

function record(matches: PlayerMatch[], label: string) {
  const ms = matches.filter((m) => (m.seasonYear ?? "") === label);
  let w = 0, d = 0, l = 0;
  // Tally by the SAVED result, not the scoreline — a shootout win is level on
  // goals but must count as a win, matching the Season tab and Profile.
  for (const m of ms) { if (m.result === "vitoria") w++; else if (m.result === "empate") d++; else l++; }
  return { w, d, l, total: ms.length };
}

function EditInline({ value, onSave, onCancel, t }: { value: string; onSave: (v: string) => void; onCancel: () => void; t: Record<string, string> }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const commit = () => { const x = v.trim(); if (x && x !== value) onSave(x); else onCancel(); };
  return (
    <div className="flex items-center gap-1.5 w-full" onClick={(e) => e.stopPropagation()}>
      <input
        ref={ref} value={v} onChange={(e) => setV(e.target.value)} maxLength={20}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") onCancel(); }}
        className="flex-1 px-2 py-0.5 rounded-lg text-sm font-bold focus:outline-none"
        style={{ background: "rgba(255,255,255,0.08)", border: `1px solid rgba(${G_RGB},0.5)`, color: G, caretColor: G }}
        placeholder="2025/26"
      />
      <button onClick={commit} title={t.save} className="w-6 h-6 flex items-center justify-center rounded text-emerald-400 hover:bg-emerald-400/10 flex-shrink-0">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6L5 9L10 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <button onClick={onCancel} title={t.cancel} className="w-6 h-6 flex items-center justify-center rounded text-white/30 hover:bg-white/10 flex-shrink-0">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2L8 8M8 2L2 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}

interface Props {
  seasons: PlayerSeason[];
  matches: PlayerMatch[];
  activeLabel: string;
  lang: Lang;
  busy?: boolean;
  onClose: () => void;
  onNewSeason: () => void;
  onRename: (seasonId: number, label: string) => void;
  onFinalize: (season: PlayerSeason) => void;
  onViewSummary: (season: PlayerSeason) => void;
  onActivate: (season: PlayerSeason) => void;
}

export function PlayerSeasonSelectModal({ seasons, matches, activeLabel, lang, busy, onClose, onNewSeason, onRename, onFinalize, onViewSummary, onActivate }: Props) {
  const t = T[lang] ?? T.pt;
  const [editingId, setEditingId] = useState<number | null>(null);

  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-end" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="h-full w-80 max-w-full flex flex-col shadow-2xl" style={{ background: "#0b0b12", backdropFilter: "blur(24px)", borderLeft: `1px solid rgba(${G_RGB},0.15)`, paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid rgba(${G_RGB},0.1)` }}>
          <div>
            <h2 className="text-white font-black text-base">{t.title}</h2>
            <p className="text-white/35 text-xs mt-0.5">{seasons.length} {seasons.length !== 1 ? t.many : t.one}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-all">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 px-3 space-y-1.5">
          {seasons.length === 0 && <div className="text-center py-10 text-white/25 text-sm">{t.empty}</div>}
          {[...seasons].sort((a, b) => b.label.localeCompare(a.label)).map((season) => {
            const isActive = season.label === activeLabel;
            const isEditing = editingId === season.id;
            const isFinal = season.finalized;
            const r = record(matches, season.label);
            return (
              <div key={season.id} className="w-full text-left px-4 py-3 rounded-xl transition-all" style={{ background: isActive ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.03)", border: isActive ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.05)" }}>
                <div className="flex items-center justify-between mb-1 gap-2">
                  {isEditing ? (
                    <EditInline value={season.label} t={t} onSave={(l) => { onRename(season.id, l); setEditingId(null); }} onCancel={() => setEditingId(null)} />
                  ) : (
                    <>
                      <button className="flex-1 text-left min-w-0" onClick={() => (isFinal ? onViewSummary(season) : onActivate(season))}>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm truncate block" style={{ color: isActive ? G : "rgba(255,255,255,0.85)" }}>{season.label}</span>
                          {isFinal && <span className="text-xs flex-shrink-0" title={t.finalized}>🏁</span>}
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {!isFinal && (
                          <button onClick={(e) => { e.stopPropagation(); setEditingId(season.id); }} title={t.rename} className="flex items-center justify-center rounded-md active:scale-95" style={{ width: 28, height: 28, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.18)" }}>
                            <svg width="14" height="14" viewBox="0 0 11 11" fill="none" style={{ color: "rgba(255,255,255,0.8)" }}><path d="M7.5 1.5L9.5 3.5L3.5 9.5H1.5V7.5L7.5 1.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>
                          </button>
                        )}
                        {isActive ? (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: `rgba(${G_RGB},0.2)`, color: G }}>{isFinal ? t.finalized : t.current}</span>
                        ) : (
                          <button onClick={() => (isFinal ? onViewSummary(season) : onActivate(season))} className="text-xs font-semibold px-2 py-0.5 rounded-full hover:opacity-80" style={isFinal ? { background: `rgba(${G_RGB},0.15)`, color: G } : { background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.25)" }}>{isFinal ? t.viewSummary : t.view}</button>
                        )}
                      </div>
                    </>
                  )}
                </div>
                {!isEditing && (
                  r.total === 0 ? <span className="text-xs text-white/25">{t.noMatches}</span> : (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-emerald-400 font-semibold">{r.w}V</span>
                      <span className="text-white/30">·</span>
                      <span className="text-yellow-400 font-semibold">{r.d}E</span>
                      <span className="text-white/30">·</span>
                      <span className="text-red-400 font-semibold">{r.l}D</span>
                      <span className="text-white/25 ml-1">{r.total} {t.matches}</span>
                    </div>
                  )
                )}
                {isActive && !isFinal && !isEditing && (
                  <button onClick={(e) => { e.stopPropagation(); onFinalize(season); }} className="mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all hover:opacity-90 active:scale-95" style={{ background: "rgba(234,179,8,0.12)", border: "1px solid rgba(234,179,8,0.25)", color: "#fbbf24" }}>
                    <span>🏁</span>{t.finalize}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-4" style={{ borderTop: `1px solid rgba(${G_RGB},0.1)` }}>
          <button onClick={onNewSeason} disabled={busy} className="w-full py-3 rounded-xl font-bold text-sm transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50" style={{ background: G, color: "#09090f", boxShadow: `0 4px 20px rgba(${G_RGB},0.25)` }}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
            {t.newSeason}
          </button>
        </div>
      </div>
    </div>
  );
}
