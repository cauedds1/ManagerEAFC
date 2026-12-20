import { useState, useEffect, useCallback, useRef, lazy, Suspense, Component } from "react";
import { shareTokenFromPath, loadSharedCareer } from "@/lib/shareCareer";
import { SharedCareerFrame, SharedCareerLoading, SharedCareerUnavailable } from "@/components/SharedCareerFrame";
import type { ReactNode, ErrorInfo } from "react";
import { PWAUpdatePrompt } from "@/components/PWAUpdatePrompt";
import { PWAInstallBanner } from "@/components/PWAInstallBanner";
import { WhatsNewModal } from "@/components/WhatsNewModal";
import { ClubEntry } from "@/types/club";
import { Career, careerGame } from "@/types/career";
import { CareerGameProvider } from "@/hooks/useCareerGame";
import type { PlayerCareer } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { setAppPath, bootPathSegments, subscribePath, trackEvent, PLAYER_SLUG_TO_TAB, MANAGER_TAB_ALIAS } from "@/lib/routeSync";

const LandingPage = lazy(() => import("@/components/LandingPage").then(m => ({ default: m.LandingPage })));
const AuthPage = lazy(() => import("@/components/AuthPage").then(m => ({ default: m.AuthPage })));
const CareerSelection = lazy(() => import("@/components/CareerSelection").then(m => ({ default: m.CareerSelection })));
const CreateCareerWizard = lazy(() => import("@/components/CreateCareerWizard").then(m => ({ default: m.CreateCareerWizard })));
const Dashboard = lazy(() => import("@/components/Dashboard").then(m => ({ default: m.Dashboard })));
const WelcomeScreen = lazy(() => import("@/components/WelcomeScreen").then(m => ({ default: m.WelcomeScreen })));
const PlayerCareerSelection = lazy(() => import("@/components/PlayerCareerSelection").then(m => ({ default: m.PlayerCareerSelection })));
const PlayerDashboard = lazy(() => import("@/components/PlayerDashboard").then(m => ({ default: m.PlayerDashboard })));
import { applyTheme, resetTheme, extractColorsFromImage } from "@/lib/themeManager";
import { getClubColors } from "@/lib/clubColors";
import { APIFOOTBALL_TO_FC26_NAME } from "@/lib/footballApiMap";
import { fetchSquadFromBackend } from "@/lib/squadCache";
import {
  fetchBackendClubList,
  fetchMissingLeagues,
  getCachedClubList,
  getDbClubs,
  getDbClubsMeta,
  getCachedClubMeta,
  CACHE_KEY,
  clearClubCache,
  supplementWithStaticFallback,
  ApiRateLimitError,
} from "@/lib/clubListCache";
import { listCareers, saveCareer, migrateFromLegacy, updateCareerSeason, fetchCareersFromApi, AuthExpiredError, getEffectiveToken } from "@/lib/careerStorage";
import { sessionClear } from "@/lib/sessionStore";
import { PLAN_PROMOTION, DASHBOARD, type Lang, isLang } from "@/lib/i18n";
import { isChunkLoadError, tryChunkReload } from "@/lib/chunkReload";
import { playerModeLocked } from "@/lib/playerModeGate";
import { applyLangFromServer, syncLangToServer } from "@/hooks/useLang";

const AUTH_TOKEN_KEY = "fc_auth_token";
const AUTH_USER_KEY = "fc_auth_user";
const IMPERSONATION_USER_KEY = "fc_impersonation_user";
const API_BASE = "/api";

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const decoded = atob(padded);
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function ImpersonationBanner({ userName, onEnd, lang }: { userName: string; onEnd: () => void; lang: Lang }) {
  const tD = DASHBOARD[lang];
  return (
    <div
      className="fixed top-0 left-0 right-0 z-[200] flex items-center justify-between px-4 py-2 gap-3"
      style={{ background: "rgba(234,179,8,0.95)", backdropFilter: "blur(8px)", boxShadow: "0 2px 12px rgba(0,0,0,0.4)", paddingTop: "max(8px, env(safe-area-inset-top))" }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <svg className="w-4 h-4 flex-shrink-0 text-yellow-900" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        <span className="text-yellow-900 font-bold text-xs truncate">
          {tD.adminBannerTitle} <span className="underline">{userName}</span>
        </span>
      </div>
      <button
        onClick={onEnd}
        className="flex-shrink-0 px-3 py-1 rounded-lg text-xs font-bold transition-all hover:opacity-80"
        style={{ background: "rgba(0,0,0,0.2)", color: "#713f12" }}
      >
        {tD.adminBannerEnd}
      </button>
    </div>
  );
}

// ── Global Error Boundary ──────────────────────────────────────────────────────
// Without this, any uncaught render error unmounts the whole React tree → black screen.
// With it, the user sees the error message and a button to reload.

interface EBState { error: Error | null; reloading: boolean }
class AppErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { error: null, reloading: false };
  static getDerivedStateFromError(error: Error): Partial<EBState> { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[AppErrorBoundary] Uncaught render error:", error, info.componentStack);
    // A stale-deploy chunk failure isn't a code bug — the fix is a reload to
    // pick up the new build. Do it automatically (rate-limited) instead of
    // stranding the user on an error screen.
    if (isChunkLoadError(error) && tryChunkReload()) {
      this.setState({ reloading: true });
    }
  }
  render() {
    if (this.state.reloading) {
      return (
        <div className="h-full flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: "var(--club-primary, #00e676)", borderTopColor: "transparent" }} />
        </div>
      );
    }
    if (this.state.error) {
      const l = (localStorage.getItem("fc_lang") ?? "pt") as Lang;
      const tD = DASHBOARD[l];
      return (
        <div className="h-full flex flex-col items-center justify-center gap-4 px-6 text-center" style={{ background: "#0a0814" }}>
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: "rgba(248,113,113,0.15)", border: "1px solid rgba(248,113,113,0.3)" }}>
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="#f87171" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <div>
            <p className="text-white font-bold text-base mb-1">{tD.errBoundaryTitle}</p>
            <p className="text-white/40 text-xs font-mono leading-relaxed max-w-sm" style={{ wordBreak: "break-all" }}>
              {this.state.error.message}
            </p>
          </div>
          <button
            onClick={() => window.location.reload()}
            className="mt-2 px-5 py-2 rounded-xl text-sm font-bold text-white"
            style={{ background: "rgba(0,230,118,0.15)", border: "1px solid rgba(0,230,118,0.35)" }}
          >
            {tD.errBoundaryReload}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function DemoBanner({ lang, onSignup }: { lang: Lang; onSignup: () => void }) {
  const label = lang === "en"
    ? "Interactive Demo — Watford FC · Championship"
    : lang === "de"
    ? "Interaktive Demo — Watford FC · Championship"
    : lang === "es"
    ? "Demo Interactiva — Watford FC · Championship"
    : "Demo Interativa — Watford FC · Championship";
  const signupBtn = lang === "en" ? "Create free account" : lang === "de" ? "Kostenloses Konto erstellen" : lang === "es" ? "Crear cuenta gratis" : "Criar conta grátis";
  return (
    <div
      className="fixed top-0 left-0 right-0 z-[200] flex items-center justify-between px-4 py-2 gap-3"
      style={{ background: "rgba(16,185,129,0.95)", backdropFilter: "blur(8px)", boxShadow: "0 2px 12px rgba(0,0,0,0.4)", paddingTop: "max(8px, env(safe-area-inset-top))" }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "#065f46" }}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span className="font-bold text-xs truncate" style={{ color: "#065f46" }}>{label}</span>
      </div>
      <button
        onClick={onSignup}
        className="flex-shrink-0 px-3 py-1 rounded-lg text-xs font-bold transition-all hover:opacity-90"
        style={{ background: "#065f46", color: "#d1fae5" }}
      >
        {signupBtn}
      </button>
    </div>
  );
}

interface AuthUser {
  id: number;
  email: string;
  name: string;
  plan?: "free" | "pro" | "ultra";
  playerPlan?: string;
}

type AppView =
  | "init"
  | "landing"
  | "auth"
  | "loading-clubs"
  | "fetch-error"
  | "squad-loading"
  | "career-selection"
  | "create-wizard"
  | "dashboard"
  | "player-career-selection"
  | "player-dashboard";

type WizardMode = "new" | "change-club";

interface LoadingProgress {
  loaded: number;
  total: number;
  leagueName: string;
}

async function resolveTheme(club: {
  name: string;
  apiFootballId?: number;
  logo?: string;
  savedPrimary?: string;
  savedSecondary?: string;
}): Promise<{ primary: string; secondary: string }> {
  if (club.savedPrimary && club.savedSecondary) {
    const colors = { primary: club.savedPrimary, secondary: club.savedSecondary };
    applyTheme(colors);
    return colors;
  }

  const directColors = getClubColors(club.name);
  if (directColors) { applyTheme(directColors); return directColors; }

  const fc26Name = APIFOOTBALL_TO_FC26_NAME[club.name];
  if (fc26Name) {
    const mappedColors = getClubColors(fc26Name);
    if (mappedColors) { applyTheme(mappedColors); return mappedColors; }
  }

  const logoUrl =
    club.logo ??
    (club.apiFootballId
      ? `/api/proxy/image?url=${encodeURIComponent(`https://media.api-sports.io/football/teams/${club.apiFootballId}.png`)}`
      : null);

  if (logoUrl) {
    const extracted = await extractColorsFromImage(logoUrl);
    applyTheme(extracted);
    return extracted;
  }

  resetTheme();
  return { primary: "#00e676", secondary: "#00c853" };
}

function ClubListLoader({ progress, lang }: { progress: LoadingProgress; lang: Lang }) {
  const tD = DASHBOARD[lang];
  const pct = progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0;
  return (
    <div className="relative h-full flex flex-col items-center justify-center p-8">
      <div className="w-full max-w-sm text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-8 animate-float"
          style={{ background: "rgba(var(--club-primary-rgb),0.1)", border: "1px solid rgba(var(--club-primary-rgb),0.2)" }}>
          <svg className="w-8 h-8 animate-spin" style={{ color: "var(--club-primary)" }} fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
        <h2 className="text-white font-black text-xl mb-2">{tD.loadingClubs}</h2>
        <p className="text-white/40 text-sm mb-8 min-h-5 truncate">
          {progress.leagueName ? `${progress.leagueName}...` : tD.fetchingData}
        </p>
        <div className="mb-3">
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
            <div className="h-full rounded-full transition-all duration-500 ease-out"
              style={{ width: pct > 0 ? `${pct}%` : "100%", background: "var(--club-gradient)", animation: pct === 0 ? "pulse 1.5s ease-in-out infinite" : undefined }} />
          </div>
        </div>
        {pct > 0 && (
          <p className="text-white/25 text-xs tabular-nums">{progress.loaded} / {progress.total} {tD.leaguesUnit}</p>
        )}
      </div>
    </div>
  );
}

function FetchErrorScreen({ onRetry, lang }: { onRetry: () => void; lang: Lang }) {
  const tD = DASHBOARD[lang];
  return (
    <div className="relative h-full flex flex-col items-center justify-center p-8">
      <div className="w-full max-w-sm text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-8"
          style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)" }}>
          <svg className="w-8 h-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h2 className="text-white font-black text-xl mb-2">{tD.errLoadClubs}</h2>
        <p className="text-white/40 text-sm mb-8 leading-relaxed">{tD.errLoadClubsDesc}</p>
        <div className="flex flex-col gap-3">
          <button onClick={onRetry} className="w-full py-3 rounded-xl font-bold text-sm text-white transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
            style={{ background: "var(--club-gradient)", boxShadow: "0 4px 20px rgba(var(--club-primary-rgb),0.25)" }}>
            {tD.retryBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

const PROMO_CONFETTI_COLORS = ["#34d399","#6ee7b7","#a78bfa","#818cf8","#fbbf24","#fb923c","#f472b6","#60a5fa","#c084fc"];
const PROMO_CONFETTI_COUNT = 30;

function PlanPromotionModal({ plan, lang, onClose }: { plan: "pro" | "ultra"; lang: Lang; onClose: () => void }) {
  const t = PLAN_PROMOTION[lang];
  const body = plan === "ultra" ? t.bodyUltra : t.bodyPro;
  const planLabel = plan === "ultra" ? "Ultra" : "Pro";
  const planColor = plan === "ultra" ? "#c084fc" : "#60a5fa";
  const planBg = plan === "ultra" ? "rgba(168,85,247,0.15)" : "rgba(59,130,246,0.15)";

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)" }}
    >
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {Array.from({ length: PROMO_CONFETTI_COUNT }).map((_, i) => {
          const angle = (360 / PROMO_CONFETTI_COUNT) * i;
          const dist = 90 + (i % 3) * 40;
          const dx = Math.cos((angle * Math.PI) / 180) * dist;
          const dy = Math.sin((angle * Math.PI) / 180) * dist - 40;
          const color = PROMO_CONFETTI_COLORS[i % PROMO_CONFETTI_COLORS.length];
          const size = 5 + (i % 4);
          const delay = (i % 8) * 50;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: "50%",
                top: "44%",
                width: size,
                height: size,
                borderRadius: i % 2 === 0 ? "50%" : "2px",
                background: color,
                opacity: 0,
                animation: `promo-particle 1.3s ease-out ${delay}ms forwards`,
                ["--dx" as string]: `${dx}px`,
                ["--dy" as string]: `${dy}px`,
              }}
            />
          );
        })}
        <style>{`
          @keyframes promo-particle {
            0%   { transform: translate(-50%,-50%) translate(0,0) scale(1); opacity: 1; }
            75%  { opacity: 0.7; }
            100% { transform: translate(-50%,-50%) translate(var(--dx),var(--dy)) scale(0.2); opacity: 0; }
          }
        `}</style>
      </div>

      <div
        className="relative w-full max-w-sm rounded-3xl p-8 flex flex-col items-center gap-6 text-center"
        style={{
          background: "rgba(14,12,24,0.98)",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: `0 24px 80px rgba(0,0,0,0.7), 0 0 0 1px ${planColor}22`,
        }}
      >
        <div
          className="w-20 h-20 rounded-3xl flex items-center justify-center text-4xl"
          style={{ background: planBg, border: `1px solid ${planColor}55` }}
        >
          🏆
        </div>
        <div className="flex flex-col items-center gap-2">
          <span
            className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
            style={{ background: planBg, color: planColor }}
          >
            {planLabel}
          </span>
          <h2 className="text-white font-black text-xl">{t.title}</h2>
          <p className="text-white/60 text-sm leading-relaxed">{body}</p>
        </div>
        <button
          onClick={onClose}
          className="w-full py-3 rounded-2xl font-bold text-sm text-white transition-all hover:opacity-90 active:scale-[0.98]"
          style={{
            background: `linear-gradient(135deg, ${planColor}cc, ${planColor}77)`,
            boxShadow: `0 4px 20px ${planColor}44`,
          }}
        >
          {t.btn}
        </button>
      </div>
    </div>
  );
}

export default function App() {
  // Deep link captured once at boot: /manager/{aba} or /jogador/{aba} opens
  // straight on that tab after the usual career restore.
  const bootSegsRef = useRef<string[]>(bootPathSegments());
  // English aliases accepted inbound (/player/sponsors, /manager/transfers,
  // /jogador/national/...) — the emitted URL always normalizes to pt.
  const bootSeg0 = bootSegsRef.current[0];
  const bootIsNatSeg = (s?: string) => s === "selecao" || s === "national";
  const bootManagerTabRaw = bootSeg0 === "manager" && !bootIsNatSeg(bootSegsRef.current[1]) ? bootSegsRef.current[1] : undefined;
  const bootManagerTab = bootManagerTabRaw ? (MANAGER_TAB_ALIAS[bootManagerTabRaw] ?? bootManagerTabRaw) : undefined;
  const bootPlayerTab = (bootSeg0 === "jogador" || bootSeg0 === "player")
    ? PLAYER_SLUG_TO_TAB[bootIsNatSeg(bootSegsRef.current[1]) ? (bootSegsRef.current[2] ?? "") : (bootSegsRef.current[1] ?? "")]
    : undefined;
  const [view, setView] = useState<AppView>("init");
  // ?career=<id>: the desktop overlay opens the app already on the career the
  // user selected there, instead of on the career picker. Read once at boot and
  // spent on the first resolve, so it can never pull the user back into a
  // career after they deliberately left it for the picker.
  const bootCareerIdRef = useRef<string | null>(
    (() => { try { return new URLSearchParams(window.location.search).get("career"); } catch { return null; } })(),
  );
  // Set the moment careers arrive — a state value would not be visible yet to
  // the resolve that runs in the same tick.
  const loadedCareersRef = useRef<Career[]>([]);
  const enterCareerRef = useRef<(career: Career) => void>(() => {});
  // Browser/PWA back past the dashboard's first tab lands on /carreiras —
  // leave the dashboard the same way the in-app back button does. The ref is
  // (re)assigned every render further down, once the handlers exist.
  const appPopRef = useRef<(segs: string[]) => void>(() => {});
  useEffect(() => subscribePath((segs) => appPopRef.current(segs)), []);
  // (assigned below via effect once handlers exist)
  // URL mirror for top-level screens (dashboards set their own tab paths).
  useEffect(() => {
    const paths: Partial<Record<AppView, string>> = {
      landing: "/",
      auth: "/login",
      "career-selection": "/carreiras",
      "create-wizard": "/nova-carreira",
      "player-career-selection": "/carreiras",
    };
    const p = paths[view];
    if (p) setAppPath(p);
  }, [view]);
  const [careers, setCareers] = useState<Career[]>([]);
  const [allClubs, setAllClubs] = useState<ClubEntry[]>([]);
  const [activeCareer, setActiveCareer] = useState<Career | null>(null);
  const [wizardMode, setWizardMode] = useState<WizardMode>("new");
  const [progress, setProgress] = useState<LoadingProgress>({ loaded: 0, total: 0, leagueName: "" });
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authInitialPlan, setAuthInitialPlan] = useState<"free" | "pro" | "ultra">("free");
  const [authInitialScope, setAuthInitialScope] = useState<"manager" | "player" | "total">("manager");
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "signup">("login");
  const [authCheckoutDraft, setAuthCheckoutDraft] = useState<{ name: string; email: string; plan: "pro" | "ultra"; scope?: "manager" | "player" | "total" } | null>(null);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [checkoutConfirmed, setCheckoutConfirmed] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [impersonatedUserName, setImpersonatedUserName] = useState("");
  const [isDemo, setIsDemo] = useState(false);
  // Career opened through a public share link: fully read-only, no account.
  const [sharedView, setSharedView] = useState<"loading" | "ready" | "unavailable" | null>(
    () => (shareTokenFromPath() ? "loading" : null),
  );
  const [demoInitialTab, setDemoInitialTab] = useState<string | null>(null);
  const [planPromotion, setPlanPromotion] = useState<{ plan: "pro" | "ultra" } | null>(null);
  const [activePlayerCareerId, setActivePlayerCareerId] = useState<number | null>(null);
  // Player careers shown alongside manager ones in the unified selection screen.
  const [playerCareers, setPlayerCareers] = useState<PlayerCareer[]>([]);
  const refreshPlayerCareers = useCallback(async () => {
    try { const d = await playerApiFetch<{ careers: PlayerCareer[] }>("/player/careers"); setPlayerCareers(Array.isArray(d.careers) ? d.careers : []); }
    catch { /* not authed / no player careers */ }
  }, []);
  // "Nova carreira" → "Jogador" lands on the player career list with the
  // creation modal already open. One-shot: cleared on select/back.
  const [playerAutoCreate, setPlayerAutoCreate] = useState(false);
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const s = localStorage.getItem("fc_lang");
      if (isLang(s)) return s;
      if (navigator.language?.startsWith("de")) return "de";
      if (navigator.language?.startsWith("es")) return "es";
      return navigator.language?.startsWith("pt") ? "pt" : "en";
    } catch { return "pt"; }
  });
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem("fc_lang", l); } catch {}
    window.dispatchEvent(new StorageEvent("storage", { key: "fc_lang", newValue: l }));
    // Keep users.lang in sync — server-generated content (auto news) uses it.
    void syncLangToServer(l);
  }, []);

  useEffect(() => {
    resetTheme();
  }, []);

  const resolveViewAfterClubs = useCallback((_hasCareers: boolean) => {
    const wantedCareerId = bootCareerIdRef.current;
    if (wantedCareerId) {
      bootCareerIdRef.current = null;
      const wanted = loadedCareersRef.current.find((c) => String(c.id) === wantedCareerId);
      // An id that matches nothing (a deleted career, a stale setting) falls
      // through to the normal landing rather than to an empty screen.
      if (wanted) {
        enterCareerRef.current(wanted);
        return;
      }
    }

    // Restore Player Mode across reloads: entering Player Mode sets this flag,
    // so on refresh we must re-enter it instead of falling back to the manager
    // career selection. Skipped entirely while the mode is gated "coming soon"
    // (testers on the allowlist keep the restore).
    // Restore a player dashboard across reloads only when a specific player
    // career was open. Otherwise land on the unified career selection (which now
    // lists both manager and player careers).
    if (!playerModeLocked() && localStorage.getItem("fc_player_mode_enabled") === "1") {
      const storedCareer = localStorage.getItem("fc_player_active_career");
      const careerId = storedCareer ? parseInt(storedCareer, 10) : NaN;
      if (!isNaN(careerId)) {
        setActivePlayerCareerId(careerId);
        setView("player-dashboard");
        return;
      }
    }
    setView("career-selection");
  }, []);

  // Fire-and-forget: fetch clubs for any leagues missing from the current list.
  // Runs in background after clubs are loaded so the user isn't blocked.
  const scheduleMissingFetch = useCallback((loadedClubs: ClubEntry[]) => {
    fetchMissingLeagues(loadedClubs).then((merged) => {
      if (!merged || merged.length === 0) return;
      const supplemented = supplementWithStaticFallback(merged);
      setAllClubs(supplemented);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ clubs: supplemented, cachedAt: Date.now() })); } catch {}
    }).catch(() => {});
  }, []);

  const doFetchClubs = useCallback(
    (afterFetch: (clubs: ClubEntry[]) => void) => {
      setView("loading-clubs");
      setProgress({ loaded: 0, total: 0, leagueName: "" });

      getDbClubs()
        .then((dbClubs) => {
          if (dbClubs && dbClubs.length > 0) {
            const clubs = supplementWithStaticFallback(dbClubs);
            setAllClubs(clubs);
            try { localStorage.setItem(CACHE_KEY, JSON.stringify({ clubs, cachedAt: Date.now() })); } catch {}
            afterFetch(clubs);
            scheduleMissingFetch(clubs);
            return;
          }
          return fetchBackendClubList()
            .then((clubs) => {
              const supplemented = supplementWithStaticFallback(clubs);
              setAllClubs(supplemented);
              afterFetch(supplemented);
            })
            .catch((err: unknown) => {
              if (err instanceof ApiRateLimitError) { setView("fetch-error"); return; }
              const cached = getCachedClubList();
              if (cached && cached.length > 0) {
                const supplemented = supplementWithStaticFallback(cached);
                setAllClubs(supplemented);
                afterFetch(supplemented);
              } else {
                setView("fetch-error");
              }
            });
        })
        .catch(() => {
          fetchBackendClubList()
            .then((clubs) => { const s = supplementWithStaticFallback(clubs); setAllClubs(s); afterFetch(s); })
            .catch(() => { setView("fetch-error"); });
        });
    },
    []
  );

  const startFetching = useCallback((hasCareers: boolean) => {
    doFetchClubs(() => resolveViewAfterClubs(hasCareers));
  }, [doFetchClubs, resolveViewAfterClubs]);

  // "Começar grátis" → signup page
  const handleLandingStart = useCallback(() => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    setIsExiting(false);
    setAuthInitialPlan("free");
    setAuthInitialMode("signup");
    setView("auth");
  }, []);

  // "Entrar" → login page
  const handleLandingLogin = useCallback(() => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    setIsExiting(false);
    setAuthInitialPlan("free");
    setAuthInitialMode("login");
    setView("auth");
  }, []);

  const handleLandingStartWithPlan = useCallback((plan: "pro" | "ultra", scope: "manager" | "player" | "total" = "manager") => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    setIsExiting(false);
    setAuthInitialPlan(plan);
    setAuthInitialScope(scope);
    setAuthInitialMode("signup");
    setView("auth");
  }, []);

  const handleAuthBack = useCallback(() => {
    setIsExiting(true);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      setView("landing");
      requestAnimationFrame(() => requestAnimationFrame(() => setIsExiting(false)));
    }, 360);
  }, []);

  const WELCOME_KEY = (userId: number) => `fc_onboarded_${userId}`;

  const handleAuthSuccess = useCallback(async (token: string, user: AuthUser & { lang?: string }) => {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(IMPERSONATION_USER_KEY);
    setIsImpersonating(false);
    setImpersonatedUserName("");
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    if (user.lang) applyLangFromServer(user.lang);
    setAuthUser(user);
    const fetched = await fetchCareersFromApi();
    loadedCareersRef.current = fetched;
    setCareers(fetched);
    void refreshPlayerCareers();
    const hasCareers = fetched.length > 0;
    const isFirstTime = !localStorage.getItem(`fc_onboarded_${user.id}`);
    if (isFirstTime) setShowWelcome(true);
    const localCached = getCachedClubList();
    if (localCached && localCached.length > 0) {
      const supplemented = supplementWithStaticFallback(localCached);
      setAllClubs(supplemented);
      resolveViewAfterClubs(hasCareers);
      scheduleMissingFetch(supplemented);
      return;
    }
    doFetchClubs(() => resolveViewAfterClubs(hasCareers));
  }, [doFetchClubs, resolveViewAfterClubs, scheduleMissingFetch, refreshPlayerCareers]);

  const handleWelcomeDismiss = useCallback(() => {
    if (authUser) localStorage.setItem(WELCOME_KEY(authUser.id), "1");
    setShowWelcome(false);
  }, [authUser]);

  const handleLogout = useCallback(() => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    localStorage.removeItem("fc-career-manager-careers");
    localStorage.removeItem("fc-career-manager-synced-ids");
    localStorage.removeItem("fc_player_mode_enabled");
    localStorage.removeItem("fc_player_active_career");
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(IMPERSONATION_USER_KEY);
    sessionClear();
    setAuthUser(null);
    setActiveCareer(null);
    setCareers([]);
    setPlayerCareers([]);
    setIsImpersonating(false);
    setImpersonatedUserName("");
    resetTheme();
    setView("landing");
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("checkout") === "cancel") {
      trackEvent("checkout_cancel", {});
      window.history.replaceState({}, "", window.location.pathname);
      try {
        const raw = sessionStorage.getItem("fc_checkout_draft");
        if (raw) {
          const draft = JSON.parse(raw) as { name: string; email: string; plan: "pro" | "ultra"; scope?: "manager" | "player" | "total" };
          sessionStorage.removeItem("fc_checkout_draft");
          setAuthCheckoutDraft(draft);
          setAuthInitialPlan(draft.plan);
          // Restore the plan SCOPE too — otherwise a cancelled Player/Total
          // checkout retries as a MANAGER purchase.
          setAuthInitialScope(draft.scope ?? "manager");
          setView("auth");
        }
      } catch {}
      return;
    }

    if (params.get("checkout") !== "success") return;
    trackEvent("subscription_purchase", {});

    const sessionId = params.get("session_id");
    window.history.replaceState({}, "", window.location.pathname);
    const token = localStorage.getItem(AUTH_TOKEN_KEY);

    if (sessionId && !token) {
      // New user registration flow — exchange Stripe session for account
      setCheckoutPending(true);
      let attempts = 0;
      const MAX_ATTEMPTS = 12;

      const tryFromCheckout = async () => {
        if (attempts >= MAX_ATTEMPTS) {
          setCheckoutPending(false);
          return;
        }
        attempts++;
        try {
          const res = await fetch(`${API_BASE}/auth/from-checkout`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId }),
          });
          if (!res.ok) {
            setTimeout(tryFromCheckout, 3000);
            return;
          }
          const data = await res.json() as { token?: string; user?: AuthUser };
          if (data.token && data.user) {
            setCheckoutPending(false);
            setCheckoutConfirmed(true);
            setTimeout(() => setCheckoutConfirmed(false), 4000);
            await handleAuthSuccess(data.token, data.user);
          } else {
            setTimeout(tryFromCheckout, 3000);
          }
        } catch {
          setTimeout(tryFromCheckout, 3000);
        }
      };

      tryFromCheckout();
      return;
    }

    if (token) {
      // Existing user upgrade flow — poll for plan change
      setCheckoutPending(true);
      const start = Date.now();
      const TIMEOUT_MS = 120_000;
      const INTERVAL_MS = 3_000;

      const poll = setInterval(async () => {
        if (Date.now() - start > TIMEOUT_MS) {
          clearInterval(poll);
          setCheckoutPending(false);
          return;
        }
        try {
          const res = await fetch(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) return;
          const data = await res.json() as { user?: { plan?: string; playerPlan?: string } };
          // A purchase may set the MANAGER plan, the PLAYER plan, or both
          // (Total) — confirm as soon as either scope is paid.
          const paid = (data.user?.plan && data.user.plan !== "free") || (data.user?.playerPlan && data.user.playerPlan !== "free");
          if (data.user && paid) {
            clearInterval(poll);
            const stored = localStorage.getItem(AUTH_USER_KEY);
            if (stored) {
              try {
                const parsed = JSON.parse(stored) as AuthUser;
                const updated = { ...parsed, plan: (data.user.plan ?? parsed.plan) as AuthUser["plan"], playerPlan: data.user.playerPlan ?? parsed.playerPlan ?? "free" };
                localStorage.setItem(AUTH_USER_KEY, JSON.stringify(updated));
                setAuthUser(updated);
              } catch {}
            }
            setCheckoutPending(false);
            setCheckoutConfirmed(true);
            setTimeout(() => setCheckoutConfirmed(false), 4000);
          }
        } catch {}
      }, INTERVAL_MS);

      return () => clearInterval(poll);
    }
  }, [handleAuthSuccess]);

  const handleEndImpersonation = useCallback(() => {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(IMPERSONATION_USER_KEY);
    setIsImpersonating(false);
    setImpersonatedUserName("");
    try { window.close(); } catch {}
    setAuthUser(null);
    setActiveCareer(null);
    setCareers([]);
    setPlayerCareers([]);
    resetTheme();
    setView("landing");
  }, []);

  const handleEndDemo = useCallback(() => {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    setIsDemo(false);
    setDemoInitialTab(null);
    setAuthUser(null);
    setActiveCareer(null);
    setCareers([]);
    setPlayerCareers([]);
    resetTheme();
    setView("landing");
  }, []);

  useEffect(() => {
    migrateFromLegacy();

    // One-time guard: any career that already exists when the academy
    // feature ships should NOT be auto-seeded. Mark them so the BaseView
    // / future seeding helpers skip them.
    try {
      const flag = "fc-career-manager-base-existing-careers-marked";
      if (!localStorage.getItem(flag)) {
        import("@/lib/baseStorage").then(({ markCareerSeededWithoutSeeding }) => {
          for (const c of listCareers()) markCareerSeededWithoutSeeding(c.id);
          try { localStorage.setItem(flag, "1"); } catch {}
        }).catch(() => {});
      }
    } catch {}

    const shareToken = shareTokenFromPath();
    if (shareToken) {
      void loadSharedCareer(shareToken).then((shared) => {
        if (!shared) { setSharedView("unavailable"); return; }
        void resolveTheme({
          name: shared.career.clubName,
          apiFootballId: shared.career.clubId > 0 ? shared.career.clubId : undefined,
          logo: shared.career.clubLogo || undefined,
          savedPrimary: shared.career.clubPrimary,
          savedSecondary: shared.career.clubSecondary,
        });
        setActiveCareer(shared.career);
        setView("dashboard");
        setSharedView("ready");
      });
      return undefined; // a shared link never boots the owner's own session
    }

    const urlParams = new URLSearchParams(window.location.search);

    const demoParam = urlParams.get("demo");
    const demoTab = urlParams.get("tab");
    if (demoParam === "true") {
      window.history.replaceState({}, "", window.location.pathname);
      if (demoTab) setDemoInitialTab(demoTab);
      fetch(`${API_BASE}/auth/demo`)
        .then(r => r.ok ? r.json() as Promise<{ token: string; careerId: string; user: AuthUser }> : Promise.reject())
        .then(({ token, careerId, user }) => {
          sessionStorage.setItem(AUTH_TOKEN_KEY, token);
          setIsDemo(true);
          setAuthUser(user);
          fetchCareersFromApi().then((fetchedCareers) => {
            setCareers(fetchedCareers);
            void refreshPlayerCareers();
            // Auto-open the demo career directly (use careerId from auth, fallback to first)
            const demoCareer = fetchedCareers.find(c => c.id === careerId) ?? fetchedCareers[0];
            if (demoCareer) {
              enterCareer(demoCareer);
            } else {
              setView("career-selection");
            }
          }).catch(() => {
            setCareers([]);
            setView("career-selection");
          });
        })
        .catch(() => {
          // Don't fall back to landing — in an iframe it would re-trigger the demo loop.
          // Stay in init state briefly then surface a career-selection fallback.
          setCareers([]);
          setView("career-selection");
        });
      return;
    }

    const impersonationToken = urlParams.get("impersonation_token");
    if (impersonationToken) {
      window.history.replaceState({}, "", window.location.pathname);
      const payload = parseJwtPayload(impersonationToken);
      if (payload && typeof payload.id === "number" && payload.impersonated === true) {
        const impUser: AuthUser = {
          id: payload.id as number,
          email: typeof payload.email === "string" ? payload.email : "",
          name: typeof payload.name === "string" ? payload.name : "Usuário",
          plan: typeof payload.plan === "string" ? payload.plan as "free" | "pro" | "ultra" : "free",
        };
        sessionStorage.setItem(AUTH_TOKEN_KEY, impersonationToken);
        sessionStorage.setItem(IMPERSONATION_USER_KEY, JSON.stringify(impUser));
        setIsImpersonating(true);
        setImpersonatedUserName(impUser.name);
        setAuthUser(impUser);
        // Fetch the impersonated user's lang preference from server and apply it
        fetch(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${impersonationToken}` } })
          .then(r => r.ok ? r.json() as Promise<{ user?: { lang?: string } }> : null)
          .then(data => { if (data?.user?.lang) applyLangFromServer(data.user.lang); })
          .catch(() => {});
        fetchCareersFromApi().then((fetchedCareers) => {
          setCareers(fetchedCareers);
          void refreshPlayerCareers();
          const localCached = getCachedClubList();
          if (localCached && localCached.length > 0) {
            setAllClubs(supplementWithStaticFallback(localCached));
            resolveViewAfterClubs(fetchedCareers.length > 0);
            return;
          }
          startFetching(fetchedCareers.length > 0);
        }).catch(() => {
          setCareers([]);
          setView("career-selection");
        });
        return;
      }
    }

    const storedImpUser = sessionStorage.getItem(IMPERSONATION_USER_KEY);
    if (storedImpUser) {
      try {
        const impUser = JSON.parse(storedImpUser) as AuthUser;
        setIsImpersonating(true);
        setImpersonatedUserName(impUser.name);
        setAuthUser(impUser);
        // On session restore, also sync the impersonated user's lang from DB
        const impToken = sessionStorage.getItem(AUTH_TOKEN_KEY);
        if (impToken) {
          fetch(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${impToken}` } })
            .then(r => r.ok ? r.json() as Promise<{ user?: { lang?: string } }> : null)
            .then(data => { if (data?.user?.lang) applyLangFromServer(data.user.lang); })
            .catch(() => {});
        }
      } catch {}
    } else {
      const storedUser = localStorage.getItem(AUTH_USER_KEY);
      if (storedUser) {
        try { setAuthUser(JSON.parse(storedUser) as AuthUser); } catch {}
      }
      const syncToken = localStorage.getItem(AUTH_TOKEN_KEY);
      if (syncToken) {
        fetch(`${API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${syncToken}` } })
          .then(r => r.ok ? r.json() as Promise<{ user?: { plan?: string; lang?: string } }> : null)
          .then(data => {
            if (!data?.user) return;
            // Apply user's language preference from DB (overwrites browser default)
            if (data.user.lang) applyLangFromServer(data.user.lang);
            if (!data.user.plan) return;
            const serverPlan = data.user.plan as "free" | "pro" | "ultra";
            try {
              const raw = localStorage.getItem(AUTH_USER_KEY);
              if (!raw) return;
              const parsed = JSON.parse(raw) as AuthUser;
              const oldPlan = parsed.plan ?? "free";
              const rank: Record<string, number> = { free: 0, pro: 1, ultra: 2 };
              const isUpgrade = (rank[serverPlan] ?? 0) > (rank[oldPlan] ?? 0);
              if (serverPlan !== oldPlan) {
                const updated = { ...parsed, plan: serverPlan };
                localStorage.setItem(AUTH_USER_KEY, JSON.stringify(updated));
                setAuthUser(updated);
              }
              if (isUpgrade && (serverPlan === "pro" || serverPlan === "ultra")) {
                const seenKey = `fc_plan_promoted_${parsed.id ?? "anon"}_${serverPlan}`;
                if (!sessionStorage.getItem(seenKey)) {
                  sessionStorage.setItem(seenKey, "1");
                  setPlanPromotion({ plan: serverPlan });
                }
              }
            } catch {}
          })
          .catch(() => {});
      }
    }

    // On page reload, clear any lingering demo session so the user lands on the landing page
    const sessionToken = sessionStorage.getItem(AUTH_TOKEN_KEY);
    if (sessionToken && !sessionStorage.getItem(IMPERSONATION_USER_KEY)) {
      const demoPayload = parseJwtPayload(sessionToken);
      if (demoPayload?.demo === true) {
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
      }
    }

    const token = getEffectiveToken();
    if (!token) {
      const localCareers = listCareers();
      setCareers(localCareers);
      setView("landing");
      return;
    }

    fetchCareersFromApi().then((fetchedCareers) => {
      loadedCareersRef.current = fetchedCareers;
      setCareers(fetchedCareers);
      void refreshPlayerCareers();
      const hasCareers = fetchedCareers.length > 0;

      const localCached = getCachedClubMeta();
      if (localCached && localCached.clubs.length > 0) {
        setAllClubs(supplementWithStaticFallback(localCached.clubs));
        resolveViewAfterClubs(hasCareers);
        // Background: an admin/Settings refetch rewrites the SHARED DB list —
        // adopt it whenever it's newer than this device's cache (otherwise a
        // refetch would never reach devices that already hold a local cache),
        // then self-heal any leagues added to the catalog after that.
        getDbClubsMeta().then((dbData) => {
          if (dbData && dbData.cachedAt > localCached.cachedAt) {
            const clubs = supplementWithStaticFallback(dbData.clubs);
            setAllClubs(clubs);
            try { localStorage.setItem(CACHE_KEY, JSON.stringify({ clubs: dbData.clubs, cachedAt: dbData.cachedAt })); } catch {}
            scheduleMissingFetch(dbData.clubs);
          } else {
            scheduleMissingFetch(localCached.clubs);
          }
        }).catch(() => { scheduleMissingFetch(localCached.clubs); });
        return;
      }

      getDbClubs()
        .then((dbClubs) => {
          if (dbClubs && dbClubs.length > 0) {
            const clubs = supplementWithStaticFallback(dbClubs);
            setAllClubs(clubs);
            try {
              localStorage.setItem(CACHE_KEY, JSON.stringify({ clubs, cachedAt: Date.now() }));
            } catch {}
            resolveViewAfterClubs(hasCareers);
            scheduleMissingFetch(clubs);
            return;
          }
          startFetching(hasCareers);
        })
        .catch(() => {
          startFetching(hasCareers);
        });
    }).catch((err: unknown) => {
      if (err instanceof AuthExpiredError) {
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(IMPERSONATION_USER_KEY);
        setAuthUser(null);
        setPlayerCareers([]);
        setIsImpersonating(false);
        setImpersonatedUserName("");
      }
      const localCareers = listCareers();
      setCareers(localCareers);
      setView("landing");
    });
  }, [startFetching, resolveViewAfterClubs, refreshPlayerCareers]);

  const [pendingInitialTab, setPendingInitialTab] = useState<"comunidade" | undefined>(undefined);
  const enterCareer = useCallback(async (career: Career, initialTab?: "comunidade") => {
    // Cancel any in-flight exit animation — prevents opacity:0 black screen
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    setIsExiting(false);

    setPendingInitialTab(initialTab);
    setActiveCareer(career);
    // Show loading indicator immediately so the user gets feedback
    setView("squad-loading");
    try {
      const colors = await resolveTheme({
        name: career.clubName,
        apiFootballId: career.clubId > 0 ? career.clubId : undefined,
        logo: career.clubLogo || undefined,
        savedPrimary: career.clubPrimary,
        savedSecondary: career.clubSecondary,
      });
      if (!career.clubPrimary || !career.clubSecondary) {
        const updated = { ...career, clubPrimary: colors.primary, clubSecondary: colors.secondary, updatedAt: Date.now() };
        saveCareer(updated);
        setActiveCareer(updated);
        const latest = listCareers();
        setCareers(latest);
      }
    } catch (err) {
      console.error("[enterCareer] resolveTheme failed:", err);
    }
    setView("dashboard");
  }, []);

  useEffect(() => { enterCareerRef.current = (career) => { void enterCareer(career); }; }, [enterCareer]);

  const handleWizardComplete = useCallback(
    async (newCareer: Career) => {
      let careerToEnter = { ...newCareer };

      if (wizardMode === "change-club" && activeCareer) {
        careerToEnter = {
          ...activeCareer,
          clubId: newCareer.clubId,
          clubName: newCareer.clubName,
          clubLogo: newCareer.clubLogo,
          clubLeague: newCareer.clubLeague,
          clubCountry: newCareer.clubCountry,
          clubStadium: newCareer.clubStadium,
          clubFounded: newCareer.clubFounded,
          clubPrimary: newCareer.clubPrimary,
          clubSecondary: newCareer.clubSecondary,
          isCustomClub: newCareer.clubId === 0 ? true : undefined,
          updatedAt: Date.now(),
        };
      } else if (newCareer.clubId === 0) {
        careerToEnter = { ...newCareer, isCustomClub: true };
      }

      if (careerToEnter.clubId > 0) {
        setView("squad-loading");
        await fetchSquadFromBackend(careerToEnter.clubId).catch(() => {});
      }

      saveCareer(careerToEnter);
      const updatedCareers = listCareers();
      setCareers(updatedCareers);
      await enterCareer(careerToEnter);
    },
    [wizardMode, activeCareer, enterCareer]
  );

  const handleCreateNew = useCallback(() => {
    setWizardMode("new");
    setView("create-wizard");
  }, []);

  const handleGoToCareers = useCallback(() => {
    setActiveCareer(null);
    resetTheme();
    // localStorage can be empty/stale on this device (cleared storage, careers
    // created elsewhere) — it must never WIPE healthy state. Show the local
    // list only when it has data; the API refresh right after is the authority.
    const latest = listCareers();
    if (latest.length > 0) setCareers(latest);
    fetchCareersFromApi().then((fetched) => setCareers(fetched)).catch(() => {});
    void refreshPlayerCareers();
    setView("career-selection");
  }, [refreshPlayerCareers]);

  const handleChangeClub = useCallback(() => {
    setWizardMode("change-club");
    setView("create-wizard");
  }, []);

  // Keep the app-level back handler fresh: popping to /carreiras (or /login)
  // while a dashboard is open exits it exactly like the in-app back button.
  appPopRef.current = (segs) => {
    const seg0 = segs[0] ?? "";
    if (seg0 !== "carreiras" && seg0 !== "") return;
    if (view === "dashboard") {
      if (isDemo) return; // demo exit has its own flow — don't trigger it from history pops
      handleGoToCareers();
    } else if (view === "player-dashboard") {
      localStorage.removeItem("fc_player_active_career");
      localStorage.removeItem("fc_player_mode_enabled");
      setPlayerAutoCreate(false);
      void refreshPlayerCareers();
      setView("career-selection");
    }
  };

  // Open a player career straight from the unified selection screen (no separate
  // Player Mode entry). Persist the flags so a reload restores the dashboard.
  const handleSelectPlayerCareer = useCallback((id: number) => {
    localStorage.setItem("fc_player_mode_enabled", "1");
    localStorage.setItem("fc_player_active_career", String(id));
    setActivePlayerCareerId(id);
    setPlayerAutoCreate(false);
    setView("player-dashboard");
  }, []);

  const handleDeletePlayerCareer = useCallback((id: number) => {
    setPlayerCareers((prev) => prev.filter((c) => c.id !== id));
    void playerApiFetch(`/player/careers/${id}`, { method: "DELETE" })
      .catch(() => { alert("Não foi possível excluir a carreira. Tente novamente."); })
      .then(() => refreshPlayerCareers());
  }, [refreshPlayerCareers]);

  const handleSeasonChange = useCallback(
    (season: string) => {
      if (!activeCareer) return;
      updateCareerSeason(activeCareer.id, season);
      const updated = { ...activeCareer, season, updatedAt: Date.now() };
      setActiveCareer(updated);
      const latest = listCareers();
      setCareers(latest);
    },
    [activeCareer]
  );

  const handleReloadClubs = useCallback(() => {
    clearClubCache();
    setAllClubs([]);
    doFetchClubs(() => {
      if (activeCareer) {
        setView("dashboard");
      } else {
        setView("career-selection");
      }
    });
  }, [activeCareer, doFetchClubs]);

  const handleSyncData = useCallback(async () => {
    try {
      const fetched = await fetchCareersFromApi();
      setCareers(fetched);
      if (activeCareer) {
        const updated = fetched.find((c) => c.id === activeCareer.id);
        if (updated) setActiveCareer(updated);
      }
    } catch {}
  }, [activeCareer]);

  const handleCareersChange = useCallback((updated: Career[]) => {
    setCareers(updated);
  }, []);

  const renderView = () => {
    if (view === "init") {
      return (
        <div className="h-full flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: "var(--club-primary, #00e676)", borderTopColor: "transparent" }} />
        </div>
      );
    }

    if (view === "landing") {
      return <LandingPage onStart={handleLandingStart} onLogin={handleLandingLogin} onStartWithPlan={handleLandingStartWithPlan} lang={lang} setLang={setLang} />;
    }

    if (view === "auth") {
      return <AuthPage onBack={handleAuthBack} onAuthSuccess={handleAuthSuccess} initialPlan={authInitialPlan} initialScope={authInitialScope} initialMode={authInitialMode} checkoutDraft={authCheckoutDraft} onDraftConsumed={() => setAuthCheckoutDraft(null)} lang={lang} setLang={setLang} />;
    }

    if (view === "loading-clubs") {
      return <ClubListLoader progress={progress} lang={lang} />;
    }

    if (view === "squad-loading") {
      return (
        <div className="h-full flex flex-col items-center justify-center gap-4">
          <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: "var(--club-primary, #00e676)", borderTopColor: "transparent" }} />
          <p className="text-white/60 text-sm">{activeCareer ? `${DASHBOARD[lang].squadLoading} ${activeCareer.clubName}…` : DASHBOARD[lang].loading}</p>
        </div>
      );
    }

    if (view === "fetch-error") {
      return <FetchErrorScreen onRetry={() => startFetching(listCareers().length > 0)} lang={lang} />;
    }

    if (view === "career-selection") {
      return (
        <CareerSelection
          careers={careers}
          onSelectCareer={enterCareer}
          onCreateNew={handleCreateNew}
          onCareersChange={handleCareersChange}
          onLogout={handleLogout}
          onUpgrade={() => setView("landing")}
          onCreatePlayerCareer={() => { localStorage.setItem("fc_player_mode_enabled", "1"); setPlayerAutoCreate(true); setView("player-career-selection"); }}
          playerCareers={playerCareers}
          onSelectPlayerCareer={handleSelectPlayerCareer}
          onDeletePlayerCareer={handleDeletePlayerCareer}
          userPlan={authUser?.plan ?? "free"}
        />
      );
    }

    if (view === "create-wizard") {
      return (
        <CreateCareerWizard
          allClubs={allClubs}
          onComplete={handleWizardComplete}
          onCancel={activeCareer ? async () => { await resolveTheme({ name: activeCareer.clubName, apiFootballId: activeCareer.clubId > 0 ? activeCareer.clubId : undefined, logo: activeCareer.clubLogo || undefined, savedPrimary: activeCareer.clubPrimary, savedSecondary: activeCareer.clubSecondary }); setView("dashboard"); } : handleGoToCareers}
          initialStep={0}
          initialCoach={wizardMode === "change-club" ? activeCareer?.coach : null}
        />
      );
    }

    if (sharedView === "loading") return <SharedCareerLoading />;
    if (sharedView === "unavailable") return <SharedCareerUnavailable />;

    if (sharedView && view === "dashboard" && activeCareer) {
      return (
        <SharedCareerFrame clubName={activeCareer.clubName}>
          <CareerGameProvider game={careerGame(activeCareer)}>
          <Dashboard
            career={activeCareer}
            onSeasonChange={handleSeasonChange}
            onGoToCareers={() => { window.location.href = "/"; }}
            onChangeClub={() => {}}
            onReloadClubs={handleReloadClubs}
            onSyncData={async () => {}}
            onCareerUpdated={() => {}}
            initialTab={bootManagerTab as Parameters<typeof Dashboard>[0]["initialTab"] ?? undefined}
            isDemo
          />
          </CareerGameProvider>
        </SharedCareerFrame>
      );
    }

    if (view === "dashboard" && activeCareer) {
      return (
        <CareerGameProvider game={careerGame(activeCareer)}>
        <Dashboard
          career={activeCareer}
          onSeasonChange={handleSeasonChange}
          onGoToCareers={isDemo ? handleEndDemo : handleGoToCareers}
          onChangeClub={isDemo ? () => {} : handleChangeClub}
          onReloadClubs={handleReloadClubs}
          onDeleteCareer={isDemo ? undefined : handleGoToCareers}
          onSyncData={handleSyncData}
          onCareerUpdated={(updated) => { setActiveCareer(updated); setCareers((prev) => prev.map((c) => c.id === updated.id ? updated : c)); }}
          initialTab={((pendingInitialTab ?? demoInitialTab) ?? bootManagerTab) as Parameters<typeof Dashboard>[0]["initialTab"] ?? undefined}
          isDemo={isDemo}
        />
        </CareerGameProvider>
      );
    }

    if (view === "player-career-selection") {
      return (
        <PlayerCareerSelection
          onSelectCareer={(id) => handleSelectPlayerCareer(id)}
          onBack={() => { localStorage.removeItem("fc_player_mode_enabled"); localStorage.removeItem("fc_player_active_career"); setPlayerAutoCreate(false); void refreshPlayerCareers(); setView("career-selection"); }}
          authUser={authUser}
          allClubs={allClubs}
          autoCreate={playerAutoCreate}
        />
      );
    }

    if (view === "player-dashboard" && activePlayerCareerId !== null) {
      return (
        <PlayerDashboard
          careerId={activePlayerCareerId}
          initialTab={bootPlayerTab}
          onBack={() => { localStorage.removeItem("fc_player_active_career"); localStorage.removeItem("fc_player_mode_enabled"); setPlayerAutoCreate(false); void refreshPlayerCareers(); setView("career-selection"); }}
          lang={lang}
          setLang={setLang}
          allClubs={allClubs}
        />
      );
    }

    return (
      <CareerSelection
        careers={careers}
        onSelectCareer={enterCareer}
        onCreateNew={handleCreateNew}
        onCareersChange={handleCareersChange}
        onLogout={handleLogout}
        onUpgrade={() => setView("landing")}
        onCreatePlayerCareer={() => { localStorage.setItem("fc_player_mode_enabled", "1"); setPlayerAutoCreate(true); setView("player-career-selection"); }}
        playerCareers={playerCareers}
        onSelectPlayerCareer={handleSelectPlayerCareer}
        onDeletePlayerCareer={handleDeletePlayerCareer}
        userPlan={authUser?.plan ?? "free"}
      />
    );
  };

  return (
    <>
      <AnimatedBackground />
      <AppErrorBoundary>
      <Suspense fallback={
        <div className="h-full flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: "var(--club-primary, #00e676)", borderTopColor: "transparent" }} />
        </div>
      }>
      {isImpersonating && (
        <ImpersonationBanner userName={impersonatedUserName} onEnd={handleEndImpersonation} lang={lang} />
      )}
      {isDemo && !isImpersonating && view !== "landing" && (
        <DemoBanner
          lang={lang}
          onSignup={() => {
            if (window !== window.top) {
              // Inside iframe: ask the parent (LandingPage) to open the signup modal
              window.parent.postMessage({ type: "fc:open-login" }, "*");
            } else {
              handleEndDemo();
              setView("landing");
            }
          }}
        />
      )}
      <div className="relative h-full overflow-hidden" style={(isImpersonating || (isDemo && view !== "landing")) ? { paddingTop: "40px" } : undefined}>
        <div
          style={{
            height: "100%",
            transition: "opacity 0.36s ease, transform 0.36s ease",
            opacity: isExiting ? 0 : 1,
            transform: isExiting ? "translateX(32px)" : "translateX(0)",
          }}
        >
          {renderView()}
        </div>
      </div>

      {showWelcome && authUser && (
        <WelcomeScreen
          userName={authUser.name}
          plan={authUser.plan ?? "free"}
          onContinue={handleWelcomeDismiss}
        />
      )}

      {planPromotion && !showWelcome && (
        <PlanPromotionModal
          plan={planPromotion.plan}
          lang={lang}
          onClose={() => setPlanPromotion(null)}
        />
      )}

      {!showWelcome && !planPromotion && !isDemo && !!authUser && view === "dashboard" && (
        <WhatsNewModal />
      )}

      {checkoutPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}>
          <div className="text-center px-6 py-10 rounded-3xl max-w-xs w-full mx-4"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
              style={{ background: "rgba(0,230,118,0.1)", border: "1px solid rgba(0,230,118,0.25)" }}>
              <svg className="w-8 h-8 animate-spin" fill="none" viewBox="0 0 24 24"
                style={{ color: "#a78bfa" }}>
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            </div>
            <h2 className="text-white font-black text-lg mb-2">{DASHBOARD[lang].checkoutTitle}</h2>
            <p className="text-white/40 text-sm leading-relaxed">{DASHBOARD[lang].checkoutDesc}</p>
          </div>
        </div>
      )}

      {checkoutConfirmed && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl flex items-center gap-3 shadow-lg"
          style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.4)", backdropFilter: "blur(8px)" }}>
          <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
            style={{ color: "#34d399" }}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-white font-bold text-sm">{DASHBOARD[lang].planActivated}</span>
        </div>
      )}
      </Suspense>
      </AppErrorBoundary>
      <PWAUpdatePrompt />
      <PWAInstallBanner />
    </>
  );
}
