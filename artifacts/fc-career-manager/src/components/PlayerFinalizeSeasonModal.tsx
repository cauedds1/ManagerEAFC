import { useState } from "react";
import type { PlayerSeason, PlayerMatch, PlayerSeasonLeague } from "@/types/player";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

const STR: Record<Lang, Record<string, string>> = {
  pt: { title: "Finalizar Temporada", warning: "Após finalizar, um Resumo será criado e ficará disponível para esta temporada.", leaguePerf: "Desempenho na liga", leagueHint: "Posição obrigatória — V/E/D e gols são opcionais", finalPos: "Posição final", numTeams: "Nº de times", wins: "Vitórias", draws: "Empates", losses: "Derrotas", pointsAuto: "Pontos calculados automaticamente:", optional: "opcional", goalsFor: "Gols feitos", goalsAgainst: "Gols sofridos", cancel: "Cancelar", finalizing: "Finalizando...", finalizeBtn: "Finalizar Temporada 🏁" },
  en: { title: "Finalize Season", warning: "After finalizing, a Summary will be created and available for this season.", leaguePerf: "League performance", leagueHint: "Final position required — W/D/L and goals are optional", finalPos: "Final position", numTeams: "No. of teams", wins: "Wins", draws: "Draws", losses: "Losses", pointsAuto: "Points calculated automatically:", optional: "optional", goalsFor: "Goals scored", goalsAgainst: "Goals conceded", cancel: "Cancel", finalizing: "Finalizing...", finalizeBtn: "Finalize Season 🏁" },
  de: { title: "Saison abschließen", warning: "Nach dem Abschluss wird eine Zusammenfassung für diese Saison erstellt.", leaguePerf: "Ligaleistung", leagueHint: "Abschlussplatz erforderlich — S/U/N und Tore sind optional", finalPos: "Abschlussplatz", numTeams: "Anzahl Teams", wins: "Siege", draws: "Unentsch.", losses: "Niederl.", pointsAuto: "Punkte automatisch berechnet:", optional: "optional", goalsFor: "Tore erzielt", goalsAgainst: "Tore kassiert", cancel: "Abbrechen", finalizing: "Wird abgeschlossen...", finalizeBtn: "Saison abschließen 🏁" },
  es: { title: "Finalizar Temporada", warning: "Al finalizar, se creará un Resumen disponible para esta temporada.", leaguePerf: "Rendimiento en la liga", leagueHint: "Posición obligatoria — V/E/D y goles son opcionales", finalPos: "Posición final", numTeams: "Nº de equipos", wins: "Victorias", draws: "Empates", losses: "Derrotas", pointsAuto: "Puntos calculados automáticamente:", optional: "opcional", goalsFor: "Goles marcados", goalsAgainst: "Goles encajados", cancel: "Cancelar", finalizing: "Finalizando...", finalizeBtn: "Finalizar Temporada 🏁" },
};

interface Props {
  season: PlayerSeason;
  matches: PlayerMatch[];
  lang: Lang;
  saving?: boolean;
  onCancel: () => void;
  onConfirm: (league: PlayerSeasonLeague) => void;
}

export function PlayerFinalizeSeasonModal({ season, matches, lang, saving, onCancel, onConfirm }: Props) {
  const s = STR[lang] ?? STR.pt;

  // Pre-fill from this season's registered matches.
  const seasonMatches = matches.filter((m) => (m.seasonYear ?? "") === season.label);
  const def = seasonMatches.reduce((acc, m) => {
    if (m.myGoals > m.opponentGoals) acc.w++; else if (m.myGoals === m.opponentGoals) acc.d++; else acc.l++;
    acc.gf += m.myGoals; acc.ga += m.opponentGoals;
    return acc;
  }, { w: 0, d: 0, l: 0, gf: 0, ga: 0 });

  const [position, setPosition] = useState(1);
  const [totalTeams, setTotalTeams] = useState(20);
  const [wins, setWins] = useState(def.w);
  const [draws, setDraws] = useState(def.d);
  const [losses, setLosses] = useState(def.l);
  const [goalsFor, setGoalsFor] = useState<string>(def.gf ? String(def.gf) : "");
  const [goalsAgainst, setGoalsAgainst] = useState<string>(def.ga ? String(def.ga) : "");

  const points = wins * 3 + draws;

  const numInput = (label: string, value: number, onChange: (v: number) => void, min = 0, max = 999) => (
    <div className="flex flex-col gap-1.5">
      <label className="text-white/40 text-xs font-medium">{label}</label>
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} className="w-full px-3 py-2 rounded-xl text-white text-sm font-semibold focus:outline-none tabular-nums" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }} />
    </div>
  );

  const optNumInput = (label: string, value: string, onChange: (v: string) => void, ph: string) => (
    <div className="flex flex-col gap-1.5">
      <label className="text-white/40 text-xs font-medium">{label} <span className="text-white/20">({s.optional})</span></label>
      <input type="number" min={0} max={999} value={value} onChange={(e) => onChange(e.target.value)} placeholder={ph} className="w-full px-3 py-2 rounded-xl text-white text-sm font-semibold focus:outline-none tabular-nums" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }} onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="w-full max-w-md rounded-2xl flex flex-col overflow-hidden shadow-2xl" style={{ background: "#0b0b12", border: `1px solid rgba(${G_RGB},0.2)` }}>
        <div className="flex items-center justify-between px-6 py-5" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div>
            <h2 className="text-white font-black text-base">{s.title}</h2>
            <p className="text-white/40 text-xs mt-0.5">{season.label}</p>
          </div>
          <button onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-lg text-white/30 hover:text-white/70 hover:bg-white/10 transition-all">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="px-6 py-5 flex flex-col gap-5 overflow-y-auto max-h-[70vh]">
          <div className="rounded-xl px-4 py-3 flex items-start gap-3" style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.15)" }}>
            <svg className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            <span className="text-yellow-400/80 text-xs leading-relaxed">{s.warning}</span>
          </div>

          <div>
            <span className="text-white/70 text-sm font-semibold">{s.leaguePerf}</span>
            <p className="text-white/30 text-xs mt-0.5">{s.leagueHint}</p>
          </div>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              {numInput(s.finalPos, position, setPosition, 1, 40)}
              {numInput(s.numTeams, totalTeams, setTotalTeams, 2, 40)}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {numInput(s.wins, wins, setWins, 0, 99)}
              {numInput(s.draws, draws, setDraws, 0, 99)}
              {numInput(s.losses, losses, setLosses, 0, 99)}
            </div>
            <div className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs" style={{ background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.15)` }}>
              <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ color: G }}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01" /></svg>
              <span style={{ color: G }}>{s.pointsAuto} <strong>{points} pts</strong></span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {optNumInput(s.goalsFor, goalsFor, setGoalsFor, "ex: 68")}
              {optNumInput(s.goalsAgainst, goalsAgainst, setGoalsAgainst, "ex: 32")}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 flex gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/06 transition-all">{s.cancel}</button>
          <button
            onClick={() => onConfirm({ position, totalTeams, wins, draws, losses, points, goalsFor: goalsFor.trim() !== "" ? Number(goalsFor) : undefined, goalsAgainst: goalsAgainst.trim() !== "" ? Number(goalsAgainst) : undefined })}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-black transition-all hover:opacity-90 active:scale-95 disabled:opacity-50"
            style={{ background: G, color: "#09090f" }}
          >
            {saving ? s.finalizing : s.finalizeBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
