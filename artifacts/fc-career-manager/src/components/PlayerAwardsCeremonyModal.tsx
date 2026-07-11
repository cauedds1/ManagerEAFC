import { useState, useEffect, useCallback } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";
import { TROPHY_REGISTRY } from "./PlayerTrophySVGs";

const G = "#00e676";
const G_RGB = "0,230,118";

/* Backend suggestion shape (language-neutral). */
interface Suggestion {
  awardType: string;
  competition: string;
  season: string;
  priority: number;
  reason: "ballonDor" | "topScorer" | "playmaker" | "toty" | "goldenGlove" | "youngStar" | "title";
  titleName?: string;
  stat: { goals: number; assists: number; avgRating: number | null; apps: number; cleanSheets: number; motm: number; age: number | null };
}

interface UI {
  title: string; sub: string; subEmpty: string; loading: string; skip: string;
  confirm: string; confirming: string; noneTitle: string; noneSub: string; close: string; picked: string;
}
const L: Record<Lang, UI> = {
  pt: { title: "Premiação da Temporada", sub: "Com base nos seus números, você pode ter conquistado:", subEmpty: "", loading: "Analisando sua temporada...", skip: "Pular", confirm: "Adicionar à vitrine", confirming: "Salvando...", noneTitle: "Nenhum prêmio sugerido", noneSub: "Continue evoluindo — os prêmios aparecem quando seus números justificam. Você sempre pode adicionar troféus manualmente na Vitrine.", close: "Fechar", picked: "selecionado(s)" },
  en: { title: "Season Awards", sub: "Based on your numbers, you may have won:", subEmpty: "", loading: "Analyzing your season...", skip: "Skip", confirm: "Add to cabinet", confirming: "Saving...", noneTitle: "No awards suggested", noneSub: "Keep growing — awards show up when your numbers earn them. You can always add trophies manually in the Cabinet.", close: "Close", picked: "selected" },
  de: { title: "Saison-Auszeichnungen", sub: "Basierend auf deinen Zahlen könntest du gewonnen haben:", subEmpty: "", loading: "Analysiere deine Saison...", skip: "Überspringen", confirm: "Zum Schrank hinzufügen", confirming: "Speichern...", noneTitle: "Keine Auszeichnungen vorgeschlagen", noneSub: "Bleib dran — Auszeichnungen erscheinen, wenn deine Zahlen sie rechtfertigen. Trophäen kannst du jederzeit manuell hinzufügen.", close: "Schließen", picked: "ausgewählt" },
  es: { title: "Premios de la Temporada", sub: "Según tus números, podrías haber ganado:", subEmpty: "", loading: "Analizando tu temporada...", skip: "Saltar", confirm: "Añadir a la vitrina", confirming: "Guardando...", noneTitle: "Ningún premio sugerido", noneSub: "Sigue creciendo — los premios aparecen cuando tus números los justifican. Siempre puedes añadir trofeos manualmente en la Vitrina.", close: "Cerrar", picked: "seleccionado(s)" },
};

/* Localized "why we suggest this" line, built from the reason + raw stats. */
function rationale(sug: Suggestion, lang: Lang): string {
  const s = sug.stat;
  const r = s.avgRating != null ? s.avgRating.toFixed(2) : "—";
  const P = {
    pt: {
      ballonDor: `Temporada de elite: ${s.goals}G ${s.assists}A e nota média ${r} em ${s.apps} jogos`,
      topScorer: `Artilheiro: ${s.goals} gols na temporada`,
      playmaker: `Garçom: ${s.assists} assistências na temporada`,
      toty: `Regularidade de ponta: nota média ${r} em ${s.apps} jogos`,
      goldenGlove: `${s.cleanSheets} jogos sem sofrer gol, nota média ${r}`,
      youngStar: `Grande temporada aos ${s.age ?? "?"} anos: nota média ${r}`,
      title: "Título conquistado pelo seu time",
    },
    en: {
      ballonDor: `Elite season: ${s.goals}G ${s.assists}A and ${r} avg rating in ${s.apps} games`,
      topScorer: `Top scorer: ${s.goals} goals this season`,
      playmaker: `Assist king: ${s.assists} assists this season`,
      toty: `Elite consistency: ${r} avg rating over ${s.apps} games`,
      goldenGlove: `${s.cleanSheets} clean sheets, ${r} avg rating`,
      youngStar: `Standout season at ${s.age ?? "?"}: ${r} avg rating`,
      title: "Title won by your team",
    },
    de: {
      ballonDor: `Elite-Saison: ${s.goals}T ${s.assists}V und Ø ${r} in ${s.apps} Spielen`,
      topScorer: `Torschützenkönig: ${s.goals} Tore diese Saison`,
      playmaker: `Vorlagenkönig: ${s.assists} Vorlagen diese Saison`,
      toty: `Top-Konstanz: Ø ${r} in ${s.apps} Spielen`,
      goldenGlove: `${s.cleanSheets} Spiele ohne Gegentor, Ø ${r}`,
      youngStar: `Starke Saison mit ${s.age ?? "?"}: Ø ${r}`,
      title: "Titel deines Teams",
    },
    es: {
      ballonDor: `Temporada de élite: ${s.goals}G ${s.assists}A y media ${r} en ${s.apps} partidos`,
      topScorer: `Goleador: ${s.goals} goles esta temporada`,
      playmaker: `Asistidor: ${s.assists} asistencias esta temporada`,
      toty: `Regularidad de élite: media ${r} en ${s.apps} partidos`,
      goldenGlove: `${s.cleanSheets} partidos sin encajar, media ${r}`,
      youngStar: `Gran temporada a los ${s.age ?? "?"}: media ${r}`,
      title: "Título ganado por tu equipo",
    },
  };
  return (P[lang] ?? P.pt)[sug.reason];
}

/* Display name for the trophy: team titles keep the user's own text; individual
   honours use the localized registry label. */
function awardLabel(sug: Suggestion, lang: Lang): string {
  if (sug.reason === "title" && sug.titleName) return sug.titleName;
  return TROPHY_REGISTRY[sug.awardType]?.label[lang] ?? TROPHY_REGISTRY.custom.label[lang];
}

interface Props {
  careerId: number;
  season: string;
  lang: Lang;
  /** Pre-fetched suggestions (from the finalize pre-check) — skips the refetch. */
  initialSuggestions?: Suggestion[] | null;
  onClose: () => void;
  onConfirmed?: () => void;
}

export function PlayerAwardsCeremonyModal({ careerId, season, lang, initialSuggestions, onClose, onConfirmed }: Props) {
  const t = L[lang] ?? L.pt;
  const [loading, setLoading] = useState(!initialSuggestions);
  const [suggestions, setSuggestions] = useState<Suggestion[]>(initialSuggestions ?? []);
  const [picked, setPicked] = useState<Set<number>>(() => new Set((initialSuggestions ?? []).map((_, i) => i)));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/awards/suggestions?season=${encodeURIComponent(season)}`);
      if (res.ok) {
        const d = await res.json() as { suggestions: Suggestion[] };
        const list = Array.isArray(d.suggestions) ? d.suggestions : [];
        setSuggestions(list);
        setPicked(new Set(list.map((_, i) => i))); // default: all selected
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId, season]);

  useEffect(() => { if (!initialSuggestions) void load(); }, [load, initialSuggestions]);

  const toggle = (i: number) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });

  const confirm = async () => {
    const chosen = suggestions.filter((_, i) => picked.has(i));
    if (chosen.length === 0) { onClose(); return; }
    setSaving(true);
    setSaveError(false);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/awards/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season, lang,
          awards: chosen.map((sug) => ({
            awardType: sug.awardType,
            awardName: awardLabel(sug, lang),
            competition: sug.competition || "",
          })),
        }),
      });
      // The ceremony can't be reopened after finalize — closing on a failed
      // save would silently lose the picked awards. Stay open and say so.
      if (!res.ok) { setSaveError(true); return; }
      onConfirmed?.();
      onClose();
    } catch { setSaveError(true); }
    finally { setSaving(false); }
  };

  const pickedCount = picked.size;

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(16px)", zIndex: 220, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, paddingTop: "max(20px, env(safe-area-inset-top))", paddingBottom: "max(20px, env(safe-area-inset-bottom))" }} onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div style={{ width: "100%", maxWidth: 480, borderRadius: 24, background: "rgba(12,11,20,0.98)", border: `1px solid rgba(${G_RGB},0.18)`, boxShadow: "0 32px 96px rgba(0,0,0,0.7)", maxHeight: "88dvh", display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {/* Header */}
        <div style={{ padding: "24px 24px 16px", textAlign: "center", background: `radial-gradient(120% 80% at 50% 0%, rgba(${G_RGB},0.10) 0%, transparent 70%)` }}>
          <div style={{ fontSize: 32, marginBottom: 6 }}>🏆</div>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, margin: 0, letterSpacing: "-0.02em" }}>{t.title}</h2>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, margin: "4px 0 0" }}>{season}</p>
        </div>

        {/* Body */}
        <div style={{ padding: "4px 20px 8px", overflowY: "auto", flex: 1 }}>
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "40px 0" }}>
              <div style={{ width: 30, height: 30, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
              <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 13 }}>{t.loading}</span>
            </div>
          ) : suggestions.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 8px 32px" }}>
              <p style={{ color: "rgba(255,255,255,0.7)", fontWeight: 800, fontSize: 15, margin: "0 0 8px" }}>{t.noneTitle}</p>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, lineHeight: 1.5, margin: 0 }}>{t.noneSub}</p>
            </div>
          ) : (
            <>
              <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, margin: "8px 4px 14px", textAlign: "center" }}>{t.sub}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {suggestions.map((sug, i) => {
                  const entry = TROPHY_REGISTRY[sug.awardType] ?? TROPHY_REGISTRY.custom;
                  const Svg = entry.svg;
                  const color = entry.color;
                  const rgb = hexToRgb(color);
                  const on = picked.has(i);
                  return (
                    <button
                      key={`${sug.awardType}-${i}`}
                      onClick={() => toggle(i)}
                      style={{
                        display: "flex", alignItems: "center", gap: 13, textAlign: "left", cursor: "pointer",
                        padding: "12px 14px", borderRadius: 16, width: "100%",
                        background: on ? `linear-gradient(150deg, rgba(${rgb},0.14) 0%, rgba(255,255,255,0.02) 100%)` : "rgba(255,255,255,0.03)",
                        border: `1px solid ${on ? color + "66" : "rgba(255,255,255,0.08)"}`,
                        transition: "all 0.15s",
                      }}
                    >
                      <div style={{ flexShrink: 0, filter: on ? `drop-shadow(0 0 8px rgba(${rgb},0.6))` : "grayscale(0.4) opacity(0.6)", transition: "filter 0.15s" }}>
                        <Svg size={44} color={color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ color: "white", fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>{awardLabel(sug, lang)}</div>
                        <div style={{ color: "rgba(255,255,255,0.42)", fontSize: 11.5, marginTop: 3, lineHeight: 1.35 }}>{rationale(sug, lang)}</div>
                        {sug.competition && <div style={{ color: color, fontSize: 10.5, fontWeight: 700, marginTop: 2 }}>{sug.competition}</div>}
                      </div>
                      <div style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", background: on ? color : "transparent", border: `1.5px solid ${on ? color : "rgba(255,255,255,0.2)"}`, transition: "all 0.15s" }}>
                        {on && <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#09090f" strokeWidth={3.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {saveError && (
          <p style={{ color: "#f87171", fontSize: 12, textAlign: "center", margin: "0 20px 4px", fontWeight: 600 }}>
            {lang === "en" ? "Couldn't save the awards. Check your connection and try again." : lang === "de" ? "Auszeichnungen konnten nicht gespeichert werden. Versuche es erneut." : lang === "es" ? "No se pudieron guardar los premios. Inténtalo de nuevo." : "Não foi possível salvar os prêmios. Verifique a conexão e tente de novo."}
          </p>
        )}
        <div style={{ padding: "14px 20px 18px", borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", gap: 10 }}>
          {suggestions.length === 0 && !loading ? (
            <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 12, background: `rgba(${G_RGB},0.14)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>{t.close}</button>
          ) : (
            <>
              <button onClick={onClose} disabled={saving} style={{ flex: 1, padding: 13, borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 14, fontWeight: 600, cursor: saving ? "not-allowed" : "pointer" }}>{t.skip}</button>
              <button onClick={() => void confirm()} disabled={saving || loading || pickedCount === 0} style={{ flex: 2, padding: 13, borderRadius: 12, background: G, color: "#09090f", fontSize: 14, fontWeight: 900, cursor: saving || pickedCount === 0 ? "not-allowed" : "pointer", border: "none", opacity: saving || pickedCount === 0 ? 0.5 : 1, transition: "opacity 0.15s" }}>
                {saving ? t.confirming : `${t.confirm}${pickedCount > 0 ? ` (${pickedCount})` : ""}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return isNaN(r) ? G_RGB : `${r},${g},${b}`;
}
