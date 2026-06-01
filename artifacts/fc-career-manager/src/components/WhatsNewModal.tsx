import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/hooks/useLang";
import { WHATS_NEW } from "@/lib/i18n";

export const WHATS_NEW_VERSION = "2026-06";
export const WHATS_NEW_STORAGE_KEY = "fc_whats_new_seen";

/** Returns true if the user hasn't dismissed the current version yet. */
export function hasUnseenWhatsNew(): boolean {
  try {
    return localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== WHATS_NEW_VERSION;
  } catch {
    return false;
  }
}

interface WhatsNewModalProps {
  /** Controlled mode: pass open + onClose to drive it from outside.
   *  Uncontrolled (default): self-manages visibility via localStorage. */
  open?: boolean;
  onClose?: () => void;
}

export function WhatsNewModal({ open, onClose }: WhatsNewModalProps = {}) {
  const [lang] = useLang();
  const t = WHATS_NEW[lang];

  // Uncontrolled mode: self-manage via localStorage
  const [autoVisible, setAutoVisible] = useState(false);
  useEffect(() => {
    if (open !== undefined) return; // controlled mode — skip auto-show
    try {
      if (hasUnseenWhatsNew()) setAutoVisible(true);
    } catch {}
  }, [open]);

  const visible = open !== undefined ? open : autoVisible;

  const handleDismiss = () => {
    try {
      localStorage.setItem(WHATS_NEW_STORAGE_KEY, WHATS_NEW_VERSION);
    } catch {}
    if (onClose) {
      onClose();
    } else {
      setAutoVisible(false);
    }
  };

  if (!visible) return null;

  return createPortal(
    <>
      <style>{`
        @keyframes fcWhatsNewIn {
          from { opacity: 0; transform: translateY(20px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0)  scale(1); }
        }
        .fc-whats-new-card {
          animation: fcWhatsNewIn 0.28s cubic-bezier(0.22,1,0.36,1) both;
        }
      `}</style>

      {/* Backdrop */}
      <div
        style={{
          position: "fixed", inset: 0, zIndex: 250,
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "0 16px",
          background: "rgba(0,0,0,0.78)", backdropFilter: "blur(10px)",
        }}
        onClick={handleDismiss}
      >
        {/* Card */}
        <div
          className="fc-whats-new-card"
          style={{
            width: "100%", maxWidth: 384, borderRadius: 24, padding: 24,
            position: "relative",
            background: "rgba(10,10,18,0.98)",
            border: "1px solid rgba(255,255,255,0.1)",
            boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close button */}
          <button
            onClick={handleDismiss}
            style={{
              position: "absolute", top: 14, right: 14,
              width: 28, height: 28, borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(255,255,255,0.06)", border: "none", cursor: "pointer",
              color: "rgba(255,255,255,0.4)", fontSize: 13, lineHeight: 1,
            }}
          >
            ✕
          </button>

          {/* Header row */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 16, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(0,230,118,0.1)", border: "1px solid rgba(0,230,118,0.2)",
            }}>
              <span style={{ fontSize: 24 }}>🚀</span>
            </div>
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", color: "#00e676", marginBottom: 3 }}>
                {WHATS_NEW_VERSION}
              </p>
              <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1.2, margin: 0 }}>
                {t.title}
              </h2>
            </div>
          </div>

          {/* Items */}
          <ul style={{ listStyle: "none", margin: "0 0 20px", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {t.items.map((item, i) => (
              <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <span style={{ fontSize: 13, lineHeight: 1.55, color: "rgba(255,255,255,0.75)", flex: 1 }}>
                  {item.text}
                </span>
                {item.badge && (
                  <span style={{
                    flexShrink: 0, fontSize: 9, fontWeight: 900,
                    padding: "2px 7px", borderRadius: 999, marginTop: 2,
                    background: "linear-gradient(135deg,#a78bfa,#7c3aed)",
                    color: "#fff", letterSpacing: "0.04em",
                  }}>
                    {item.badge}
                  </span>
                )}
              </li>
            ))}
          </ul>

          {/* CTA button */}
          <button
            onClick={handleDismiss}
            style={{
              width: "100%", padding: "13px 0", borderRadius: 16,
              fontSize: 13, fontWeight: 700, cursor: "pointer",
              background: "rgba(0,230,118,0.12)",
              border: "1px solid rgba(0,230,118,0.3)",
              color: "#00e676",
              transition: "opacity 0.15s",
            }}
          >
            {t.btn}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
