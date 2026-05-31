import { useState, useEffect } from "react";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { useLang } from "@/hooks/useLang";
import { useIsMobile } from "@/hooks/use-mobile";
import { INSTALL_BANNER } from "@/lib/i18n";

const DISMISS_KEY = "fc-pwa-install-dismissed";
const DISMISS_MS = 7 * 24 * 3600 * 1000;

function isSafariBrowser(): boolean {
  return /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/.test(navigator.userAgent);
}

export function PWAInstallBanner() {
  const { status, canInstall, installing, install } = usePWAInstall();
  const [lang] = useLang();
  const isMobile = useIsMobile();
  const [visible, setVisible] = useState(false);
  const [animIn, setAnimIn] = useState(false);
  const t = INSTALL_BANNER[lang] ?? INSTALL_BANNER["pt"];

  useEffect(() => {
    if (!isMobile) return;
    if (status !== "ios" && status !== "android") return;
    try {
      const dismissed = localStorage.getItem(DISMISS_KEY);
      if (dismissed && Date.now() - Number(dismissed) < DISMISS_MS) return;
    } catch {}
    const timer = setTimeout(() => {
      setVisible(true);
      requestAnimationFrame(() => setAnimIn(true));
    }, 3000);
    return () => clearTimeout(timer);
  }, [isMobile, status]);

  const dismiss = () => {
    setAnimIn(false);
    setTimeout(() => setVisible(false), 380);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
  };

  const handleInstall = async () => {
    const result = await install();
    if (result === "accepted") dismiss();
  };

  if (!visible) return null;

  const isIOS = status === "ios";
  const safariOK = !isIOS || isSafariBrowser();

  return (
    <div
      aria-modal="true"
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 9900,
        transform: animIn ? "translateY(0)" : "translateY(110%)",
        transition: "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div style={{
        margin: "0 8px 8px",
        borderRadius: 20,
        background: "#101310",
        border: "1px solid rgba(0,230,118,0.14)",
        boxShadow: "0 -8px 48px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)",
        overflow: "hidden",
      }}>
        {/* top accent line */}
        <div style={{ height: 2, background: "linear-gradient(90deg, #00e676 0%, #00c896 100%)" }} />

        <div style={{ padding: "16px 16px 18px" }}>

          {/* Header: icon + title + close */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14, gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
              <div style={{ width: 44, height: 44, borderRadius: 13, background: "rgba(0,230,118,0.09)", border: "1px solid rgba(0,230,118,0.18)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="#00e676" strokeWidth={1.3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c-.317-.159-.69-.159-1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
                </svg>
              </div>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontWeight: 900, fontSize: 15, color: "white", lineHeight: 1.2 }}>{t.title}</p>
                <p style={{ fontSize: 12, color: "rgba(255,255,255,0.42)", marginTop: 2, lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.subtitle}</p>
              </div>
            </div>
            <button
              onClick={dismiss}
              aria-label="Fechar"
              style={{ width: 30, height: 30, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: "rgba(255,255,255,0.38)", flexShrink: 0 }}
            >
              <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Body */}
          {isIOS ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Safari warning if not Safari */}
              {!safariOK && (
                <div style={{ padding: "9px 12px", borderRadius: 10, background: "rgba(245,158,11,0.07)", border: "1px solid rgba(245,158,11,0.18)", marginBottom: 2 }}>
                  <p style={{ fontSize: 12, color: "#f59e0b", lineHeight: 1.45 }}>⚠️ {t.iosNote}</p>
                </div>
              )}
              {/* Steps */}
              {([t.iosStep1, t.iosStep2, t.iosStep3] as string[]).map((text, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 24, height: 24, borderRadius: 8, background: "rgba(0,230,118,0.1)", border: "1px solid rgba(0,230,118,0.18)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <span style={{ fontSize: 12, fontWeight: 900, color: "#00e676" }}>{i + 1}</span>
                  </div>
                  <p style={{ fontSize: 13, color: "rgba(255,255,255,0.72)", lineHeight: 1.4 }}>{text}</p>
                </div>
              ))}
              <button
                onClick={dismiss}
                style={{ marginTop: 4, width: "100%", padding: "12px 0", borderRadius: 10, fontWeight: 600, fontSize: 13, color: "rgba(255,255,255,0.42)", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer" }}
              >
                {t.dismissBtn}
              </button>
            </div>
          ) : canInstall ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                onClick={handleInstall}
                disabled={installing}
                style={{ width: "100%", padding: "13px 0", borderRadius: 10, fontWeight: 700, fontSize: 14, color: "#0b0d0b", background: "#00e676", border: "none", cursor: installing ? "not-allowed" : "pointer", boxShadow: "0 4px 18px rgba(0,230,118,0.3)", opacity: installing ? 0.75 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, transition: "opacity 0.15s" }}
              >
                {installing ? (
                  <span className="animate-spin" style={{ display: "inline-block", width: 16, height: 16, border: "2.5px solid rgba(0,0,0,0.2)", borderTopColor: "#0b0d0b", borderRadius: "50%" }} />
                ) : (
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                  </svg>
                )}
                {installing ? "…" : t.installBtn}
              </button>
              <button
                onClick={dismiss}
                style={{ width: "100%", padding: "10px 0", borderRadius: 10, fontWeight: 600, fontSize: 13, color: "rgba(255,255,255,0.38)", background: "transparent", border: "none", cursor: "pointer" }}
              >
                {t.dismissBtn}
              </button>
            </div>
          ) : (
            /* Android without native prompt: manual instructions */
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
                <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.35)" strokeWidth={1.8} style={{ flexShrink: 0, marginTop: 1 }}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                </svg>
                <p style={{ fontSize: 12, color: "rgba(255,255,255,0.48)", lineHeight: 1.55 }}>{t.androidManual}</p>
              </div>
              <button
                onClick={dismiss}
                style={{ width: "100%", padding: "11px 0", borderRadius: 10, fontWeight: 600, fontSize: 13, color: "rgba(255,255,255,0.42)", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer" }}
              >
                {t.dismissBtn}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
