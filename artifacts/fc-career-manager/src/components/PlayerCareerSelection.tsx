import { useState, useEffect, useCallback } from "react";
import { countryNameFromStored } from "@/lib/countryList";
import type { PlayerCareer } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import { playerApiFetch as apiFetch } from "@/lib/playerApi";
import { useLang } from "@/hooks/useLang";
import { proxyImageUrl } from "@/lib/proxyImage";
import { LangToggle } from "@/components/LangToggle";
import { PlayerCareerCreateModal } from "@/components/PlayerCareerCreateModal";

const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

const POS_COLOR: Record<string, string> = {
  GK: "#f59e0b", CB: "#3b82f6", LB: "#3b82f6", RB: "#3b82f6",
  CDM: "#8b5cf6", CM: "#8b5cf6", CAM: "#8b5cf6",
  LW: "#00e676", RW: "#00e676", CF: "#00e676", ST: "#00e676",
};

function posColor(pos: string): string {
  return POS_COLOR[pos] ?? G;
}

interface Props {
  onSelectCareer: (id: number) => void;
  onBack: () => void;
  authUser: { id: number; name: string } | null;
  allClubs: ClubEntry[];
  /** Open the creation modal immediately (came from "Nova carreira" → Jogador). */
  autoCreate?: boolean;
}

const LABELS = {
  pt: { title: "Modo Jogador", sub: "Selecione ou crie uma carreira de jogador", create: "Nova Carreira", empty: "Nenhuma carreira criada ainda", createFirst: "Criar primeira carreira", deleteConfirm: "Excluir carreira?", desc: "Registre suas partidas, evolução e conquistas no modo jogador do EA FC 26." },
  en: { title: "Player Mode", sub: "Select or create a player career", create: "New Career", empty: "No careers created yet", createFirst: "Create first career", deleteConfirm: "Delete career?", desc: "Track your matches, growth, and achievements in EA FC 26 player mode." },
  de: { title: "Spieler-Modus", sub: "Wähle oder erstelle eine Spielerkarriere", create: "Neue Karriere", empty: "Noch keine Karrieren erstellt", createFirst: "Erste Karriere erstellen", deleteConfirm: "Karriere löschen?", desc: "Verfolge deine Spiele, Entwicklung und Erfolge im EA FC 26 Spielermodus." },
  es: { title: "Modo Jugador", sub: "Selecciona o crea una carrera de jugador", create: "Nueva Carrera", empty: "Aún no hay carreras creadas", createFirst: "Crear primera carrera", deleteConfirm: "¿Eliminar carrera?", desc: "Registra tus partidos, evolución y logros en el modo jugador de EA FC 26." },
};

function CareerAvatar({ career }: { career: PlayerCareer }) {
  if (career.photo) {
    const src = career.photo.startsWith("http") || career.photo.startsWith("data:") || career.photo.startsWith("blob:") ? career.photo : `/api/storage${career.photo}`;
    return (
      <div style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0, overflow: "hidden", border: `1.5px solid rgba(${G_RGB},0.35)`, background: `url(${src}) center/cover` }} />
    );
  }
  if (career.position) {
    const c = posColor(career.position);
    return (
      <div style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0, background: c + "18", border: `1.5px solid ${c}44`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: c, fontWeight: 900, fontSize: 12, letterSpacing: "0.03em" }}>{career.position}</span>
      </div>
    );
  }
  return (
    <div style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.18)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>⚽</div>
  );
}

export function PlayerCareerSelection({ onSelectCareer, onBack, authUser, allClubs, autoCreate }: Props) {
  const [lang, setLang] = useLang();
  const [careers, setCareers] = useState<PlayerCareer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(!!autoCreate);
  const [deleting, setDeleting] = useState<number | null>(null);

  const t = LABELS[lang] ?? LABELS.pt;

  const fetchCareers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ careers: PlayerCareer[] }>("/player/careers");
      setCareers(data.careers);
    } catch { setCareers([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void fetchCareers(); }, [fetchCareers]);

  const handleDelete = async (id: number) => {
    if (!confirm(t.deleteConfirm)) return;
    setDeleting(id);
    try {
      await apiFetch(`/player/careers/${id}`, { method: "DELETE" });
      setCareers((prev) => prev.filter((c) => c.id !== id));
    } catch { /* ignore */ }
    finally { setDeleting(null); }
  };

  return (
    <div style={{ height: "100%", background: BG, display: "flex", flexDirection: "column", overflow: "hidden" }}>

      {/* Header */}
      <div style={{ position: "relative", overflow: "hidden", borderBottom: "1px solid rgba(255,255,255,0.07)", flexShrink: 0, paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.12, backgroundImage: `radial-gradient(circle at 15% 50%, ${G} 0%, transparent 55%), radial-gradient(circle at 85% 50%, rgba(${G_RGB},0.4) 0%, transparent 55%)` }} />
        <div style={{ position: "relative", zIndex: 1, padding: "16px 20px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <button
              onClick={onBack}
              style={{ width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.45)", fontSize: 13, flexShrink: 0 }}
            >
              ←
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G, marginBottom: 3 }}>🎮 {t.title}</p>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11 }}>{t.sub}</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <div style={{ padding: "1px 4px", borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                <LangToggle lang={lang} setLang={setLang} />
              </div>
              <button
                onClick={() => setShowCreate(true)}
                style={{ padding: "8px 14px", borderRadius: 9, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.22)`, color: G, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
              >
                + {t.create}
              </button>
            </div>
          </div>
          {authUser && (
            <p style={{ color: "rgba(255,255,255,0.18)", fontSize: 9, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              {authUser.name}
            </p>
          )}
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 16px 32px", paddingBottom: "max(32px, env(safe-area-inset-bottom, 0px))", WebkitOverflowScrolling: "touch" as const }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", paddingTop: 48 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
          </div>
        ) : careers.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 48, textAlign: "center" }}>
            <div style={{ position: "relative", marginBottom: 20 }}>
              <div style={{ width: 72, height: 72, borderRadius: 22, background: `rgba(${G_RGB},0.07)`, border: `1px solid rgba(${G_RGB},0.14)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32 }}>
                ⚽
              </div>
              <div style={{ position: "absolute", inset: -4, borderRadius: 26, border: `1px solid rgba(${G_RGB},0.1)` }} />
            </div>
            <p style={{ color: "white", fontWeight: 900, fontSize: 18, marginBottom: 8 }}>{t.empty}</p>
            <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 12, lineHeight: 1.6, maxWidth: 260, marginBottom: 24 }}>{t.desc}</p>
            <button
              onClick={() => setShowCreate(true)}
              style={{ padding: "13px 32px", borderRadius: 12, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", boxShadow: `0 4px 20px rgba(${G_RGB},0.3)` }}
            >
              {t.createFirst}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {careers.map((c) => {
              // Age relative to the in-game season, not the real-world year.
              const sy0 = parseInt((c.currentSeason ?? "").slice(0, 4), 10);
              const refY = isFinite(sy0) && sy0 > 1900 ? sy0 : new Date().getFullYear();
              const age = c.birthYear ? refY - c.birthYear : null;
              const meta = [c.position, countryNameFromStored(c.nationality, lang), age ? `${age}y` : null].filter(Boolean).join(" · ");
              return (
                <div
                  key={c.id}
                  onClick={() => onSelectCareer(c.id)}
                  style={{ padding: "14px 16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", gap: 12, cursor: "pointer", transition: "border-color 0.15s, background 0.15s" }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.05)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(255,255,255,0.12)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.03)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(255,255,255,0.07)"; }}
                >
                  <CareerAvatar career={c} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontWeight: 700, fontSize: 15, lineHeight: 1 }}>{c.playerName}</p>
                    {meta && <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 11, marginTop: 4 }}>{meta}</p>}
                  </div>
                  {/* Club badge */}
                  {c.clubLogo && (
                    <img src={proxyImageUrl(c.clubLogo)} alt={c.clubName} title={c.clubName}
                      style={{ width: 24, height: 24, objectFit: "contain", flexShrink: 0, opacity: 0.9 }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  )}
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.2)" strokeWidth={2} style={{ flexShrink: 0 }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <button
                    onClick={(e) => { e.stopPropagation(); void handleDelete(c.id); }}
                    disabled={deleting === c.id}
                    style={{ width: 28, height: 28, borderRadius: 7, background: "rgba(239,68,68,0.07)", border: "1px solid rgba(239,68,68,0.15)", color: "rgba(239,68,68,0.55)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 14 }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(239,68,68,0.14)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(239,68,68,0.07)"; }}
                  >
                    {deleting === c.id ? "…" : "×"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCreate && (
        <PlayerCareerCreateModal
          allClubs={allClubs}
          lang={lang}
          onClose={() => setShowCreate(false)}
          onCreated={(career) => { setCareers((prev) => [...prev, career]); setShowCreate(false); onSelectCareer(career.id); }}
        />
      )}
    </div>
  );
}
