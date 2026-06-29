import { useState, useEffect, useCallback } from "react";
import type { PlayerTransferInterest } from "@/types/player";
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
  club: string; league: string; offer: string; wage: string; years: string; status: string; date: string; notes: string;
  pending: string; accepted: string; rejected: string; negotiating: string;
}> = {
  pt: { title: "Interesses de Transferência", add: "Novo Interesse", noData: "Nenhum interesse registrado", save: "Salvar", cancel: "Cancelar", edit: "Editar", delete: "Excluir", club: "Clube", league: "Liga", offer: "Valor da Oferta", wage: "Salário/semana", years: "Anos de Contrato", status: "Status", date: "Data", notes: "Notas", pending: "Pendente", accepted: "Aceito", rejected: "Rejeitado", negotiating: "Negociando" },
  en: { title: "Transfer Interests", add: "New Interest", noData: "No interests recorded", save: "Save", cancel: "Cancel", edit: "Edit", delete: "Delete", club: "Club", league: "League", offer: "Offer Amount", wage: "Wage/week", years: "Contract Years", status: "Status", date: "Date", notes: "Notes", pending: "Pending", accepted: "Accepted", rejected: "Rejected", negotiating: "Negotiating" },
  de: { title: "Transferinteressen", add: "Neues Interesse", noData: "Keine Interessen erfasst", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", delete: "Löschen", club: "Verein", league: "Liga", offer: "Angebotsbetrag", wage: "Wochenlohn", years: "Vertragsjahre", status: "Status", date: "Datum", notes: "Notizen", pending: "Ausstehend", accepted: "Akzeptiert", rejected: "Abgelehnt", negotiating: "Verhandlung" },
  es: { title: "Intereses de Transferencia", add: "Nuevo Interés", noData: "Sin intereses registrados", save: "Guardar", cancel: "Cancelar", edit: "Editar", delete: "Eliminar", club: "Club", league: "Liga", offer: "Importe Oferta", wage: "Salario/sem", years: "Años Contrato", status: "Estado", date: "Fecha", notes: "Notas", pending: "Pendiente", accepted: "Aceptado", rejected: "Rechazado", negotiating: "Negociando" },
};

const STATUS_CONFIG: Record<string, { color: string; bg: string }> = {
  pending: { color: "#fbbf24", bg: "rgba(251,191,36,0.12)" },
  accepted: { color: "#00e676", bg: "rgba(0,230,118,0.12)" },
  rejected: { color: "#f87171", bg: "rgba(248,113,113,0.12)" },
  negotiating: { color: "#60a5fa", bg: "rgba(96,165,250,0.12)" },
};

const EMPTY_FORM = { clubName: "", clubLogo: "", leagueName: "", offerAmount: "", contractYears: "", wagePerWeek: "", status: "pending" as "pending" | "accepted" | "rejected" | "negotiating", date: "", notes: "" };

const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

export function PlayerTransferInterests({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const currency = useCurrency();
  const sym = currencySymbol(currency);
  const [interests, setInterests] = useState<PlayerTransferInterest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerTransferInterest | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const fetchInterests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/transfers`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { transfers: PlayerTransferInterest[] };
        setInterests(data.transfers ?? []);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchInterests(); }, [fetchInterests]);

  const openCreate = () => { setEditing(null); setForm({ ...EMPTY_FORM, date: new Date().toISOString().slice(0, 10) }); setShowForm(true); };
  const openEdit = (i: PlayerTransferInterest) => {
    setEditing(i);
    setForm({ clubName: i.clubName, clubLogo: i.clubLogo ?? "", leagueName: i.leagueName ?? "", offerAmount: i.offerAmount ?? "", contractYears: String(i.contractYears ?? ""), wagePerWeek: i.wagePerWeek ?? "", status: i.status, date: i.date ?? "", notes: i.notes ?? "" });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.clubName.trim()) return;
    setSaving(true);
    try {
      const body = { ...form, contractYears: parseInt(form.contractYears) || 0 };
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/transfers/${editing.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) { const d = await res.json() as { transfer: PlayerTransferInterest }; setInterests(p => p.map(x => x.id === editing.id ? d.transfer : x)); }
      } else {
        const res = await fetch(`/api/player/${careerId}/transfers`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) { const d = await res.json() as { transfer: PlayerTransferInterest }; setInterests(p => [d.transfer, ...p]); }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete interest?" : lang === "de" ? "Interesse löschen?" : lang === "es" ? "¿Eliminar interés?" : "Excluir interesse?")) return;
    try {
      await fetch(`/api/player/${careerId}/transfers/${id}`, { method: "DELETE", headers: authHeader() });
      setInterests(p => p.filter(x => x.id !== id));
    } catch { /* ignore */ }
  };

  const statusLabel = (s: string) => ({ pending: t.pending, accepted: t.accepted, rejected: t.rejected, negotiating: t.negotiating }[s] ?? s);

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
      ) : interests.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>💸</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {interests.map(i => {
            const cfg = STATUS_CONFIG[i.status] ?? STATUS_CONFIG.pending;
            return (
              <div key={i.id} style={{ padding: "14px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  {i.clubLogo ? (
                    <img src={i.clubLogo} alt="" style={{ width: 40, height: 40, objectFit: "contain", borderRadius: 8, flexShrink: 0 }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: "rgba(255,255,255,0.04)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>🏟️</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ color: "white", fontWeight: 700, fontSize: 14 }}>{i.clubName}</span>
                      <span style={{ padding: "2px 8px", borderRadius: 6, background: cfg.bg, color: cfg.color, fontSize: 10, fontWeight: 700 }}>{statusLabel(i.status)}</span>
                    </div>
                    {i.leagueName && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 2 }}>{i.leagueName}</p>}
                    <div style={{ display: "flex", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                      {i.offerAmount && <span style={{ color: G, fontSize: 12, fontWeight: 700 }}>{i.offerAmount}</span>}
                      {i.wagePerWeek && <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>{sym}{i.wagePerWeek}/wk</span>}
                      {i.contractYears > 0 && <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>{i.contractYears}y</span>}
                      {i.date && <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{i.date}</span>}
                    </div>
                    {i.notes && <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 11, marginTop: 4, lineHeight: 1.4 }}>{i.notes}</p>}
                  </div>
                  <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                    <button onClick={() => openEdit(i)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>✏️</button>
                    <button onClick={() => void handleDelete(i.id)} style={{ width: 26, height: 26, borderRadius: 6, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 420, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16 }}>💸 {editing ? t.edit : t.add}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.club} *</label>
                <input value={form.clubName} onChange={e => setForm(f => ({ ...f, clubName: e.target.value }))} placeholder="Bayern Munich" style={inputStyle} />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.league}</label>
                <input value={form.leagueName} onChange={e => setForm(f => ({ ...f, leagueName: e.target.value }))} placeholder="Bundesliga" style={inputStyle} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.offer}</label>
                  <input value={form.offerAmount} onChange={e => setForm(f => ({ ...f, offerAmount: e.target.value }))} placeholder={`${sym}80M`} style={inputStyle} />
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.wage}</label>
                  <input value={form.wagePerWeek} onChange={e => setForm(f => ({ ...f, wagePerWeek: e.target.value }))} placeholder="250k" style={inputStyle} />
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.years}</label>
                  <input type="number" min={1} max={10} value={form.contractYears} onChange={e => setForm(f => ({ ...f, contractYears: e.target.value }))} placeholder="4" style={inputStyle} />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.status}</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as typeof form.status }))} style={{ ...inputStyle }}>
                    {(["pending","negotiating","accepted","rejected"] as const).map(v => <option key={v} value={v} style={{ background: "#09090f" }}>{statusLabel(v)}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.date}</label>
                  <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
                </div>
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.notes}</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} style={{ ...inputStyle, resize: "none" }} />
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
