import { useState, useEffect } from "react";
import type { PlayerContractInfo } from "@/types/player";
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
  title: string; edit: string; save: string; cancel: string; noData: string; setup: string;
  club: string; marketValue: string; wage: string; until: string; updated: string;
}> = {
  pt: { title: "Contrato & Valor de Mercado", edit: "Editar", save: "Salvar", cancel: "Cancelar", noData: "Nenhuma informação contratual", setup: "Configurar Contrato", club: "Clube Atual", marketValue: "Valor de Mercado", wage: "Salário/semana", until: "Contrato até", updated: "Atualizado" },
  en: { title: "Contract & Market Value", edit: "Edit", save: "Save", cancel: "Cancel", noData: "No contract information", setup: "Setup Contract", club: "Current Club", marketValue: "Market Value", wage: "Wage/week", until: "Contract until", updated: "Updated" },
  de: { title: "Vertrag & Marktwert", edit: "Bearbeiten", save: "Speichern", cancel: "Abbrechen", noData: "Keine Vertragsdaten", setup: "Vertrag einrichten", club: "Aktueller Verein", marketValue: "Marktwert", wage: "Wochenlohn", until: "Vertrag bis", updated: "Aktualisiert" },
  es: { title: "Contrato & Valor de Mercado", edit: "Editar", save: "Guardar", cancel: "Cancelar", noData: "Sin información contractual", setup: "Configurar Contrato", club: "Club Actual", marketValue: "Valor de Mercado", wage: "Salario/sem", until: "Contrato hasta", updated: "Actualizado" },
};

const inputStyle = { width: "100%", padding: "10px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

const EMPTY_FORM = { currentClub: "", marketValue: "", weeklyWage: "", contractUntil: "" };

export function PlayerContractCard({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const currency = useCurrency();
  const sym = currencySymbol(currency);
  const [contract, setContract] = useState<PlayerContractInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/player/${careerId}/contract`, { headers: authHeader() })
      .then(r => r.ok ? r.json() as Promise<{ contract: PlayerContractInfo | null }> : { contract: null })
      .then(d => { setContract(d.contract); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [careerId]);

  const openEdit = () => {
    setForm({ currentClub: contract?.currentClub ?? "", marketValue: contract?.marketValue ?? "", weeklyWage: contract?.weeklyWage ?? "", contractUntil: contract?.contractUntil ?? "" });
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/player/${careerId}/contract`, {
        method: "PUT",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        const data = await res.json() as { contract: PlayerContractInfo };
        setContract(data.contract);
        setEditing(false);
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const formatDate = (d: string) => {
    if (!d) return "—";
    try { return new Date(d).toLocaleDateString(); } catch { return d; }
  };

  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
        <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
      </div>
    );
  }

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        {!editing && (
          <button onClick={openEdit} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            {contract ? `✏️ ${t.edit}` : `+ ${t.setup}`}
          </button>
        )}
      </div>

      {editing ? (
        <div style={{ padding: 16, borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.club}</label>
              <input value={form.currentClub} onChange={e => setForm(f => ({ ...f, currentClub: e.target.value }))} placeholder="Manchester City" style={inputStyle} />
            </div>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.marketValue}</label>
              <input value={form.marketValue} onChange={e => setForm(f => ({ ...f, marketValue: e.target.value }))} placeholder={`${sym}120M`} style={inputStyle} />
            </div>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.wage}</label>
              <input value={form.weeklyWage} onChange={e => setForm(f => ({ ...f, weeklyWage: e.target.value }))} placeholder={`${sym}350,000`} style={inputStyle} />
            </div>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.until}</label>
              <input type="date" value={form.contractUntil} onChange={e => setForm(f => ({ ...f, contractUntil: e.target.value }))} style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button onClick={() => setEditing(false)} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
            <button onClick={() => void handleSave()} disabled={saving} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
          </div>
        </div>
      ) : contract ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Market value hero */}
          <div style={{ padding: "24px 20px", borderRadius: 16, background: `linear-gradient(135deg, rgba(${G_RGB},0.08) 0%, rgba(${G_RGB},0.02) 100%)`, border: `1px solid rgba(${G_RGB},0.15)`, textAlign: "center" }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>{t.marketValue}</p>
            <p style={{ color: G, fontWeight: 900, fontSize: 40, lineHeight: 1 }}>{contract.marketValue || "—"}</p>
            {contract.currentClub && <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, marginTop: 8 }}>🏟️ {contract.currentClub}</p>}
          </div>

          {/* Contract details */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div style={{ padding: "14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", textAlign: "center" }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{t.wage}</p>
              <p style={{ color: "white", fontWeight: 700, fontSize: 18 }}>{contract.weeklyWage || "—"}</p>
            </div>
            <div style={{ padding: "14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", textAlign: "center" }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{t.until}</p>
              <p style={{ color: "white", fontWeight: 700, fontSize: 18 }}>{formatDate(contract.contractUntil)}</p>
            </div>
          </div>

          {contract.updatedAt && (
            <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 10, textAlign: "center" }}>
              {t.updated}: {new Date(contract.updatedAt).toLocaleDateString()}
            </p>
          )}
        </div>
      ) : (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>💰</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      )}
    </div>
  );
}
