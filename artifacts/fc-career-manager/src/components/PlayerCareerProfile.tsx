import React, { useState, useEffect, useMemo } from "react";
import { countryNameFromStored } from "@/lib/countryList";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerCareer, PlayerMatch, PlayerAttributeSnapshot, PlayerAgentObjective } from "@/types/player";
import { proxyImageUrl } from "@/lib/proxyImage";
import { parseAttributes, computeOverall, hasAttributes, ATTR_BASE, ATTR_CATEGORIES } from "@/lib/playerAttributesSchema";
import { PlayerMatchDetail } from "./PlayerMatchDetail";
import { PlayerProfileEditModal } from "./PlayerProfileEditModal";
import type { Lang } from "@/lib/i18n";
import { isAppearance } from "@/lib/playerAppearance";

// The 6 FC-style face stats are the average of each attribute category. Source
// of truth is career.attributesDetail (what the Craque → Atributos tab saves),
// so the OVR and bars here match that tab even before any DB snapshot exists.
function faceStatsFromDetail(json: string | undefined): { pace: number; shooting: number; passing: number; dribbling: number; defending: number; physical: number } {
  const v = parseAttributes(json);
  const catAvg = (id: string) => {
    const cat = ATTR_CATEGORIES.find((c) => c.id === id);
    if (!cat) return 0;
    const nums = cat.attrs.map((a) => v[a.key] ?? ATTR_BASE);
    return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
  };
  return {
    pace: catAvg("ritmo"), shooting: catAvg("finalizacao"), passing: catAvg("passe"),
    dribbling: catAvg("conducao"), defending: catAvg("defesa"), physical: catAvg("fisico"),
  };
}

const G = "#00e676";
const G_RGB = "0,230,118";


interface Props {
  careerId: number;
  career: PlayerCareer | null;
  lang: Lang;
  teamContext?: "club" | "national";
  onCareerUpdated?: () => void;
  onManageNationalTeam?: () => void;
}

const T = {
  pt: {
    matches: "Partidas", goals: "Gols", assists: "Assistências", avgRating: "Nota Média",
    wins: "Vitórias", draws: "Empates", losses: "Derrotas",
    recent: "Últimas Partidas", noMatches: "Nenhuma partida registrada ainda",
    attrs: "Atributos Atuais", noAttrs: "Nenhum snapshot de atributos ainda",
    objectives: "Objetivos Ativos", noObjectives: "Nenhum objetivo cadastrado",
    overall: "Overall", form: "Forma", winRate: "Aproveitamento",
    age: "anos", vs: "vs", min: "min", career: "Carreira", season: "Temporada", editProfile: "Editar perfil",
    pace: "Velocidade", shooting: "Finalização", passing: "Passe",
    dribbling: "Drible", defending: "Defesa", physical: "Físico",
  },
  en: {
    matches: "Matches", goals: "Goals", assists: "Assists", avgRating: "Avg Rating",
    wins: "Wins", draws: "Draws", losses: "Losses",
    recent: "Recent Matches", noMatches: "No matches registered yet",
    attrs: "Current Attributes", noAttrs: "No attribute snapshot yet",
    objectives: "Active Objectives", noObjectives: "No objectives set",
    overall: "Overall", form: "Form", winRate: "Win Rate",
    age: "y.o.", vs: "vs", min: "min", career: "Career", season: "Season", editProfile: "Edit profile",
    pace: "Pace", shooting: "Shooting", passing: "Passing",
    dribbling: "Dribbling", defending: "Defending", physical: "Physical",
  },
  de: {
    matches: "Spiele", goals: "Tore", assists: "Vorlagen", avgRating: "Ø Note",
    wins: "Siege", draws: "Unent.", losses: "Niederlagen",
    recent: "Letzte Spiele", noMatches: "Noch keine Spiele eingetragen",
    attrs: "Aktuelle Attribute", noAttrs: "Noch keine Attribut-Daten",
    objectives: "Aktive Ziele", noObjectives: "Keine Ziele gesetzt",
    overall: "Overall", form: "Form", winRate: "Siegquote",
    age: "J.", vs: "vs", min: "Min", career: "Karriere", season: "Saison", editProfile: "Profil bearbeiten",
    pace: "Tempo", shooting: "Schuss", passing: "Passen",
    dribbling: "Dribbling", defending: "Verteidigung", physical: "Physis",
  },
  es: {
    matches: "Partidos", goals: "Goles", assists: "Asistencias", avgRating: "Promedio",
    wins: "Victorias", draws: "Empates", losses: "Derrotas",
    recent: "Últimos Partidos", noMatches: "Aún no hay partidos registrados",
    attrs: "Atributos Actuales", noAttrs: "Sin datos de atributos",
    objectives: "Objetivos Activos", noObjectives: "Sin objetivos",
    overall: "Overall", form: "Forma", winRate: "Eficiencia",
    age: "años", vs: "vs", min: "min", career: "Carrera", season: "Temporada", editProfile: "Editar perfil",
    pace: "Ritmo", shooting: "Tiro", passing: "Pase",
    dribbling: "Regate", defending: "Defensa", physical: "Físico",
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

function OvrRing({ value, size = 96 }: { value: number; size?: number }) {
  const r = (size - 10) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(99, Math.max(0, value)) / 99;
  const color = value >= 80 ? G : value >= 65 ? "#fbbf24" : "rgba(255,255,255,0.5)";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={8} />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={8}
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round" style={{ transition: "stroke-dashoffset 0.8s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0 }}>
        <span style={{ color, fontWeight: 900, fontSize: size * 0.28, lineHeight: 1 }}>{value}</span>
        <span style={{ color: "rgba(255,255,255,0.3)", fontSize: size * 0.1, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>OVR</span>
      </div>
    </div>
  );
}

function StatBox({ value, label, accent = false, sub, isMobile = false }: { value: string | number; label: string; accent?: boolean; sub?: string; isMobile?: boolean }) {
  return (
    <div style={{
      padding: isMobile ? "13px 14px" : "16px 18px", borderRadius: 14,
      background: accent ? `rgba(${G_RGB},0.07)` : "rgba(255,255,255,0.03)",
      border: `1px solid ${accent ? `rgba(${G_RGB},0.2)` : "rgba(255,255,255,0.07)"}`,
      display: "flex", flexDirection: "column", gap: 4,
    }}>
      <p style={{ color: accent ? G : "white", fontWeight: 900, fontSize: isMobile ? 26 : 32, lineHeight: 1 }}>{value}</p>
      <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
      {sub && <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>{sub}</p>}
    </div>
  );
}

function AttrBar({ label, value }: { label: string; value: number }) {
  const pct = (Math.min(99, Math.max(0, value)) / 99) * 100;
  const color = value >= 80 ? G : value >= 65 ? "#fbbf24" : value >= 50 ? "rgba(255,255,255,0.45)" : "#f87171";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, width: 80, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.7s cubic-bezier(.4,0,.2,1)" }} />
      </div>
      <span style={{ color, fontSize: 13, fontWeight: 800, width: 26, textAlign: "right" }}>{value || "—"}</span>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 14 }}>
      {children}
    </p>
  );
}

function Crest({ src, name, size = 26 }: { src?: string; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {!err ? (
        <img src={proxyImageUrl(src!)} alt={name} style={{ width: size, height: size, objectFit: "contain" }} onError={() => setErr(true)} />
      ) : (
        <div style={{ width: size, height: size, borderRadius: 7, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.5 }}>⚽</div>
      )}
    </div>
  );
}

function useIsMobile(breakpoint = 900) {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < breakpoint);
  useEffect(() => {
    const h = () => setIsMobile(window.innerWidth < breakpoint);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, [breakpoint]);
  return isMobile;
}

export function PlayerCareerProfile({ careerId, career, lang, teamContext = "club", onCareerUpdated, onManageNationalTeam }: Props) {
  const t = T[lang] ?? T.pt;
  const isMobile = useIsMobile();
  const [allMatches, setAllMatches] = useState<PlayerMatch[]>([]);
  const [attrs, setAttrs] = useState<PlayerAttributeSnapshot[]>([]);
  const [objectives, setObjectives] = useState<PlayerAgentObjective[]>([]);
  // Default to the current season (resets each new season, like the manager).
  // "Carreira" shows all-time totals.
  const [scope, setScope] = useState<"season" | "career">("season");
  const [viewing, setViewing] = useState<PlayerMatch | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    Promise.all([
      playerRawFetch(`/api/player/${careerId}/matches`)
        .then(r => r.ok ? r.json() as Promise<{ matches: PlayerMatch[] }> : { matches: [] }).then(d => d.matches),
      playerRawFetch(`/api/player/${careerId}/attributes`)
        .then(r => r.ok ? r.json() as Promise<{ snapshots: PlayerAttributeSnapshot[] }> : { snapshots: [] }).then(d => d.snapshots),
      playerRawFetch(`/api/player/${careerId}/objectives`)
        .then(r => r.ok ? r.json() as Promise<{ objectives: PlayerAgentObjective[] }> : { objectives: [] }).then(d => d.objectives),
    ]).then(([m, a, o]) => { setAllMatches(m); setAttrs(a); setObjectives(o); }).catch(() => {});
  }, [careerId]);

  const seasonLabel = career?.currentSeason ?? "";
  // Scope to the active context first (club vs national) so their stats separate.
  const ctxMatches = useMemo(() => allMatches.filter(m => (m.teamContext ?? "club") === teamContext), [allMatches, teamContext]);
  // Only matches you featured in count toward your record — a fixture logged
  // while injured or suspended is the club's, not an appearance of yours.
  const matches = useMemo(
    () => (scope === "season" && seasonLabel
      ? ctxMatches.filter(m => (!m.seasonYear || m.seasonYear === seasonLabel) && isAppearance(m))
      : ctxMatches.filter(isAppearance)),
    [ctxMatches, scope, seasonLabel],
  );

  const stats = useMemo(() => {
    const total = matches.length;
    const wins  = matches.filter(m => m.result === "vitoria").length;
    const draws = matches.filter(m => m.result === "empate").length;
    const losses = matches.filter(m => m.result === "derrota").length;
    const goals   = matches.reduce((s, m) => s + m.goals, 0);
    const assists = matches.reduce((s, m) => s + m.assists, 0);
    const rated = matches.filter(m => parseFloat(m.rating) > 0);
    const avgRating = rated.length > 0
      ? (rated.reduce((s, m) => s + parseFloat(m.rating), 0) / rated.length).toFixed(1) : "—";
    const winPct = total > 0 ? Math.round((wins / total) * 100) : 0;
    const drawPct = total > 0 ? Math.round((draws / total) * 100) : 0;
    return { total, wins, draws, losses, goals, assists, avgRating, winPct, drawPct };
  }, [matches]);

  const snapshotAttrs = attrs.length > 0 ? attrs[attrs.length - 1] : null;
  // Prefer the Craque → Atributos values (career.attributesDetail); fall back to
  // a DB snapshot for older careers that only have one.
  const hasDetail = hasAttributes(career?.attributesDetail);
  const faceStats = hasDetail ? faceStatsFromDetail(career?.attributesDetail) : null;
  const ovrValue = hasDetail ? computeOverall(career?.attributesDetail) : (snapshotAttrs?.overall ?? null);
  const attrBars = faceStats ?? (snapshotAttrs ? {
    pace: snapshotAttrs.pace, shooting: snapshotAttrs.shooting, passing: snapshotAttrs.passing,
    dribbling: snapshotAttrs.dribbling, defending: snapshotAttrs.defending, physical: snapshotAttrs.physical,
  } : null);
  const recentMatches = [...matches].sort((a, b) => b.id - a.id).slice(0, 8);
  const form5 = [...matches].sort((a, b) => b.id - a.id).slice(0, 5).reverse();
  const activeObjectives = objectives.filter(o => o.status === "pending");
  const age = career?.birthYear ? new Date().getFullYear() - career.birthYear : null;

  return (
    <div style={{ padding: isMobile ? "14px 14px 32px" : "20px 24px 40px", height: "100%", boxSizing: "border-box" }}>

      {/* National-team context banner */}
      {teamContext === "national" && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16, padding: "12px 16px", borderRadius: 16, background: "linear-gradient(135deg, rgba(56,189,248,0.12), rgba(56,189,248,0.03))", border: "1px solid rgba(56,189,248,0.28)" }}>
          {career?.nationalTeamLogo ? <img src={proxyImageUrl(career.nationalTeamLogo)} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} /> : <span style={{ fontSize: 28 }}>🏳️</span>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: "#38bdf8", fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {lang === "pt" ? "Seleção" : lang === "es" ? "Selección" : lang === "de" ? "Nationalteam" : "National team"}
            </div>
            <div style={{ color: "white", fontWeight: 900, fontSize: 17, letterSpacing: "-0.01em" }}>{career?.nationalTeamName || "—"}</div>
          </div>
          {onManageNationalTeam && (
            <button onClick={onManageNationalTeam} style={{ padding: "7px 12px", borderRadius: 10, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.3)", color: "#38bdf8", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {lang === "pt" ? "Gerenciar" : lang === "es" ? "Gestionar" : lang === "de" ? "Verwalten" : "Manage"}
            </button>
          )}
        </div>
      )}

      {/* ══ TOP: HERO (full width) ══ */}
      <div style={{
        borderRadius: 20, marginBottom: 18, overflow: "hidden", position: "relative",
        background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.08)",
      }}>
        <div style={{
          position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.1,
          backgroundImage: `radial-gradient(circle at 90% 50%, ${G} 0%, transparent 60%)`,
        }} />

        {/* Minimal edit (pencil) — name, photo, country, position, age. */}
        {career && (
          <button
            onClick={() => setEditing(true)}
            title={t.editProfile ?? "Editar perfil"}
            style={{
              position: "absolute", top: 12, right: 12, zIndex: 2,
              width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
              color: "rgba(255,255,255,0.5)", cursor: "pointer", transition: "color 0.15s, background 0.15s",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = G; e.currentTarget.style.background = `rgba(${G_RGB},0.1)`; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "rgba(255,255,255,0.5)"; e.currentTarget.style.background = "rgba(255,255,255,0.05)"; }}
          >
            <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
        )}

        <div style={{ padding: isMobile ? "18px 18px" : "22px 28px", position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: isMobile ? 16 : 28, flexWrap: "wrap" }}>

          {/* OVR ring */}
          {ovrValue != null ? (
            <OvrRing value={ovrValue} size={96} />
          ) : (
            <div style={{
              width: 96, height: 96, borderRadius: "50%", flexShrink: 0,
              border: "8px solid rgba(255,255,255,0.07)",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            }}>
              <span style={{ color: "rgba(255,255,255,0.15)", fontWeight: 900, fontSize: 22 }}>?</span>
              <span style={{ color: "rgba(255,255,255,0.1)", fontSize: 9, fontWeight: 700, letterSpacing: "0.05em" }}>OVR</span>
            </div>
          )}

          {/* Name + badges */}
          <div style={{ flex: 1, minWidth: isMobile ? 140 : 200 }}>
            <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>{t.career}</p>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: isMobile ? 24 : 30, lineHeight: 1, marginBottom: 12 }}>{career?.playerName ?? "—"}</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {career?.position && (
                <span style={{ background: `rgba(${G_RGB},0.12)`, color: G, fontSize: 12, fontWeight: 700, padding: "4px 12px", borderRadius: 20, border: `1px solid rgba(${G_RGB},0.25)` }}>
                  {career.position}
                </span>
              )}
              {career?.nationality && (
                <span style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: 600, padding: "4px 12px", borderRadius: 20, border: "1px solid rgba(255,255,255,0.1)" }}>
                  {countryNameFromStored(career.nationality, lang)}
                </span>
              )}
              {age && (
                <span style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 600, padding: "4px 12px", borderRadius: 20, border: "1px solid rgba(255,255,255,0.07)" }}>
                  {age} {t.age}
                </span>
              )}
            </div>
          </div>

          {/* Form + win rate */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 220 }}>
            {/* Form pills */}
            <div>
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>{t.form}</p>
              <div style={{ display: "flex", gap: 5 }}>
                {form5.length === 0
                  ? [0,1,2,3,4].map(i => (
                      <div key={i} style={{ width: 30, height: 30, borderRadius: 8, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }} />
                    ))
                  : form5.map((m, i) => {
                      const c = resultColor(m.result);
                      return (
                        <div key={i} title={`vs ${m.opponentName} ${m.myGoals}-${m.opponentGoals}`}
                          style={{ width: 30, height: 30, borderRadius: 8, background: c + "1a", border: `1.5px solid ${c}55`, color: c, fontWeight: 900, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {resultLetter(m.result, lang)}
                        </div>
                      );
                    })
                }
              </div>
            </div>
            {/* Win rate bar */}
            {stats.total > 0 && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 600 }}>{t.winRate}</span>
                  <span style={{ color: G, fontSize: 11, fontWeight: 800 }}>{stats.winPct}%</span>
                </div>
                <div style={{ height: 5, borderRadius: 3, background: "rgba(255,255,255,0.06)", overflow: "hidden", display: "flex" }}>
                  <div style={{ width: `${stats.winPct}%`, background: G, transition: "width 0.8s ease" }} />
                  <div style={{ width: `${stats.drawPct}%`, background: "#fbbf24" }} />
                </div>
                <div style={{ display: "flex", gap: 12, marginTop: 5 }}>
                  {[{ l: t.wins, v: stats.wins, c: G }, { l: t.draws, v: stats.draws, c: "#fbbf24" }, { l: t.losses, v: stats.losses, c: "#f87171" }].map(({ l, v, c }) => (
                    <div key={l} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <div style={{ width: 6, height: 6, borderRadius: 2, background: c }} />
                      <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 10 }}>{v} {l}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ══ Season / Career scope toggle ══ */}
      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        {([
          { id: "season" as const, label: seasonLabel ? `${t.season} ${seasonLabel}` : t.season },
          { id: "career" as const, label: t.career },
        ]).map(({ id, label }) => {
          const active = scope === id;
          return (
            <button key={id} onClick={() => setScope(id)} style={{ padding: "6px 14px", borderRadius: 9, fontSize: 11, fontWeight: 700, cursor: "pointer", background: active ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.03)", border: `1px solid ${active ? `rgba(${G_RGB},0.3)` : "rgba(255,255,255,0.07)"}`, color: active ? G : "rgba(255,255,255,0.4)" }}>
              {label}
            </button>
          );
        })}
      </div>

      {/* ══ STATS ROW (4 cols desktop, 2×2 mobile) ══ */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))", gap: isMobile ? 10 : 12, marginBottom: 18 }}>
        <StatBox value={stats.total}      label={t.matches}    isMobile={isMobile} />
        <StatBox value={stats.goals}      label={t.goals}      accent isMobile={isMobile} />
        <StatBox value={stats.assists}    label={t.assists}    isMobile={isMobile} />
        <StatBox value={stats.avgRating}  label={t.avgRating}  isMobile={isMobile} />
      </div>

      {/* ══ MAIN GRID: left=matches, right=attrs+objectives (stacks on mobile) ══ */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 1fr) 360px", gap: 14, alignItems: "start" }}>

        {/* ── LEFT: Recent Matches ── */}
        <div style={{ borderRadius: 18, padding: "20px 22px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", minWidth: 0, overflow: "hidden" }}>
          <Label>{t.recent}{recentMatches.length > 0 ? ` (${recentMatches.length})` : ""}</Label>
          {recentMatches.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 0" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>⚽</div>
              <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 13 }}>{t.noMatches}</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recentMatches.map((m) => {
                const rNum = parseFloat(m.rating);
                const rColor = !isNaN(rNum) && rNum > 0 ? ratingColor(rNum) : "rgba(255,255,255,0.25)";
                const rc = resultColor(m.result);
                return (
                  <div key={m.id} onClick={() => setViewing(m)} style={{
                    display: "flex", alignItems: "center", gap: isMobile ? 8 : 12,
                    padding: isMobile ? "13px 12px" : "13px 16px", borderRadius: 12, cursor: "pointer",
                    minWidth: 0,
                    background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)",
                  }}>
                    {/* Result */}
                    <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: rc + "1a", border: `1.5px solid ${rc}44`, color: rc, fontWeight: 900, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {resultLetter(m.result, lang)}
                    </div>

                    {/* Match: crests follow the venue — home club on the left,
                        away club on the right (the player's club swaps sides). */}
                    {(() => {
                      const isHome = m.location !== "fora";
                      const left = isHome
                        ? { crest: m.clubLogo, name: m.clubName, score: m.myGoals }
                        : { crest: m.opponentLogo, name: m.opponentName, score: m.opponentGoals };
                      const right = isHome
                        ? { crest: m.opponentLogo, name: m.opponentName, score: m.opponentGoals }
                        : { crest: m.clubLogo, name: m.clubName, score: m.myGoals };
                      return (
                        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}>
                          {/* Scoreboard: crest – score – crest */}
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                            <Crest src={left.crest} name={left.name} size={isMobile ? 20 : 26} />
                            <span style={{ color: "white", fontWeight: 800, fontSize: 16, lineHeight: 1, whiteSpace: "nowrap" }}>
                              {left.score}<span style={{ color: "rgba(255,255,255,0.3)", margin: "0 2px" }}>–</span>{right.score}
                            </span>
                            <Crest src={right.crest} name={right.name} size={isMobile ? 20 : 26} />
                          </div>
                          {/* Fixture text */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                              <span style={{ color: "rgba(255,255,255,0.4)" }}>{left.name || "?"}</span>
                              <span style={{ color: "rgba(255,255,255,0.25)", margin: "0 5px" }}>{t.vs}</span>
                              <span>{right.name || "?"}</span>
                            </p>
                            <p style={{ color: "rgba(255,255,255,0.28)", fontSize: 10, marginTop: 2, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                              {[m.competition, m.date].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Player contributions */}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                      {m.goals > 0 && (
                        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <span style={{ fontSize: 12 }}>⚽</span>
                          <span style={{ color: G, fontSize: 13, fontWeight: 800 }}>{m.goals}</span>
                        </div>
                      )}
                      {m.assists > 0 && (
                        <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <span style={{ fontSize: 12 }}>🎯</span>
                          <span style={{ color: "#86efac", fontSize: 13, fontWeight: 800 }}>{m.assists}</span>
                        </div>
                      )}
                      {!isMobile && m.minutesPlayed > 0 && (
                        <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>{m.minutesPlayed}{t.min}</span>
                      )}
                    </div>

                    {/* Rating badge */}
                    <div style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0, background: rColor + "18", border: `1.5px solid ${rColor}44`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <span style={{ color: rColor, fontWeight: 900, fontSize: 14 }}>
                        {!isNaN(rNum) && rNum > 0 ? rNum.toFixed(1) : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── RIGHT COLUMN ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>

          {/* Attributes */}
          <div style={{ borderRadius: 18, padding: "20px 22px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <Label>{t.attrs}</Label>
            {attrBars ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                <AttrBar label={t.pace}      value={attrBars.pace} />
                <AttrBar label={t.shooting}  value={attrBars.shooting} />
                <AttrBar label={t.passing}   value={attrBars.passing} />
                <AttrBar label={t.dribbling} value={attrBars.dribbling} />
                <AttrBar label={t.defending} value={attrBars.defending} />
                <AttrBar label={t.physical}  value={attrBars.physical} />
              </div>
            ) : (
              <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12, textAlign: "center", padding: "20px 0" }}>{t.noAttrs}</p>
            )}
          </div>

          {/* Objectives */}
          <div style={{ borderRadius: 18, padding: "20px 22px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>{t.objectives}</p>
              {activeObjectives.length > 0 && (
                <span style={{ background: `rgba(${G_RGB},0.15)`, color: G, fontSize: 10, fontWeight: 700, borderRadius: 10, padding: "1px 7px" }}>{activeObjectives.length}</span>
              )}
            </div>
            {activeObjectives.length === 0 ? (
              <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12, textAlign: "center", padding: "20px 0" }}>{t.noObjectives}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activeObjectives.slice(0, 5).map((obj) => (
                  <div key={obj.id} style={{
                    padding: "11px 14px", borderRadius: 10,
                    background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.15)`,
                    display: "flex", alignItems: "flex-start", gap: 10,
                  }}>
                    <div style={{ width: 15, height: 15, borderRadius: 4, marginTop: 2, flexShrink: 0, border: `1.5px solid rgba(${G_RGB},0.4)`, background: `rgba(${G_RGB},0.1)` }} />
                    <div style={{ minWidth: 0 }}>
                      <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: 600, lineHeight: 1.4, overflowWrap: "anywhere" }}>{obj.title}</p>
                      {(obj.targetClub || obj.deadline) && (
                        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, marginTop: 3 }}>
                          {[obj.targetClub, obj.deadline].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
                {activeObjectives.length > 5 && (
                  <p style={{ color: `rgba(${G_RGB},0.45)`, fontSize: 11, textAlign: "center", marginTop: 2 }}>
                    +{activeObjectives.length - 5} {lang === "pt" ? "mais" : lang === "es" ? "más" : lang === "de" ? "weitere" : "more"}
                  </p>
                )}
              </div>
            )}
          </div>

        </div>
      </div>

      {viewing && (
        <PlayerMatchDetail match={viewing} career={career} lang={lang} onClose={() => setViewing(null)} />
      )}

      {editing && career && (
        <PlayerProfileEditModal
          career={career}
          lang={lang}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); onCareerUpdated?.(); }}
        />
      )}
    </div>
  );
}
