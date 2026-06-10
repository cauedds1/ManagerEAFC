import { useState, useEffect, useCallback } from "react";
import type { PlayerAward } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang }

const LABELS: Record<Lang, { title: string; add: string; noData: string; save: string; cancel: string; edit: string; delete: string; name: string; type: string; season: string; competition: string; details: string }> = {
  pt: { title: "Prêmios & Conquistas", add: "Adicionar Prêmio", noData: "Nenhum prêmio registrado", save: "Salvar", cancel: "Cancelar", edit: "Editar", delete: "Excluir", name: "Nome do Prêmio", type: "Tipo", season: "Temporada", competition: "Competição", details: "Detalhes" },
  en: { title: "Awards & Achievements", add: "Add Award", noData: "No awards recorded", save: "Save", cancel: "Cancel", edit: "Edit", delete: "Delete", name: "Award Name", type: "Type", season: "Season", competition: "Competition", details: "Details" },
  de: { title: "Auszeichnungen", add: "Auszeichnung hinzufügen", noData: "Keine Auszeichnungen erfasst", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", delete: "Löschen", name: "Name der Auszeichnung", type: "Typ", season: "Saison", competition: "Wettbewerb", details: "Details" },
  es: { title: "Premios & Logros", add: "Añadir Premio", noData: "Sin premios registrados", save: "Guardar", cancel: "Cancelar", edit: "Editar", delete: "Eliminar", name: "Nombre del Premio", type: "Tipo", season: "Temporada", competition: "Competición", details: "Detalles" },
};

const AWARD_TYPES = ["individual", "team", "golden-boot", "best-player", "best-young", "custom"];

const AWARD_EMOJI: Record<string, string> = {
  "individual": "🏅",
  "team": "🏆",
  "golden-boot": "👟",
  "best-player": "⭐",
  "best-young": "💎",
  "custom": "🎖️",
};

const EMPTY_FORM = { awardName: "", awardType: "individual", season: "", competition: "", details: "" };

const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

export function PlayerAwards({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [awards, setAwards] = useState<PlayerAward[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerAward | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const fetchAwards = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/awards`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { awards: PlayerAward[] };
        setAwards(data.awards);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchAwards(); }, [fetchAwards]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (a: PlayerAward) => {
    setEditing(a);
    setForm({ awardName: a.awardName, awardType: a.awardType ?? "individual", season: a.season ?? "", competition: a.competition ?? "", details: a.details ?? "" });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.awardName.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/awards/${editing.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { award: PlayerAward }; setAwards(p => p.map(a => a.id === editing.id ? d.award : a)); }
      } else {
        const res = await fetch(`/api/player/${careerId}/awards`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { award: PlayerAward }; setAwards(p => [...p, d.award]); }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete award?" : lang === "de" ? "Auszeichnung löschen?" : lang === "es" ? "¿Eliminar premio?" : "Excluir prêmio?")) return;
    try {
      await fetch(`/api/player/${careerId}/awards/${id}`, { method: "DELETE", headers: authHeader() });
      setAwards(p => p.filter(a => a.id !== id));
    } catch { /* ignore */ }
  };

  // Group by type
  const grouped = awards.reduce<Record<string, PlayerAward[]>>((acc, a) => {
    const key = a.awardType || "custom";
    if (!acc[key]) acc[key] = [];
    acc[key].push(a);
    return acc;
  }, {});

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button onClick={openCreate} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+ {t.add}</button>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : awards.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🏆</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {Object.entries(grouped).map(([type, list]) => (
            <div key={type}>
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                {AWARD_EMOJI[type] ?? "🎖️"} {type.replace("-", " ")}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {list.map(a => (
                  <div key={a.id} style={{ padding: "12px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", position: "relative" }}>
                    <div style={{ fontSize: 24, marginBottom: 6 }}>{AWARD_EMOJI[a.awardType] ?? "🎖️"}</div>
                    <p style={{ color: "white", fontWeight: 700, fontSize: 12, lineHeight: 1.3 }}>{a.awardName}</p>
                    {a.competition && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, marginTop: 3 }}>{a.competition}</p>}
                    {a.season && <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{a.season}</p>}
                    {a.details && <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, marginTop: 4, lineHeight: 1.4 }}>{a.details}</p>}
                    <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
                      <button onClick={() => openEdit(a)} style={{ width: 22, height: 22, borderRadius: 5, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>✏️</button>
                      <button onClick={() => void handleDelete(a.id)} style={{ width: 22, height: 22, borderRadius: 5, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16 }}>🏆 {editing ? t.edit : t.add}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.name} *</label>
                <input value={form.awardName} onChange={e => setForm(f => ({ ...f, awardName: e.target.value }))} placeholder="Bola de Ouro" style={inputStyle} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.type}</label>
                  <select value={form.awardType} onChange={e => setForm(f => ({ ...f, awardType: e.target.value }))} style={{ ...inputStyle }}>
                    {AWARD_TYPES.map(v => <option key={v} value={v} style={{ background: "#09090f" }}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.season}</label>
                  <input value={form.season} onChange={e => setForm(f => ({ ...f, season: e.target.value }))} placeholder="2024/25" style={inputStyle} />
                </div>
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.competition}</label>
                <input value={form.competition} onChange={e => setForm(f => ({ ...f, competition: e.target.value }))} placeholder="Champions League" style={inputStyle} />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.details}</label>
                <textarea value={form.details} onChange={e => setForm(f => ({ ...f, details: e.target.value }))} placeholder="..." rows={2} style={{ ...inputStyle, resize: "none" }} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => { setShowForm(false); setEditing(null); }} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void handleSave()} disabled={saving || !form.awardName.trim()} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !form.awardName.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
