import { useState, useRef, useEffect } from "react";
import type { PlayerCareer, PlayerChatMessage } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

type ChatMode = "agent" | "coach" | "teammate";

const LABELS: Record<Lang, {
  agent: string; coach: string; teammate: string; placeholder: string; send: string; thinking: string; error: string;
  agentDesc: string; coachDesc: string; teammateDesc: string; clear: string;
}> = {
  pt: { agent: "Agente", coach: "Treinador", teammate: "Companheiro", placeholder: "Digite uma mensagem...", send: "Enviar", thinking: "Pensando...", error: "Erro. Tente novamente.", agentDesc: "Seu agente pessoal", coachDesc: "Seu treinador", teammateDesc: "Um companheiro de equipe", clear: "Limpar" },
  en: { agent: "Agent", coach: "Coach", teammate: "Teammate", placeholder: "Type a message...", send: "Send", thinking: "Thinking...", error: "Error. Try again.", agentDesc: "Your personal agent", coachDesc: "Your coach", teammateDesc: "A teammate", clear: "Clear" },
  de: { agent: "Agent", coach: "Trainer", teammate: "Mitspieler", placeholder: "Nachricht eingeben...", send: "Senden", thinking: "Denkt nach...", error: "Fehler. Erneut versuchen.", agentDesc: "Dein persönlicher Agent", coachDesc: "Dein Trainer", teammateDesc: "Ein Mitspieler", clear: "Löschen" },
  es: { agent: "Agente", coach: "Entrenador", teammate: "Compañero", placeholder: "Escribe un mensaje...", send: "Enviar", thinking: "Pensando...", error: "Error. Inténtalo de nuevo.", agentDesc: "Tu agente personal", coachDesc: "Tu entrenador", teammateDesc: "Un compañero", clear: "Limpiar" },
};

const MODE_CONFIG: Record<ChatMode, { emoji: string; color: string; endpoint: string }> = {
  agent: { emoji: "🤝", color: "#00e676", endpoint: "agent-chat" },
  coach: { emoji: "🎽", color: "#60a5fa", endpoint: "coach-chat" },
  teammate: { emoji: "⚽", color: "#fbbf24", endpoint: "teammate-chat" },
};

const STORAGE_KEY = (careerId: number, mode: ChatMode) => `player_chat_${careerId}_${mode}`;

interface Mood { score: number; label: string; emoji: string; color: string }

export function PlayerChatView({ careerId, career, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [mode, setMode] = useState<ChatMode>("agent");
  const [messages, setMessages] = useState<Record<ChatMode, PlayerChatMessage[]>>({ agent: [], coach: [], teammate: [] });
  const [moods, setMoods] = useState<{ coach?: Mood; agent?: Mood }>({});
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  // Load coach + agent moods (vary with the player's performance).
  useEffect(() => {
    fetch(`/api/player/${careerId}/chat-moods?lang=${lang}`, { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { coach?: Mood; agent?: Mood } | null) => { if (d) setMoods({ coach: d.coach, agent: d.agent }); })
      .catch(() => {});
  }, [careerId, lang]);

  // Load from localStorage
  useEffect(() => {
    const loaded: Record<ChatMode, PlayerChatMessage[]> = { agent: [], coach: [], teammate: [] };
    for (const m of (["agent", "coach", "teammate"] as ChatMode[])) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY(careerId, m));
        if (raw) loaded[m] = JSON.parse(raw) as PlayerChatMessage[];
      } catch { /* ignore */ }
    }
    setMessages(loaded);
  }, [careerId]);

  // Save on change
  useEffect(() => {
    for (const m of (["agent", "coach", "teammate"] as ChatMode[])) {
      try { localStorage.setItem(STORAGE_KEY(careerId, m), JSON.stringify(messages[m])); } catch { /* ignore */ }
    }
  }, [messages, careerId]);

  // Scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, mode]);

  const cfg = MODE_CONFIG[mode];

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    setError("");

    const newMsg: PlayerChatMessage = { role: "user", content: text };
    const updatedHistory = [...messages[mode], newMsg];
    setMessages(prev => ({ ...prev, [mode]: updatedHistory }));
    setLoading(true);

    try {
      const res = await fetch(`/api/player/${careerId}/${cfg.endpoint}`, {
        method: "POST",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ messages: updatedHistory, lang, playerName: career?.playerName, position: career?.position }),
      });
      if (res.ok) {
        const data = await res.json() as { reply: string; mood?: Mood };
        setMessages(prev => ({ ...prev, [mode]: [...prev[mode], { role: "character", content: data.reply }] }));
        if (data.mood && (mode === "coach" || mode === "agent")) setMoods(prev => ({ ...prev, [mode]: data.mood }));
      } else setError(t.error);
    } catch { setError(t.error); }
    finally { setLoading(false); }
  };

  const handleClear = () => {
    setMessages(prev => ({ ...prev, [mode]: [] }));
  };

  const currentMessages = messages[mode];

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Mode tabs */}
      <div style={{ flexShrink: 0, display: "flex", gap: 8, padding: "12px 16px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        {(["agent", "coach", "teammate"] as ChatMode[]).map(m => {
          const c = MODE_CONFIG[m];
          const isActive = mode === m;
          return (
            <button key={m} onClick={() => setMode(m)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: "10px 10px 0 0", background: isActive ? "rgba(255,255,255,0.05)" : "transparent", border: `1px solid ${isActive ? "rgba(255,255,255,0.1)" : "transparent"}`, borderBottom: isActive ? "1px solid #09090f" : "1px solid transparent", cursor: "pointer", marginBottom: -1 }}>
              <span style={{ fontSize: 14 }}>{c.emoji}</span>
              <span style={{ color: isActive ? c.color : "rgba(255,255,255,0.35)", fontSize: 12, fontWeight: 700 }}>{t[m]}</span>
              {messages[m].length > 0 && <span style={{ width: 6, height: 6, borderRadius: "50%", background: c.color, opacity: 0.7 }} />}
            </button>
          );
        })}
      </div>

      {/* Mood strip (coach / agent vary with the player's performance) */}
      {(mode === "coach" || mode === "agent") && moods[mode] && (
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ width: 30, height: 30, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{cfg.emoji}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ color: "white", fontSize: 13, fontWeight: 700 }}>{t[mode]}</p>
          </div>
          {(() => { const md = moods[mode]!; return (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: `${md.color}1f`, color: md.color, border: `1px solid ${md.color}33` }}>{md.emoji} {md.label}</span>
              <div style={{ width: 56, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.08)", overflow: "hidden" }} title={`${md.score}/100`}>
                <div style={{ height: "100%", width: `${md.score}%`, background: md.color, transition: "width 0.4s" }} />
              </div>
            </div>
          ); })()}
        </div>
      )}

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: 10 }}>
        {currentMessages.length === 0 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 20 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>{cfg.emoji}</div>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, fontWeight: 700 }}>{t[mode]}</p>
            <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, marginTop: 4 }}>{t[`${mode}Desc` as keyof typeof t]}</p>
          </div>
        ) : (
          <>
            {currentMessages.map((msg, i) => (
              <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
                {msg.role === "character" && (
                  <div style={{ width: 28, height: 28, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, marginRight: 8, flexShrink: 0 }}>{cfg.emoji}</div>
                )}
                <div style={{
                  maxWidth: "80%",
                  padding: "10px 14px",
                  borderRadius: msg.role === "user" ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                  background: msg.role === "user" ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.06)",
                  border: msg.role === "user" ? `1px solid rgba(${G_RGB},0.2)` : "1px solid rgba(255,255,255,0.08)",
                }}>
                  <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, lineHeight: 1.5 }}>{msg.content}</p>
                </div>
              </div>
            ))}
            {loading && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{cfg.emoji}</div>
                <div style={{ padding: "10px 14px", borderRadius: "14px 14px 14px 4px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 13 }}>{t.thinking}</span>
                </div>
              </div>
            )}
            {error && <p style={{ color: "#f87171", fontSize: 12, textAlign: "center" }}>{error}</p>}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{ flexShrink: 0, padding: "12px 16px", borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", gap: 8, alignItems: "flex-end" }}>
        <button onClick={handleClear} style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.3)", fontSize: 11, flexShrink: 0 }}>🗑️</button>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
          placeholder={t.placeholder}
          rows={1}
          style={{ flex: 1, padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", resize: "none", fontFamily: "inherit", lineHeight: 1.5 }}
        />
        <button
          onClick={() => void handleSend()}
          disabled={loading || !input.trim()}
          style={{ width: 36, height: 36, borderRadius: 10, background: `rgba(${G_RGB},0.15)`, border: `1px solid rgba(${G_RGB},0.25)`, cursor: "pointer", color: G, fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, opacity: loading || !input.trim() ? 0.5 : 1 }}
        >↑</button>
      </div>
    </div>
  );
}
