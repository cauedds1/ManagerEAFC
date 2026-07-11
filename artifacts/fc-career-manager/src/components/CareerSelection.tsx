import { useState, useEffect, useMemo } from "react";
import { Career } from "@/types/career";
import type { PlayerCareer } from "@/types/player";
import { proxyImageUrl } from "@/lib/proxyImage";
import { deleteCareer } from "@/lib/careerStorage";
import { getClubColors, ClubColors } from "@/lib/clubColors";
import { APIFOOTBALL_TO_FC26_NAME } from "@/lib/footballApiMap";
import { hexToRgb, SYSTEM_COLORS } from "@/lib/themeManager";
import { getUserPlan, getPlanLimits, getPlanLabel, type Plan } from "@/lib/userPlan";
import { UpgradePrompt } from "@/components/UpgradePrompt";
import { useLang } from "@/hooks/useLang";
import { CAREER_SEL } from "@/lib/i18n";
import { LangToggle } from "@/components/LangToggle";
import { getAllCareersAgg, recomputeCareerAgg } from "@/lib/careerAggregateStats";
import { getSeasons } from "@/lib/seasonStorage";
import { getMatches } from "@/lib/matchStorage";
import { getPreviewPosts } from "@/lib/community";
import type { CommunityPost, ReactionType } from "@/types/community";
import { REACTION_EMOJI } from "@/types/community";
import { WhatsNewModal, hasUnseenWhatsNew } from "@/components/WhatsNewModal";
import { playerModeLocked, PLAYER_MODE_SOON_LABEL } from "@/lib/playerModeGate";

interface CareerSelectionProps {
  careers: Career[];
  onSelectCareer: (career: Career, initialTab?: "comunidade") => void;
  onCreateNew: () => void;
  onCareersChange: (careers: Career[]) => void;
  onLogout?: () => void;
  onUpgrade?: () => void;
  onCreatePlayerCareer?: () => void;
  userPlan?: Plan;
  /** Player-mode careers, shown side by side with the manager ones. */
  playerCareers?: PlayerCareer[];
  onSelectPlayerCareer?: (id: number) => void;
  onDeletePlayerCareer?: (id: number) => void;
}

// "Nova carreira" first asks which mode the career is for. Kept local (not in
// lib/i18n) to match the inline lang handling of the Player Mode button below.
const MODE_CHOICE = {
  pt: { title: "Qual carreira você quer criar?", manager: "Treinador", managerDesc: "Gerencie um clube: elenco, táticas, transferências e diretoria.", player: "Jogador", playerDesc: "Viva a carreira de um atleta: partidas, evolução, contratos e mídia.", cancel: "Cancelar" },
  en: { title: "Which career do you want to create?", manager: "Manager", managerDesc: "Run a club: squad, tactics, transfers and the board.", player: "Player", playerDesc: "Live an athlete's career: matches, growth, contracts and media.", cancel: "Cancel" },
  de: { title: "Welche Karriere möchtest du erstellen?", manager: "Trainer", managerDesc: "Führe einen Verein: Kader, Taktik, Transfers und Vorstand.", player: "Spieler", playerDesc: "Erlebe die Karriere eines Profis: Spiele, Entwicklung, Verträge und Medien.", cancel: "Abbrechen" },
  es: { title: "¿Qué carrera quieres crear?", manager: "Entrenador", managerDesc: "Dirige un club: plantilla, tácticas, fichajes y directiva.", player: "Jugador", playerDesc: "Vive la carrera de un atleta: partidos, evolución, contratos y medios.", cancel: "Cancelar" },
} as const;

function ModeChoiceModal({ lang, playerLocked, managerLocked, onManager, onPlayer, onClose }: {
  lang: "pt" | "en" | "de" | "es"; playerLocked: boolean; managerLocked?: boolean; onManager: () => void; onPlayer: () => void; onClose: () => void;
}) {
  const m = MODE_CHOICE[lang] ?? MODE_CHOICE.pt;
  const soon = PLAYER_MODE_SOON_LABEL[lang] ?? PLAYER_MODE_SOON_LABEL.pt;
  const limitLabel = lang === "en" ? "Limit reached" : lang === "de" ? "Limit erreicht" : lang === "es" ? "Límite alcanzado" : "Limite atingido";
  const card = (emoji: string, title: string, desc: string, onClick: () => void, locked = false, lockLabel = soon) => (
    <button
      onClick={locked ? undefined : onClick}
      disabled={locked}
      style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", padding: "16px 16px", borderRadius: 16, textAlign: "left", cursor: locked ? "default" : "pointer", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.09)", transition: "border-color 0.15s, background 0.15s", opacity: locked ? 0.55 : 1 }}
      onMouseEnter={locked ? undefined : (e) => { (e.currentTarget as HTMLElement).style.background = `rgba(${G_RGB},0.07)`; (e.currentTarget as HTMLElement).style.borderColor = `rgba(${G_RGB},0.4)`; }}
      onMouseLeave={locked ? undefined : (e) => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.03)"; (e.currentTarget as HTMLElement).style.borderColor = "rgba(255,255,255,0.09)"; }}
    >
      <div style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.18)`, filter: locked ? "grayscale(0.6)" : undefined }}>{emoji}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ color: "white", fontWeight: 800, fontSize: 15, marginBottom: 3 }}>{title}</p>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11.5, lineHeight: 1.5 }}>{desc}</p>
      </div>
      {locked ? (
        <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 999, fontSize: 10, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", background: "rgba(251,191,36,0.12)", border: "1px solid rgba(251,191,36,0.3)", color: "#fbbf24" }}>🔒 {lockLabel}</span>
      ) : (
        <span style={{ color: G, fontSize: 18, flexShrink: 0 }}>→</span>
      )}
    </button>
  );
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 18, background: "rgba(0,0,0,0.78)", backdropFilter: "blur(12px)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(14,16,14,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "22px 20px" }}>
        <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16, textAlign: "center" }}>{m.title}</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {card("🧑‍💼", m.manager, m.managerDesc, onManager, !!managerLocked, limitLabel)}
          {card("🎮", m.player, m.playerDesc, onPlayer, playerLocked)}
        </div>
        <button onClick={onClose} style={{ width: "100%", marginTop: 14, padding: "10px 0", borderRadius: 10, background: "transparent", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>{m.cancel}</button>
      </div>
    </div>
  );
}

const G = "#00e676";
const G_RGB = "0,230,118";
const BG = "#0b0d0b";
const BG_SIDE = "#0d0f0d";
const DIV = "rgba(255,255,255,0.06)";

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function resolveCareerColors(clubName: string, savedPrimary?: string, savedSecondary?: string) {
  if (savedPrimary && savedSecondary) {
    const [r, g, b] = hexToRgb(savedPrimary);
    return { primary: savedPrimary, rgb: `${r},${g},${b}`, gradient: `linear-gradient(135deg, ${savedPrimary}, ${savedSecondary})` };
  }
  let colors: ClubColors | null = getClubColors(clubName);
  if (!colors) { const fc26 = APIFOOTBALL_TO_FC26_NAME[clubName]; if (fc26) colors = getClubColors(fc26); }
  if (!colors) colors = SYSTEM_COLORS;
  const [r, g, b] = hexToRgb(colors.primary);
  return { primary: colors.primary, rgb: `${r},${g},${b}`, gradient: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary})` };
}

function ClubLogoLg({ logo, name, rgb }: { logo: string; name: string; rgb: string }) {
  const [err, setErr] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <div style={{ width: 52, height: 52, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: `rgba(${rgb},0.1)`, border: `1.5px solid rgba(${rgb},0.2)`, boxShadow: `0 0 18px rgba(${rgb},0.12)` }}>
      {logo && !err ? (
        <img src={proxyImageUrl(logo)} alt={name}
          style={{ width: 36, height: 36, objectFit: "contain", opacity: loaded ? 1 : 0, transition: "opacity 0.3s" }}
          onLoad={() => setLoaded(true)} onError={() => setErr(true)} />
      ) : (
        <span style={{ fontSize: 13, fontWeight: 900, color: `rgba(${rgb},0.7)` }}>{name.slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
}

function CoachAvatar({ career, rgb }: { career: Career; rgb: string }) {
  const [err, setErr] = useState(false);
  const photo = career.coach.photo;
  const initials = career.coach.name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div style={{ width: 26, height: 26, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: `1.5px solid rgba(${rgb},0.25)` }}>
      {photo && !err ? (
        <img src={photo} alt={career.coach.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setErr(true)} />
      ) : (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 900, color: "rgba(255,255,255,0.5)", background: `rgba(${rgb},0.1)` }}>{initials}</div>
      )}
    </div>
  );
}

function ClubLogoSmall({ logo, name }: { logo: string; name: string }) {
  const [err, setErr] = useState(false);
  if (logo && !err) {
    return <img src={proxyImageUrl(logo)} alt={name} style={{ width: "100%", height: "100%", objectFit: "contain", padding: 2 }} onError={() => setErr(true)} />;
  }
  return <span style={{ fontSize: 9, fontWeight: 900, color: "rgba(255,255,255,0.5)" }}>{name.slice(0, 2).toUpperCase()}</span>;
}

function ClubMosaicRow({ careers, onSelectCareer, label }: {
  careers: Career[];
  onSelectCareer: (c: Career) => void;
  label: string;
}) {
  const max = 8;
  const shown = careers.slice(0, max);
  const rest = careers.length - max;
  return (
    <div>
      <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", color: "rgba(255,255,255,0.2)", marginBottom: 8 }}>{label}</p>
      <div style={{ display: "flex", alignItems: "center" }}>
        {shown.map((career, i) => (
          <button key={career.id} onClick={() => onSelectCareer(career)} title={career.clubName}
            style={{
              position: "relative", width: 30, height: 30, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              marginLeft: i === 0 ? 0 : -8, zIndex: shown.length - i,
              border: `2px solid ${BG_SIDE}`, background: "rgba(255,255,255,0.06)",
              cursor: "pointer", transition: "transform 0.15s",
            }}
            onMouseEnter={e => (e.currentTarget as HTMLElement).style.transform = "scale(1.18)"}
            onMouseLeave={e => (e.currentTarget as HTMLElement).style.transform = "scale(1)"}
          >
            <ClubLogoSmall logo={career.clubLogo} name={career.clubName} />
          </button>
        ))}
        {rest > 0 && (
          <div style={{
            width: 30, height: 30, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
            marginLeft: -8, background: "rgba(255,255,255,0.06)", border: `2px solid ${BG_SIDE}`,
            fontSize: 9, fontWeight: 900, color: "rgba(255,255,255,0.4)"
          }}>+{rest}</div>
        )}
      </div>
    </div>
  );
}

function PlanBadge({ plan, label, upgradeLabel, onUpgrade }: { plan: Plan; label: string; upgradeLabel: string; onUpgrade?: () => void }) {
  const isUltra = plan === "ultra";
  const isPro = plan === "pro";
  const canUpgrade = !isUltra && onUpgrade;
  const bg = isUltra ? "rgba(245,158,11,0.08)" : isPro ? "rgba(0,230,118,0.08)" : "rgba(255,255,255,0.04)";
  const border = isUltra ? "1px solid rgba(245,158,11,0.22)" : isPro ? "1px solid rgba(0,230,118,0.22)" : "1px solid rgba(255,255,255,0.07)";
  const color = isUltra ? "#f59e0b" : isPro ? G : "rgba(255,255,255,0.35)";

  const icon = isUltra ? (
    <svg width="11" height="11" fill="currentColor" viewBox="0 0 20 20">
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.957c.3.921-.755 1.688-1.54 1.118L10 15.347l-3.95 2.878c-.784.57-1.838-.197-1.539-1.118l1.287-3.957a1 1 0 00-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69L9.05 2.927z" />
    </svg>
  ) : isPro ? (
    <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
  ) : (
    <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  );

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 11px", borderRadius: 10, background: bg, border }}>
      <span style={{ color }}>{icon}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 5, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.25)" }}>{label}</span>
        <span style={{ fontSize: 11, fontWeight: 900, color }}>{getPlanLabel(plan)}</span>
      </div>
      {isUltra && <span style={{ fontSize: 9, fontWeight: 700, color: "rgba(245,158,11,0.6)", letterSpacing: "0.05em" }}>PREMIUM</span>}
      {canUpgrade && (
        <button onClick={onUpgrade} style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.45)", background: "none", border: "none", cursor: "pointer", flexShrink: 0, padding: "8px 6px" }}>
          {upgradeLabel}
        </button>
      )}
    </div>
  );
}

function DeleteConfirmModal({ career, t, onConfirm, onCancel }: {
  career: Career;
  t: typeof CAREER_SEL["pt"];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cc = useMemo(() => resolveCareerColors(career.clubName, career.clubPrimary, career.clubSecondary), [career.clubName, career.clubPrimary, career.clubSecondary]);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
      onClick={onCancel}>
      <div style={{ width: "100%", maxWidth: 360, borderRadius: 20, padding: 24, display: "flex", flexDirection: "column", gap: 16, background: "rgba(13,15,13,0.98)", border: `1px solid rgba(${cc.rgb},0.2)`, boxShadow: "0 24px 64px rgba(0,0,0,0.6)" }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.2)" }}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="#f87171" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </div>
          <div>
            <p style={{ color: "white", fontWeight: 900, fontSize: 14 }}>{t.confirmDeleteTitle}</p>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.clubName}</p>
          </div>
        </div>
        <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 1.6 }}>{t.confirmDeleteBody}</p>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <button onClick={onCancel}
            style={{ flex: 1, padding: "10px 0", borderRadius: 12, fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}>
            {t.confirmDeleteCancel}
          </button>
          <button onClick={onConfirm}
            style={{ flex: 1, padding: "10px 0", borderRadius: 12, fontSize: 14, fontWeight: 700, color: "#f87171", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.25)", cursor: "pointer" }}>
            {t.confirmDeleteBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

function CareerCard({ career, onSelect, onRequestDelete, index, t, lang, mobileMode }: {
  career: Career;
  onSelect: () => void;
  onRequestDelete: () => void;
  index: number;
  t: typeof CAREER_SEL["pt"];
  lang: string;
  mobileMode?: boolean;
}) {
  const managerTag = lang === "es" ? "Entrenador" : lang === "de" ? "Trainer" : lang === "en" ? "Manager" : "Treinador";
  const cc = useMemo(() => resolveCareerColors(career.clubName, career.clubPrimary, career.clubSecondary), [career.clubName, career.clubPrimary, career.clubSecondary]);
  const [hov, setHov] = useState(false);

  return (
    <div style={{ position: "relative", animationDelay: `${Math.min(index * 60, 300)}ms`, animationFillMode: "both" }} className="animate-slide-up group">
      <button
        onClick={onSelect}
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        style={{
          width: "100%", textAlign: "left", borderRadius: 14, overflow: "hidden",
          background: hov ? `rgba(${cc.rgb},0.09)` : `rgba(${cc.rgb},0.05)`,
          border: `1px solid ${hov ? `rgba(${cc.rgb},0.3)` : `rgba(${cc.rgb},0.12)`}`,
          boxShadow: hov ? `0 8px 28px rgba(${cc.rgb},0.16)` : `0 2px 12px rgba(0,0,0,0.2)`,
          transition: "all 0.2s", cursor: "pointer",
        }}
      >
        {/* Gradient stripe */}
        <div style={{ height: 3, background: cc.gradient }} />

        {/* Body */}
        <div style={{ padding: "14px 14px 10px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 10 }}>
            <ClubLogoLg logo={career.clubLogo} name={career.clubName} rgb={cc.rgb} />
            <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
              <h3 style={{ color: "white", fontWeight: 900, fontSize: 14, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.clubName}</h3>
              <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.clubLeague}</p>
              {career.clubCountry && <p style={{ color: "rgba(255,255,255,0.22)", fontSize: 10, marginTop: 2 }}>{career.clubCountry}</p>}
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginTop: 4, fontSize: 9, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", padding: "2px 7px", borderRadius: 6, background: "rgba(0,230,118,0.12)", border: "1px solid rgba(0,230,118,0.25)", color: "#00e676" }}>👔 {managerTag}</span>
            </div>
            <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 7px", borderRadius: 7, flexShrink: 0, marginTop: 2, background: `rgba(${cc.rgb},0.12)`, color: cc.primary }}>
              {career.season}
            </span>
          </div>

          <div style={{ height: 1, background: `rgba(${cc.rgb},0.08)`, marginBottom: 10 }} />

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CoachAvatar career={career} rgb={cc.rgb} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 12 }}>{career.coach.nationalityFlag}</span>
                <p style={{ color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.coach.name}</p>
              </div>
              <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 9, marginTop: 2 }}>{career.coach.nationality} · {career.coach.age} {t.coachAge}</p>
            </div>
            <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, flexShrink: 0 }}>{formatDate(career.createdAt)}</p>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: "9px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid rgba(${cc.rgb},0.08)` }}>
          <span style={{ color: hov ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.22)", fontSize: 11, transition: "color 0.2s" }}>{t.continueCareer}</span>
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke={hov ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.2)"} strokeWidth={2} style={{ transition: "all 0.2s", transform: hov ? "translateX(2px)" : "none" }}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </button>

      {/* Delete btn */}
      <button
        onClick={e => { e.stopPropagation(); onRequestDelete(); }}
        title={t.deleteCareer}
        className={`absolute top-3 right-3 rounded-md flex items-center justify-center hover:!bg-red-500/15 transition-all duration-200 ${mobileMode ? "w-7 h-7 opacity-40 hover:opacity-100" : "w-6 h-6 opacity-0 group-hover:opacity-100"}`}
        style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.3)" }}
      >
        <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

// Player-career avatar (photo → position badge → ⚽), mirrors CoachAvatar.
function PlayerFace({ photo, name, rgb }: { photo?: string; name: string; rgb: string }) {
  const [err, setErr] = useState(false);
  const src = photo ? (/^(https?:|data:|blob:)/.test(photo) ? photo : `/api/storage${photo}`) : "";
  const initials = name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div style={{ width: 26, height: 26, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: `1.5px solid rgba(${rgb},0.25)` }}>
      {src && !err ? (
        <img src={src} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setErr(true)} />
      ) : (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 900, color: "rgba(255,255,255,0.5)", background: `rgba(${rgb},0.1)` }}>{initials || "⚽"}</div>
      )}
    </div>
  );
}

// A PLAYER career card — same shape as the manager CareerCard (club leads,
// person at the bottom), but the person is the athlete instead of the coach.
function PlayerCareerCard({ career, onSelect, onRequestDelete, index, t, lang, mobileMode }: {
  career: PlayerCareer;
  onSelect: () => void;
  onRequestDelete: () => void;
  index: number;
  t: typeof CAREER_SEL["pt"];
  lang: string;
  mobileMode?: boolean;
}) {
  const cc = useMemo(() => resolveCareerColors(career.clubName ?? "", undefined, undefined), [career.clubName]);
  const [hov, setHov] = useState(false);
  // Age relative to the IN-GAME season (2029/30 → 2029), not the real year.
  const seasonYear0 = parseInt((career.currentSeason ?? "").slice(0, 4), 10);
  const refYear = isFinite(seasonYear0) && seasonYear0 > 1900 ? seasonYear0 : new Date().getFullYear();
  const age = career.birthYear ? refYear - career.birthYear : null;
  const playerTag = lang === "es" ? "Jugador" : lang === "de" ? "Spieler" : lang === "en" ? "Player" : "Jogador";

  return (
    <div style={{ position: "relative", animationDelay: `${Math.min(index * 60, 300)}ms`, animationFillMode: "both" }} className="animate-slide-up group">
      <button
        onClick={onSelect}
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        style={{
          width: "100%", textAlign: "left", borderRadius: 14, overflow: "hidden",
          background: hov ? `rgba(${cc.rgb},0.09)` : `rgba(${cc.rgb},0.05)`,
          border: `1px solid ${hov ? `rgba(${cc.rgb},0.3)` : `rgba(${cc.rgb},0.12)`}`,
          boxShadow: hov ? `0 8px 28px rgba(${cc.rgb},0.16)` : `0 2px 12px rgba(0,0,0,0.2)`,
          transition: "all 0.2s", cursor: "pointer",
        }}
      >
        <div style={{ height: 3, background: cc.gradient }} />
        <div style={{ padding: "14px 14px 10px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 10 }}>
            <ClubLogoLg logo={career.clubLogo ?? ""} name={career.clubName ?? "?"} rgb={cc.rgb} />
            <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
              <h3 style={{ color: "white", fontWeight: 900, fontSize: 14, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.clubName || "—"}</h3>
              <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.clubLeague || ""}</p>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginTop: 4, fontSize: 9, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", padding: "2px 7px", borderRadius: 6, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.25)", color: "#38bdf8" }}>🎮 {playerTag}</span>
            </div>
            {career.currentSeason && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 7px", borderRadius: 7, flexShrink: 0, marginTop: 2, background: `rgba(${cc.rgb},0.12)`, color: cc.primary }}>
                {career.currentSeason}
              </span>
            )}
          </div>

          <div style={{ height: 1, background: `rgba(${cc.rgb},0.08)`, marginBottom: 10 }} />

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <PlayerFace photo={career.photo} name={career.playerName} rgb={cc.rgb} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ color: "rgba(255,255,255,0.75)", fontWeight: 700, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career.playerName}</p>
              <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 9, marginTop: 2 }}>{[career.position, career.nationality, age ? `${age} ${t.coachAge}` : null].filter(Boolean).join(" · ")}</p>
            </div>
            <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, flexShrink: 0 }}>{formatDate(career.createdAt)}</p>
          </div>
        </div>

        <div style={{ padding: "9px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid rgba(${cc.rgb},0.08)` }}>
          <span style={{ color: hov ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.22)", fontSize: 11, transition: "color 0.2s" }}>{t.continueCareer}</span>
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke={hov ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.2)"} strokeWidth={2} style={{ transition: "all 0.2s", transform: hov ? "translateX(2px)" : "none" }}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </button>

      <button
        onClick={(e) => { e.stopPropagation(); onRequestDelete(); }}
        title={t.deleteCareer}
        className={`absolute top-3 right-3 rounded-md flex items-center justify-center hover:!bg-red-500/15 transition-all duration-200 ${mobileMode ? "w-7 h-7 opacity-40 hover:opacity-100" : "w-6 h-6 opacity-0 group-hover:opacity-100"}`}
        style={{ background: "transparent", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.3)" }}
      >
        <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function NewCareerCard({ onClick, index, label }: { onClick: () => void; index: number; label: string }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        width: "100%", borderRadius: 14, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10,
        padding: "28px 16px", minHeight: 140,
        background: hov ? "rgba(0,230,118,0.05)" : "rgba(255,255,255,0.02)",
        border: `1.5px dashed ${hov ? "rgba(0,230,118,0.4)" : "rgba(255,255,255,0.1)"}`,
        cursor: "pointer", transition: "all 0.2s",
        animationDelay: `${Math.min(index * 60, 300)}ms`, animationFillMode: "both",
      }}
      className="animate-slide-up"
    >
      <div style={{
        width: 38, height: 38, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center",
        background: hov ? "rgba(0,230,118,0.12)" : "rgba(255,255,255,0.04)",
        border: `1px solid ${hov ? "rgba(0,230,118,0.25)" : "rgba(255,255,255,0.08)"}`,
        transition: "all 0.2s", transform: hov ? "scale(1.1)" : "scale(1)",
      }}>
        <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke={hov ? G : "rgba(255,255,255,0.3)"} strokeWidth={2.5} style={{ transition: "stroke 0.2s" }}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
        </svg>
      </div>
      <p style={{ color: hov ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.28)", fontSize: 13, fontWeight: 600, transition: "color 0.2s" }}>{label}</p>
    </button>
  );
}

function CommunityPreviewPanel({ lang, onAccess }: { lang: "pt" | "en" | "de" | "es"; onAccess: () => void }) {
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  useEffect(() => { getPreviewPosts().then((p) => setPosts(p ?? [])).catch(() => setPosts([])); }, []);

  const ct = lang === "en"
    ? { title: "Community", live: "LIVE", sub: "What other coaches are sharing right now", access: "Open Community", empty: "Be the first to share something with the community." }
    : lang === "de"
    ? { title: "Community", live: "LIVE", sub: "Was andere Trainer gerade teilen", access: "Community öffnen", empty: "Sei der Erste, der etwas mit der Community teilt." }
    : lang === "es"
    ? { title: "Comunidad", live: "EN VIVO", sub: "Lo que otros entrenadores comparten ahora", access: "Abrir Comunidad", empty: "Sé el primero en compartir algo con la comunidad." }
    : { title: "Comunidade", live: "AO VIVO", sub: "O que outros treinadores compartilham agora", access: "Acessar Comunidade", empty: "Seja o primeiro a compartilhar algo." };

  return (
    <div style={{ borderRadius: 14, padding: "20px 22px", marginTop: 20, background: "rgba(0,230,118,0.04)", border: "1px solid rgba(0,230,118,0.11)" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
            <span className="animate-pulse" style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: G, boxShadow: `0 0 7px ${G}` }} />
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: G }}>{ct.live}</span>
          </div>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 17, lineHeight: 1.2 }}>{ct.title}</h3>
          <p style={{ color: "rgba(255,255,255,0.38)", fontSize: 12, marginTop: 3 }}>{ct.sub}</p>
        </div>
        <button onClick={onAccess}
          style={{ display: "flex", alignItems: "center", gap: 7, padding: "9px 16px", borderRadius: 10, fontWeight: 700, fontSize: 12, background: G, color: BG, border: "none", cursor: "pointer", flexShrink: 0, boxShadow: "0 4px 14px rgba(0,230,118,0.25)", transition: "all 0.2s" }}
          onMouseEnter={e => (e.currentTarget as HTMLElement).style.transform = "scale(1.03)"}
          onMouseLeave={e => (e.currentTarget as HTMLElement).style.transform = "scale(1)"}
        >
          <span>{ct.access}</span>
          <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
          </svg>
        </button>
      </div>

      {/* Posts */}
      {posts === null ? (
        <div style={{ color: "rgba(255,255,255,0.28)", fontSize: 12, padding: "12px 0" }}>…</div>
      ) : posts.length === 0 ? (
        <div style={{ color: "rgba(255,255,255,0.38)", fontSize: 13, padding: "12px 0" }}>{ct.empty}</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
          {posts.slice(0, 6).map((p) => {
            const accent = p.clubPrimary ?? G;
            const clubLogoUrl = p.clubLogo || (p.clubId > 0 ? `/api/proxy/image?url=${encodeURIComponent(`https://media.api-sports.io/football/teams/${p.clubId}.png`)}` : "");
            const avatarUrl = p.coachPhoto || clubLogoUrl;
            const isCoachPhoto = !!p.coachPhoto;
            const totalReactions = Object.values(p.reactions ?? {}).reduce((a, b) => a + b, 0);
            const topReaction = Object.entries(p.reactions ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] as ReactionType | undefined;
            return (
              <button key={p.id} onClick={onAccess}
                style={{
                  textAlign: "left", borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 7,
                  background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)",
                  borderLeft: `3px solid ${accent}`, cursor: "pointer", transition: "background 0.15s",
                }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.04)"}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.025)"}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  {avatarUrl && <img src={avatarUrl} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: isCoachPhoto ? "cover" : "contain", background: "rgba(255,255,255,0.04)", flexShrink: 0 }} />}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ color: "white", fontWeight: 700, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.coachName || "—"}</div>
                    <div style={{ color: "rgba(255,255,255,0.38)", fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{p.username ?? "anon"} · {p.clubName}</div>
                  </div>
                </div>
                {p.content.title && (
                  <div className="line-clamp-2" style={{ color: "rgba(255,255,255,0.88)", fontSize: 11, fontWeight: 600, lineHeight: 1.4 }}>{String(p.content.title)}</div>
                )}
                {p.content.content && (
                  <div className="line-clamp-2" style={{ color: "rgba(255,255,255,0.5)", fontSize: 10, lineHeight: 1.5 }}>{String(p.content.content)}</div>
                )}
                {(totalReactions > 0 || p.commentsCount > 0) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 10, color: "rgba(255,255,255,0.38)", marginTop: "auto", paddingTop: 5, borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                    {totalReactions > 0 && <span>{topReaction ? REACTION_EMOJI[topReaction] : "👍"} {totalReactions}</span>}
                    {p.commentsCount > 0 && <span>💬 {p.commentsCount}</span>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CareerSelection({ careers, onSelectCareer, onCreateNew, onCareersChange, onLogout, onUpgrade, onCreatePlayerCareer, userPlan, playerCareers = [], onSelectPlayerCareer, onDeletePlayerCareer }: CareerSelectionProps) {
  const [lang, setLang] = useLang();
  const t = CAREER_SEL[lang];

  // "Nova carreira" opens the mode chooser (player × manager) when the player
  // flow is available; otherwise it goes straight to the manager wizard.
  const [showModeChoice, setShowModeChoice] = useState(false);
  const handleNewCareer = () => {
    if (onCreatePlayerCareer) setShowModeChoice(true);
    else onCreateNew();
  };
  const playerLocked = playerModeLocked();

  const resolvedPlan = userPlan ?? getUserPlan();
  const planLimits = getPlanLimits(resolvedPlan);
  const atCareerLimit = isFinite(planLimits.maxCareers) && careers.length >= planLimits.maxCareers;

  // At the MANAGER plan limit only the manager option locks — the player quota
  // is separate (enforced server-side), so creating a player career stays open.
  const modeChoiceModal = showModeChoice && (
    <ModeChoiceModal
      lang={lang}
      playerLocked={playerLocked}
      managerLocked={atCareerLimit}
      onManager={() => { setShowModeChoice(false); onCreateNew(); }}
      onPlayer={() => { setShowModeChoice(false); onCreatePlayerCareer?.(); }}
      onClose={() => setShowModeChoice(false)}
    />
  );
  const [localCareers, setLocalCareers] = useState(careers);
  const [localPlayerCareers, setLocalPlayerCareers] = useState(playerCareers);
  const [seasonCount, setSeasonCount] = useState<number | null>(null);
  const [pendingDeleteCareer, setPendingDeleteCareer] = useState<Career | null>(null);
  const [patchOpen, setPatchOpen] = useState(false);
  const [hasNew] = useState(() => hasUnseenWhatsNew());

  useEffect(() => { setLocalCareers(careers); }, [careers]);
  useEffect(() => { setLocalPlayerCareers(playerCareers); }, [playerCareers]);

  // Styled confirm (same visual as the manager DeleteConfirmModal beside it) —
  // a native confirm() next to a themed modal read as broken UI.
  const [pendingDeletePlayerId, setPendingDeletePlayerId] = useState<number | null>(null);
  const handleDeletePlayer = (id: number) => setPendingDeletePlayerId(id);
  const confirmDeletePlayer = () => {
    const id = pendingDeletePlayerId;
    setPendingDeletePlayerId(null);
    if (id == null) return;
    setLocalPlayerCareers((prev) => prev.filter((p) => p.id !== id));
    onDeletePlayerCareer?.(id);
  };

  const pendingDeletePlayer = pendingDeletePlayerId != null ? localPlayerCareers.find((p) => p.id === pendingDeletePlayerId) ?? null : null;
  const playerDeleteModal = pendingDeletePlayer && (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }} onClick={() => setPendingDeletePlayerId(null)}>
      <div style={{ width: "100%", maxWidth: 360, borderRadius: 20, padding: 24, display: "flex", flexDirection: "column", gap: 16, background: "rgba(13,15,13,0.98)", border: "1px solid rgba(96,165,250,0.2)", boxShadow: "0 24px 64px rgba(0,0,0,0.6)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.2)" }}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="#f87171" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <p style={{ color: "white", fontWeight: 900, fontSize: 14 }}>{t.confirmDeleteTitle}</p>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>🎮 {pendingDeletePlayer.playerName}</p>
          </div>
        </div>
        <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 1.6 }}>{t.confirmDeleteBody}</p>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <button onClick={() => setPendingDeletePlayerId(null)} style={{ flex: 1, padding: "10px 0", borderRadius: 12, fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}>{t.confirmDeleteCancel}</button>
          <button onClick={confirmDeletePlayer} style={{ flex: 1, padding: "10px 0", borderRadius: 12, fontSize: 14, fontWeight: 700, color: "#f87171", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.25)", cursor: "pointer" }}>{t.confirmDeleteBtn}</button>
        </div>
      </div>
    </div>
  );

  // Player cards rendered after the manager ones in both layouts.
  const renderPlayerCards = (mobile: boolean) => localPlayerCareers.map((pc, i) => (
    <PlayerCareerCard
      key={`pc-${pc.id}`}
      career={pc}
      index={localCareers.length + i}
      t={t}
      lang={lang}
      mobileMode={mobile}
      onSelect={() => onSelectPlayerCareer?.(pc.id)}
      onRequestDelete={() => handleDeletePlayer(pc.id)}
    />
  ));
  const hasAnyCareer = localCareers.length > 0 || localPlayerCareers.length > 0;

  const handleConfirmDelete = () => {
    if (!pendingDeleteCareer) return;
    const id = pendingDeleteCareer.id;
    setPendingDeleteCareer(null);
    deleteCareer(id);
    const updated = localCareers.filter((c) => c.id !== id);
    setLocalCareers(updated);
    onCareersChange(updated);
  };

  const hasCareer = localCareers.length > 0;
  const leagueCount = [...new Set(localCareers.map(c => c.clubLeague))].length;
  const careerLabel = localCareers.length === 1 ? t.statCareer : t.statCareers;
  const leagueLabel = leagueCount === 1 ? t.statLeague : t.statLeagues;

  const [aggVersion, setAggVersion] = useState(0);
  const totalAgg = useMemo(() => getAllCareersAgg(localCareers.map(c => c.id)), [localCareers, aggVersion]);

  // Recompute aggregate stats from real match data (fixes zeros after backend sync)
  useEffect(() => {
    if (localCareers.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const career of localCareers) {
        if (cancelled) break;
        const seasons = await getSeasons(career.id);
        const allMatches: { myScore: number; opponentScore: number }[] = [];
        for (const season of seasons) {
          const matches = getMatches(season.id);
          for (const m of matches) {
            allMatches.push({ myScore: m.myScore, opponentScore: m.opponentScore });
          }
        }
        recomputeCareerAgg(career.id, allMatches);
      }
      if (!cancelled) setAggVersion(v => v + 1);
    })();
    return () => { cancelled = true; };
  }, [localCareers]);

  useEffect(() => {
    if (localCareers.length === 0) { setSeasonCount(0); return; }
    setSeasonCount(null);
    let cancelled = false;
    Promise.all(localCareers.map(c => getSeasons(c.id))).then(results => {
      if (!cancelled) setSeasonCount(results.reduce((sum, ss) => sum + ss.length, 0));
    });
    return () => { cancelled = true; };
  }, [localCareers]);

  const trajStats = [
    { value: totalAgg.matches, label: t.statMatches, color: "rgba(255,255,255,0.7)" },
    { value: totalAgg.wins,    label: t.statWins,    color: "#34d399" },
    { value: totalAgg.draws,   label: t.statDraws,   color: "rgba(148,163,184,0.8)" },
    { value: totalAgg.losses,  label: t.statLosses,  color: "#f87171" },
    { value: totalAgg.goals,   label: t.statGoals,   color: "#fbbf24" },
    { value: seasonCount ?? 0, label: t.statSeasons, color: G },
  ];

  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener("resize", handler);
    return () => { window.removeEventListener("resize", handler); };
  }, []);

  /* ─────────────────────────────────────────────────────────────────
     MOBILE layout — slim header + stats above careers + sticky CTA
  ───────────────────────────────────────────────────────────────── */
  if (isMobile) return (
    <>
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: BG, overflow: "hidden" }}>

      {/* ── Slim single-row header ── */}
      <div style={{ background: BG_SIDE, padding: "10px 16px", paddingTop: "max(10px, env(safe-area-inset-top))", flexShrink: 0, borderBottom: `1px solid ${DIV}` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G }}>FC CAREER HUB</p>
            <p style={{ fontSize: 7, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(255,255,255,0.18)" }}>EA FC 26 · Career Mode</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <LangToggle lang={lang} setLang={setLang} />
            {/* Patch notes button */}
            <button
              onClick={() => setPatchOpen(true)}
              aria-label="Patch notes"
              style={{ position: "relative", width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.45)", flexShrink: 0 }}
            >
              <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
              </svg>
              {hasNew && (
                <span style={{ position: "absolute", top: 5, right: 5, width: 7, height: 7, borderRadius: "50%", background: "#00e676", border: "1.5px solid rgba(10,10,18,0.9)" }} />
              )}
            </button>
            {onLogout && (
              <button onClick={onLogout} aria-label={t.logout}
                style={{ width: 32, height: 32, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.3)" }}>
                <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15M12 9l3 3m0 0-3 3m3-3H2.25" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Scrollable content ── */}
      <div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none" as const }}>

        {!hasAnyCareer ? (
          /* ── Empty state ── */
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100%", gap: 20, textAlign: "center", padding: "32px 24px 24px" }}>
            <div style={{ width: 64, height: 64, borderRadius: 20, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.18)" }} className="animate-float">
              <svg width="30" height="30" fill="none" viewBox="0 0 24 24" stroke={G} strokeWidth={1.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c-.317-.159-.69-.159-1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
              </svg>
            </div>
            <div>
              <h1 style={{ color: "white", fontWeight: 900, fontSize: 24, marginBottom: 8, lineHeight: 1.2 }}>{t.startJourney}</h1>
              <p style={{ color: "rgba(255,255,255,0.38)", fontSize: 13, lineHeight: 1.6 }}>{t.descEmpty}</p>
            </div>
            <PlanBadge plan={resolvedPlan} label={t.planBadgeLabel} upgradeLabel={t.planUpgradeLink} onUpgrade={onUpgrade} />
            <button onClick={handleNewCareer}
              style={{ background: G, color: BG, borderRadius: 14, padding: "14px 40px", fontWeight: 700, fontSize: 15, border: "none", cursor: "pointer", boxShadow: "0 4px 22px rgba(0,230,118,0.3)" }}>
              {t.createFirst}
            </button>
          </div>
        ) : (
          <>
            {/* ── Hero: title + counts + plan ── */}
            <div style={{ padding: "20px 16px 0" }}>
              <h1 style={{ fontSize: 28, fontWeight: 900, color: "white", lineHeight: 1.1, marginBottom: 5 }}>
                {t.headingExisting}
              </h1>
              {localCareers.length > 0 && (
                <p style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginBottom: 12 }}>
                  {localCareers.length} {careerLabel} · {leagueCount} {leagueLabel}
                </p>
              )}
              <PlanBadge plan={resolvedPlan} label={t.planBadgeLabel} upgradeLabel={t.planUpgradeLink} onUpgrade={onUpgrade} />
            </div>

            {/* ── Trajectory stats strip (manager data — hidden for player-only) ── */}
            {localCareers.length > 0 && (
              <div style={{ padding: "14px 16px 0" }}>
                <p style={{ fontSize: 8, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(255,255,255,0.2)", marginBottom: 8 }}>{t.sectionTrajectory}</p>
                <div style={{ display: "flex", gap: 7, overflowX: "auto", scrollbarWidth: "none" as const, paddingBottom: 4 }}>
                  {trajStats.map(s => (
                    <div key={s.label} style={{
                      display: "flex", flexDirection: "column" as const, alignItems: "center",
                      padding: "9px 14px", borderRadius: 10,
                      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)",
                      flexShrink: 0,
                    }}>
                      <span style={{ fontSize: 18, fontWeight: 900, color: s.color, lineHeight: 1 }}>{s.value}</span>
                      <span style={{ fontSize: 9, color: "rgba(255,255,255,0.28)", marginTop: 4, whiteSpace: "nowrap" as const }}>{s.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Career cards (manager + player) ── */}
            <div style={{ padding: "14px 16px 0", display: "flex", flexDirection: "column" as const, gap: 10 }}>
              {localCareers.map((career, i) => (
                <CareerCard key={career.id} career={career} onSelect={() => onSelectCareer(career)} onRequestDelete={() => setPendingDeleteCareer(career)} index={i} t={t} lang={lang} mobileMode />
              ))}
              {renderPlayerCards(true)}
            </div>

            {/* ── Community panel ── */}
            {localCareers.length > 0 && (
              <div style={{ padding: "16px 16px 24px" }}>
                <CommunityPreviewPanel lang={lang} onAccess={() => onSelectCareer(localCareers[0], "comunidade")} />
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Sticky bottom CTA ── */}
      {/* Gated on hasAnyCareer (player-only accounts must still be able to
          create); at the MANAGER plan limit the button stays — the chooser
          gates only the manager option (player careers have their own quota). */}
      {hasAnyCareer && (
        <div style={{ flexShrink: 0, padding: "10px 16px 20px", paddingBottom: "max(20px, env(safe-area-inset-bottom))", background: BG_SIDE, borderTop: `1px solid ${DIV}`, display: "flex", flexDirection: "column", gap: 8 }}>
          {atCareerLimit && (
            <UpgradePrompt
              currentPlan={resolvedPlan}
              requiredPlan={resolvedPlan === "free" ? "pro" : "ultra"}
              featureName={`${t.newCareer} (${careers.length}/${planLimits.maxCareers})`}
              description={t.upgradeAtLimit.replace("{plan}", getPlanLabel(resolvedPlan))}
              compact
            />
          )}
          <button onClick={handleNewCareer}
            style={{
              width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              padding: "13px 0", borderRadius: 12, fontWeight: 700, fontSize: 14,
              color: BG, background: G, border: "none", cursor: "pointer",
              boxShadow: "0 4px 16px rgba(0,230,118,0.28)",
            }}>
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            {t.newCareer}
          </button>
        </div>
      )}

    </div>

    {pendingDeleteCareer && (
      <DeleteConfirmModal career={pendingDeleteCareer} t={t} onConfirm={handleConfirmDelete} onCancel={() => setPendingDeleteCareer(null)} />
    )}
    {playerDeleteModal}
    {modeChoiceModal}
    <WhatsNewModal open={patchOpen} onClose={() => setPatchOpen(false)} />
    </>
  );

  /* ─────────────────────────────────────────────────────────────────
     DESKTOP layout — unchanged
  ───────────────────────────────────────────────────────────────── */
  return (
    <>
    <div className="h-full flex flex-col sm:flex-row overflow-hidden" style={{ background: BG }}>

      {/* ── SIDEBAR ── */}
      <div className="career-sidebar w-full sm:w-64 xl:w-72 flex-shrink-0 flex flex-col" style={{ background: BG_SIDE, position: "relative" }}>

        {/* Scrollable area */}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ scrollbarWidth: "none", padding: "22px 18px", display: "flex", flexDirection: "column", gap: 18 }}>

          {/* Brand + controls row */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <div>
              <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G, marginBottom: 3 }}>FC CAREER HUB</p>
              <p style={{ fontSize: 9, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.2)" }}>EA FC 26 · Career Mode</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
              <LangToggle lang={lang} setLang={setLang} />
              {/* Patch notes button */}
              <button
                onClick={() => setPatchOpen(true)}
                aria-label="Patch notes"
                className="transition-colors duration-150"
                style={{ position: "relative", width: 30, height: 30, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.45)", flexShrink: 0 }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,0.75)"}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,0.45)"}
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                </svg>
                {hasNew && (
                  <span style={{ position: "absolute", top: 4, right: 4, width: 6, height: 6, borderRadius: "50%", background: "#00e676", border: "1.5px solid rgba(10,10,18,0.9)" }} />
                )}
              </button>
              {onLogout && (
                <button onClick={onLogout} aria-label={t.logout}
                  className="transition-colors duration-150"
                  style={{ width: 30, height: 30, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.3)" }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,0.6)"}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = "rgba(255,255,255,0.3)"}
                >
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 9V5.25A2.25 2.25 0 0 1 10.5 3h6a2.25 2.25 0 0 1 2.25 2.25v13.5A2.25 2.25 0 0 1 16.5 21h-6a2.25 2.25 0 0 1-2.25-2.25V15M12 9l3 3m0 0-3 3m3-3H2.25" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {/* Heading */}
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 900, color: "white", lineHeight: 1.2 }}>
              {hasAnyCareer ? t.headingExisting : t.headingNew}
            </h1>
            {!hasAnyCareer && (
              <p style={{ fontSize: 11, color: "rgba(255,255,255,0.28)", marginTop: 6, lineHeight: 1.55 }}>{t.descNew}</p>
            )}
          </div>

          {/* Plan Badge */}
          <PlanBadge plan={resolvedPlan} label={t.planBadgeLabel} upgradeLabel={t.planUpgradeLink} onUpgrade={onUpgrade} />

          {/* Divider */}
          <div style={{ height: 1, background: DIV }} />

          {/* Career stats */}
          {hasCareer && (
            <>
              {/* Counts */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <p style={{ fontSize: 28, fontWeight: 900, color: "white", lineHeight: 1 }}>{localCareers.length}</p>
                  <p style={{ fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.1em", color: "rgba(255,255,255,0.28)", marginTop: 4 }}>{careerLabel}</p>
                </div>
                <div>
                  <p style={{ fontSize: 28, fontWeight: 900, color: "white", lineHeight: 1 }}>{leagueCount}</p>
                  <p style={{ fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.1em", color: "rgba(255,255,255,0.28)", marginTop: 4 }}>{leagueLabel}</p>
                </div>
              </div>

              {/* Divider */}
              <div style={{ height: 1, background: DIV }} />

              {/* Trajectory */}
              <div>
                <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", color: "rgba(255,255,255,0.2)", marginBottom: 10 }}>{t.sectionTrajectory}</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 5 }}>
                  {trajStats.map(s => (
                    <div key={s.label} style={{ padding: "7px 6px", borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                      <p style={{ fontSize: 15, fontWeight: 900, color: s.color, lineHeight: 1 }}>{s.value}</p>
                      <p style={{ fontSize: 8, color: "rgba(255,255,255,0.22)", marginTop: 3, lineHeight: 1.2 }}>{s.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Club Mosaic */}
              <div style={{ height: 1, background: DIV }} />
              <ClubMosaicRow careers={localCareers} onSelectCareer={onSelectCareer} label={t.clubsLabel} />
            </>
          )}
        </div>

        {/* Bottom: New Career button (kept at the manager limit — the chooser
            gates only the manager option; player careers have their own quota) */}
        <div style={{ padding: "14px 18px", flexShrink: 0, borderTop: `1px solid ${DIV}`, display: "flex", flexDirection: "column", gap: 8 }}>
          {atCareerLimit && (
            <UpgradePrompt
              currentPlan={resolvedPlan}
              requiredPlan={resolvedPlan === "free" ? "pro" : "ultra"}
              featureName={`${t.newCareer} (${careers.length}/${planLimits.maxCareers})`}
              description={t.upgradeAtLimit.replace("{plan}", getPlanLabel(resolvedPlan))}
              compact
            />
          )}
          {(
            <button onClick={handleNewCareer}
              style={{
                width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                padding: "11px 0", borderRadius: 10, fontWeight: 700, fontSize: 13, color: BG,
                background: G, border: "none", cursor: "pointer",
                boxShadow: "0 4px 14px rgba(0,230,118,0.22)", transition: "all 0.2s",
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "#00ff88"; (e.currentTarget as HTMLElement).style.boxShadow = "0 6px 20px rgba(0,230,118,0.32)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = G; (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 14px rgba(0,230,118,0.22)"; }}
            >
              <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              {t.newCareer}
            </button>
          )}
        </div>
      </div>

      {/* ── MAIN CONTENT ── */}
      <div className="flex-1 min-w-0 overflow-y-auto" style={{ background: BG, padding: "22px 22px" }}>

        {!hasAnyCareer ? (
          /* ── Empty State ── */
          <div className="h-full flex flex-col items-center justify-center animate-fade-up relative overflow-hidden">
            {/* Pitch SVG */}
            <svg viewBox="0 0 600 400" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity: 0.04 }} preserveAspectRatio="xMidYMid slice">
              <rect x="30" y="20" width="540" height="360" rx="10" fill="none" stroke="white" strokeWidth="2" />
              <line x1="300" y1="20" x2="300" y2="380" stroke="white" strokeWidth="1.5" />
              <circle cx="300" cy="200" r="60" fill="none" stroke="white" strokeWidth="1.5" />
              <circle cx="300" cy="200" r="4" fill="white" />
              <rect x="30" y="140" width="90" height="120" rx="3" fill="none" stroke="white" strokeWidth="1.5" />
              <rect x="480" y="140" width="90" height="120" rx="3" fill="none" stroke="white" strokeWidth="1.5" />
            </svg>
            <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 360, height: 360, borderRadius: "50%", pointerEvents: "none", background: "radial-gradient(ellipse, rgba(0,230,118,0.07) 0%, transparent 70%)" }} />

            <div className="animate-float relative flex items-center justify-center mb-7" style={{ width: 76, height: 76, borderRadius: 22, background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.18)", boxShadow: "0 0 44px rgba(0,230,118,0.12)" }}>
              <div style={{ position: "absolute", inset: 7, borderRadius: 15, border: "1px solid rgba(0,230,118,0.1)" }} />
              <svg width="34" height="34" fill="none" viewBox="0 0 24 24" stroke={G} strokeWidth={1.2} style={{ position: "relative" }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c-.317-.159-.69-.159-1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
              </svg>
            </div>

            <div style={{ textAlign: "center", marginBottom: 24, position: "relative" }}>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: G, opacity: 0.85, marginBottom: 10 }}>{t.modeLabel}</p>
              <h3 style={{ color: "white", fontWeight: 900, fontSize: 22, marginBottom: 10, lineHeight: 1.3 }}>{t.startJourney}</h3>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, lineHeight: 1.6, maxWidth: 280, margin: "0 auto" }}>{t.descEmpty}</p>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 7, marginBottom: 26, maxWidth: 300, position: "relative" }}>
              {[
                { icon: "⚽", label: t.chip700 },
                { icon: "📊", label: t.chipStats },
                { icon: "🤖", label: t.chipAI },
                { icon: "🏆", label: t.chipLegacy },
              ].map((chip) => (
                <div key={chip.label} style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 18, fontSize: 11, fontWeight: 600, background: "rgba(0,230,118,0.07)", border: "1px solid rgba(0,230,118,0.15)", color: "rgba(255,255,255,0.45)" }}>
                  <span>{chip.icon}</span>
                  <span>{chip.label}</span>
                </div>
              ))}
            </div>

            <button onClick={handleNewCareer}
              style={{ display: "flex", alignItems: "center", gap: 9, padding: "13px 30px", borderRadius: 14, fontWeight: 700, fontSize: 13, color: BG, background: G, border: "none", cursor: "pointer", boxShadow: "0 4px 22px rgba(0,230,118,0.28)", transition: "all 0.3s", position: "relative" }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = "scale(1.04)"; (e.currentTarget as HTMLElement).style.boxShadow = "0 8px 36px rgba(0,230,118,0.38)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = "scale(1)"; (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 22px rgba(0,230,118,0.28)"; }}
            >
              <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              {t.createFirst}
            </button>
          </div>

        ) : (
          <>
            {/* Section header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(255,255,255,0.2)", marginBottom: 3 }}>
                  {lang === "pt" ? "CARREIRAS ATIVAS" : lang === "de" ? "AKTIVE KARRIEREN" : lang === "es" ? "CARRERAS ACTIVAS" : "ACTIVE CAREERS"}
                </p>
                <h2 style={{ fontSize: 18, fontWeight: 900, color: "white", lineHeight: 1 }}>{t.headingExisting}</h2>
              </div>
              {isFinite(planLimits.maxCareers) && (
                <div style={{ display: "flex", alignItems: "center", gap: 3, padding: "5px 11px", borderRadius: 8, background: "rgba(0,230,118,0.06)", border: "1px solid rgba(0,230,118,0.14)" }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: G }}>{localCareers.length}</span>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.25)" }}>/{planLimits.maxCareers}</span>
                </div>
              )}
            </div>

            {/* Career grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
              {localCareers.map((career, i) => (
                <CareerCard
                  key={career.id}
                  career={career}
                  onSelect={() => onSelectCareer(career)}
                  onRequestDelete={() => setPendingDeleteCareer(career)}
                  index={i}
                  t={t}
                  lang={lang}
                />
              ))}
              {renderPlayerCards(false)}
              <NewCareerCard onClick={handleNewCareer} index={localCareers.length + localPlayerCareers.length} label={t.newCareer} />
            </div>
          </>
        )}

        {/* Community panel — entering it opens a MANAGER dashboard tab, so it
            hides for player-only accounts (its CTA would open the club wizard) */}
        {hasCareer && (
          <CommunityPreviewPanel
            lang={lang}
            onAccess={() => onSelectCareer(localCareers[0], "comunidade")}
          />
        )}
      </div>
    </div>

    {playerDeleteModal}
    {pendingDeleteCareer && (
      <DeleteConfirmModal
        career={pendingDeleteCareer}
        t={t}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteCareer(null)}
      />
    )}
    {modeChoiceModal}
    <WhatsNewModal open={patchOpen} onClose={() => setPatchOpen(false)} />
    </>
  );
}
