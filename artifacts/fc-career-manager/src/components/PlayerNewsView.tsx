import { useState, useEffect, useCallback, useMemo } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import { trackEvent } from "@/lib/routeSync";
import {
  fetchPlayerPortals, createPlayerPortal, fetchPlayerPortalPhotos, portalHandle,
  PLAYER_PORTALS_EVENT, type PlayerPortalPhotos,
} from "@/lib/playerPortalApi";
import type { PortalTone } from "@/lib/customPortalStorage";
import type { PlayerNewsPost, PlayerNewsComment, PlayerCareer, PlayerMatch } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getPlayerAutoNewsEnabled, setPlayerAutoNewsEnabled } from "@/lib/playerAutoNewsPref";

const G = "#00e676";
const G_RGB = "0,230,118";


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
  pt: { title: "Notícias", autoNews: "Notícias automáticas", noFilter: "Nenhuma notícia com esse filtro", autoNewsSub: "A mídia reage sozinha a cada partida registrada · usa 1 geração de IA do seu limite diário", generate: "Gerar Notícia", generating: "Gerando…", noData: "Nenhuma notícia ainda", noDataSub: "Gere a primeira notícia sobre a sua carreira", error: "Erro ao gerar. Tente novamente.", modalTitle: "Nova Notícia", desc: "Descreva a notícia", descPH: "Ex: minha atuação na última partida, rumores de transferência…", portal: "Portal", auto: "Automático", category: "Categoria (opcional)", image: "Foto (opcional)", addImage: "Adicionar foto ao post", uploading: "Enviando…", cancel: "Cancelar", create: "Gerar notícia", comments: "comentários", viewAll: "Ver todos os", reply: "resposta", replies: "respostas", del: "Excluir", rumor: "RUMOR", verified: "✓", modeAuto: "Automático (IA)", modeManual: "Manual", attachMatch: "Anexar partida", matchLabel: "Partida (opcional)", remove: "Remover", video: "Adicionar vídeo ao post (opcional)", uploadingVideo: "Enviando vídeo…", newPortal: "Novo portal", portalNamePH: "Nome do portal", handlePH: "@handle (opcional)", tone: "Tom", savePortal: "Criar", titleL: "Título (opcional)", contentL: "Conteúdo", contentPH: "Escreva a notícia…", publish: "Publicar", pickMatch: "Selecionar partida", noMatchesShort: "Sem partidas registradas" },
  en: { title: "News", autoNews: "Automatic news", noFilter: "No news match this filter", autoNewsSub: "The media reacts on its own to every registered match · uses 1 AI generation from your daily limit", generate: "Generate News", generating: "Generating…", noData: "No news yet", noDataSub: "Generate the first story about your career", error: "Error generating. Try again.", modalTitle: "New Story", desc: "Describe the story", descPH: "e.g. my last match, transfer rumours…", portal: "Outlet", auto: "Automatic", category: "Category (optional)", image: "Photo (optional)", addImage: "Add photo to post", uploading: "Uploading…", cancel: "Cancel", create: "Generate", comments: "comments", viewAll: "View all", reply: "reply", replies: "replies", del: "Delete", rumor: "RUMOUR", verified: "✓", modeAuto: "Automatic (AI)", modeManual: "Manual", attachMatch: "Attach match", matchLabel: "Match (optional)", remove: "Remove", video: "Add video to post (optional)", uploadingVideo: "Uploading video…", newPortal: "New outlet", portalNamePH: "Outlet name", handlePH: "@handle (optional)", tone: "Tone", savePortal: "Create", titleL: "Title (optional)", contentL: "Content", contentPH: "Write the story…", publish: "Publish", pickMatch: "Select match", noMatchesShort: "No matches registered" },
  de: { title: "Nachrichten", autoNews: "Automatische News", noFilter: "Keine News für diesen Filter", autoNewsSub: "Die Medien reagieren von selbst auf jedes erfasste Spiel · verbraucht 1 KI-Generierung deines Tageslimits", generate: "Nachricht erstellen", generating: "Wird erstellt…", noData: "Noch keine Nachrichten", noDataSub: "Erstelle die erste Story über deine Karriere", error: "Fehler. Versuch es erneut.", modalTitle: "Neue Nachricht", desc: "Beschreibe die Nachricht", descPH: "z.B. mein letztes Spiel, Transfergerüchte…", portal: "Medium", auto: "Automatisch", category: "Kategorie (optional)", image: "Foto (optional)", addImage: "Foto hinzufügen", uploading: "Lädt…", cancel: "Abbrechen", create: "Erstellen", comments: "Kommentare", viewAll: "Alle ansehen", reply: "Antwort", replies: "Antworten", del: "Löschen", rumor: "GERÜCHT", verified: "✓", modeAuto: "Automatisch (KI)", modeManual: "Manuell", attachMatch: "Spiel anhängen", matchLabel: "Spiel (optional)", remove: "Entfernen", video: "Video hinzufügen (optional)", uploadingVideo: "Video lädt…", newPortal: "Neues Medium", portalNamePH: "Medienname", handlePH: "@handle (optional)", tone: "Ton", savePortal: "Erstellen", titleL: "Titel (optional)", contentL: "Inhalt", contentPH: "Schreibe die Nachricht…", publish: "Posten", pickMatch: "Spiel wählen", noMatchesShort: "Keine Spiele erfasst" },
  es: { title: "Noticias", autoNews: "Noticias automáticas", noFilter: "Ninguna noticia con este filtro", autoNewsSub: "Los medios reaccionan solos a cada partido registrado · usa 1 generación de IA de tu límite diario", generate: "Generar Noticia", generating: "Generando…", noData: "Sin noticias aún", noDataSub: "Genera la primera noticia sobre tu carrera", error: "Error al generar. Inténtalo de nuevo.", modalTitle: "Nueva Noticia", desc: "Describe la noticia", descPH: "Ej: mi último partido, rumores de fichaje…", portal: "Medio", auto: "Automático", category: "Categoría (opcional)", image: "Foto (opcional)", addImage: "Añadir foto al post", uploading: "Subiendo…", cancel: "Cancelar", create: "Generar", comments: "comentarios", viewAll: "Ver todos", reply: "respuesta", replies: "respuestas", del: "Eliminar", rumor: "RUMOR", verified: "✓", modeAuto: "Automático (IA)", modeManual: "Manual", attachMatch: "Adjuntar partido", matchLabel: "Partido (opcional)", remove: "Quitar", video: "Añadir vídeo al post (opcional)", uploadingVideo: "Subiendo vídeo…", newPortal: "Nuevo medio", portalNamePH: "Nombre del medio", handlePH: "@handle (opcional)", tone: "Tono", savePortal: "Crear", titleL: "Título (opcional)", contentL: "Contenido", contentPH: "Escribe la noticia…", publish: "Publicar", pickMatch: "Seleccionar partido", noMatchesShort: "Sin partidos registrados" },
};

const CATEGORIES = ["auto", "resultado", "lesao", "transferencia", "renovacao", "treino", "conquista", "base", "geral"];
const CAT_LABEL: Record<string, Record<Lang, string>> = {
  auto: { pt: "IA escolhe", en: "AI picks", de: "KI wählt", es: "IA elige" },
  resultado: { pt: "Resultado", en: "Result", de: "Ergebnis", es: "Resultado" },
  lesao: { pt: "Lesão", en: "Injury", de: "Verletzung", es: "Lesión" },
  transferencia: { pt: "Transferência", en: "Transfer", de: "Transfer", es: "Fichaje" },
  renovacao: { pt: "Renovação", en: "Renewal", de: "Verlängerung", es: "Renovación" },
  treino: { pt: "Treino", en: "Training", de: "Training", es: "Entreno" },
  conquista: { pt: "Conquista", en: "Achievement", de: "Erfolg", es: "Logro" },
  base: { pt: "Base", en: "Youth", de: "Jugend", es: "Cantera" },
  geral: { pt: "Geral", en: "General", de: "Allgemein", es: "General" },
};

const CAT_COLOR: Record<string, string> = {
  resultado: "#34d399", lesao: "#f87171", transferencia: "#60a5fa", renovacao: "#c084fc",
  treino: "#22d3ee", conquista: "#fbbf24", base: "#2dd4bf", geral: "rgba(255,255,255,0.45)",
};

// Custom portals — DB-backed (shared with the Config tab), like the manager.
// A legacy localStorage list is migrated to the DB on first load.
interface CustomPortal { id: string; name: string; handle: string; tone: string; photo?: string; desc?: string }
const PORTAL_DEFAULT_PHOTO: Record<string, string> = { tnt: "/portals/tnt-sports.jpg", espn: "/portals/espn.jpg" };
const TONES = ["jornalistico", "apaixonado", "critico", "humoristico", "ironico", "serio", "agressivo"];
const TONE_LABEL: Record<string, Record<Lang, string>> = {
  jornalistico: { pt: "Jornalístico", en: "Journalistic", de: "Journalistisch", es: "Periodístico" },
  apaixonado: { pt: "Apaixonado", en: "Passionate", de: "Leidenschaftlich", es: "Apasionado" },
  critico: { pt: "Crítico", en: "Critical", de: "Kritisch", es: "Crítico" },
  humoristico: { pt: "Humorístico", en: "Humorous", de: "Humorvoll", es: "Humorístico" },
  ironico: { pt: "Irônico", en: "Ironic", de: "Ironisch", es: "Irónico" },
  serio: { pt: "Sério", en: "Serious", de: "Ernst", es: "Serio" },
  agressivo: { pt: "Agressivo", en: "Aggressive", de: "Aggressiv", es: "Agresivo" },
};
function portalsKey(careerId: number) { return `fc-player-news-portals-${careerId}`; }
function loadLegacyPortals(careerId: number): CustomPortal[] { try { return JSON.parse(localStorage.getItem(portalsKey(careerId)) || "[]") as CustomPortal[]; } catch { return []; } }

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

function Avatar({ name, color, bg, size = 40, photo }: { name: string; color: string; bg: string; size?: number; photo?: string }) {
  const [err, setErr] = useState(false);
  if (photo && !err) {
    return <img src={photo} alt={name} onError={() => setErr(true)} style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, objectFit: "cover" }} />;
  }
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

function Post({ p, lang, photo, onFav, onDelete }: { p: PlayerNewsPost; lang: Lang; photo?: string; onFav: () => void; onDelete: () => void }) {
  const t = T[lang] ?? T.pt;
  const ss = SOURCE_STYLE[p.source] ?? SOURCE_STYLE.fanpage;
  const [open, setOpen] = useState(false);
  const comments = useMemo<PlayerNewsComment[]>(() => { try { return JSON.parse(p.commentsJson || "[]") as PlayerNewsComment[]; } catch { return []; } }, [p.commentsJson]);
  const catColor = CAT_COLOR[p.category] ?? CAT_COLOR.geral;
  const catLabel = CAT_LABEL[p.category]?.[lang] ?? p.category;

  return (
    <article className="rounded-2xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 pt-3.5">
        <Avatar name={p.sourceName || ss.name} color={ss.color} bg={ss.bg} photo={photo} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-white font-bold text-sm truncate">{p.sourceName || ss.name}</span>
            <span style={{ color: ss.color, fontSize: 12 }}>{t.verified}</span>
            {p.postTag === "rumor" && <span className="px-1.5 py-0.5 rounded text-[9px] font-black" style={{ background: "rgba(168,85,247,0.18)", color: "#c084fc" }}>{t.rumor}</span>}
          </div>
          <span className="text-white/30 text-xs">{p.sourceHandle} · {timeAgo(p.createdAt, lang)}</span>
        </div>
        {p.category && <span className="px-2.5 py-1 rounded-full text-[11px] font-bold flex-shrink-0" style={{ background: `${catColor}1f`, color: catColor }}>{catLabel}</span>}
      </div>

      {/* Image / Video */}
      {p.imageUrl && <img src={p.imageUrl.startsWith("http") ? p.imageUrl : `/api/storage${p.imageUrl}`} alt="" className="w-full mt-3" style={{ maxHeight: 360, objectFit: "cover" }} loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
      {p.videoUrl && <video src={p.videoUrl.startsWith("http") ? p.videoUrl : `/api/storage${p.videoUrl}`} controls className="w-full mt-3" style={{ maxHeight: 360 }} />}

      {/* Content */}
      <div className="px-4 pt-3">
        <h3 className="text-white font-black text-[15px] leading-snug mb-1.5">{p.headline}</h3>
        <p className="text-white/65 text-sm leading-relaxed whitespace-pre-line">{p.body}</p>
      </div>

      {/* Engagement */}
      <div className="flex items-center gap-5 px-4 py-3 mt-1 text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
        <span>❤ {fmt(p.likes)}</span>
        <button onClick={() => comments.length && setOpen((o) => !o)} className="flex items-center gap-1.5 hover:text-white/70 transition-colors">💬 {fmt(p.commentsCount)}</button>
        <span>🔁 {fmt(p.sharesCount)}</span>
        <div className="ml-auto flex items-center gap-3">
          <button onClick={onFav} className="text-base leading-none" style={{ color: p.favorited ? "#fbbf24" : "rgba(255,255,255,0.3)" }}>{p.favorited ? "★" : "☆"}</button>
          <button onClick={onDelete} className="text-white/20 hover:text-red-400 text-base leading-none">🗑</button>
        </div>
      </div>

      {/* Comments (collapsed by default — open via 💬) */}
      {open && comments.length > 0 && (
        <div className="px-4 pb-4 flex flex-col gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: 12 }}>
          {comments.map((c, i) => <Comment key={i} c={c} />)}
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
  const [autoNews, setAutoNews] = useState(() => getPlayerAutoNewsEnabled(careerId));
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("todos");
  // generate form
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [desc, setDesc] = useState("");
  const [src, setSrc] = useState("auto");
  const [cat, setCat] = useState("auto");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualContent, setManualContent] = useState("");
  // custom portals — DB-backed, shared with the Config tab
  const [portals, setPortals] = useState<CustomPortal[]>([]);
  const [portalPhotos, setPortalPhotos] = useState<PlayerPortalPhotos>({});
  const [newPortal, setNewPortal] = useState(false);
  const [npName, setNpName] = useState("");
  const [npHandle, setNpHandle] = useState("");
  const [npTone, setNpTone] = useState("jornalistico");

  const loadDbPortals = useCallback(async () => {
    const dbPortals = await fetchPlayerPortals(careerId);
    setPortals(dbPortals.map((p) => ({ id: p.id, name: p.name, handle: portalHandle(p.name), tone: p.tone, photo: p.photo, desc: p.description })));
    setPortalPhotos(await fetchPlayerPortalPhotos(careerId));
  }, [careerId]);

  useEffect(() => {
    // One-time: move any legacy localStorage portals into the DB, then load.
    void (async () => {
      const legacy = loadLegacyPortals(careerId);
      if (legacy.length > 0) {
        for (const lp of legacy) {
          await createPlayerPortal(careerId, { name: lp.name, description: `Cobertura da carreira de ${career?.playerName ?? "atleta"}`, tone: (lp.tone || "jornalistico") as PortalTone });
        }
        try { localStorage.removeItem(portalsKey(careerId)); } catch { /* ignore */ }
      }
      await loadDbPortals();
    })();
    const h = () => { void loadDbPortals(); };
    window.addEventListener(PLAYER_PORTALS_EVENT, h);
    return () => window.removeEventListener(PLAYER_PORTALS_EVENT, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerId, loadDbPortals]);

  // Photo for a post's avatar: custom portals match by sourceName, fixed
  // sources use the configured photo (or the bundled default art).
  const photoFor = useCallback((p: PlayerNewsPost): string | undefined => {
    if (p.source === "custom") return portals.find((cp) => cp.name === p.sourceName)?.photo;
    return portalPhotos[p.source as keyof PlayerPortalPhotos] ?? PORTAL_DEFAULT_PHOTO[p.source];
  }, [portals, portalPhotos]);
  // match attach
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [matchPicker, setMatchPicker] = useState(false);
  const [selMatch, setSelMatch] = useState<PlayerMatch | null>(null);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/news`);
      if (res.ok) { const data = await res.json() as { news: PlayerNewsPost[] }; setPosts(data.news); }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);
  useEffect(() => { void fetchPosts(); }, [fetchPosts]);

  const openModal = () => {
    setModal(true); setError("");
    // load the player's matches for the attach picker
    playerRawFetch(`/api/player/${careerId}/matches`).then(r => r.ok ? r.json() : { matches: [] }).then((d: { matches: PlayerMatch[] }) => setMatches(d.matches ?? [])).catch(() => {});
  };

  const upload = async (file: File, kind: "file" | "video"): Promise<string | null> => {
    try {
      const form = new FormData(); form.append("file", file);
      const folder = kind === "video" ? "player-news-video" : "player-news";
      const ep = kind === "video" ? "video" : "file";
      const res = await playerRawFetch(`/api/storage/uploads/${ep}?folder=${folder}`, { method: "POST", body: form });
      if (res.ok) { const d = await res.json() as { url: string }; return d.url; }
    } catch { /* ignore */ }
    return null;
  };
  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (e.target) e.target.value = ""; if (!file) return;
    setUploading(true); const url = await upload(file, "file"); if (url) setImageUrl(url); setUploading(false);
  };
  const handleVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (e.target) e.target.value = ""; if (!file) return;
    setUploadingVideo(true); const url = await upload(file, "video"); if (url) setVideoUrl(url); setUploadingVideo(false);
  };

  const createPortal = async () => {
    if (!npName.trim()) return;
    const { portal, error: portalErr } = await createPlayerPortal(careerId, {
      name: npName.trim(),
      description: `Cobertura da carreira de ${career?.playerName ?? "atleta"}`,
      tone: (npTone || "jornalistico") as PortalTone,
    });
    if (!portal) { setError(portalErr ?? t.error); return; }
    const p: CustomPortal = { id: portal.id, name: portal.name, handle: npHandle.trim() || portalHandle(portal.name), tone: portal.tone, photo: portal.photo };
    setPortals((prev) => [...prev, p]);
    setSrc(p.id); setNewPortal(false); setNpName(""); setNpHandle(""); setNpTone("jornalistico"); setError("");
  };

  const resetForm = () => { setDesc(""); setImageUrl(""); setVideoUrl(""); setSrc("auto"); setCat("auto"); setSelMatch(null); setManualTitle(""); setManualContent(""); setMode("auto"); };

  const handleGenerate = async () => {
    setGenerating(true); setError("");
    const portal = portals.find(p => p.id === src);
    const sourceField = portal ? "custom" : src;
    const portalFields = portal ? { portalName: portal.name, portalHandle: portal.handle, portalTone: portal.tone, portalDesc: portal.desc ?? "" } : {};
    try {
      const body = mode === "manual"
        ? { manual: true, title: manualTitle, content: manualContent, source: sourceField, ...portalFields, category: cat, imageUrl, videoUrl, matchId: selMatch?.id ?? 0, lang, seasonYear: career?.currentSeason ?? "" }
        : { description: desc, source: sourceField, ...portalFields, category: cat, imageUrl, videoUrl, matchId: selMatch?.id ?? 0, lang, seasonYear: career?.currentSeason ?? "" };
      const res = await playerRawFetch(`/api/player/${careerId}/news/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) { const d = await res.json() as { post: PlayerNewsPost }; setPosts((p) => [d.post, ...p]); setModal(false); resetForm(); }
      else {
        const d = await res.json().catch(() => ({})) as { error?: string; code?: string };
        if (d.code === "PLAN_LIMIT_REACHED") trackEvent("plan_limit_hit", { feature: "player_news" });
        setError(d.code === "PLAN_LIMIT_REACHED" && d.error ? d.error : t.error);
      }
    } catch { setError(t.error); }
    finally { setGenerating(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete news?" : lang === "es" ? "¿Eliminar noticia?" : lang === "de" ? "Nachricht löschen?" : "Excluir notícia?")) return;
    try { await playerRawFetch(`/api/player/${careerId}/news/${id}`, { method: "DELETE" }); setPosts((p) => p.filter(x => x.id !== id)); } catch { /* ignore */ }
  };
  const toggleFav = async (p: PlayerNewsPost) => {
    const next = !p.favorited;
    setPosts((arr) => arr.map(x => x.id === p.id ? { ...x, favorited: next } : x));
    try { await playerRawFetch(`/api/player/${careerId}/news/${p.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favorited: next }) }); } catch { /* ignore */ }
  };

  const lAll = lang === "en" ? "All" : lang === "de" ? "Alle" : "Todos";
  const lFav = lang === "en" ? "Favorites" : lang === "de" ? "Favoriten" : lang === "es" ? "Favoritos" : "Favoritas";
  const lSearch = lang === "en" ? "Search by title or description…" : lang === "de" ? "Nach Titel oder Beschreibung suchen…" : lang === "es" ? "Buscar por título o descripción…" : "Buscar por título ou descrição…";
  const chips = [
    { key: "favoritas", label: `⭐ ${lFav}` },
    { key: "todos", label: lAll },
    { key: "fanpage", label: SOURCE_STYLE.fanpage.name },
    { key: "tnt", label: SOURCE_STYLE.tnt.name },
    { key: "espn", label: SOURCE_STYLE.espn.name },
    ...portals.map((p) => ({ key: `custom:${p.name}`, label: p.name })),
  ];
  const filtered = useMemo(() => {
    let arr = posts;
    if (filter === "favoritas") arr = arr.filter((p) => p.favorited);
    else if (filter !== "todos") {
      if (filter.startsWith("custom:")) { const n = filter.slice(7); arr = arr.filter((p) => p.source === "custom" && p.sourceName === n); }
      else arr = arr.filter((p) => p.source === filter);
    }
    const q = search.trim().toLowerCase();
    if (q) arr = arr.filter((p) => p.headline.toLowerCase().includes(q) || p.body.toLowerCase().includes(q));
    return arr;
  }, [posts, filter, search]);

  return (
    <div className="px-4 sm:px-5 py-5 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-white font-black text-lg uppercase tracking-wide">{t.title}</h2>
          {posts.length > 0 && <span className="px-2 py-0.5 rounded-full text-xs font-black" style={{ background: `rgba(${G_RGB},0.14)`, color: G }}>{posts.length}</span>}
        </div>
        <button onClick={openModal} className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-sm flex-shrink-0" style={{ background: G, color: "#09090f" }}>✨ {t.modalTitle}</button>
      </div>

      {/* Auto-news toggle: media reaction generated after every registered match */}
      <div className="flex items-center justify-between gap-3 mb-3 px-3.5 py-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="min-w-0">
          <p className="text-white/75 text-xs font-bold">⚡ {t.autoNews}</p>
          <p className="text-white/30 text-[10.5px] leading-snug">{t.autoNewsSub}</p>
        </div>
        <button
          onClick={() => { const next = !autoNews; setAutoNews(next); setPlayerAutoNewsEnabled(careerId, next); }}
          role="switch" aria-checked={autoNews}
          className="flex-shrink-0 rounded-full transition-all"
          style={{ width: 42, height: 24, padding: 3, background: autoNews ? `rgba(${G_RGB},0.9)` : "rgba(255,255,255,0.12)" }}
        >
          <div className="rounded-full transition-transform" style={{ width: 18, height: 18, background: "white", transform: autoNews ? "translateX(18px)" : "translateX(0)" }} />
        </button>
      </div>

      {/* Search */}
      <div className="relative mb-3">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 text-sm">🔍</span>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={lSearch} className="w-full pl-9 pr-3 py-2.5 rounded-xl text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }} />
      </div>

      {/* Filter chips */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" as const }}>
        {chips.map((c) => {
          const active = filter === c.key;
          const isFav = c.key === "favoritas";
          return (
            <button key={c.key} onClick={() => setFilter(c.key)} className="px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex-shrink-0" style={{ background: active ? (isFav ? "rgba(234,179,8,0.18)" : `rgba(${G_RGB},0.18)`) : "rgba(255,255,255,0.05)", color: active ? (isFav ? "#fbbf24" : G) : "rgba(255,255,255,0.4)", border: active ? `1px solid ${isFav ? "rgba(234,179,8,0.35)" : `rgba(${G_RGB},0.3)`}` : "1px solid transparent" }}>{c.label}</button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex justify-center p-10"><div className="animate-spin" style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-4xl mb-3">📰</div>
          <p className="text-white/40 text-sm font-semibold">{posts.length === 0 ? t.noData : t.noFilter ?? t.noData}</p>
          {posts.length === 0 && <p className="text-white/25 text-xs mt-1">{t.noDataSub}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtered.map((p) => <Post key={p.id} p={p} lang={lang} photo={photoFor(p)} onFav={() => void toggleFav(p)} onDelete={() => void handleDelete(p.id)} />)}
        </div>
      )}

      {/* Generate modal — manager-style */}
      {modal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(12px)", paddingTop: "max(16px, env(safe-area-inset-top))" }} onClick={(e) => { if (e.target === e.currentTarget) setModal(false); }}>
          <div className="w-full max-w-md rounded-2xl overflow-hidden flex flex-col" style={{ background: "#0b0b12", border: "1px solid rgba(255,255,255,0.1)", maxHeight: "calc(100vh - 32px)" }}>
            <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <h3 className="text-white font-black">{t.modalTitle}</h3>
              <button onClick={() => setModal(false)} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1">
              {/* Mode toggle */}
              <div className="flex gap-2">
                {(["auto", "manual"] as const).map((m) => (
                  <button key={m} onClick={() => setMode(m)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold" style={{ background: mode === m ? (m === "auto" ? "rgba(234,179,8,0.16)" : `rgba(${G_RGB},0.14)`) : "rgba(255,255,255,0.05)", color: mode === m ? (m === "auto" ? "#fbbf24" : G) : "rgba(255,255,255,0.4)", border: mode === m ? `1px solid ${m === "auto" ? "#fbbf2455" : `rgba(${G_RGB},0.3)`}` : "1px solid transparent" }}>
                    {m === "auto" ? `✨ ${t.modeAuto}` : `✏️ ${t.modeManual}`}
                  </button>
                ))}
              </div>

              {/* Description (auto) or title+content (manual) */}
              {mode === "auto" ? (
                <div>
                  <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.desc}</label>
                  <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder={t.descPH} className="w-full px-3 py-2.5 rounded-xl text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", resize: "none" }} />
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.titleL}</label>
                    <input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} className="w-full px-3 py-2.5 rounded-xl text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
                  </div>
                  <div>
                    <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.contentL}</label>
                    <textarea value={manualContent} onChange={(e) => setManualContent(e.target.value)} rows={4} placeholder={t.contentPH} className="w-full px-3 py-2.5 rounded-xl text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", resize: "none" }} />
                  </div>
                </>
              )}

              {/* Portal */}
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.portal}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {["auto", "fanpage", "tnt", "espn"].map((s) => {
                    const active = src === s; const ss = SOURCE_STYLE[s];
                    return <button key={s} onClick={() => setSrc(s)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: active ? (ss?.bg ?? "rgba(234,179,8,0.16)") : "rgba(255,255,255,0.05)", color: active ? (ss?.color ?? "#fbbf24") : "rgba(255,255,255,0.4)", border: active ? `1px solid ${ss?.color ?? "#fbbf24"}55` : "1px solid transparent" }}>{s === "auto" ? `✨ ${t.auto}` : (ss?.name ?? s)}</button>;
                  })}
                  {portals.map((p) => {
                    const active = src === p.id;
                    return <button key={p.id} onClick={() => setSrc(p.id)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: active ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.05)", color: active ? G : "rgba(255,255,255,0.55)", border: active ? `1px solid rgba(${G_RGB},0.4)` : "1px solid transparent" }}>{p.name}</button>;
                  })}
                  <button onClick={() => setNewPortal(v => !v)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.4)", border: "1px dashed rgba(255,255,255,0.18)" }}>＋ {t.newPortal}</button>
                </div>
                {newPortal && (
                  <div className="mt-2 p-3 rounded-xl space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
                    <input value={npName} onChange={(e) => setNpName(e.target.value)} placeholder={t.portalNamePH} className="w-full px-2.5 py-2 rounded-lg text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
                    <input value={npHandle} onChange={(e) => setNpHandle(e.target.value)} placeholder={t.handlePH} className="w-full px-2.5 py-2 rounded-lg text-white text-sm" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
                    <div className="flex gap-1 flex-wrap">
                      {TONES.map((tn) => <button key={tn} onClick={() => setNpTone(tn)} className="px-2 py-1 rounded-md text-[11px] font-semibold" style={{ background: npTone === tn ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.05)", color: npTone === tn ? G : "rgba(255,255,255,0.4)" }}>{TONE_LABEL[tn][lang]}</button>)}
                    </div>
                    <button onClick={() => void createPortal()} disabled={!npName.trim()} className="w-full py-2 rounded-lg text-xs font-bold disabled:opacity-40" style={{ background: G, color: "#09090f" }}>{t.savePortal}</button>
                  </div>
                )}
              </div>

              {/* Category */}
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.category}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {CATEGORIES.map((c) => (
                    <button key={c} onClick={() => setCat(c)} className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: cat === c ? (c === "auto" ? "rgba(234,179,8,0.16)" : `rgba(${G_RGB},0.16)`) : "rgba(255,255,255,0.05)", color: cat === c ? (c === "auto" ? "#fbbf24" : G) : "rgba(255,255,255,0.4)" }}>{CAT_LABEL[c][lang]}</button>
                  ))}
                </div>
              </div>

              {/* Attach match */}
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.matchLabel}</label>
                {selMatch ? (
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl" style={{ background: `rgba(${G_RGB},0.06)`, border: `1px solid rgba(${G_RGB},0.2)` }}>
                    <span className="text-sm flex-shrink-0">⚽</span>
                    <span className="text-white text-xs font-semibold flex-1 min-w-0 truncate">vs {selMatch.opponentName} · {selMatch.myGoals}–{selMatch.opponentGoals} · {selMatch.competition || ""}</span>
                    <button onClick={() => setSelMatch(null)} className="text-white/30 hover:text-red-400 text-xs flex-shrink-0">{t.remove}</button>
                  </div>
                ) : matchPicker ? (
                  <div className="rounded-xl max-h-44 overflow-y-auto" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
                    {matches.length === 0 ? <p className="text-white/25 text-xs text-center py-4">{t.noMatchesShort}</p> : matches.slice(0, 40).map((m) => (
                      <button key={m.id} onClick={() => { setSelMatch(m); setMatchPicker(false); }} className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 flex items-center gap-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                        <span style={{ color: m.result === "vitoria" ? G : m.result === "derrota" ? "#f87171" : "#fbbf24", fontWeight: 900 }}>{m.myGoals}–{m.opponentGoals}</span>
                        <span className="text-white/70 truncate">vs {m.opponentName}</span>
                        <span className="text-white/25 ml-auto flex-shrink-0">{m.date}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button onClick={() => setMatchPicker(true)} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm text-white/40" style={{ background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.15)" }}>＋ {t.attachMatch}</button>
                )}
              </div>

              {/* Photo */}
              <div>
                <label className="text-white/45 text-xs font-medium block mb-1.5 uppercase tracking-wider">{t.image}</label>
                {imageUrl ? (
                  <div className="relative">
                    <img src={imageUrl.startsWith("http") ? imageUrl : `/api/storage${imageUrl}`} alt="" className="w-full rounded-xl" style={{ maxHeight: 160, objectFit: "cover" }} />
                    <button onClick={() => setImageUrl("")} className="absolute top-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center text-white" style={{ background: "rgba(0,0,0,0.6)" }}>×</button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 py-3 rounded-xl cursor-pointer text-sm text-white/40" style={{ background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.15)" }}>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleImage(e)} />
                    🖼️ {uploading ? t.uploading : t.addImage}
                  </label>
                )}
              </div>

              {/* Video */}
              <div>
                {videoUrl ? (
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)" }}>
                    <span>🎬</span><span className="text-white/60 text-xs flex-1 truncate">{videoUrl.split("/").pop()}</span>
                    <button onClick={() => setVideoUrl("")} className="text-white/30 hover:text-red-400 text-xs">{t.remove}</button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 py-3 rounded-xl cursor-pointer text-sm text-white/40" style={{ background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.15)" }}>
                    <input type="file" accept="video/*" className="hidden" onChange={(e) => void handleVideo(e)} />
                    🎥 {uploadingVideo ? t.uploadingVideo : t.video}
                  </label>
                )}
              </div>

              {error && <p className="text-red-400 text-xs">{error}</p>}
            </div>
            <div className="px-5 py-4 flex gap-3 flex-shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
              <button onClick={() => setModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/5">{t.cancel}</button>
              <button onClick={() => void handleGenerate()} disabled={generating || uploading || uploadingVideo || (mode === "manual" && !manualContent.trim())} className="flex-1 py-2.5 rounded-xl text-sm font-black disabled:opacity-50" style={{ background: G, color: "#09090f" }}>{generating ? t.generating : mode === "manual" ? `✏️ ${t.publish}` : `✨ ${t.create}`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
