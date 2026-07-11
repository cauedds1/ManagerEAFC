// ─────────────────────────────────────────────────────────────────────────────
// Hand-drawn vector logos for the fictional sponsor brands. Each mark is a
// self-contained 48×48 SVG (background + symbol) with its own palette, so deals
// feel like real commercial partners without depending on any external CDN.
// Unknown keys fall back to a deterministic monogram.
// ─────────────────────────────────────────────────────────────────────────────

interface LogoSpec {
  bg: [string, string];        // gradient stops
  fg: string;                  // symbol color
  draw: (fg: string) => React.ReactNode;
}

const stroke = (fg: string): React.SVGProps<SVGPathElement> => ({
  stroke: fg, strokeWidth: 3.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none",
});

const LOGOS: Record<string, LogoSpec> = {
  // ── Boots ──
  vortex: { // dynamic V cut by speed lines
    bg: ["#0f172a", "#1e3a5f"], fg: "#38bdf8",
    draw: (fg) => (<>
      <path d="M12 14 L24 36 L36 14" {...stroke(fg)} strokeWidth={4.4} />
      <path d="M8 19 H17 M31 19 H40" {...stroke(fg)} strokeWidth={2.4} opacity={0.65} />
      <path d="M11 24 H18 M30 24 H37" {...stroke(fg)} strokeWidth={2.4} opacity={0.35} />
    </>),
  },
  strida: { // wing stride
    bg: ["#1c1917", "#3f2d1d"], fg: "#fb923c",
    draw: (fg) => (<>
      <path d="M9 30 Q20 26 38 14 Q30 26 18 31 Z" fill={fg} />
      <path d="M12 35 Q22 32 33 26" {...stroke(fg)} strokeWidth={2.6} opacity={0.7} />
    </>),
  },
  rapace: { // raptor beak chevrons
    bg: ["#171123", "#33204a"], fg: "#c084fc",
    draw: (fg) => (<>
      <path d="M13 15 L27 24 L13 33" {...stroke(fg)} strokeWidth={4.2} />
      <path d="M24 15 L36 24 L24 33" {...stroke(fg)} strokeWidth={3} opacity={0.55} />
    </>),
  },
  kikk: { // K + ball dot
    bg: ["#052e16", "#14532d"], fg: "#4ade80",
    draw: (fg) => (<>
      <path d="M15 13 V35 M15 24 L29 13 M15 24 L29 35" {...stroke(fg)} strokeWidth={4} />
      <circle cx="35" cy="30" r="4.4" fill={fg} />
    </>),
  },
  // ── Apparel ──
  nordika: { // nordic star
    bg: ["#0b1120", "#1e293b"], fg: "#e2e8f0",
    draw: (fg) => (<>
      <path d="M24 8 L27 21 L40 24 L27 27 L24 40 L21 27 L8 24 L21 21 Z" fill={fg} />
      <circle cx="24" cy="24" r="3" fill="#0b1120" />
    </>),
  },
  urbanoct: { // octagon frame
    bg: ["#18181b", "#3f3f46"], fg: "#facc15",
    draw: (fg) => (<>
      <path d="M18 10 H30 L38 18 V30 L30 38 H18 L10 30 V18 Z" {...stroke(fg)} strokeWidth={3.4} />
      <path d="M18 29 V21 L24 27 L30 21 V29" {...stroke(fg)} strokeWidth={2.8} />
    </>),
  },
  solaria: { // sun rays
    bg: ["#431407", "#7c2d12"], fg: "#fdba74",
    draw: (fg) => (<>
      <circle cx="24" cy="24" r="7" fill={fg} />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return <path key={i} d={`M${24 + Math.cos(a) * 11} ${24 + Math.sin(a) * 11} L${24 + Math.cos(a) * 16} ${24 + Math.sin(a) * 16}`} {...stroke(fg)} strokeWidth={2.8} />;
      })}
    </>),
  },
  loclothes: { // neighbourhood shield
    bg: ["#14532d", "#166534"], fg: "#bbf7d0",
    draw: (fg) => (<>
      <path d="M24 9 L37 13 V25 Q37 34 24 39 Q11 34 11 25 V13 Z" {...stroke(fg)} strokeWidth={3} />
      <path d="M18 22 L23 27 L31 18" {...stroke(fg)} strokeWidth={3.4} />
    </>),
  },
  // ── Energy ──
  voltbull: { // bolt
    bg: ["#1e1b4b", "#312e81"], fg: "#fde047",
    draw: (fg) => <path d="M27 8 L14 27 H23 L20 40 L34 20 H25 Z" fill={fg} />,
  },
  ignis: { // flame
    bg: ["#450a0a", "#7f1d1d"], fg: "#f97316",
    draw: (fg) => (<>
      <path d="M24 9 Q31 17 29 23 Q34 21 34 27 Q34 36 24 38 Q14 36 14 27 Q14 20 20 15 Q19 21 24 22 Q22 15 24 9 Z" fill={fg} />
      <path d="M24 38 Q19 35 21 30 Q24 33 27 30 Q29 35 24 38 Z" fill="#fde047" />
    </>),
  },
  kinetic: { // pulse wave
    bg: ["#042f2e", "#134e4a"], fg: "#2dd4bf",
    draw: (fg) => <path d="M8 24 H16 L20 14 L26 34 L30 24 H40" {...stroke(fg)} strokeWidth={3.6} />,
  },
  // ── Banks ──
  aurea: { // golden arch/column
    bg: ["#1c1917", "#292524"], fg: "#fbbf24",
    draw: (fg) => (<>
      <path d="M11 37 H37 M13 32 H35" {...stroke(fg)} strokeWidth={2.8} />
      <path d="M16 32 V20 M24 32 V18 M32 32 V20" {...stroke(fg)} strokeWidth={3.2} />
      <path d="M11 20 L24 10 L37 20" {...stroke(fg)} strokeWidth={3.2} />
    </>),
  },
  meridian: { // globe meridians
    bg: ["#082f49", "#0c4a6e"], fg: "#7dd3fc",
    draw: (fg) => (<>
      <circle cx="24" cy="24" r="14" {...stroke(fg)} strokeWidth={2.8} />
      <ellipse cx="24" cy="24" rx="6.5" ry="14" {...stroke(fg)} strokeWidth={2.2} />
      <path d="M10 24 H38" {...stroke(fg)} strokeWidth={2.2} />
    </>),
  },
  caixaforte: { // vault door
    bg: ["#1e293b", "#334155"], fg: "#94a3b8",
    draw: (fg) => (<>
      <rect x="11" y="11" width="26" height="26" rx="5" {...stroke(fg)} strokeWidth={3} />
      <circle cx="24" cy="24" r="6.5" {...stroke(fg)} strokeWidth={2.8} />
      <path d="M24 17.5 V13.5 M24 34.5 V30.5 M17.5 24 H13.5 M34.5 24 H30.5" {...stroke(fg)} strokeWidth={2.4} />
    </>),
  },
  // ── Telecom ──
  nexafone: { // signal arcs
    bg: ["#2e1065", "#4c1d95"], fg: "#a78bfa",
    draw: (fg) => (<>
      <circle cx="24" cy="33" r="3.6" fill={fg} />
      <path d="M16 26 Q24 19 32 26" {...stroke(fg)} strokeWidth={3} />
      <path d="M11 19 Q24 8 37 19" {...stroke(fg)} strokeWidth={3} opacity={0.6} />
    </>),
  },
  orbitel: { // orbit + satellite
    bg: ["#0c0a2e", "#1e1b4b"], fg: "#818cf8",
    draw: (fg) => (<>
      <circle cx="24" cy="24" r="7" fill={fg} opacity={0.9} />
      <ellipse cx="24" cy="24" rx="16" ry="7.5" transform="rotate(-22 24 24)" {...stroke(fg)} strokeWidth={2.4} />
      <circle cx="36.5" cy="17" r="2.6" fill={fg} />
    </>),
  },
  linkaza: { // chain links
    bg: ["#083344", "#155e75"], fg: "#67e8f9",
    draw: (fg) => (<>
      <rect x="9" y="19" width="16" height="10" rx="5" {...stroke(fg)} strokeWidth={3} />
      <rect x="23" y="19" width="16" height="10" rx="5" {...stroke(fg)} strokeWidth={3} />
    </>),
  },
  // ── Games ──
  pixelfc: { // pixel football
    bg: ["#172554", "#1e40af"], fg: "#93c5fd",
    draw: (fg) => (<>
      {[[20, 12], [26, 12], [14, 18], [32, 18], [20, 24], [26, 24], [14, 30], [32, 30], [20, 36], [26, 36]].map(([x, y], i) => (
        <rect key={i} x={x - 2.6} y={y - 2.6} width="5.2" height="5.2" rx="1" fill={fg} opacity={i % 3 === 0 ? 1 : 0.7} />
      ))}
    </>),
  },
  hyperplay: { // play button burst
    bg: ["#3b0764", "#6b21a8"], fg: "#e879f9",
    draw: (fg) => (<>
      <path d="M18 13 L34 24 L18 35 Z" fill={fg} />
      <path d="M12 16 V32" {...stroke(fg)} strokeWidth={3} opacity={0.5} />
    </>),
  },
  arcadia: { // joystick
    bg: ["#450a0a", "#881337"], fg: "#fda4af",
    draw: (fg) => (<>
      <rect x="12" y="27" width="24" height="10" rx="5" {...stroke(fg)} strokeWidth={3} />
      <path d="M24 27 V17" {...stroke(fg)} strokeWidth={3.2} />
      <circle cx="24" cy="13.5" r="4.4" fill={fg} />
    </>),
  },
  // ── Auto ──
  veloce: { // speed wing V
    bg: ["#18181b", "#27272a"], fg: "#f87171",
    draw: (fg) => (<>
      <path d="M9 16 L24 34 L39 16 L31 16 L24 25 L17 16 Z" fill={fg} />
      <path d="M15 12 H33" {...stroke(fg)} strokeWidth={2.6} opacity={0.6} />
    </>),
  },
  atlascar: { // horizon road
    bg: ["#052e16", "#065f46"], fg: "#6ee7b7",
    draw: (fg) => (<>
      <circle cx="24" cy="22" r="11" {...stroke(fg)} strokeWidth={2.8} />
      <path d="M13 22 H35" {...stroke(fg)} strokeWidth={2.4} />
      <path d="M20 37 L23 28 H25 L28 37" {...stroke(fg)} strokeWidth={2.8} />
    </>),
  },
  // ── Watches ──
  chronos: { // watch face
    bg: ["#1c1917", "#44403c"], fg: "#e7e5e4",
    draw: (fg) => (<>
      <circle cx="24" cy="24" r="12.5" {...stroke(fg)} strokeWidth={3} />
      <path d="M24 17 V24 L29.5 27" {...stroke(fg)} strokeWidth={2.8} />
      <path d="M19 8.5 H29 M19 39.5 H29" {...stroke(fg)} strokeWidth={3.4} />
    </>),
  },
  tempus: { // hourglass
    bg: ["#292524", "#57534e"], fg: "#fcd34d",
    draw: (fg) => (<>
      <path d="M15 11 H33 M15 37 H33" {...stroke(fg)} strokeWidth={3.2} />
      <path d="M17 11 Q17 20 24 24 Q17 28 17 37 M31 11 Q31 20 24 24 Q31 28 31 37" {...stroke(fg)} strokeWidth={2.8} />
      <path d="M21 33 H27 L24 28 Z" fill={fg} />
    </>),
  },
  // ── Airlines ──
  azimuth: { // compass plane
    bg: ["#0c4a6e", "#075985"], fg: "#bae6fd",
    draw: (fg) => (<>
      <circle cx="24" cy="24" r="13.5" {...stroke(fg)} strokeWidth={2.6} />
      <path d="M18 30 L30 18 L27 28 Z" fill={fg} />
    </>),
  },
  connectair: { // paper plane
    bg: ["#1e3a8a", "#1d4ed8"], fg: "#dbeafe",
    draw: (fg) => (<>
      <path d="M9 22 L39 12 L29 38 L23 27 Z" fill={fg} />
      <path d="M23 27 L39 12" stroke="#1e3a8a" strokeWidth={1.8} fill="none" />
    </>),
  },
  // ── Food ──
  sabor: { // crown
    bg: ["#431407", "#9a3412"], fg: "#fed7aa",
    draw: (fg) => (<>
      <path d="M11 32 L11 18 L18 25 L24 14 L30 25 L37 18 L37 32 Z" fill={fg} />
      <path d="M11 36 H37" {...stroke(fg)} strokeWidth={3.2} />
    </>),
  },
  granfit: { // leaf/grain
    bg: ["#14532d", "#15803d"], fg: "#d9f99d",
    draw: (fg) => (<>
      <path d="M24 38 Q10 28 16 14 Q30 16 30 28 Q30 35 24 38 Z" fill={fg} opacity={0.9} />
      <path d="M24 36 Q22 26 18 18" stroke="#14532d" strokeWidth={2} fill="none" strokeLinecap="round" />
    </>),
  },
};

function hueFrom(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
  return h;
}

export function SponsorBrandLogo({ brandKey, name, size = 44 }: { brandKey: string; name: string; size?: number }) {
  const spec = LOGOS[brandKey];
  const radius = size * 0.28;
  if (!spec) {
    // Monogram fallback for brands added to the catalog before their logo.
    const hue = hueFrom(brandKey);
    const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    return (
      <div style={{ width: size, height: size, borderRadius: radius, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.36, color: "white", background: `linear-gradient(135deg, hsl(${hue},70%,42%), hsl(${(hue + 40) % 360},70%,30%))`, border: "1px solid rgba(255,255,255,0.14)" }}>
        {initials}
      </div>
    );
  }
  const gradId = `sbl-${brandKey}`;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ flexShrink: 0, borderRadius: radius, border: "1px solid rgba(255,255,255,0.12)", display: "block" }} aria-label={name} role="img">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={spec.bg[0]} />
          <stop offset="100%" stopColor={spec.bg[1]} />
        </linearGradient>
      </defs>
      <rect width="48" height="48" fill={`url(#${gradId})`} />
      {spec.draw(spec.fg)}
    </svg>
  );
}
