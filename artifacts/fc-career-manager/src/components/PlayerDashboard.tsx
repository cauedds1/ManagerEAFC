import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import type { PlayerCareer } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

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

const API = "/api";
const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

type TabId = "overview" | "matches" | "attributes" | "clubs" | "awards" | "agent" | "transfers" | "news" | "social" | "contract" | "chat" | "stats" | "dressing";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props {
  careerId: number;
  onBack: () => void;
  lang: Lang;
}

function TabLoader() {
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
      <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
    </div>
  );
}

const TABS: Array<{ id: TabId; emoji: string; label: Record<Lang, string> }> = [
  { id: "overview", emoji: "📊", label: { pt: "Perfil", en: "Profile", de: "Profil", es: "Perfil" } },
  { id: "matches", emoji: "⚽", label: { pt: "Partidas", en: "Matches", de: "Spiele", es: "Partidos" } },
  { id: "attributes", emoji: "📈", label: { pt: "Atributos", en: "Attributes", de: "Attribute", es: "Atributos" } },
  { id: "clubs", emoji: "🏟️", label: { pt: "Clubes", en: "Clubs", de: "Vereine", es: "Clubes" } },
  { id: "awards", emoji: "🏆", label: { pt: "Prêmios", en: "Awards", de: "Auszeich.", es: "Premios" } },
  { id: "agent", emoji: "🤝", label: { pt: "Agente", en: "Agent", de: "Agent", es: "Agente" } },
  { id: "transfers", emoji: "💸", label: { pt: "Transf.", en: "Transfers", de: "Transfers", es: "Transf." } },
  { id: "news", emoji: "📰", label: { pt: "Notícias", en: "News", de: "Nachrichten", es: "Noticias" } },
  { id: "social", emoji: "🐦", label: { pt: "Social", en: "Social", de: "Social", es: "Social" } },
  { id: "contract", emoji: "💰", label: { pt: "Contrato", en: "Contract", de: "Vertrag", es: "Contrato" } },
  { id: "stats", emoji: "🥇", label: { pt: "Rankings", en: "Rankings", de: "Rankings", es: "Rankings" } },
  { id: "dressing", emoji: "👕", label: { pt: "Vestiário", en: "Dressing", de: "Kabine", es: "Vestuario" } },
];

export function PlayerDashboard({ careerId, onBack, lang }: Props) {
  const [career, setCareer] = useState<PlayerCareer | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  const fetchCareer = useCallback(async () => {
    try {
      const res = await fetch(`${API}/player/careers/${careerId}`, {
        headers: { ...authHeader() },
      });
      if (res.ok) {
        const data = await res.json() as { career: PlayerCareer };
        setCareer(data.career);
      }
    } catch { /* ignore */ }
  }, [careerId]);

  useEffect(() => { void fetchCareer(); }, [fetchCareer]);

  const renderTab = () => {
    const commonProps = { careerId, lang };
    switch (activeTab) {
      case "overview": return <PlayerCareerProfile careerId={careerId} career={career} lang={lang} />;
      case "matches": return <PlayerMatchLog {...commonProps} />;
      case "attributes": return <PlayerAttributeChart {...commonProps} />;
      case "clubs": return <PlayerClubTimeline {...commonProps} />;
      case "awards": return <PlayerAwards {...commonProps} />;
      case "agent": return <PlayerAgentObjectives {...commonProps} />;
      case "transfers": return <PlayerTransferInterests {...commonProps} />;
      case "news": return <PlayerNewsView careerId={careerId} career={career} lang={lang} />;
      case "social": return <PlayerTwitterFeed {...commonProps} />;
      case "contract": return <PlayerContractCard {...commonProps} />;
      case "chat": return <PlayerChatView careerId={careerId} career={career} lang={lang} />;
      case "stats": return <PlayerStatLeaders {...commonProps} />;
      case "dressing": return <PlayerDressingRoom {...commonProps} />;
      default: return null;
    }
  };

  return (
    <div style={{ height: "100%", background: BG, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header */}
      <div style={{ padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{ width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.5)", fontSize: 14, flexShrink: 0 }}>
            ←
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ color: "white", fontWeight: 900, fontSize: 16, lineHeight: 1, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
              🎮 {career?.playerName ?? "…"}
            </p>
            <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, marginTop: 3 }}>
              {career?.position && `${career.position} · `}{career?.nationality && `${career.nationality}`}
            </p>
          </div>
          <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ padding: "3px 8px", borderRadius: 6, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)` }}>
              <span style={{ color: G, fontSize: 10, fontWeight: 700 }}>Player Mode</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div style={{ flexShrink: 0, overflowX: "auto", scrollbarWidth: "none", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ display: "flex", padding: "0 8px", minWidth: "max-content" }}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: "10px 12px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 3,
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  borderBottom: isActive ? `2px solid ${G}` : "2px solid transparent",
                  flexShrink: 0,
                }}
              >
                <span style={{ fontSize: 14 }}>{tab.emoji}</span>
                <span style={{ fontSize: 9, fontWeight: 700, color: isActive ? G : "rgba(255,255,255,0.35)", letterSpacing: "0.04em" }}>
                  {tab.label[lang] ?? tab.label.pt}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
        <Suspense fallback={<TabLoader />}>
          {career !== null || activeTab === "overview" ? renderTab() : <TabLoader />}
        </Suspense>
      </div>
    </div>
  );
}
