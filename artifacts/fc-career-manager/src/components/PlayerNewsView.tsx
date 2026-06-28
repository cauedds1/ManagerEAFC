import { useState, useEffect, useCallback } from "react";
import type { PlayerNewsPost } from "@/types/player";
import type { PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

const LABELS: Record<Lang, {
  title: string; generate: string; noData: string; generating: string;
  season: string; all: string; delete: string; category: string; error: string;
}> = {
  pt: { title: "Notícias", generate: "Gerar Notícia", noData: "Nenhuma notícia gerada ainda", generating: "Gerando...", season: "Temporada", all: "Todas", delete: "Excluir", category: "Categoria", error: "Erro ao gerar. Tente novamente." },
  en: { title: "News", generate: "Generate News", noData: "No news generated yet", generating: "Generating...", season: "Season", all: "All", delete: "Delete", category: "Category", error: "Error generating. Try again." },
  de: { title: "Nachrichten", generate: "Nachricht generieren", noData: "Noch keine Nachrichten generiert", generating: "Generiere...", season: "Saison", all: "Alle", delete: "Löschen", category: "Kategorie", error: "Fehler beim Generieren. Erneut versuchen." },
  es: { title: "Noticias", generate: "Generar Noticia", noData: "Aún no se han generado noticias", generating: "Generando...", season: "Temporada", all: "Todas", delete: "Eliminar", category: "Categoría", error: "Error al generar. Inténtalo de nuevo." },
};

const CATEGORY_COLORS: Record<string, string> = {
  performance: "#00e676",
  transfer: "#60a5fa",
  injury: "#f87171",
  award: "#fbbf24",
  contract: "#a78bfa",
  general: "rgba(255,255,255,0.4)",
};

const CATEGORY_ICONS: Record<string, string> = {
  performance: "⚽",
  transfer: "💸",
  injury: "🩹",
  award: "🏆",
  contract: "📝",
  general: "📰",
};

function timeAgo(ts: number, lang: Lang): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return lang === "en" ? "just now" : lang === "de" ? "gerade eben" : lang === "es" ? "ahora mismo" : "agora";
  if (diff < 3600) { const m = Math.floor(diff / 60); return lang === "en" ? `${m}m ago` : lang === "de" ? `vor ${m}m` : lang === "es" ? `hace ${m}m` : `há ${m}m`; }
  if (diff < 86400) { const h = Math.floor(diff / 3600); return lang === "en" ? `${h}h ago` : lang === "de" ? `vor ${h}h` : lang === "es" ? `hace ${h}h` : `há ${h}h`; }
  const d = Math.floor(diff / 86400);
  return lang === "en" ? `${d}d ago` : lang === "de" ? `vor ${d}T` : lang === "es" ? `hace ${d}d` : `há ${d}d`;
}

export function PlayerNewsView({ careerId, career, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [posts, setPosts] = useState<PlayerNewsPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  // Default to the current season (resets each new season). "Todas" = all-time.
  const [seasonFilter, setSeasonFilter] = useState(career?.currentSeason || "all");

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/news`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { posts: PlayerNewsPost[] };
        setPosts(data.posts);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchPosts(); }, [fetchPosts]);
  // Snap back to the active season when it changes (e.g. a new season starts).
  useEffect(() => { if (career?.currentSeason) setSeasonFilter(career.currentSeason); }, [career?.currentSeason]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError("");
    try {
      const res = await fetch(`/api/player/${careerId}/news/generate`, {
        method: "POST",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ lang, playerName: career?.playerName, position: career?.position, seasonYear: career?.currentSeason ?? "" }),
      });
      if (res.ok) {
        const data = await res.json() as { post: PlayerNewsPost };
        setPosts(p => [data.post, ...p]);
      } else {
        setError(t.error);
      }
    } catch {
      setError(t.error);
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete news?" : lang === "de" ? "Nachricht löschen?" : lang === "es" ? "¿Eliminar noticia?" : "Excluir notícia?")) return;
    try {
      await fetch(`/api/player/${careerId}/news/${id}`, { method: "DELETE", headers: authHeader() });
      setPosts(p => p.filter(x => x.id !== id));
    } catch { /* ignore */ }
  };

  const seasonSet = new Set(posts.map(p => p.seasonYear).filter(Boolean) as string[]);
  if (career?.currentSeason) seasonSet.add(career.currentSeason);
  const seasons = Array.from(seasonSet).sort().reverse();
  const filtered = seasonFilter === "all" ? posts : posts.filter(p => p.seasonYear === seasonFilter);

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button
          onClick={() => void handleGenerate()}
          disabled={generating}
          style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: generating ? 0.7 : 1 }}
        >
          {generating ? t.generating : `✨ ${t.generate}`}
        </button>
      </div>

      {error && <div style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.2)", color: "#f87171", fontSize: 12, marginBottom: 12 }}>{error}</div>}

      {seasons.length > 0 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", marginBottom: 12, paddingBottom: 4 }}>
          {["all", ...seasons].map(s => (
            <button key={s} onClick={() => setSeasonFilter(s)} style={{ flexShrink: 0, padding: "5px 12px", borderRadius: 8, border: `1px solid ${seasonFilter === s ? `rgba(${G_RGB},0.4)` : "rgba(255,255,255,0.08)"}`, background: seasonFilter === s ? `rgba(${G_RGB},0.1)` : "rgba(255,255,255,0.03)", color: seasonFilter === s ? G : "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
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
          <div style={{ fontSize: 36, marginBottom: 12 }}>📰</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filtered.map(post => {
            const catColor = CATEGORY_COLORS[post.category] ?? CATEGORY_COLORS.general;
            const catIcon = CATEGORY_ICONS[post.category] ?? "📰";
            return (
              <div key={post.id} style={{ padding: "16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", position: "relative" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: `${catColor}18`, border: `1px solid ${catColor}30`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>
                    {catIcon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <span style={{ padding: "2px 8px", borderRadius: 5, background: `${catColor}18`, color: catColor, fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{post.category}</span>
                      {post.seasonYear && <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>{post.seasonYear}</span>}
                      <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10, marginLeft: "auto" }}>{timeAgo(post.createdAt, lang)}</span>
                    </div>
                    <h3 style={{ color: "white", fontWeight: 700, fontSize: 14, lineHeight: 1.3, marginBottom: 6 }}>{post.headline}</h3>
                    <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 1.5 }}>{post.body}</p>
                  </div>
                </div>
                <button
                  onClick={() => void handleDelete(post.id)}
                  style={{ position: "absolute", top: 10, right: 10, width: 24, height: 24, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}
                >×</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
