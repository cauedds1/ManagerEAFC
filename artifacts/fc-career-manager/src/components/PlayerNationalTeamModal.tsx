import { useState, useEffect, useCallback } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

interface NT { id: number; name: string; country: string; logo: string }

const L: Record<Lang, Record<string, string>> = {
  pt: { title: "Convocação", sub: "Busque a seleção pela qual você foi convocado.", ph: "Ex: Brazil, Portugal, France…", searching: "Buscando…", none: "Nenhuma seleção encontrada. Digite o nome em inglês (ex: Brazil).", current: "Seleção atual", remove: "Encerrar seleção", removeConfirm: "Encerrar sua passagem pela seleção? As partidas registradas continuam salvas.", close: "Fechar", noKey: "Busca de escudos indisponível no momento — você ainda pode usar o nome.", useName: "Usar só o nome", saving: "Salvando…" },
  en: { title: "Call-up", sub: "Search the national team you were called up to.", ph: "e.g. Brazil, Portugal, France…", searching: "Searching…", none: "No national team found. Type the English name (e.g. Brazil).", current: "Current national team", remove: "End national team", removeConfirm: "End your national-team spell? Registered matches stay saved.", close: "Close", noKey: "Crest search is unavailable right now — you can still use the name.", useName: "Use name only", saving: "Saving…" },
  de: { title: "Nominierung", sub: "Suche die Nationalmannschaft, für die du nominiert wurdest.", ph: "z.B. Brazil, Portugal, France…", searching: "Suche…", none: "Keine Nationalmannschaft gefunden. Englischen Namen eingeben (z.B. Brazil).", current: "Aktuelle Nationalmannschaft", remove: "Nationalmannschaft beenden", removeConfirm: "Deine Zeit im Nationalteam beenden? Erfasste Spiele bleiben gespeichert.", close: "Schließen", noKey: "Wappensuche derzeit nicht verfügbar — Name geht trotzdem.", useName: "Nur Name verwenden", saving: "Speichern…" },
  es: { title: "Convocatoria", sub: "Busca la selección a la que fuiste convocado.", ph: "Ej: Brazil, Portugal, France…", searching: "Buscando…", none: "Ninguna selección encontrada. Escribe el nombre en inglés (ej: Brazil).", current: "Selección actual", remove: "Finalizar selección", removeConfirm: "¿Finalizar tu etapa en la selección? Los partidos registrados se mantienen.", close: "Cerrar", noKey: "Búsqueda de escudos no disponible — puedes usar el nombre.", useName: "Usar solo el nombre", saving: "Guardando…" },
};

export function PlayerNationalTeamModal({ careerId, career, lang, onClose, onSaved }: {
  careerId: number; career: PlayerCareer | null; lang: Lang; onClose: () => void; onSaved: () => void;
}) {
  const t = L[lang] ?? L.pt;
  const [q, setQ] = useState("");
  const [results, setResults] = useState<NT[]>([]);
  const [loading, setLoading] = useState(false);
  const [noKey, setNoKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const hasCurrent = !!(career?.nationalTeamName);

  const search = useCallback(async (term: string) => {
    if (term.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/national-teams/search?q=${encodeURIComponent(term.trim())}`);
      if (res.ok) {
        const d = await res.json() as { teams: NT[]; error?: string };
        setResults(d.teams ?? []);
        setNoKey(d.error === "no_api_key");
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  // Debounced search; prefill from nationality on open.
  useEffect(() => {
    const term = q || career?.nationality || "";
    const id = setTimeout(() => void search(term), 350);
    return () => clearTimeout(id);
  }, [q, search, career?.nationality]);

  const save = async (name: string, logo: string, teamId = 0) => {
    setSaving(true);
    try {
      await playerRawFetch(`/api/player/careers/${careerId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nationalTeamName: name, nationalTeamLogo: logo, nationalTeamId: teamId }),
      });
      onSaved();
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!confirm(t.removeConfirm)) return;
    await save("", "");
  };

  const inp: React.CSSProperties = { width: "100%", padding: "11px 14px", borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" };

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(16px)", zIndex: 230, display: "flex", alignItems: "center", justifyContent: "center", padding: 18, paddingTop: "max(18px, env(safe-area-inset-top))" }}>
      <div style={{ width: "100%", maxWidth: 440, borderRadius: 22, background: "#0b0b12", border: `1px solid rgba(${G_RGB},0.18)`, maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 32px 96px rgba(0,0,0,0.7)" }}>
        <div style={{ padding: "20px 20px 14px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, margin: 0 }}>🏳️ {t.title}</h2>
            <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 8, background: "transparent", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 20 }}>×</button>
          </div>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12.5, margin: "6px 0 0" }}>{t.sub}</p>
        </div>

        <div style={{ padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {hasCurrent && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, background: `rgba(${G_RGB},0.06)`, border: `1px solid rgba(${G_RGB},0.18)` }}>
              {career?.nationalTeamLogo ? <img src={career.nationalTeamLogo} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} /> : <span style={{ fontSize: 24 }}>🏳️</span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>{t.current}</div>
                <div style={{ color: "white", fontWeight: 800, fontSize: 14 }}>{career?.nationalTeamName}</div>
              </div>
              <button onClick={() => void remove()} disabled={saving} style={{ padding: "6px 12px", borderRadius: 9, background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.25)", color: "#f87171", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{t.remove}</button>
            </div>
          )}

          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.ph} style={inp} autoFocus />
          {noKey && <p style={{ color: "#fbbf24", fontSize: 11.5, margin: 0 }}>{t.noKey}</p>}

          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
              <div style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
            </div>
          ) : results.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {results.map((nt) => (
                <button key={nt.id} onClick={() => void save(nt.name, nt.logo, nt.id)} disabled={saving} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", textAlign: "left" }}>
                  {nt.logo ? <img src={nt.logo} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ fontSize: 22 }}>🏳️</span>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: "white", fontWeight: 700, fontSize: 14 }}>{nt.name}</div>
                    {nt.country && <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 11 }}>{nt.country}</div>}
                  </div>
                </button>
              ))}
            </div>
          ) : q.trim().length >= 2 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12.5, margin: 0, lineHeight: 1.5 }}>{t.none}</p>
              <button onClick={() => void save(q.trim(), "")} disabled={saving} style={{ alignSelf: "flex-start", padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{saving ? t.saving : `${t.useName}: "${q.trim()}"`}</button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
