import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/hooks/useLang";
import { WHATS_NEW } from "@/lib/i18n";

const WHATS_NEW_VERSION = "2026-06";
const STORAGE_KEY = "fc_whats_new_seen";

export function WhatsNewModal() {
  const [lang] = useLang();
  const t = WHATS_NEW[lang];
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) !== WHATS_NEW_VERSION) {
        setVisible(true);
      }
    } catch {}
  }, []);

  const handleDismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, WHATS_NEW_VERSION);
    } catch {}
    setVisible(false);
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
        className="fixed inset-0 z-[250] flex items-center justify-center px-4"
        style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(10px)" }}
        onClick={handleDismiss}
      >
        {/* Card */}
        <div
          className="fc-whats-new-card w-full max-w-sm rounded-3xl p-6 relative"
          style={{
            background: "rgba(10,10,18,0.98)",
            border: "1px solid rgba(255,255,255,0.1)",
            boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close button */}
          <button
            onClick={handleDismiss}
            className="absolute top-4 right-4 w-7 h-7 rounded-full flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"
            style={{ background: "rgba(255,255,255,0.06)" }}
          >
            ✕
          </button>

          {/* Icon */}
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
            style={{ background: "rgba(0,230,118,0.1)", border: "1px solid rgba(0,230,118,0.2)" }}
          >
            <span style={{ fontSize: 26 }}>🚀</span>
          </div>

          {/* Title */}
          <h2 className="text-white font-black text-lg mb-4">{t.title}</h2>

          {/* Items */}
          <ul className="space-y-3 mb-6">
            {t.items.map((item, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="text-sm leading-relaxed text-white/75 flex-1">{item.text}</span>
                {item.badge && (
                  <span
                    className="flex-shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full mt-0.5"
                    style={{
                      background: "linear-gradient(135deg,#a78bfa,#7c3aed)",
                      color: "#fff",
                      letterSpacing: "0.03em",
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </li>
            ))}
          </ul>

          {/* CTA button */}
          <button
            onClick={handleDismiss}
            className="w-full py-3 rounded-2xl text-sm font-bold transition-all active:scale-95"
            style={{
              background: "rgba(0,230,118,0.12)",
              border: "1px solid rgba(0,230,118,0.3)",
              color: "#00e676",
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
