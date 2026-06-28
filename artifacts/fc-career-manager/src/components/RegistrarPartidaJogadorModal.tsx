import { useState, useEffect } from "react";
import type { PlayerMatch, PlayerCareer } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";
import { ClubBadge, ScoreInput, OpponentAutocomplete } from "@/components/PlayerMatchPickers";

const G = "#00e676";

interface Props {
  careerId: number;
  editMatch: PlayerMatch | null;
  lang: Lang;
  onClose: () => void;
  onSaved: (match: PlayerMatch) => void;
}

type MatchForm = {
  date: string; clubName: string; clubLogo: string; opponentName: string; opponentLogo: string;
  competition: string; result: "vitoria" | "derrota" | "empate";
  myGoals: string; opponentGoals: string; minutesPlayed: string; rating: string;
  goals: string; assists: string; yellowCards: string; redCards: string; seasonYear: string; notes: string;
  shots: string; shotsOnTarget: string; keyPasses: string; dribblesAttempted: string; dribblesCompleted: string;
  passesAccuracy: string; tackles: string; interceptions: string; duelsWon: string; duelsTotal: string;
  foulsCommitted: string; foulsSuffered: string;
};

const defaultForm: MatchForm = {
  date: new Date().toISOString().slice(0, 10),
  clubName: "", clubLogo: "", opponentName: "", opponentLogo: "", competition: "",
  result: "vitoria", myGoals: "0", opponentGoals: "0", minutesPlayed: "90", rating: "7", goals: "0", assists: "0",
  yellowCards: "0", redCards: "0", seasonYear: "", notes: "", shots: "0", shotsOnTarget: "0", keyPasses: "0",
  dribblesAttempted: "0", dribblesCompleted: "0", passesAccuracy: "0", tackles: "0", interceptions: "0",
  duelsWon: "0", duelsTotal: "0", foulsCommitted: "0", foulsSuffered: "0",
};

function toForm(m: PlayerMatch): MatchForm {
  return {
    date: m.date, clubName: m.clubName, clubLogo: m.clubLogo ?? "", opponentName: m.opponentName, opponentLogo: m.opponentLogo ?? "",
    competition: m.competition, result: m.result as MatchForm["result"],
    myGoals: String(m.myGoals), opponentGoals: String(m.opponentGoals), minutesPlayed: String(m.minutesPlayed), rating: m.rating,
    goals: String(m.goals), assists: String(m.assists), yellowCards: String(m.yellowCards), redCards: String(m.redCards),
    seasonYear: m.seasonYear, notes: m.notes, shots: String(m.shots), shotsOnTarget: String(m.shotsOnTarget),
    keyPasses: String(m.keyPasses), dribblesAttempted: String(m.dribblesAttempted), dribblesCompleted: String(m.dribblesCompleted),
    passesAccuracy: String(m.passesAccuracy), tackles: String(m.tackles), interceptions: String(m.interceptions),
    duelsWon: String(m.duelsWon), duelsTotal: String(m.duelsTotal), foulsCommitted: String(m.foulsCommitted), foulsSuffered: String(m.foulsSuffered),
  };
}

function N(v: string): number { return parseInt(v, 10) || 0; }

const L18N = {
  pt: { title: "Registrar Partida", edit: "Editar Partida", save: "Salvar Partida", cancel: "Cancelar", opponent: "Adversário", myClub: "Meu clube", opponentPH: "Buscar adversário…", myClubPH: "Buscar seu clube…", competition: "Competição", compPH: "Premier League", date: "Data", season: "Temporada", win: "Vitória", draw: "Empate", loss: "Derrota", performance: "Seu desempenho", minutes: "Minutos", rating: "Nota", goals: "Gols", assists: "Assist.", yellow: "Amarelos", red: "Vermelho", showStats: "Mostrar stats detalhados", hideStats: "Ocultar stats detalhados", notes: "Notas", shots: "Chutes", shotsOT: "No alvo", keyPass: "Passes-chave", dribAtt: "Dribles tent.", dribComp: "Dribles comp.", passAcc: "Precisão (%)", tackles: "Desarmes", intercep: "Intercep.", duelsW: "Duelos venc.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas sof." },
  en: { title: "Register Match", edit: "Edit Match", save: "Save Match", cancel: "Cancel", opponent: "Opponent", myClub: "My club", opponentPH: "Search opponent…", myClubPH: "Search your club…", competition: "Competition", compPH: "Premier League", date: "Date", season: "Season", win: "Win", draw: "Draw", loss: "Loss", performance: "Your performance", minutes: "Minutes", rating: "Rating", goals: "Goals", assists: "Assists", yellow: "Yellow", red: "Red", showStats: "Show detailed stats", hideStats: "Hide detailed stats", notes: "Notes", shots: "Shots", shotsOT: "On target", keyPass: "Key passes", dribAtt: "Drib. att.", dribComp: "Drib. comp.", passAcc: "Accuracy (%)", tackles: "Tackles", intercep: "Intercep.", duelsW: "Duels won", duelsT: "Duels tot.", foulsC: "Fouls com.", foulsS: "Fouls suf." },
  de: { title: "Spiel erfassen", edit: "Spiel bearbeiten", save: "Spiel speichern", cancel: "Abbrechen", opponent: "Gegner", myClub: "Mein Verein", opponentPH: "Gegner suchen…", myClubPH: "Deinen Verein suchen…", competition: "Wettbewerb", compPH: "Premier League", date: "Datum", season: "Saison", win: "Sieg", draw: "Unent.", loss: "Niederl.", performance: "Deine Leistung", minutes: "Minuten", rating: "Note", goals: "Tore", assists: "Vorlagen", yellow: "Gelb", red: "Rot", showStats: "Detailstats anzeigen", hideStats: "Detailstats ausblenden", notes: "Notizen", shots: "Schüsse", shotsOT: "Aufs Tor", keyPass: "Schlüsselp.", dribAtt: "Dribbl. vers.", dribComp: "Dribbl. erf.", passAcc: "Quote (%)", tackles: "Zweik.", intercep: "Abfang.", duelsW: "Duelle gew.", duelsT: "Duelle ges.", foulsC: "Fouls", foulsS: "Gefoult" },
  es: { title: "Registrar Partido", edit: "Editar Partido", save: "Guardar Partido", cancel: "Cancelar", opponent: "Rival", myClub: "Mi club", opponentPH: "Buscar rival…", myClubPH: "Buscar tu club…", competition: "Competición", compPH: "Premier League", date: "Fecha", season: "Temporada", win: "Victoria", draw: "Empate", loss: "Derrota", performance: "Tu desempeño", minutes: "Minutos", rating: "Nota", goals: "Goles", assists: "Asist.", yellow: "Amarillas", red: "Roja", showStats: "Mostrar stats detalladas", hideStats: "Ocultar stats detalladas", notes: "Notas", shots: "Disparos", shotsOT: "A puerta", keyPass: "Pases clave", dribAtt: "Regates int.", dribComp: "Regates comp.", passAcc: "Precisión (%)", tackles: "Entradas", intercep: "Intercep.", duelsW: "Duelos gan.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas rec." },
};

export function RegistrarPartidaJogadorModal({ careerId, editMatch, lang, onClose, onSaved }: Props) {
  const [form, setForm] = useState<MatchForm>(editMatch ? toForm(editMatch) : defaultForm);
  const [saving, setSaving] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const t = L18N[lang] ?? L18N.pt;

  // Prefill "my club" from the career (when creating a new match).
  useEffect(() => {
    if (editMatch) return;
    void playerApiFetch<{ career: PlayerCareer }>(`/player/careers/${careerId}`)
      .then(({ career }) => {
        setForm((f) => (f.clubName ? f : { ...f, clubName: career.clubName ?? "", clubLogo: career.clubLogo ?? "" }));
      })
      .catch(() => {});
  }, [careerId, editMatch]);

  const set = (field: keyof MatchForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const my = N(form.myGoals), op = N(form.opponentGoals);
  const result: MatchForm["result"] = my > op ? "vitoria" : my < op ? "derrota" : "empate";
  const resultColor = result === "vitoria" ? "#10b981" : result === "derrota" ? "#ef4444" : "#94a3b8";
  const resultLabel = result === "vitoria" ? t.win : result === "derrota" ? t.loss : t.draw;

  const inputCls = "w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass";
  const inputSt = { border: "1px solid rgba(255,255,255,0.08)" } as const;
  const lblCls = "text-white/40 text-xs font-medium uppercase tracking-wider";

  const handleSave = async () => {
    setSaving(true);
    try {
      const body = {
        date: form.date, clubName: form.clubName, clubLogo: form.clubLogo, opponentName: form.opponentName, opponentLogo: form.opponentLogo,
        competition: form.competition, result,
        myGoals: my, opponentGoals: op, minutesPlayed: N(form.minutesPlayed), rating: form.rating,
        goals: N(form.goals), assists: N(form.assists), yellowCards: N(form.yellowCards), redCards: N(form.redCards),
        seasonYear: form.seasonYear, notes: form.notes, shots: N(form.shots), shotsOnTarget: N(form.shotsOnTarget),
        keyPasses: N(form.keyPasses), dribblesAttempted: N(form.dribblesAttempted), dribblesCompleted: N(form.dribblesCompleted),
        passesAccuracy: N(form.passesAccuracy), tackles: N(form.tackles), interceptions: N(form.interceptions),
        duelsWon: N(form.duelsWon), duelsTotal: N(form.duelsTotal), foulsCommitted: N(form.foulsCommitted), foulsSuffered: N(form.foulsSuffered),
      };
      const path = editMatch ? `/player/${careerId}/matches/${editMatch.id}` : `/player/${careerId}/matches`;
      const data = await playerApiFetch<{ match: PlayerMatch }>(path, { method: editMatch ? "PATCH" : "POST", body: JSON.stringify(body) });
      onSaved(data.match);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const statField = (label: string, field: keyof MatchForm, max?: number) => (
    <div>
      <label className="text-white/35 text-[10px] font-medium uppercase tracking-wide block mb-1">{label}</label>
      <input type="number" min={0} max={max} value={form[field]} onChange={set(field)} className={inputCls} style={inputSt} />
    </div>
  );

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", overflowY: "auto" }}>
      <div style={{ width: "100%", maxWidth: 480, borderRadius: 20, background: "rgba(10,8,22,0.98)", border: "1px solid rgba(255,255,255,0.1)", marginBottom: 20, display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 40px)" }}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: resultColor, boxShadow: `0 0 8px ${resultColor}` }} />
            <h2 className="text-white font-black text-base">{editMatch ? t.edit : t.title}</h2>
            {form.opponentName && <span className="text-white/40 text-sm truncate">{form.opponentName}</span>}
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5" style={{ scrollbarGutter: "stable" }}>

          {/* My club */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.myClub}</label>
            <OpponentAutocomplete value={form.clubName} placeholder={t.myClubPH}
              onChange={(v) => setForm((f) => ({ ...f, clubName: v }))}
              onSelectClub={(logo) => setForm((f) => ({ ...f, clubLogo: logo ?? "" }))} />
          </div>

          {/* Opponent */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.opponent}</label>
            <OpponentAutocomplete value={form.opponentName} placeholder={t.opponentPH}
              onChange={(v) => setForm((f) => ({ ...f, opponentName: v }))}
              onSelectClub={(logo) => setForm((f) => ({ ...f, opponentLogo: logo ?? "" }))} />
          </div>

          {/* Scoreline */}
          <div className="rounded-2xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                <ClubBadge src={form.clubLogo || null} name={form.clubName || "?"} size={36} />
                <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{form.clubName || t.myClub}</span>
              </div>
              <div className="flex flex-col items-center gap-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <ScoreInput value={my} onChange={(v) => setForm((f) => ({ ...f, myGoals: String(v) }))} />
                  <span className="text-white/20 font-light" style={{ fontSize: 22 }}>–</span>
                  <ScoreInput value={op} onChange={(v) => setForm((f) => ({ ...f, opponentGoals: String(v) }))} />
                </div>
                <span className="text-xs font-bold px-3 py-0.5 rounded-full" style={{ background: result === "vitoria" ? "rgba(16,185,129,0.15)" : result === "derrota" ? "rgba(239,68,68,0.15)" : "rgba(148,163,184,0.1)", color: resultColor }}>
                  {resultLabel}
                </span>
              </div>
              <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                <ClubBadge src={form.opponentLogo || null} name={form.opponentName || "?"} size={36} />
                <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{form.opponentName || t.opponent}</span>
              </div>
            </div>
          </div>

          {/* Competition + date + season */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.competition}</label>
            <input value={form.competition} onChange={set("competition")} placeholder={t.compPH} className={inputCls} style={inputSt} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className={lblCls}>{t.date}</label>
              <input type="date" value={form.date} onChange={set("date")} className={inputCls} style={inputSt} />
            </div>
            <div className="space-y-1.5">
              <label className={lblCls}>{t.season}</label>
              <input value={form.seasonYear} onChange={set("seasonYear")} placeholder="2025/26" className={inputCls} style={inputSt} />
            </div>
          </div>

          {/* Player performance */}
          <div className="rounded-2xl p-4" style={{ background: `rgba(0,230,118,0.05)`, border: `1px solid rgba(0,230,118,0.18)` }}>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: G }}>⭐ {t.performance}</p>
            <div className="grid grid-cols-3 gap-3 mb-3">
              {statField(t.minutes, "minutesPlayed", 120)}
              <div>
                <label className="text-white/35 text-[10px] font-medium uppercase tracking-wide block mb-1">{t.rating}</label>
                <input value={form.rating} onChange={set("rating")} placeholder="7.5" className={inputCls} style={inputSt} />
              </div>
              {statField(t.goals, "goals")}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {statField(t.assists, "assists")}
              {statField(t.yellow, "yellowCards", 2)}
              {statField(t.red, "redCards", 1)}
            </div>
          </div>

          {/* Detailed stats toggle */}
          <button onClick={() => setShowStats(!showStats)} className="w-full px-3 py-2 rounded-xl text-left text-xs transition-colors" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.45)" }}>
            {showStats ? "▲" : "▼"} {showStats ? t.hideStats : t.showStats}
          </button>
          {showStats && (
            <div className="grid grid-cols-3 gap-3">
              {statField(t.shots, "shots")}
              {statField(t.shotsOT, "shotsOnTarget")}
              {statField(t.keyPass, "keyPasses")}
              {statField(t.dribAtt, "dribblesAttempted")}
              {statField(t.dribComp, "dribblesCompleted")}
              {statField(t.passAcc, "passesAccuracy", 100)}
              {statField(t.tackles, "tackles")}
              {statField(t.intercep, "interceptions")}
              {statField(t.duelsW, "duelsWon")}
              {statField(t.duelsT, "duelsTotal")}
              {statField(t.foulsC, "foulsCommitted")}
              {statField(t.foulsS, "foulsSuffered")}
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.notes}</label>
            <textarea value={form.notes} onChange={set("notes")} rows={2} className={inputCls} style={{ ...inputSt, resize: "none" }} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 py-4 flex-shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
          <button onClick={onClose} className="flex-1 py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)" }}>
            {t.cancel}
          </button>
          <button onClick={() => void handleSave()} disabled={saving} className="py-3 rounded-xl font-bold text-sm" style={{ flex: 2, background: G, color: "#09090f", border: "none", opacity: saving ? 0.7 : 1, boxShadow: `0 4px 16px rgba(0,230,118,0.3)` }}>
            {saving ? "…" : t.save}
          </button>
        </div>
      </div>
    </div>
  );
}
