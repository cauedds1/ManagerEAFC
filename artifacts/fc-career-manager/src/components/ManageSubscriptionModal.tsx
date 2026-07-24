import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/hooks/useLang";
import type { Lang } from "@/lib/i18n";
import { getEffectiveToken } from "@/lib/authToken";
import { getPlanLabel, type Plan } from "@/lib/userPlan";
import { useRegionCurrency, currencySymbol } from "@/lib/useRegionCurrency";
import { trackEvent } from "@/lib/routeSync";
import { playerCards, totalCards, planModeTabs, type PlanMode } from "@/lib/planCatalog";

const API_BASE = "/api";

interface PlanEntry {
  planTier: string;
  planScope?: string;
  priceId: string;
  unitAmount: number;
  currency: string;
}

// Plans exist in three scopes (manager / player / total) sharing the same
// tiers in Stripe — matching MUST filter by scope or the cheapest product of
// the tier wins, charging the wrong plan. The modal shows one tab per scope.
const scopeOf = (p: PlanEntry) => p.planScope ?? "manager";

interface Props {
  currentPlan: Plan;
  onClose: () => void;
  /** Which scope tab opens selected (the mode the user came from). */
  initialScope?: PlanMode;
}

const PLAN_FEATURES: Record<Lang, Record<Plan, string[]>> = {
  pt: {
    free: [
      "3 gerações de IA por dia",
      "Modelo Gemini Flash",
      "1 carreira simultânea",
      "Sem Diretoria",
      "Sem portais personalizados",
    ],
    pro: [
      "20 gerações de IA por dia",
      "Modelo Gemini Flash",
      "Até 5 carreiras simultâneas",
      "Diretoria (até 2 membros)",
      "25 vídeos de momentos (200 MB)",
    ],
    ultra: [
      "Gerações de IA ilimitadas",
      "Modelo GPT-4.1",
      "Carreiras ilimitadas",
      "Diretoria ilimitada",
      "3 portais de notícias personalizados",
      "Notícias automáticas",
      "60 vídeos de momentos (500 MB)",
    ],
  },
  en: {
    free: [
      "3 AI generations per day",
      "Gemini Flash model",
      "1 career at a time",
      "No Board",
      "No custom portals",
    ],
    pro: [
      "20 AI generations per day",
      "Gemini Flash model",
      "Up to 5 careers",
      "Board (up to 2 members)",
      "25 video moments (200 MB)",
    ],
    ultra: [
      "Unlimited AI generations",
      "GPT-4.1 model",
      "Unlimited careers",
      "Unlimited Board",
      "3 custom news portals",
      "Automatic news",
      "60 video moments (500 MB)",
    ],
  },
  de: {
    free: [
      "3 KI-Generierungen pro Tag",
      "Gemini Flash Modell",
      "1 Karriere gleichzeitig",
      "Kein Vorstand",
      "Keine eigenen Portale",
    ],
    pro: [
      "20 KI-Generierungen pro Tag",
      "Gemini Flash Modell",
      "Bis zu 5 Karrieren",
      "Vorstand (bis zu 2 Mitglieder)",
      "25 Moment-Videos (200 MB)",
    ],
    ultra: [
      "Unbegrenzte KI-Generierungen",
      "GPT-4.1 Modell",
      "Unbegrenzte Karrieren",
      "Unbegrenzter Vorstand",
      "3 eigene Nachrichtenportale",
      "Automatische Nachrichten",
      "60 Moment-Videos (500 MB)",
    ],
  },
  es: {
    free: [
      "3 generaciones de IA por día",
      "Modelo Gemini Flash",
      "1 carrera a la vez",
      "Sin Directiva",
      "Sin portales personalizados",
    ],
    pro: [
      "20 generaciones de IA por día",
      "Modelo Gemini Flash",
      "Hasta 5 carreras",
      "Directiva (hasta 2 miembros)",
      "25 vídeos de momentos (200 MB)",
    ],
    ultra: [
      "Generaciones de IA ilimitadas",
      "Modelo GPT-4.1",
      "Carreras ilimitadas",
      "Directiva ilimitada",
      "3 portales de noticias personalizados",
      "Noticias automáticas",
      "60 vídeos de momentos (500 MB)",
    ],
  },
};

const PLAN_META: Array<{ tier: Plan; color: string; rgb: string }> = [
  { tier: "free",  color: "rgba(255,255,255,0.45)", rgb: "255,255,255" },
  { tier: "pro",   color: "#7c5cfc",                rgb: "124,92,252" },
  { tier: "ultra", color: "#f59e0b",                rgb: "245,158,11" },
];

const CANCEL_REASONS: Record<Lang, Array<{ value: string; label: string }>> = {
  pt: [
    { value: "too_expensive",   label: "Muito caro" },
    { value: "not_using",       label: "Não uso o suficiente" },
    { value: "prefer_other",    label: "Prefiro outro aplicativo" },
    { value: "technical",       label: "Problemas técnicos ou bugs" },
    { value: "other",           label: "Outro motivo" },
  ],
  en: [
    { value: "too_expensive",   label: "Too expensive" },
    { value: "not_using",       label: "Don't use it enough" },
    { value: "prefer_other",    label: "Prefer another app" },
    { value: "technical",       label: "Technical issues or bugs" },
    { value: "other",           label: "Other reason" },
  ],
  de: [
    { value: "too_expensive",   label: "Zu teuer" },
    { value: "not_using",       label: "Nutze es zu wenig" },
    { value: "prefer_other",    label: "Bevorzuge eine andere App" },
    { value: "technical",       label: "Technische Probleme" },
    { value: "other",           label: "Anderer Grund" },
  ],
  es: [
    { value: "too_expensive",   label: "Muy caro" },
    { value: "not_using",       label: "No lo uso suficiente" },
    { value: "prefer_other",    label: "Prefiero otra aplicación" },
    { value: "technical",       label: "Problemas técnicos" },
    { value: "other",           label: "Otro motivo" },
  ],
};

const MODAL_I18N: Record<"pt" | "en" | "de" | "es", Record<string, string>> = {
  pt: {
    loadingPlans: "Carregando planos...",
    back: "Voltar",
    errCreateSession: "Erro ao criar sessão.",
    errUnexpected: "Erro inesperado.",
    errCreatePaypal: "Erro ao criar sessão PayPal.",
    errOpenPortal: "Erro ao abrir portal.",
  },
  en: {
    loadingPlans: "Loading plans...",
    back: "Back",
    errCreateSession: "Error creating session.",
    errUnexpected: "Unexpected error.",
    errCreatePaypal: "Error creating PayPal session.",
    errOpenPortal: "Error opening portal.",
  },
  de: {
    loadingPlans: "Pläne werden geladen...",
    back: "Zurück",
    errCreateSession: "Fehler beim Erstellen der Sitzung.",
    errUnexpected: "Unerwarteter Fehler.",
    errCreatePaypal: "Fehler beim Erstellen der PayPal-Sitzung.",
    errOpenPortal: "Fehler beim Öffnen des Portals.",
  },
  es: {
    loadingPlans: "Cargando planes...",
    back: "Volver",
    errCreateSession: "Error al crear sesión.",
    errUnexpected: "Error inesperado.",
    errCreatePaypal: "Error al crear sesión PayPal.",
    errOpenPortal: "Error al abrir el portal.",
  },
};

export function ManageSubscriptionModal({ currentPlan, onClose, initialScope = "manager" }: Props) {
  const [lang] = useLang();
  const { currency: regionCurrency } = useRegionCurrency(lang);
  const [plans, setPlans] = useState<PlanEntry[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [error, setError] = useState("");
  const [lemonEnabled, setLemonEnabled] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelDetails, setCancelDetails] = useState("");
  const [cancelFeedbackLoading, setCancelFeedbackLoading] = useState(false);
  const [activeScope, setActiveScope] = useState<PlanMode>(initialScope);
  // Both scopes' current tiers (from /auth/me) so each tab marks the right
  // "Current" card; the prop only covers the scope the modal was opened from.
  const [userPlans, setUserPlans] = useState<{ plan: Plan; playerPlan: Plan } | null>(null);

  const ts = MODAL_I18N[lang];

  const catalogFeatures = (scope: "player" | "total"): Record<Plan, string[]> => {
    const cards = scope === "player" ? playerCards(lang, "usd") : totalCards(lang, "usd");
    return Object.fromEntries(cards.map((c) => [c.tier, c.features])) as Record<Plan, string[]>;
  };
  const features: Record<Plan, string[]> =
    activeScope === "manager" ? PLAN_FEATURES[lang] : catalogFeatures(activeScope);

  useEffect(() => {
    const token = getEffectiveToken();
    setLoadingPlans(true);
    fetch(`${API_BASE}/stripe/products-with-plan`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((data: PlanEntry[]) => setPlans(Array.isArray(data) ? data : []))
      .catch(() => setPlans([]))
      .finally(() => setLoadingPlans(false));

    fetch(`${API_BASE}/auth/me`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((data: { user?: { plan?: string; playerPlan?: string } }) => {
        const norm = (v?: string): Plan => (v === "pro" || v === "ultra" ? v : "free");
        if (data.user) setUserPlans({ plan: norm(data.user.plan), playerPlan: norm(data.user.playerPlan) });
      })
      .catch(() => {});

    fetch(`${API_BASE}/lemon/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ planTier: "__probe__" }),
    }).then((r) => {
      if (r.status !== 503) setLemonEnabled(true);
    }).catch(() => {});
  }, []);

  const getPrice = (tier: string) => {
    const inScope = plans.filter((p) => p.planTier === tier && scopeOf(p) === activeScope);
    const match =
      inScope.find((p) => p.currency === regionCurrency) ??
      inScope.find((p) => p.currency === "usd") ??
      inScope[0];
    if (!match) return null;
    const amount = (match.unitAmount / 100).toFixed(2).replace(".", ",");
    return { amount, currency: match.currency.toLowerCase() as "brl" | "eur" | "usd", priceId: match.priceId };
  };

  const handleCheckout = async (priceId: string, tier: string) => {
    setError("");
    trackEvent("begin_checkout", { plan: tier, provider: "stripe", scope: activeScope });
    setActionLoading(`stripe-${tier}`);
    try {
      const token = getEffectiveToken();
      const res = await fetch(`${API_BASE}/stripe/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ priceId }),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? ts.errCreateSession);
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : ts.errUnexpected);
      setActionLoading(null);
    }
  };

  const handleLemonCheckout = async (tier: string) => {
    setError("");
    trackEvent("begin_checkout", { plan: tier, provider: "lemon", scope: activeScope });
    setActionLoading(`lemon-${tier}`);
    try {
      const token = getEffectiveToken();
      const res = await fetch(`${API_BASE}/lemon/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ planTier: tier }),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? ts.errCreatePaypal);
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : ts.errUnexpected);
      setActionLoading(null);
    }
  };

  const handleOpenPortal = async () => {
    setError("");
    setPortalLoading(true);
    try {
      const token = getEffectiveToken();
      const res = await fetch(`${API_BASE}/stripe/portal`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? ts.errOpenPortal);
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : ts.errUnexpected);
    } finally {
      setPortalLoading(false);
    }
  };

  const handleSubmitCancelFeedback = async () => {
    if (!cancelReason) return;
    setCancelFeedbackLoading(true);
    try {
      const token = getEffectiveToken();
      await fetch(`${API_BASE}/auth/cancel-feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reason: cancelReason, details: cancelDetails.trim() || undefined }),
      });
    } catch { /* proceed regardless */ }
    setShowCancelDialog(false);
    await handleOpenPortal();
  };

  const tierOrder: Plan[] = ["free", "pro", "ultra"];
  // Current tier of the ACTIVE tab's scope. Falls back to the prop for the
  // opening scope while /auth/me hasn't answered. Total is only "current"
  // when both scopes carry the same paid tier (what a total sub grants).
  const scopeCurrent: Plan = activeScope === "manager"
    ? (userPlans?.plan ?? (initialScope === "manager" ? currentPlan : "free"))
    : activeScope === "player"
      ? (userPlans?.playerPlan ?? (initialScope === "player" ? currentPlan : "free"))
      : (userPlans && userPlans.plan !== "free" && userPlans.plan === userPlans.playerPlan ? userPlans.plan : "free");
  const currentTierIndex = tierOrder.indexOf(scopeCurrent);
  const anyPaid = currentPlan !== "free" || (userPlans !== null && (userPlans.plan !== "free" || userPlans.playerPlan !== "free"));

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(10px)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="relative w-full max-w-2xl rounded-3xl"
        style={{
          background: "rgba(10,10,16,0.98)",
          border: "1px solid rgba(255,255,255,0.1)",
          boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-5">
          <div>
            <h2 className="text-white font-black text-lg">
              {lang === "pt" ? "Gerenciar Assinatura" : "Manage Subscription"}
            </h2>
            <p className="text-white/35 text-sm mt-0.5">
              {lang === "pt" ? "Escolha o plano ideal para você" : "Choose the plan that's right for you"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/40 hover:text-white/80 hover:bg-white/08 transition-colors flex-shrink-0 mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          {/* Scope tabs: manager / player / total */}
          <div className="flex gap-1.5">
            {planModeTabs(lang).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveScope(tab.id)}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all"
                style={{
                  background: activeScope === tab.id ? "rgba(124,92,252,0.14)" : "rgba(255,255,255,0.03)",
                  border: activeScope === tab.id ? "1px solid rgba(124,92,252,0.45)" : "1px solid rgba(255,255,255,0.07)",
                  color: activeScope === tab.id ? "#a78bfa" : "rgba(255,255,255,0.4)",
                }}
              >
                <span>{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Plan cards */}
          {loadingPlans ? (
            <div className="flex items-center justify-center gap-2 py-14 text-white/30 text-sm">
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              {ts.loadingPlans}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PLAN_META.map(({ tier, color, rgb }) => {
                const isCurrent = tier === scopeCurrent;
                const priceData = tier === "free" ? null : getPrice(tier);
                const planFeats = features[tier];
                const tierIndex = tierOrder.indexOf(tier);
                const isUpgrade = tierIndex > currentTierIndex && tier !== "free";
                const isDowngrade = tierIndex < currentTierIndex;

                return (
                  <div
                    key={tier}
                    className="rounded-2xl p-4 flex flex-col gap-3 transition-all"
                    style={{
                      background: isCurrent ? `rgba(${rgb},0.07)` : "rgba(255,255,255,0.02)",
                      border: isCurrent
                        ? `1.5px solid rgba(${rgb},0.45)`
                        : "1px solid rgba(255,255,255,0.07)",
                    }}
                  >
                    {/* Name + price */}
                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-sm font-black" style={{ color }}>
                          {getPlanLabel(tier)}
                        </span>
                        {isCurrent && (
                          <span
                            className="text-xs font-bold px-2 py-0.5 rounded-full"
                            style={{ background: `rgba(${rgb},0.15)`, color }}
                          >
                            {lang === "pt" ? "Atual" : "Current"}
                          </span>
                        )}
                      </div>
                      {tier === "free" ? (
                        <p className="text-white/40 text-xs">
                          {lang === "pt" ? "Grátis para sempre" : "Free forever"}
                        </p>
                      ) : priceData ? (
                        <p className="text-white font-bold text-xl leading-none">
                          {currencySymbol(priceData.currency)}{" "}
                          {priceData.amount}
                          <span className="text-white/30 text-xs font-normal ml-1">
                            {lang === "pt" ? "/mês" : "/mo"}
                          </span>
                        </p>
                      ) : (
                        <p className="text-white/30 text-xs">
                          {lang === "pt" ? "Preço não disponível" : "Price unavailable"}
                        </p>
                      )}
                    </div>

                    {/* Features list */}
                    <ul className="flex flex-col gap-1.5 flex-1">
                      {planFeats.map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <svg
                            className="w-3.5 h-3.5 flex-shrink-0 mt-0.5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2.5}
                            style={{ color }}
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          <span className="text-white/55 text-xs leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>

                    {/* CTA buttons */}
                    {isCurrent ? (
                      <div
                        className="rounded-xl py-2 text-center text-xs font-bold"
                        style={{ background: `rgba(${rgb},0.12)`, color }}
                      >
                        {lang === "pt" ? "Plano atual" : "Current plan"}
                      </div>
                    ) : isUpgrade && priceData ? (
                      <div className="flex flex-col gap-1.5">
                        {/* Stripe button */}
                        <button
                          onClick={() => handleCheckout(priceData.priceId, tier)}
                          disabled={!!actionLoading || portalLoading}
                          className="rounded-xl py-2 text-center text-xs font-bold transition-all hover:opacity-90 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                          style={{ background: color, color: tier === "free" ? "#000" : "#fff" }}
                        >
                          {actionLoading === `stripe-${tier}` ? (
                            <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                          ) : (
                            <>
                              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20 4H4c-1.11 0-2 .89-2 2v12c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z"/>
                              </svg>
                              {lang === "pt" ? `Cartão / G Pay / Apple Pay` : `Card / G Pay / Apple Pay`}
                            </>
                          )}
                        </button>

                        {/* PayPal / Lemon Squeezy button — manager products
                            only: the Lemon variant ids are manager-scope. */}
                        {lemonEnabled && activeScope === "manager" && (
                          <button
                            onClick={() => handleLemonCheckout(tier)}
                            disabled={!!actionLoading || portalLoading}
                            className="rounded-xl py-2 text-center text-xs font-bold transition-all hover:opacity-90 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                            style={{
                              background: "#003087",
                              color: "#fff",
                            }}
                          >
                            {actionLoading === `lemon-${tier}` ? (
                              <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                              </svg>
                            ) : (
                              <>
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M7.076 21.337H2.47a.641.641 0 0 1-.633-.74L4.944.901C5.026.382 5.474 0 5.998 0h7.46c2.57 0 4.578.543 5.69 1.81 1.01 1.15 1.304 2.42 1.012 4.287-.023.143-.047.288-.077.437-.983 5.05-4.349 6.797-8.647 6.797h-2.19c-.524 0-.968.382-1.05.9l-1.12 7.106zm14.146-14.42a3.35 3.35 0 0 0-.607-.541c-.013.076-.026.175-.041.26-.93 4.778-4.005 7.201-9.138 7.201h-2.19a.563.563 0 0 0-.556.479l-1.187 7.527h-.506l-.24 1.516a.56.56 0 0 0 .554.647h3.882c.46 0 .85-.334.922-.788.06-.26.76-4.852.816-5.09a.932.932 0 0 1 .923-.788h.58c3.76 0 6.705-1.528 7.565-5.946.36-1.847.174-3.388-.777-4.477z"/>
                                </svg>
                                PayPal
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    ) : isDowngrade ? (
                      <button
                        onClick={handleOpenPortal}
                        disabled={portalLoading || scopeCurrent === "free"}
                        className="rounded-xl py-2 text-center text-xs font-semibold transition-all hover:opacity-80 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                        style={{
                          background: "rgba(255,255,255,0.04)",
                          color: "rgba(255,255,255,0.35)",
                          border: "1px solid rgba(255,255,255,0.07)",
                        }}
                      >
                        {lang === "pt" ? "Fazer downgrade via portal" : "Downgrade via portal"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {/* Error message */}
          {error && (
            <p className="text-red-400 text-xs text-center px-2">{error}</p>
          )}

          {/* Cancel / manage payment (paid in ANY scope — the Stripe portal
              lists every subscription, so player/total cancel there too) */}
          {anyPaid && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="h-px" style={{ background: "rgba(255,255,255,0.07)" }} />
              <button
                onClick={() => setShowCancelDialog(true)}
                disabled={portalLoading}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-semibold transition-all hover:opacity-80 active:scale-[0.98] disabled:opacity-50"
                style={{
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  color: "rgba(255,255,255,0.45)",
                }}
              >
                {portalLoading ? (
                  <>
                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    {lang === "pt" ? "Abrindo portal..." : "Opening portal..."}
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                    </svg>
                    {lang === "pt" ? "Cancelar ou gerenciar pagamento" : "Cancel or manage payment"}
                  </>
                )}
              </button>
              <p className="text-white/20 text-xs text-center">
                {lang === "pt"
                  ? "Você será redirecionado ao portal seguro do Stripe para gerenciar ou cancelar sua assinatura."
                  : "You'll be redirected to the secure Stripe portal to manage or cancel your subscription."}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Cancellation feedback dialog */}
      {showCancelDialog && (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center p-4 rounded-3xl"
          style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(6px)" }}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-5"
            style={{ background: "rgba(14,14,26,0.98)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            <div>
              <p className="text-white font-bold text-base mb-1">
                {lang === "pt" ? "Antes de sair..." : lang === "de" ? "Bevor du gehst..." : lang === "es" ? "Antes de irte..." : "Before you go..."}
              </p>
              <p className="text-white/40 text-xs">
                {lang === "pt" ? "Nos conte por que você está cancelando. Sua resposta é obrigatória." : lang === "de" ? "Sag uns warum du kündigst. Deine Antwort ist erforderlich." : lang === "es" ? "Cuéntanos por qué cancelas. Tu respuesta es obligatoria." : "Tell us why you're cancelling. Your answer is required."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {CANCEL_REASONS[lang].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setCancelReason(opt.value)}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-medium transition-all"
                  style={{
                    background: cancelReason === opt.value ? "rgba(239,68,68,0.12)" : "rgba(255,255,255,0.04)",
                    border: `1px solid ${cancelReason === opt.value ? "rgba(239,68,68,0.35)" : "rgba(255,255,255,0.07)"}`,
                    color: cancelReason === opt.value ? "#fca5a5" : "rgba(255,255,255,0.65)",
                  }}
                >
                  <span
                    className="w-4 h-4 rounded-full flex-shrink-0 flex items-center justify-center border-2 transition-all"
                    style={{
                      borderColor: cancelReason === opt.value ? "#f87171" : "rgba(255,255,255,0.2)",
                      background: cancelReason === opt.value ? "#f87171" : "transparent",
                    }}
                  >
                    {cancelReason === opt.value && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                  {opt.label}
                </button>
              ))}
            </div>

            {cancelReason === "other" && (
              <textarea
                value={cancelDetails}
                onChange={(e) => setCancelDetails(e.target.value)}
                placeholder={lang === "pt" ? "Descreva o motivo..." : lang === "de" ? "Bitte beschreibe den Grund..." : lang === "es" ? "Describe el motivo..." : "Describe the reason..."}
                rows={3}
                className="w-full px-3 py-2.5 rounded-xl text-white/80 text-sm resize-none focus:outline-none placeholder:text-white/25"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
              />
            )}

            <div className="flex gap-2">
              <button
                onClick={() => { setShowCancelDialog(false); setCancelReason(""); setCancelDetails(""); }}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}
              >
                {ts.back}
              </button>
              <button
                onClick={handleSubmitCancelFeedback}
                disabled={!cancelReason || cancelFeedbackLoading}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171" }}
              >
                {cancelFeedbackLoading
                  ? (lang === "pt" ? "Aguarde..." : "Please wait...")
                  : (lang === "pt" ? "Continuar cancelamento" : lang === "de" ? "Weiter zur Kündigung" : lang === "es" ? "Continuar cancelación" : "Continue cancellation")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
