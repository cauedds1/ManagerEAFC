import { useState, useEffect, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerRawFetch } from "@/lib/playerApi";
import { SponsorBrandLogo } from "@/components/SponsorBrandLogos";

const G = "#00e676";
const G_RGB = "0,230,118";
const GOLD = "#ffd24a";

interface Sponsorship {
  id: number; brandKey: string; brandName: string; category: string; tier: number;
  status: string; valuePerSeason: number; bonusText: string; seasons: number;
  offerSeason: string; startSeason: string; endSeason: string; trigger: string;
  marketability: number; counterState?: string; createdAt: number;
}
interface Marketability { performance: number; visibility: number; overall: number; achievements: number; national: number; momentum: number; score: number }
interface SponsorState { marketability: Marketability; offers: Sponsorship[]; active: Sponsorship[]; history: Sponsorship[] }

const L: Record<Lang, Record<string, string>> = {
  pt: { title: "Patrocínios", sub: "Marcas te procuram conforme seu desempenho, visibilidade e conquistas.", mkt: "Marketabilidade", offers: "Propostas", active: "Contratos ativos", history: "Histórico", perSeason: "/temporada", seasons_1: "1 temporada", accept: "Aceitar", decline: "Recusar", accepting: "Assinando…", empty: "Nenhuma proposta no momento. Continue jogando bem — boas temporadas, títulos e convocações atraem marcas maiores.", income: "Renda anual", signedTotal: "Total em contratos", none: "—", expired: "Encerrado", declined: "Recusada", until: "até", letter: "Proposta oficial", mktHint: "Calculada com seu desempenho real: notas, gols, liga, títulos, prêmios e seleção.", perf: "Desempenho", vis: "Visibilidade", ovr: "Overall", ach: "Conquistas", nat: "Seleção", mom: "Momento", err: "Não foi possível salvar. Tente novamente." },
  en: { title: "Sponsorships", sub: "Brands approach you based on performance, visibility and achievements.", mkt: "Marketability", offers: "Offers", active: "Active deals", history: "History", perSeason: "/season", seasons_1: "1 season", accept: "Accept", decline: "Decline", accepting: "Signing…", empty: "No offers right now. Keep performing — strong seasons, titles and call-ups attract bigger brands.", income: "Annual income", signedTotal: "Total signed", none: "—", expired: "Ended", declined: "Declined", until: "until", letter: "Official offer", mktHint: "Computed from your real data: ratings, goals, league, titles, awards and national team.", perf: "Performance", vis: "Visibility", ovr: "Overall", ach: "Achievements", nat: "National team", mom: "Momentum", err: "Couldn't save. Try again." },
  de: { title: "Sponsoren", sub: "Marken melden sich je nach Leistung, Sichtbarkeit und Erfolgen.", mkt: "Vermarktbarkeit", offers: "Angebote", active: "Aktive Verträge", history: "Verlauf", perSeason: "/Saison", seasons_1: "1 Saison", accept: "Annehmen", decline: "Ablehnen", accepting: "Unterschreibe…", empty: "Momentan keine Angebote. Starke Saisons, Titel und Nominierungen ziehen größere Marken an.", income: "Jahreseinkommen", signedTotal: "Gesamtvolumen", none: "—", expired: "Beendet", declined: "Abgelehnt", until: "bis", letter: "Offizielles Angebot", mktHint: "Berechnet aus echten Daten: Noten, Tore, Liga, Titel, Auszeichnungen, Nationalteam.", perf: "Leistung", vis: "Sichtbarkeit", ovr: "Overall", ach: "Erfolge", nat: "Nationalteam", mom: "Form", err: "Speichern fehlgeschlagen. Erneut versuchen." },
  es: { title: "Patrocinios", sub: "Las marcas te buscan según rendimiento, visibilidad y logros.", mkt: "Comerciabilidad", offers: "Ofertas", active: "Contratos activos", history: "Historial", perSeason: "/temporada", seasons_1: "1 temporada", accept: "Aceptar", decline: "Rechazar", accepting: "Firmando…", empty: "Sin ofertas por ahora. Buenas temporadas, títulos y convocatorias atraen marcas más grandes.", income: "Ingreso anual", signedTotal: "Total firmado", none: "—", expired: "Finalizado", declined: "Rechazada", until: "hasta", letter: "Oferta oficial", mktHint: "Calculada con tus datos reales: notas, goles, liga, títulos, premios y selección.", perf: "Rendimiento", vis: "Visibilidad", ovr: "Overall", ach: "Logros", nat: "Selección", mom: "Momento", err: "No se pudo guardar. Inténtalo de nuevo." },
};

const CAT_META: Record<string, { emoji: string; label: Record<Lang, string> }> = {
  boots:   { emoji: "👟", label: { pt: "Chuteiras", en: "Boots", de: "Schuhe", es: "Botas" } },
  apparel: { emoji: "👕", label: { pt: "Moda", en: "Apparel", de: "Mode", es: "Moda" } },
  energy:  { emoji: "⚡", label: { pt: "Energético", en: "Energy", de: "Energy", es: "Energética" } },
  bank:    { emoji: "🏦", label: { pt: "Banco", en: "Bank", de: "Bank", es: "Banco" } },
  telecom: { emoji: "📡", label: { pt: "Telecom", en: "Telecom", de: "Telekom", es: "Telecom" } },
  games:   { emoji: "🎮", label: { pt: "Games", en: "Games", de: "Games", es: "Videojuegos" } },
  auto:    { emoji: "🚗", label: { pt: "Automóveis", en: "Auto", de: "Auto", es: "Autos" } },
  watch:   { emoji: "⌚", label: { pt: "Relógios", en: "Watches", de: "Uhren", es: "Relojes" } },
  airline: { emoji: "✈️", label: { pt: "Aérea", en: "Airline", de: "Airline", es: "Aérea" } },
  food:    { emoji: "🍽️", label: { pt: "Alimentos", en: "Food", de: "Food", es: "Alimentos" } },
};

const TIER_LABEL: Record<number, Record<Lang, string>> = {
  1: { pt: "Local", en: "Local", de: "Lokal", es: "Local" },
  2: { pt: "Nacional", en: "National", de: "National", es: "Nacional" },
  3: { pt: "Continental", en: "Continental", de: "Kontinental", es: "Continental" },
  4: { pt: "Global", en: "Global", de: "Global", es: "Global" },
};

// € thousands → compact money string per language.
function money(kAmount: number, lang: Lang): string {
  if (kAmount >= 1000) {
    const r = Math.round((kAmount / 1000) * 10) / 10;
    const s = r.toFixed(r % 1 === 0 ? 0 : 1);
    return lang === "pt" ? `€${s.replace(".", ",")} mi` : `€${s}M`;
  }
  return lang === "pt" ? `€${kAmount} mil` : `€${kAmount}K`;
}

function seasonsLabel(n: number, lang: Lang): string {
  if (n <= 1) return (L[lang] ?? L.pt).seasons_1;
  return lang === "de" ? `${n} Saisons` : lang === "en" ? `${n} seasons` : `${n} temporadas`;
}

// "goals:20:10" → localized clause.
function bonusLabel(raw: string, lang: Lang): string | null {
  const [kind, th, pct] = (raw || "").split(":");
  if (!kind || !pct) return null;
  if (kind === "goals") {
    return lang === "en" ? `+${pct}% bonus with ${th}+ goals in a season`
      : lang === "de" ? `+${pct}% Bonus bei ${th}+ Saisontoren`
      : lang === "es" ? `+${pct}% de bono con ${th}+ goles en la temporada`
      : `+${pct}% de bônus com ${th}+ gols na temporada`;
  }
  if (kind === "title") {
    return lang === "en" ? `+${pct}% bonus if you win a title`
      : lang === "de" ? `+${pct}% Bonus bei Titelgewinn`
      : lang === "es" ? `+${pct}% de bono si ganas un título`
      : `+${pct}% de bônus se ganhar um título`;
  }
  if (kind === "rating") {
    return lang === "en" ? `+${pct}% bonus with ${th}+ season rating`
      : lang === "de" ? `+${pct}% Bonus bei Schnittnote ${th}+`
      : lang === "es" ? `+${pct}% de bono con nota media ${th}+`
      : `+${pct}% de bônus com nota média ${th}+`;
  }
  return null;
}

// Templated offer letter — structured fields keep it localized and offline-safe.
function offerLetter(o: Sponsorship, career: PlayerCareer | null, lang: Lang): string {
  const name = career?.playerName || "";
  if (lang === "en") return `${o.brandName} wants ${name} as the face of its next campaign. The proposal: ${money(o.valuePerSeason, lang)} per season for ${seasonsLabel(o.seasons, lang)}.`;
  if (lang === "de") return `${o.brandName} will ${name} als Gesicht der nächsten Kampagne. Das Angebot: ${money(o.valuePerSeason, lang)} pro Saison, Laufzeit ${seasonsLabel(o.seasons, lang)}.`;
  if (lang === "es") return `${o.brandName} quiere a ${name} como imagen de su próxima campaña. La propuesta: ${money(o.valuePerSeason, lang)} por temporada durante ${seasonsLabel(o.seasons, lang)}.`;
  return `A ${o.brandName} quer ${name} como rosto da sua próxima campanha. A proposta: ${money(o.valuePerSeason, lang)} por temporada, por ${seasonsLabel(o.seasons, lang)}.`;
}

export function PlayerSponsorsView({ careerId, career, lang }: { careerId: number; career: PlayerCareer | null; lang: Lang }) {
  const t = L[lang] ?? L.pt;
  const [state, setState] = useState<SponsorState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<"accept" | "decline" | "counter" | null>(null);
  const [error, setError] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    if (!careerId) return;
    try {
      // check runs the offer engine (season-capped) and returns the full state.
      const res = await playerRawFetch(`/api/player/${careerId}/sponsors/check`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trigger: "panel" }),
      });
      if (res.ok) { setState(await res.json() as SponsorState); setLoadFailed(false); }
      else setLoadFailed(true);
    } catch { setLoadFailed(true); }
    finally { setLoading(false); }
  }, [careerId]);
  useEffect(() => { void load(); }, [load]);

  const counter = async (id: number) => {
    setBusyId(id); setBusyAction("counter"); setError(false);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/sponsors/${id}/counter`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      if (!res.ok) { setError(true); return; }
      const d = await res.json() as { sponsorship: Sponsorship };
      setState((s) => s ? { ...s, offers: s.offers.map((o) => o.id === id ? d.sponsorship : o) } : s);
    } catch { setError(true); }
    finally { setBusyId(null); setBusyAction(null); }
  };

  const decide = async (id: number, action: "accept" | "decline") => {
    setBusyId(id); setBusyAction(action); setError(false);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/sponsors/${id}/${action}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang }),
      });
      if (!res.ok) { setError(true); return; }
      const d = await res.json().catch(() => null) as { sponsorship?: Sponsorship } | null;
      // Refresh from server (accept sets start/end seasons + may create news);
      // if the refresh fails, move the card locally so a signed deal never
      // re-renders as a pending offer (re-tapping would 404).
      const st = await playerRawFetch(`/api/player/${careerId}/sponsors`, { method: "GET" });
      if (st.ok) setState(await st.json() as SponsorState);
      else if (d?.sponsorship) {
        const sp = d.sponsorship;
        setState((prev) => prev ? {
          ...prev,
          offers: prev.offers.filter((o) => o.id !== sp.id),
          active: action === "accept" ? [...prev.active, sp] : prev.active,
          history: action === "decline" ? [...prev.history, sp] : prev.history,
        } : prev);
      }
    } catch { setError(true); }
    finally { setBusyId(null); setBusyAction(null); }
  };

  const mk = state?.marketability;
  const annual = (state?.active ?? []).reduce((s, d) => s + d.valuePerSeason, 0);
  const signedTotal = ([...(state?.active ?? []), ...(state?.history ?? []).filter((d) => d.status === "expired")])
    .reduce((s, d) => s + d.valuePerSeason * d.seasons, 0);

  const card: React.CSSProperties = { borderRadius: 18, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", padding: "16px 16px" };

  if (loading) {
    return <div style={{ display: "flex", justifyContent: "center", padding: 60 }}><div className="animate-spin" style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>;
  }

  return (
    <div style={{ padding: "20px 16px 40px", maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, margin: 0 }}>💼 {t.title}</h2>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12.5, margin: "4px 0 0" }}>{t.sub}</p>
      </div>

      {/* Marketability meter */}
      {mk && (
        <div style={card}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t.mkt}</span>
            <span style={{ color: mk.score >= 60 ? GOLD : G, fontWeight: 900, fontSize: 22 }}>{mk.score}<span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>/100</span></span>
          </div>
          <div style={{ height: 8, borderRadius: 6, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
            <div style={{ width: `${mk.score}%`, height: "100%", borderRadius: 6, background: `linear-gradient(90deg, ${G}, ${mk.score >= 60 ? GOLD : G})`, transition: "width 600ms ease" }} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {[[t.perf, mk.performance], [t.vis, mk.visibility], [t.ovr, mk.overall], [t.ach, mk.achievements], [t.nat, mk.national], [t.mom, mk.momentum]].map(([lbl, v]) => (
              <span key={String(lbl)} style={{ padding: "3px 9px", borderRadius: 999, fontSize: 10.5, fontWeight: 700, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", color: Number(v) > 0 ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.28)" }}>
                {lbl} +{v}
              </span>
            ))}
          </div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5, margin: "8px 0 0", lineHeight: 1.45 }}>{t.mktHint}</p>
        </div>
      )}

      {/* Income summary */}
      {(annual > 0 || signedTotal > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ ...card, padding: "12px 14px" }}>
            <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 10.5, fontWeight: 800, textTransform: "uppercase" }}>{t.income}</div>
            <div style={{ color: G, fontWeight: 900, fontSize: 20, marginTop: 2 }}>{annual > 0 ? money(annual, lang) : t.none}</div>
          </div>
          <div style={{ ...card, padding: "12px 14px" }}>
            <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 10.5, fontWeight: 800, textTransform: "uppercase" }}>{t.signedTotal}</div>
            <div style={{ color: GOLD, fontWeight: 900, fontSize: 20, marginTop: 2 }}>{signedTotal > 0 ? money(signedTotal, lang) : t.none}</div>
          </div>
        </div>
      )}

      {error && <p style={{ color: "#f87171", fontSize: 12.5, margin: 0 }}>{t.err}</p>}

      {/* Pending offers */}
      <div>
        <h3 style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 8px" }}>{t.offers} {state && state.offers.length > 0 ? `(${state.offers.length})` : ""}</h3>
        {loadFailed && !state ? (
          <div style={{ ...card, display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 13 }}>{t.err}</span>
            <button onClick={() => { setLoading(true); void load(); }} style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 9, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.35)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {lang === "en" ? "Retry" : lang === "de" ? "Erneut versuchen" : lang === "es" ? "Reintentar" : "Tentar novamente"}
            </button>
          </div>
        ) : (!state || state.offers.length === 0) ? (
          <div style={{ ...card, color: "rgba(255,255,255,0.4)", fontSize: 13, lineHeight: 1.55 }}>{t.empty}</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {state.offers.map((o) => {
              const cat = CAT_META[o.category];
              const bonus = bonusLabel(o.bonusText, lang);
              const busy = busyId === o.id;
              return (
                <div key={o.id} style={{ ...card, border: `1px solid rgba(${G_RGB},0.22)` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <SponsorBrandLogo name={o.brandName} brandKey={o.brandKey} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: "white", fontWeight: 900, fontSize: 15.5 }}>{o.brandName}</div>
                      <div style={{ display: "flex", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                        {cat && <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: 10, fontWeight: 700, background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)" }}>{cat.emoji} {cat.label[lang] ?? cat.label.pt}</span>}
                        <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: 10, fontWeight: 700, background: o.tier >= 4 ? "rgba(255,210,74,0.14)" : "rgba(56,189,248,0.12)", color: o.tier >= 4 ? GOLD : "#38bdf8" }}>{"★".repeat(o.tier)} {TIER_LABEL[o.tier]?.[lang] ?? ""}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ color: G, fontWeight: 900, fontSize: 17 }}>{money(o.valuePerSeason, lang)}</div>
                      <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 10.5 }}>{t.perSeason} · {seasonsLabel(o.seasons, lang)}</div>
                    </div>
                  </div>
                  <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 12.5, lineHeight: 1.55, margin: "12px 0 0", padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.03)", borderLeft: `3px solid rgba(${G_RGB},0.4)` }}>
                    <span style={{ display: "block", color: "rgba(255,255,255,0.3)", fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>{t.letter}</span>
                    {offerLetter(o, career, lang)}
                    {bonus && <span style={{ display: "block", marginTop: 5, color: GOLD, fontWeight: 700, fontSize: 12 }}>🎯 {bonus}</span>}
                  </p>
                  {o.counterState === "accepted" && (
                    <p style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 700, color: G }}>
                      {lang === "en" ? "🤝 Your agent pushed — the brand raised the offer!" : lang === "de" ? "🤝 Dein Agent hat verhandelt — die Marke hat erhöht!" : lang === "es" ? "🤝 ¡Tu agente presionó y la marca subió la oferta!" : "🤝 Seu agente pressionou — a marca aumentou a oferta!"}
                    </p>
                  )}
                  {o.counterState === "refused" && (
                    <p style={{ margin: "10px 0 0", fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.45)" }}>
                      {lang === "en" ? "This is the brand's final offer." : lang === "de" ? "Das ist das letzte Angebot der Marke." : lang === "es" ? "Es la oferta final de la marca." : "Essa é a oferta final da marca."}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                    <button onClick={() => void decide(o.id, "accept")} disabled={busy}
                      style={{ flex: 1, minWidth: 110, padding: "11px 0", borderRadius: 11, background: `rgba(${G_RGB},0.14)`, border: `1px solid rgba(${G_RGB},0.4)`, color: G, fontWeight: 800, fontSize: 13.5, cursor: "pointer", minHeight: 40 }}>
                      {busy && busyAction === "accept" ? t.accepting : `✓ ${t.accept}`}
                    </button>
                    {!o.counterState && (
                      <button onClick={() => void counter(o.id)} disabled={busy}
                        style={{ flex: 1, minWidth: 110, padding: "11px 0", borderRadius: 11, background: "rgba(56,189,248,0.1)", border: "1px solid rgba(56,189,248,0.3)", color: "#38bdf8", fontWeight: 800, fontSize: 13.5, cursor: "pointer", minHeight: 40 }}>
                        {lang === "en" ? "💬 Ask for more" : lang === "de" ? "💬 Mehr fordern" : lang === "es" ? "💬 Pedir más" : "💬 Pedir mais"}
                      </button>
                    )}
                    <button onClick={() => void decide(o.id, "decline")} disabled={busy}
                      style={{ flex: 1, minWidth: 110, padding: "11px 0", borderRadius: 11, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.55)", fontWeight: 700, fontSize: 13.5, cursor: "pointer", minHeight: 40 }}>
                      {t.decline}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active deals */}
      {state && state.active.length > 0 && (
        <div>
          <h3 style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 8px" }}>{t.active} ({state.active.length})</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {state.active.map((d) => {
              const cat = CAT_META[d.category];
              return (
                <div key={d.id} style={{ ...card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12 }}>
                  <SponsorBrandLogo name={d.brandName} brandKey={d.brandKey} size={38} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: "white", fontWeight: 800, fontSize: 14 }}>{d.brandName} {cat ? cat.emoji : ""}</div>
                    <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 2 }}>{d.startSeason} {t.until} {d.endSeason}</div>
                  </div>
                  <div style={{ color: G, fontWeight: 900, fontSize: 15, flexShrink: 0 }}>{money(d.valuePerSeason, lang)}<span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 600 }}>{t.perSeason}</span></div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* History */}
      {state && state.history.length > 0 && (
        <div>
          <h3 style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 8px" }}>{t.history}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {state.history.map((d) => (
              <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 12, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
                <SponsorBrandLogo name={d.brandName} brandKey={d.brandKey} size={28} />
                <span style={{ flex: 1, color: "rgba(255,255,255,0.5)", fontSize: 12.5, fontWeight: 700 }}>{d.brandName}</span>
                <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>{d.status === "expired" ? `${t.expired} · ${money(d.valuePerSeason, lang)}${t.perSeason}` : t.declined}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
