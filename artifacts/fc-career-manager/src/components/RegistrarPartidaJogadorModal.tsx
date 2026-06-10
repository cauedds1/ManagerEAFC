import { useState, useEffect } from "react";
import type { PlayerMatch } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props {
  careerId: number;
  editMatch: PlayerMatch | null;
  lang: Lang;
  onClose: () => void;
  onSaved: (match: PlayerMatch) => void;
}

type MatchForm = {
  date: string;
  clubName: string;
  opponentName: string;
  competition: string;
  result: "vitoria" | "derrota" | "empate";
  myGoals: string;
  opponentGoals: string;
  minutesPlayed: string;
  rating: string;
  goals: string;
  assists: string;
  yellowCards: string;
  redCards: string;
  seasonYear: string;
  notes: string;
  shots: string;
  shotsOnTarget: string;
  keyPasses: string;
  dribblesAttempted: string;
  dribblesCompleted: string;
  passesAccuracy: string;
  tackles: string;
  interceptions: string;
  duelsWon: string;
  duelsTotal: string;
  foulsCommitted: string;
  foulsSuffered: string;
};

const defaultForm: MatchForm = {
  date: new Date().toISOString().slice(0, 10),
  clubName: "", opponentName: "", competition: "",
  result: "vitoria", myGoals: "0", opponentGoals: "0",
  minutesPlayed: "90", rating: "7", goals: "0", assists: "0",
  yellowCards: "0", redCards: "0", seasonYear: "",
  notes: "", shots: "0", shotsOnTarget: "0", keyPasses: "0",
  dribblesAttempted: "0", dribblesCompleted: "0", passesAccuracy: "0",
  tackles: "0", interceptions: "0", duelsWon: "0", duelsTotal: "0",
  foulsCommitted: "0", foulsSuffered: "0",
};

function toForm(m: PlayerMatch): MatchForm {
  return {
    date: m.date, clubName: m.clubName, opponentName: m.opponentName,
    competition: m.competition, result: m.result as MatchForm["result"],
    myGoals: String(m.myGoals), opponentGoals: String(m.opponentGoals),
    minutesPlayed: String(m.minutesPlayed), rating: m.rating,
    goals: String(m.goals), assists: String(m.assists),
    yellowCards: String(m.yellowCards), redCards: String(m.redCards),
    seasonYear: m.seasonYear, notes: m.notes,
    shots: String(m.shots), shotsOnTarget: String(m.shotsOnTarget),
    keyPasses: String(m.keyPasses), dribblesAttempted: String(m.dribblesAttempted),
    dribblesCompleted: String(m.dribblesCompleted), passesAccuracy: String(m.passesAccuracy),
    tackles: String(m.tackles), interceptions: String(m.interceptions),
    duelsWon: String(m.duelsWon), duelsTotal: String(m.duelsTotal),
    foulsCommitted: String(m.foulsCommitted), foulsSuffered: String(m.foulsSuffered),
  };
}

function N(v: string): number { return parseInt(v, 10) || 0; }

export function RegistrarPartidaJogadorModal({ careerId, editMatch, lang, onClose, onSaved }: Props) {
  const [form, setForm] = useState<MatchForm>(editMatch ? toForm(editMatch) : defaultForm);
  const [saving, setSaving] = useState(false);
  const [showStats, setShowStats] = useState(false);

  const set = (field: keyof MatchForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const labels = {
    pt: { title: editMatch ? "Editar Partida" : "Registrar Partida", save: "Salvar", cancel: "Cancelar", basic: "Informações", stats: "Estatísticas Detalhadas", showStats: "Mostrar stats detalhados", date: "Data", club: "Meu Clube", opponent: "Adversário", competition: "Competição", result: "Resultado", myScore: "Meus Gols", opScore: "Gols do Adversário", minutes: "Minutos Jogados", rating: "Nota", goals: "Gols Marcados", assists: "Assistências", yellow: "Cartões Amarelos", red: "Cartão Vermelho", season: "Temporada", notes: "Notas", shots: "Chutes", shotsOT: "No Alvo", keyPass: "Passes-chave", dribAtt: "Dribles Tent.", dribComp: "Dribles Comp.", passAcc: "Precisão Passe (%)", tackles: "Desarmes", intercep: "Interceptações", duelsW: "Duelos Vencidos", duelsT: "Duelos Totais", foulsC: "Faltas Cometidas", foulsS: "Faltas Sofridas" },
    en: { title: editMatch ? "Edit Match" : "Register Match", save: "Save", cancel: "Cancel", basic: "Basic Info", stats: "Detailed Stats", showStats: "Show detailed stats", date: "Date", club: "My Club", opponent: "Opponent", competition: "Competition", result: "Result", myScore: "My Goals", opScore: "Opponent Goals", minutes: "Minutes Played", rating: "Rating", goals: "Goals", assists: "Assists", yellow: "Yellow Cards", red: "Red Card", season: "Season", notes: "Notes", shots: "Shots", shotsOT: "On Target", keyPass: "Key Passes", dribAtt: "Drib. Attempted", dribComp: "Drib. Completed", passAcc: "Pass Accuracy (%)", tackles: "Tackles", intercep: "Interceptions", duelsW: "Duels Won", duelsT: "Duels Total", foulsC: "Fouls Committed", foulsS: "Fouls Suffered" },
    de: { title: editMatch ? "Spiel bearbeiten" : "Spiel erfassen", save: "Speichern", cancel: "Abbrechen", basic: "Grundinfos", stats: "Detaillierte Stats", showStats: "Detailstats anzeigen", date: "Datum", club: "Mein Verein", opponent: "Gegner", competition: "Wettbewerb", result: "Ergebnis", myScore: "Meine Tore", opScore: "Gegentore", minutes: "Spielminuten", rating: "Bewertung", goals: "Tore", assists: "Vorlagen", yellow: "Gelbe Karten", red: "Rote Karte", season: "Saison", notes: "Notizen", shots: "Schüsse", shotsOT: "Aufs Tor", keyPass: "Schlüsselpässe", dribAtt: "Dribblings vers.", dribComp: "Dribblings erf.", passAcc: "Passquote (%)", tackles: "Zweikämpfe", intercep: "Abfangaktionen", duelsW: "Duelle gew.", duelsT: "Duelle ges.", foulsC: "Fouls", foulsS: "Elfmeter erl." },
    es: { title: editMatch ? "Editar partido" : "Registrar partido", save: "Guardar", cancel: "Cancelar", basic: "Info básica", stats: "Stats detalladas", showStats: "Mostrar stats detalladas", date: "Fecha", club: "Mi club", opponent: "Rival", competition: "Competición", result: "Resultado", myScore: "Mis goles", opScore: "Goles del rival", minutes: "Minutos jugados", rating: "Nota", goals: "Goles marcados", assists: "Asistencias", yellow: "Tarjetas amarillas", red: "Tarjeta roja", season: "Temporada", notes: "Notas", shots: "Disparos", shotsOT: "A portería", keyPass: "Pases clave", dribAtt: "Regates int.", dribComp: "Regates comp.", passAcc: "Precisión pase (%)", tackles: "Entradas", intercep: "Intercepciones", duelsW: "Duelos ganados", duelsT: "Duelos totales", foulsC: "Faltas cometidas", foulsS: "Faltas sufridas" },
  };
  const L = labels[lang] ?? labels.pt;

  const inputStyle = { width: "100%", padding: "9px 11px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 13, outline: "none", boxSizing: "border-box" as const };
  const labelStyle = { color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600 as const, display: "block" as const, marginBottom: 4, textTransform: "uppercase" as const, letterSpacing: "0.06em" };

  function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
      <div>
        <label style={labelStyle}>{label}</label>
        {children}
      </div>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      const body = {
        date: form.date, clubName: form.clubName, opponentName: form.opponentName,
        competition: form.competition, result: form.result,
        myGoals: N(form.myGoals), opponentGoals: N(form.opponentGoals),
        minutesPlayed: N(form.minutesPlayed), rating: form.rating,
        goals: N(form.goals), assists: N(form.assists),
        yellowCards: N(form.yellowCards), redCards: N(form.redCards),
        seasonYear: form.seasonYear, notes: form.notes,
        shots: N(form.shots), shotsOnTarget: N(form.shotsOnTarget),
        keyPasses: N(form.keyPasses), dribblesAttempted: N(form.dribblesAttempted),
        dribblesCompleted: N(form.dribblesCompleted), passesAccuracy: N(form.passesAccuracy),
        tackles: N(form.tackles), interceptions: N(form.interceptions),
        duelsWon: N(form.duelsWon), duelsTotal: N(form.duelsTotal),
        foulsCommitted: N(form.foulsCommitted), foulsSuffered: N(form.foulsSuffered),
      };
      const url = editMatch ? `/api/player/${careerId}/matches/${editMatch.id}` : `/api/player/${careerId}/matches`;
      const method = editMatch ? "PATCH" : "POST";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json", ...authHeader() }, body: JSON.stringify(body) });
      if (res.ok) {
        const data = await res.json() as { match: PlayerMatch };
        onSaved(data.match);
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const resultOptions: Array<{ value: MatchForm["result"]; label: string }> = [
    { value: "vitoria", label: lang === "en" ? "Win" : lang === "de" ? "Sieg" : lang === "es" ? "Victoria" : "Vitória" },
    { value: "empate", label: lang === "en" ? "Draw" : lang === "de" ? "Unentschieden" : lang === "es" ? "Empate" : "Empate" },
    { value: "derrota", label: lang === "en" ? "Loss" : lang === "de" ? "Niederlage" : lang === "es" ? "Derrota" : "Derrota" },
  ];

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "20px 16px", overflowY: "auto" }}>
      <div style={{ width: "100%", maxWidth: 480, borderRadius: 20, background: "rgba(10,8,22,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>⚽ {L.title}</h2>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 8, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}>×</button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Field label={L.date}><input type="date" value={form.date} onChange={set("date")} style={inputStyle} /></Field>
            <Field label={L.season}><input value={form.seasonYear} onChange={set("seasonYear")} placeholder="2025/26" style={inputStyle} /></Field>
          </div>
          <Field label={L.club}><input value={form.clubName} onChange={set("clubName")} placeholder="Arsenal FC" style={inputStyle} /></Field>
          <Field label={L.opponent}><input value={form.opponentName} onChange={set("opponentName")} placeholder="Chelsea FC" style={inputStyle} /></Field>
          <Field label={L.competition}><input value={form.competition} onChange={set("competition")} placeholder="Premier League" style={inputStyle} /></Field>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <Field label={L.result}>
              <select value={form.result} onChange={set("result")} style={{ ...inputStyle }}>
                {resultOptions.map(o => <option key={o.value} value={o.value} style={{ background: "#09090f" }}>{o.label}</option>)}
              </select>
            </Field>
            <Field label={L.myScore}><input type="number" min={0} value={form.myGoals} onChange={set("myGoals")} style={inputStyle} /></Field>
            <Field label={L.opScore}><input type="number" min={0} value={form.opponentGoals} onChange={set("opponentGoals")} style={inputStyle} /></Field>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10 }}>
            <Field label={L.minutes}><input type="number" min={0} max={120} value={form.minutesPlayed} onChange={set("minutesPlayed")} style={inputStyle} /></Field>
            <Field label={L.rating}><input value={form.rating} onChange={set("rating")} placeholder="7.5" style={inputStyle} /></Field>
            <Field label={L.goals}><input type="number" min={0} value={form.goals} onChange={set("goals")} style={inputStyle} /></Field>
            <Field label={L.assists}><input type="number" min={0} value={form.assists} onChange={set("assists")} style={inputStyle} /></Field>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Field label={L.yellow}><input type="number" min={0} max={2} value={form.yellowCards} onChange={set("yellowCards")} style={inputStyle} /></Field>
            <Field label={L.red}><input type="number" min={0} max={1} value={form.redCards} onChange={set("redCards")} style={inputStyle} /></Field>
          </div>

          {/* Toggle detailed stats */}
          <button
            onClick={() => setShowStats(!showStats)}
            style={{ padding: "8px", borderRadius: 8, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.45)", fontSize: 12, cursor: "pointer", textAlign: "left" }}
          >
            {showStats ? "▲" : "▼"} {L.showStats}
          </button>

          {showStats && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label={L.shots}><input type="number" min={0} value={form.shots} onChange={set("shots")} style={inputStyle} /></Field>
              <Field label={L.shotsOT}><input type="number" min={0} value={form.shotsOnTarget} onChange={set("shotsOnTarget")} style={inputStyle} /></Field>
              <Field label={L.keyPass}><input type="number" min={0} value={form.keyPasses} onChange={set("keyPasses")} style={inputStyle} /></Field>
              <Field label={L.dribAtt}><input type="number" min={0} value={form.dribblesAttempted} onChange={set("dribblesAttempted")} style={inputStyle} /></Field>
              <Field label={L.dribComp}><input type="number" min={0} value={form.dribblesCompleted} onChange={set("dribblesCompleted")} style={inputStyle} /></Field>
              <Field label={L.passAcc}><input type="number" min={0} max={100} value={form.passesAccuracy} onChange={set("passesAccuracy")} style={inputStyle} /></Field>
              <Field label={L.tackles}><input type="number" min={0} value={form.tackles} onChange={set("tackles")} style={inputStyle} /></Field>
              <Field label={L.intercep}><input type="number" min={0} value={form.interceptions} onChange={set("interceptions")} style={inputStyle} /></Field>
              <Field label={L.duelsW}><input type="number" min={0} value={form.duelsWon} onChange={set("duelsWon")} style={inputStyle} /></Field>
              <Field label={L.duelsT}><input type="number" min={0} value={form.duelsTotal} onChange={set("duelsTotal")} style={inputStyle} /></Field>
              <Field label={L.foulsC}><input type="number" min={0} value={form.foulsCommitted} onChange={set("foulsCommitted")} style={inputStyle} /></Field>
              <Field label={L.foulsS}><input type="number" min={0} value={form.foulsSuffered} onChange={set("foulsSuffered")} style={inputStyle} /></Field>
            </div>
          )}

          <Field label={L.notes}>
            <textarea value={form.notes} onChange={set("notes")} rows={2} style={{ ...inputStyle, resize: "none" }} />
          </Field>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button onClick={onClose} style={{ flex: 1, padding: "11px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            {L.cancel}
          </button>
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            style={{ flex: 2, padding: "11px", borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving ? 0.7 : 1 }}
          >
            {saving ? "…" : L.save}
          </button>
        </div>
      </div>
    </div>
  );
}
