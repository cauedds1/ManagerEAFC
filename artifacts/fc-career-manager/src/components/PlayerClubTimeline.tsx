import { useState, useEffect, useCallback } from "react";
import type { PlayerClubEntry } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";
import { useCurrency } from "@/hooks/useCurrency";
import { currencySymbol } from "@/lib/currency";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang }

const LABELS: Record<Lang, {
  title: string; add: string; noData: string; save: string; cancel: string; edit: string; delete: string;
  club: string; league: string; startSeason: string; endSeason: string;
  apps: string; goals: string; assists: string; avgRating: string;
  fee: string; transferType: string; squadPreset: string; base: string; empty: string;
}> = {
  pt: { title: "Histórico de Clubes", add: "Adicionar Clube", noData: "Nenhum clube registrado", save: "Salvar", cancel: "Cancelar", edit: "Editar", delete: "Excluir", club: "Clube", league: "Liga", startSeason: "Início", endSeason: "Fim", apps: "Jogos", goals: "Gols", assists: "Assists", avgRating: "Média", fee: "Valor da Transferência", transferType: "Tipo", squadPreset: "Elenco", base: "Elenco base", empty: "Elenco zerado" },
  en: { title: "Club History", add: "Add Club", noData: "No clubs recorded", save: "Save", cancel: "Cancel", edit: "Edit", delete: "Delete", club: "Club", league: "League", startSeason: "From", endSeason: "To", apps: "Apps", goals: "Goals", assists: "Assists", avgRating: "Avg Rating", fee: "Transfer Fee", transferType: "Type", squadPreset: "Squad", base: "Full squad", empty: "Empty squad" },
  de: { title: "Vereinshistorie", add: "Verein hinzufügen", noData: "Keine Vereine erfasst", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", delete: "Löschen", club: "Verein", league: "Liga", startSeason: "Von", endSeason: "Bis", apps: "Spiele", goals: "Tore", assists: "Vorlagen", avgRating: "Ø Note", fee: "Ablöse", transferType: "Art", squadPreset: "Kader", base: "Voller Kader", empty: "Leerer Kader" },
  es: { title: "Historial de Clubes", add: "Añadir Club", noData: "Sin clubes registrados", save: "Guardar", cancel: "Cancelar", edit: "Editar", delete: "Eliminar", club: "Club", league: "Liga", startSeason: "Desde", endSeason: "Hasta", apps: "PJ", goals: "Goles", assists: "Asist.", avgRating: "Prom.", fee: "Coste Traspaso", transferType: "Tipo", squadPreset: "Plantilla", base: "Plantilla completa", empty: "Plantilla vacía" },
};

const EMPTY_FORM = { clubName: "", clubLogo: "", leagueName: "", startSeason: "", endSeason: "", appearances: "", goals: "", assists: "", avgRating: "", transferFee: "", transferType: "free", squadPreset: "base" as "base" | "empty" };

const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

export function PlayerClubTimeline({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const currency = useCurrency();
  const sym = currencySymbol(currency);
  const [clubs, setClubs] = useState<PlayerClubEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerClubEntry | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/clubs`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { clubs: PlayerClubEntry[] };
        setClubs(data.clubs);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchClubs(); }, [fetchClubs]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (c: PlayerClubEntry) => {
    setEditing(c);
    setForm({ clubName: c.clubName, clubLogo: c.clubLogo ?? "", leagueName: c.leagueName ?? "", startSeason: c.startSeason ?? "", endSeason: c.endSeason ?? "", appearances: String(c.appearances ?? ""), goals: String(c.goals ?? ""), assists: String(c.assists ?? ""), avgRating: c.avgRating ?? "", transferFee: c.transferFee ?? "", transferType: c.transferType ?? "free", squadPreset: c.squadPreset ?? "base" });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.clubName.trim()) return;
    setSaving(true);
    try {
      const body = { ...form, appearances: parseInt(form.appearances) || 0, goals: parseInt(form.goals) || 0, assists: parseInt(form.assists) || 0 };
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/clubs/${editing.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) { const d = await res.json() as { club: PlayerClubEntry }; setClubs(p => p.map(c => c.id === editing.id ? d.club : c)); }
      } else {
        const res = await fetch(`/api/player/${careerId}/clubs`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) { const d = await res.json() as { club: PlayerClubEntry }; setClubs(p => [d.club, ...p]); }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Remove club?" : lang === "de" ? "Verein entfernen?" : lang === "es" ? "¿Eliminar club?" : "Remover clube?")) return;
    try {
      await fetch(`/api/player/${careerId}/clubs/${id}`, { method: "DELETE", headers: authHeader() });
      setClubs(p => p.filter(c => c.id !== id));
    } catch { /* ignore */ }
  };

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
      ) : clubs.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
          {clubs.map((c, i) => (
            <div key={c.id} style={{ display: "flex", gap: 12, position: "relative" }}>
              {/* Timeline line */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: G, marginTop: 14, flexShrink: 0 }} />
                {i < clubs.length - 1 && <div style={{ width: 2, flex: 1, background: "rgba(255,255,255,0.08)", minHeight: 20 }} />}
              </div>
              {/* Card */}
              <div style={{ flex: 1, padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {c.clubLogo && <img src={c.clubLogo} alt="" style={{ width: 24, height: 24, objectFit: "contain" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                      <span style={{ color: "white", fontWeight: 700, fontSize: 14 }}>{c.clubName}</span>
                    </div>
                    {c.leagueName && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 2 }}>{c.leagueName}</p>}
                    <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 10, marginTop: 2 }}>
                      {[c.startSeason, c.endSeason].filter(Boolean).join(" → ")}
                      {c.transferType && ` · ${c.transferType}`}
                    </p>
                    <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                      {c.appearances > 0 && <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>{c.appearances} {t.apps}</span>}
                      {c.goals > 0 && <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>{c.goals} {t.goals}</span>}
                      {c.assists > 0 && <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 11 }}>{c.assists} {t.assists}</span>}
                      {c.avgRating && parseFloat(c.avgRating) > 0 && <span style={{ color: G, fontSize: 11, fontWeight: 700 }}>{c.avgRating}</span>}
                    </div>
                    {c.squadPreset && (
                      <span style={{ display: "inline-block", marginTop: 6, padding: "2px 8px", borderRadius: 5, background: c.squadPreset === "base" ? `rgba(${G_RGB},0.1)` : "rgba(255,255,255,0.05)", border: `1px solid ${c.squadPreset === "base" ? `rgba(${G_RGB},0.2)` : "rgba(255,255,255,0.08)"}`, color: c.squadPreset === "base" ? G : "rgba(255,255,255,0.4)", fontSize: 9, fontWeight: 600 }}>
                        {c.squadPreset === "base" ? t.base : t.empty}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                    <button onClick={() => openEdit(c)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>✏️</button>
                    <button onClick={() => void handleDelete(c.id)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 420, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16 }}>🏟️ {editing ? t.edit : t.add}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.club} *</label>
                <input value={form.clubName} onChange={e => setForm(f => ({ ...f, clubName: e.target.value }))} placeholder="Manchester City" style={inputStyle} />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.league}</label>
                <input value={form.leagueName} onChange={e => setForm(f => ({ ...f, leagueName: e.target.value }))} placeholder="Premier League" style={inputStyle} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.startSeason}</label>
                  <input value={form.startSeason} onChange={e => setForm(f => ({ ...f, startSeason: e.target.value }))} placeholder="2024/25" style={inputStyle} />
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.endSeason}</label>
                  <input value={form.endSeason} onChange={e => setForm(f => ({ ...f, endSeason: e.target.value }))} placeholder="2026/27" style={inputStyle} />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                {([["appearances", t.apps], ["goals", t.goals], ["assists", t.assists], ["avgRating", t.avgRating]] as const).map(([k, label]) => (
                  <div key={k}>
                    <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 5 }}>{label}</label>
                    <input type={k === "avgRating" ? "text" : "number"} min={0} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} placeholder={k === "avgRating" ? "7.5" : "0"} style={inputStyle} />
                  </div>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.transferType}</label>
                  <select value={form.transferType} onChange={e => setForm(f => ({ ...f, transferType: e.target.value }))} style={{ ...inputStyle }}>
                    {["free","loan","transfer","youth"].map(v => <option key={v} value={v} style={{ background: "#09090f" }}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.squadPreset}</label>
                  <select value={form.squadPreset} onChange={e => setForm(f => ({ ...f, squadPreset: e.target.value as "base" | "empty" }))} style={{ ...inputStyle }}>
                    <option value="base" style={{ background: "#09090f" }}>{t.base}</option>
                    <option value="empty" style={{ background: "#09090f" }}>{t.empty}</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.fee}</label>
                <input value={form.transferFee} onChange={e => setForm(f => ({ ...f, transferFee: e.target.value }))} placeholder={`${sym}50M`} style={inputStyle} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => { setShowForm(false); setEditing(null); }} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void handleSave()} disabled={saving || !form.clubName.trim()} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !form.clubName.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
