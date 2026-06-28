import { useState } from "react";
import { getPersonality } from "@/lib/playerPersonalities";

// Personality badge logos. Prefers the raster art at /personalities/<id>.png
// (drop files in public/personalities/); falls back to a built-in SVG emblem
// when the image is missing:
//   diligente → pink, compass/arrow in a disc
//   alma      → cyan, heartbeat in an inner shield
//   rebelde   → lime, star burst

const SHIELD = "M32 4 L55 13 Q59 14.5 59 19 L59 50 Q59 61 32 76 Q5 61 5 50 L5 19 Q5 14.5 9 13 Z";
const INNER_SHIELD = "M32 18 L47 24 L47 40 Q47 49 32 58 Q17 49 17 40 L17 24 Z";
const STAR5 = "M32 18 L36.2 30.2 L49.1 30.4 L38.9 38.2 L42.6 50.6 L32 43.2 L21.4 50.6 L25.2 38.2 L14.9 30.4 L27.8 30.2 Z";
const STAR5_INNER = "M32 29 L33.7 33.7 L38.7 33.8 L34.7 36.9 L36.1 41.7 L32 38.8 L27.9 41.7 L29.3 36.9 L25.3 33.8 L30.4 33.7 Z";

interface Props { id: string; size?: number; }

export function PersonalityLogo({ id, size = 24 }: Props) {
  const p = getPersonality(id);
  const [imgFailed, setImgFailed] = useState(false);
  if (!p) return null;
  const c = p.color;
  const dark = "#0a0a0f";

  // Prefer the uploaded raster logo; fall back to the SVG emblem on error.
  if (!imgFailed) {
    return (
      <img
        src={`/personalities/${p.id}.png`}
        alt=""
        width={size}
        height={Math.round(size * 1.25)}
        style={{ flexShrink: 0, display: "block", objectFit: "contain" }}
        onError={() => setImgFailed(true)}
      />
    );
  }

  let symbol: React.ReactNode = null;
  if (p.id === "diligente") {
    symbol = (
      <>
        <circle cx="32" cy="35" r="15" fill={c} />
        <path d="M32 23 L40.5 47 L32 41.5 L23.5 47 Z" fill={dark} />
      </>
    );
  } else if (p.id === "alma") {
    symbol = (
      <>
        <path d={INNER_SHIELD} fill={c} />
        <path d="M19 35 L26 35 L29 28.5 L34.5 44 L37.5 35 L45 35" fill="none" stroke={dark} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else {
    symbol = (
      <>
        <path d={STAR5} fill={c} />
        <path d={STAR5_INNER} fill={dark} />
      </>
    );
  }

  return (
    <svg width={size} height={size * 1.25} viewBox="0 0 64 80" style={{ flexShrink: 0, display: "block" }} aria-hidden="true">
      <path d={SHIELD} fill="rgba(0,0,0,0.25)" stroke={c} strokeWidth={3.5} strokeLinejoin="round" />
      {symbol}
    </svg>
  );
}
