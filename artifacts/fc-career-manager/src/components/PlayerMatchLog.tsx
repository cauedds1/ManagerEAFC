import { useState, useEffect, useCallback } from "react";
import type { PlayerMatch } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";
import { RegistrarPartidaJogadorModal } from "./RegistrarPartidaJogadorModal";
import { playerAggregateInfo } from "@/lib/playerMatchAutoFill";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang; currentSeason?: string }

const LABELS: Record<Lang, { title: string; add: string; noMatches: string; opponent: string; result: string; goals: string; rating: string; delete: string; edit: string; season: string; all: string }> = {
  pt: { title: "Log de Partidas", add: "Registrar Partida", noMatches: "Nenhuma partida registrada", opponent: "Adversário", result: "Resultado", goals: "Gols", rating: "Nota", delete: "Excluir", edit: "Editar", season: "Temporada", all: "Todas" },
  en: { title: "Match Log", add: "Register Match", noMatches: "No matches registered", opponent: "Opponent", result: "Result", goals: "Goals", rating: "Rating", delete: "Delete", edit: "Edit", season: "Season", all: "All" },
  de: { title: "Spielprotokoll", add: "Spiel erfassen", noMatches: "Keine Spiele erfasst", opponent: "Gegner", result: "Ergebnis", goals: "Tore", rating: "Bewertung", delete: "Löschen", edit: "Bearbeiten", season: "Saison", all: "Alle" },
  es: { title: "Historial de partidos", add: "Registrar partido", noMatches: "Sin partidos registrados", opponent: "Rival", result: "Resultado", goals: "Goles", rating: "Nota", delete: "Eliminar", edit: "Editar", season: "Temporada", all: "Todos" },
};

function resultColor(r: string): string {
  return r === "vitoria" ? "#00e676" : r === "derrota" ? "#f87171" : "#fbbf24";
}
function resultLetter(r: string): string {
  if (r === "vitoria") return "V";
  if (r === "derrota") return "D";
  return "E";
}

export function PlayerMatchLog({ careerId, lang, currentSeason }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PlayerMatch | null>(null);
  // Default to the current season (resets each new season). "Todas" = all-time.
  const [seasonFilter, setSeasonFilter] = useState(currentSeason || "all");

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/matches`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { matches: PlayerMatch[] };
        setMatches(data.matches);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchMatches(); }, [fetchMatches]);
  // Snap back to the active season when it changes (e.g. a new season starts).
  useEffect(() => { if (currentSeason) setSeasonFilter(currentSeason); }, [currentSeason]);

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete match?" : lang === "de" ? "Spiel löschen?" : lang === "es" ? "¿Eliminar partido?" : "Excluir partida?")) return;
    try {
      await fetch(`/api/player/${careerId}/matches/${id}`, { method: "DELETE", headers: authHeader() });
      setMatches((prev) => prev.filter(m => m.id !== id));
    } catch { /* ignore */ }
  };

  const seasonSet = new Set(matches.map(m => m.seasonYear).filter(Boolean) as string[]);
  if (currentSeason) seasonSet.add(currentSeason);
  const seasons = Array.from(seasonSet).sort().reverse();
  const filtered = seasonFilter === "all" ? matches : matches.filter(m => m.seasonYear === seasonFilter);

  return (
    <div style={{ padding: "16px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button
          onClick={() => { setEditing(null); setShowModal(true); }}
          style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
        >
          + {t.add}
        </button>
      </div>

      {/* Season filter */}
      {seasons.length > 0 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 12, paddingBottom: 4 }}>
          {["all", ...seasons].map((s) => (
            <button
              key={s}
              onClick={() => setSeasonFilter(s)}
              style={{ flexShrink: 0, padding: "5px 12px", borderRadius: 8, border: `1px solid ${seasonFilter === s ? `rgba(${G_RGB},0.4)` : "rgba(255,255,255,0.08)"}`, background: seasonFilter === s ? `rgba(${G_RGB},0.1)` : "rgba(255,255,255,0.03)", color: seasonFilter === s ? G : "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
            >
              {s === "all" ? t.all : s}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noMatches}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((m) => (
            <div
              key={m.id}
              style={{ padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", display: "flex", alignItems: "center", gap: 10 }}
            >
              {/* Result badge */}
              <div style={{ width: 28, height: 28, borderRadius: 7, background: resultColor(m.result) + "18", border: `1px solid ${resultColor(m.result)}40`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <span style={{ color: resultColor(m.result), fontSize: 12, fontWeight: 900 }}>{resultLetter(m.result)}</span>
              </div>

              {/* Match info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ color: "white", fontWeight: 700, fontSize: 13, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    vs {m.opponentName}
                  </span>
                  <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>{m.myGoals}–{m.opponentGoals}</span>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 3, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{m.date}</span>
                  {m.competition && <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>· {m.competition}</span>}
                  {m.stage && <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>· {m.stage}</span>}
                  {m.seasonYear && <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>· {m.seasonYear}</span>}
                  {m.legType === "second_leg" && (() => {
                    const agg = playerAggregateInfo(m, matches);
                    if (!agg) return null;
                    const c = agg.myTotal > agg.opponentTotal ? "#00e676" : agg.myTotal < agg.opponentTotal ? "#f87171" : "#fbbf24";
                    return <span style={{ color: c, fontSize: 10, fontWeight: 800, background: c + "14", border: `1px solid ${c}30`, borderRadius: 5, padding: "1px 5px" }}>🔗 {agg.myTotal}–{agg.opponentTotal}</span>;
                  })()}
                </div>
              </div>

              {/* Stats */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
                <span style={{ color: G, fontWeight: 900, fontSize: 16 }}>{m.rating || "—"}</span>
                <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 10 }}>{m.goals}G {m.assists}A {m.minutesPlayed}&apos;</span>
              </div>

              {/* Actions */}
              <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                <button
                  onClick={() => { setEditing(m); setShowModal(true); }}
                  style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}
                >
                  ✏️
                </button>
                <button
                  onClick={() => void handleDelete(m.id)}
                  style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <RegistrarPartidaJogadorModal
          careerId={careerId}
          editMatch={editing}
          allMatches={matches}
          lang={lang}
          onClose={() => { setShowModal(false); setEditing(null); }}
          onSaved={(match) => {
            setMatches((prev) => {
              if (editing) return prev.map(m => m.id === match.id ? match : m);
              return [match, ...prev];
            });
            setShowModal(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
