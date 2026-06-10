import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer, PlayerMatch, PlayerAttributeSnapshot } from "@/types/player";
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
  career: PlayerCareer | null;
  lang: Lang;
}

const LABELS: Record<Lang, { matches: string; goals: string; assists: string; avgRating: string; wins: string; draws: string; losses: string; overview: string; recent: string; noMatches: string; attrs: string }> = {
  pt: { matches: "Partidas", goals: "Gols", assists: "Assistências", avgRating: "Média", wins: "Vitórias", draws: "Empates", losses: "Derrotas", overview: "Visão Geral", recent: "Recentes", noMatches: "Nenhuma partida registrada", attrs: "Atributos Atuais" },
  en: { matches: "Matches", goals: "Goals", assists: "Assists", avgRating: "Avg Rating", wins: "Wins", draws: "Draws", losses: "Losses", overview: "Overview", recent: "Recent", noMatches: "No matches registered", attrs: "Current Attributes" },
  de: { matches: "Spiele", goals: "Tore", assists: "Vorlagen", avgRating: "Ø Bewertung", wins: "Siege", draws: "Unentschieden", losses: "Niederlagen", overview: "Übersicht", recent: "Zuletzt", noMatches: "Keine Spiele erfasst", attrs: "Aktuelle Attribute" },
  es: { matches: "Partidos", goals: "Goles", assists: "Asistencias", avgRating: "Prom.", wins: "Victorias", draws: "Empates", losses: "Derrotas", overview: "Resumen", recent: "Recientes", noMatches: "Sin partidos registrados", attrs: "Atributos actuales" },
};

function StatCard({ value, label }: { value: string | number; label: string }) {
  return (
    <div style={{ flex: 1, minWidth: 70, padding: "10px 8px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", textAlign: "center" }}>
      <p style={{ color: "white", fontWeight: 900, fontSize: 20, lineHeight: 1 }}>{value}</p>
      <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, fontWeight: 600, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
    </div>
  );
}

function AttrBar({ label, value }: { label: string; value: number }) {
  const pct = Math.min(99, Math.max(1, value));
  const color = value >= 80 ? "#00e676" : value >= 65 ? "#fbbf24" : "rgba(255,255,255,0.4)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, width: 70, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.6s ease" }} />
      </div>
      <span style={{ color, fontSize: 12, fontWeight: 700, width: 24, textAlign: "right" }}>{value || "—"}</span>
    </div>
  );
}

export function PlayerCareerProfile({ careerId, career, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [attrs, setAttrs] = useState<PlayerAttributeSnapshot[]>([]);

  useEffect(() => {
    const h = authHeader();
    Promise.all([
      fetch(`/api/player/${careerId}/matches`, { headers: h }).then(r => r.ok ? r.json() as Promise<{ matches: PlayerMatch[] }> : { matches: [] }).then(d => d.matches),
      fetch(`/api/player/${careerId}/attributes`, { headers: h }).then(r => r.ok ? r.json() as Promise<{ snapshots: PlayerAttributeSnapshot[] }> : { snapshots: [] }).then(d => d.snapshots),
    ]).then(([m, a]) => { setMatches(m); setAttrs(a); }).catch(() => {});
  }, [careerId]);

  const stats = useMemo(() => {
    const total = matches.length;
    const wins = matches.filter(m => m.result === "vitoria").length;
    const draws = matches.filter(m => m.result === "empate").length;
    const losses = matches.filter(m => m.result === "derrota").length;
    const goals = matches.reduce((s, m) => s + m.goals, 0);
    const assists = matches.reduce((s, m) => s + m.assists, 0);
    const ratings = matches.filter(m => parseFloat(m.rating) > 0).map(m => parseFloat(m.rating));
    const avgRating = ratings.length > 0 ? (ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(1) : "—";
    return { total, wins, draws, losses, goals, assists, avgRating };
  }, [matches]);

  const latestAttrs = attrs.length > 0 ? attrs[attrs.length - 1] : null;
  const recentMatches = matches.slice(0, 5);

  const resultColor = (r: string) => r === "vitoria" ? "#00e676" : r === "derrota" ? "#f87171" : "#fbbf24";
  const resultLabel = (r: string, l: Lang) => {
    const map: Record<string, Record<Lang, string>> = {
      vitoria: { pt: "V", en: "W", de: "S", es: "V" },
      derrota: { pt: "D", en: "L", de: "N", es: "D" },
      empate: { pt: "E", en: "D", de: "U", es: "E" },
    };
    return map[r]?.[l] ?? r[0].toUpperCase();
  };

  return (
    <div style={{ padding: "16px" }}>
      {/* Player header card */}
      <div style={{ padding: "20px", borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, flexShrink: 0 }}>
            ⚽
          </div>
          <div>
            <h1 style={{ color: "white", fontWeight: 900, fontSize: 22, lineHeight: 1 }}>{career?.playerName ?? "—"}</h1>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 6 }}>
              {[career?.position, career?.nationality, career?.birthYear ? `${2025 - career.birthYear} anos` : ""].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        {latestAttrs && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>Overall</span>
            <span style={{ color: G, fontWeight: 900, fontSize: 28, lineHeight: 1 }}>{latestAttrs.overall}</span>
          </div>
        )}
      </div>

      {/* Stats row */}
      <div style={{ display: "flex", gap: 7, marginBottom: 14, flexWrap: "wrap" }}>
        <StatCard value={stats.total} label={t.matches} />
        <StatCard value={stats.goals} label={t.goals} />
        <StatCard value={stats.assists} label={t.assists} />
        <StatCard value={stats.avgRating} label={t.avgRating} />
      </div>
      <div style={{ display: "flex", gap: 7, marginBottom: 14 }}>
        <StatCard value={stats.wins} label={t.wins} />
        <StatCard value={stats.draws} label={t.draws} />
        <StatCard value={stats.losses} label={t.losses} />
      </div>

      {/* Current attributes */}
      {latestAttrs && (
        <div style={{ padding: "16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", marginBottom: 14 }}>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 12 }}>{t.attrs}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <AttrBar label={lang === "en" ? "Pace" : lang === "de" ? "Tempo" : lang === "es" ? "Ritmo" : "Velocidade"} value={latestAttrs.pace} />
            <AttrBar label={lang === "en" ? "Shooting" : lang === "de" ? "Schuss" : lang === "es" ? "Tiro" : "Finalização"} value={latestAttrs.shooting} />
            <AttrBar label={lang === "en" ? "Passing" : lang === "de" ? "Passen" : lang === "es" ? "Pase" : "Passe"} value={latestAttrs.passing} />
            <AttrBar label={lang === "en" ? "Dribbling" : lang === "de" ? "Dribbling" : lang === "es" ? "Regate" : "Drible"} value={latestAttrs.dribbling} />
            <AttrBar label={lang === "en" ? "Defending" : lang === "de" ? "Verteidigung" : lang === "es" ? "Defensa" : "Defesa"} value={latestAttrs.defending} />
            <AttrBar label={lang === "en" ? "Physical" : lang === "de" ? "Physis" : lang === "es" ? "Físico" : "Físico"} value={latestAttrs.physical} />
          </div>
        </div>
      )}

      {/* Recent matches */}
      <div style={{ padding: "16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 }}>{t.recent}</p>
        {recentMatches.length === 0 ? (
          <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>{t.noMatches}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {recentMatches.map((m) => (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ width: 18, height: 18, borderRadius: 5, background: resultColor(m.result) + "22", border: `1px solid ${resultColor(m.result)}44`, color: resultColor(m.result), fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {resultLabel(m.result, lang)}
                </span>
                <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                  vs {m.opponentName} {m.myGoals}-{m.opponentGoals}
                </span>
                <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, flexShrink: 0 }}>{m.goals}G {m.assists}A</span>
                <span style={{ color: G, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{m.rating}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
