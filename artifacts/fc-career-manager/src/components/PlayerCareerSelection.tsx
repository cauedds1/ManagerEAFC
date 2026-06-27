import { useState, useEffect, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import { useLang } from "@/hooks/useLang";

const API = "/api";
const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "CF", "ST"];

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

export function PlayerCareerSelection({ onSelectCareer, onBack, authUser }: Props) {
  const [lang] = useLang();
  const [careers, setCareers] = useState<PlayerCareer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);

  const [form, setForm] = useState({ playerName: "", position: "ST", nationality: "", birthYear: "" });

  const labels = {
    pt: { title: "Modo Jogador", sub: "Selecione ou crie uma carreira de jogador", create: "Nova Carreira", back: "← Manager", empty: "Nenhuma carreira criada ainda", createFirst: "Criar primeira carreira", name: "Nome do jogador", position: "Posição", nationality: "Nacionalidade", birth: "Ano de nascimento", save: "Criar carreira", cancel: "Cancelar", deleteConfirm: "Excluir carreira?", seasons: "carreira" },
    en: { title: "Player Mode", sub: "Select or create a player career", create: "New Career", back: "← Manager", empty: "No careers created yet", createFirst: "Create first career", name: "Player name", position: "Position", nationality: "Nationality", birth: "Birth year", save: "Create career", cancel: "Cancel", deleteConfirm: "Delete career?", seasons: "career" },
    de: { title: "Spieler-Modus", sub: "Wähle oder erstelle eine Spielerkarriere", create: "Neue Karriere", back: "← Manager", empty: "Noch keine Karrieren erstellt", createFirst: "Erste Karriere erstellen", name: "Spielername", position: "Position", nationality: "Nationalität", birth: "Geburtsjahr", save: "Karriere erstellen", cancel: "Abbrechen", deleteConfirm: "Karriere löschen?", seasons: "Karriere" },
    es: { title: "Modo Jugador", sub: "Selecciona o crea una carrera de jugador", create: "Nueva Carrera", back: "← Manager", empty: "Aún no hay carreras creadas", createFirst: "Crear primera carrera", name: "Nombre del jugador", position: "Posición", nationality: "Nacionalidad", birth: "Año de nacimiento", save: "Crear carrera", cancel: "Cancelar", deleteConfirm: "¿Eliminar carrera?", seasons: "carrera" },
  };
  const t = labels[lang] ?? labels.pt;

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
      <div style={{ padding: "16px 20px", borderBottom: "1px solid rgba(255,255,255,0.06)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button onClick={onBack} style={{ width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.5)", fontSize: 14 }}>
              ←
            </button>
            <div>
              <p style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>🎮 {t.title}</p>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 3 }}>{t.sub}</p>
            </div>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            + {t.create}
          </button>
        </div>
        {authUser && (
          <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 10, marginTop: 8 }}>
            {authUser.name}
          </p>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", paddingTop: 40 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
          </div>
        ) : careers.length === 0 ? (
          <div style={{ textAlign: "center", paddingTop: 60 }}>
            <div style={{ width: 64, height: 64, borderRadius: 20, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, margin: "0 auto 16px" }}>
              ⚽
            </div>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, marginBottom: 20 }}>{t.empty}</p>
            <button
              onClick={() => setShowCreate(true)}
              style={{ padding: "12px 28px", borderRadius: 12, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none" }}
            >
              {t.createFirst}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {careers.map((c) => (
              <div
                key={c.id}
                style={{ padding: "14px 16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}
                onClick={() => onSelectCareer(c.id)}
              >
                <div style={{ width: 44, height: 44, borderRadius: 12, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
                  ⚽
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ color: "white", fontWeight: 700, fontSize: 15, lineHeight: 1 }}>{c.playerName}</p>
                  <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 4 }}>
                    {c.position && `${c.position} · `}{c.nationality && `${c.nationality} · `}{new Date(c.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); void handleDelete(c.id); }}
                  disabled={deleting === c.id}
                  style={{ width: 28, height: 28, borderRadius: 7, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.15)", color: "rgba(239,68,68,0.6)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                >
                  {deleting === c.id ? "…" : "×"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "28px 24px" }}>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, marginBottom: 20 }}>🎮 {t.create}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6 }}>{t.name} *</label>
                <input
                  value={form.playerName}
                  onChange={(e) => setForm((f) => ({ ...f, playerName: e.target.value }))}
                  placeholder="Lionel Messi"
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6 }}>{t.position}</label>
                <select
                  value={form.position}
                  onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                >
                  {POSITIONS.map((p) => <option key={p} value={p} style={{ background: "#09090f" }}>{p}</option>)}
                </select>
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6 }}>{t.nationality}</label>
                <input
                  value={form.nationality}
                  onChange={(e) => setForm((f) => ({ ...f, nationality: e.target.value }))}
                  placeholder="Brasil"
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6 }}>{t.birth}</label>
                <input
                  value={form.birthYear}
                  onChange={(e) => setForm((f) => ({ ...f, birthYear: e.target.value }))}
                  placeholder="2000"
                  type="number"
                  min={1950}
                  max={2015}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>
            </div>
            {createError && (
              <div style={{ marginTop: 12, padding: "8px 12px", borderRadius: 8, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.25)", color: "#f87171", fontSize: 12 }}>
                ⚠️ {createError}
              </div>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => { setShowCreate(false); setCreateError(""); }} style={{ flex: 1, padding: "11px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                {t.cancel}
              </button>
              <button
                onClick={() => void handleCreate()}
                disabled={creating || !form.playerName.trim()}
                style={{ flex: 2, padding: "11px", borderRadius: 11, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: creating || !form.playerName.trim() ? 0.6 : 1 }}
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
