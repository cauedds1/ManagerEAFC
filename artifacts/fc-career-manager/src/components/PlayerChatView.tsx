import { useState, useRef, useEffect, useCallback } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerCareer, PlayerChatMessage, PlayerMatch } from "@/types/player";
import { getSquad, type SquadPlayer } from "@/lib/squadCache";
import { fetchSquadDeltas } from "@/lib/playerSquadApi";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";


interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }
type ChatMode = "agent" | "coach" | "teammates";
interface Mood { score: number; label: string; emoji: string; color: string }

const LABELS: Record<Lang, Record<string, string>> = {
  pt: { agent: "Agente", coach: "Treinador", teammates: "Vestiário", placeholder: "Digite uma mensagem...", thinking: "Pensando...", error: "Erro. Tente novamente.", agentDesc: "Seu agente pessoal", coachDesc: "Seu treinador", clear: "Limpar", teamMood: "Clima do time", pickTeammate: "Escolha um companheiro pra conversar", noSquad: "Selecione um clube na carreira para ver o elenco", back: "Vestiário", years: "anos" },
  en: { agent: "Agent", coach: "Coach", teammates: "Locker room", placeholder: "Type a message...", thinking: "Thinking...", error: "Error. Try again.", agentDesc: "Your personal agent", coachDesc: "Your coach", clear: "Clear", teamMood: "Team mood", pickTeammate: "Pick a teammate to talk to", noSquad: "Set a club on the career to see the squad", back: "Locker room", years: "y.o." },
  de: { agent: "Agent", coach: "Trainer", teammates: "Kabine", placeholder: "Nachricht eingeben...", thinking: "Denkt nach...", error: "Fehler. Erneut versuchen.", agentDesc: "Dein persönlicher Agent", coachDesc: "Dein Trainer", clear: "Löschen", teamMood: "Teamstimmung", pickTeammate: "Wähle einen Mitspieler", noSquad: "Wähle einen Verein, um den Kader zu sehen", back: "Kabine", years: "J." },
  es: { agent: "Agente", coach: "Entrenador", teammates: "Vestuario", placeholder: "Escribe un mensaje...", thinking: "Pensando...", error: "Error. Inténtalo de nuevo.", agentDesc: "Tu agente personal", coachDesc: "Tu entrenador", clear: "Limpiar", teamMood: "Ambiente del equipo", pickTeammate: "Elige un compañero para hablar", noSquad: "Elige un club en la carrera para ver la plantilla", back: "Vestuario", years: "años" },
};

const MODE_CONFIG: Record<ChatMode, { emoji: string; color: string }> = {
  agent: { emoji: "🤝", color: "#00e676" },
  coach: { emoji: "🎽", color: "#60a5fa" },
  teammates: { emoji: "👥", color: "#fbbf24" },
};

// Teammate personalities (assigned deterministically by player id, consistent).
const PERSONAS: Array<{ key: string; emoji: string; label: Record<Lang, string> }> = [
  { key: "lider", emoji: "👑", label: { pt: "Líder", en: "Leader", de: "Anführer", es: "Líder" } },
  { key: "estrela", emoji: "⭐", label: { pt: "Estrela (ego)", en: "Star (ego)", de: "Star (Ego)", es: "Estrella (ego)" } },
  { key: "brincalhao", emoji: "😜", label: { pt: "Brincalhão", en: "Joker", de: "Spaßvogel", es: "Bromista" } },
  { key: "veterano", emoji: "🧓", label: { pt: "Veterano", en: "Veteran", de: "Veteran", es: "Veterano" } },
  { key: "rival", emoji: "⚔️", label: { pt: "Rival de posição", en: "Position rival", de: "Positionsrivale", es: "Rival de puesto" } },
  { key: "esforcado", emoji: "💪", label: { pt: "Esforçado", en: "Grafter", de: "Kämpfer", es: "Currante" } },
  { key: "quietao", emoji: "🤐", label: { pt: "Quietão", en: "Quiet one", de: "Der Stille", es: "Callado" } },
];
// The user's position (e.g. "ST") mapped to the squad's position groups.
function posGroupOf(position: string | undefined | null): string | null {
  if (!position) return null;
  if (position === "GK") return "GOL";
  if (["CB", "LB", "RB"].includes(position)) return "DEF";
  if (["CDM", "CM", "CAM"].includes(position)) return "MID";
  if (["LW", "RW", "CF", "ST"].includes(position)) return "ATA";
  return null;
}

// Persona assignment is deterministic (stable per player id) but WEIGHTED by
// age and position so it reads believable: líder/veterano only for older
// players, youngsters lean grafter/quiet/star, and "position rival" is only
// possible for a teammate in the SAME position group as the user's player.
function personaFor(p: { id: number; age?: number; positionPtBr?: string }, myPosGroup: string | null) {
  const age = p.age && p.age > 0 ? p.age : 25;
  const samePos = myPosGroup != null && p.positionPtBr === myPosGroup;
  let pool: string[];
  if (age >= 31) pool = ["veterano", "lider", "quietao", "veterano"];
  else if (age >= 27) pool = ["lider", "esforcado", "brincalhao", "estrela", "quietao"];
  else if (age <= 21) pool = ["esforcado", "estrela", "quietao", "brincalhao"];
  else pool = ["brincalhao", "esforcado", "estrela", "quietao"];
  if (samePos && age <= 30) pool = ["rival", ...pool];
  const key = pool[Math.abs(p.id) % pool.length];
  return PERSONAS.find((x) => x.key === key) ?? PERSONAS[5];
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
function moodFromScore(score: number, lang: Lang): Mood {
  const color = score >= 80 ? "#34d399" : score >= 60 ? "#84cc16" : score >= 40 ? "#eab308" : score >= 20 ? "#f97316" : "#ef4444";
  const W: Record<Lang, string[]> = {
    pt: ["Pra baixo", "Tenso", "Neutro", "Bem", "Animado"],
    en: ["Down", "Tense", "Neutral", "Good", "Buzzing"],
    de: ["Niedergeschlagen", "Angespannt", "Neutral", "Gut", "Euphorisch"],
    es: ["Bajón", "Tenso", "Neutral", "Bien", "Animado"],
  };
  const emojis = ["😞", "😟", "😐", "🙂", "😄"];
  const idx = score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : score >= 20 ? 1 : 0;
  return { score, label: (W[lang] ?? W.pt)[idx], emoji: emojis[idx], color };
}

const PERSONA_STORE = (careerId: number, mode: "agent" | "coach") => `player_chat_${careerId}_${mode}`;
const TM_STORE = (careerId: number, id: number) => `player_tm_${careerId}_${id}`;

export function PlayerChatView({ careerId, career, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [mode, setMode] = useState<ChatMode>("agent");
  const [pmsgs, setPmsgs] = useState<Record<"agent" | "coach", PlayerChatMessage[]>>({ agent: [], coach: [] });
  const [tmsgs, setTmsgs] = useState<Record<number, PlayerChatMessage[]>>({});
  const [moods, setMoods] = useState<{ coach?: Mood; agent?: Mood }>({});
  const [squad, setSquad] = useState<SquadPlayer[]>([]);
  const [morale, setMorale] = useState(50);
  const [sel, setSel] = useState<SquadPlayer | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  // Persona chat histories
  useEffect(() => {
    const load = (m: "agent" | "coach") => { try { const r = localStorage.getItem(PERSONA_STORE(careerId, m)); return r ? JSON.parse(r) as PlayerChatMessage[] : []; } catch { return []; } };
    setPmsgs({ agent: load("agent"), coach: load("coach") });
  }, [careerId]);
  useEffect(() => { (["agent", "coach"] as const).forEach((m) => { try { localStorage.setItem(PERSONA_STORE(careerId, m), JSON.stringify(pmsgs[m])); } catch { /* ignore */ } }); }, [pmsgs, careerId]);

  // Coach + agent moods
  useEffect(() => {
    playerRawFetch(`/api/player/${careerId}/chat-moods?lang=${lang}`).then((r) => (r.ok ? r.json() : null)).then((d: { coach?: Mood; agent?: Mood } | null) => { if (d) setMoods({ coach: d.coach, agent: d.agent }); }).catch(() => {});
  }, [careerId, lang]);

  // Squad + team morale (drives every teammate's mood). The roster is the
  // effective squad: base (real clubs) − released + signed teammates, so
  // custom clubs (clubId=0) still have a locker room.
  useEffect(() => {
    const clubId = career?.clubId ?? 0; const clubName = career?.clubName ?? "";
    const hasClub = clubId > 0 || clubName.trim().length > 0;
    if (hasClub) {
      void (async () => {
        try {
          const base = clubId > 0 ? (await getSquad(clubId, clubName)).players : [];
          const deltas = career?.id ? await fetchSquadDeltas(career.id, clubId, clubName) : { added: [], removedIds: [] };
          const removed = new Set(deltas.removedIds);
          const baseIds = new Set(base.map((p) => p.id));
          setSquad([...base.filter((p) => !removed.has(p.id)), ...deltas.added.filter((p) => !baseIds.has(p.id))]);
        } catch { /* ignore */ }
      })();
    }
    playerRawFetch(`/api/player/${careerId}/matches`).then((r) => (r.ok ? r.json() : { matches: [] })).then((d: { matches: PlayerMatch[] }) => {
      const last5 = [...(d.matches ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
      let s = 50; for (const m of last5) s += m.result === "vitoria" ? 8 : m.result === "empate" ? 0 : -10;
      setMorale(clamp(s));
    }).catch(() => {});
  }, [careerId, career?.clubId, career?.clubName]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [pmsgs, tmsgs, mode, sel]);

  const myPosGroup = posGroupOf(career?.position);

  const teammateMood = useCallback((p: SquadPlayer): Mood => {
    const k = personaFor(p, myPosGroup).key;
    const off = k === "estrela" ? (morale - 50) * 0.5 : k === "veterano" ? -(morale - 50) * 0.3 : k === "brincalhao" ? 8 : k === "rival" ? -8 : 0;
    return moodFromScore(clamp(morale + off), lang);
  }, [morale, lang, myPosGroup]);

  const cfg = MODE_CONFIG[mode];
  const curMsgs: PlayerChatMessage[] = mode === "teammates" ? (sel ? tmsgs[sel.id] ?? [] : []) : pmsgs[mode];

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;
    if (mode === "teammates" && !sel) return;
    setInput(""); setError("");
    const userMsg: PlayerChatMessage = { role: "user", content: text };

    if (mode === "teammates" && sel) {
      const hist = [...(tmsgs[sel.id] ?? []), userMsg];
      setTmsgs((p) => { const n = { ...p, [sel.id]: hist }; try { localStorage.setItem(TM_STORE(careerId, sel.id), JSON.stringify(hist)); } catch { /* ignore */ } return n; });
      setLoading(true);
      try {
        const persona = personaFor(sel, myPosGroup);
        const md = teammateMood(sel);
        const res = await playerRawFetch(`/api/player/${careerId}/teammate-chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: hist, lang, teammateName: sel.name, teammatePosition: sel.positionPtBr, personality: persona.key, mood: md.label }) });
        if (res.ok) { const d = await res.json() as { reply: string }; setTmsgs((p) => { const arr = [...(p[sel.id] ?? []), { role: "character" as const, content: d.reply }]; try { localStorage.setItem(TM_STORE(careerId, sel.id), JSON.stringify(arr)); } catch { /* ignore */ } return { ...p, [sel.id]: arr }; }); }
        else setError(t.error);
      } catch { setError(t.error); } finally { setLoading(false); }
      return;
    }

    const persona = mode as "agent" | "coach";
    const hist = [...pmsgs[persona], userMsg];
    setPmsgs((p) => ({ ...p, [persona]: hist }));
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/${persona}-chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: hist, lang, playerName: career?.playerName, position: career?.position }) });
      if (res.ok) { const d = await res.json() as { reply: string; mood?: Mood }; setPmsgs((p) => ({ ...p, [persona]: [...p[persona], { role: "character", content: d.reply }] })); if (d.mood) setMoods((m) => ({ ...m, [persona]: d.mood })); }
      else setError(t.error);
    } catch { setError(t.error); } finally { setLoading(false); }
  };

  const clearCurrent = () => {
    if (mode === "teammates" && sel) { setTmsgs((p) => ({ ...p, [sel.id]: [] })); try { localStorage.removeItem(TM_STORE(careerId, sel.id)); } catch { /* ignore */ } }
    else if (mode !== "teammates") setPmsgs((p) => ({ ...p, [mode]: [] }));
  };

  // Restore selected teammate history on select
  const selectTeammate = (p: SquadPlayer) => {
    if (!tmsgs[p.id]) { try { const r = localStorage.getItem(TM_STORE(careerId, p.id)); if (r) setTmsgs((m) => ({ ...m, [p.id]: JSON.parse(r) as PlayerChatMessage[] })); } catch { /* ignore */ } }
    setSel(p);
  };

  const headerMood: Mood | undefined = mode === "coach" ? moods.coach : mode === "agent" ? moods.agent : (sel ? teammateMood(sel) : undefined);
  const headerName = mode === "teammates" ? (sel?.name ?? t.teammates) : t[mode];
  const headerEmoji = mode === "teammates" && sel ? personaFor(sel, myPosGroup).emoji : cfg.emoji;
  const headerSub = mode === "teammates" && sel ? personaFor(sel, myPosGroup).label[lang] : undefined;
  const showChat = mode !== "teammates" || !!sel;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Mode tabs */}
      <div style={{ flexShrink: 0, display: "flex", gap: 8, padding: "12px 16px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        {(["agent", "coach", "teammates"] as ChatMode[]).map((m) => {
          const c = MODE_CONFIG[m]; const isActive = mode === m;
          return (
            <button key={m} onClick={() => { setMode(m); if (m !== "teammates") setSel(null); }} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: "10px 10px 0 0", background: isActive ? "rgba(255,255,255,0.05)" : "transparent", border: `1px solid ${isActive ? "rgba(255,255,255,0.1)" : "transparent"}`, borderBottom: isActive ? "1px solid #09090f" : "1px solid transparent", cursor: "pointer", marginBottom: -1 }}>
              <span style={{ fontSize: 14 }}>{c.emoji}</span>
              <span style={{ color: isActive ? c.color : "rgba(255,255,255,0.35)", fontSize: 12, fontWeight: 700 }}>{t[m]}</span>
            </button>
          );
        })}
      </div>

      {/* Header strip with mood */}
      {showChat && headerMood && (
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          {mode === "teammates" && sel && <button onClick={() => setSel(null)} style={{ color: "rgba(255,255,255,0.4)", fontSize: 13, background: "none", border: "none", cursor: "pointer" }}>←</button>}
          <div style={{ width: 30, height: 30, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>{headerEmoji}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ color: "white", fontSize: 13, fontWeight: 700 }}>{headerName}</p>
            {headerSub && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10 }}>{headerSub}</p>}
          </div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: `${headerMood.color}1f`, color: headerMood.color, border: `1px solid ${headerMood.color}33` }}>{headerMood.emoji} {headerMood.label}</span>
        </div>
      )}

      {/* Teammate roster */}
      {mode === "teammates" && !sel ? (
        <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 600 }}>{t.teamMood}:</span>
            {(() => { const m = moodFromScore(morale, lang); return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: `${m.color}1f`, color: m.color }}>{m.emoji} {m.label}</span>; })()}
          </div>
          {squad.length === 0 ? (
            <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, textAlign: "center", padding: "30px 0" }}>{t.noSquad}</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
              {squad.map((p) => {
                const persona = personaFor(p, myPosGroup); const md = teammateMood(p);
                return (
                  <button key={p.id} onClick={() => selectTeammate(p)} style={{ textAlign: "left", padding: 12, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 8 }}>
                      <div style={{ width: 36, height: 36, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {p.photo ? <img src={p.photo} alt="" style={{ width: 36, height: 36, objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} /> : <span style={{ fontSize: 15 }}>{persona.emoji}</span>}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ color: "white", fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                        <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10 }}>{p.positionPtBr}{p.age > 0 ? ` · ${p.age} ${t.years}` : ""}</p>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>{persona.emoji} {persona.label[lang]}</span>
                      <span style={{ fontSize: 13 }} title={md.label}>{md.emoji}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Messages */}
          <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: 10 }}>
            {curMsgs.length === 0 ? (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 20 }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>{headerEmoji}</div>
                <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, fontWeight: 700 }}>{headerName}</p>
                {mode !== "teammates" && <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, marginTop: 4 }}>{t[`${mode}Desc`]}</p>}
              </div>
            ) : (
              <>
                {curMsgs.map((msg, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
                    {msg.role === "character" && <div style={{ width: 28, height: 28, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, marginRight: 8, flexShrink: 0 }}>{headerEmoji}</div>}
                    <div style={{ maxWidth: "80%", padding: "10px 14px", borderRadius: msg.role === "user" ? "14px 14px 4px 14px" : "14px 14px 14px 4px", background: msg.role === "user" ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.06)", border: msg.role === "user" ? `1px solid rgba(${G_RGB},0.2)` : "1px solid rgba(255,255,255,0.08)" }}>
                      <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, lineHeight: 1.5 }}>{msg.content}</p>
                    </div>
                  </div>
                ))}
                {loading && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: "50%", background: `${cfg.color}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{headerEmoji}</div>
                    <div style={{ padding: "10px 14px", borderRadius: "14px 14px 14px 4px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}><span style={{ color: "rgba(255,255,255,0.35)", fontSize: 13 }}>{t.thinking}</span></div>
                  </div>
                )}
                {error && <p style={{ color: "#f87171", fontSize: 12, textAlign: "center" }}>{error}</p>}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div style={{ flexShrink: 0, padding: "12px 16px", borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", gap: 8, alignItems: "flex-end" }}>
            <button onClick={clearCurrent} style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.3)", fontSize: 11, flexShrink: 0 }}>🗑️</button>
            <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }} placeholder={t.placeholder} rows={1} style={{ flex: 1, padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", resize: "none", fontFamily: "inherit", lineHeight: 1.5 }} />
            <button onClick={() => void handleSend()} disabled={loading || !input.trim()} style={{ width: 36, height: 36, borderRadius: 10, background: `rgba(${G_RGB},0.15)`, border: `1px solid rgba(${G_RGB},0.25)`, cursor: "pointer", color: G, fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, opacity: loading || !input.trim() ? 0.5 : 1 }}>↑</button>
          </div>
        </>
      )}
    </div>
  );
}
