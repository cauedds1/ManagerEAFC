import { memo, useEffect, useRef } from "react";

/** Grid the PES capture client reads: 14 rows × 10 columns, attacking end first. */
export const HEATMAP_COLS = 10;
export const HEATMAP_ROWS = 14;
const CELLS = HEATMAP_COLS * HEATMAP_ROWS;
const MAX_LEVEL = 4;

/** Only a map of exactly the shape the client writes is trusted. */
export function isHeatmap(v: unknown): v is number[] {
  return Array.isArray(v)
    && v.length === CELLS
    && v.every((x) => Number.isInteger(x) && x >= 0 && x <= MAX_LEVEL);
}

/**
 * The season's map: each cell averaged over the matches that have one.
 *
 * An average, not a sum, so a season of twenty matches and one of three read
 * on the same scale. Matches without a map are left out rather than counted as
 * an empty pitch — a match nobody captured says nothing about where he played.
 */
export function averageHeatmap(maps: unknown[]): { cells: number[]; count: number } | null {
  const valid = maps.filter(isHeatmap);
  if (valid.length === 0) return null;
  const cells = new Array<number>(CELLS).fill(0);
  for (const m of valid) for (let i = 0; i < CELLS; i++) cells[i] += m[i];
  return { cells: cells.map((v) => v / valid.length), count: valid.length };
}

// ── Drawing ──────────────────────────────────────────────────────────────────

/** Broadcast-style ramp: grass, then green, yellow, orange, red. */
const RAMP: [number, [number, number, number, number]][] = [
  [0.00, [0, 0, 0, 0]],
  [0.10, [150, 215, 70, 0.35]],
  [0.30, [215, 230, 50, 0.75]],
  [0.50, [250, 210, 40, 0.88]],
  [0.70, [245, 140, 30, 0.92]],
  [0.88, [235, 40, 25, 0.95]],
  [1.00, [210, 0, 15, 0.97]],
];

function ramp(t: number): [number, number, number, number] {
  for (let i = 1; i < RAMP.length; i++) {
    const [t1, c1] = RAMP[i];
    if (t <= t1) {
      const [t0, c0] = RAMP[i - 1];
      const k = (t - t0) / (t1 - t0);
      return [0, 1, 2, 3].map((j) => c0[j] + (c1[j] - c0[j]) * k) as [number, number, number, number];
    }
  }
  return RAMP[RAMP.length - 1][1];
}

/** Small deterministic noise, so the colour reads as an organic blotch rather
 *  than a perfectly smooth blur. It only modulates where presence exists. */
function noise(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function smoothNoise(x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const a = noise(x0, y0), b = noise(x0 + 1, y0), c = noise(x0, y0 + 1), d = noise(x0 + 1, y0 + 1);
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * The map as RGBA pixels over a striped pitch: each cell spread as a soft
 * Gaussian, summed, scaled to the player's own busiest zone, then coloured.
 * Kept as a pure function so it can be checked without a browser.
 */
export function heatmapPixels(cells: number[], width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const cw = width / HEATMAP_COLS, ch = height / HEATMAP_ROWS;
  const sigma = Math.max(cw, ch) * 0.62;
  const inv = 1 / (2 * sigma * sigma);
  const field = new Float32Array(width * height);
  let peak = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let i = 0; i < CELLS; i++) {
        const w = cells[i];
        if (w <= 0) continue;
        const dx = x - ((i % HEATMAP_COLS) + 0.5) * cw;
        const dy = y - (Math.floor(i / HEATMAP_COLS) + 0.5) * ch;
        v += w * Math.exp(-(dx * dx + dy * dy) * inv);
      }
      // Two octaves: broad blotches plus a little finer texture.
      const n = 0.7 * smoothNoise(x / 26, y / 26) + 0.3 * smoothNoise(x / 11 + 50, y / 11 + 50);
      v *= 0.78 + 0.44 * n;
      field[y * width + x] = v;
      if (v > peak) peak = v;
    }
  }

  const stripe = height / 12;
  for (let y = 0; y < height; y++) {
    const light = Math.floor(y / stripe) % 2 === 0;
    const g: [number, number, number] = light ? [58, 150, 52] : [52, 138, 47];
    for (let x = 0; x < width; x++) {
      const t = peak > 0 ? Math.min(1, field[y * width + x] / peak) : 0;
      const [r, gg, b, a] = ramp(t);
      const o = (y * width + x) * 4;
      out[o] = g[0] + (r - g[0]) * a;
      out[o + 1] = g[1] + (gg - g[1]) * a;
      out[o + 2] = g[2] + (b - g[2]) * a;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * A pitch drawn the way PES draws it — attack at the top, own goal at the
 * bottom — with the average presence as a broadcast-style heat map.
 */
export const PlayerHeatmap = memo(function PlayerHeatmap({
  cells, attackLabel, ownGoalLabel,
}: { cells: number[]; attackLabel: string; ownGoalLabel: string }) {
  const W = 200, H = 280;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const img = ctx.createImageData(cv.width, cv.height);
    img.data.set(heatmapPixels(cells, cv.width, cv.height));
    ctx.putImageData(img, 0, 0);
  }, [cells]);

  const line = "rgba(255,255,255,0.85)";
  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="text-white/35 text-[10px] uppercase tracking-wider">{attackLabel} ↑</span>
      <div className="relative w-full max-w-[220px]" style={{ aspectRatio: `${W} / ${H}` }}>
        <canvas ref={canvasRef} width={W * 2} height={H * 2} className="absolute inset-0 w-full h-full rounded-md" />
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" role="img" aria-label="heat map">
          <rect x={4} y={4} width={W - 8} height={H - 8} fill="none" stroke={line} strokeWidth={1.6} />
          <line x1={4} y1={H / 2} x2={W - 4} y2={H / 2} stroke={line} strokeWidth={1.4} />
          <circle cx={W / 2} cy={H / 2} r={23} fill="none" stroke={line} strokeWidth={1.4} />
          <circle cx={W / 2} cy={H / 2} r={2} fill={line} />
          <rect x={W * 0.2} y={4} width={W * 0.6} height={H * 0.16} fill="none" stroke={line} strokeWidth={1.4} />
          <rect x={W * 0.2} y={H - 4 - H * 0.16} width={W * 0.6} height={H * 0.16} fill="none" stroke={line} strokeWidth={1.4} />
          <rect x={W * 0.37} y={4} width={W * 0.26} height={H * 0.06} fill="none" stroke={line} strokeWidth={1.2} />
          <rect x={W * 0.37} y={H - 4 - H * 0.06} width={W * 0.26} height={H * 0.06} fill="none" stroke={line} strokeWidth={1.2} />
          <circle cx={W / 2} cy={4 + H * 0.11} r={1.8} fill={line} />
          <circle cx={W / 2} cy={H - 4 - H * 0.11} r={1.8} fill={line} />
          <path d={`M ${W / 2 - 18} ${4 + H * 0.16} A 23 23 0 0 0 ${W / 2 + 18} ${4 + H * 0.16}`} fill="none" stroke={line} strokeWidth={1.4} />
          <path d={`M ${W / 2 - 18} ${H - 4 - H * 0.16} A 23 23 0 0 1 ${W / 2 + 18} ${H - 4 - H * 0.16}`} fill="none" stroke={line} strokeWidth={1.4} />
        </svg>
      </div>
      <span className="text-white/35 text-[10px] uppercase tracking-wider">{ownGoalLabel} ↓</span>
    </div>
  );
});
