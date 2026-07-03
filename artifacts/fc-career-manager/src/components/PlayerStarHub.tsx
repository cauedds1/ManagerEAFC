import React, { useState, lazy, Suspense } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";

const PlayerSeasonTab = lazy(() => import("./PlayerSeasonTab").then(m => ({ default: m.PlayerSeasonTab })));
const PlayerAttributeChart = lazy(() => import("./PlayerAttributeChart").then(m => ({ default: m.PlayerAttributeChart })));
const PlayerContractCard = lazy(() => import("./PlayerContractCard").then(m => ({ default: m.PlayerContractCard })));
const PlayerStatLeaders = lazy(() => import("./PlayerStatLeaders").then(m => ({ default: m.PlayerStatLeaders })));
const PlayerAwards = lazy(() => import("./PlayerAwards").then(m => ({ default: m.PlayerAwards })));
const PlayerAgentObjectives = lazy(() => import("./PlayerAgentObjectives").then(m => ({ default: m.PlayerAgentObjectives })));
const PlayerClubsTab = lazy(() => import("./PlayerClubsTab").then(m => ({ default: m.PlayerClubsTab })));

const G = "#00e676";
const G_RGB = "0,230,118";

type SubTab = "season" | "clubes" | "attributes" | "contract" | "stats" | "awards" | "agent";

const SUBTABS: Array<{ id: SubTab; icon: React.ReactNode; label: Record<Lang, string> }> = [
  {
    id: "season",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>,
    label: { pt: "Temporada", en: "Season", de: "Saison", es: "Temporada" },
  },
  {
    id: "clubes",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01" /></svg>,
    label: { pt: "Clubes", en: "Clubs", de: "Vereine", es: "Clubes" },
  },
  {
    id: "attributes",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>,
    label: { pt: "Atributos", en: "Attributes", de: "Attribute", es: "Atributos" },
  },
  {
    id: "contract",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
    label: { pt: "Contrato", en: "Contract", de: "Vertrag", es: "Contrato" },
  },
  {
    id: "stats",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>,
    label: { pt: "Rankings", en: "Rankings", de: "Rankings", es: "Rankings" },
  },
  {
    id: "awards",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 3h14M5 3a2 2 0 00-2 2v3a7 7 0 0014 0V5a2 2 0 00-2-2M9 21h6m-3-6v6M12 15a5 5 0 010-10" /></svg>,
    label: { pt: "Prêmios", en: "Awards", de: "Auszeich.", es: "Premios" },
  },
  {
    id: "agent",
    icon: <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>,
    label: { pt: "Objetivos", en: "Objectives", de: "Ziele", es: "Objetivos" },
  },
];

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang; onCareerUpdated?: () => void }

function Loader() {
  return (
    <div className="flex justify-center p-10">
      <div className="animate-spin" style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} />
    </div>
  );
}

export function PlayerStarHub({ careerId, career, lang, onCareerUpdated }: Props) {
  const [sub, setSub] = useState<SubTab>("season");
  const common = { careerId, lang };

  return (
    <div>
      {/* Sub-tab bar */}
      <div
        className="sticky top-0 z-20"
        style={{ background: `rgba(${G_RGB},0.03)`, backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        <div
          className="flex overflow-x-auto gap-1 px-3 sm:px-5 py-2"
          style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" } as React.CSSProperties}
        >
          {SUBTABS.map((tab) => {
            const active = sub === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSub(tab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-all duration-200"
                style={{
                  background: active ? `rgba(${G_RGB},0.14)` : "transparent",
                  color: active ? G : "rgba(255,255,255,0.4)",
                  border: active ? `1px solid rgba(${G_RGB},0.3)` : "1px solid transparent",
                }}
              >
                <span style={{ color: active ? G : "rgba(255,255,255,0.3)" }}>{tab.icon}</span>
                {tab.label[lang] ?? tab.label.pt}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-tab content */}
      <Suspense fallback={<Loader />}>
        {sub === "season" && <PlayerSeasonTab careerId={careerId} career={career} lang={lang} />}
        {sub === "clubes" && <PlayerClubsTab careerId={careerId} career={career} lang={lang} />}
        {sub === "attributes" && <PlayerAttributeChart careerId={careerId} career={career} lang={lang} onCareerUpdated={onCareerUpdated} />}
        {sub === "contract" && <PlayerContractCard {...common} />}
        {sub === "stats" && <PlayerStatLeaders {...common} currentSeason={career?.currentSeason} />}
        {sub === "awards" && <PlayerAwards {...common} />}
        {sub === "agent" && <PlayerAgentObjectives {...common} career={career} />}
      </Suspense>
    </div>
  );
}
