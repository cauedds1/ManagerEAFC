import { useState, useEffect } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerContractInfo } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { useCurrency } from "@/hooks/useCurrency";
import { currencySymbol } from "@/lib/currency";

const G = "#00e676";
const G_RGB = "0,230,118";

interface Props { careerId: number; lang: Lang }

const L: Record<Lang, Record<string, string>> = {
  pt: { title: "Contrato & Valor de Mercado", edit: "Editar", setup: "Configurar Contrato", renew: "Renovar contrato", save: "Salvar", cancel: "Cancelar", noData: "Nenhuma informação contratual", noDataHint: "Configure seu contrato para acompanhar salário, valor de mercado e o tempo restante.", club: "Clube atual", marketValue: "Valor de mercado", wage: "Salário/semana", remaining: "Tempo restante", expired: "Contrato expirado", start: "Início", end: "Término", contractLen: "Anos de contrato", addYears: "Anos a acrescentar", renewTitle: "Renovar contrato", renewHint: "O tempo é somado ao contrato atual.", year: "ano", years: "anos", month: "mês", months: "meses", and: "e", asOf: "com base na última partida", noMatchesYet: "registre partidas para o tempo contar", setupTitle: "Configurar contrato" },
  en: { title: "Contract & Market Value", edit: "Edit", setup: "Setup Contract", renew: "Renew contract", save: "Save", cancel: "Cancel", noData: "No contract information", noDataHint: "Set up your contract to track wage, market value and time remaining.", club: "Current club", marketValue: "Market value", wage: "Wage/week", remaining: "Time remaining", expired: "Contract expired", start: "Start", end: "End", contractLen: "Contract years", addYears: "Years to add", renewTitle: "Renew contract", renewHint: "Added on top of the current contract.", year: "year", years: "years", month: "month", months: "months", and: "and", asOf: "as of your last match", noMatchesYet: "register matches for time to count", setupTitle: "Set up contract" },
  de: { title: "Vertrag & Marktwert", edit: "Bearbeiten", setup: "Vertrag einrichten", renew: "Vertrag verlängern", save: "Speichern", cancel: "Abbrechen", noData: "Keine Vertragsdaten", noDataHint: "Richte deinen Vertrag ein, um Gehalt, Marktwert und Restlaufzeit zu verfolgen.", club: "Aktueller Verein", marketValue: "Marktwert", wage: "Wochenlohn", remaining: "Restlaufzeit", expired: "Vertrag abgelaufen", start: "Beginn", end: "Ende", contractLen: "Vertragsjahre", addYears: "Jahre hinzufügen", renewTitle: "Vertrag verlängern", renewHint: "Wird zum aktuellen Vertrag addiert.", year: "Jahr", years: "Jahre", month: "Monat", months: "Monate", and: "und", asOf: "Stand: letztes Spiel", noMatchesYet: "erfasse Spiele, damit die Zeit läuft", setupTitle: "Vertrag einrichten" },
  es: { title: "Contrato & Valor de Mercado", edit: "Editar", setup: "Configurar Contrato", renew: "Renovar contrato", save: "Guardar", cancel: "Cancelar", noData: "Sin información contractual", noDataHint: "Configura tu contrato para seguir salario, valor de mercado y tiempo restante.", club: "Club actual", marketValue: "Valor de mercado", wage: "Salario/sem", remaining: "Tiempo restante", expired: "Contrato expirado", start: "Inicio", end: "Fin", contractLen: "Años de contrato", addYears: "Años a añadir", renewTitle: "Renovar contrato", renewHint: "Se suma al contrato actual.", year: "año", years: "años", month: "mes", months: "meses", and: "y", asOf: "según tu último partido", noMatchesYet: "registra partidos para que el tiempo corra", setupTitle: "Configurar contrato" },
};

const inp = { width: "100%", padding: "10px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };
const lbl = { color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 } as const;

function fmtDate(d: string, lang: Lang) {
  if (!d) return "—";
  try { return new Date(d + "T00:00:00").toLocaleDateString(lang === "en" ? "en-GB" : lang === "de" ? "de-DE" : lang === "es" ? "es-ES" : "pt-BR", { day: "2-digit", month: "short", year: "numeric" }); }
  catch { return d; }
}

// Months between two YYYY-MM-DD dates (a → b), never negative.
function monthsBetween(a: string, b: string): number {
  const pa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a), pb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
  if (!pa || !pb) return 0;
  let m = (parseInt(pb[1]) - parseInt(pa[1])) * 12 + (parseInt(pb[2]) - parseInt(pa[2]));
  if (parseInt(pb[3]) < parseInt(pa[3])) m -= 1; // partial month not yet completed
  return Math.max(0, m);
}
function remainingLabel(totalMonths: number, t: Record<string, string>): string {
  const y = Math.floor(totalMonths / 12), mo = totalMonths % 12;
  const parts: string[] = [];
  if (y > 0) parts.push(`${y} ${y === 1 ? t.year : t.years}`);
  if (mo > 0) parts.push(`${mo} ${mo === 1 ? t.month : t.months}`);
  if (parts.length === 0) return `0 ${t.months}`;
  return parts.join(` ${t.and} `);
}

export function PlayerContractCard({ careerId, lang }: Props) {
  const t = L[lang] ?? L.pt;
  const currency = useCurrency();
  const sym = currencySymbol(currency);
  const [contract, setContract] = useState<PlayerContractInfo | null>(null);
  const [currentDate, setCurrentDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const errMsg = lang === "en" ? "Couldn't save. Try again." : lang === "de" ? "Speichern fehlgeschlagen. Erneut versuchen." : lang === "es" ? "No se pudo guardar. Inténtalo de nuevo." : "Não foi possível salvar. Tente novamente.";

  const load = () => {
    setLoading(true);
    playerRawFetch(`/api/player/${careerId}/contract`)
      .then(r => r.ok ? r.json() as Promise<{ contract: PlayerContractInfo | null; currentDate: string | null }> : { contract: null, currentDate: null })
      .then(d => { setContract(d.contract); setCurrentDate(d.currentDate ?? null); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(load, [careerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Setup/edit form ──
  const [form, setForm] = useState({ currentClub: "", marketValue: "", weeklyWage: "", years: 4 });
  const openEdit = () => {
    setForm({ currentClub: contract?.currentClub ?? "", marketValue: contract?.marketValue ?? "", weeklyWage: contract?.weeklyWage ?? "", years: 4 });
    setSaveError(false);
    setEditing(true);
  };
  const saveContract = async () => {
    setSaving(true);
    setSaveError(false);
    // Start = in-game now (last match) or today; end = start + years.
    const start = currentDate || new Date().toISOString().slice(0, 10);
    const y = parseInt(String(form.years), 10) || 4;
    const end = `${parseInt(start.slice(0, 4), 10) + y}${start.slice(4)}`;
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/contract`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentClub: form.currentClub, marketValue: form.marketValue, weeklyWage: form.weeklyWage, contractStart: start, contractEnd: end }),
      });
      if (res.ok) { const d = await res.json() as { contract: PlayerContractInfo }; setContract(d.contract); setEditing(false); }
      else setSaveError(true);
    } catch { setSaveError(true); } finally { setSaving(false); }
  };

  // ── Renew ──
  const [renewForm, setRenewForm] = useState({ addYears: 2, weeklyWage: "" });
  const openRenew = () => { setRenewForm({ addYears: 2, weeklyWage: contract?.weeklyWage ?? "" }); setSaveError(false); setRenewing(true); };
  const doRenew = async () => {
    setSaving(true);
    setSaveError(false);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/contract/renew`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addYears: renewForm.addYears, weeklyWage: renewForm.weeklyWage }),
      });
      if (res.ok) { const d = await res.json() as { contract: PlayerContractInfo }; setContract(d.contract); setRenewing(false); }
      else setSaveError(true);
    } catch { setSaveError(true); } finally { setSaving(false); }
  };

  if (loading) {
    return <div style={{ display: "flex", justifyContent: "center", padding: 48 }}><div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" /></div>;
  }

  const now = currentDate || (contract?.contractStart ?? new Date().toISOString().slice(0, 10));
  const end = contract?.contractEnd || contract?.contractUntil || "";
  const start = contract?.contractStart || "";
  const totalMonths = start && end ? monthsBetween(start, end) : 0;
  const remMonths = end ? monthsBetween(now, end) : 0;
  const elapsed = totalMonths > 0 ? Math.max(0, Math.min(1, 1 - remMonths / totalMonths)) : 0;
  const expired = !!end && now >= end;

  return (
    <div style={{ width: "100%", padding: "20px clamp(16px, 3vw, 32px) 48px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 20 }}>💼 {t.title}</h2>
        {!editing && (
          <div style={{ display: "flex", gap: 8 }}>
            {contract && <button onClick={openRenew} style={{ padding: "8px 16px", borderRadius: 10, background: G, border: "none", color: "#09090f", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>🖊 {t.renew}</button>}
            <button onClick={openEdit} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{contract ? `✏️ ${t.edit}` : `+ ${t.setup}`}</button>
          </div>
        )}
      </div>

      {editing ? (
        <div style={{ maxWidth: 460 }}>
          <div style={{ padding: 18, borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", gap: 12 }}>
            <div><label style={lbl}>{t.club}</label><input value={form.currentClub} onChange={e => setForm(f => ({ ...f, currentClub: e.target.value }))} placeholder="Arsenal" style={inp} /></div>
            <div><label style={lbl}>{t.marketValue}</label><input value={form.marketValue} onChange={e => setForm(f => ({ ...f, marketValue: e.target.value }))} placeholder={`${sym}120M`} style={inp} /></div>
            <div><label style={lbl}>{t.wage}</label><input value={form.weeklyWage} onChange={e => setForm(f => ({ ...f, weeklyWage: e.target.value }))} placeholder={`${sym}250k`} style={inp} /></div>
            <div>
              <label style={lbl}>{t.contractLen}</label>
              <div style={{ display: "flex", gap: 6 }}>
                {[1, 2, 3, 4, 5].map(y => (
                  <button key={y} onClick={() => setForm(f => ({ ...f, years: y }))} style={{ flex: 1, padding: "9px 4px", borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: 700, background: form.years === y ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: form.years === y ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: form.years === y ? G : "rgba(255,255,255,0.55)" }}>{y}</button>
                ))}
              </div>
            </div>
          </div>
          {saveError && <p style={{ color: "#f87171", fontSize: 12, fontWeight: 600, marginTop: 12 }}>{errMsg}</p>}
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button onClick={() => setEditing(false)} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
            <button onClick={() => void saveContract()} disabled={saving} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: "pointer", border: "none", opacity: saving ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
          </div>
        </div>
      ) : !contract ? (
        <div style={{ textAlign: "center", padding: "56px 20px", borderRadius: 20, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>💰</div>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 14, marginBottom: 6 }}>{t.noData}</p>
          <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12.5, maxWidth: 360, margin: "0 auto" }}>{t.noDataHint}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14, alignItems: "start" }}>
          {/* Market value + wage */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ padding: "24px 22px", borderRadius: 18, background: `linear-gradient(135deg, rgba(${G_RGB},0.09), rgba(${G_RGB},0.02))`, border: `1px solid rgba(${G_RGB},0.18)`, textAlign: "center" }}>
              <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>{t.marketValue}</p>
              <p style={{ color: G, fontWeight: 900, fontSize: 42, lineHeight: 1 }}>{contract.marketValue || "—"}</p>
              {contract.currentClub && <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, marginTop: 10 }}>🏟️ {contract.currentClub}</p>}
            </div>
            <div style={{ padding: "18px 20px", borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", textAlign: "center" }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 5 }}>{t.wage}</p>
              <p style={{ color: "white", fontWeight: 800, fontSize: 24 }}>{contract.weeklyWage || "—"}</p>
            </div>
          </div>

          {/* Contract timeline */}
          <div style={{ padding: "20px 22px", borderRadius: 18, background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>⏳ {t.remaining}</p>
            {end ? (
              <>
                <p style={{ color: expired ? "#f87171" : G, fontWeight: 900, fontSize: 30, lineHeight: 1.1 }}>
                  {expired ? t.expired : remainingLabel(remMonths, t)}
                </p>
                <p style={{ color: "rgba(255,255,255,0.28)", fontSize: 11, marginTop: 5 }}>
                  {currentDate ? t.asOf : t.noMatchesYet}
                </p>
                {/* Progress bar */}
                <div style={{ marginTop: 16, height: 8, borderRadius: 5, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.round(elapsed * 100)}%`, background: expired ? "#f87171" : G, borderRadius: 5, transition: "width 0.6s ease" }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                  <div><p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t.start}</p><p style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: 600 }}>{fmtDate(start, lang)}</p></div>
                  <div style={{ textAlign: "right" }}><p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t.end}</p><p style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: 600 }}>{fmtDate(end, lang)}</p></div>
                </div>
              </>
            ) : (
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, padding: "12px 0" }}>—</p>
            )}
          </div>
        </div>
      )}

      {/* Renew modal */}
      {renewing && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.78)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }} onClick={() => !saving && setRenewing(false)}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "22px 20px" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 17, marginBottom: 4 }}>🖊 {t.renewTitle}</h3>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginBottom: 16 }}>{t.renewHint}</p>
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>{t.addYears}</label>
              <div style={{ display: "flex", gap: 6 }}>
                {[1, 2, 3, 4, 5].map(y => (
                  <button key={y} onClick={() => setRenewForm(f => ({ ...f, addYears: y }))} style={{ flex: 1, padding: "9px 4px", borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: 700, background: renewForm.addYears === y ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: renewForm.addYears === y ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: renewForm.addYears === y ? G : "rgba(255,255,255,0.55)" }}>+{y}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: 18 }}>
              <label style={lbl}>{t.wage}</label>
              <input value={renewForm.weeklyWage} onChange={e => setRenewForm(f => ({ ...f, weeklyWage: e.target.value }))} placeholder={`${sym}300k`} style={inp} />
            </div>
            {saveError && <p style={{ color: "#f87171", fontSize: 12, fontWeight: 600, marginBottom: 10 }}>{errMsg}</p>}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setRenewing(false)} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void doRenew()} disabled={saving} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: "pointer", border: "none", opacity: saving ? 0.6 : 1 }}>{saving ? "…" : t.renew}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
