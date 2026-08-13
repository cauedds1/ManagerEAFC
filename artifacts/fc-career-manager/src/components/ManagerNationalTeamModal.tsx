import { useState, useMemo } from "react";
import type { Career } from "@/types/career";
import type { Lang } from "@/lib/i18n";
import { updateCareerNationalTeam } from "@/lib/careerStorage";
import { NATIONAL_TEAMS, searchNationalTeams, crestUrl, nationalTeamAfId, emojiFlag, nationalTeamName, resolveNationalTeamAfId, type NationalTeamEntry } from "@/lib/nationalTeams";

const SKY = "#38bdf8";
const SKY_RGB = "56,189,248";

const L: Record<Lang, Record<string, string>> = {
  pt: { title: "Assumir uma seleção", sub: "Você pode treinar qualquer seleção junto do clube — escolha livremente.", ph: "Buscar seleção… (ex: Brasil, Japão, França)", none: "Nenhuma seleção encontrada no catálogo. Você pode usar o nome digitado.", current: "Seleção atual", remove: "Deixar a seleção", removeConfirm: "Deixar o comando da seleção? As partidas registradas continuam salvas.", useName: "Usar só o nome", saving: "Salvando…", all: "Todas as seleções" },
  en: { title: "Take over a national team", sub: "You can coach any national team alongside your club — pick freely.", ph: "Search national team… (e.g. Brazil, Japan, France)", none: "No national team found in the catalog. You can use the typed name.", current: "Current national team", remove: "Leave the job", removeConfirm: "Leave the national-team job? Registered matches stay saved.", useName: "Use name only", saving: "Saving…", all: "All national teams" },
  de: { title: "Nationalteam übernehmen", sub: "Du kannst jedes Nationalteam neben deinem Verein trainieren — freie Wahl.", ph: "Nationalteam suchen… (z.B. Brasilien, Japan)", none: "Kein Nationalteam im Katalog gefunden. Du kannst den eingegebenen Namen verwenden.", current: "Aktuelles Nationalteam", remove: "Amt niederlegen", removeConfirm: "Das Nationaltrainer-Amt niederlegen? Erfasste Spiele bleiben gespeichert.", useName: "Nur Name verwenden", saving: "Speichern…", all: "Alle Nationalteams" },
  es: { title: "Asumir una selección", sub: "Puedes dirigir cualquier selección junto a tu club — elige libremente.", ph: "Buscar selección… (ej: Brasil, Japón, Francia)", none: "Ninguna selección encontrada en el catálogo. Puedes usar el nombre escrito.", current: "Selección actual", remove: "Dejar la selección", removeConfirm: "¿Dejar el cargo en la selección? Los partidos registrados se mantienen.", useName: "Usar solo el nombre", saving: "Guardando…", all: "Todas las selecciones" },
};

function CrestImg({ code, size = 30 }: { code: string; size?: number }) {
  const [err, setErr] = useState(false);
  if (err) return <span style={{ fontSize: size * 0.75, width: size, textAlign: "center", flexShrink: 0 }}>{emojiFlag(code)}</span>;
  return <img src={crestUrl(code)} alt="" onError={() => setErr(true)} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />;
}

export function ManagerNationalTeamModal({ career, lang, onClose, onSaved }: {
  career: Career; lang: Lang; onClose: () => void; onSaved: (updated: Career) => void;
}) {
  const t = L[lang] ?? L.pt;
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const hasCurrent = !!career.nationalTeamName;

  // Free choice, deliberately NOT preselected by anything: an empty query
  // lists the whole catalog alphabetically so the manager browses all jobs.
  const results = useMemo<NationalTeamEntry[]>(() => {
    const nq = q.trim();
    if (nq.length === 0) {
      return [...NATIONAL_TEAMS].sort((a, b) => nationalTeamName(a, lang).localeCompare(nationalTeamName(b, lang)));
    }
    return searchNationalTeams(nq, 20);
  }, [q, lang]);

  const [error, setError] = useState(false);
  // Anything thrown here would leave `saving` stuck true and every button in
  // the modal permanently disabled, so the whole save is wrapped.
  const save = async (name: string, logo: string, teamId: number) => {
    try {
      const updated = await updateCareerNationalTeam(career, name, logo, teamId);
      if (updated) { onSaved(updated); return; }
    } catch { /* fall through to the error state */ }
    setSaving(false);
    setError(true);
  };

  const pick = async (entry: NationalTeamEntry) => {
    setSaving(true);
    setError(false);
    const staticId = nationalTeamAfId(entry.code);
    if (staticId > 0) { await save(nationalTeamName(entry, lang), crestUrl(entry.code), staticId); return; }
    const resolved = await resolveNationalTeamAfId(entry.en);
    if (resolved) { await save(nationalTeamName(entry, lang), resolved.logo, resolved.id); return; }
    await save(nationalTeamName(entry, lang), crestUrl(entry.code), 0);
  };

  const pickTyped = async () => {
    const name = q.trim();
    setSaving(true);
    setError(false);
    const resolved = await resolveNationalTeamAfId(name);
    if (resolved) { await save(name, resolved.logo, resolved.id); return; }
    await save(name, "", 0);
  };

  const remove = async () => {
    if (!confirm(t.removeConfirm)) return;
    setSaving(true);
    setError(false);
    await save("", "", 0);
  };

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(16px)", zIndex: 230, display: "flex", alignItems: "center", justifyContent: "center", padding: 18, paddingTop: "max(18px, env(safe-area-inset-top))", paddingBottom: "max(18px, env(safe-area-inset-bottom))" }}>
      <div style={{ width: "100%", maxWidth: 460, borderRadius: 22, background: "#0b0b12", border: `1px solid rgba(${SKY_RGB},0.22)`, maxHeight: "88dvh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 32px 96px rgba(0,0,0,0.7)" }}>
        <div style={{ padding: "20px 20px 14px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, margin: 0 }}>🌍 {t.title}</h2>
            <button onClick={onClose} style={{ width: 34, height: 34, borderRadius: 8, background: "transparent", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 20 }}>×</button>
          </div>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12.5, margin: "6px 0 0" }}>{t.sub}</p>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {hasCurrent && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, background: `rgba(${SKY_RGB},0.07)`, border: `1px solid rgba(${SKY_RGB},0.22)` }}>
              {career.nationalTeamLogo ? <img src={career.nationalTeamLogo} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} /> : <span style={{ fontSize: 24 }}>🏳️</span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>{t.current}</div>
                <div style={{ color: "white", fontWeight: 800, fontSize: 14 }}>{career.nationalTeamName}</div>
              </div>
              <button onClick={() => void remove()} disabled={saving} style={{ padding: "6px 12px", borderRadius: 9, background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.25)", color: "#f87171", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{t.remove}</button>
            </div>
          )}

          <div style={{ position: "sticky", top: -16, zIndex: 2, background: "#0b0b12", padding: "2px 0 8px" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.ph} style={{ width: "100%", padding: "11px 14px", borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
          </div>
          {error && <p style={{ color: "#f87171", fontSize: 12.5, margin: 0 }}>{lang === "en" ? "Couldn't save. Reload the page and try again." : lang === "de" ? "Speichern fehlgeschlagen. Seite neu laden und erneut versuchen." : lang === "es" ? "No se pudo guardar. Recarga la página e inténtalo de nuevo." : "Não foi possível salvar. Recarregue a página e tente novamente."}</p>}

          {results.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {q.trim().length === 0 && <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t.all} ({results.length})</div>}
              {results.map((nt) => (
                <button key={nt.code} onClick={() => void pick(nt)} disabled={saving} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", textAlign: "left", minHeight: 44 }}>
                  <CrestImg code={nt.code} />
                  <div style={{ color: "white", fontWeight: 700, fontSize: 14, flex: 1, minWidth: 0 }}>{nationalTeamName(nt, lang)}</div>
                </button>
              ))}
            </div>
          ) : q.trim().length >= 2 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12.5, margin: 0, lineHeight: 1.5 }}>{t.none}</p>
              <button onClick={() => void pickTyped()} disabled={saving} style={{ alignSelf: "flex-start", padding: "8px 16px", borderRadius: 10, background: `rgba(${SKY_RGB},0.12)`, border: `1px solid rgba(${SKY_RGB},0.3)`, color: SKY, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{saving ? t.saving : `${t.useName}: "${q.trim()}"`}</button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
