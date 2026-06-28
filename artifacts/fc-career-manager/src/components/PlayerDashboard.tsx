import React, { useState, useEffect, useCallback, lazy, Suspense } from "react";
import type { PlayerCareer } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import { nextSeasonLabel, FIRST_SEASON } from "@/lib/playerSeason";
import type { Lang } from "@/lib/i18n";
import { LangToggle } from "@/components/LangToggle";

const PlayerCareerProfile = lazy(() => import("./PlayerCareerProfile").then(m => ({ default: m.PlayerCareerProfile })));
const PlayerMatchLog = lazy(() => import("./PlayerMatchLog").then(m => ({ default: m.PlayerMatchLog })));
const PlayerAttributeChart = lazy(() => import("./PlayerAttributeChart").then(m => ({ default: m.PlayerAttributeChart })));
const PlayerClubTimeline = lazy(() => import("./PlayerClubTimeline").then(m => ({ default: m.PlayerClubTimeline })));
const PlayerAwards = lazy(() => import("./PlayerAwards").then(m => ({ default: m.PlayerAwards })));
const PlayerAgentObjectives = lazy(() => import("./PlayerAgentObjectives").then(m => ({ default: m.PlayerAgentObjectives })));
const PlayerTransferInterests = lazy(() => import("./PlayerTransferInterests").then(m => ({ default: m.PlayerTransferInterests })));
const PlayerNewsView = lazy(() => import("./PlayerNewsView").then(m => ({ default: m.PlayerNewsView })));
const PlayerTwitterFeed = lazy(() => import("./PlayerTwitterFeed").then(m => ({ default: m.PlayerTwitterFeed })));
const PlayerContractCard = lazy(() => import("./PlayerContractCard").then(m => ({ default: m.PlayerContractCard })));
const PlayerChatView = lazy(() => import("./PlayerChatView").then(m => ({ default: m.PlayerChatView })));
const PlayerStatLeaders = lazy(() => import("./PlayerStatLeaders").then(m => ({ default: m.PlayerStatLeaders })));
const PlayerDressingRoom = lazy(() => import("./PlayerDressingRoom").then(m => ({ default: m.PlayerDressingRoom })));
const PlayerSquadView = lazy(() => import("./PlayerSquadView").then(m => ({ default: m.PlayerSquadView })));

const G = "#00e676";
const G_RGB = "0,230,118";

type TabId = "overview" | "matches" | "attributes" | "elenco" | "clubs" | "awards" | "agent" | "transfers" | "news" | "social" | "contract" | "chat" | "stats" | "dressing";

interface Props {
  careerId: number;
  onBack: () => void;
  lang: Lang;
  setLang: (l: Lang) => void;
}

function TabLoader() {
  return (
    <div className="flex justify-center p-10">
      <div
        className="animate-spin"
        style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }}
      />
    </div>
  );
}

const TABS: Array<{
  id: TabId;
  icon: React.ReactNode;
  label: Record<Lang, string>;
}> = [
  {
    id: "overview",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
    label: { pt: "Perfil", en: "Profile", de: "Profil", es: "Perfil" },
  },
  {
    id: "matches",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c0 0 2.5 4 2.5 9s-2.5 9-2.5 9M12 3c0 0-2.5 4-2.5 9s2.5 9 2.5 9M3 12h18" />
      </svg>
    ),
    label: { pt: "Partidas", en: "Matches", de: "Spiele", es: "Partidos" },
  },
  {
    id: "attributes",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    label: { pt: "Atributos", en: "Attributes", de: "Attribute", es: "Atributos" },
  },
  {
    id: "elenco",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    label: { pt: "Elenco", en: "Squad", de: "Kader", es: "Plantilla" },
  },
  {
    id: "clubs",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <polyline strokeLinecap="round" strokeLinejoin="round" points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
    label: { pt: "Clubes", en: "Clubs", de: "Vereine", es: "Clubes" },
  },
  {
    id: "awards",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 3h14M5 3a2 2 0 00-2 2v3a7 7 0 0014 0V5a2 2 0 00-2-2M9 21h6m-3-6v6M12 15a5 5 0 010-10" />
      </svg>
    ),
    label: { pt: "Prêmios", en: "Awards", de: "Auszeich.", es: "Premios" },
  },
  {
    id: "agent",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    ),
    label: { pt: "Objetivos", en: "Objectives", de: "Ziele", es: "Objetivos" },
  },
  {
    id: "transfers",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
      </svg>
    ),
    label: { pt: "Transf.", en: "Transfers", de: "Transfers", es: "Transf." },
  },
  {
    id: "news",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 12h6m-6-4h2" />
      </svg>
    ),
    label: { pt: "Notícias", en: "News", de: "Nachrichten", es: "Noticias" },
  },
  {
    id: "social",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    ),
    label: { pt: "Social", en: "Social", de: "Social", es: "Social" },
  },
  {
    id: "contract",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    label: { pt: "Contrato", en: "Contract", de: "Vertrag", es: "Contrato" },
  },
  {
    id: "chat",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    label: { pt: "Diretoria", en: "Staff", de: "Kader", es: "Cuerpo T." },
  },
  {
    id: "stats",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>
    ),
    label: { pt: "Rankings", en: "Rankings", de: "Rankings", es: "Rankings" },
  },
  {
    id: "dressing",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    label: { pt: "Vestiário", en: "Dressing", de: "Kabine", es: "Vestuario" },
  },
];

const POSITION_INITIALS: Record<string, string> = {
  GK: "GK", CB: "ZAG", LB: "LE", RB: "LD", CDM: "VOL", CM: "MC",
  CAM: "MEI", LW: "PE", RW: "PD", CF: "SA", ST: "CA",
};

export function PlayerDashboard({ careerId, onBack, lang, setLang }: Props) {
  const [career, setCareer] = useState<PlayerCareer | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [advancing, setAdvancing] = useState(false);

  const fetchCareer = useCallback(async () => {
    try {
      const data = await playerApiFetch<{ career: PlayerCareer }>(`/player/careers/${careerId}`);
      setCareer(data.career);
    } catch { /* ignore */ }
  }, [careerId]);

  useEffect(() => { void fetchCareer(); }, [fetchCareer]);

  const advanceSeason = async () => {
    if (!career || advancing) return;
    const next = nextSeasonLabel(career.currentSeason);
    const msg = lang === "pt" ? `Avançar para a temporada ${next}?` : lang === "es" ? `¿Avanzar a la temporada ${next}?` : lang === "de" ? `Zur Saison ${next} wechseln?` : `Advance to season ${next}?`;
    if (!confirm(msg)) return;
    setAdvancing(true);
    try {
      const data = await playerApiFetch<{ career: PlayerCareer }>(`/player/careers/${careerId}`, { method: "PATCH", body: JSON.stringify({ currentSeason: next }) });
      setCareer(data.career);
    } catch { /* ignore */ }
    finally { setAdvancing(false); }
  };

  const renderTab = () => {
    const commonProps = { careerId, lang };
    switch (activeTab) {
      case "overview":    return <PlayerCareerProfile careerId={careerId} career={career} lang={lang} />;
      case "matches":     return <PlayerMatchLog {...commonProps} />;
      case "attributes":  return <PlayerAttributeChart careerId={careerId} career={career} lang={lang} />;
      case "elenco":      return <PlayerSquadView career={career} lang={lang} />;
      case "clubs":       return <PlayerClubTimeline {...commonProps} />;
      case "awards":      return <PlayerAwards {...commonProps} />;
      case "agent":       return <PlayerAgentObjectives {...commonProps} />;
      case "transfers":   return <PlayerTransferInterests {...commonProps} />;
      case "news":        return <PlayerNewsView careerId={careerId} career={career} lang={lang} />;
      case "social":      return <PlayerTwitterFeed {...commonProps} />;
      case "contract":    return <PlayerContractCard {...commonProps} />;
      case "chat":        return <PlayerChatView careerId={careerId} career={career} lang={lang} />;
      case "stats":       return <PlayerStatLeaders {...commonProps} />;
      case "dressing":    return <PlayerDressingRoom {...commonProps} />;
      default:            return null;
    }
  };

  const posLabel = career?.position ? (POSITION_INITIALS[career.position] ?? career.position) : null;
  const tabLabel = lang === "pt" ? "Carreiras" : lang === "es" ? "Carreras" : lang === "de" ? "Karrieren" : "Careers";

  return (
    <div className="relative h-full flex flex-col" style={{ background: "#09090f" }}>

      {/* ── Scrollable area (header + nav + content) ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">

        {/* ── HEADER ── */}
        <header
          className="relative w-full overflow-hidden"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}
        >
          {/* Gradient glow — green, same opacity as Manager */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage: `radial-gradient(circle at 15% 50%, ${G} 0%, transparent 55%), radial-gradient(circle at 85% 50%, rgba(${G_RGB},0.4) 0%, transparent 55%)`,
            }}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-5">

            {/* Top row: breadcrumb ← Carreiras */}
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <button
                onClick={onBack}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/80 text-xs font-medium transition-colors duration-200 flex-shrink-0"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                {tabLabel}
              </button>
            </div>

            {/* Bottom row: player avatar + info */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 sm:gap-4">
                {/* Avatar — position initials, same shape as club logo */}
                <div
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center flex-shrink-0"
                  style={{
                    background: `rgba(${G_RGB},0.1)`,
                    border: `1px solid rgba(${G_RGB},0.2)`,
                    boxShadow: `0 0 30px rgba(${G_RGB},0.1)`,
                  }}
                >
                  <span className="text-base sm:text-xl font-black" style={{ color: G }}>
                    {posLabel ?? "⚽"}
                  </span>
                </div>

                <div className="min-w-0">
                  <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight truncate">
                    {career?.playerName ?? "…"}
                  </h1>
                  <p className="text-white/50 text-xs sm:text-sm">
                    {[career?.position, career?.nationality].filter(Boolean).join(" · ")}
                  </p>
                  {career?.birthYear && (
                    <p className="text-white/20 text-xs mt-0.5 hidden sm:block">
                      {lang === "pt" ? "Nascido em" : lang === "es" ? "Nacido en" : lang === "de" ? "Geb." : "Born"} {career.birthYear}
                    </p>
                  )}
                </div>
              </div>

              {/* Right: season + language toggle + "Player Mode" badge */}
              <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                {/* Season control */}
                <div
                  className="flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg"
                  style={{ background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.2)` }}
                  title={lang === "pt" ? "Temporada atual" : lang === "es" ? "Temporada actual" : lang === "de" ? "Aktuelle Saison" : "Current season"}
                >
                  <span style={{ fontSize: 11 }}>📅</span>
                  <span className="text-xs font-black tabular-nums" style={{ color: G }}>{career?.currentSeason ?? FIRST_SEASON}</span>
                  <button
                    onClick={() => void advanceSeason()}
                    disabled={advancing || !career}
                    aria-label={lang === "pt" ? "Avançar temporada" : lang === "es" ? "Avanzar temporada" : lang === "de" ? "Saison weiter" : "Advance season"}
                    title={career ? (lang === "pt" ? `Avançar para ${nextSeasonLabel(career.currentSeason)}` : `→ ${nextSeasonLabel(career.currentSeason)}`) : ""}
                    className="w-6 h-6 rounded-md flex items-center justify-center transition-colors"
                    style={{ background: "rgba(255,255,255,0.06)", color: G, cursor: advancing ? "default" : "pointer", opacity: advancing ? 0.5 : 1 }}
                  >
                    {advancing ? "…" : (
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                    )}
                  </button>
                </div>
                <div
                  className="px-1.5 py-1 rounded-lg"
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}
                >
                  <LangToggle lang={lang} setLang={setLang} />
                </div>
                <div
                  className="px-3 py-1.5 rounded-lg text-xs font-bold"
                  style={{
                    background: `rgba(${G_RGB},0.1)`,
                    border: `1px solid rgba(${G_RGB},0.25)`,
                    color: G,
                  }}
                >
                  🎮 Player Mode
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* ── TAB NAV (sticky) ── */}
        <div
          className="sticky top-0 z-30"
          style={{
            background: `rgba(${G_RGB},0.04)`,
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            borderBottom: "1px solid rgba(255,255,255,0.07)",
          }}
        >
          <div className="w-full px-2 sm:px-4">
            <div
              className="flex overflow-x-auto snap-x w-full justify-evenly"
              style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" } as React.CSSProperties}
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className="relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 snap-start"
                    style={{ color: active ? G : "rgba(255,255,255,0.35)" }}
                  >
                    <span style={{ color: active ? G : "rgba(255,255,255,0.3)" }}>
                      {tab.icon}
                    </span>
                    {tab.label[lang] ?? tab.label.pt}
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 rounded-full"
                        style={{ height: 2, background: G }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── TAB CONTENT ── */}
        <Suspense fallback={<TabLoader />}>
          {career !== null || activeTab === "overview" ? renderTab() : <TabLoader />}
        </Suspense>

      </div>
    </div>
  );
}
