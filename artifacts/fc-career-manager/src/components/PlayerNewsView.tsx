import { useState, useEffect, useCallback, useMemo } from "react";
import type { PlayerNewsPost, PlayerNewsComment, PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

const SOURCE_STYLE: Record<string, { color: string; bg: string; name: string }> = {
  tnt: { color: "#E8002D", bg: "rgba(232,0,45,0.16)", name: "TNT Sports" },
  espn: { color: "#E67E22", bg: "rgba(230,126,34,0.16)", name: "ESPN" },
  fanpage: { color: G, bg: `rgba(${G_RGB},0.16)`, name: "FanPage" },
};
const PERSONA_COLOR: Record<string, string> = {
  otimista: "#34d399", corneteiro: "#f87171", zoeiro: "#c084fc", saudosista: "#fbbf24", rival: "#fb923c", jornalista: "#60a5fa", neutro: "rgba(255,255,255,0.35)",
};

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Notícias", generate: "Gerar Notícia", generating: "Gerando…", noData: "Nenhuma notícia ainda", noDataSub: "Gere a primeira notícia sobre a sua carreira", error: "Erro ao gerar. Tente novamente.", modalTitle: "Gerar notícia", desc: "Sobre o que? (opcional)", descPH: "Ex: minha atuação na última partida, rumores de transferência…", portal: "Portal", auto: "Automático", category: "Categoria", image: "Imagem (opcional)", addImage: "Adicionar imagem", uploading: "Enviando…", cancel: "Cancelar", create: "Gerar", comments: "comentários", viewAll: "Ver todos os", reply: "resposta", replies: "respostas", del: "Excluir", rumor: "RUMOR", verified: "✓" },
  en: { title: "News", generate: "Generate News", generating: "Generating…", noData: "No news yet", noDataSub: "Generate the first story about your career", error: "Error generating. Try again.", modalTitle: "Generate news", desc: "About what? (optional)", descPH: "e.g. my last match, transfer rumours…", portal: "Outlet", auto: "Automatic", category: "Category", image: "Image (optional)", addImage: "Add image", uploading: "Uploading…", cancel: "Cancel", create: "Generate", comments: "comments", viewAll: "View all", reply: "reply", replies: "replies", del: "Delete", rumor: "RUMOUR", verified: "✓" },
  de: { title: "Nachrichten", generate: "Nachricht erstellen", generating: "Wird erstellt…", noData: "Noch keine Nachrichten", noDataSub: "Erstelle die erste Story über deine Karriere", error: "Fehler. Versuch es erneut.", modalTitle: "Nachricht erstellen", desc: "Worüber? (optional)", descPH: "z.B. mein letztes Spiel, Transfergerüchte…", portal: "Medium", auto: "Automatisch", category: "Kategorie", image: "Bild (optional)", addImage: "Bild hinzufügen", uploading: "Lädt…", cancel: "Abbrechen", create: "Erstellen", comments: "Kommentare", viewAll: "Alle ansehen", reply: "Antwort", replies: "Antworten", del: "Löschen", rumor: "GERÜCHT", verified: "✓" },
  es: { title: "Noticias", generate: "Generar Noticia", generating: "Generando…", noData: "Sin noticias aún", noDataSub: "Genera la primera noticia sobre tu carrera", error: "Error al generar. Inténtalo de nuevo.", modalTitle: "Generar noticia", desc: "¿Sobre qué? (opcional)", descPH: "Ej: mi último partido, rumores de fichaje…", portal: "Medio", auto: "Automático", category: "Categoría", image: "Imagen (opcional)", addImage: "Añadir imagen", uploading: "Subiendo…", cancel: "Cancelar", create: "Generar", comments: "comentarios", viewAll: "Ver todos", reply: "respuesta", replies: "respuestas", del: "Eliminar", rumor: "RUMOR", verified: "✓" },
};

const CATEGORIES = ["auto", "desempenho", "transferencia", "lesao", "premio", "marco", "renovacao", "geral"];
const CAT_LABEL: Record<string, Record<Lang, string>> = {
  auto: { pt: "Automático", en: "Auto", de: "Auto", es: "Auto" },
  desempenho: { pt: "Desempenho", en: "Performance", de: "Leistung", es: "Desempeño" },
  transferencia: { pt: "Transferência", en: "Transfer", de: "Transfer", es: "Fichaje" },
  lesao: { pt: "Lesão", en: "Injury", de: "Verletzung", es: "Lesión" },
  premio: { pt: "Prêmio", en: "Award", de: "Auszeichnung", es: "Premio" },
  marco: { pt: "Marco", en: "Milestone", de: "Meilenstein", es: "Hito" },
  renovacao: { pt: "Renovação", en: "Renewal", de: "Verlängerung", es: "Renovación" },
  geral: { pt: "Geral", en: "General", de: "Allgemein", es: "General" },
};

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}
function timeAgo(ts: number, lang: Lang): string {
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 3600) return `${Math.max(1, Math.floor(d / 60))}m`;
  if (d < 86400) return `${Math.floor(d / 3600)}h`;
  return `${Math.floor(d / 86400)}d`;
}
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join(""); }

function Avatar({ name, color, bg, size = 40 }: { name: string; color: string; bg: string; size?: number }) {
  return <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, background: bg, color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.38 }}>{initials(name) || "?"}</div>;
}

function Comment({ c, depth = 0 }: { c: PlayerNewsComment; depth?: number }) {
  const pc = PERSONA_COLOR[c.personality ?? "neutro"] ?? PERSONA_COLOR.neutro;
  return (
    <div style={{ display: "flex", gap: 8, marginLeft: depth * 22 }}>
      <Avatar name={c.displayName || c.username} color={pc} bg={`${pc}1f`} size={28} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
          <span style={{ color: "white", fontSize: 12, fontWeight: 700 }}>{c.displayName || c.username}</span>
          <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>{c.username}</span>
        </div>
        <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, lineHeight: 1.45, marginTop: 1 }}>{c.content}</p>
        {c.likes > 0 && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>❤ {fmt(c.likes)}</span>}
        {Array.isArray(c.replies) && c.replies.length > 0 && (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
            {c.replies.map((r, i) => <Comment key={i} c={r} depth={depth + 1} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Post({ p, lang, onFav, onDelete }: { p: PlayerNewsPost; lang: Lang; onFav: () => void; onDelete: () => void }) {
  const t = T[lang] ?? T.pt;
  const ss = SOURCE_STYLE[p.source] ?? SOURCE_STYLE.fanpage;
  const [open, setOpen] = useState(false);
  const comments = useMemo<PlayerNewsComment[]>(() => { try { return JSON.parse(p.commentsJson || "[]") as PlayerNewsComment[]; } catch { return []; } }, [p.commentsJson]);
  const shown = open ? comments : comments.slice(0, 2);

  return (
    <article className="rounded-2xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 pt-3.5">
        <Avatar name={p.sourceName || ss.name} color={ss.color} bg={ss.bg} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-white font-bold text-sm truncate">{p.sourceName || ss.name}</span>
            <span style={{ color: ss.color, fontSize: 12 }}>{t.verified}</span>
            {p.postTag === "rumor" && <span className="px-1.5 py-0.5 rounded text-[9px] font-black" style={{ background: "rgba(168,85,247,0.18)", color: "#c084fc" }}>{t.rumor}</span>}
          </div>
          <span className="text-white/30 text-xs">{p.sourceHandle} · {timeAgo(p.createdAt, lang)}</span>
        </div>
        <button onClick={onFav} className="w-7 h-7 flex items-center justify-center rounded-lg flex-shrink-0" style={{ background: p.favorited ? "rgba(234,179,8,0.18)" : "transparent" }}>
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill={p.favorited ? "#fbbf24" : "none"} stroke={p.favorited ? "#fbbf24" : "rgba(255,255,255,0.3)"} strokeWidth={1.8}><path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.5a.56.56 0 011.04 0l2.12 5.11a.56.56 0 00.48.35l5.52.44c.5.04.7.66.32.99l-4.2 3.6a.56.56 0 00-.18.56l1.28 5.38a.56.56 0 01-.84.61l-4.72-2.88a.56.56 0 00-.59 0l-4.72 2.88a.56.56 0 01-.84-.61l1.28-5.38a.56.56 0 00-.18-.56l-4.2-3.6a.56.56 0 01.32-.99l5.52-.44a.56.56 0 00.48-.35L11.48 3.5z" /></svg>
        </button>
      </div>

      {/* Image */}
      {p.imageUrl && <img src={p.imageUrl.startsWith("http") ? p.imageUrl : `/api/storage${p.imageUrl}`} alt="" className="w-full mt-3" style={{ maxHeight: 360, objectFit: "cover" }} loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}

      {/* Content */}
      <div className="px-4 pt-3">
        <h3 className="text-white font-black text-[15px] leading-snug mb-1.5">{p.headline}</h3>
        <p className="text-white/65 text-sm leading-relaxed whitespace-pre-line">{p.body}</p>
      </div>

      {/* Engagement */}
      <div className="flex items-center gap-4 px-4 py-3 mt-1 text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
        <span>❤ {fmt(p.likes)}</span>
        <span>💬 {fmt(p.commentsCount)}</span>
        <span>🔁 {fmt(p.sharesCount)}</span>
        <button onClick={onDelete} className="ml-auto text-white/20 hover:text-red-400 text-base leading-none">🗑</button>
      </div>

      {/* Comments */}
      {comments.length > 0 && (
        <div className="px-4 pb-4 flex flex-col gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: 12 }}>
          {shown.map((c, i) => <Comment key={i} c={c} />)}
          {!open && comments.length > 2 && (
            <button onClick={() => setOpen(true)} className="text-left text-xs font-semibold" style={{ color: ss.color }}>{t.viewAll} {p.commentsCount} {t.comments}</button>
          )}
        </div>
      )}
    </article>
  );
}

export function PlayerNewsView({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [posts, setPosts] = useState<PlayerNewsPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  // generate form
  const [desc, setDesc] = useState("");
  const [src, setSrc] = useState("auto");
  const [cat, setCat] = useState("auto");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/news`, { headers: authHeader() });
      if (res.ok) { const data = await res.json() as { news: PlayerNewsPost[] }; setPosts(data.news); }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);
  useEffect(() => { void fetchPosts(); }, [fetchPosts]);

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData(); form.append("file", file);
      const res = await fetch("/api/storage/uploads/file?folder=player-news", { method: "POST", headers: authHeader(), body: form });
      if (res.ok) { const d = await res.json() as { url: string }; setImageUrl(d.url); }
    } catch { /* ignore */ }
    finally { setUploading(false); }
  };

  const handleGenerate = async () => {
    setGenerating(true); setError("");
    try {
      const res = await fetch(`/api/player/${careerId}/news/generate`, {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ description: desc, source: src, category: cat, imageUrl, lang, seasonYear: career?.currentSeason ?? "" }),
      });
      if (res.ok) { const d = await res.json() as { post: PlayerNewsPost }; setPosts((p) => [d.post, ...p]); setModal(false); setDesc(""); setImageUrl(""); setSrc("auto"); setCat("auto"); }
      else setError(t.error);
    } catch { setError(t.error); }
    finally { setGenerating(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete news?" : lang === "es" ? "¿Eliminar noticia?" : lang === "de" ? "Nachricht löschen?" : "Excluir notícia?")) return;
    try { await fetch(`/api/player/${careerId}/news/${id}`, { method: "DELETE", headers: authHeader() }); setPosts((p) => p.filter(x => x.id !== id)); } catch { /* ignore */ }
  };
  const toggleFav = async (p: PlayerNewsPost) => {
    const next = !p.favorited;
    setPosts((arr) => arr.map(x => x.id === p.id ? { ...x, favorited: next } : x));
    try { await fetch(`/api/player/${careerId}/news/${p.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify({ favorited: next }) }); } catch { /* ignore */ }
  };

  return (
    <div className="px-4 sm:px-5 py-5 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-white font-black text-lg">{t.title}</h2>
        <button onClick={() => setModal(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm" style={{ background: G, color: "#09090f" }}>✨ {t.generate}</button>
      </div>

      {loading ? (
        <div className="flex justify-center p-10"><div className="animate-spin" style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>
      ) : posts.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-4xl mb-3">📰</div>
          <p className="text-white/40 text-sm font-semibold">{t.noData}</p>
          <p className="text-white/25 text-xs mt-1">{t.noDataSub}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {posts.map((p) => <Post key={p.id} p={p} lang={lang} onFav={() => void toggleFav(p)} onDelete={() => void handleDelete(p.id)} />)}
        </div>
      )}

      {/* Generate modal */}
      {modal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(12px)" }} onClick={(e) => { if (e.target === e.currentTarget) setModal(false); }}>
          <div className="w-full max-w-md rounded-2xl overflow-hidden" style={{ background: "#0b0b12", border: "1px solid rgba(255,255,255,0.1)" }}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <h3 className="text-white font-black">✨ {t.modalTitle}</h3>
              <button onClick={() => setModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5">{t.desc}</label>
                <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} placeholder={t.descPH} className="w-full px-3 py-2.5 rounded-xl text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", resize: "none" }} />
              </div>
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5">{t.portal}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {["auto", "fanpage", "tnt", "espn"].map((s) => {
                    const active = src === s; const ss = SOURCE_STYLE[s];
                    return <button key={s} onClick={() => setSrc(s)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: active ? (ss?.bg ?? `rgba(${G_RGB},0.16)`) : "rgba(255,255,255,0.05)", color: active ? (ss?.color ?? G) : "rgba(255,255,255,0.4)", border: active ? `1px solid ${ss?.color ?? G}55` : "1px solid transparent" }}>{s === "auto" ? t.auto : (ss?.name ?? s)}</button>;
                  })}
                </div>
              </div>
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5">{t.category}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {CATEGORIES.map((c) => (
                    <button key={c} onClick={() => setCat(c)} className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: cat === c ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.05)", color: cat === c ? G : "rgba(255,255,255,0.4)" }}>{CAT_LABEL[c][lang]}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5">{t.image}</label>
                {imageUrl ? (
                  <div className="relative">
                    <img src={imageUrl.startsWith("http") ? imageUrl : `/api/storage${imageUrl}`} alt="" className="w-full rounded-xl" style={{ maxHeight: 160, objectFit: "cover" }} />
                    <button onClick={() => setImageUrl("")} className="absolute top-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center text-white" style={{ background: "rgba(0,0,0,0.6)" }}>×</button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 py-3 rounded-xl cursor-pointer text-sm text-white/40" style={{ background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.15)" }}>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleImage(e)} />
                    📷 {uploading ? t.uploading : t.addImage}
                  </label>
                )}
              </div>
              {error && <p className="text-red-400 text-xs">{error}</p>}
            </div>
            <div className="px-5 py-4 flex gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
              <button onClick={() => setModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/5">{t.cancel}</button>
              <button onClick={() => void handleGenerate()} disabled={generating || uploading} className="flex-1 py-2.5 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: G, color: "#09090f" }}>{generating ? t.generating : `✨ ${t.create}`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
