import { useState, useEffect, useCallback } from "react";
import type { PlayerAttributeSnapshot, PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";
import { getPersonality } from "@/lib/playerPersonalities";
import { PersonalityLogo } from "@/components/PersonalityLogo";
import { PlayerDetailedAttributes } from "@/components/PlayerDetailedAttributes";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang; career?: PlayerCareer | null; onCareerUpdated?: () => void }

const LABELS: Record<Lang, {
  title: string; add: string; noData: string; overall: string;
  pace: string; shooting: string; passing: string; dribbling: string; defending: string; physical: string;
  season: string; date: string; history: string; save: string; cancel: string; edit: string; delete: string; personality: string; recFor: string;
}> = {
  pt: { title: "Evolução de Atributos", add: "Registrar Snapshot", noData: "Nenhum snapshot registrado", overall: "Overall", pace: "Velocidade", shooting: "Finalização", passing: "Passe", dribbling: "Drible", defending: "Defesa", physical: "Físico", season: "Temporada", date: "Data", history: "Histórico", save: "Salvar", cancel: "Cancelar", edit: "Editar", delete: "Excluir", personality: "Personalidade", recFor: "Recomendado para" },
  en: { title: "Attribute Evolution", add: "Add Snapshot", noData: "No snapshots recorded", overall: "Overall", pace: "Pace", shooting: "Shooting", passing: "Passing", dribbling: "Dribbling", defending: "Defending", physical: "Physical", season: "Season", date: "Date", history: "History", save: "Save", cancel: "Cancel", edit: "Edit", delete: "Delete", personality: "Personality", recFor: "Recommended for" },
  de: { title: "Attribut-Entwicklung", add: "Snapshot erfassen", noData: "Keine Snapshots erfasst", overall: "Gesamt", pace: "Tempo", shooting: "Schuss", passing: "Passen", dribbling: "Dribbling", defending: "Verteidigung", physical: "Physis", season: "Saison", date: "Datum", history: "Verlauf", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", delete: "Löschen", personality: "Persönlichkeit", recFor: "Empfohlen für" },
  es: { title: "Evolución de Atributos", add: "Añadir Snapshot", noData: "Sin snapshots registrados", overall: "Overall", pace: "Ritmo", shooting: "Tiro", passing: "Pase", dribbling: "Regate", defending: "Defensa", physical: "Físico", season: "Temporada", date: "Fecha", history: "Historial", save: "Guardar", cancel: "Cancelar", edit: "Editar", delete: "Eliminar", personality: "Personalidad", recFor: "Recomendado para" },
};

function PersonalityCard({ id, lang, t }: { id: string; lang: Lang; t: { personality: string; recFor: string } }) {
  const p = getPersonality(id);
  if (!p) return null;
  return (
    <div style={{ borderRadius: 16, padding: "16px 18px", marginBottom: 16, background: `rgba(${p.rgb},0.07)`, border: `1px solid rgba(${p.rgb},0.22)` }}>
      <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>{t.personality}</p>
      <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 10 }}>
        <PersonalityLogo id={p.id} size={30} />
        <span style={{ color: "white", fontWeight: 900, fontSize: 17 }}>{p.name[lang] ?? p.name.pt}</span>
      </div>
      <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 12, lineHeight: 1.6, marginBottom: 12 }}>{p.desc[lang] ?? p.desc.pt}</p>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>{t.recFor}:</span>
        {p.recommended.map((r) => (
          <span key={r} style={{ fontSize: 10, fontWeight: 800, color: p.color, background: `rgba(${p.rgb},0.15)`, padding: "3px 8px", borderRadius: 6 }}>{r}</span>
        ))}
      </div>
    </div>
  );
}

const ATTR_KEYS = ["pace", "shooting", "passing", "dribbling", "defending", "physical"] as const;

const EMPTY_FORM = { date: "", seasonYear: "", pace: "", shooting: "", passing: "", dribbling: "", defending: "", physical: "", overall: "" };

function AttrBar({ label, value, prev }: { label: string; value: number; prev?: number }) {
  const pct = Math.min(99, Math.max(1, value));
  const color = value >= 80 ? "#00e676" : value >= 65 ? "#fbbf24" : "rgba(255,255,255,0.4)";
  const diff = prev !== undefined ? value - prev : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, width: 76, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.6s ease" }} />
      </div>
      <span style={{ color, fontSize: 12, fontWeight: 700, width: 22, textAlign: "right" }}>{value}</span>
      {diff !== null && diff !== 0 && (
        <span style={{ fontSize: 10, color: diff > 0 ? "#00e676" : "#f87171", width: 26, textAlign: "right" }}>
          {diff > 0 ? `+${diff}` : diff}
        </span>
      )}
    </div>
  );
}

export function PlayerAttributeChart({ careerId, lang, career, onCareerUpdated }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [snapshots, setSnapshots] = useState<PlayerAttributeSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerAttributeSnapshot | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const attrLabel = (k: string) => {
    const m: Record<string, string> = { pace: t.pace, shooting: t.shooting, passing: t.passing, dribbling: t.dribbling, defending: t.defending, physical: t.physical };
    return m[k] ?? k;
  };

  const fetchSnapshots = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/attributes`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { snapshots: PlayerAttributeSnapshot[] };
        setSnapshots(data.snapshots);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchSnapshots(); }, [fetchSnapshots]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, date: new Date().toISOString().slice(0, 10) });
    setShowForm(true);
  };

  const openEdit = (s: PlayerAttributeSnapshot) => {
    setEditing(s);
    setForm({ date: s.date, seasonYear: s.seasonYear, pace: String(s.pace), shooting: String(s.shooting), passing: String(s.passing), dribbling: String(s.dribbling), defending: String(s.defending), physical: String(s.physical), overall: String(s.overall) });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.overall) return;
    setSaving(true);
    try {
      const body = {
        date: form.date || new Date().toISOString().slice(0, 10),
        seasonYear: form.seasonYear,
        pace: parseInt(form.pace) || 0,
        shooting: parseInt(form.shooting) || 0,
        passing: parseInt(form.passing) || 0,
        dribbling: parseInt(form.dribbling) || 0,
        defending: parseInt(form.defending) || 0,
        physical: parseInt(form.physical) || 0,
        overall: parseInt(form.overall) || 0,
      };
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/attributes/${editing.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) {
          const data = await res.json() as { snapshot: PlayerAttributeSnapshot };
          setSnapshots(prev => prev.map(s => s.id === editing.id ? data.snapshot : s));
        }
      } else {
        const res = await fetch(`/api/player/${careerId}/attributes`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) {
          const data = await res.json() as { snapshot: PlayerAttributeSnapshot };
          setSnapshots(prev => [...prev, data.snapshot]);
        }
      }
      setShowForm(false);
      setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete snapshot?" : lang === "de" ? "Snapshot löschen?" : lang === "es" ? "¿Eliminar snapshot?" : "Excluir snapshot?")) return;
    try {
      await fetch(`/api/player/${careerId}/attributes/${id}`, { method: "DELETE", headers: authHeader() });
      setSnapshots(prev => prev.filter(s => s.id !== id));
    } catch { /* ignore */ }
  };

  const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const prev = snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;

  const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button onClick={openCreate} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          + {t.add}
        </button>
      </div>

      {career?.personality && <PersonalityCard id={career.personality} lang={lang} t={t} />}

      <PlayerDetailedAttributes career={career ?? null} lang={lang} onSaved={onCareerUpdated} />

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : snapshots.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <>
          {/* Latest snapshot card */}
          {latest && (
            <div style={{ padding: 16, borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div>
                  <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>Overall</span>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                    <span style={{ color: G, fontWeight: 900, fontSize: 36, lineHeight: 1 }}>{latest.overall}</span>
                    {prev && latest.overall !== prev.overall && (
                      <span style={{ fontSize: 12, color: latest.overall > prev.overall ? "#00e676" : "#f87171" }}>
                        {latest.overall > prev.overall ? `+${latest.overall - prev.overall}` : latest.overall - prev.overall}
                      </span>
                    )}
                  </div>
                  <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{latest.date} {latest.seasonYear && `· ${latest.seasonYear}`}</span>
                </div>
                <div style={{ display: "flex", gap: 5 }}>
                  <button onClick={() => openEdit(latest)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>✏️</button>
                  <button onClick={() => void handleDelete(latest.id)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {ATTR_KEYS.map(k => (
                  <AttrBar key={k} label={attrLabel(k)} value={latest[k]} prev={prev?.[k]} />
                ))}
              </div>
            </div>
          )}

          {/* History */}
          {snapshots.length > 1 && (
            <div style={{ padding: 14, borderRadius: 12, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>{t.history}</p>
              <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 4 }}>
                {[...snapshots].reverse().map((s, i) => (
                  <div key={s.id} style={{ flexShrink: 0, textAlign: "center", padding: "10px 12px", borderRadius: 10, background: i === 0 ? `rgba(${G_RGB},0.08)` : "rgba(255,255,255,0.03)", border: `1px solid ${i === 0 ? `rgba(${G_RGB},0.2)` : "rgba(255,255,255,0.05)"}`, cursor: "pointer", minWidth: 64 }} onClick={() => openEdit(s)}>
                    <p style={{ color: i === 0 ? G : "white", fontWeight: 900, fontSize: 20, lineHeight: 1 }}>{s.overall}</p>
                    <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, marginTop: 3 }}>{s.date.slice(0, 7)}</p>
                    {s.seasonYear && <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 9 }}>{s.seasonYear}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal */}
      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16 }}>📈 {editing ? t.edit : t.add}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.date}</label>
                <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.season}</label>
                <input value={form.seasonYear} onChange={e => setForm(f => ({ ...f, seasonYear: e.target.value }))} placeholder="2024/25" style={inputStyle} />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.overall} *</label>
              <input type="number" min={1} max={99} value={form.overall} onChange={e => setForm(f => ({ ...f, overall: e.target.value }))} placeholder="75" style={inputStyle} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
              {ATTR_KEYS.map(k => (
                <div key={k}>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{attrLabel(k)}</label>
                  <input type="number" min={1} max={99} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} placeholder="70" style={inputStyle} />
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setShowForm(false); setEditing(null); }} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void handleSave()} disabled={saving || !form.overall} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !form.overall ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
