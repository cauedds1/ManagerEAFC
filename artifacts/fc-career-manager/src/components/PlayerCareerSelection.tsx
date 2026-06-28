import { useState, useEffect, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import { useLang } from "@/hooks/useLang";

const API = "/api";
const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "CF", "ST"];

const POS_COLOR: Record<string, string> = {
  GK: "#f59e0b", CB: "#3b82f6", LB: "#3b82f6", RB: "#3b82f6",
  CDM: "#8b5cf6", CM: "#8b5cf6", CAM: "#8b5cf6",
  LW: "#00e676", RW: "#00e676", CF: "#00e676", ST: "#00e676",
};

function posColor(pos: string): string {
  return POS_COLOR[pos] ?? G;
}

interface Props {
  onSelectCareer: (id: number) => void;
  onBack: () => void;
  authUser: { id: number; name: string } | null;
}

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...authHeader(), ...(opts?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

const LABELS = {
  pt: { title: "Modo Jogador", sub: "Selecione ou crie uma carreira de jogador", create: "Nova Carreira", back: "← Manager", empty: "Nenhuma carreira criada ainda", createFirst: "Criar primeira carreira", name: "Nome do jogador", position: "Posição", nationality: "Nacionalidade", birth: "Ano de nascimento", save: "Criar carreira", cancel: "Cancelar", deleteConfirm: "Excluir carreira?", desc: "Registre suas partidas, evolução e conquistas no modo jogador do EA FC 26." },
  en: { title: "Player Mode", sub: "Select or create a player career", create: "New Career", back: "← Manager", empty: "No careers created yet", createFirst: "Create first career", name: "Player name", position: "Position", nationality: "Nationality", birth: "Birth year", save: "Create career", cancel: "Cancel", deleteConfirm: "Delete career?", desc: "Track your matches, growth, and achievements in EA FC 26 player mode." },
  de: { title: "Spieler-Modus", sub: "Wähle oder erstelle eine Spielerkarriere", create: "Neue Karriere", back: "← Manager", empty: "Noch keine Karrieren erstellt", createFirst: "Erste Karriere erstellen", name: "Spielername", position: "Position", nationality: "Nationalität", birth: "Geburtsjahr", save: "Karriere erstellen", cancel: "Abbrechen", deleteConfirm: "Karriere löschen?", desc: "Verfolge deine Spiele, Entwicklung und Erfolge im EA FC 26 Spielermodus." },
  es: { title: "Modo Jugador", sub: "Selecciona o crea una carrera de jugador", create: "Nueva Carrera", back: "← Manager", empty: "Aún no hay carreras creadas", createFirst: "Crear primera carrera", name: "Nombre del jugador", position: "Posición", nationality: "Nacionalidad", birth: "Año de nacimiento", save: "Crear carrera", cancel: "Cancelar", deleteConfirm: "¿Eliminar carrera?", desc: "Registra tus partidos, evolución y logros en el modo jugador de EA FC 26." },
};

function PositionBadge({ position }: { position: string }) {
  const c = posColor(position);
  return (
    <div style={{
      width: 44, height: 44, borderRadius: 12, flexShrink: 0,
      background: c + "18", border: `1.5px solid ${c}44`,
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <span style={{ color: c, fontWeight: 900, fontSize: 12, letterSpacing: "0.03em" }}>{position}</span>
    </div>
  );
}

export function PlayerCareerSelection({ onSelectCareer, onBack, authUser }: Props) {
  const [lang] = useLang();
  const [careers, setCareers] = useState<PlayerCareer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);

  const [form, setForm] = useState({ playerName: "", position: "ST", nationality: "", birthYear: "" });

  const t = LABELS[lang] ?? LABELS.pt;

  const fetchCareers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ careers: PlayerCareer[] }>("/player/careers");
      setCareers(data.careers);
    } catch { setCareers([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void fetchCareers(); }, [fetchCareers]);

  const handleCreate = async () => {
    if (!form.playerName.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const data = await apiFetch<{ career: PlayerCareer }>("/player/careers", {
        method: "POST",
        body: JSON.stringify({ playerName: form.playerName, position: form.position, nationality: form.nationality, birthYear: form.birthYear ? parseInt(form.birthYear, 10) : undefined }),
      });
      setCareers((prev) => [...prev, data.career]);
      setShowCreate(false);
      setForm({ playerName: "", position: "ST", nationality: "", birthYear: "" });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : (lang === "pt" ? "Erro desconhecido" : lang === "de" ? "Unbekannter Fehler" : lang === "es" ? "Error desconocido" : "Unknown error"));
    } finally { setCreating(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(t.deleteConfirm)) return;
    setDeleting(id);
    try {
      await apiFetch(`/player/careers/${id}`, { method: "DELETE" });
      setCareers((prev) => prev.filter((c) => c.id !== id));
    } catch { /* ignore */ }
    finally { setDeleting(null); }
  };

  return (
    <div style={{ height: "100%", background: BG, display: "flex", flexDirection: "column", overflow: "hidden" }}>

      {/* Header */}
      <div style={{ position: "relative", overflow: "hidden", borderBottom: "1px solid rgba(255,255,255,0.07)", flexShrink: 0 }}>
        {/* Green glow */}
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.12, backgroundImage: `radial-gradient(circle at 15% 50%, ${G} 0%, transparent 55%), radial-gradient(circle at 85% 50%, rgba(${G_RGB},0.4) 0%, transparent 55%)` }} />
        <div style={{ position: "relative", zIndex: 1, padding: "16px 20px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <button
              onClick={onBack}
              style={{ width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.45)", fontSize: 13, flexShrink: 0 }}
            >
              ←
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G, marginBottom: 3 }}>🎮 {t.title}</p>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11 }}>{t.sub}</p>
            </div>
            <button
              onClick={() => setShowCreate(true)}
              style={{ padding: "8px 14px", borderRadius: 9, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.22)`, color: G, fontSize: 11, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
            >
              + {t.create}
            </button>
          </div>
          {authUser && (
            <p style={{ color: "rgba(255,255,255,0.18)", fontSize: 9, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              {authUser.name}
            </p>
          )}
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 16px 32px" }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", paddingTop: 48 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
          </div>
        ) : careers.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 48, textAlign: "center" }}>
            {/* Ball icon */}
            <div style={{ position: "relative", marginBottom: 20 }}>
              <div style={{ width: 72, height: 72, borderRadius: 22, background: `rgba(${G_RGB},0.07)`, border: `1px solid rgba(${G_RGB},0.14)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32 }}>
                ⚽
              </div>
              <div style={{ position: "absolute", inset: -4, borderRadius: 26, border: `1px solid rgba(${G_RGB},0.1)` }} />
            </div>
            <p style={{ color: "white", fontWeight: 900, fontSize: 18, marginBottom: 8 }}>{t.empty}</p>
            <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 12, lineHeight: 1.6, maxWidth: 260, marginBottom: 24 }}>{t.desc}</p>
            <button
              onClick={() => setShowCreate(true)}
              style={{ padding: "13px 32px", borderRadius: 12, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", boxShadow: `0 4px 20px rgba(${G_RGB},0.3)` }}
            >
              {t.createFirst}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {careers.map((c) => {
              const age = c.birthYear ? new Date().getFullYear() - c.birthYear : null;
              const meta = [c.nationality, age ? `${age}y` : null, new Date(c.createdAt).toLocaleDateString()].filter(Boolean).join(" · ");
              return (
                <div
                  key={c.id}
                  onClick={() => onSelectCareer(c.id)}
                  style={{ padding: "14px 16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", gap: 12, cursor: "pointer", transition: "border-color 0.15s, background 0.15s" }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.05)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(255,255,255,0.12)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.03)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(255,255,255,0.07)"; }}
                >
                  {c.position ? <PositionBadge position={c.position} /> : (
                    <div style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.18)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>⚽</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontWeight: 700, fontSize: 15, lineHeight: 1 }}>{c.playerName}</p>
                    {meta && <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 11, marginTop: 4 }}>{meta}</p>}
                  </div>
                  {/* Arrow */}
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.2)" strokeWidth={2} style={{ flexShrink: 0 }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <button
                    onClick={(e) => { e.stopPropagation(); void handleDelete(c.id); }}
                    disabled={deleting === c.id}
                    style={{ width: 28, height: 28, borderRadius: 7, background: "rgba(239,68,68,0.07)", border: "1px solid rgba(239,68,68,0.15)", color: "rgba(239,68,68,0.55)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 14 }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(239,68,68,0.14)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(239,68,68,0.07)"; }}
                  >
                    {deleting === c.id ? "…" : "×"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(12,10,22,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "28px 24px", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
            <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: G, marginBottom: 8 }}>🎮 {t.title}</p>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, marginBottom: 22 }}>{t.create}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7 }}>{t.name} *</label>
                <input
                  value={form.playerName}
                  onChange={(e) => setForm((f) => ({ ...f, playerName: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter" && form.playerName.trim()) void handleCreate(); }}
                  placeholder="Lionel Messi"
                  autoFocus
                  style={{ width: "100%", padding: "11px 13px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7 }}>{t.position}</label>
                  <select
                    value={form.position}
                    onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                    style={{ width: "100%", padding: "11px 10px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                  >
                    {POSITIONS.map((p) => <option key={p} value={p} style={{ background: "#09090f" }}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7 }}>{t.birth}</label>
                  <input
                    value={form.birthYear}
                    onChange={(e) => setForm((f) => ({ ...f, birthYear: e.target.value }))}
                    placeholder="2000"
                    type="number"
                    min={1950}
                    max={2015}
                    style={{ width: "100%", padding: "11px 10px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7 }}>{t.nationality}</label>
                <input
                  value={form.nationality}
                  onChange={(e) => setForm((f) => ({ ...f, nationality: e.target.value }))}
                  placeholder="Brasil"
                  style={{ width: "100%", padding: "11px 13px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>
            </div>
            {createError && (
              <div style={{ marginTop: 14, padding: "9px 13px", borderRadius: 9, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.22)", color: "#f87171", fontSize: 12 }}>
                ⚠️ {createError}
              </div>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button
                onClick={() => { setShowCreate(false); setCreateError(""); }}
                style={{ flex: 1, padding: "12px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
              >
                {t.cancel}
              </button>
              <button
                onClick={() => void handleCreate()}
                disabled={creating || !form.playerName.trim()}
                style={{ flex: 2, padding: "12px", borderRadius: 11, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: creating || !form.playerName.trim() ? 0.6 : 1, boxShadow: !creating && form.playerName.trim() ? `0 4px 16px rgba(${G_RGB},0.3)` : "none" }}
              >
                {creating ? "…" : t.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
