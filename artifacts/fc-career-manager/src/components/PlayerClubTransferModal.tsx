import { useState, useEffect } from "react";
import type { PlayerCareer } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";
import { proxyImageUrl } from "@/lib/proxyImage";
import { ClubPicker } from "@/components/ClubPicker";

const G = "#00e676";
const G_RGB = "0,230,118";

const I18N: Record<Lang, Record<string, string>> = {
  pt: {
    eyebrow: "Transferência do atleta", title: "Mudar de clube",
    intro: "Escolha o novo clube. O elenco, as competições e as próximas partidas passam a ser do clube selecionado.",
    current: "Clube atual", confirmTitle: "Confirmar transferência",
    from: "De", to: "Para", type: "Tipo", fee: "Valor",
    transferType: "Tipo de transferência", feePh: "ex: € 80M",
    typePermanent: "Definitiva", typeLoan: "Empréstimo", typeFree: "Livre",
    confirm: "Confirmar transferência", transferring: "Transferindo…",
    cancel: "Cancelar", back: "Voltar", err: "Erro ao transferir o atleta",
    contractLen: "Duração do contrato", salary: "Salário", salaryPh: "ex: € 250k/sem", loanLen: "Duração do empréstimo", years: "anos", year: "ano", m6: "6 meses", m12: "12 meses", y2: "2 anos",
  },
  en: {
    eyebrow: "Athlete transfer", title: "Change club",
    intro: "Pick the new club. The squad, competitions and upcoming matches will switch to the selected club.",
    current: "Current club", confirmTitle: "Confirm transfer",
    from: "From", to: "To", type: "Type", fee: "Fee",
    transferType: "Transfer type", feePh: "e.g. €80M",
    typePermanent: "Permanent", typeLoan: "Loan", typeFree: "Free",
    confirm: "Confirm transfer", transferring: "Transferring…",
    cancel: "Cancel", back: "Back", err: "Failed to transfer the athlete",
    contractLen: "Contract length", salary: "Wage", salaryPh: "e.g. €250k/wk", loanLen: "Loan length", years: "years", year: "year", m6: "6 months", m12: "12 months", y2: "2 years",
  },
  de: {
    eyebrow: "Spielertransfer", title: "Verein wechseln",
    intro: "Wähle den neuen Verein. Kader, Wettbewerbe und kommende Spiele wechseln zum gewählten Verein.",
    current: "Aktueller Verein", confirmTitle: "Transfer bestätigen",
    from: "Von", to: "Zu", type: "Art", fee: "Ablöse",
    transferType: "Transferart", feePh: "z.B. 80 Mio. €",
    typePermanent: "Fest", typeLoan: "Leihe", typeFree: "Ablösefrei",
    confirm: "Transfer bestätigen", transferring: "Transfer läuft…",
    cancel: "Abbrechen", back: "Zurück", err: "Transfer fehlgeschlagen",
    contractLen: "Vertragslaufzeit", salary: "Gehalt", salaryPh: "z.B. 250k/Wo.", loanLen: "Leihdauer", years: "Jahre", year: "Jahr", m6: "6 Monate", m12: "12 Monate", y2: "2 Jahre",
  },
  es: {
    eyebrow: "Transferencia del atleta", title: "Cambiar de club",
    intro: "Elige el nuevo club. La plantilla, las competiciones y los próximos partidos pasan al club seleccionado.",
    current: "Club actual", confirmTitle: "Confirmar transferencia",
    from: "De", to: "A", type: "Tipo", fee: "Valor",
    transferType: "Tipo de transferencia", feePh: "ej: € 80M",
    typePermanent: "Definitiva", typeLoan: "Cesión", typeFree: "Libre",
    confirm: "Confirmar transferencia", transferring: "Transfiriendo…",
    cancel: "Cancelar", back: "Volver", err: "Error al transferir al atleta",
    contractLen: "Duración del contrato", salary: "Salario", salaryPh: "ej: € 250k/sem", loanLen: "Duración de la cesión", years: "años", year: "año", m6: "6 meses", m12: "12 meses", y2: "2 años",
  },
};

interface Props {
  career: PlayerCareer;
  allClubs: ClubEntry[];
  lang: Lang;
  onClose: () => void;
  onTransferred: () => void;
}

export function PlayerClubTransferModal({ career, allClubs, lang, onClose, onTransferred }: Props) {
  const t = I18N[lang] ?? I18N.pt;
  const [picked, setPicked] = useState<ClubEntry | null>(null);
  const [transferType, setTransferType] = useState<string>("permanent");
  const [fee, setFee] = useState("");
  const [contractYears, setContractYears] = useState(3);
  const [wage, setWage] = useState("");
  const [loanLen, setLoanLen] = useState<"6m" | "12m" | "2y">("12m");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) { picked ? setPicked(null) : onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, busy, onClose]);

  const typeLabel = (id: string) => id === "loan" ? t.typeLoan : id === "free" ? t.typeFree : t.typePermanent;

  const handleConfirm = async () => {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      const loanMonths = loanLen === "6m" ? 6 : loanLen === "2y" ? 24 : 12;
      await playerApiFetch(`/player/careers/${career.id}/transfer`, {
        method: "POST",
        body: JSON.stringify({
          clubName: picked.name,
          clubLogo: picked.logo,
          clubLeague: picked.league,
          clubId: picked.id,
          transferType: typeLabel(transferType),
          transferFee: transferType === "free" ? "" : fee.trim(),
          // Contract terms — years + wage for permanent/free; months for a loan.
          contractYears: transferType === "loan" ? 0 : contractYears,
          loanMonths: transferType === "loan" ? loanMonths : 0,
          weeklyWage: transferType === "loan" ? "" : wage.trim(),
        }),
      });
      onTransferred();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.err);
      setBusy(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)", zIndex: 120, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))" }} onClick={() => { if (!busy) onClose(); }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, height: picked ? "auto" : "82vh", maxHeight: "92vh", display: "flex", flexDirection: "column", borderRadius: 22, background: "rgba(12,10,22,0.99)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 24px 70px rgba(0,0,0,0.6)", overflow: "hidden" }}>

        {/* Header */}
        <div style={{ position: "relative", overflow: "hidden", padding: "22px 22px 18px", borderBottom: "1px solid rgba(255,255,255,0.06)", flexShrink: 0 }}>
          <div style={{ position: "absolute", inset: 0, opacity: 0.14, pointerEvents: "none", backgroundImage: `radial-gradient(circle at 50% 0%, ${G} 0%, transparent 60%)` }} />
          <div style={{ position: "relative", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G, marginBottom: 7 }}>🔁 {t.eyebrow}</p>
              <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, lineHeight: 1 }}>{picked ? t.confirmTitle : t.title}</h2>
            </div>
            <button onClick={() => { if (!busy) onClose(); }} style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}>×</button>
          </div>
        </div>

        {!picked ? (
          /* ── Step 1: pick a club (league → team), reusing the manager picker ── */
          <div style={{ flex: 1, minHeight: 0, padding: "16px 18px 18px", display: "flex", flexDirection: "column" }}>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 1.5, marginBottom: 12 }}>{t.intro}</p>
            <div style={{ flex: 1, minHeight: 0 }}>
              <ClubPicker allClubs={allClubs} onSelectClub={(entry) => setPicked(entry)} />
            </div>
          </div>
        ) : (
          /* ── Step 2: confirm with type + fee — scrolls on short screens so
             the Confirm button is always reachable ── */
          <div style={{ padding: "20px 22px 22px", flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", paddingBottom: "max(22px, env(safe-area-inset-bottom, 0px))" }}>
            {/* From → To */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
              <ClubChip name={career.clubName || "—"} logo={career.clubLogo} label={t.from} />
              <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke={G} strokeWidth={2} style={{ flexShrink: 0 }}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
              <ClubChip name={picked.name} logo={picked.logo} label={t.to} highlight />
            </div>

            {/* Transfer type */}
            <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 8 }}>{t.transferType}</label>
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              {(["permanent", "loan", "free"] as const).map((id) => {
                const sel = transferType === id;
                return (
                  <button key={id} onClick={() => setTransferType(id)} style={{ flex: 1, padding: "10px 8px", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, background: sel ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: sel ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: sel ? G : "rgba(255,255,255,0.55)" }}>
                    {typeLabel(id)}
                  </button>
                );
              })}
            </div>

            {(() => {
              const lbl: React.CSSProperties = { color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 8 };
              const inp: React.CSSProperties = { width: "100%", padding: "11px 13px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" };
              const pill = (active: boolean): React.CSSProperties => ({ flex: 1, padding: "10px 6px", borderRadius: 10, cursor: "pointer", fontSize: 13, fontWeight: 700, background: active ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: active ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: active ? G : "rgba(255,255,255,0.55)" });

              if (transferType === "loan") {
                // Loan → only the loan length.
                return (
                  <div style={{ marginBottom: 18 }}>
                    <label style={lbl}>{t.loanLen}</label>
                    <div style={{ display: "flex", gap: 8 }}>
                      {([["6m", t.m6], ["12m", t.m12], ["2y", t.y2]] as const).map(([id, label]) => (
                        <button key={id} onClick={() => setLoanLen(id)} style={pill(loanLen === id)}>{label}</button>
                      ))}
                    </div>
                  </div>
                );
              }

              // Permanent / Free → fee (permanent only) + contract length + wage.
              return (
                <>
                  {transferType !== "free" && (
                    <div style={{ marginBottom: 16 }}>
                      <label style={lbl}>{t.fee}</label>
                      <input value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t.feePh} style={inp} />
                    </div>
                  )}
                  <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>{t.contractLen}</label>
                    <div style={{ display: "flex", gap: 7 }}>
                      {[1, 2, 3, 4, 5].map((y) => (
                        <button key={y} onClick={() => setContractYears(y)} style={pill(contractYears === y)}>{y} {y === 1 ? t.year : t.years}</button>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginBottom: 18 }}>
                    <label style={lbl}>{t.salary}</label>
                    <input value={wage} onChange={(e) => setWage(e.target.value)} placeholder={t.salaryPh} style={inp} />
                  </div>
                </>
              );
            })()}

            {error && (
              <div style={{ marginBottom: 14, padding: "9px 13px", borderRadius: 9, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.22)", color: "#f87171", fontSize: 12 }}>⚠️ {error}</div>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setPicked(null)} disabled={busy} style={{ flex: 1, padding: "12px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: 600, cursor: busy ? "default" : "pointer" }}>{t.back}</button>
              <button onClick={() => void handleConfirm()} disabled={busy} style={{ flex: 2, padding: "12px", borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: busy ? "default" : "pointer", border: "none", opacity: busy ? 0.6 : 1, boxShadow: busy ? "none" : `0 4px 16px rgba(${G_RGB},0.3)` }}>
                {busy ? t.transferring : t.confirm}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ClubChip({ name, logo, label, highlight }: { name: string; logo?: string; label: string; highlight?: boolean }) {
  return (
    <div style={{ flex: 1, minWidth: 0, padding: "12px 13px", borderRadius: 14, background: highlight ? `rgba(${G_RGB},0.08)` : "rgba(255,255,255,0.04)", border: highlight ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.08)" }}>
      <p style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: highlight ? G : "rgba(255,255,255,0.3)", marginBottom: 7 }}>{label}</p>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        {logo ? (
          <img src={proxyImageUrl(logo)} alt="" style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
        ) : (
          <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 13 }}>⚽</div>
        )}
        <span style={{ color: "white", fontSize: 14, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
      </div>
    </div>
  );
}
