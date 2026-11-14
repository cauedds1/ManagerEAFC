import { desktopCapturer, screen } from "electron";
import { captureSize } from "../shared/capturePlan";
import { TITLE_PROBE } from "../shared/watcher";
import { createHash } from "node:crypto";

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
export async function grabScreen(): Promise<Grab | null> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const size = captureSize(display.size.width, display.size.height, display.scaleFactor);

  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
  if (sources.length === 0) return null;

  // display_id is a string on every platform; the Display id is a number.
  const wanted = String(display.id);
  const source = sources.find((s) => s.display_id === wanted) ?? sources[0];
  if (!source || source.thumbnail.isEmpty()) return null;

  const jpeg = source.thumbnail.toJPEG(JPEG_QUALITY);
  if (jpeg.length === 0) return null;

  const { width, height } = source.thumbnail.getSize();
  return { data: jpeg.toString("base64"), bytes: jpeg, mimeType: "image/jpeg", width, height };
}

export interface Probe {
  /** PNG of the title strip, for the local reader. */
  png: Buffer;
  /** A hash of the same strip, so a screen already dealt with is recognisable. */
  hash: string;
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

export async function probeTitle(): Promise<Probe | null> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const ratio = display.size.height / Math.max(1, display.size.width);
  const size = { width: PROBE_WIDTH, height: Math.max(1, Math.round(PROBE_WIDTH * ratio)) };

  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
  if (sources.length === 0) return null;
  const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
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

  return { png: strip.toPNG(), hash };
}

// ── Talking to the API ───────────────────────────────────────────────────────

export interface ApiFailure {
  kind: "auth" | "scope" | "unreadable" | "network" | "server";
  status: number | null;
  message: string;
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
    try {
      const parsed = await res.json() as { error?: unknown };
      if (typeof parsed?.error === "string") message = parsed.error;
    } catch { /* a non-JSON error body is still an error */ }
    return { ok: false, error: { kind, status: res.status, message } };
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
    try {
      const parsed = await res.json() as { error?: unknown };
      if (typeof parsed?.error === "string") message = parsed.error;
    } catch { /* a non-JSON error body is still an error */ }

    return { ok: false, error: { kind, status: res.status, message } };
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
