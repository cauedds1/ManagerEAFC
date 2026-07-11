import { useState, useEffect, useCallback, useMemo } from "react";
import type { PlayerCareer } from "@/types/player";
import { playerRawFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

interface CareerEvent {
  id: number;
  seasonYear: string;
  date: string;
  eventType: string;
  title: string;
  icon: string;
  category: string;
  matchId: number;
  metaJson: string;
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

const T: Record<Lang, Record<string, string>> = {
  pt: {
    title: "Trajetória", sub: "A história da sua carreira", empty: "Nenhum evento ainda", emptySub: "Registre partidas e sua trajetória começa a se formar aqui.",
    all: "Tudo", filterPerf: "Atuações", filterMilestone: "Marcos", filterCareer: "Carreira",
    remove: "Remover", vs: "vs", confirmDel: "Remover este evento da trajetória?",
    loadErr: "Não foi possível carregar a trajetória.", retry: "Tentar novamente",
    noFilter: "Nenhum evento nesta categoria ainda",
  },
  en: {
    title: "Journey", sub: "The story of your career", empty: "No events yet", emptySub: "Register matches and your journey starts building here.",
    all: "All", filterPerf: "Performances", filterMilestone: "Milestones", filterCareer: "Career",
    remove: "Remove", vs: "vs", confirmDel: "Remove this event from your journey?",
    loadErr: "Couldn't load your journey.", retry: "Try again",
    noFilter: "No events in this category yet",
  },
  de: {
    title: "Werdegang", sub: "Die Geschichte deiner Karriere", empty: "Noch keine Ereignisse", emptySub: "Erfasse Spiele und dein Werdegang entsteht hier.",
    all: "Alle", filterPerf: "Leistungen", filterMilestone: "Meilensteine", filterCareer: "Karriere",
    remove: "Entfernen", vs: "gg.", confirmDel: "Dieses Ereignis aus dem Werdegang entfernen?",
    loadErr: "Werdegang konnte nicht geladen werden.", retry: "Erneut versuchen",
    noFilter: "Noch keine Ereignisse in dieser Kategorie",
  },
  es: {
    title: "Trayectoria", sub: "La historia de tu carrera", empty: "Sin eventos aún", emptySub: "Registra partidos y tu trayectoria empieza a formarse aquí.",
    all: "Todo", filterPerf: "Actuaciones", filterMilestone: "Hitos", filterCareer: "Carrera",
    remove: "Quitar", vs: "vs", confirmDel: "¿Quitar este evento de la trayectoria?",
    loadErr: "No se pudo cargar la trayectoria.", retry: "Reintentar",
    noFilter: "Sin eventos en esta categoría aún",
  },
};

// Build a localized {title, subtitle} for an event from its type + meta, so
// the timeline reads in the user's language regardless of when it was stored.
function renderEvent(ev: CareerEvent, lang: Lang, t: Record<string, string>): { title: string; subtitle: string } {
  let m: Record<string, unknown> = {};
  try { m = JSON.parse(ev.metaJson || "{}"); } catch { /* ignore */ }
  const s = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : "");
  const n = (k: string) => (typeof m[k] === "number" ? (m[k] as number) : 0);
  const vs = t.vs;
  const opp = s("opponent");

  const L = {
    hattrick: { pt: `${n("goals")} gols ${vs} ${opp}`, en: `${n("goals")} goals ${vs} ${opp}`, de: `${n("goals")} Tore ${vs} ${opp}`, es: `${n("goals")} goles ${vs} ${opp}` },
    gala: { pt: `Nota ${s("rating")} ${vs} ${opp}`, en: `${s("rating")} rating ${vs} ${opp}`, de: `Note ${s("rating")} ${vs} ${opp}`, es: `Nota ${s("rating")} ${vs} ${opp}` },
    motm: { pt: `Melhor em campo ${vs} ${opp}`, en: `Man of the match ${vs} ${opp}`, de: `Spieler des Spiels ${vs} ${opp}`, es: `Mejor del partido ${vs} ${opp}` },
    redcard: { pt: `Expulso ${vs} ${opp}`, en: `Sent off ${vs} ${opp}`, de: `Platzverweis ${vs} ${opp}`, es: `Expulsado ${vs} ${opp}` },
    injury: { pt: `Lesão ${vs} ${opp}`, en: `Injured ${vs} ${opp}`, de: `Verletzung ${vs} ${opp}`, es: `Lesión ${vs} ${opp}` },
    recovery: { pt: "Recuperado da lesão", en: "Recovered from injury", de: "Von Verletzung genesen", es: "Recuperado de la lesión" },
    transfer: { pt: `${s("fromClub") || "—"} → ${s("toClub")}`, en: `${s("fromClub") || "—"} → ${s("toClub")}`, de: `${s("fromClub") || "—"} → ${s("toClub")}`, es: `${s("fromClub") || "—"} → ${s("toClub")}` },
    debut: { pt: `Carreira iniciada${s("club") ? ` no ${s("club")}` : ""}`, en: `Career started${s("club") ? ` at ${s("club")}` : ""}`, de: `Karriere gestartet${s("club") ? ` bei ${s("club")}` : ""}`, es: `Carrera iniciada${s("club") ? ` en ${s("club")}` : ""}` },
    award: { pt: s("awardName"), en: s("awardName"), de: s("awardName"), es: s("awardName") },
    trophy: { pt: s("awardName") || s("title"), en: s("awardName") || s("title"), de: s("awardName") || s("title"), es: s("awardName") || s("title") },
    contract: { pt: `Novo contrato${s("club") ? ` — ${s("club")}` : ""}`, en: `New contract${s("club") ? ` — ${s("club")}` : ""}`, de: `Neuer Vertrag${s("club") ? ` — ${s("club")}` : ""}`, es: `Nuevo contrato${s("club") ? ` — ${s("club")}` : ""}` },
    season: { pt: `Temporada ${s("season")} encerrada`, en: `${s("season")} season finished`, de: `Saison ${s("season")} beendet`, es: `Temporada ${s("season")} finalizada` },
  } as const;

  const kind = ev.eventType === "performance" || ev.eventType === "milestone" ? String(m.kind ?? "") : ev.eventType;

  // Records broken: meta = { tier, statType, scope, entity, value }.
  if (ev.eventType === "record") {
    const REC: Record<string, Record<Lang, string>> = {
      goals_career: { pt: "Recorde de artilheiro histórico", en: "All-time top scorer record", de: "Rekordtorschütze-Rekord", es: "Récord de goleador histórico" },
      goals_season: { pt: "Recorde de gols numa temporada", en: "Most goals in a season record", de: "Saisontor-Rekord", es: "Récord de goles en una temporada" },
      assists_career: { pt: "Recorde de assistências", en: "Most assists record", de: "Vorlagen-Rekord", es: "Récord de asistencias" },
      assists_season: { pt: "Recorde de assistências numa temporada", en: "Most assists in a season record", de: "Saisonvorlagen-Rekord", es: "Récord de asistencias en una temporada" },
      appearances_career: { pt: "Recorde de jogos", en: "Most appearances record", de: "Einsatzrekord", es: "Récord de partidos" },
      appearances_season: { pt: "Recorde de jogos numa temporada", en: "Most appearances in a season record", de: "Saison-Einsatzrekord", es: "Récord de partidos en una temporada" },
      cleanSheets_career: { pt: "Recorde de jogos sem sofrer gols", en: "Most clean sheets record", de: "Zu-null-Rekord", es: "Récord de porterías a cero" },
      cleanSheets_season: { pt: "Recorde sem sofrer numa temporada", en: "Most clean sheets in a season record", de: "Saison-Zu-null-Rekord", es: "Récord de porterías a cero en una temporada" },
    };
    const tier = String(m.tier ?? "");
    const tierWord = pick({
      pt: tier === "world" ? "Mundo" : tier === "continent" ? "Continente" : tier === "league" ? "Liga" : "Clube",
      en: tier === "world" ? "World" : tier === "continent" ? "Continent" : tier === "league" ? "League" : "Club",
      de: tier === "world" ? "Welt" : tier === "continent" ? "Kontinent" : tier === "league" ? "Liga" : "Verein",
      es: tier === "world" ? "Mundo" : tier === "continent" ? "Continente" : tier === "league" ? "Liga" : "Club",
    }, lang);
    const title = REC[`${s("statType")}_${s("scope")}`] ? pick(REC[`${s("statType")}_${s("scope")}`], lang) : ev.title;
    const entity = tier === "world" ? tierWord : `${tierWord} · ${s("entity")}`;
    return { title, subtitle: entity };
  }

  // Milestones: kind is like "career_goals" / "season_goals_2027/28" / "streak_..."
  if (ev.eventType === "milestone") {
    const v = n("value");
    const base = String(m.kind ?? "");
    if (base.startsWith("career_goals")) return { title: pick({ pt: `${v} gols na carreira`, en: `${v} career goals`, de: `${v} Karrieretore`, es: `${v} goles en la carrera` }, lang), subtitle: "" };
    if (base.startsWith("career_apps")) return { title: pick({ pt: `${v} jogos na carreira`, en: `${v} career appearances`, de: `${v} Karrierespiele`, es: `${v} partidos en la carrera` }, lang), subtitle: "" };
    if (base.startsWith("season_goals")) return { title: pick({ pt: `${v} gols na temporada`, en: `${v} goals this season`, de: `${v} Saisontore`, es: `${v} goles en la temporada` }, lang), subtitle: s("season") };
    if (base.startsWith("season_assists")) return { title: pick({ pt: `${v} assistências na temporada`, en: `${v} assists this season`, de: `${v} Saisonvorlagen`, es: `${v} asistencias en la temporada` }, lang), subtitle: s("season") };
    if (base.startsWith("streak")) return { title: pick({ pt: `Marcou em ${v} jogos seguidos`, en: `Scored in ${v} straight games`, de: `In ${v} Spielen in Folge getroffen`, es: `Marcó en ${v} partidos seguidos` }, lang), subtitle: "" };
    return { title: ev.title, subtitle: "" };
  }

  if (kind in L) {
    const entry = (L as Record<string, Record<Lang, string>>)[kind];
    const title = pick(entry, lang);
    // Subtitles for context.
    let subtitle = "";
    if (ev.eventType === "performance") subtitle = [s("competition"), n("goals") > 0 ? `${n("goals")}G` : "", n("assists") > 0 ? `${n("assists")}A` : ""].filter(Boolean).join(" · ");
    if (ev.eventType === "transfer" && s("fee")) subtitle = s("fee");
    if (ev.eventType === "award" && s("competition")) subtitle = s("competition");
    if (ev.eventType === "season" && n("position") > 0) subtitle = pick({ pt: `${n("position")}º na liga`, en: `${n("position")}${ordEn(n("position"))} in the league`, de: `${n("position")}. in der Liga`, es: `${n("position")}º en la liga` }, lang);
    return { title, subtitle };
  }
  return { title: ev.title, subtitle: "" };
}

function pick(m: Record<Lang, string>, lang: Lang): string { return m[lang] ?? m.en; }
// English ordinal suffix: 1st, 2nd, 3rd, 4th… (11-13 → th).
function ordEn(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return "th";
  const mod10 = n % 10;
  return mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
}

function fmtDate(d: string, lang: Lang): string {
  if (!d) return "";
  try { return new Date(d + "T00:00:00").toLocaleDateString(lang === "en" ? "en-GB" : lang === "de" ? "de-DE" : lang === "es" ? "es-ES" : "pt-BR", { day: "2-digit", month: "short", year: "numeric" }); }
  catch { return d; }
}

// Accent color per event category, matching the app's palette.
function accentFor(ev: CareerEvent): string {
  if (ev.eventType === "award" || ev.eventType === "trophy") return "#ffd24a";
  if (ev.eventType === "transfer") return "#60a5fa";
  if (ev.eventType === "injury") return "#f87171";
  if (ev.eventType === "recovery") return "#34d399";
  if (ev.eventType === "milestone") return "#c084fc";
  if (ev.eventType === "performance") {
    let m: Record<string, unknown> = {}; try { m = JSON.parse(ev.metaJson || "{}"); } catch { /* ignore */ }
    if (m.kind === "redcard") return "#f87171";
    return G;
  }
  // Must stay a 6-digit hex — callers append alpha (e.g. `${accent}22`).
  return "#9ca3af";
}

export function PlayerTimelineView({ careerId, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [events, setEvents] = useState<CareerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<"all" | "performance" | "milestone" | "career">("all");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/timeline`);
      if (!res.ok) { setLoadError(true); return; }
      const d = await res.json() as { events: CareerEvent[] };
      setEvents(d.events ?? []);
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, [careerId]);
  useEffect(() => { void load(); }, [load]);

  // Optimistic remove with confirm + rollback: deleted auto-events can't be
  // regenerated, so a mis-tap or a failed request must not lose them.
  const remove = async (ev: CareerEvent) => {
    if (!confirm(t.confirmDel)) return;
    setEvents((p) => p.filter((e) => e.id !== ev.id));
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/timeline/${ev.id}`, { method: "DELETE" });
      if (!res.ok) setEvents((p) => [...p, ev]);
    } catch {
      setEvents((p) => [...p, ev]);
    }
  };

  const CAREER_TYPES = new Set(["transfer", "debut", "award", "trophy", "season", "contract"]);
  const filtered = useMemo(() => events.filter((e) => {
    if (filter === "all") return true;
    if (filter === "performance") return e.eventType === "performance";
    if (filter === "milestone") return e.eventType === "milestone";
    if (filter === "career") return CAREER_TYPES.has(e.eventType);
    return true;
  }), [events, filter]);

  const chips: Array<{ key: typeof filter; label: string; icon: string }> = [
    { key: "all", label: t.all, icon: "📜" }, { key: "performance", label: t.filterPerf, icon: "⚡" },
    { key: "milestone", label: t.filterMilestone, icon: "🎯" }, { key: "career", label: t.filterCareer, icon: "💼" },
  ];

  return (
    <div className="w-full" style={{ padding: "20px clamp(16px, 3vw, 32px) 56px" }}>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 20 }}>🧭 {t.title}</h2>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 2 }}>{t.sub}</p>
      </div>

      {/* Filter pills — matches the Craque tab's section pills (icon + glow). */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {chips.map((c) => {
          const active = filter === c.key;
          return (
            <button key={c.key} onClick={() => setFilter(c.key)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold whitespace-nowrap transition-all"
              style={{ background: active ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.04)", color: active ? G : "rgba(255,255,255,0.5)", border: active ? `1px solid rgba(${G_RGB},0.4)` : "1px solid rgba(255,255,255,0.07)", boxShadow: active ? `0 4px 18px rgba(${G_RGB},0.14)` : "none" }}>
              <span>{c.icon}</span>{c.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : loadError ? (
        <div style={{ textAlign: "center", padding: "56px 0" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>⚠️</div>
          <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, fontWeight: 600 }}>{t.loadErr}</p>
          <button onClick={() => void load()} className="mt-4 px-5 py-2.5 rounded-xl text-sm font-bold"
            style={{ background: `rgba(${G_RGB},0.14)`, color: G, border: `1px solid rgba(${G_RGB},0.4)` }}>
            {t.retry}
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "56px 0" }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🧭</div>
          {events.length === 0 ? (
            <>
              <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 14, fontWeight: 600 }}>{t.empty}</p>
              <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, marginTop: 4 }}>{t.emptySub}</p>
            </>
          ) : (
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 14, fontWeight: 600 }}>{t.noFilter}</p>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 0, maxWidth: 760 }}>
          {filtered.map((ev, i) => {
            const { title, subtitle } = renderEvent(ev, lang, t);
            const accent = accentFor(ev);
            const dateLabel = fmtDate(ev.date, lang);
            return (
              <div key={ev.id} style={{ display: "flex", gap: 12, position: "relative" }}>
                {/* Timeline line + dot */}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
                  <div style={{ width: 12, height: 12, borderRadius: "50%", background: `${accent}22`, border: `2px solid ${accent}`, marginTop: 14, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 7 }} />
                  {i < filtered.length - 1 && <div style={{ width: 2, flex: 1, background: "rgba(255,255,255,0.08)", minHeight: 20 }} />}
                </div>
                {/* Card */}
                <div className="group" style={{ flex: 1, padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: `1px solid ${accent}22`, marginBottom: 8, position: "relative" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <span style={{ fontSize: 20, lineHeight: 1, flexShrink: 0 }}>{ev.icon || "•"}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ color: "white", fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>{title}</p>
                      {subtitle && <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11.5, marginTop: 2 }}>{subtitle}</p>}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}>
                        {dateLabel && <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{dateLabel}</span>}
                        {ev.seasonYear && <span style={{ color: `${accent}`, fontSize: 9.5, fontWeight: 700, padding: "1px 6px", borderRadius: 5, background: `${accent}18` }}>{ev.seasonYear}</span>}
                      </div>
                    </div>
                    <button onClick={() => void remove(ev)} title={t.remove}
                      className="transition-colors hover:text-red-400"
                      style={{ flexShrink: 0, width: 34, height: 34, margin: -6, borderRadius: 8, background: "none", border: "none", color: "rgba(255,255,255,0.25)", cursor: "pointer", fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
