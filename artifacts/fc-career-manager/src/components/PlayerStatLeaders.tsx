import { useState, useEffect, useMemo } from "react";
import type { PlayerMatch } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang; currentSeason?: string }

const LABELS: Record<Lang, {
  title: string; season: string; all: string; goals: string; assists: string; rating: string;
  matches: string; wins: string; cleanSheets: string; tackles: string; keyPasses: string; noData: string;
}> = {
  pt: { title: "Rankings & Estatísticas", season: "Temporada", all: "Todas", goals: "Gols", assists: "Assistências", rating: "Nota Média", matches: "Partidas", wins: "Vitórias", cleanSheets: "Clean Sheets", tackles: "Desarmes", keyPasses: "Passes-chave", noData: "Nenhuma partida registrada" },
  en: { title: "Rankings & Stats", season: "Season", all: "All", goals: "Goals", assists: "Assists", rating: "Avg Rating", matches: "Matches", wins: "Wins", cleanSheets: "Clean Sheets", tackles: "Tackles", keyPasses: "Key Passes", noData: "No matches recorded" },
  de: { title: "Rankings & Statistiken", season: "Saison", all: "Alle", goals: "Tore", assists: "Vorlagen", rating: "Ø Bewertung", matches: "Spiele", wins: "Siege", cleanSheets: "Ohne Gegentor", tackles: "Tacklings", keyPasses: "Schlüsselpässe", noData: "Keine Spiele erfasst" },
  es: { title: "Rankings & Estadísticas", season: "Temporada", all: "Todas", goals: "Goles", assists: "Asistencias", rating: "Nota Media", matches: "Partidos", wins: "Victorias", cleanSheets: "Portería a 0", tackles: "Entradas", keyPasses: "Pases clave", noData: "Sin partidos registrados" },
};

interface SeasonStats {
  season: string;
  matches: number;
  wins: number;
  goals: number;
  assists: number;
  avgRating: number;
  cleanSheets: number;
  tackles: number;
  keyPasses: number;
  minutes: number;
}

function StatRow({ label, value, max, color }: { label: string; value: string | number; max?: number; color?: string }) {
  const pct = max ? Math.min(100, (Number(value) / max) * 100) : 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, width: 90, flexShrink: 0 }}>{label}</span>
      {max ? (
        <div style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: color ?? G, borderRadius: 3 }} />
        </div>
      ) : <div style={{ flex: 1 }} />}
      <span style={{ color: color ?? G, fontSize: 13, fontWeight: 700, width: 36, textAlign: "right" }}>{value}</span>
    </div>
  );
}

export function PlayerStatLeaders({ careerId, lang, currentSeason }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  // Default to the current season (resets each new season). "Todas" = all-time.
  const [selectedSeason, setSelectedSeason] = useState(currentSeason || "all");

  useEffect(() => {
    setLoading(true);
    fetch(`/api/player/${careerId}/matches`, { headers: authHeader() })
      .then(r => r.ok ? r.json() as Promise<{ matches: PlayerMatch[] }> : { matches: [] })
      .then(d => setMatches(d.matches))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [careerId]);

  // Snap back to the active season when it changes (e.g. a new season starts).
  useEffect(() => { if (currentSeason) setSelectedSeason(currentSeason); }, [currentSeason]);

  const seasons = useMemo(() => {
    const set = new Set(matches.map(m => m.seasonYear).filter(Boolean) as string[]);
    if (currentSeason) set.add(currentSeason);
    return Array.from(set).sort().reverse();
  }, [matches, currentSeason]);

  const seasonStats = useMemo((): SeasonStats[] => {
    const byseason: Record<string, PlayerMatch[]> = {};
    for (const m of matches) {
      const s = m.seasonYear || "—";
      if (!byseason[s]) byseason[s] = [];
      byseason[s].push(m);
    }

    return Object.entries(byseason).map(([season, ms]) => {
      const wins = ms.filter(m => m.result === "vitoria").length;
      const goals = ms.reduce((s, m) => s + m.goals, 0);
      const assists = ms.reduce((s, m) => s + m.assists, 0);
      const ratings = ms.filter(m => parseFloat(m.rating) > 0).map(m => parseFloat(m.rating));
      const avgRating = ratings.length > 0 ? parseFloat((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)) : 0;
      const cleanSheets = ms.filter(m => m.opponentGoals === 0).length;
      const tackles = ms.reduce((s, m) => s + (m.tackles ?? 0), 0);
      const keyPasses = ms.reduce((s, m) => s + (m.keyPasses ?? 0), 0);
      const minutes = ms.reduce((s, m) => s + (m.minutesPlayed ?? 0), 0);
      return { season, matches: ms.length, wins, goals, assists, avgRating, cleanSheets, tackles, keyPasses, minutes };
    }).sort((a, b) => b.season.localeCompare(a.season));
  }, [matches]);

  const filtered = useMemo((): SeasonStats => {
    if (selectedSeason !== "all") {
      const s = seasonStats.find(x => x.season === selectedSeason);
      // A selected season with no matches yet shows zeros (not all-time).
      return s ?? { season: selectedSeason, matches: 0, wins: 0, goals: 0, assists: 0, avgRating: 0, cleanSheets: 0, tackles: 0, keyPasses: 0, minutes: 0 };
    }
    // Aggregate all
    return {
      season: t.all,
      matches: matches.length,
      wins: matches.filter(m => m.result === "vitoria").length,
      goals: matches.reduce((s, m) => s + m.goals, 0),
      assists: matches.reduce((s, m) => s + m.assists, 0),
      avgRating: (() => {
        const rs = matches.filter(m => parseFloat(m.rating) > 0).map(m => parseFloat(m.rating));
        return rs.length > 0 ? parseFloat((rs.reduce((a, b) => a + b, 0) / rs.length).toFixed(1)) : 0;
      })(),
      cleanSheets: matches.filter(m => m.opponentGoals === 0).length,
      tackles: matches.reduce((s, m) => s + (m.tackles ?? 0), 0),
      keyPasses: matches.reduce((s, m) => s + (m.keyPasses ?? 0), 0),
      minutes: matches.reduce((s, m) => s + (m.minutesPlayed ?? 0), 0),
    };
  }, [selectedSeason, seasonStats, matches, t.all]);

  const maxGoals = Math.max(...seasonStats.map(s => s.goals), 1);
  const maxAssists = Math.max(...seasonStats.map(s => s.assists), 1);

  if (loading) return (
    <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
      <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
    </div>
  );

  if (matches.length === 0) return (
    <div style={{ padding: 16, textAlign: "center" }}>
      <div style={{ fontSize: 36, marginBottom: 12, paddingTop: 40 }}>🥇</div>
      <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
    </div>
  );

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, marginBottom: 14 }}>{t.title}</h2>

      {/* Season filter */}
      {seasons.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 14, paddingBottom: 4 }}>
          {["all", ...seasons].map(s => (
            <button key={s} onClick={() => setSelectedSeason(s)} style={{ flexShrink: 0, padding: "5px 12px", borderRadius: 8, border: `1px solid ${selectedSeason === s ? `rgba(${G_RGB},0.4)` : "rgba(255,255,255,0.08)"}`, background: selectedSeason === s ? `rgba(${G_RGB},0.1)` : "rgba(255,255,255,0.03)", color: selectedSeason === s ? G : "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
              {s === "all" ? t.all : s}
            </button>
          ))}
        </div>
      )}

      {/* Big numbers grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
        {[
          { label: t.goals, value: filtered.goals, color: "#00e676" },
          { label: t.assists, value: filtered.assists, color: "#60a5fa" },
          { label: t.rating, value: filtered.avgRating || "—", color: "#fbbf24" },
          { label: t.matches, value: filtered.matches, color: "rgba(255,255,255,0.7)" },
          { label: t.wins, value: filtered.wins, color: "#00e676" },
          { label: t.cleanSheets, value: filtered.cleanSheets, color: "#a78bfa" },
        ].map(({ label, value, color }) => (
          <div key={label} style={{ padding: "12px 10px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", textAlign: "center" }}>
            <p style={{ color, fontWeight: 900, fontSize: 22, lineHeight: 1 }}>{value}</p>
            <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, fontWeight: 600, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</p>
          </div>
        ))}
      </div>

      {/* Detailed bars */}
      <div style={{ padding: 14, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", marginBottom: 14 }}>
        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>Advanced</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <StatRow label={t.keyPasses} value={filtered.keyPasses} max={Math.max(filtered.keyPasses, 1) * 1.2} color="#60a5fa" />
          <StatRow label={t.tackles} value={filtered.tackles} max={Math.max(filtered.tackles, 1) * 1.2} color="#fbbf24" />
          <StatRow label="Minutes" value={filtered.minutes} />
        </div>
      </div>

      {/* Season comparison */}
      {seasonStats.length > 1 && (
        <div style={{ padding: 14, borderRadius: 14, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>By Season</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {seasonStats.map(s => (
              <div key={s.season} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, width: 60, flexShrink: 0 }}>{s.season}</span>
                <div style={{ flex: 1, display: "flex", gap: 4 }}>
                  <div style={{ height: 6, background: "#00e676", borderRadius: 3, width: `${(s.goals / maxGoals) * 60}%`, minWidth: s.goals > 0 ? 4 : 0 }} />
                  <div style={{ height: 6, background: "#60a5fa", borderRadius: 3, width: `${(s.assists / maxAssists) * 30}%`, minWidth: s.assists > 0 ? 4 : 0 }} />
                </div>
                <span style={{ color: G, fontSize: 11, fontWeight: 700, width: 20 }}>{s.goals}</span>
                <span style={{ color: "#60a5fa", fontSize: 11, fontWeight: 700, width: 16 }}>{s.assists}</span>
                <span style={{ color: "#fbbf24", fontSize: 10, width: 24 }}>{s.avgRating || "—"}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
