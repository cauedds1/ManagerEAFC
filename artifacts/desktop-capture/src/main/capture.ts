import { desktopCapturer, screen, nativeImage } from "electron";
import { captureSize } from "../shared/capturePlan";
import { TITLE_PROBE } from "../shared/watcher";
import { createHash } from "node:crypto";
import { log } from "./log";

/**
 * Taking the picture and sending it to a reader.
 *
 * The thin half of the capture pipeline: everything that needs a real screen
 * and a real network, and nothing that needs a decision. The decisions — which
 * reader, how big, how the answer merges — are in `capturePlan`, where they can
 * be checked without a game running.
 */

export interface Grab {
  /** Base64 JPEG, no data: prefix — the readers take the bare payload. */
  data: string;
  /** The same frame as bytes, for the upload route, which takes a file. */
  bytes: Buffer;
  mimeType: string;
  width: number;
  height: number;
  /**
   * The same frame uncompressed (BGRA), for readers that measure pixels
   * rather than read text — the heat map. JPEG would smear its flat colours.
   */
  bitmap: Buffer;
}

/**
 * JPEG rather than PNG, at a quality that keeps small text readable.
 *
 * A 4K PNG is around 8MB, which base64-encodes past the server's 10MB body
 * limit on its own. The same frame as JPEG is under a megabyte, and the
 * artefacts a reader cares about — the shape of a digit, the edge of a letter —
 * survive at this quality. Lower starts to cost readings.
 */
const JPEG_QUALITY = 90;

/**
 * Grabs the display the player is looking at.
 *
 * The cursor's display, matching the overlay, because in a multi-monitor setup
 * the game is on the screen being used and the other one is likely a browser.
 * Reading the wrong monitor would be a confident reading of the wrong thing.
 *
 * @returns null when the capturer returned nothing usable — on Windows this is
 *          what a protected or exclusive-fullscreen surface looks like, and it
 *          is a case to report, not to retry.
 */
export interface WindowChoice {
  /** The window title, which is how the user recognises it and how it is stored. */
  name: string;
  id: string;
}

/**
 * Names of the game windows currently open.
 *
 * Listed rather than guessed because the title is whatever the build uses: a
 * patched PES shows its patch's name, not the game's. The user picks once and
 * it is remembered.
 */
export async function listWindows(): Promise<WindowChoice[]> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ["window"],
      thumbnailSize: { width: 1, height: 1 },
    });
    return sources
      .map((w) => ({ name: w.name.trim(), id: w.id }))
      .filter((w) => w.name.length > 0);
  } catch {
    return [];
  }
}

/** Titles that are almost certainly the game, used only to preselect one. */
const LIKELY_GAME = /\b(pes|efootball|e-?football|winning eleven|fifa|ea\s*(sports\s*)?fc|bmpes)\b/i;

/**
 * Windows that are never the game, however their title reads: a browser
 * (the site's own tab is titled "… EA Sports FC - Google Chrome", which the
 * game pattern above matches) and this app's own windows. Capturing one of
 * them instead of the game would read the wrong picture every time.
 */
const NOT_GAME = /(google chrome|mozilla firefox|microsoft\u200b? edge|\bedge\b|\bopera\b|\bbrave\b|\bvivaldi\b|fc career hub)/i;

export function isNotGameWindow(name: string): boolean {
  return NOT_GAME.test(name);
}

export function guessGameWindow(windows: WindowChoice[]): string {
  const candidates = windows.filter((w) => !isNotGameWindow(w.name));
  // PES first: "fifa"/"ea fc" also turn up in unrelated titles.
  return candidates.find((w) => /\b(pes|efootball)\b/i.test(w.name))?.name
    ?? candidates.find((w) => LIKELY_GAME.test(w.name))?.name
    ?? "";
}

/**
 * Finds the chosen game window among what is open now.
 *
 * Matched by title rather than by id: ids change every time the game is
 * restarted, and a setting that stops working after a reboot is worse than no
 * setting. Case and surrounding whitespace are ignored, and a title that only
 * contains the stored one still counts — patches append version numbers.
 */
async function findWindow(wanted: string): Promise<Electron.DesktopCapturerSource | null> {
  const needle = wanted.trim().toLowerCase();
  if (!needle) return null;
  // A browser saved as the game by an older guess is ignored: the whole
  // screen is the safer picture.
  if (isNotGameWindow(needle)) return null;

  // The thumbnail is requested at the size the caller will use; asking twice
  // would mean capturing the window twice.
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const size = captureSize(display.size.width, display.size.height, display.scaleFactor);

  const sources = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: size });
  const exact = sources.find((w) => w.name.trim().toLowerCase() === needle);
  if (exact) return exact;
  return sources.find((w) => w.name.toLowerCase().includes(needle)) ?? null;
}

/**
 * Captures the game, by window when one was chosen and by screen otherwise.
 *
 * The window matters more than it looks. PES 2021 has no borderless mode, so a
 * user who leaves exclusive fullscreen — which they must, for anything to be
 * drawn over the game — ends up with the game in a window occupying part of
 * the screen. A full-screen grab then hands the reader a picture that is
 * mostly desktop, with the thing to be read in a corner of it.
 *
 * @returns null when nothing could be captured, which on Windows is what a
 *          protected surface looks like.
 */
async function grabSource(preferWindow: string): Promise<Grab | null> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const size = captureSize(display.size.width, display.size.height, display.scaleFactor);

  let source: Electron.DesktopCapturerSource | null = null;

  if (preferWindow) {
    source = await findWindow(preferWindow);
    // Falling back rather than failing: the game may simply not be open yet,
    // and a capture of the screen is still better than nothing.
    if (!source) log("[captura] janela do jogo nao encontrada:", preferWindow, "— usando a tela inteira");
  }

  if (!source) {
    const screens = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
    if (screens.length === 0) return null;
    const wanted = String(display.id);
    source = screens.find((x) => x.display_id === wanted) ?? screens[0];
  }

  if (!source || source.thumbnail.isEmpty()) return null;

  const jpeg = source.thumbnail.toJPEG(JPEG_QUALITY);
  if (jpeg.length === 0) return null;

  const { width, height } = source.thumbnail.getSize();
  return {
    data: jpeg.toString("base64"), bytes: jpeg, mimeType: "image/jpeg", width, height,
    bitmap: source.thumbnail.toBitmap(),
  };
}

export async function grabScreen(gameWindow = ""): Promise<Grab | null> {
  return grabSource(gameWindow);
}


export interface Probe {
  /** PNG of the title strip, for the local reader. */
  png: Buffer;
  /** A hash of the same strip, so a screen already dealt with is recognisable. */
  hash: string;
  /** The strip as pixels (BGRA) and its size, for a second, contrast-boosted read. */
  bitmap: Buffer;
  width: number;
  height: number;
}

/**
 * The cheap look used by automatic mode.
 *
 * Deliberately not a screenshot. The grab is asked for at a fraction of the
 * display's size and then cropped to the strip where both games print the
 * screen's title — enough to read "Eventos da partida", far too little to see
 * anything happening on the pitch. Nothing here leaves the machine.
 *
 * It runs on a timer, so it has to stay cheap: a full-resolution grab every
 * couple of seconds would cost more than the captures it is deciding about.
 */
const PROBE_WIDTH = 1280;

export async function probeTitle(gameWindow = ""): Promise<Probe | null> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const ratio = display.size.height / Math.max(1, display.size.width);
  const size = { width: PROBE_WIDTH, height: Math.max(1, Math.round(PROBE_WIDTH * ratio)) };

  let source: Electron.DesktopCapturerSource | null = null;

  // The band is a FRACTION of what is captured, so capturing the screen while
  // the game sits in a window would measure that fraction against the desktop
  // and read whatever happens to be a third of the way down it — wallpaper,
  // another window, anything. The title would never be found.
  if (gameWindow && !isNotGameWindow(gameWindow)) {
    const windows = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: size });
    const needle = gameWindow.trim().toLowerCase();
    source = windows.find((w) => w.name.trim().toLowerCase() === needle)
      ?? windows.find((w) => w.name.toLowerCase().includes(needle))
      ?? null;
  }

  if (!source) {
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
    if (sources.length === 0) return null;
    source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  }

  if (!source || source.thumbnail.isEmpty()) return null;

  const full = source.thumbnail.getSize();
  const strip = source.thumbnail.crop({
    x: Math.round(full.width * TITLE_PROBE.x),
    y: Math.round(full.height * TITLE_PROBE.y),
    width: Math.max(1, Math.round(full.width * TITLE_PROBE.width)),
    height: Math.max(1, Math.round(full.height * TITLE_PROBE.height)),
  });
  if (strip.isEmpty()) return null;

  // Hashed from a small, fixed-size version of the strip rather than the strip
  // itself: a clock ticking in the corner of a menu would otherwise make every
  // frame look new, and the watcher would re-capture the same screen forever.
  const small = strip.resize({ width: 64, height: 8, quality: "good" });
  const hash = createHash("sha1").update(small.toBitmap()).digest("hex");

  const { width, height } = strip.getSize();
  return { png: strip.toPNG(), hash, bitmap: strip.toBitmap(), width, height };
}

/**
 * The title strip cut from a full grab already taken, so a queued Alt+Q
 * press is recognised from the frame of the moment the key went down — not
 * from whatever is on screen when the queue gets to it.
 */
export function probeFromGrab(grab: Grab): Probe | null {
  const img = nativeImage.createFromBitmap(grab.bitmap, { width: grab.width, height: grab.height });
  if (img.isEmpty()) return null;
  const ratio = grab.height / Math.max(1, grab.width);
  const scaled = grab.width > PROBE_WIDTH
    ? img.resize({ width: PROBE_WIDTH, height: Math.max(1, Math.round(PROBE_WIDTH * ratio)), quality: "good" })
    : img;
  const full = scaled.getSize();
  const strip = scaled.crop({
    x: Math.round(full.width * TITLE_PROBE.x),
    y: Math.round(full.height * TITLE_PROBE.y),
    width: Math.max(1, Math.round(full.width * TITLE_PROBE.width)),
    height: Math.max(1, Math.round(full.height * TITLE_PROBE.height)),
  });
  if (strip.isEmpty()) return null;
  const small = strip.resize({ width: 64, height: 8, quality: "good" });
  const hash = createHash("sha1").update(small.toBitmap()).digest("hex");
  const { width, height } = strip.getSize();
  return { png: strip.toPNG(), hash, bitmap: strip.toBitmap(), width, height };
}

// ── Talking to the API ───────────────────────────────────────────────────────

export interface ApiFailure {
  kind: "auth" | "scope" | "unreadable" | "network" | "server";
  status: number | null;
  message: string;
  /**
   * The server's own name for the refusal, when it gave one.
   *
   * Needed because "403" is not one thing: DEVICE_SCOPE means the KEY may not do
   * this, SEASON_DENIED means the season is not this account's. Reading both as
   * "the key is old" sent the user to generate a new key for a problem the key
   * did not have.
   */
  code?: string;
}

/**
 * A reading, or a reason there is none.
 *
 * Never throws. Every caller is a keypress during a match, and an unhandled
 * rejection there is a shortcut that silently stops working for the rest of the
 * session.
 */
export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiFailure };

/** How long a reader is given. A vision call is slow; a hung one is worse. */
const TIMEOUT_MS = 45_000;

/**
 * Uploads a captured frame as a file.
 *
 * Multipart rather than base64 in JSON: the same picture costs a third more
 * encoded, and the upload route already takes a file. Node's own FormData and
 * Blob carry it, so there is no dependency here for one request.
 */
export async function postImage(args: {
  baseUrl: string;
  token: string;
  path: string;
  jpeg: Buffer;
  filename?: string;
}): Promise<ApiResult<{ url: string; key?: string }>> {
  const { baseUrl, token, path, jpeg } = args;
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const form = new FormData();
    // Copied into a plain Uint8Array: a Node Buffer can sit on a
    // SharedArrayBuffer, which a Blob part will not accept.
    form.append("file", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), args.filename ?? "captura.jpg");

    const res = await fetch(url, {
      method: "POST",
      // No Content-Type: fetch sets it with the multipart boundary, and
      // setting it by hand produces a body the server cannot parse.
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
      signal: controller.signal,
    });

    if (res.ok) return { ok: true, value: (await res.json()) as { url: string; key?: string } };

    const kind: ApiFailure["kind"] =
      res.status === 401 ? "auth" : res.status === 403 ? "scope" : "server";
    let message = `HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const parsed = await res.json() as { error?: unknown; code?: unknown };
      if (typeof parsed?.error === "string") message = parsed.error;
      if (typeof parsed?.code === "string") code = parsed.code;
    } catch { /* a non-JSON error body is still an error */ }
    return { ok: false, error: { kind, status: res.status, message, ...(code ? { code } : {}) } };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: {
        kind: "network", status: null,
        message: aborted ? "O envio demorou demais e foi cancelado." : "Sem conexão com o servidor.",
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function postJson<T>(args: {
  baseUrl: string;
  token: string;
  path: string;
  body: unknown;
}): Promise<ApiResult<T>> {
  const { baseUrl, token, path, body } = args;
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (res.ok) {
      return { ok: true, value: (await res.json()) as T };
    }

    // Each of these means something different to the user, so they are told
    // apart here rather than all becoming "deu erro".
    const kind: ApiFailure["kind"] =
      res.status === 401 ? "auth"
        : res.status === 403 ? "scope"
          // 422 is the readers' own answer for "this is not that screen".
          : res.status === 422 ? "unreadable"
            : "server";

    let message = `HTTP ${res.status}`;
    let code: string | undefined;
    try {
      const parsed = await res.json() as { error?: unknown; code?: unknown };
      if (typeof parsed?.error === "string") message = parsed.error;
      if (typeof parsed?.code === "string") code = parsed.code;
    } catch { /* a non-JSON error body is still an error */ }

    return { ok: false, error: { kind, status: res.status, message, ...(code ? { code } : {}) } };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: {
        kind: "network",
        status: null,
        message: aborted ? "A leitura demorou demais e foi cancelada." : "Sem conexão com o servidor.",
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
