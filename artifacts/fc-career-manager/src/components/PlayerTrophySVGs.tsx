import type { Lang } from "@/lib/i18n";

export interface TrophyProps {
  size?: number;
  className?: string;
}

export type Category =
  | "global"
  | "copa-mundo"
  | "champions-league"
  | "europa-league"
  | "premier-league"
  | "la-liga"
  | "bundesliga"
  | "serie-a"
  | "ligue-1"
  | "brasileirao"
  | "mensal"
  | "ea-sports"
  | "outro";

export interface TrophyMeta {
  svg: React.FC<TrophyProps>;
  color: string;
  label: Record<Lang, string>;
  category: Category;
}

/* ─────────────────────────────────────────────────────────────
   HELPER: gold / silver / bronze gradients (unique IDs per component)
───────────────────────────────────────────────────────────── */
function GoldDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`g-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stopColor="#ffe066" />
        <stop offset="40%"  stopColor="#FFD700" />
        <stop offset="70%"  stopColor="#b8860b" />
        <stop offset="100%" stopColor="#FFD700" />
      </linearGradient>
      <linearGradient id={`gs-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%"   stopColor="#fff4a0" />
        <stop offset="50%"  stopColor="#FFD700" />
        <stop offset="100%" stopColor="#8b6914" />
      </linearGradient>
      <radialGradient id={`gr-${id}`} cx="40%" cy="35%" r="60%">
        <stop offset="0%"   stopColor="#fff8c0" />
        <stop offset="40%"  stopColor="#FFD700" />
        <stop offset="100%" stopColor="#8b6914" />
      </radialGradient>
      <linearGradient id={`silver-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stopColor="#e8e8e8" />
        <stop offset="50%"  stopColor="#a0a0a0" />
        <stop offset="100%" stopColor="#c8c8c8" />
      </linearGradient>
    </defs>
  );
}

/* ══════════════════════════════════════════════════════════════
   1. BALLON D'OR — Golden sphere on star pedestal
══════════════════════════════════════════════════════════════ */
export function BallonDorSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="bd" />
      {/* Radiant rays behind ball */}
      {[0,30,60,90,120,150,180,210,240,270,300,330].map((deg, i) => (
        <line key={i}
          x1="24" y1="18"
          x2={24 + Math.cos((deg * Math.PI) / 180) * 22}
          y2={18 + Math.sin((deg * Math.PI) / 180) * 22}
          stroke="#FFD700" strokeWidth="0.6" strokeOpacity="0.25"
        />
      ))}
      {/* Ball */}
      <circle cx="24" cy="17" r="13" fill="url(#gr-bd)" />
      {/* Hex pattern on ball */}
      <circle cx="24" cy="17" r="13" fill="none" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <path d="M16 9 L24 4 L32 9 L32 25 L24 30 L16 25Z" stroke="#8b6914" strokeWidth="0.4" strokeOpacity="0.3" fill="none" />
      <path d="M24 4 L24 30" stroke="#8b6914" strokeWidth="0.4" strokeOpacity="0.3" />
      {/* Star pedestal */}
      <path d="M24 33 L25.8 38.5 L31.5 38.5 L26.9 41.8 L28.7 47.3 L24 44 L19.3 47.3 L21.1 41.8 L16.5 38.5 L22.2 38.5Z"
        fill="url(#gs-bd)" />
      {/* Thin stem */}
      <rect x="22.5" y="30" width="3" height="4" rx="1" fill="url(#gs-bd)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   2. FIFA BEST — Globe with golden ribbon
══════════════════════════════════════════════════════════════ */
export function FIFABestSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="fb" />
      {/* Globe */}
      <circle cx="24" cy="22" r="15" fill="#1a3a6b" stroke="#FFD700" strokeWidth="1.5" />
      {/* Latitude lines */}
      <ellipse cx="24" cy="22" rx="15" ry="5" fill="none" stroke="#FFD700" strokeWidth="0.5" strokeOpacity="0.5" />
      <path d="M9 22 Q24 16 39 22" fill="none" stroke="#FFD700" strokeWidth="0.5" strokeOpacity="0.4" />
      <path d="M9 22 Q24 28 39 22" fill="none" stroke="#FFD700" strokeWidth="0.5" strokeOpacity="0.4" />
      {/* Meridian */}
      <ellipse cx="24" cy="22" rx="6" ry="15" fill="none" stroke="#FFD700" strokeWidth="0.5" strokeOpacity="0.5" />
      {/* Golden ribbon/band */}
      <path d="M12 28 Q24 32 36 28 L36 32 Q24 36 12 32Z" fill="url(#g-fb)" />
      {/* FIFA text area */}
      <path d="M9 20 L39 20" stroke="#FFD700" strokeWidth="0.8" strokeOpacity="0.5" />
      {/* Base */}
      <rect x="18" y="37" width="12" height="3" rx="1.5" fill="url(#gs-fb)" />
      <rect x="15" y="40" width="18" height="3" rx="1.5" fill="url(#gs-fb)" />
      {/* Stem */}
      <rect x="22" y="36" width="4" height="2" fill="url(#gs-fb)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   3. UEFA PLAYER OF THE YEAR — 8-point star with hexagon ring
══════════════════════════════════════════════════════════════ */
export function UEFAPlayerSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="up" />
      {/* Outer hex ring */}
      <polygon points="24,4 31,8 35,15 35,25 31,32 24,36 17,32 13,25 13,15 17,8"
        fill="#001489" stroke="url(#g-up)" strokeWidth="1.5" />
      {/* 8-point star */}
      <path d="M24 9 L26 18 L35 16 L27 22 L35 28 L26 26 L24 35 L22 26 L13 28 L21 22 L13 16 L22 18Z"
        fill="url(#g-up)" />
      {/* Center circle */}
      <circle cx="24" cy="22" r="5" fill="#001489" stroke="url(#g-up)" strokeWidth="1" />
      {/* Base */}
      <rect x="20" y="36" width="8" height="2" rx="1" fill="url(#gs-up)" />
      <rect x="17" y="38" width="14" height="3" rx="1.5" fill="url(#gs-up)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   4. FIFPro WORLD XI — Shield with 11 dots in formation
══════════════════════════════════════════════════════════════ */
export function FIFProXISVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="fp" />
      {/* Shield shape */}
      <path d="M24 3 L40 9 L40 25 Q40 38 24 46 Q8 38 8 25 L8 9Z"
        fill="#1a1a3e" stroke="url(#g-fp)" strokeWidth="1.5" />
      {/* 11 dots in 4-3-3 formation */}
      {/* GK */}
      <circle cx="24" cy="39" r="2.2" fill="url(#g-fp)" />
      {/* DEF x4 */}
      <circle cx="14" cy="33" r="2" fill="url(#g-fp)" />
      <circle cx="20" cy="33" r="2" fill="url(#g-fp)" />
      <circle cx="28" cy="33" r="2" fill="url(#g-fp)" />
      <circle cx="34" cy="33" r="2" fill="url(#g-fp)" />
      {/* MID x3 */}
      <circle cx="17" cy="25" r="2" fill="url(#g-fp)" />
      <circle cx="24" cy="25" r="2" fill="url(#g-fp)" />
      <circle cx="31" cy="25" r="2" fill="url(#g-fp)" />
      {/* ATK x3 */}
      <circle cx="17" cy="17" r="2" fill="url(#g-fp)" />
      <circle cx="24" cy="15" r="2.2" fill="url(#g-fp)" />
      <circle cx="31" cy="17" r="2" fill="url(#g-fp)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   5. PUSKÁS AWARD — Ball in curving trajectory
══════════════════════════════════════════════════════════════ */
export function PuskasSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="pk" />
      {/* Motion trail */}
      <path d="M6 38 Q12 30 20 22 Q28 14 38 10" stroke="#FFD700" strokeWidth="2.5" strokeOpacity="0.3" strokeLinecap="round" />
      <path d="M6 38 Q12 30 20 22 Q28 14 38 10" stroke="#FFD700" strokeWidth="1.5" strokeOpacity="0.5" strokeLinecap="round" strokeDasharray="2 3" />
      {/* Boot silhouette */}
      <path d="M4 42 L4 33 L10 30 L12 36 L18 36 L18 40 L8 42Z" fill="url(#g-pk)" />
      {/* Ball at end of arc */}
      <circle cx="38" cy="10" r="7" fill="url(#gr-pk)" />
      <path d="M33 7 L38 4 L43 7 L43 13 L38 16 L33 13Z" stroke="#8b6914" strokeWidth="0.5" fill="none" strokeOpacity="0.4" />
      <line x1="38" y1="4" x2="38" y2="16" stroke="#8b6914" strokeWidth="0.4" strokeOpacity="0.4" />
      {/* Small sparkles */}
      <circle cx="26" cy="20" r="1" fill="#FFD700" opacity="0.7" />
      <circle cx="20" cy="26" r="0.8" fill="#FFD700" opacity="0.5" />
      <circle cx="32" cy="15" r="0.6" fill="#FFD700" opacity="0.6" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   6. WORLD CUP GOLDEN BALL — Hex-patterned gold sphere
══════════════════════════════════════════════════════════════ */
export function WCGoldenBallSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="wcb" />
      <circle cx="24" cy="21" r="16" fill="url(#gr-wcb)" />
      {/* Hex pattern */}
      <path d="M24 5 L28 13 L36 13 L30 19 L32 27 L24 23 L16 27 L18 19 L12 13 L20 13Z"
        fill="#8b6914" fillOpacity="0.35" />
      <path d="M24 23 L24 37" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <path d="M12 13 L36 13" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.3" />
      <circle cx="24" cy="21" r="16" fill="none" stroke="#fff8c0" strokeWidth="0.8" strokeOpacity="0.4" />
      {/* Pedestal */}
      <rect x="20" y="36" width="8" height="3" rx="1" fill="url(#gs-wcb)" />
      <rect x="17" y="39" width="14" height="4" rx="2" fill="url(#gs-wcb)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   7. GOLDEN BOOT (GENERIC) — Classic football boot
══════════════════════════════════════════════════════════════ */
export function GoldenBootSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="gb" />
      {/* Boot sole */}
      <path d="M8 40 L38 40 L40 44 L6 44Z" fill="url(#g-gb)" />
      {/* Boot studs */}
      <circle cx="13" cy="44" r="1.5" fill="#8b6914" />
      <circle cx="20" cy="44" r="1.5" fill="#8b6914" />
      <circle cx="27" cy="44" r="1.5" fill="#8b6914" />
      <circle cx="34" cy="44" r="1.5" fill="#8b6914" />
      {/* Boot body */}
      <path d="M10 40 L8 24 L12 20 L20 18 L22 12 L26 10 L30 10 L30 16 L24 20 L24 40Z"
        fill="url(#gs-gb)" />
      {/* Boot front */}
      <path d="M24 40 L38 40 L36 34 L24 28Z" fill="url(#g-gb)" />
      {/* Lace line */}
      <path d="M13 24 L20 22 M14 27 L21 25 M15 30 L22 28" stroke="#8b6914" strokeWidth="1" strokeLinecap="round" strokeOpacity="0.6" />
      {/* Shine */}
      <path d="M26 11 Q28 13 28 16" stroke="#fff8c0" strokeWidth="1" strokeOpacity="0.5" strokeLinecap="round" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   8. GOLDEN GLOVE — Goalkeeper glove
══════════════════════════════════════════════════════════════ */
export function GoldenGloveSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="gg" />
      {/* Palm */}
      <path d="M12 44 L12 24 Q12 20 16 18 L16 12 Q16 9 19 9 Q22 9 22 12 L22 18 L24 18 L24 10 Q24 7 27 7 Q30 7 30 10 L30 18 L32 18 L32 12 Q32 9 35 9 Q38 9 38 12 L38 24 Q38 32 32 36 L32 44Z"
        fill="url(#g-gg)" />
      {/* Thumb */}
      <path d="M12 24 L8 28 Q6 32 8 36 Q10 40 12 38 L12 30Z" fill="url(#gs-gg)" />
      {/* Knuckle lines */}
      <path d="M22 18 L22 22 M30 18 L30 22 M38 18 L38 22" stroke="#8b6914" strokeWidth="1" strokeOpacity="0.5" />
      {/* Wrist strap */}
      <rect x="12" y="38" width="20" height="5" rx="2" fill="#8b6914" fillOpacity="0.6" />
      <rect x="14" y="39.5" width="16" height="2" rx="1" fill="#FFD700" fillOpacity="0.5" />
      {/* Shine */}
      <path d="M20 10 Q22 12 22 16" stroke="#fff8c0" strokeWidth="1" strokeOpacity="0.4" strokeLinecap="round" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   9. WC BEST YOUNG PLAYER — Rising star with trail
══════════════════════════════════════════════════════════════ */
export function WCBestYoungSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="by" />
      {/* Trail */}
      <path d="M24 42 L24 22" stroke="#FFD700" strokeWidth="2" strokeOpacity="0.2" strokeLinecap="round" />
      <path d="M18 44 L22 24" stroke="#FFD700" strokeWidth="1" strokeOpacity="0.15" strokeLinecap="round" />
      <path d="M30 44 L26 24" stroke="#FFD700" strokeWidth="1" strokeOpacity="0.15" strokeLinecap="round" />
      {/* Main star */}
      <path d="M24 4 L27 14 L38 14 L29 21 L32 31 L24 25 L16 31 L19 21 L10 14 L21 14Z"
        fill="url(#g-by)" />
      {/* Inner shine */}
      <path d="M24 8 L26 15 L33 15 L27 19 L29 26 L24 22 L19 26 L21 19 L15 15 L22 15Z"
        fill="#fff8c0" fillOpacity="0.4" />
      {/* Small stars */}
      <path d="M38 8 L39 11 L42 11 L40 13 L41 16 L38 14 L35 16 L36 13 L34 11 L37 11Z"
        fill="#FFD700" fillOpacity="0.7" transform="scale(0.7) translate(16, 2)" />
      <circle cx="10" cy="10" r="2" fill="#FFD700" fillOpacity="0.5" />
      <circle cx="40" cy="34" r="1.5" fill="#FFD700" fillOpacity="0.4" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   10. UCL TROPHY (BIG EARS) — Champions League trophy
══════════════════════════════════════════════════════════════ */
export function UCLTrophySVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="ucl" />
      {/* Left ear/handle */}
      <path d="M15 14 Q6 14 6 22 Q6 30 15 30" fill="none" stroke="url(#g-ucl)" strokeWidth="3" strokeLinecap="round" />
      {/* Right ear/handle */}
      <path d="M33 14 Q42 14 42 22 Q42 30 33 30" fill="none" stroke="url(#g-ucl)" strokeWidth="3" strokeLinecap="round" />
      {/* Cup body */}
      <path d="M15 10 L33 10 L33 30 Q33 36 24 38 Q15 36 15 30Z" fill="url(#gs-ucl)" />
      {/* Cup inner shadow */}
      <path d="M17 12 L31 12 L31 28 Q31 33 24 35 Q17 33 17 28Z" fill="#b8860b" fillOpacity="0.3" />
      {/* Lid */}
      <rect x="14" y="8" width="20" height="4" rx="2" fill="url(#g-ucl)" />
      {/* Stem */}
      <rect x="21" y="37" width="6" height="5" fill="url(#gs-ucl)" />
      {/* Base */}
      <rect x="15" y="42" width="18" height="3" rx="1.5" fill="url(#g-ucl)" />
      {/* UCL star */}
      <path d="M24 17 L25.2 20.6 L29 20.6 L26 22.8 L27.2 26.4 L24 24.2 L20.8 26.4 L22 22.8 L19 20.6 L22.8 20.6Z"
        fill="#fff8c0" fillOpacity="0.7" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   11. UCL TOP SCORER — Boot with UCL star
══════════════════════════════════════════════════════════════ */
export function UCLTopScorerSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="uclb" />
      {/* Boot */}
      <path d="M8 42 L36 42 L38 46 L6 46Z" fill="#001489" />
      <path d="M10 42 L8 26 L12 22 L18 20 L20 14 L24 12 L28 12 L28 18 L22 22 L22 42Z" fill="#001489" />
      <path d="M22 42 L36 42 L34 36 L22 30Z" fill="#001489" />
      {/* Gold trim */}
      <path d="M10 42 L8 26 L12 22 L18 20 L20 14 L24 12" stroke="url(#g-uclb)" strokeWidth="1.5" fill="none" />
      <path d="M22 42 L36 42 L34 36" stroke="url(#g-uclb)" strokeWidth="1.5" fill="none" />
      <path d="M8 42 L38 42" stroke="url(#g-uclb)" strokeWidth="1" />
      {/* UCL star badge */}
      <circle cx="36" cy="14" r="10" fill="#001489" stroke="url(#g-uclb)" strokeWidth="1.5" />
      <path d="M36 6 L37.8 11.5 L43.5 11.5 L39 15 L40.8 20.5 L36 17 L31.2 20.5 L33 15 L28.5 11.5 L34.2 11.5Z"
        fill="url(#g-uclb)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   12. EUROPA LEAGUE — Oval trophy with curved handles
══════════════════════════════════════════════════════════════ */
export function EuropaLeagueSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="el" />
      {/* Handles */}
      <path d="M15 14 Q8 18 8 24 Q8 30 15 32" stroke="url(#g-el)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M33 14 Q40 18 40 24 Q40 30 33 32" stroke="url(#g-el)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* Oval cup body */}
      <ellipse cx="24" cy="23" rx="10" ry="13" fill="url(#gs-el)" />
      <ellipse cx="24" cy="23" rx="7" ry="10" fill="#b8860b" fillOpacity="0.3" />
      {/* Orange accent (EL color) */}
      <ellipse cx="24" cy="23" rx="10" ry="13" fill="none" stroke="#ff6600" strokeWidth="1" strokeOpacity="0.6" />
      {/* Lid */}
      <ellipse cx="24" cy="10" rx="10" ry="3" fill="url(#g-el)" />
      {/* Stem */}
      <rect x="21" y="36" width="6" height="4" fill="url(#gs-el)" />
      {/* Base */}
      <rect x="16" y="40" width="16" height="4" rx="2" fill="url(#g-el)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   13. PICHICHI (LA LIGA) — Bull silhouette
══════════════════════════════════════════════════════════════ */
export function PichichiSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="pch" />
      {/* Bull silhouette on pedestal */}
      {/* Body */}
      <ellipse cx="24" cy="26" rx="13" ry="9" fill="url(#g-pch)" />
      {/* Head */}
      <ellipse cx="36" cy="21" rx="7" ry="6" fill="url(#g-pch)" />
      {/* Horns */}
      <path d="M33 16 Q30 10 26 12" stroke="url(#g-pch)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path d="M39 16 Q42 10 44 13" stroke="url(#g-pch)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      {/* Ear */}
      <ellipse cx="33" cy="18" rx="2" ry="2.5" fill="#8b6914" />
      {/* Legs */}
      <rect x="14" y="33" width="3" height="7" rx="1" fill="url(#gs-pch)" />
      <rect x="19" y="33" width="3" height="7" rx="1" fill="url(#gs-pch)" />
      <rect x="25" y="33" width="3" height="7" rx="1" fill="url(#gs-pch)" />
      <rect x="30" y="33" width="3" height="7" rx="1" fill="url(#gs-pch)" />
      {/* Tail */}
      <path d="M11 25 Q8 22 10 18" stroke="url(#g-pch)" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* Base */}
      <rect x="10" y="40" width="28" height="4" rx="2" fill="url(#g-pch)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   14. ZAMORA TROPHY — Glove with spider web
══════════════════════════════════════════════════════════════ */
export function ZamoraSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="zm" />
      {/* Glove */}
      <path d="M10 44 L10 22 Q10 17 14 15 L14 10 Q14 7 17 7 Q20 7 20 10 L20 15 L22 15 L22 8 Q22 5 25 5 Q28 5 28 8 L28 15 L30 15 L30 10 Q30 7 33 7 Q36 7 36 10 L36 22 Q36 30 30 34 L30 44Z"
        fill="url(#g-zm)" />
      <path d="M10 22 L7 26 Q5 30 7 34 Q9 38 10 36 L10 28Z" fill="url(#gs-zm)" />
      {/* Web pattern */}
      <circle cx="23" cy="18" r="8" fill="none" stroke="#8b6914" strokeWidth="0.6" strokeOpacity="0.5" />
      <circle cx="23" cy="18" r="4" fill="none" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <line x1="23" y1="10" x2="23" y2="26" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <line x1="15" y1="18" x2="31" y2="18" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <line x1="17" y1="12" x2="29" y2="24" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      <line x1="29" y1="12" x2="17" y2="24" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.4" />
      {/* Wrist */}
      <rect x="10" y="38" width="20" height="5" rx="2" fill="#8b6914" fillOpacity="0.5" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   15. PL GOLDEN BOOT — Boot with lion
══════════════════════════════════════════════════════════════ */
export function PLGoldenBootSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="plb" />
      {/* Purple badge */}
      <circle cx="34" cy="12" r="10" fill="#38003c" stroke="url(#g-plb)" strokeWidth="1.5" />
      {/* Lion (simplified) */}
      <path d="M28 9 Q30 6 34 7 Q38 6 40 9 Q42 12 40 15 Q38 18 34 17 Q30 18 28 15 Q26 12 28 9Z"
        fill="url(#g-plb)" />
      <circle cx="31" cy="10" r="1" fill="#38003c" />
      <circle cx="37" cy="10" r="1" fill="#38003c" />
      <path d="M32 13 Q34 15 36 13" stroke="#38003c" strokeWidth="0.8" fill="none" />
      {/* Boot */}
      <path d="M8 44 L36 44 L38 48 L6 48Z" fill="url(#g-plb)" />
      <path d="M10 44 L8 28 L12 24 L18 22 L20 16 L24 14 L26 14 L26 20 L20 24 L20 44Z"
        fill="url(#gs-plb)" />
      <path d="M20 44 L36 44 L34 38 L20 32Z" fill="url(#g-plb)" />
      <path d="M12 28 L18 26 M13 32 L19 30" stroke="#8b6914" strokeWidth="1" strokeOpacity="0.6" strokeLinecap="round" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   16. PL GOLDEN GLOVE — Glove with lion badge
══════════════════════════════════════════════════════════════ */
export function PLGoldenGloveSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="plg" />
      <path d="M10 44 L10 24 Q10 19 14 17 L14 12 Q14 9 17 9 Q20 9 20 12 L20 17 L22 17 L22 10 Q22 7 25 7 Q28 7 28 10 L28 17 L30 17 L30 12 Q30 9 33 9 Q36 9 36 12 L36 24 Q36 32 30 36 L30 44Z"
        fill="url(#g-plg)" />
      <path d="M10 24 L7 28 Q5 32 7 36 Q9 40 10 38 L10 30Z" fill="url(#gs-plg)" />
      {/* PL Lion badge on glove */}
      <circle cx="23" cy="22" r="7" fill="#38003c" stroke="url(#g-plg)" strokeWidth="1" />
      <path d="M19 20 Q21 17 23 18 Q25 17 27 20 Q28 22 27 25 Q25 27 23 26 Q21 27 19 25 Q18 22 19 20Z"
        fill="url(#g-plg)" />
      {/* Strap */}
      <rect x="10" y="38" width="20" height="5" rx="2" fill="#38003c" fillOpacity="0.7" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   17. PL PLAYER OF THE SEASON — Classic trophy with lion
══════════════════════════════════════════════════════════════ */
export function PLPlayerSeasonSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="plps" />
      {/* Lion on top */}
      <path d="M24 3 Q20 3 18 6 Q16 9 18 11 Q20 13 24 13 Q28 13 30 11 Q32 9 30 6 Q28 3 24 3Z"
        fill="url(#g-plps)" />
      <circle cx="21" cy="7" r="0.8" fill="#38003c" />
      <circle cx="27" cy="7" r="0.8" fill="#38003c" />
      <path d="M22 10 Q24 12 26 10" stroke="#38003c" strokeWidth="0.7" fill="none" />
      {/* Handles */}
      <path d="M16 20 Q10 22 10 27 Q10 32 16 32" stroke="url(#g-plps)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M32 20 Q38 22 38 27 Q38 32 32 32" stroke="url(#g-plps)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* Cup */}
      <path d="M16 15 L32 15 L32 35 Q32 39 24 41 Q16 39 16 35Z" fill="url(#gs-plps)" />
      <path d="M18 17 L30 17 L30 33 Q30 37 24 39 Q18 37 18 33Z" fill="#8b6914" fillOpacity="0.25" />
      {/* Crown/lid */}
      <rect x="15" y="13" width="18" height="3" rx="1.5" fill="url(#g-plps)" />
      {/* PL purple stripe */}
      <rect x="16" y="26" width="16" height="3" fill="#38003c" fillOpacity="0.5" />
      {/* Stem + base */}
      <rect x="21" y="41" width="6" height="4" fill="url(#gs-plps)" />
      <rect x="16" y="45" width="16" height="3" rx="1.5" fill="url(#g-plps)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   18. TORJÄGERKANONE (BUNDESLIGA) — Cannon on wheels
══════════════════════════════════════════════════════════════ */
export function TorjaegerkanoneSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="tgk" />
      {/* Wheel left */}
      <circle cx="14" cy="36" r="8" fill="none" stroke="url(#g-tgk)" strokeWidth="3" />
      <circle cx="14" cy="36" r="3" fill="url(#g-tgk)" />
      <line x1="14" y1="28" x2="14" y2="44" stroke="url(#g-tgk)" strokeWidth="1" />
      <line x1="6" y1="36" x2="22" y2="36" stroke="url(#g-tgk)" strokeWidth="1" />
      <line x1="8.5" y1="30.5" x2="19.5" y2="41.5" stroke="url(#g-tgk)" strokeWidth="1" />
      <line x1="19.5" y1="30.5" x2="8.5" y2="41.5" stroke="url(#g-tgk)" strokeWidth="1" />
      {/* Wheel right */}
      <circle cx="36" cy="36" r="8" fill="none" stroke="url(#g-tgk)" strokeWidth="3" />
      <circle cx="36" cy="36" r="3" fill="url(#g-tgk)" />
      <line x1="36" y1="28" x2="36" y2="44" stroke="url(#g-tgk)" strokeWidth="1" />
      <line x1="28" y1="36" x2="44" y2="36" stroke="url(#g-tgk)" strokeWidth="1" />
      {/* Carriage */}
      <rect x="14" y="28" width="22" height="6" rx="2" fill="url(#gs-tgk)" />
      {/* Barrel */}
      <rect x="20" y="20" width="26" height="8" rx="4" fill="url(#g-tgk)" />
      <circle cx="44" cy="24" r="4" fill="url(#g-tgk)" />
      <circle cx="44" cy="24" r="2" fill="#8b6914" />
      {/* Bundesliga red stripe */}
      <rect x="20" y="23" width="26" height="2" fill="#d3010c" fillOpacity="0.5" rx="1" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   19. CAPOCANNONIERE (SERIE A) — Italian-style cannon
══════════════════════════════════════════════════════════════ */
export function CapocannoniereSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="cc" />
      {/* Crown */}
      <path d="M17 10 L17 4 L20 7 L24 3 L28 7 L31 4 L31 10Z" fill="url(#g-cc)" />
      {/* Cannon barrel */}
      <rect x="8" y="22" width="32" height="9" rx="4.5" fill="url(#g-cc)" />
      {/* Muzzle decoration */}
      <circle cx="40" cy="26.5" r="4.5" fill="url(#g-cc)" />
      <circle cx="40" cy="26.5" r="2" fill="#8b6914" />
      {/* Barrel bands */}
      <rect x="14" y="22" width="2" height="9" rx="1" fill="#8b6914" fillOpacity="0.5" />
      <rect x="22" y="22" width="2" height="9" rx="1" fill="#8b6914" fillOpacity="0.5" />
      <rect x="30" y="22" width="2" height="9" rx="1" fill="#8b6914" fillOpacity="0.5" />
      {/* Carriage/base */}
      <rect x="10" y="31" width="26" height="5" rx="2" fill="url(#gs-cc)" />
      {/* Wheels */}
      <circle cx="18" cy="38" r="6" fill="none" stroke="url(#g-cc)" strokeWidth="2.5" />
      <circle cx="18" cy="38" r="2.5" fill="url(#g-cc)" />
      <circle cx="30" cy="38" r="6" fill="none" stroke="url(#g-cc)" strokeWidth="2.5" />
      <circle cx="30" cy="38" r="2.5" fill="url(#g-cc)" />
      {/* Italian colors */}
      <rect x="10" y="33" width="8" height="1.5" fill="#009246" fillOpacity="0.7" />
      <rect x="10" y="34.5" width="8" height="1.5" fill="white" fillOpacity="0.5" />
      <rect x="10" y="36" width="8" height="1.5" fill="#CE2B37" fillOpacity="0.7" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   20. LIGUE 1 PLAYER — Rooster (Gallic Cock)
══════════════════════════════════════════════════════════════ */
export function Ligue1PlayerSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="l1" />
      {/* Trophy base */}
      <rect x="16" y="42" width="16" height="4" rx="2" fill="url(#g-l1)" />
      <rect x="20" y="38" width="8" height="5" fill="url(#gs-l1)" />
      {/* Rooster body */}
      <ellipse cx="24" cy="28" rx="10" ry="12" fill="url(#g-l1)" />
      {/* Wing */}
      <path d="M14 26 Q8 22 10 16 Q16 18 20 24Z" fill="url(#gs-l1)" />
      <path d="M34 26 Q40 22 38 16 Q32 18 28 24Z" fill="url(#gs-l1)" />
      {/* Neck + head */}
      <ellipse cx="24" cy="14" rx="6" ry="8" fill="url(#g-l1)" />
      {/* Comb (crete) */}
      <path d="M21 7 Q22 4 24 6 Q25 3 26 6 Q28 3 28 7" fill="#d32f2f" fillOpacity="0.8" />
      {/* Beak */}
      <path d="M28 14 L34 15 L28 17Z" fill="#ff8f00" />
      {/* Eye */}
      <circle cx="27" cy="12" r="1.5" fill="#1a1a1a" />
      <circle cx="27.5" cy="11.5" r="0.5" fill="white" />
      {/* Wattle */}
      <path d="M26 17 Q28 20 26 21" fill="#d32f2f" fillOpacity="0.7" />
      {/* Legs */}
      <rect x="20" y="38" width="3" height="5" fill="#ff8f00" />
      <rect x="25" y="38" width="3" height="5" fill="#ff8f00" />
      {/* Tail feathers */}
      <path d="M14 28 Q6 20 10 14 Q14 22 18 26Z" fill="url(#g-l1)" fillOpacity="0.7" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   21. BOLA DE PRATA (BRASILEIRÃO) — Silver sphere with flags
══════════════════════════════════════════════════════════════ */
export function BoladePrataSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="bdp" />
      <defs>
        <radialGradient id="silver-ball-bdp" cx="38%" cy="32%" r="60%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="40%" stopColor="#c0c0c0" />
          <stop offset="100%" stopColor="#606060" />
        </radialGradient>
      </defs>
      {/* Ball */}
      <circle cx="24" cy="21" r="15" fill="url(#silver-ball-bdp)" />
      {/* Green stripe */}
      <path d="M10 16 Q24 12 38 16 Q24 20 10 16Z" fill="#009c3b" fillOpacity="0.7" />
      {/* Yellow stripe */}
      <path d="M10 24 Q24 20 38 24 Q24 28 10 24Z" fill="#FFDF00" fillOpacity="0.7" />
      <circle cx="24" cy="21" r="15" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
      {/* Pedestal */}
      <rect x="20" y="35" width="8" height="3" rx="1" fill="url(#gs-bdp)" />
      <rect x="16" y="38" width="16" height="5" rx="2" fill="url(#g-bdp)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   22. PLAYER OF THE MONTH — Calendar + star
══════════════════════════════════════════════════════════════ */
export function POTMSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="potm" />
      {/* Calendar */}
      <rect x="6" y="10" width="36" height="32" rx="4" fill="#1a1a3e" stroke="url(#g-potm)" strokeWidth="1.5" />
      {/* Header */}
      <rect x="6" y="10" width="36" height="9" rx="4" fill="url(#g-potm)" />
      <rect x="6" y="16" width="36" height="3" fill="url(#g-potm)" />
      {/* Ring hooks */}
      <rect x="15" y="6" width="3" height="7" rx="1.5" fill="url(#g-potm)" />
      <rect x="30" y="6" width="3" height="7" rx="1.5" fill="url(#g-potm)" />
      {/* Grid dots */}
      {[19,24,29,34].map((x, i) => (
        [25,30,35].map((y, j) => (
          <circle key={`${i}-${j}`} cx={x} cy={y} r="1.5" fill="rgba(255,255,255,0.2)" />
        ))
      ))}
      {/* Big star overlay */}
      <path d="M24 18 L26.5 25.5 L34.5 25.5 L28 30.5 L30.5 38 L24 33 L17.5 38 L20 30.5 L13.5 25.5 L21.5 25.5Z"
        fill="url(#g-potm)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   23. MAN OF THE MATCH (MOTM) — Player silhouette with rays
══════════════════════════════════════════════════════════════ */
export function MOTMSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="motm" />
      {/* Rays */}
      {[0,45,90,135,180,225,270,315].map((deg, i) => (
        <line key={i}
          x1={24 + Math.cos((deg * Math.PI) / 180) * 10}
          y1={22 + Math.sin((deg * Math.PI) / 180) * 10}
          x2={24 + Math.cos((deg * Math.PI) / 180) * 22}
          y2={22 + Math.sin((deg * Math.PI) / 180) * 22}
          stroke="#FFD700" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.7" />
      ))}
      {/* Player silhouette */}
      {/* Head */}
      <circle cx="24" cy="13" r="6" fill="url(#g-motm)" />
      {/* Body */}
      <path d="M16 22 Q14 30 16 40 L22 40 L22 33 L26 33 L26 40 L32 40 Q34 30 32 22 Q28 18 24 18 Q20 18 16 22Z"
        fill="url(#g-motm)" />
      {/* Arms */}
      <path d="M16 22 L10 32 L13 33 L18 26" fill="url(#gs-motm)" />
      <path d="M32 22 L38 32 L35 33 L30 26" fill="url(#gs-motm)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   24. GOAL OF THE MONTH — Ball in net
══════════════════════════════════════════════════════════════ */
export function GoalOfMonthSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="gom" />
      {/* Net */}
      <rect x="4" y="8" width="40" height="28" rx="2" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
      {/* Net grid */}
      {[11,18,25,32,39].map(x => (
        <line key={x} x1={x} y1="8" x2={x} y2="36" stroke="rgba(255,255,255,0.15)" strokeWidth="0.8" />
      ))}
      {[14,20,26,32].map(y => (
        <line key={y} x1="4" y1={y} x2="44" y2={y} stroke="rgba(255,255,255,0.15)" strokeWidth="0.8" />
      ))}
      {/* Goal posts */}
      <rect x="4" y="6" width="2" height="32" rx="1" fill="white" fillOpacity="0.9" />
      <rect x="42" y="6" width="2" height="32" rx="1" fill="white" fillOpacity="0.9" />
      <rect x="4" y="6" width="40" height="2" rx="1" fill="white" fillOpacity="0.9" />
      {/* Ball in net */}
      <circle cx="26" cy="20" r="9" fill="url(#gr-gom)" />
      <path d="M22 14 L26 11 L30 14 L30 20 L26 23 L22 20Z" fill="#8b6914" fillOpacity="0.3" />
      <line x1="26" y1="11" x2="26" y2="29" stroke="#8b6914" strokeWidth="0.5" strokeOpacity="0.3" />
      {/* Net pressed inward */}
      <path d="M17 18 Q26 22 35 18" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" />
      <path d="M17 26 Q26 30 35 26" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" />
      {/* Ground */}
      <rect x="4" y="36" width="40" height="4" rx="0" fill="#2d5a1b" fillOpacity="0.6" />
      {/* Bottom base */}
      <rect x="8" y="40" width="32" height="5" rx="2" fill="url(#g-gom)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   25. BEST YOUNG / GOLDEN BOY — Diamond ascending
══════════════════════════════════════════════════════════════ */
export function BestYoungSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="bys" />
      <defs>
        <linearGradient id="diamond-bys" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a8edff" />
          <stop offset="30%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#72d4f5" />
          <stop offset="100%" stopColor="#0099cc" />
        </linearGradient>
      </defs>
      {/* Glow */}
      <circle cx="24" cy="24" r="18" fill="#00aaff" fillOpacity="0.08" />
      {/* Trail */}
      <path d="M24 46 L20 38 L24 42 L28 38Z" fill="#FFD700" fillOpacity="0.4" />
      {/* Diamond */}
      <path d="M24 4 L38 18 L24 44 L10 18Z" fill="url(#diamond-bys)" />
      {/* Diamond facets */}
      <path d="M24 4 L10 18 L24 18Z" fill="white" fillOpacity="0.4" />
      <path d="M24 4 L38 18 L24 18Z" fill="white" fillOpacity="0.15" />
      <path d="M10 18 L24 18 L24 44Z" fill="black" fillOpacity="0.1" />
      <path d="M38 18 L24 18 L24 44Z" fill="black" fillOpacity="0.2" />
      <line x1="10" y1="18" x2="38" y2="18" stroke="white" strokeWidth="0.5" strokeOpacity="0.5" />
      {/* Gold base ring */}
      <ellipse cx="24" cy="44" rx="8" ry="2" fill="url(#g-bys)" fillOpacity="0.6" />
      {/* Sparkles */}
      <circle cx="10" cy="8" r="1.5" fill="#FFD700" fillOpacity="0.8" />
      <circle cx="38" cy="10" r="1" fill="#FFD700" fillOpacity="0.6" />
      <path d="M6 20 L8 22 L6 24 L4 22Z" fill="#FFD700" fillOpacity="0.5" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   26. TOTY (Team of the Year) — Golden card
══════════════════════════════════════════════════════════════ */
export function TOTYSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="toty" />
      {/* Card shape */}
      <rect x="8" y="2" width="32" height="44" rx="5" fill="url(#gs-toty)" />
      <rect x="8" y="2" width="32" height="44" rx="5" fill="none" stroke="url(#g-toty)" strokeWidth="2" />
      {/* Inner card */}
      <rect x="11" y="5" width="26" height="38" rx="3" fill="#1a1000" fillOpacity="0.6" />
      {/* OVR area */}
      <rect x="13" y="7" width="22" height="14" rx="2" fill="url(#g-toty)" fillOpacity="0.25" />
      {/* Stars row */}
      {[16, 21, 26, 31, 36].map((x, i) => (
        <path key={i}
          d={`M${x} 25 L${x+1.5} 28 L${x+4} 28 L${x+2} 30 L${x+3} 33 L${x} 31 L${x-3} 33 L${x-2} 30 L${x-4} 28 L${x-1.5} 28Z`}
          fill="url(#g-toty)" transform={`scale(0.5) translate(${x}, 25)`}
        />
      ))}
      {[14, 20, 26, 32].map((x, i) => (
        <circle key={i} cx={x} cy={26} r="1.5" fill="#FFD700" />
      ))}
      {/* TOTY text lines */}
      <rect x="14" y="30" width="20" height="2" rx="1" fill="#FFD700" fillOpacity="0.5" />
      <rect x="17" y="33" width="14" height="2" rx="1" fill="#FFD700" fillOpacity="0.4" />
      <rect x="14" y="36" width="20" height="1.5" rx="0.75" fill="#FFD700" fillOpacity="0.3" />
      {/* Top shine */}
      <path d="M14 8 Q24 6 34 8" stroke="white" strokeWidth="1" strokeOpacity="0.4" strokeLinecap="round" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   27. TOTS (Team of the Season) — Green card
══════════════════════════════════════════════════════════════ */
export function TOTSSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <defs>
        <linearGradient id="g-tots" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#80ff80" />
          <stop offset="50%" stopColor="#00c800" />
          <stop offset="100%" stopColor="#006400" />
        </linearGradient>
      </defs>
      <rect x="8" y="2" width="32" height="44" rx="5" fill="#0a2010" />
      <rect x="8" y="2" width="32" height="44" rx="5" fill="none" stroke="url(#g-tots)" strokeWidth="2" />
      <rect x="11" y="5" width="26" height="38" rx="3" fill="#001a00" fillOpacity="0.7" />
      {/* Sun rays at top */}
      {[0,30,60,90,120,150,180].map((deg, i) => (
        <line key={i}
          x1={24 + Math.cos(((deg - 90) * Math.PI) / 180) * 6}
          y1={14 + Math.sin(((deg - 90) * Math.PI) / 180) * 6}
          x2={24 + Math.cos(((deg - 90) * Math.PI) / 180) * 12}
          y2={14 + Math.sin(((deg - 90) * Math.PI) / 180) * 12}
          stroke="#00e676" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.6" />
      ))}
      <circle cx="24" cy="14" r="5" fill="url(#g-tots)" />
      {/* Season trophy */}
      <path d="M18 24 L30 24 L30 32 Q30 36 24 38 Q18 36 18 32Z" fill="url(#g-tots)" fillOpacity="0.8" />
      <path d="M15 24 Q12 26 12 29 Q12 32 15 33" stroke="url(#g-tots)" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M33 24 Q36 26 36 29 Q36 32 33 33" stroke="url(#g-tots)" strokeWidth="2" fill="none" strokeLinecap="round" />
      <rect x="17" y="22" width="14" height="3" rx="1.5" fill="url(#g-tots)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   28. POTM EA FC — Orange badge
══════════════════════════════════════════════════════════════ */
export function POTMFCSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <defs>
        <linearGradient id="g-potmfc" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffb347" />
          <stop offset="50%" stopColor="#ff6900" />
          <stop offset="100%" stopColor="#cc4400" />
        </linearGradient>
      </defs>
      {/* Outer shield */}
      <path d="M24 2 L42 9 L42 26 Q42 40 24 47 Q6 40 6 26 L6 9Z"
        fill="#1a0800" stroke="url(#g-potmfc)" strokeWidth="2" />
      {/* Inner shield */}
      <path d="M24 7 L38 13 L38 26 Q38 37 24 43 Q10 37 10 26 L10 13Z"
        fill="url(#g-potmfc)" fillOpacity="0.2" />
      {/* EA letters */}
      <path d="M14 18 L14 30 L22 30 L22 27 L17 27 L17 25 L21 25 L21 22 L17 22 L17 21 L22 21 L22 18Z"
        fill="url(#g-potmfc)" />
      <path d="M25 18 L25 30 L29 30 Q34 30 34 24 Q34 18 29 18Z M28 21 L29 21 Q31 21 31 24 Q31 27 29 27 L28 27Z"
        fill="url(#g-potmfc)" />
      {/* Stars at bottom */}
      <circle cx="18" cy="36" r="2" fill="url(#g-potmfc)" />
      <circle cx="24" cy="38" r="2.5" fill="url(#g-potmfc)" />
      <circle cx="30" cy="36" r="2" fill="url(#g-potmfc)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   29. TEAM TROPHY (Generic cup)
══════════════════════════════════════════════════════════════ */
export function TeamTrophySVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="tt" />
      {/* Handles */}
      <path d="M15 12 Q8 15 8 22 Q8 29 15 30" stroke="url(#g-tt)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M33 12 Q40 15 40 22 Q40 29 33 30" stroke="url(#g-tt)" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* Cup */}
      <path d="M15 8 L33 8 L35 30 Q35 36 24 38 Q13 36 13 30Z" fill="url(#gs-tt)" />
      {/* Inner */}
      <path d="M17 10 L31 10 L33 28 Q33 34 24 36 Q15 34 15 28Z" fill="#8b6914" fillOpacity="0.3" />
      {/* Lid */}
      <rect x="14" y="6" width="20" height="4" rx="2" fill="url(#g-tt)" />
      {/* Star on cup */}
      <path d="M24 18 L25.5 22.5 L30 22.5 L26.5 25.5 L28 30 L24 27 L20 30 L21.5 25.5 L18 22.5 L22.5 22.5Z"
        fill="#fff8c0" fillOpacity="0.6" />
      {/* Stem */}
      <rect x="21" y="37" width="6" height="5" fill="url(#gs-tt)" />
      {/* Base */}
      <rect x="15" y="42" width="18" height="4" rx="2" fill="url(#g-tt)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   30. MEDAL (Individual)
══════════════════════════════════════════════════════════════ */
export function MedalSVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="md" />
      {/* Ribbon */}
      <path d="M18 4 L24 14 L30 4" fill="none" stroke="#c0392b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 4 L24 14 L30 4" fill="none" stroke="#e74c3c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {/* Ribbon stripes */}
      <path d="M18 4 L22 12" stroke="white" strokeWidth="1" strokeOpacity="0.4" />
      <path d="M30 4 L26 12" stroke="white" strokeWidth="1" strokeOpacity="0.4" />
      {/* Medal circle */}
      <circle cx="24" cy="32" r="14" fill="url(#gs-md)" />
      <circle cx="24" cy="32" r="11" fill="url(#gr-md)" />
      <circle cx="24" cy="32" r="11" fill="none" stroke="#8b6914" strokeWidth="0.8" strokeOpacity="0.5" />
      {/* Star in medal */}
      <path d="M24 22 L26 27.5 L32 27.5 L27.5 31 L29.5 36.5 L24 33 L18.5 36.5 L20.5 31 L16 27.5 L22 27.5Z"
        fill="#fff8c0" fillOpacity="0.7" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   31. UCL PLAYER OF THE WEEK — Badge
══════════════════════════════════════════════════════════════ */
export function UCLPOTWSvg({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <GoldDefs id="upotw" />
      {/* Circular badge */}
      <circle cx="24" cy="24" r="21" fill="#001489" stroke="url(#g-upotw)" strokeWidth="2" />
      <circle cx="24" cy="24" r="17" fill="none" stroke="#FFD700" strokeWidth="0.8" strokeOpacity="0.4" />
      {/* UCL stars ring */}
      {Array.from({ length: 8 }).map((_, i) => {
        const angle = (i * 45 - 90) * (Math.PI / 180);
        const x = 24 + Math.cos(angle) * 14;
        const y = 24 + Math.sin(angle) * 14;
        return <circle key={i} cx={x} cy={y} r="1.5" fill="#FFD700" />;
      })}
      {/* Central star */}
      <path d="M24 12 L26.5 19.5 L34.5 19.5 L28 24.5 L30.5 32 L24 27 L17.5 32 L20 24.5 L13.5 19.5 L21.5 19.5Z"
        fill="url(#g-upotw)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   32. CUSTOM — Green starburst
══════════════════════════════════════════════════════════════ */
export function CustomTrophySVG({ size = 48 }: TrophyProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
      <defs>
        <radialGradient id="gr-custom" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#80ffb0" />
          <stop offset="50%" stopColor="#00e676" />
          <stop offset="100%" stopColor="#00874a" />
        </radialGradient>
      </defs>
      {/* 12-point starburst */}
      <path d="M24 4 L26.5 10 L30 6 L30 12.5 L36 10 L34 16 L40.5 16 L36 20 L42 22.5 L36 25 L40.5 28 L34 28 L36 34 L30 31.5 L30 38 L26.5 34 L24 40 L21.5 34 L18 38 L18 31.5 L12 34 L14 28 L7.5 28 L12 25 L6 22.5 L12 20 L7.5 16 L14 16 L12 10 L18 12.5 L18 6 L21.5 10Z"
        fill="url(#gr-custom)" />
      {/* Inner circle */}
      <circle cx="24" cy="22.5" r="8" fill="#00874a" fillOpacity="0.5" />
      <circle cx="24" cy="22.5" r="5" fill="rgba(0,230,118,0.3)" />
      {/* Center dot */}
      <circle cx="24" cy="22.5" r="2.5" fill="#80ffb0" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════════════
   REGISTRY — maps awardType → trophy metadata
══════════════════════════════════════════════════════════════ */
export const TROPHY_REGISTRY: Record<string, TrophyMeta> = {
  // ── Global ──────────────────────────────────────────────────────────────
  "ballon-dor":        { svg: BallonDorSVG,      color: "#FFD700", category: "global",           label: { pt: "Bola de Ouro",                  en: "Ballon d'Or",                de: "Ballon d'Or",              es: "Balón de Oro" } },
  "fifa-best":         { svg: FIFABestSVG,        color: "#FFD700", category: "global",           label: { pt: "The Best FIFA",                 en: "The Best FIFA",              de: "The Best FIFA",            es: "The Best FIFA" } },
  "uefa-player":       { svg: UEFAPlayerSVG,      color: "#4d79ff", category: "global",           label: { pt: "UEFA Melhor Jogador",           en: "UEFA Player of the Year",    de: "UEFA Spieler des Jahres",  es: "UEFA Mejor Jugador" } },
  "fifpro-xi":         { svg: FIFProXISVG,        color: "#FFD700", category: "global",           label: { pt: "FIFPro World XI",               en: "FIFPro World XI",            de: "FIFPro World XI",          es: "FIFPro World XI" } },
  "puskas":            { svg: PuskasSVG,           color: "#FFD700", category: "global",           label: { pt: "Prêmio Puskás",                 en: "Puskás Award",               de: "Puskás Award",             es: "Premio Puskás" } },
  // ── Copa do Mundo ────────────────────────────────────────────────────────
  "wc-golden-ball":    { svg: WCGoldenBallSVG,    color: "#FFD700", category: "copa-mundo",       label: { pt: "Bola de Ouro Copa do Mundo",    en: "World Cup Golden Ball",      de: "WM Goldener Ball",         es: "Balón de Oro Copa Mundial" } },
  "wc-golden-boot":    { svg: GoldenBootSVG,      color: "#FFD700", category: "copa-mundo",       label: { pt: "Chuteira de Ouro Copa do Mundo",en: "World Cup Golden Boot",      de: "WM Goldener Schuh",        es: "Bota de Oro Copa Mundial" } },
  "wc-golden-glove":   { svg: GoldenGloveSVG,     color: "#FFD700", category: "copa-mundo",       label: { pt: "Luva de Ouro Copa do Mundo",    en: "World Cup Golden Glove",     de: "WM Goldener Handschuh",    es: "Guante de Oro Copa Mundial" } },
  "wc-best-young":     { svg: WCBestYoungSVG,     color: "#a0cfff", category: "copa-mundo",       label: { pt: "Melhor Jovem Copa do Mundo",    en: "WC Best Young Player",       de: "WM Bester Junger Spieler", es: "Mejor Joven Copa Mundial" } },
  // ── UEFA Champions League ────────────────────────────────────────────────
  "ucl-trophy":        { svg: UCLTrophySVG,        color: "#c9a227", category: "champions-league", label: { pt: "Melhor Jogador Champions League",en: "UCL Player of Tournament",   de: "CL Spieler des Turniers",  es: "Mejor Jugador Champions" } },
  "ucl-top-scorer":    { svg: UCLTopScorerSVG,    color: "#c9a227", category: "champions-league", label: { pt: "Artilheiro Champions League",   en: "UCL Top Scorer",             de: "CL Torschützenkönig",      es: "Máximo Goleador Champions" } },
  "ucl-potw":          { svg: UCLPOTWSvg,          color: "#4d79ff", category: "champions-league", label: { pt: "Jogador da Semana UCL",         en: "UCL Player of the Week",     de: "CL Spieler der Woche",     es: "Jugador de la Semana UCL" } },
  // ── UEFA Europa League ───────────────────────────────────────────────────
  "europa-league":     { svg: EuropaLeagueSVG,    color: "#ff6600", category: "europa-league",    label: { pt: "Melhor Jogador Europa League",  en: "Europa League Best Player",  de: "EL Bester Spieler",        es: "Mejor Jugador Europa League" } },
  // ── Premier League ───────────────────────────────────────────────────────
  "golden-boot-pl":    { svg: PLGoldenBootSVG,    color: "#9b00e8", category: "premier-league",   label: { pt: "Golden Boot – Premier League",  en: "PL Golden Boot",             de: "PL Goldener Schuh",        es: "Bota de Oro – Premier League" } },
  "golden-glove-pl":   { svg: PLGoldenGloveSVG,   color: "#9b00e8", category: "premier-league",   label: { pt: "Golden Glove – Premier League", en: "PL Golden Glove",            de: "PL Goldener Handschuh",    es: "Guante de Oro – Premier League" } },
  "pl-player-season":  { svg: PLPlayerSeasonSVG,  color: "#9b00e8", category: "premier-league",   label: { pt: "Jogador da Temporada PL",       en: "PL Player of the Season",    de: "PL Spieler der Saison",    es: "Jugador de la Temporada PL" } },
  // ── La Liga ──────────────────────────────────────────────────────────────
  "pichichi":          { svg: PichichiSVG,         color: "#FFD700", category: "la-liga",          label: { pt: "Pichichi – La Liga",            en: "Pichichi – La Liga",         de: "Pichichi – La Liga",       es: "Pichichi – La Liga" } },
  "zamora":            { svg: ZamoraSVG,           color: "#c0c0c0", category: "la-liga",          label: { pt: "Troféu Zamora – La Liga",       en: "Zamora Trophy – La Liga",    de: "Zamora-Pokal – La Liga",   es: "Trofeo Zamora – La Liga" } },
  // ── Bundesliga ───────────────────────────────────────────────────────────
  "torjaegerkanone":   { svg: TorjaegerkanoneSVG, color: "#d3010c", category: "bundesliga",       label: { pt: "Torjägerkanone – Bundesliga",   en: "Torjägerkanone – Bundesliga",de: "Torjägerkanone",           es: "Torjägerkanone – Bundesliga" } },
  // ── Serie A ──────────────────────────────────────────────────────────────
  "capocannoniere":    { svg: CapocannoniereSVG,  color: "#003f9e", category: "serie-a",          label: { pt: "Capocannoniere – Serie A",      en: "Capocannoniere – Serie A",   de: "Capocannoniere – Serie A", es: "Capocannoniere – Serie A" } },
  // ── Ligue 1 ──────────────────────────────────────────────────────────────
  "ligue1-player":     { svg: Ligue1PlayerSVG,    color: "#E20A13", category: "ligue-1",          label: { pt: "Melhor Jogador Ligue 1",        en: "Ligue 1 Best Player",        de: "Ligue 1 Bester Spieler",   es: "Mejor Jugador Ligue 1" } },
  // ── Brasileirão ──────────────────────────────────────────────────────────
  "bola-de-prata":     { svg: BoladePrataSVG,     color: "#c0c0c0", category: "brasileirao",      label: { pt: "Bola de Prata – Brasileirão",   en: "Bola de Prata – Brasileirão",de: "Bola de Prata",            es: "Bola de Plata – Brasileirão" } },
  // ── Mensal / Partida ─────────────────────────────────────────────────────
  "potm":              { svg: POTMSvg,             color: "#FFD700", category: "mensal",           label: { pt: "Jogador do Mês",                en: "Player of the Month",        de: "Spieler des Monats",       es: "Jugador del Mes" } },
  "motm":              { svg: MOTMSvg,             color: "#00e676", category: "mensal",           label: { pt: "Melhor em Campo (MOTM)",        en: "Man of the Match",           de: "Bester Spieler (MOTM)",    es: "Mejor en Cancha" } },
  "goal-of-month":     { svg: GoalOfMonthSVG,     color: "#FFD700", category: "mensal",           label: { pt: "Gol do Mês",                    en: "Goal of the Month",          de: "Tor des Monats",           es: "Gol del Mes" } },
  "best-young-player": { svg: BestYoungSVG,       color: "#72d4f5", category: "mensal",           label: { pt: "Melhor Jovem / Golden Boy",     en: "Best Young / Golden Boy",    de: "Bester Junger / Golden Boy",es: "Mejor Joven / Golden Boy" } },
  // ── EA Sports FC ─────────────────────────────────────────────────────────
  "toty":              { svg: TOTYSvg,             color: "#FFD700", category: "ea-sports",        label: { pt: "TOTY – EA Sports FC",           en: "TOTY – EA Sports FC",        de: "TOTY – EA Sports FC",      es: "TOTY – EA Sports FC" } },
  "tots":              { svg: TOTSSvg,             color: "#00c800", category: "ea-sports",        label: { pt: "TOTS – EA Sports FC",           en: "TOTS – EA Sports FC",        de: "TOTS – EA Sports FC",      es: "TOTS – EA Sports FC" } },
  "potm-fc":           { svg: POTMFCSvg,           color: "#ff6900", category: "ea-sports",        label: { pt: "POTM – EA Sports FC",           en: "POTM – EA Sports FC",        de: "POTM – EA Sports FC",      es: "POTM – EA Sports FC" } },
  // ── Outros ───────────────────────────────────────────────────────────────
  "golden-boot-gen":   { svg: GoldenBootSVG,      color: "#FFD700", category: "outro",            label: { pt: "Chuteira de Ouro",              en: "Golden Boot",                de: "Goldener Schuh",           es: "Bota de Oro" } },
  "golden-glove-gen":  { svg: GoldenGloveSVG,     color: "#c0c0c0", category: "outro",            label: { pt: "Melhor Goleiro",                en: "Best Goalkeeper",            de: "Bester Torhüter",          es: "Mejor Portero" } },
  "team-trophy":       { svg: TeamTrophySVG,       color: "#FFD700", category: "outro",            label: { pt: "Campeão / Copa",                en: "Championship / Cup",         de: "Meisterschaft / Pokal",    es: "Campeón / Copa" } },
  "medal-individual":  { svg: MedalSVG,            color: "#FFD700", category: "outro",            label: { pt: "Prêmio Individual",             en: "Individual Award",           de: "Einzelauszeichnung",       es: "Premio Individual" } },
  "custom":            { svg: CustomTrophySVG,     color: "#00e676", category: "outro",            label: { pt: "Personalizado",                 en: "Custom",                     de: "Benutzerdefiniert",        es: "Personalizado" } },
};

export const CATEGORY_META: Record<Category, { color: string; flag: string; label: Record<Lang, string> }> = {
  "global":           { color: "#FFD700", flag: "🌍", label: { pt: "Global",           en: "Global",            de: "Global",              es: "Global" } },
  "copa-mundo":       { color: "#4caf50", flag: "🌎", label: { pt: "Copa do Mundo",    en: "World Cup",         de: "Weltmeisterschaft",   es: "Copa del Mundo" } },
  "champions-league": { color: "#1a56e8", flag: "⭐", label: { pt: "Champions League", en: "Champions League",  de: "Champions League",    es: "Champions League" } },
  "europa-league":    { color: "#ff6600", flag: "🟠", label: { pt: "Europa League",    en: "Europa League",     de: "Europa League",       es: "Europa League" } },
  "premier-league":   { color: "#9b00e8", flag: "🦁", label: { pt: "Premier League",   en: "Premier League",    de: "Premier League",      es: "Premier League" } },
  "la-liga":          { color: "#FF4B44", flag: "🇪🇸", label: { pt: "La Liga",          en: "La Liga",           de: "La Liga",             es: "La Liga" } },
  "bundesliga":       { color: "#d3010c", flag: "🇩🇪", label: { pt: "Bundesliga",       en: "Bundesliga",        de: "Bundesliga",          es: "Bundesliga" } },
  "serie-a":          { color: "#003f9e", flag: "🇮🇹", label: { pt: "Serie A",          en: "Serie A",           de: "Serie A",             es: "Serie A" } },
  "ligue-1":          { color: "#E20A13", flag: "🇫🇷", label: { pt: "Ligue 1",          en: "Ligue 1",           de: "Ligue 1",             es: "Ligue 1" } },
  "brasileirao":      { color: "#009c3b", flag: "🇧🇷", label: { pt: "Brasileirão",      en: "Brasileirão",       de: "Brasileirão",         es: "Brasileirão" } },
  "mensal":           { color: "#FFD700", flag: "📅", label: { pt: "Mensal / Partida", en: "Monthly / Match",   de: "Monatlich / Spiel",   es: "Mensual / Partido" } },
  "ea-sports":        { color: "#ff6900", flag: "🎮", label: { pt: "EA Sports FC",     en: "EA Sports FC",      de: "EA Sports FC",        es: "EA Sports FC" } },
  "outro":            { color: "#00e676", flag: "🏅", label: { pt: "Outros",           en: "Other",             de: "Sonstige",            es: "Otros" } },
};

// kept for backward-compat — use CATEGORY_META instead
export const CATEGORY_LABELS: Record<Category, Record<Lang, string>> = Object.fromEntries(
  Object.entries(CATEGORY_META).map(([k, v]) => [k, Object.fromEntries(
    (Object.keys(v.label) as Lang[]).map(l => [l, `${v.flag} ${v.label[l]}`])
  )])
) as Record<Category, Record<Lang, string>>;

export const CATEGORY_ORDER: Category[] = [
  "global", "copa-mundo", "champions-league", "europa-league",
  "premier-league", "la-liga", "bundesliga", "serie-a", "ligue-1", "brasileirao",
  "mensal", "ea-sports", "outro",
];
