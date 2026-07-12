import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import { trackEvent } from "@/lib/routeSync";
import type { PlayerTweet, PlayerTweetReply, PlayerCareer, PlayerMatch } from "@/types/player";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const GOLD = "#ffd24a";


interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

const T: Record<Lang, Record<string, string>> = {
  pt: { placeholder: "O que está acontecendo?", post: "Postar", posting: "Postando…", generate: "Gerar tweets", generating: "Gerando…", noData: "Nada por aqui ainda", noDataSub: "Poste algo ou gere a repercussão sobre você", error: "Erro. Tente novamente.", attach: "Anexar partida", you: "você", reposted: "Você repostou", noMatches: "Sem partidas", responses: "Ver respostas", photo: "Foto", uploading: "Enviando foto…", photoErr: "Falha ao enviar a foto." },
  en: { placeholder: "What's happening?", post: "Post", posting: "Posting…", generate: "Generate tweets", generating: "Generating…", noData: "Nothing here yet", noDataSub: "Post something or generate buzz about you", error: "Error. Try again.", attach: "Attach match", you: "you", reposted: "You reposted", noMatches: "No matches", responses: "View replies", photo: "Photo", uploading: "Uploading photo…", photoErr: "Photo upload failed." },
  de: { placeholder: "Was läuft?", post: "Posten", posting: "Poste…", generate: "Tweets erstellen", generating: "Erstelle…", noData: "Hier ist noch nichts", noDataSub: "Poste etwas oder erzeuge Wirbel um dich", error: "Fehler. Erneut versuchen.", attach: "Spiel anhängen", you: "du", reposted: "Du hast repostet", noMatches: "Keine Spiele", responses: "Antworten ansehen", photo: "Foto", uploading: "Lade Foto hoch…", photoErr: "Foto-Upload fehlgeschlagen." },
  es: { placeholder: "¿Qué está pasando?", post: "Publicar", posting: "Publicando…", generate: "Generar tweets", generating: "Generando…", noData: "Nada por aquí aún", noDataSub: "Publica algo o genera la repercusión sobre ti", error: "Error. Inténtalo de nuevo.", attach: "Adjuntar partido", you: "tú", reposted: "Has reposteado", noMatches: "Sin partidos", responses: "Ver respuestas", photo: "Foto", uploading: "Subiendo foto…", photoErr: "Error al subir la foto." },
};

const PERSONA: Record<string, string> = {
  self: GOLD, fa: G, fan: G, rival: "#fb923c", jornalista: "#60a5fa", journalist: "#60a5fa", analista: "#c084fc", companheiro: "#2dd4bf", teammate: "#2dd4bf", neutro: "rgba(255,255,255,0.45)",
};
function pcolor(type: string) { return PERSONA[(type ?? "").toLowerCase()] ?? "rgba(255,255,255,0.5)"; }
function fmt(n: number): string { if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M"; if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k"; return String(n); }
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join(""); }

function Avatar({ name, color, size = 40 }: { name: string; color: string; size?: number }) {
  return <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, background: `${color}26`, color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.36 }}>{initials(name) || "?"}</div>;
}
function Check({ color }: { color: string }) { return <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 flex-shrink-0" style={{ color }} fill="currentColor"><path d="M22.5 12.5c0-1.58-.875-2.95-2.148-3.6.154-.435.238-.905.238-1.4 0-2.21-1.71-3.998-3.818-3.998-.47 0-.92.084-1.336.25C14.818 2.415 13.51 1.5 12 1.5s-2.816.917-3.437 2.25c-.415-.165-.866-.25-1.336-.25-2.11 0-3.818 1.79-3.818 4 0 .495.083.964.237 1.4-1.272.65-2.147 2.018-2.147 3.6 0 1.495.782 2.798 1.943 3.486-.06.295-.092.6-.092.914 0 2.21 1.708 4 3.818 4 .47 0 .92-.086 1.335-.25.62 1.334 1.926 2.25 3.437 2.25 1.512 0 2.818-.916 3.437-2.25.415.163.865.248 1.336.248 2.11 0 3.818-1.79 3.818-4 0-.31-.03-.616-.09-.911 1.16-.688 1.943-1.99 1.943-3.487zm-6.616-3.59l-4.5 6.5a.75.75 0 01-1.116.117l-2.5-2.5a.75.75 0 011.06-1.06l1.86 1.858 3.98-5.752a.75.75 0 011.216.877z" /></svg>; }

function ReplyRow({ r }: { r: PlayerTweetReply }) {
  const c = pcolor(r.authorType);
  return (
    <div className="flex gap-2.5">
      <Avatar name={r.authorName || r.authorHandle} color={c} size={30} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-white text-xs font-bold">{r.authorName}</span>
          {r.verified && <Check color={c} />}
          <span className="text-white/30 text-[11px]">{r.authorHandle}</span>
        </div>
        <p className="text-white/70 text-[13px] leading-snug mt-0.5">{r.content}</p>
        {r.likes > 0 && <span className="text-white/25 text-[10px]">❤ {fmt(r.likes)}</span>}
      </div>
    </div>
  );
}

function TweetCard({ t, lang, onLike, onRepost, onDelete }: { t: PlayerTweet; lang: Lang; onLike: () => void; onRepost: () => void; onDelete: () => void }) {
  const tl = T[lang] ?? T.pt;
  const [open, setOpen] = useState(false);
  const c = t.isUser ? GOLD : pcolor(t.authorType);
  const replies = useMemo<PlayerTweetReply[]>(() => { try { return JSON.parse(t.repliesJson || "[]") as PlayerTweetReply[]; } catch { return []; } }, [t.repliesJson]);

  return (
    <article className="px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", background: t.isUser ? "rgba(255,210,74,0.04)" : "transparent" }}>
      {t.reposted && <p className="text-white/30 text-[11px] mb-1.5 pl-9">🔁 {tl.reposted}</p>}
      <div className="flex gap-3">
        <Avatar name={t.authorName || t.authorHandle} color={c} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-white text-sm font-bold truncate">{t.authorName}</span>
            {t.verified && <Check color={c} />}
            {t.isUser && <span className="text-[10px] px-1.5 py-0.5 rounded font-black" style={{ background: `${GOLD}26`, color: GOLD }}>{tl.you}</span>}
            <span className="text-white/30 text-xs truncate">{t.authorHandle} · {t.date}</span>
            <button onClick={onDelete} className="ml-auto text-white/20 hover:text-red-400 text-base px-2 py-1 -my-1" style={{ minWidth: 36, minHeight: 36 }}>×</button>
          </div>
          <p className="text-white/85 text-sm leading-relaxed mt-1 whitespace-pre-line">{t.content}</p>
          {t.photoUrl && (
            <img src={t.photoUrl} alt="" loading="lazy" className="mt-2 rounded-2xl w-full object-cover" style={{ maxHeight: 320, border: "1px solid rgba(255,255,255,0.08)" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
          )}
          <div className="flex items-center gap-6 mt-2.5 text-xs">
            <button onClick={() => replies.length && setOpen((o) => !o)} className="flex items-center gap-1.5 text-white/35 hover:text-blue-400 transition-colors py-2 -my-2 px-1" style={{ minHeight: 40 }}>💬 {fmt(t.replies || replies.length)}</button>
            <button onClick={onRepost} className="flex items-center gap-1.5 transition-colors py-2 -my-2 px-1" style={{ color: t.reposted ? G : "rgba(255,255,255,0.35)", minHeight: 40 }}>🔁 {fmt(t.retweets)}</button>
            <button onClick={onLike} className="flex items-center gap-1.5 transition-colors py-2 -my-2 px-1" style={{ color: t.liked ? "#f43f5e" : "rgba(255,255,255,0.35)", minHeight: 40 }}>{t.liked ? "❤️" : "🤍"} {fmt(t.likes)}</button>
          </div>
          {replies.length > 0 && (
            <div className="mt-3">
              {!open ? (
                <button onClick={() => setOpen(true)} className="text-xs font-semibold" style={{ color: "#60a5fa" }}>{tl.responses} ({replies.length})</button>
              ) : (
                <div className="flex flex-col gap-3 pt-1" style={{ borderLeft: "2px solid rgba(255,255,255,0.06)", paddingLeft: 12 }}>
                  {replies.map((r, i) => <ReplyRow key={i} r={r} />)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function PlayerTwitterFeed({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [tweets, setTweets] = useState<PlayerTweet[]>([]);
  const [loading, setLoading] = useState(true);
  const [composer, setComposer] = useState("");
  const [posting, setPosting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [matchPicker, setMatchPicker] = useState(false);
  const [selMatch, setSelMatch] = useState<PlayerMatch | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickPhoto = async (file: File | null) => {
    if (!file) return;
    setPhotoUploading(true); setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      // Content-Type is intentionally omitted so the browser sets the
      // multipart boundary; playerRawFetch only injects the auth header.
      const res = await playerRawFetch(`/api/storage/uploads/file?folder=uploads`, { method: "POST", body: fd });
      if (!res.ok) { setError(t.photoErr); return; }
      const d = await res.json() as { url?: string };
      if (d.url) setPhotoUrl(d.url); else setError(t.photoErr);
    } catch { setError(t.photoErr); }
    finally { setPhotoUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const fetchTweets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/tweets`);
      if (res.ok) { const d = await res.json() as { tweets: PlayerTweet[] }; setTweets(d.tweets); setError(""); }
      else setError(t.error);
    } catch { setError(t.error); }
    finally { setLoading(false); }
  }, [careerId]);
  useEffect(() => { void fetchTweets(); }, [fetchTweets]);
  useEffect(() => { playerRawFetch(`/api/player/${careerId}/matches`).then(r => r.ok ? r.json() : { matches: [] }).then((d: { matches: PlayerMatch[] }) => setMatches(d.matches ?? [])).catch(() => {}); }, [careerId]);

  const post = async () => {
    if (!composer.trim() && !photoUrl) return;
    setPosting(true); setError("");
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/tweets/post`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: composer, lang, seasonYear: career?.currentSeason ?? "", photoUrl }) });
      if (res.ok) { const d = await res.json() as { tweet: PlayerTweet }; setTweets((p) => [d.tweet, ...p]); setComposer(""); setPhotoUrl(""); } else setError(t.error);
    } catch { setError(t.error); } finally { setPosting(false); }
  };

  const generate = async () => {
    setGenerating(true); setError("");
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/tweets/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ matchId: selMatch?.id ?? 0, lang, seasonYear: career?.currentSeason ?? "" }) });
      if (res.ok) { const d = await res.json() as { tweets: PlayerTweet[] }; setTweets((p) => [...d.tweets, ...p]); setSelMatch(null); }
      else {
        // Surface the daily AI limit instead of a generic retry message.
        const d = await res.json().catch(() => ({})) as { code?: string; error?: string };
        if (d.code === "PLAN_LIMIT_REACHED") trackEvent("plan_limit_hit", { feature: "social_generate" });
        setError(d.code === "PLAN_LIMIT_REACHED" && d.error ? d.error : t.error);
      }
    } catch { setError(t.error); } finally { setGenerating(false); }
  };

  const patch = async (tw: PlayerTweet, body: { liked?: boolean; reposted?: boolean }) => {
    setTweets((p) => p.map((x) => x.id === tw.id ? {
      ...x,
      ...(body.liked != null ? { liked: body.liked, likes: Math.max(0, x.likes + (body.liked ? 1 : -1)) } : {}),
      ...(body.reposted != null ? { reposted: body.reposted, retweets: Math.max(0, x.retweets + (body.reposted ? 1 : -1)) } : {}),
    } : x));
    try { await playerRawFetch(`/api/player/${careerId}/tweets/${tw.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { /* ignore */ }
  };
  const del = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete post?" : lang === "de" ? "Beitrag löschen?" : lang === "es" ? "¿Eliminar publicación?" : "Excluir publicação?")) return;
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/tweets/${id}`, { method: "DELETE" });
      if (res.ok) setTweets((p) => p.filter((x) => x.id !== id)); else setError(t.error);
    } catch { setError(t.error); }
  };

  return (
    <div className="max-w-xl mx-auto">
      {/* Composer */}
      <div className="px-4 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="flex gap-3">
          <Avatar name={career?.playerName ?? "?"} color={GOLD} />
          <div className="flex-1 min-w-0">
            <textarea value={composer} onChange={(e) => setComposer(e.target.value)} rows={2} maxLength={280} placeholder={t.placeholder} className="w-full bg-transparent text-white text-base focus:outline-none resize-none" />
            {photoUrl && (
              <div className="relative mt-1 mb-1" style={{ maxWidth: 260 }}>
                <img src={photoUrl} alt="" className="rounded-xl w-full object-cover" style={{ maxHeight: 180, border: "1px solid rgba(255,255,255,0.1)" }} />
                <button onClick={() => setPhotoUrl("")} className="absolute -top-2 -right-2 w-7 h-7 rounded-full text-white text-sm font-bold" style={{ background: "rgba(0,0,0,0.75)", border: "1px solid rgba(255,255,255,0.2)" }}>×</button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pickPhoto(e.target.files?.[0] ?? null)} />
            <div className="flex items-center justify-between mt-1 gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <button onClick={() => fileRef.current?.click()} disabled={photoUploading || posting} className="text-xs font-bold flex items-center gap-1 disabled:opacity-40 py-2 pr-2" style={{ color: "#60a5fa", minHeight: 40 }}>
                  📷 {photoUploading ? t.uploading : t.photo}
                </button>
                <span className="text-white/25 text-xs">{composer.length}/280</span>
              </div>
              <button onClick={() => void post()} disabled={(!composer.trim() && !photoUrl) || posting || photoUploading} className="px-4 py-1.5 rounded-full font-bold text-sm disabled:opacity-40" style={{ background: GOLD, color: "#09090f" }}>{posting ? t.posting : t.post}</button>
            </div>
          </div>
        </div>
      </div>

      {/* Generate bar */}
      <div className="px-4 py-2.5 flex items-center gap-2 flex-wrap" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <button onClick={() => void generate()} disabled={generating} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold disabled:opacity-50" style={{ background: "rgba(0,230,118,0.14)", color: G, border: "1px solid rgba(0,230,118,0.3)" }}>✨ {generating ? t.generating : t.generate}</button>
        {selMatch ? (
          <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs" style={{ background: "rgba(96,165,250,0.12)", color: "#60a5fa", border: "1px solid rgba(96,165,250,0.25)" }}>
            ⚽ vs {selMatch.opponentName} {selMatch.myGoals}–{selMatch.opponentGoals}
            <button onClick={() => setSelMatch(null)} className="text-white/40 hover:text-red-400">×</button>
          </span>
        ) : (
          <div className="relative">
            <button onClick={() => setMatchPicker((v) => !v)} className="px-3 py-1.5 rounded-full text-xs font-semibold" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.45)" }}>📎 {t.attach}</button>
            {matchPicker && (
              <div className="absolute left-0 top-full mt-1 z-30 rounded-xl py-1 max-h-56 overflow-y-auto" style={{ width: "min(16rem, calc(100vw - 48px))", background: "#12121c", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>
                {matches.length === 0 ? <p className="text-white/25 text-xs text-center py-3">{t.noMatches}</p> : matches.slice(0, 40).map((m) => (
                  <button key={m.id} onClick={() => { setSelMatch(m); setMatchPicker(false); }} className="w-full text-left px-3 py-1.5 text-xs hover:bg-white/5 flex items-center gap-2">
                    <span style={{ color: m.result === "vitoria" ? G : m.result === "derrota" ? "#f87171" : "#fbbf24", fontWeight: 900 }}>{m.myGoals}–{m.opponentGoals}</span>
                    <span className="text-white/70 truncate">vs {m.opponentName}</span>
                    <span className="text-white/25 ml-auto">{m.date}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="text-red-400 text-xs px-4 py-2">{error}</p>}

      {/* Feed */}
      {loading ? (
        <div className="flex justify-center p-10"><div className="animate-spin" style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>
      ) : tweets.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-4xl mb-3">🐦</div>
          <p className="text-white/40 text-sm font-semibold">{t.noData}</p>
          <p className="text-white/25 text-xs mt-1">{t.noDataSub}</p>
        </div>
      ) : (
        <div>{tweets.map((tw) => <TweetCard key={tw.id} t={tw} lang={lang} onLike={() => void patch(tw, { liked: !tw.liked })} onRepost={() => void patch(tw, { reposted: !tw.reposted })} onDelete={() => void del(tw.id)} />)}</div>
      )}
    </div>
  );
}
