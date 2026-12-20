/**
 * Reads the heat map ("Área de jogo") off the PES player record screen.
 *
 * No vision model is involved, on purpose. The map is a grid of flat yellow
 * squares drawn at a fixed place on a fixed screen, in exactly five shades, so
 * the pixels answer the question better than a description of them would — and
 * for free, and the same way every time.
 *
 * Measured on 1920×1080 captures of "Registro individual de jogo":
 *   - the pitch spans x 1368–1698, y 386–890;
 *   - it is cut into 10 columns × 14 rows of 33×36 px cells;
 *   - a cell's mean (red − blue) sits near 35 (no presence), 58, 93, 126 or
 *     159 (most presence), with nothing in between.
 * Positions are kept as fractions of a 16:9 frame so other resolutions read the
 * same cells.
 *
 * Orientation: the top of the drawn pitch is the end the player's team attacks
 * and the bottom is its own goal (a goalkeeper's map sits at the bottom). The
 * grid is returned in that orientation, row by row from the top.
 */

export const HEATMAP_COLS = 10;
export const HEATMAP_ROWS = 14;
export const HEATMAP_LEVELS = 4;

const REF_W = 1920;
const REF_H = 1080;
const PITCH = { x: 1368, y: 386, cellW: 33, cellH: 36 };
/** Pixels left out at each edge of a cell, so grid lines and pitch markings
 *  between cells do not dilute its colour. */
const INSET = 6;

/** Upper bound of each shade's (red − blue), between the measured centres. */
const LEVEL_BOUNDS = [46, 76, 110, 143];

export interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
  /** 3 for packed RGB, 4 for RGBA/BGRA (Electron's toBitmap() is BGRA). */
  channels: 3 | 4;
  /** Where red and blue sit in each pixel. */
  order: "rgb" | "bgr";
}

function levelOf(v: number): number {
  let level = 0;
  while (level < LEVEL_BOUNDS.length && v >= LEVEL_BOUNDS[level]) level++;
  return level;
}

/**
 * The heat map as HEATMAP_ROWS × HEATMAP_COLS levels (0–4), row-major from the
 * attacking end — or null when the frame does not look like that screen.
 *
 * Null is deliberate and common: a capture taken a moment early, a different
 * screen, a window that is not 16:9. A wrong map averaged into a season is
 * worse than a missing one, so anything doubtful is refused.
 */
export function readHeatmap(px: Pixels): number[] | null {
  const { data, width, height, channels, order } = px;
  if (width < 640 || height < 360) return null;

  // The game draws a 16:9 picture. A window capture can carry a title bar on
  // top, and a wider screen can carry bars at the sides; both are cut away.
  let frameW = width;
  let frameH = Math.round((width * 9) / 16);
  let offX = 0;
  let offY = height - frameH;
  if (frameH > height) {
    frameH = height;
    frameW = Math.round((height * 16) / 9);
    offX = Math.floor((width - frameW) / 2);
    offY = 0;
  }
  if (offY < 0 || offY > height * 0.1) return null;

  const sx = frameW / REF_W;
  const sy = frameH / REF_H;
  const ri = order === "rgb" ? 0 : 2;
  const bi = order === "rgb" ? 2 : 0;

  const cells: number[] = [];
  let greenish = 0;
  let empty = 0;
  for (let r = 0; r < HEATMAP_ROWS; r++) {
    for (let c = 0; c < HEATMAP_COLS; c++) {
      const x0 = offX + Math.round((PITCH.x + c * PITCH.cellW + INSET) * sx);
      const x1 = offX + Math.round((PITCH.x + (c + 1) * PITCH.cellW - INSET) * sx);
      const y0 = offY + Math.round((PITCH.y + r * PITCH.cellH + INSET) * sy);
      const y1 = offY + Math.round((PITCH.y + (r + 1) * PITCH.cellH - INSET) * sy);
      let sum = 0, g = 0, red = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * channels;
          const R = data[i + ri], G = data[i + 1], B = data[i + bi];
          // Pitch markings are white; they say nothing about the player.
          if (R > 200 && G > 200 && B > 200) continue;
          sum += R - B; g += G; red += R; n++;
        }
      }
      if (n === 0) return null;
      const level = levelOf(sum / n);
      if (level === 0) {
        empty++;
        if (g > red) greenish++;
      }
      cells.push(level);
    }
  }

  // It has to look like the screen: most of the pitch untouched and green,
  // and somebody actually on it. A menu, a replay or a half-drawn frame fails
  // one or the other.
  const total = HEATMAP_ROWS * HEATMAP_COLS;
  if (empty < total * 0.4 || greenish < empty * 0.9) return null;
  if (empty === total) return null;
  return cells;
}

/** A stored map is only trusted when it has the exact shape this reads. */
export function isHeatmap(v: unknown): v is number[] {
  return Array.isArray(v)
    && v.length === HEATMAP_ROWS * HEATMAP_COLS
    && v.every((x) => Number.isInteger(x) && x >= 0 && x <= HEATMAP_LEVELS);
}
