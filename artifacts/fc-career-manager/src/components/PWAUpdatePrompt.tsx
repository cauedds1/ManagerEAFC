import { useEffect, useState, useRef } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

const LABELS = {
  pt: {
    title: "Atualização disponível",
    body: "Uma nova versão do app está pronta. Atualize para receber as últimas melhorias.",
    btn: "Atualizar agora",
    dismiss: "Depois",
  },
  en: {
    title: "Update available",
    body: "A new version of the app is ready. Update to get the latest improvements.",
    btn: "Update now",
    dismiss: "Later",
  },
  de: {
    title: "Update verfügbar",
    body: "Eine neue Version der App ist bereit. Aktualisiere, um die neuesten Verbesserungen zu erhalten.",
    btn: "Jetzt aktualisieren",
    dismiss: "Später",
  },
};

type Lang = "pt" | "en" | "de";

const PING_KEY = "fc_last_update_ping";
const POLL_INTERVAL_MS = 60_000;
const DISMISS_TIMEOUT_MS = 60_000;
const PING_EXPIRY_MS = 24 * 60 * 60 * 1000; // pop-up expires 24 h after admin triggered it

function getLang(): Lang {
  try {
    const s = localStorage.getItem("fc_lang");
    if (s === "pt" || s === "en" || s === "de") return s;
  } catch {}
  return navigator.language?.startsWith("pt") ? "pt" : "en";
}

export function PWAUpdatePrompt() {
  const [visible, setVisible] = useState(false);
  const [lang] = useState<Lang>(getLang);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingTsRef = useRef<number>(0);

  const { updateServiceWorker } = useRegisterSW({
    onNeedRefresh() {
      show();
    },
    onOfflineReady() {},
  });

  function show() {
    setVisible(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setVisible(false), DISMISS_TIMEOUT_MS);
  }

  // Poll /api/update-ping for admin-triggered updates
  useEffect(() => {
    async function checkPing() {
      try {
        const res = await fetch("/api/update-ping", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json() as { timestamp?: number };
        const ts = data.timestamp ?? 0;
        if (ts === 0) return;

        // Ignore if the admin triggered it more than 24 h ago
        if (Date.now() - ts > PING_EXPIRY_MS) return;

        let seen = 0;
        try { seen = Number(localStorage.getItem(PING_KEY) ?? "0"); } catch {}

        if (ts > seen) {
          // Store the pending timestamp — saved to localStorage only when
          // the user explicitly dismisses or updates. This ensures the popup
          // re-appears if the app was in the background and the user missed it.
          pendingTsRef.current = ts;
          show();
        }
      } catch {}
    }

    checkPing();
    pollRef.current = setInterval(checkPing, POLL_INTERVAL_MS);

    // Re-check when the user returns to the app (e.g. from background)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") checkPing();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  const t = LABELS[lang];

  function markSeen() {
    if (pendingTsRef.current > 0) {
      try { localStorage.setItem(PING_KEY, String(pendingTsRef.current)); } catch {}
    }
  }

  const handleUpdate = () => {
    markSeen();
    setVisible(false);
    updateServiceWorker(true);
  };

  const handleDismiss = () => {
    markSeen();
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-[500] flex justify-center"
      style={{ padding: "0 16px max(20px, env(safe-area-inset-bottom, 20px))" }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-4 flex flex-col gap-3"
        style={{
          background: "rgba(14,12,24,0.97)",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 -4px 40px rgba(0,0,0,0.6), 0 0 0 1px rgba(var(--club-primary-rgb),0.15)",
          backdropFilter: "blur(20px)",
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-lg"
            style={{ background: "rgba(var(--club-primary-rgb),0.15)", border: "1px solid rgba(var(--club-primary-rgb),0.25)" }}
          >
            ✨
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm">{t.title}</p>
            <p className="text-white/50 text-xs mt-0.5 leading-relaxed">{t.body}</p>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleDismiss}
            className="flex-1 py-2.5 rounded-xl text-xs font-semibold transition-all"
            style={{
              background: "rgba(255,255,255,0.06)",
              color: "rgba(255,255,255,0.4)",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            {t.dismiss}
          </button>
          <button
            onClick={handleUpdate}
            className="flex-[2] py-2.5 rounded-xl text-sm font-bold transition-all active:scale-[0.98]"
            style={{
              background: "var(--club-primary)",
              color: "#fff",
              boxShadow: "0 4px 16px rgba(var(--club-primary-rgb),0.35)",
            }}
          >
            {t.btn}
          </button>
        </div>
      </div>
    </div>
  );
}
