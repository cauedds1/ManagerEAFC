import { useState, useEffect, useCallback, useRef } from "react";
import type { PlayerTweet } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";
const X_BLUE = "#1d9bf0";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang }

const LABELS: Record<Lang, {
  title: string; generate: string; noData: string; generating: string; post: string; posting: string;
  placeholder: string; error: string; responses: string; likes: string; retweets: string; delete: string;
}> = {
  pt: { title: "Feed Social", generate: "Gerar Tweets", noData: "Nenhum tweet ainda", generating: "Gerando...", post: "Publicar", posting: "Publicando...", placeholder: "O que está acontecendo?", error: "Erro. Tente novamente.", responses: "respostas", likes: "curtidas", retweets: "retweets", delete: "Excluir" },
  en: { title: "Social Feed", generate: "Generate Tweets", noData: "No tweets yet", generating: "Generating...", post: "Post", posting: "Posting...", placeholder: "What's happening?", error: "Error. Try again.", responses: "replies", likes: "likes", retweets: "retweets", delete: "Delete" },
  de: { title: "Soziales Feed", generate: "Tweets generieren", noData: "Noch keine Tweets", generating: "Generiere...", post: "Posten", posting: "Poste...", placeholder: "Was ist los?", error: "Fehler. Erneut versuchen.", responses: "Antworten", likes: "Likes", retweets: "Retweets", delete: "Löschen" },
  es: { title: "Feed Social", generate: "Generar Tweets", noData: "Sin tweets aún", generating: "Generando...", post: "Publicar", posting: "Publicando...", placeholder: "¿Qué está pasando?", error: "Error. Inténtalo de nuevo.", responses: "respuestas", likes: "me gusta", retweets: "retweets", delete: "Eliminar" },
};

const AUTHOR_COLORS: Record<string, string> = {
  fã: "#fbbf24",
  fan: "#fbbf24",
  journalist: "#60a5fa",
  jornalista: "#60a5fa",
  rival: "#f87171",
  teammate: "#00e676",
  companheiro: "#00e676",
  coach: "#a78bfa",
  treinador: "#a78bfa",
};

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

function TweetCard({ tweet, onDelete, lang }: { tweet: PlayerTweet; onDelete: (id: number) => void; lang: Lang }) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [expanded, setExpanded] = useState(false);
  const authorColor = AUTHOR_COLORS[tweet.authorType?.toLowerCase()] ?? "rgba(255,255,255,0.7)";

  const responses = tweet.aiResponses ?? [];

  return (
    <div style={{ padding: "14px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ width: 36, height: 36, borderRadius: "50%", background: `${authorColor}20`, border: `1.5px solid ${authorColor}40`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>
          {tweet.authorType === "fã" || tweet.authorType === "fan" ? "👤" :
           tweet.authorType === "jornalista" || tweet.authorType === "journalist" ? "📰" :
           tweet.authorType === "rival" ? "⚔️" :
           tweet.authorType === "companheiro" || tweet.authorType === "teammate" ? "🤝" : "🎽"}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "white", fontWeight: 700, fontSize: 13 }}>{tweet.authorName}</span>
            <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>@{tweet.authorHandle}</span>
            <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10, marginLeft: "auto" }}>{tweet.date}</span>
          </div>
          <p style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, lineHeight: 1.5, marginTop: 4 }}>{tweet.content}</p>
          {/* Stats */}
          <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
            <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>❤️ {formatNumber(tweet.likes)}</span>
            <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>🔁 {formatNumber(tweet.retweets)}</span>
            {responses.length > 0 && (
              <button onClick={() => setExpanded(x => !x)} style={{ background: "none", border: "none", cursor: "pointer", color: X_BLUE, fontSize: 11 }}>
                💬 {responses.length} {t.responses}
              </button>
            )}
          </div>
        </div>
        <button onClick={() => onDelete(tweet.id)} style={{ width: 24, height: 24, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>×</button>
      </div>

      {/* AI Responses */}
      {expanded && responses.length > 0 && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", flexDirection: "column", gap: 8 }}>
          {responses.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, flexShrink: 0 }}>👤</div>
              <div style={{ flex: 1 }}>
                <span style={{ color: X_BLUE, fontSize: 11, fontWeight: 600 }}>@{r.handle}</span>
                <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, lineHeight: 1.4, marginTop: 2 }}>{r.content}</p>
                <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 10 }}>❤️ {r.likes}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* User post marker */}
      {tweet.userContent && (
        <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.1)` }}>
          <span style={{ color: G, fontSize: 10, fontWeight: 700 }}>✍️ </span>
          <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>{tweet.userContent}</span>
        </div>
      )}
    </div>
  );
}

export function PlayerTwitterFeed({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [tweets, setTweets] = useState<PlayerTweet[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [userPost, setUserPost] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const fetchTweets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/tweets`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { tweets: PlayerTweet[] };
        setTweets(data.tweets);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchTweets(); }, [fetchTweets]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError("");
    try {
      const res = await fetch(`/api/player/${careerId}/tweets/generate`, {
        method: "POST",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ lang }),
      });
      if (res.ok) {
        const data = await res.json() as { tweets: PlayerTweet[] };
        setTweets(p => [...data.tweets, ...p]);
      } else setError(t.error);
    } catch { setError(t.error); }
    finally { setGenerating(false); }
  };

  const handlePost = async () => {
    if (!userPost.trim()) return;
    setPosting(true);
    setError("");
    try {
      const res = await fetch(`/api/player/${careerId}/tweets/post`, {
        method: "POST",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ userContent: userPost, lang }),
      });
      if (res.ok) {
        const data = await res.json() as { tweet: PlayerTweet };
        setTweets(p => [data.tweet, ...p]);
        setUserPost("");
      } else setError(t.error);
    } catch { setError(t.error); }
    finally { setPosting(false); }
  };

  const handleDelete = async (id: number) => {
    try {
      await fetch(`/api/player/${careerId}/tweets/${id}`, { method: "DELETE", headers: authHeader() });
      setTweets(p => p.filter(x => x.id !== id));
    } catch { /* ignore */ }
  };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button onClick={() => void handleGenerate()} disabled={generating} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: generating ? 0.7 : 1 }}>
          {generating ? t.generating : "✨ " + t.generate}
        </button>
      </div>

      {/* User post box */}
      <div style={{ padding: "12px 14px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", marginBottom: 14 }}>
        <textarea
          ref={textareaRef}
          value={userPost}
          onChange={e => setUserPost(e.target.value)}
          placeholder={t.placeholder}
          maxLength={280}
          rows={3}
          style={{ width: "100%", background: "transparent", border: "none", outline: "none", color: "white", fontSize: 14, lineHeight: 1.5, resize: "none", fontFamily: "inherit", boxSizing: "border-box" }}
        />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
          <span style={{ color: userPost.length > 250 ? "#f87171" : "rgba(255,255,255,0.2)", fontSize: 11 }}>{userPost.length}/280</span>
          <button
            onClick={() => void handlePost()}
            disabled={posting || !userPost.trim()}
            style={{ padding: "8px 18px", borderRadius: 20, background: X_BLUE, color: "white", fontSize: 13, fontWeight: 700, cursor: "pointer", border: "none", opacity: posting || !userPost.trim() ? 0.6 : 1 }}
          >
            {posting ? t.posting : t.post}
          </button>
        </div>
      </div>

      {error && <div style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.2)", color: "#f87171", fontSize: 12, marginBottom: 12 }}>{error}</div>}

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : tweets.length === 0 ? (
        <div style={{ textAlign: "center", padding: "30px 0" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>🐦</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {tweets.map(tweet => (
            <TweetCard key={tweet.id} tweet={tweet} onDelete={handleDelete} lang={lang} />
          ))}
        </div>
      )}
    </div>
  );
}
