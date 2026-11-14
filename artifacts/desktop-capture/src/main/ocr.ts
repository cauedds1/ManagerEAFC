import { app } from "electron";
import { join } from "node:path";
import { createWorker, type Worker } from "tesseract.js";

/**
 * Reading the screen's title, locally.
 *
 * Automatic mode has to know which screen is up before it spends anything, and
 * asking the vision API that question would cost as much as the capture it is
 * deciding about. So a small strip at the top is read here, on the user's own
 * machine, for nothing.
 *
 * ── Why the language data ships with the app ──
 *
 * tesseract.js downloads it from a CDN on first use by default. That makes the
 * first match of a fresh install depend on a third-party host being up and
 * reachable, and when it is not, automatic mode simply never fires — with no
 * error the user could act on, because nothing was pressed. Four megabytes
 * inside a 170MB installer is a much better trade than that.
 *
 * Portuguese and English together: the games print their menus in whichever
 * language the user set, and the titles the watcher matches are listed in both.
 */

let worker: Worker | null = null;
let starting: Promise<Worker | null> | null = null;

function tessdataPath(): string {
  // Packaged, the app's own files sit in resources/app.asar — but trained data
  // is read by a worker thread through the file system, which cannot see
  // inside an archive. The build keeps this folder unpacked for that reason.
  return app.isPackaged
    ? join(process.resourcesPath, "tessdata")
    : join(__dirname, "..", "..", "tessdata");
}

/**
 * Starts the reader, once.
 *
 * @returns null when it could not start. Automatic mode then stays off and
 *          says so, rather than looping over a reader that will never answer.
 */
export async function startOcr(): Promise<Worker | null> {
  if (worker) return worker;
  if (starting) return starting;

  starting = (async () => {
    try {
      const w = await createWorker(["por", "eng"], 1, {
        langPath: tessdataPath(),
        // The bundled files are plain .traineddata, not gzipped.
        gzip: false,
        cachePath: join(app.getPath("userData"), "tess-cache"),
      });
      worker = w;
      return w;
    } catch (err) {
      console.error("[ocr] não foi possível iniciar:", err);
      worker = null;
      return null;
    } finally {
      starting = null;
    }
  })();

  return starting;
}

export async function stopOcr(): Promise<void> {
  const w = worker;
  worker = null;
  if (!w) return;
  try {
    await w.terminate();
  } catch { /* shutting down is not worth an error */ }
}

/**
 * Reads whatever text is in a PNG buffer.
 *
 * @returns the text, or "" — including when the reader is not running. An
 *          empty answer makes the watcher see an unknown screen, which is the
 *          safe outcome: it captures nothing.
 */
export async function readText(png: Buffer): Promise<string> {
  const w = await startOcr();
  if (!w) return "";
  try {
    const result = await w.recognize(png);
    return result.data.text ?? "";
  } catch (err) {
    console.error("[ocr] leitura falhou:", err);
    return "";
  }
}

export function isOcrRunning(): boolean {
  return worker != null;
}
