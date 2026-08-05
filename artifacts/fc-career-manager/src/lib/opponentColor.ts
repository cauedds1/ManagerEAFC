import { useEffect, useState } from "react";
import { extractColorsFromImage } from "@/lib/themeManager";
import { normText } from "@/lib/textNormalize";
import { safeSetJson } from "@/lib/safeLocalStorage";

/**
 * Club colour for the opposing team, pulled from their crest.
 *
 * Our own club already themes the app, but the opponent had no colour at all,
 * so comparison bars showed "us vs neutral grey". The crest is the only colour
 * source available for an arbitrary opponent, so it is sampled once per club
 * and cached — extraction needs the image decoded on a canvas and is far too
 * costly to repeat on every render.
 */

const CACHE_KEY = "fc-opponent-colors-v1";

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

/** Perceived brightness, 0–255 (ITU-R BT.601). */
function brightness([r, g, b]: [number, number, number]): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/** Lifts colours that would vanish against the dark UI. */
function ensureVisible(rgb: [number, number, number]): [number, number, number] {
  const b = brightness(rgb);
  if (b >= 70) return rgb;
  const factor = 70 / Math.max(b, 1);
  return [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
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

export function getCachedOpponentColor(name: string): string | null {
  const key = normText(name);
  if (!key) return null;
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

  const cache = readCache();
  const cached = cache[key];
  if (cached) return cached === NO_COLOR ? null : cached;
  if (!logoUrl) return null;

  try {
    const colors = await extractColorsFromImage(logoUrl);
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
