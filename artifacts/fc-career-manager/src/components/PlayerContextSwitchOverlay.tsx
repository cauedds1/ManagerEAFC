import { useEffect, useRef } from "react";

const G = "#00e676";

/**
 * Full-screen cinematic transition when switching Club ⇄ National team.
 * The screen darkens, the source crest flips/fades out and the target crest
 * flips/scales in with a glow, then `onDone` fires to reveal the new context.
 * Tap anywhere to skip.
 */
export function PlayerContextSwitchOverlay({ fromLogo, toLogo, toLabel, accent = G, onDone }: {
  fromLogo?: string; toLogo?: string; toLabel: string; accent?: string; onDone: () => void;
}) {
  // Hold the latest onDone in a ref so parent re-renders during the animation
  // can't reset the timer (which would silently extend the input-blocking
  // overlay past the visible animation).
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const firedRef = useRef(false);
  const fire = () => { if (!firedRef.current) { firedRef.current = true; onDoneRef.current(); } };
  useEffect(() => {
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = setTimeout(fire, reduced ? 250 : 1150);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const Crest = ({ logo }: { logo?: string }) => (
    logo
      ? <img src={logo} alt="" style={{ width: 132, height: 132, objectFit: "contain", filter: `drop-shadow(0 0 26px ${accent}66)` }} />
      : <div style={{ width: 132, height: 132, borderRadius: 28, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>🏳️</div>
  );

  return (
    <div onClick={fire} style={{ position: "fixed", inset: 0, zIndex: 300, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 26, animation: "ctxDim 1.15s ease forwards", pointerEvents: "all", cursor: "pointer" }}>
      <style>{`
        @keyframes ctxDim { 0%{background:rgba(9,9,15,0)} 18%{background:rgba(9,9,15,0.94)} 82%{background:rgba(9,9,15,0.94)} 100%{background:rgba(9,9,15,0)} }
        @keyframes ctxOut { 0%{opacity:0;transform:scale(0.6) rotateY(0deg)} 14%{opacity:1;transform:scale(1) rotateY(0deg)} 40%{opacity:1;transform:scale(1.04) rotateY(0deg)} 52%{opacity:0;transform:scale(0.8) rotateY(90deg)} 100%{opacity:0} }
        @keyframes ctxIn { 0%{opacity:0} 48%{opacity:0;transform:scale(0.8) rotateY(-90deg)} 62%{opacity:1;transform:scale(1.05) rotateY(0deg)} 78%{transform:scale(1) rotateY(0deg)} 88%{opacity:1;transform:scale(1)} 100%{opacity:0;transform:scale(0.94)} }
        @keyframes ctxLabel { 0%,55%{opacity:0;transform:translateY(8px)} 68%{opacity:1;transform:translateY(0)} 88%{opacity:1} 100%{opacity:0} }
        @keyframes ctxRing { 0%,50%{opacity:0;transform:scale(0.4)} 66%{opacity:0.7;transform:scale(1)} 100%{opacity:0;transform:scale(1.5)} }
      `}</style>

      <div style={{ position: "relative", width: 160, height: 160, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {/* Expanding ring at the swap moment */}
        <div style={{ position: "absolute", width: 150, height: 150, borderRadius: "50%", border: `2px solid ${accent}`, animation: "ctxRing 1.15s ease forwards" }} />
        {/* Outgoing crest */}
        <div style={{ position: "absolute", animation: "ctxOut 1.15s ease forwards", backfaceVisibility: "hidden" }}><Crest logo={fromLogo} /></div>
        {/* Incoming crest */}
        <div style={{ position: "absolute", opacity: 0, animation: "ctxIn 1.15s ease forwards", backfaceVisibility: "hidden" }}><Crest logo={toLogo} /></div>
      </div>

      <div style={{ animation: "ctxLabel 1.15s ease forwards", textAlign: "center" }}>
        <div style={{ color: "white", fontWeight: 900, fontSize: 22, letterSpacing: "-0.02em" }}>{toLabel}</div>
      </div>
    </div>
  );
}
