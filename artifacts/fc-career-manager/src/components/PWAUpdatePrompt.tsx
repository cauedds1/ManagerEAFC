import { useEffect, useState, useRef, useCallback } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

// ── i18n ─────────────────────────────────────────────────────────────────────

const LABELS = {
  pt: {
    title: "Nova versão disponível",
    body: "Seu app tem melhorias prontas para instalar.",
    btn: "Atualizar agora",
    dismiss: "Agora não",
    downloading: "Baixando atualização…",
    installing: "Instalando…",
    done: "Tudo pronto!",
    reloading: "O app será recarregado em instantes",
    version: "NOVA VERSÃO",
  },
  en: {
    title: "New version available",
    body: "Your app has improvements ready to install.",
    btn: "Update now",
    dismiss: "Not now",
    downloading: "Downloading update…",
    installing: "Installing…",
    done: "All done!",
    reloading: "The app will reload in a moment",
    version: "NEW VERSION",
  },
  de: {
    title: "Neue Version verfügbar",
    body: "Deine App hat Verbesserungen, die installiert werden können.",
    btn: "Jetzt aktualisieren",
    dismiss: "Nicht jetzt",
    downloading: "Update wird heruntergeladen…",
    installing: "Wird installiert…",
    done: "Fertig!",
    reloading: "Die App wird gleich neu geladen",
    version: "NEUE VERSION",
  },
};

type Lang = "pt" | "en" | "de";
type UpdatePhase = "downloading" | "installing" | "done";

// ── Constants ─────────────────────────────────────────────────────────────────

const PING_KEY = "fc_last_update_ping";
const POLL_INTERVAL_MS = 60_000;
const PING_EXPIRY_MS = 24 * 60 * 60 * 1000;

function getLang(): Lang {
  try {
    const s = localStorage.getItem("fc_lang");
    if (s === "pt" || s === "en" || s === "de") return s;
  } catch {}
  return navigator.language?.startsWith("pt") ? "pt" : navigator.language?.startsWith("de") ? "de" : "en";
}

// ── CSS keyframes (injected once) ─────────────────────────────────────────────

const UPDATE_STYLES = `
@keyframes fcUpFadeIn {
  from { opacity: 0; }
  to   { opacity: 1; }
}
@keyframes fcUpSlideUp {
  from { opacity: 0; transform: translateY(40px) scale(0.96); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes fcUpSpin {
  to { transform: rotate(360deg); }
}
@keyframes fcUpPulse {
  0%,100% { transform: scale(1);   opacity: 0.6; }
  50%      { transform: scale(1.18); opacity: 1;   }
}
@keyframes fcUpIconPop {
  0%   { transform: scale(0.4); opacity: 0; }
  60%  { transform: scale(1.15); opacity: 1; }
  80%  { transform: scale(0.92); }
  100% { transform: scale(1); }
}
@keyframes fcUpCheckPop {
  0%   { transform: scale(0) rotate(-20deg); opacity: 0; }
  60%  { transform: scale(1.25) rotate(6deg); opacity: 1; }
  80%  { transform: scale(0.9) rotate(-2deg); }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
}
@keyframes fcUpShine {
  0%   { left: -80%; }
  100% { left: 160%; }
}
@keyframes fcUpDot {
  0%,80%,100% { transform: scale(0); }
  40%         { transform: scale(1); }
}
@keyframes fcUpFadePhase {
  0%   { opacity: 0; transform: translateY(6px); }
  20%  { opacity: 1; transform: translateY(0); }
  80%  { opacity: 1; transform: translateY(0); }
  100% { opacity: 0; transform: translateY(-6px); }
}
@keyframes fcUpPopupIn {
  from { opacity: 0; transform: translateY(20px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes fcUpGlowPulse {
  0%,100% { opacity: 0.35; transform: scale(1); }
  50%     { opacity: 0.65; transform: scale(1.08); }
}
@keyframes fcUpParticle {
  0%   { transform: translateY(0) translateX(0) scale(1); opacity: 0.8; }
  100% { transform: translateY(-120px) translateX(var(--px,0px)) scale(0); opacity: 0; }
}
`;

// ── Update screen ─────────────────────────────────────────────────────────────

function UpdateScreen({ lang }: { lang: Lang }) {
  const t = LABELS[lang];
  const [phase, setPhase] = useState<UpdatePhase>("downloading");
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const startTime = performance.now();

    // Phase transitions
    const t1 = setTimeout(() => setPhase("installing"), 1500);
    const t2 = setTimeout(() => setPhase("done"), 2900);

    // Smooth progress: 0→68% in 1.5s, 68→95% in 1.4s, 95→100% in 0.5s
    function tick(now: number) {
      const elapsed = now - startTime;
      let p: number;
      if (elapsed < 1500) {
        p = (elapsed / 1500) * 68;
      } else if (elapsed < 2900) {
        p = 68 + ((elapsed - 1500) / 1400) * 27;
      } else if (elapsed < 3400) {
        p = 95 + ((elapsed - 2900) / 500) * 5;
      } else {
        p = 100;
        setProgress(100);
        return;
      }
      setProgress(p);
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const isDone = phase === "done";

  // Particle positions (deterministic, no random)
  const particles = [
    { x: -32, delay: 0,    size: 6,  color: "var(--club-primary)" },
    { x:  28, delay: 0.3,  size: 4,  color: "rgba(255,255,255,0.7)" },
    { x: -10, delay: 0.6,  size: 5,  color: "var(--club-primary)" },
    { x:  48, delay: 0.1,  size: 3,  color: "rgba(255,255,255,0.5)" },
    { x: -52, delay: 0.45, size: 4,  color: "var(--club-primary)" },
    { x:  18, delay: 0.8,  size: 5,  color: "rgba(255,255,255,0.6)" },
    { x: -24, delay: 0.9,  size: 3,  color: "var(--club-primary)" },
    { x:  60, delay: 0.2,  size: 6,  color: "rgba(255,255,255,0.4)" },
  ];

  const phaseKey = `${phase}-label`;
  const phaseText = isDone ? t.done : phase === "installing" ? t.installing : t.downloading;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "radial-gradient(ellipse 80% 60% at 50% 30%, rgba(var(--club-primary-rgb),0.22) 0%, #06040f 65%)",
        backgroundColor: "#06040f",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        animation: "fcUpFadeIn 0.35s ease both",
        overflow: "hidden",
      }}
    >
      {/* Outer ambient glow */}
      <div
        style={{
          position: "absolute",
          top: "18%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 340,
          height: 340,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(var(--club-primary-rgb),0.18) 0%, transparent 70%)",
          animation: "fcUpGlowPulse 2.4s ease-in-out infinite",
          pointerEvents: "none",
        }}
      />

      {/* Content card */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 0,
          animation: "fcUpSlideUp 0.5s cubic-bezier(0.34,1.56,0.64,1) both",
          width: "100%",
          maxWidth: 320,
          padding: "0 32px",
        }}
      >
        {/* Version badge */}
        <div
          style={{
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: "0.18em",
            color: "var(--club-primary)",
            marginBottom: 28,
            opacity: 0.85,
          }}
        >
          {t.version}
        </div>

        {/* Icon container */}
        <div style={{ position: "relative", marginBottom: 28 }}>
          {/* Spinning outer ring */}
          {!isDone && (
            <div
              style={{
                position: "absolute",
                inset: -14,
                borderRadius: "50%",
                border: "2px solid transparent",
                borderTopColor: "var(--club-primary)",
                borderRightColor: "rgba(var(--club-primary-rgb),0.3)",
                animation: "fcUpSpin 1.1s linear infinite",
              }}
            />
          )}

          {/* Secondary ring */}
          {!isDone && (
            <div
              style={{
                position: "absolute",
                inset: -8,
                borderRadius: "50%",
                border: "1px solid rgba(var(--club-primary-rgb),0.2)",
                borderBottomColor: "rgba(var(--club-primary-rgb),0.6)",
                animation: "fcUpSpin 1.8s linear infinite reverse",
              }}
            />
          )}

          {/* Glow behind icon */}
          <div
            style={{
              position: "absolute",
              inset: -4,
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(var(--club-primary-rgb),0.35) 0%, transparent 70%)",
              animation: isDone ? "fcUpGlowPulse 1s ease-in-out 3" : "fcUpGlowPulse 2s ease-in-out infinite",
            }}
          />

          {/* Main icon circle */}
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: "50%",
              background: "rgba(var(--club-primary-rgb),0.15)",
              border: `2px solid ${isDone ? "var(--club-primary)" : "rgba(var(--club-primary-rgb),0.4)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 34,
              position: "relative",
              overflow: "hidden",
              transition: "border-color 0.4s ease",
            }}
          >
            {isDone ? (
              <span
                style={{
                  display: "block",
                  animation: "fcUpCheckPop 0.5s cubic-bezier(0.34,1.56,0.64,1) both",
                }}
              >
                ✓
              </span>
            ) : (
              <span
                style={{
                  display: "block",
                  animation: "fcUpPulse 1.4s ease-in-out infinite",
                }}
              >
                ⚡
              </span>
            )}
          </div>

          {/* Particles (only on done) */}
          {isDone &&
            particles.map((p, i) => (
              <div
                key={i}
                style={{
                  position: "absolute",
                  bottom: "50%",
                  left: "50%",
                  width: p.size,
                  height: p.size,
                  borderRadius: "50%",
                  background: p.color,
                  ["--px" as string]: `${p.x}px`,
                  animation: `fcUpParticle 0.9s cubic-bezier(0.22,1,0.36,1) ${p.delay}s both`,
                  pointerEvents: "none",
                }}
              />
            ))}
        </div>

        {/* App title */}
        <div
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: "#fff",
            letterSpacing: "-0.02em",
            textAlign: "center",
            marginBottom: 8,
          }}
        >
          FC Career Manager
        </div>

        {/* Phase label */}
        <div
          style={{
            height: 22,
            overflow: "hidden",
            marginBottom: 28,
            display: "flex",
            alignItems: "center",
          }}
        >
          <span
            key={phaseKey}
            style={{
              fontSize: 13,
              color: isDone ? "var(--club-primary)" : "rgba(255,255,255,0.55)",
              fontWeight: isDone ? 700 : 400,
              display: "block",
              animation: "fcUpFadePhase 0.6s ease both",
              transition: "color 0.3s ease",
            }}
          >
            {phaseText}
          </span>
        </div>

        {/* Progress bar */}
        <div
          style={{
            width: "100%",
            height: 4,
            borderRadius: 2,
            background: "rgba(255,255,255,0.08)",
            overflow: "hidden",
            position: "relative",
            marginBottom: 20,
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              width: `${progress}%`,
              borderRadius: 2,
              background: isDone
                ? "linear-gradient(90deg, var(--club-primary), #fff)"
                : "linear-gradient(90deg, rgba(var(--club-primary-rgb),0.7), var(--club-primary))",
              transition: "width 0.12s linear, background 0.5s ease",
              overflow: "hidden",
            }}
          >
            {/* Shine sweep */}
            {!isDone && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  width: "80px",
                  background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)",
                  animation: "fcUpShine 1.2s ease-in-out infinite",
                }}
              />
            )}
          </div>
        </div>

        {/* Reload notice */}
        <p
          style={{
            fontSize: 11,
            color: "rgba(255,255,255,0.3)",
            textAlign: "center",
            lineHeight: 1.5,
          }}
        >
          {t.reloading}
        </p>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function PWAUpdatePrompt() {
  const [visible, setVisible] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [lang] = useState<Lang>(getLang);
  const pendingTsRef = useRef<number>(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Inject keyframes once
  useEffect(() => {
    if (document.getElementById("fc-update-styles")) return;
    const el = document.createElement("style");
    el.id = "fc-update-styles";
    el.textContent = UPDATE_STYLES;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);

  const { updateServiceWorker } = useRegisterSW({
    onNeedRefresh() {
      setVisible(true);
    },
    onOfflineReady() {},
  });

  // Mark the current ping as seen — only called on actual update, never on dismiss
  function markSeen() {
    if (pendingTsRef.current > 0) {
      try { localStorage.setItem(PING_KEY, String(pendingTsRef.current)); } catch {}
    }
  }

  const checkPing = useCallback(async () => {
    try {
      const res = await fetch("/api/update-ping", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json() as { timestamp?: number };
      const ts = data.timestamp ?? 0;
      if (ts === 0) return;
      if (Date.now() - ts > PING_EXPIRY_MS) return;

      let seen = 0;
      try { seen = Number(localStorage.getItem(PING_KEY) ?? "0"); } catch {}

      if (ts > seen) {
        pendingTsRef.current = ts;
        setVisible(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    checkPing();
    pollRef.current = setInterval(checkPing, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") checkPing();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [checkPing]);

  const handleUpdate = () => {
    markSeen(); // ← only here: marks as seen so it won't reappear after update
    setVisible(false);
    setUpdating(true);

    // Wait for the full animation (3.5s) BEFORE doing anything SW-related.
    // Registering controllerchange immediately would cause an early reload with
    // registerType:"autoUpdate" since the SW may already be in waiting state.
    setTimeout(() => {
      const doReload = () => window.location.reload();

      // Tell the SW to skip waiting and take control
      updateServiceWorker(true);

      // Reload as soon as the new SW takes control
      navigator.serviceWorker?.addEventListener("controllerchange", doReload, { once: true });

      // Hard fallback: force reload after 1.5s regardless (covers: no SW, already active, etc.)
      setTimeout(doReload, 1500);
    }, 3500);
  };

  const handleDismiss = () => {
    // Intentionally do NOT call markSeen() here.
    // The popup will reappear every time the user opens the PWA
    // until they actually click "Update".
    setVisible(false);
  };

  const t = LABELS[lang];

  return (
    <>
      {/* Full-screen update animation */}
      {updating && <UpdateScreen lang={lang} />}

      {/* Popup toast */}
      {visible && !updating && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 500,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            padding: `0 16px max(20px, env(safe-area-inset-bottom, 20px))`,
            pointerEvents: "none",
          }}
        >
          {/* Backdrop blur tap-through layer */}
          <div
            onClick={handleDismiss}
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "auto",
            }}
          />

          <div
            style={{
              width: "100%",
              maxWidth: 400,
              borderRadius: 20,
              padding: "0 0 4px",
              overflow: "hidden",
              background: "rgba(12,9,22,0.97)",
              border: "1px solid rgba(255,255,255,0.1)",
              boxShadow: "0 -2px 60px rgba(0,0,0,0.7), 0 0 0 1px rgba(var(--club-primary-rgb),0.12)",
              backdropFilter: "blur(24px)",
              pointerEvents: "auto",
              animation: "fcUpPopupIn 0.4s cubic-bezier(0.34,1.56,0.64,1) both",
              position: "relative",
            }}
          >
            {/* Top accent bar */}
            <div
              style={{
                height: 3,
                background: "linear-gradient(90deg, var(--club-primary), rgba(var(--club-primary-rgb),0.3))",
              }}
            />

            <div style={{ padding: "16px 16px 12px" }}>
              {/* Header row */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
                {/* Icon */}
                <div
                  style={{
                    flexShrink: 0,
                    width: 42,
                    height: 42,
                    borderRadius: 12,
                    background: "rgba(var(--club-primary-rgb),0.15)",
                    border: "1px solid rgba(var(--club-primary-rgb),0.25)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    animation: "fcUpPulse 2s ease-in-out infinite",
                  }}
                >
                  ⚡
                </div>

                {/* Text */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p
                    style={{
                      color: "#fff",
                      fontSize: 14,
                      fontWeight: 700,
                      margin: 0,
                      lineHeight: 1.2,
                    }}
                  >
                    {t.title}
                  </p>
                  <p
                    style={{
                      color: "rgba(255,255,255,0.45)",
                      fontSize: 12,
                      margin: "4px 0 0",
                      lineHeight: 1.4,
                    }}
                  >
                    {t.body}
                  </p>
                </div>
              </div>

              {/* Buttons */}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={handleDismiss}
                  style={{
                    flex: 1,
                    padding: "11px 0",
                    borderRadius: 12,
                    border: "1px solid rgba(255,255,255,0.08)",
                    background: "rgba(255,255,255,0.05)",
                    color: "rgba(255,255,255,0.35)",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "opacity 0.15s",
                  }}
                >
                  {t.dismiss}
                </button>
                <button
                  onClick={handleUpdate}
                  style={{
                    flex: 2,
                    padding: "11px 0",
                    borderRadius: 12,
                    border: "none",
                    background: "var(--club-primary)",
                    color: "#fff",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 4px 20px rgba(var(--club-primary-rgb),0.4)",
                    transition: "transform 0.12s, opacity 0.15s",
                  }}
                  onMouseDown={(e) => (e.currentTarget.style.transform = "scale(0.97)")}
                  onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
                >
                  {t.btn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
