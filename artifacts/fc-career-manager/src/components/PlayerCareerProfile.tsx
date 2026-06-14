import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer, PlayerMatch, PlayerAttributeSnapshot, PlayerAgentObjective } from "@/types/player";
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

const T = {
  pt: {
    matches: "Partidas", goals: "Gols", assists: "Assistências", avgRating: "Nota Média",
    wins: "Vitórias", draws: "Empates", losses: "Derrotas",
    recent: "Últimas Partidas", noMatches: "Nenhuma partida registrada ainda",
    attrs: "Atributos Atuais", noAttrs: "Nenhum snapshot de atributos",
    objectives: "Objetivos Ativos", noObjectives: "Nenhum objetivo cadastrado",
    overall: "Overall", form: "Forma", winRate: "Aproveitamento",
    age: "anos", vs: "vs", min: "min",
    pace: "Velocidade", shooting: "Finalização", passing: "Passe",
    dribbling: "Drible", defending: "Defesa", physical: "Físico",
    pending: "Pendente", achieved: "Alcançado", failed: "Falhou",
    noClub: "Sem clube", career: "Carreira",
  },
  en: {
    matches: "Matches", goals: "Goals", assists: "Assists", avgRating: "Avg Rating",
    wins: "Wins", draws: "Draws", losses: "Losses",
    recent: "Recent Matches", noMatches: "No matches registered yet",
    attrs: "Current Attributes", noAttrs: "No attribute snapshot yet",
    objectives: "Active Objectives", noObjectives: "No objectives set",
    overall: "Overall", form: "Form", winRate: "Win Rate",
    age: "y.o.", vs: "vs", min: "min",
    pace: "Pace", shooting: "Shooting", passing: "Passing",
    dribbling: "Dribbling", defending: "Defending", physical: "Physical",
    pending: "Pending", achieved: "Achieved", failed: "Failed",
    noClub: "No club", career: "Career",
  },
  de: {
    matches: "Spiele", goals: "Tore", assists: "Vorlagen", avgRating: "Ø Note",
    wins: "Siege", draws: "Unent.", losses: "Niederlagen",
    recent: "Letzte Spiele", noMatches: "Noch keine Spiele eingetragen",
    attrs: "Aktuelle Attribute", noAttrs: "Noch keine Attribut-Daten",
    objectives: "Aktive Ziele", noObjectives: "Keine Ziele gesetzt",
    overall: "Overall", form: "Form", winRate: "Siegquote",
    age: "J.", vs: "vs", min: "Min",
    pace: "Tempo", shooting: "Schuss", passing: "Passen",
    dribbling: "Dribbling", defending: "Verteidigung", physical: "Physis",
    pending: "Offen", achieved: "Erreicht", failed: "Fehlgeschlagen",
    noClub: "Kein Verein", career: "Karriere",
  },
  es: {
    matches: "Partidos", goals: "Goles", assists: "Asistencias", avgRating: "Promedio",
    wins: "Victorias", draws: "Empates", losses: "Derrotas",
    recent: "Últimos Partidos", noMatches: "Aún no hay partidos registrados",
    attrs: "Atributos Actuales", noAttrs: "Sin datos de atributos",
    objectives: "Objetivos Activos", noObjectives: "Sin objetivos",
    overall: "Overall", form: "Forma", winRate: "Eficiencia",
    age: "años", vs: "vs", min: "min",
    pace: "Ritmo", shooting: "Tiro", passing: "Pase",
    dribbling: "Regate", defending: "Defensa", physical: "Físico",
    pending: "Pendiente", achieved: "Logrado", failed: "Fallado",
    noClub: "Sin club", career: "Carrera",
  },
};

function ratingColor(r: number) {
  if (r >= 8) return "#00e676";
  if (r >= 7) return "#86efac";
  if (r >= 6) return "#fbbf24";
  return "#f87171";
}

function resultColor(r: string) {
  if (r === "vitoria") return "#00e676";
  if (r === "derrota") return "#f87171";
  return "#fbbf24";
}

function resultLetter(r: string, lang: Lang) {
  const map: Record<string, Record<Lang, string>> = {
    vitoria: { pt: "V", en: "W", de: "S", es: "V" },
    derrota: { pt: "D", en: "L", de: "N", es: "D" },
    empate:  { pt: "E", en: "D", de: "U", es: "E" },
  };
  return map[r]?.[lang] ?? "?";
}

function RatingRing({ value, size = 80 }: { value: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(99, Math.max(0, value)) / 99;
  const color = value >= 80 ? G : value >= 65 ? "#fbbf24" : "rgba(255,255,255,0.5)";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={6} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={color} strokeWidth={6}
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.8s ease" }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color, fontWeight: 900, fontSize: size * 0.28, lineHeight: 1 }}>{value}</span>
      </div>
    </div>
  );
}

function BigStatCard({ value, label, icon, accent = false }: { value: string | number; label: string; icon: React.ReactNode; accent?: boolean }) {
  return (
    <div
      className="flex-1"
      style={{
        minWidth: 0,
        padding: "16px 14px",
        borderRadius: 14,
        background: accent ? `rgba(${G_RGB},0.07)` : "rgba(255,255,255,0.03)",
        border: `1px solid ${accent ? `rgba(${G_RGB},0.2)` : "rgba(255,255,255,0.07)"}`,
        display: "flex", flexDirection: "column", gap: 6,
      }}
    >
      <div style={{ color: accent ? `rgba(${G_RGB},0.7)` : "rgba(255,255,255,0.3)", display: "flex" }}>{icon}</div>
      <p style={{ color: accent ? G : "white", fontWeight: 900, fontSize: 28, lineHeight: 1 }}>{value}</p>
      <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
    </div>
  );
}

function AttrRow({ label, value, max = 99 }: { label: string; value: number; max?: number }) {
  const pct = (Math.min(max, Math.max(0, value)) / max) * 100;
  const color = value >= 80 ? G : value >= 65 ? "#fbbf24" : value >= 50 ? "rgba(255,255,255,0.5)" : "#f87171";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, width: 80, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.7s cubic-bezier(.4,0,.2,1)" }} />
      </div>
      <span style={{ color, fontSize: 13, fontWeight: 800, width: 26, textAlign: "right" }}>{value || "—"}</span>
    </div>
  );
}

function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>{title}</p>
      {count !== undefined && count > 0 && (
        <span style={{ background: `rgba(${G_RGB},0.15)`, color: G, fontSize: 10, fontWeight: 700, borderRadius: 10, padding: "1px 6px" }}>{count}</span>
      )}
    </div>
  );
}

export function PlayerCareerProfile({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [attrs, setAttrs] = useState<PlayerAttributeSnapshot[]>([]);
  const [objectives, setObjectives] = useState<PlayerAgentObjective[]>([]);

  useEffect(() => {
    const h = authHeader();
    Promise.all([
      fetch(`/api/player/${careerId}/matches`, { headers: h })
        .then(r => r.ok ? r.json() as Promise<{ matches: PlayerMatch[] }> : { matches: [] })
        .then(d => d.matches),
      fetch(`/api/player/${careerId}/attributes`, { headers: h })
        .then(r => r.ok ? r.json() as Promise<{ snapshots: PlayerAttributeSnapshot[] }> : { snapshots: [] })
        .then(d => d.snapshots),
      fetch(`/api/player/${careerId}/objectives`, { headers: h })
        .then(r => r.ok ? r.json() as Promise<{ objectives: PlayerAgentObjective[] }> : { objectives: [] })
        .then(d => d.objectives),
    ]).then(([m, a, o]) => {
      setMatches(m);
      setAttrs(a);
      setObjectives(o);
    }).catch(() => {});
  }, [careerId]);

  const stats = useMemo(() => {
    const total = matches.length;
    const wins = matches.filter(m => m.result === "vitoria").length;
    const draws = matches.filter(m => m.result === "empate").length;
    const losses = matches.filter(m => m.result === "derrota").length;
    const goals = matches.reduce((s, m) => s + m.goals, 0);
    const assists = matches.reduce((s, m) => s + m.assists, 0);
    const rated = matches.filter(m => parseFloat(m.rating) > 0);
    const avgRating = rated.length > 0
      ? (rated.reduce((s, m) => s + parseFloat(m.rating), 0) / rated.length).toFixed(1)
      : "—";
    const winRatePct = total > 0 ? Math.round((wins / total) * 100) : 0;
    return { total, wins, draws, losses, goals, assists, avgRating, winRatePct };
  }, [matches]);

  const latestAttrs = attrs.length > 0 ? attrs[attrs.length - 1] : null;
  const recentMatches = [...matches].sort((a, b) => b.id - a.id).slice(0, 5);
  const form5 = recentMatches.slice(0, 5).reverse();
  const activeObjectives = objectives.filter(o => o.status === "pending");
  const age = career?.birthYear ? new Date().getFullYear() - career.birthYear : null;
  const avgRatingNum = parseFloat(stats.avgRating);

  return (
    <div style={{ padding: "20px 20px 40px", maxWidth: 900, margin: "0 auto" }}>

      {/* ── HERO ── */}
      <div
        style={{
          borderRadius: 20, marginBottom: 20, overflow: "hidden", position: "relative",
          background: "rgba(255,255,255,0.02)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        {/* gradient glow */}
        <div style={{
          position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.12,
          backgroundImage: `radial-gradient(circle at 80% 50%, ${G} 0%, transparent 60%)`,
        }} />

        <div style={{ padding: "24px 24px 20px", position: "relative", zIndex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>

            {/* OVR ring */}
            {latestAttrs ? (
              <RatingRing value={latestAttrs.overall} size={88} />
            ) : (
              <div style={{
                width: 88, height: 88, borderRadius: "50%",
                border: "6px solid rgba(255,255,255,0.07)",
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <span style={{ color: "rgba(255,255,255,0.2)", fontWeight: 900, fontSize: 22 }}>?</span>
              </div>
            )}

            {/* Player info */}
            <div style={{ flex: 1, minWidth: 160 }}>
              <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 4 }}>
                {t.career}
              </p>
              <h2 style={{ color: "white", fontWeight: 900, fontSize: 26, lineHeight: 1.1, marginBottom: 8 }}>
                {career?.playerName ?? "—"}
              </h2>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {career?.position && (
                  <span style={{ background: `rgba(${G_RGB},0.12)`, color: G, fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, border: `1px solid rgba(${G_RGB},0.25)` }}>
                    {career.position}
                  </span>
                )}
                {career?.nationality && (
                  <span style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid rgba(255,255,255,0.1)" }}>
                    {career.nationality}
                  </span>
                )}
                {age && (
                  <span style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid rgba(255,255,255,0.07)" }}>
                    {age} {t.age}
                  </span>
                )}
              </div>
            </div>

            {/* Form pills */}
            {form5.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.form}</p>
                <div style={{ display: "flex", gap: 5 }}>
                  {form5.map((m, i) => (
                    <div
                      key={i}
                      title={`vs ${m.opponentName} ${m.myGoals}-${m.opponentGoals}`}
                      style={{
                        width: 28, height: 28, borderRadius: 8,
                        background: resultColor(m.result) + "22",
                        border: `1.5px solid ${resultColor(m.result)}55`,
                        color: resultColor(m.result),
                        fontWeight: 900, fontSize: 11,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      {resultLetter(m.result, lang)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Win rate bar */}
          {stats.total > 0 && (
            <div style={{ marginTop: 20, paddingTop: 18, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600 }}>{t.winRate}</span>
                <span style={{ color: G, fontSize: 12, fontWeight: 800 }}>{stats.winRatePct}%</span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden", display: "flex" }}>
                <div style={{ width: `${stats.winRatePct}%`, background: G, transition: "width 0.8s ease", borderRadius: "3px 0 0 3px" }} />
                <div style={{ width: `${Math.round((stats.draws / stats.total) * 100)}%`, background: "#fbbf24" }} />
              </div>
              <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
                {[
                  { label: t.wins,   val: stats.wins,   color: G },
                  { label: t.draws,  val: stats.draws,  color: "#fbbf24" },
                  { label: t.losses, val: stats.losses, color: "#f87171" },
                ].map(({ label, val, color }) => (
                  <div key={label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <div style={{ width: 7, height: 7, borderRadius: 2, background: color }} />
                    <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 11 }}>{val} {label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── KEY STATS ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10, marginBottom: 20 }}>
        <BigStatCard
          value={stats.total}
          label={t.matches}
          icon={<svg style={{ width: 16, height: 16 }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 3c0 0 2.5 4 2.5 9s-2.5 9-2.5 9M3 12h18" /></svg>}
        />
        <BigStatCard
          value={stats.goals}
          label={t.goals}
          accent
          icon={<svg style={{ width: 16, height: 16 }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 12l9-9 9 9M5 10v9a1 1 0 001 1h4v-5h4v5h4a1 1 0 001-1v-9" /></svg>}
        />
        <BigStatCard
          value={stats.assists}
          label={t.assists}
          icon={<svg style={{ width: 16, height: 16 }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 11.5V14m0-2.5v-6a1.5 1.5 0 113 0m-3 6a1.5 1.5 0 00-3 0v2a7.5 7.5 0 0015 0v-5a1.5 1.5 0 00-3 0m-6-3V11m0-5.5v-1a1.5 1.5 0 013 0v1m0 0V11m0-5.5a1.5 1.5 0 013 0v3m0 0V11" /></svg>}
        />
        <BigStatCard
          value={stats.avgRating}
          label={t.avgRating}
          icon={<svg style={{ width: 16, height: 16 }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>}
        />
      </div>

      {/* ── RECENT MATCHES ── */}
      <div
        style={{
          borderRadius: 18, padding: "20px", marginBottom: 20,
          background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)",
        }}
      >
        <SectionHeader title={t.recent} count={recentMatches.length} />

        {recentMatches.length === 0 ? (
          <div style={{ textAlign: "center", padding: "28px 0" }}>
            <div style={{ fontSize: 36, marginBottom: 10 }}>⚽</div>
            <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>{t.noMatches}</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {recentMatches.map((m) => {
              const rNum = parseFloat(m.rating);
              const rColor = !isNaN(rNum) && rNum > 0 ? ratingColor(rNum) : "rgba(255,255,255,0.3)";
              const rc = resultColor(m.result);
              return (
                <div
                  key={m.id}
                  style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "12px 14px", borderRadius: 12,
                    background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                    transition: "background 0.2s",
                  }}
                >
                  {/* Result badge */}
                  <div style={{
                    width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                    background: rc + "1a", border: `1.5px solid ${rc}44`,
                    color: rc, fontWeight: 900, fontSize: 12,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {resultLetter(m.result, lang)}
                  </div>

                  {/* Score */}
                  <div style={{ flexShrink: 0 }}>
                    <p style={{ color: "white", fontWeight: 800, fontSize: 15, lineHeight: 1 }}>
                      {m.myGoals}–{m.opponentGoals}
                    </p>
                  </div>

                  {/* Opponent + competition */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                      {t.vs} {m.opponentName}
                    </p>
                    <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, marginTop: 2, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                      {[m.competition, m.date].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  {/* Player contributions */}
                  <div style={{ display: "flex", gap: 10, flexShrink: 0 }}>
                    {m.goals > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                        <span style={{ fontSize: 11 }}>⚽</span>
                        <span style={{ color: G, fontSize: 12, fontWeight: 800 }}>{m.goals}</span>
                      </div>
                    )}
                    {m.assists > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                        <span style={{ fontSize: 11 }}>🎯</span>
                        <span style={{ color: "#86efac", fontSize: 12, fontWeight: 800 }}>{m.assists}</span>
                      </div>
                    )}
                    {m.minutesPlayed > 0 && (
                      <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{m.minutesPlayed}{t.min}</span>
                    )}
                  </div>

                  {/* Rating */}
                  <div
                    style={{
                      width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                      background: rColor + "18", border: `1.5px solid ${rColor}44`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >
                    <span style={{ color: rColor, fontWeight: 900, fontSize: 13 }}>
                      {!isNaN(rNum) && rNum > 0 ? rNum.toFixed(1) : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── BOTTOM GRID: Attrs + Objectives ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>

        {/* Attributes */}
        <div style={{ borderRadius: 18, padding: "20px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}>
          <SectionHeader title={t.attrs} />
          {latestAttrs ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <AttrRow label={t.pace}      value={latestAttrs.pace} />
              <AttrRow label={t.shooting}  value={latestAttrs.shooting} />
              <AttrRow label={t.passing}   value={latestAttrs.passing} />
              <AttrRow label={t.dribbling} value={latestAttrs.dribbling} />
              <AttrRow label={t.defending} value={latestAttrs.defending} />
              <AttrRow label={t.physical}  value={latestAttrs.physical} />
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "24px 0" }}>
              <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12 }}>{t.noAttrs}</p>
            </div>
          )}
        </div>

        {/* Objectives */}
        <div style={{ borderRadius: 18, padding: "20px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}>
          <SectionHeader title={t.objectives} count={activeObjectives.length} />
          {activeObjectives.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 0" }}>
              <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12 }}>{t.noObjectives}</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {activeObjectives.slice(0, 6).map((obj) => (
                <div
                  key={obj.id}
                  style={{
                    padding: "10px 12px", borderRadius: 10,
                    background: `rgba(${G_RGB},0.05)`,
                    border: `1px solid rgba(${G_RGB},0.15)`,
                    display: "flex", alignItems: "flex-start", gap: 10,
                  }}
                >
                  <div style={{
                    width: 16, height: 16, borderRadius: 4, marginTop: 1, flexShrink: 0,
                    border: `1.5px solid rgba(${G_RGB},0.4)`,
                    background: `rgba(${G_RGB},0.1)`,
                  }} />
                  <div style={{ minWidth: 0 }}>
                    <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: 600, lineHeight: 1.3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const }}>
                      {obj.title}
                    </p>
                    {(obj.targetClub || obj.deadline) && (
                      <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, marginTop: 3 }}>
                        {[obj.targetClub, obj.deadline].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {activeObjectives.length > 6 && (
                <p style={{ color: `rgba(${G_RGB},0.5)`, fontSize: 11, textAlign: "center", marginTop: 4 }}>
                  +{activeObjectives.length - 6} {lang === "pt" ? "mais" : lang === "es" ? "más" : lang === "de" ? "weitere" : "more"}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
