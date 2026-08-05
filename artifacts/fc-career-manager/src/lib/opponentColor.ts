import { useEffect, useState } from "react";
import { extractColorsFromImage, SYSTEM_COLORS } from "@/lib/themeManager";
import { getClubColors } from "@/lib/clubColors";
import { normText } from "@/lib/textNormalize";
import { safeSetJson } from "@/lib/safeLocalStorage";

/**
 * Club colour for the opposing team.
 *
 * The app already ships a colour table for ~1200 clubs — the same one that
 * themes the user's own club — so that is consulted first: it is instant and
 * exact (Cruzeiro is #003DA5, not whatever a crest happens to average out to).
 *
 * Sampling the crest is only a fallback for clubs outside that table, such as
 * names the user typed by hand. Those results are cached, because decoding an
 * image on a canvas is far too costly to repeat on every render.
 */

// v2: v1 cached the app's system green for every club whose crest failed to
// sample, so those entries are discarded rather than migrated.
const CACHE_KEY = "fc-opponent-colors-v2";

/** Sentinel for "sampled, but no usable colour" — stops us retrying forever. */
const NO_COLOR = "-";

type ColorCache = Record<string, string>;

function readCache(): ColorCache {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as ColorCache) : {};
  } catch { return {}; }
}

function writeCache(cache: ColorCache): void {
  safeSetJson(CACHE_KEY, cache);
}

// ── Colour maths ─────────────────────────────────────────────────────────────

function toRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb: [number, number, number]): string {
  return "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/**
 * Rescues only the colours that would genuinely vanish on the dark UI.
 *
 * Judging by perceived brightness was wrong twice over: a saturated blue like
 * Cruzeiro's #003DA5 scores low yet reads perfectly, so it was being lightened
 * away from the club's real colour; and scaling cannot lift pure black at all
 * (0 × anything is still 0), so black kits stayed invisible. Peak channel
 * decides instead, and the lift blends toward white.
 */
function ensureVisible(rgb: [number, number, number]): [number, number, number] {
  const peak = Math.max(rgb[0], rgb[1], rgb[2]);
  if (peak >= 60) return rgb;
  const t = 0.3;
  return [
    rgb[0] + (255 - rgb[0]) * t,
    rgb[1] + (255 - rgb[1]) * t,
    rgb[2] + (255 - rgb[2]) * t,
  ];
}

/** Our own themed colour, so the opponent can be checked against it. */
function ownPrimary(): [number, number, number] | null {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--club-primary");
    return raw ? toRgb(raw) : null;
  } catch { return null; }
}

/** Two similar reds side by side read as one bar — keep them apart. */
const MIN_SEPARATION = 90;

function pickDistinguishable(primary: string, secondary: string): string | null {
  const own = ownPrimary();
  for (const candidate of [primary, secondary]) {
    const rgb = candidate ? toRgb(candidate) : null;
    if (!rgb) continue;
    const visible = ensureVisible(rgb);
    if (!own || distance(visible, own) >= MIN_SEPARATION) return toHex(visible);
  }
  return null; // too close to ours — neutral stays clearer than a near-clash
}

// ── Public API ───────────────────────────────────────────────────────────────

/** Synchronous answer: the shipped colour table, then anything sampled before. */
export function getCachedOpponentColor(name: string): string | null {
  const key = normText(name);
  if (!key) return null;

  const known = getClubColors(name);
  if (known) return pickDistinguishable(known.primary, known.secondary);

  const hit = readCache()[key];
  return hit && hit !== NO_COLOR ? hit : null;
}

/**
 * Resolves and caches the opponent's colour.
 * @returns the colour, or null when the crest yields nothing usable.
 */
export async function resolveOpponentColor(name: string, logoUrl?: string | null): Promise<string | null> {
  const key = normText(name);
  if (!key) return null;

  const known = getClubColors(name);
  if (known) return pickDistinguishable(known.primary, known.secondary);

  const cache = readCache();
  const cached = cache[key];
  if (cached) return cached === NO_COLOR ? null : cached;
  if (!logoUrl) return null;

  try {
    const colors = await extractColorsFromImage(logoUrl);
    // extractColorsFromImage falls back to the app's own theme when the canvas
    // is tainted or the image fails to load. Accepting that painted every
    // unknown opponent the same system green.
    if (colors.primary === SYSTEM_COLORS.primary && colors.secondary === SYSTEM_COLORS.secondary) {
      cache[key] = NO_COLOR;
      writeCache(cache);
      return null;
    }
    const picked = pickDistinguishable(colors.primary, colors.secondary);
    cache[key] = picked ?? NO_COLOR;
    writeCache(cache);
    return picked;
  } catch {
    return null;
  }
}

/** Reads from cache immediately, then samples the crest in the background. */
export function useOpponentColor(name: string, logoUrl?: string | null): string | null {
  const [color, setColor] = useState<string | null>(() => getCachedOpponentColor(name));

  useEffect(() => {
    let active = true;
    const cached = getCachedOpponentColor(name);
    if (cached) { setColor(cached); return; }
    setColor(null);
    void resolveOpponentColor(name, logoUrl).then((resolved) => {
      if (active && resolved) setColor(resolved);
    });
    return () => { active = false; };
  }, [name, logoUrl]);

  return color;
}
