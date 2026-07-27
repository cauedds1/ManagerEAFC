import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import { getTabsForLang, type TabConfig, type FieldDef, type ScanTab } from "@/lib/statScannerConfig";
import { useLang } from "@/hooks/useLang";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Props {
  isGK: boolean;
  playerName: string;
  currentStats: PlayerMatchStats;
  onConfirm: (patch: Partial<PlayerMatchStats>) => void;
  onPartialSave?: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
  nextPlayerName?: string;
  initialTabId?: ScanTab;
  /** Position in the squad scan queue ("Jogador 4/16") — display only. */
  scanQueuePos?: { current: number; total: number };
}

type ScanPhase = "capture" | "processing" | "review";

// ── Camera handoff between queued players ────────────────────────────────────
// Scanning a full squad remounts the scanner once per player; cold-starting
// getUserMedia 16× per match is slow and is where iOS streams die. The stream
// is kept alive in module scope during a queue handoff and re-adopted by the
// next player's scanner instance.
let handoffStream: MediaStream | null = null;
let handoffUntil = 0;
let mountedScanners = 0;

function streamAlive(st: MediaStream | null): st is MediaStream {
  return !!st && st.getVideoTracks().some((tr) => tr.readyState === "live");
}

function killHandoffStream(): void {
  if (handoffStream) {
    handoffStream.getTracks().forEach((tr) => tr.stop());
    handoffStream = null;
  }
  handoffUntil = 0;
}

function grantHandoff(ms: number): void {
  handoffUntil = Date.now() + ms;
  // Orphan safety: if no scanner re-mounts to adopt the stream, release the
  // camera (the OS indicator must not stay on).
  window.setTimeout(() => {
    if (mountedScanners === 0 && Date.now() >= handoffUntil) killHandoffStream();
  }, ms + 1000);
}

interface ScannedField {
  field: FieldDef;
  value: number;
  uncertain: boolean;
}

interface TabResult {
  tab: TabConfig;
  fields: ScannedField[];
  provider?: string;
}

// ─── i18n ─────────────────────────────────────────────────────────────────────

const UI = {
  pt: {
    beta: "Scanner Beta",
    tabsOf: (c: number, n: number) => `${c}/${n} abas`,
    playerOf: (c: number, n: number) => `Jogador ${c}/${n}`,
    instruction: (label: string) => `Abra "${label}" no jogo e enquadre as stats`,
    captureBtn: "📷 Capturar",
    scanAllBtn: (n: number) => `✨ Escanear ${n} aba${n !== 1 ? "s" : ""}`,
    processing: "Analisando com IA…",
    processingHint: "A IA está analisando as imagens capturadas. Aguarde alguns segundos.",
    skip: "Pular",
    screenshot: "🖼️ Print",
    cameraErr: "Não foi possível acessar a câmera. Verifique as permissões.",
    uploadBtn: "🖼️ Enviar print",
    reviewTitle: "Revisar dados escaneados",
    reviewSub: (n: number) => `${n} campo${n !== 1 ? "s" : ""} detectado${n !== 1 ? "s" : ""}`,
    noData: "Nenhum dado detectado.",
    retake: "↩ Redigitalizar",
    close: "✓ Fechar",
    replaceAll: "Substituir tudo (sobrescrever)",
    waiting: "⏳ Aguardando câmera…",
    captureReady: "📷 Pronto — clique em Capturar",
    captured: "📷 Capturado",
    nextPlayer: "Próximo jogador →",
    retryBtn: "Tentar novamente",
    errTitle: "Erro no scan",
    tabRead: (name: string) => `✓ ${name} capturado`,
    goToPlayer: (name: string) => `Seguir para ${name}?`,
    nextPlayerBtn: (name: string) => `Próximo: ${name} →`,
    goNext: "Ir",
    exitHere: "Sair",
    captureErr: "Erro ao capturar",
    scanErr: "Erro ao escanear",
    fileReadErr: "Erro ao ler arquivo",
    frameErr: "Não foi possível capturar o frame. Verifique as permissões da câmera e recarregue o app.",
  },
  en: {
    beta: "Scanner Beta",
    tabsOf: (c: number, n: number) => `${c}/${n} tabs`,
    playerOf: (c: number, n: number) => `Player ${c}/${n}`,
    instruction: (label: string) => `Open "${label}" in the game and frame the stats`,
    captureBtn: "📷 Capture",
    scanAllBtn: (n: number) => `✨ Scan ${n} tab${n !== 1 ? "s" : ""}`,
    processing: "Analyzing with AI…",
    processingHint: "AI is analyzing the captured images. Please wait a few seconds.",
    skip: "Skip",
    screenshot: "🖼️ Screenshot",
    cameraErr: "Could not access camera. Check permissions.",
    uploadBtn: "🖼️ Upload screenshot",
    reviewTitle: "Review scanned data",
    reviewSub: (n: number) => `${n} field${n !== 1 ? "s" : ""} detected`,
    noData: "No data detected.",
    retake: "↩ Rescan",
    close: "✓ Close",
    replaceAll: "Replace all (overwrite existing)",
    waiting: "⏳ Waiting for camera…",
    captureReady: "📷 Ready — click Capture",
    captured: "📷 Captured",
    nextPlayer: "Next player →",
    retryBtn: "Try again",
    errTitle: "Scan error",
    tabRead: (name: string) => `✓ ${name} captured`,
    goToPlayer: (name: string) => `Continue to ${name}?`,
    nextPlayerBtn: (name: string) => `Next: ${name} →`,
    goNext: "Go",
    exitHere: "Exit",
    captureErr: "Capture error",
    scanErr: "Scan error",
    fileReadErr: "File read error",
    frameErr: "Could not capture frame. Check camera permissions and reload the app.",
  },
  de: {
    beta: "Scanner Beta",
    tabsOf: (c: number, n: number) => `${c}/${n} Tabs`,
    playerOf: (c: number, n: number) => `Spieler ${c}/${n}`,
    instruction: (label: string) => `Öffne "${label}" im Spiel und rahme die Stats ein`,
    captureBtn: "📷 Aufnehmen",
    scanAllBtn: (n: number) => `✨ ${n} Registerkarte${n !== 1 ? "n" : ""} scannen`,
    processing: "Analyse mit KI…",
    processingHint: "Die KI analysiert die aufgenommenen Bilder. Bitte warten.",
    skip: "Überspringen",
    screenshot: "🖼️ Screenshot",
    cameraErr: "Kamera konnte nicht geöffnet werden. Berechtigungen prüfen.",
    uploadBtn: "🖼️ Screenshot hochladen",
    reviewTitle: "Gescannte Daten prüfen",
    reviewSub: (n: number) => `${n} Feld${n !== 1 ? "er" : ""} erkannt`,
    noData: "Keine Daten erkannt.",
    retake: "↩ Erneut scannen",
    close: "✓ Schließen",
    replaceAll: "Alles ersetzen (vorhandene überschreiben)",
    waiting: "⏳ Warte auf Kamera…",
    captureReady: "📷 Bereit — Aufnehmen klicken",
    captured: "📷 Aufgenommen",
    nextPlayer: "Nächster Spieler →",
    retryBtn: "Erneut versuchen",
    errTitle: "Scan-Fehler",
    tabRead: (name: string) => `✓ ${name} erfasst`,
    goToPlayer: (name: string) => `Weiter zu ${name}?`,
    nextPlayerBtn: (name: string) => `Nächster: ${name} →`,
    goNext: "Weiter",
    exitHere: "Beenden",
    captureErr: "Erfassungsfehler",
    scanErr: "Scan-Fehler",
    fileReadErr: "Dateilesefehler",
    frameErr: "Frame konnte nicht erfasst werden. Kameraberechtigungen prüfen und App neu laden.",
  },
  es: {
    beta: "Scanner Beta",
    tabsOf: (c: number, n: number) => `${c}/${n} pestañas`,
    playerOf: (c: number, n: number) => `Jugador ${c}/${n}`,
    instruction: (label: string) => `Abre "${label}" en el juego y enfoca las stats`,
    captureBtn: "📷 Capturar",
    scanAllBtn: (n: number) => `✨ Escanear ${n} pestaña${n !== 1 ? "s" : ""}`,
    processing: "Analizando con IA…",
    processingHint: "La IA está analizando las imágenes capturadas. Espera unos segundos.",
    skip: "Saltar",
    screenshot: "🖼️ Captura",
    cameraErr: "No se pudo acceder a la cámara. Verifica los permisos.",
    uploadBtn: "🖼️ Subir captura",
    reviewTitle: "Revisar datos escaneados",
    reviewSub: (n: number) => `${n} campo${n !== 1 ? "s" : ""} detectado${n !== 1 ? "s" : ""}`,
    noData: "No se detectaron datos.",
    retake: "↩ Reescanear",
    close: "✓ Cerrar",
    replaceAll: "Reemplazar todo (sobrescribir)",
    waiting: "⏳ Esperando cámara…",
    captureReady: "📷 Listo — pulsa Capturar",
    captured: "📷 Capturado",
    nextPlayer: "Siguiente jugador →",
    retryBtn: "Intentar de nuevo",
    errTitle: "Error en el escaneo",
    tabRead: (name: string) => `✓ ${name} capturado`,
    goToPlayer: (name: string) => `¿Seguir con ${name}?`,
    nextPlayerBtn: (name: string) => `Siguiente: ${name} →`,
    goNext: "Ir",
    exitHere: "Salir",
    captureErr: "Error al capturar",
    scanErr: "Error al escanear",
    fileReadErr: "Error al leer archivo",
    frameErr: "No se pudo capturar el fotograma. Verifica los permisos de la cámara y recarga la app.",
  },
};

// ─── Crop helper ──────────────────────────────────────────────────────────────
// Maps the scan-frame overlay rect (screen pixels) back to native video pixels
// so we send only the stats table area instead of the full camera frame.

function cropToScanFrame(
  sourceCanvas: HTMLCanvasElement,
  videoEl: HTMLVideoElement,
  scanFrameEl: HTMLElement,
): HTMLCanvasElement {
  const videoRect = videoEl.getBoundingClientRect();
  const frameRect = scanFrameEl.getBoundingClientRect();
  const nativeW = videoEl.videoWidth;
  const nativeH = videoEl.videoHeight;

  if (nativeW === 0 || nativeH === 0 || videoRect.width === 0 || videoRect.height === 0) {
    return sourceCanvas; // fallback: return full frame
  }

  // object-cover scale: the factor at which the video is rendered on screen.
  // The larger dimension constrains → may exceed container (gets clipped).
  const scaleToFit = Math.max(videoRect.width / nativeW, videoRect.height / nativeH);

  // Rendered video size on screen (may be larger than the container)
  const renderedW = nativeW * scaleToFit;
  const renderedH = nativeH * scaleToFit;

  // Where the rendered video starts within the container (negative = clipped)
  const videoOffsetX = (videoRect.width - renderedW) / 2;
  const videoOffsetY = (videoRect.height - renderedH) / 2;

  // Frame position relative to the video container
  const frameRelX = frameRect.left - videoRect.left;
  const frameRelY = frameRect.top - videoRect.top;

  // Convert screen pixels → native video pixels
  const cropX = Math.max(0, Math.round((frameRelX - videoOffsetX) / scaleToFit));
  const cropY = Math.max(0, Math.round((frameRelY - videoOffsetY) / scaleToFit));
  const cropW = Math.min(nativeW - cropX, Math.round(frameRect.width / scaleToFit));
  const cropH = Math.min(nativeH - cropY, Math.round(frameRect.height / scaleToFit));

  if (cropW <= 0 || cropH <= 0) return sourceCanvas;

  const out = document.createElement("canvas");
  out.width = cropW;
  out.height = cropH;
  out.getContext("2d")?.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

// ─── AI OCR ───────────────────────────────────────────────────────────────────

async function runAiOcr(
  base64: string,
  mimeType: string,
  tab: TabConfig,
): Promise<TabResult> {
  const response = await fetch("/api/scan-stats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image: base64,
      mimeType,
      tabId: tab.id,
      tabLabel: tab.label,
      fields: tab.fields,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: `Error ${response.status}` }));
    throw new Error((err as { error?: string }).error ?? `Error ${response.status}`);
  }

  const data = await response.json() as {
    fields: { key: string; value: number }[];
    provider: string;
  };

  const fields: ScannedField[] = (data.fields || [])
    .map((f) => {
      const fieldDef = tab.fields.find((fd) => fd.key === f.key);
      if (!fieldDef) return null;
      return { field: fieldDef, value: f.value, uncertain: false } as ScannedField;
    })
    .filter(Boolean) as ScannedField[];

  return { tab, fields, provider: data.provider };
}

// ─── Numeric input ────────────────────────────────────────────────────────────

function NumInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <input
      type="number"
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="w-20 text-right bg-transparent text-white text-sm font-semibold focus:outline-none border-b"
      style={{ borderColor: "rgba(255,255,255,0.15)" }}
    />
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export function StatScanner({
  isGK,
  playerName,
  currentStats: _currentStats,
  onConfirm,
  onPartialSave,
  onClose,
  onNextPlayer,
  nextPlayerName,
  initialTabId,
  scanQueuePos,
}: Props) {
  const [lang] = useLang();
  const t = (UI as Record<string, typeof UI.pt>)[lang] ?? UI.pt;
  const tabs = getTabsForLang(isGK, lang);

  const initialIdx = initialTabId ? Math.max(0, tabs.findIndex((tb) => tb.id === initialTabId)) : 0;

  const [tabIdx, setTabIdx] = useState(initialIdx);
  const [phase, setPhase] = useState<ScanPhase>("capture");

  // capturedImages: raw base64 per tabId — populated by camera capture or file upload.
  // No API call yet. All images are sent together when the user presses "Escanear X abas".
  const [capturedImages, setCapturedImages] = useState<Record<string, { base64: string; mimeType: string }>>({});

  const [editableResults, setEditableResults] = useState<TabResult[]>([]);
  const [processing, setProcessing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [tabToast, setTabToast] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement>(null);
  const scanFrameRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  // Encodes running in the background after an instant capture click.
  const pendingEncodesRef = useRef(0);
  // Live mirror of capturedImages: handleScanAll must read the images that
  // finished encoding DURING its wait loop, not its render-time closure.
  const capturedImagesRef = useRef(capturedImages);
  useEffect(() => { capturedImagesRef.current = capturedImages; }, [capturedImages]);

  const currentTab = tabs[tabIdx];
  const totalTabs = tabs.length;
  const capturedCount = Object.keys(capturedImages).length;
  const totalScanned = editableResults.reduce((acc, r) => acc + r.fields.length, 0);

  // ── Camera lifecycle ──────────────────────────────────────────────────────

  const restartingRef = useRef(false);

  const stopCamera = useCallback(() => {
    const st = streamRef.current;
    if (st) {
      if (Date.now() < handoffUntil && streamAlive(st)) {
        // Queue handoff in progress — the next player's scanner re-adopts it.
      } else {
        st.getTracks().forEach((tr) => tr.stop());
        if (handoffStream === st) handoffStream = null;
      }
      streamRef.current = null;
    }
    setVideoReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (restartingRef.current) return;
    restartingRef.current = true;
    setVideoReady(false);
    try {
      let stream: MediaStream;
      if (streamAlive(handoffStream)) {
        // Re-adopt the previous player's live stream — instant camera.
        stream = handoffStream;
        if (streamRef.current && streamRef.current !== stream) {
          streamRef.current.getTracks().forEach((tr) => tr.stop());
        }
      } else {
        // Stop any existing tracks before requesting a new stream
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((tr) => tr.stop());
          streamRef.current = null;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }
      handoffStream = stream;
      streamRef.current = stream;
      // Poll for the video element in case React hasn't painted yet
      let waited = 0;
      while (!videoRef.current && waited < 600) {
        await new Promise((r) => setTimeout(r, 50));
        waited += 50;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(t.cameraErr);
    } finally {
      restartingRef.current = false;
    }
  }, [t.cameraErr]);

  // Start camera on mount; camera stays on for the full capture session.
  useEffect(() => {
    mountedScanners++;
    startCamera();
    return () => { mountedScanners--; stopCamera(); };
  }, [startCamera, stopCamera]);

  // ── Camera watchdog: restart if stream dies silently (common on iOS) ──────
  // Fires every 4 s; checks if tracks are alive and video is playing.
  useEffect(() => {
    if (phase !== "capture") return;
    const check = setInterval(async () => {
      if (restartingRef.current) return;
      const video = videoRef.current;
      const tracks = streamRef.current?.getVideoTracks() ?? [];
      const trackDead = tracks.length === 0 || tracks[0].readyState === "ended";
      const videoDead = !video || video.paused || video.ended || video.videoWidth === 0;
      if (trackDead || videoDead) {
        await startCamera();
      }
    }, 4000);
    return () => clearInterval(check);
  }, [phase, startCamera]);

  // ── Restart on visibility restore (screen wakes up / app returns) ─────────
  useEffect(() => {
    if (phase !== "capture") return;
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      const video = videoRef.current;
      const tracks = streamRef.current?.getVideoTracks() ?? [];
      if (tracks[0]?.readyState === "ended" || video?.paused) {
        await startCamera();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [phase, startCamera]);

  // Poll for video readiness (videoWidth > 0 = decoder has a frame)
  useEffect(() => {
    if (phase !== "capture") return;
    const poll = setInterval(() => {
      const v = videoRef.current;
      const track = streamRef.current?.getVideoTracks()[0];
      const alive = !!v && v.videoWidth > 0 && !!track && track.readyState === "live";
      setVideoReady(alive);
    }, 200);
    return () => clearInterval(poll);
  }, [phase]);

  // rAF loop — continuously paints video frames to the hidden canvas.
  // This is the only reliable capture method on iOS Safari (GPU frame sync).
  // The loop runs throughout the entire capture phase; switching tabs does NOT
  // stop/restart it. Camera stays active until the user presses "Escanear".
  useEffect(() => {
    if (phase !== "capture") {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let lastDraw = 0;
    const drawFrame = (ts: number) => {
      if (document.hidden || ts - lastDraw < 80) { // ~12fps is plenty for capture
        rafRef.current = requestAnimationFrame(drawFrame);
        return;
      }
      lastDraw = ts;
      const video = videoRef.current;
      const canvas = captureCanvasRef.current;
      if (video && canvas) {
        if (video.paused && !video.ended && streamRef.current) {
          // Stream is still alive but video element got paused — resume it
          video.play().catch(() => {});
        }
        if (video.videoWidth > 0 && !video.paused && !video.ended) {
          if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
          if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
          canvas.getContext("2d")?.drawImage(video, 0, 0);
        }
      }
      rafRef.current = requestAnimationFrame(drawFrame);
    };

    rafRef.current = requestAnimationFrame(drawFrame);
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [phase]);

  // ── Tab navigation ────────────────────────────────────────────────────────

  const handleTabClick = useCallback((idx: number) => {
    if (processing || phase === "review") return;
    setTabIdx(idx);
  }, [processing, phase]);

  // ── Capture (saves image locally — no API call yet) ───────────────────────

  const handleCapture = useCallback(async () => {
    if (processing) return;
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setCameraError(t.cameraErr);
      return;
    }
    setCameraError(null);

    try {
      // Copy the current rAF canvas frame (most reliable on iOS Safari)
      const out = document.createElement("canvas");
      const ctx = out.getContext("2d")!;
      const live = captureCanvasRef.current;

      if (live && live.width > 0 && live.height > 0) {
        out.width = live.width;
        out.height = live.height;
        ctx.drawImage(live, 0, 0);
      } else {
        // Fallback: direct drawImage from video element
        out.width = video.videoWidth;
        out.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
      }

      // Crop to the scan frame overlay — only the stats table area
      const cropped = scanFrameRef.current
        ? cropToScanFrame(out, video, scanFrameRef.current)
        : out;

      // Dead-camera guard: a frozen/black frame encodes fine and would be
      // silently saved — sample the crop and reject near-black captures.
      // (Tiny 32×18 read — cheap, unlike encoding the full frame.)
      try {
        const probe = document.createElement("canvas");
        probe.width = 32; probe.height = 18;
        probe.getContext("2d")!.drawImage(cropped, 0, 0, 32, 18);
        const px = probe.getContext("2d")!.getImageData(0, 0, 32, 18).data;
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += (px[i] + px[i + 1] + px[i + 2]) / 3;
        if (sum / (px.length / 4) < 6) {
          void startCamera();
          throw new Error(t.frameErr);
        }
      } catch (probeErr) {
        if (probeErr instanceof Error && probeErr.message === t.frameErr) throw probeErr;
        // getImageData can throw on odd browsers — never block a real capture
      }

      // INSTANT feedback: the frame is already copied off the live canvas, so
      // the user can move on immediately. The JPEG encode happens async via
      // toBlob — the old synchronous toDataURL ran on the UI thread and could
      // freeze the capture button for many seconds on iOS under GPU/memory
      // pressure (the intermittent 7-11s "gravando…" hangs).
      try { navigator.vibrate?.(30); } catch { /* no haptics */ }
      setTabToast(t.tabRead(currentTab.label));
      if (tabIdx < tabs.length - 1) {
        window.setTimeout(() => { setTabToast(null); setTabIdx((i) => i + 1); }, 1200);
      } else {
        window.setTimeout(() => setTabToast(null), 1600);
      }

      const tabIdSnapshot = currentTab.id;
      pendingEncodesRef.current++;
      cropped.toBlob((blob) => {
        if (!blob) {
          pendingEncodesRef.current--;
          setCameraError(t.captureErr);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          pendingEncodesRef.current--;
          const base64 = (reader.result as string).split(",")[1] ?? "";
          if (!base64 || base64.length < 500) { setCameraError(t.captureErr); return; }
          setCapturedImages((prev) => ({ ...prev, [tabIdSnapshot]: { base64, mimeType: "image/jpeg" } }));
        };
        reader.onerror = () => {
          pendingEncodesRef.current--;
          setCameraError(t.captureErr);
        };
        reader.readAsDataURL(blob);
      }, "image/jpeg", 0.92);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : t.captureErr);
    }
  }, [currentTab.id, currentTab.label, tabIdx, tabs.length, processing, startCamera, t]);

  // ── Scan all captured images in parallel ──────────────────────────────────

  const handleScanAll = useCallback(async () => {
    if (processing || capturedCount === 0) return;

    setProcessing(true);
    if (onNextPlayer) {
      // Keep the stream warm through processing/review so the next player's
      // scanner opens instantly (review time is covered by a generous window).
      grantHandoff(180000);
    } else {
      stopCamera();
    }
    setPhase("processing");

    try {
      // Wait for background encodes still in flight (captures are instant,
      // encodes lag by a moment) — bounded so a stuck encode can't hang us.
      const waitStart = Date.now();
      while (pendingEncodesRef.current > 0 && Date.now() - waitStart < 6000) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const images = capturedImagesRef.current;
      const tabsToScan = tabs.filter((tb) => images[tb.id]);

      // Fire all OCR requests simultaneously
      const settled = await Promise.allSettled(
        tabsToScan.map((tb) =>
          runAiOcr(images[tb.id].base64, images[tb.id].mimeType, tb),
        ),
      );

      const tabResults: TabResult[] = [];
      for (const r of settled) {
        if (r.status === "fulfilled") tabResults.push(r.value);
      }

      setEditableResults(tabResults);

      // Immediately fill fields in the form drawer
      if (onPartialSave && tabResults.length > 0) {
        const patch: Partial<PlayerMatchStats> = {};
        for (const result of tabResults) {
          for (const sf of result.fields) {
            (patch as Record<string, unknown>)[sf.field.key] = sf.value;
          }
        }
        onPartialSave(patch);
      }

      setPhase("review");
    } catch (err) {
      console.error("[StatScanner] scan error:", err);
      setCameraError(err instanceof Error ? err.message : t.scanErr);
      setPhase("capture");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  }, [capturedImages, capturedCount, tabs, processing, stopCamera, startCamera, onPartialSave, onNextPlayer, t.scanErr]);

  // ── Auto-scan: every tab captured → fire the scan without an extra tap ────
  const autoScanFiredRef = useRef(false);
  useEffect(() => {
    if (phase !== "capture" || processing) return;
    if (capturedCount === totalTabs && totalTabs > 0 && !autoScanFiredRef.current) {
      autoScanFiredRef.current = true;
      const id = window.setTimeout(() => { void handleScanAll(); }, 900);
      return () => window.clearTimeout(id);
    }
  }, [capturedCount, totalTabs, phase, processing, handleScanAll]);

  // ── Upload / screenshot ───────────────────────────────────────────────────

  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      setCameraError(null);
      setProcessing(true);

      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(",")[1]);
          reader.onerror = () => reject(new Error("Failed to read file"));
          reader.readAsDataURL(file);
        });

        // Save to capturedImages (same flow as camera capture)
        setCapturedImages((prev) => ({
          ...prev,
          [currentTab.id]: { base64, mimeType: file.type || "image/jpeg" },
        }));

        // Same feedback contract as camera capture: toast on EVERY upload,
        // auto-advance only when a next tab exists
        try { navigator.vibrate?.(30); } catch { /* no haptics */ }
        setTabToast(t.tabRead(currentTab.label));
        if (tabIdx < tabs.length - 1) {
          window.setTimeout(() => { setTabToast(null); setTabIdx((i) => i + 1); }, 1200);
        } else {
          window.setTimeout(() => setTabToast(null), 1600);
        }
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : t.fileReadErr);
      } finally {
        setProcessing(false);
      }
    },
    [currentTab.id, currentTab.label, tabIdx, tabs.length, t],
  );

  // ── Skip tab ──────────────────────────────────────────────────────────────

  const handleSkipTab = useCallback(() => {
    if (tabIdx < tabs.length - 1) setTabIdx((i) => i + 1);
  }, [tabIdx, tabs.length]);

  // ── Retake ────────────────────────────────────────────────────────────────

  const handleRetake = useCallback(async () => {
    // Keep the captured images: the user usually wants to redo ONE tab, not
    // all five. Auto-scan stays off until they press Escanear again.
    autoScanFiredRef.current = true;
    setPhase("capture");
    setTabIdx(0);
    setEditableResults([]);
    setCameraError(null);
    await startCamera();
  }, [startCamera]);

  // ── Review actions ────────────────────────────────────────────────────────

  const buildPatch = useCallback((): Partial<PlayerMatchStats> => {
    const patch: Partial<PlayerMatchStats> = {};
    for (const result of editableResults)
      for (const sf of result.fields)
        (patch as Record<string, unknown>)[sf.field.key] = sf.value;
    return patch;
  }, [editableResults]);

  // Exit the scan session entirely: apply values and RELEASE the camera.
  const handleApplyAndExit = useCallback(() => {
    onConfirm(buildPatch());
    killHandoffStream();
    onClose();
  }, [buildPatch, onConfirm, onClose]);

  // Header × — abort without applying, camera released.
  const handleAbort = useCallback(() => {
    killHandoffStream();
    onClose();
  }, [onClose]);

  // Straight to the next player: apply, hand the live camera over, advance.
  // No confirmation step — the review screen WAS the confirmation.
  const handleConfirmNext = useCallback(() => {
    onConfirm(buildPatch());
    grantHandoff(15000);
    onClose();
    onNextPlayer?.();
  }, [buildPatch, onConfirm, onClose, onNextPlayer]);

  const updateFieldValue = useCallback((tabId: string, fieldKey: string, value: number) => {
    setEditableResults((prev) =>
      prev.map((r) =>
        r.tab.id === tabId
          ? {
              ...r,
              fields: r.fields.map((sf) =>
                sf.field.key === fieldKey ? { ...sf, value, uncertain: false } : sf,
              ),
            }
          : r,
      ),
    );
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return createPortal(
    <div
      className="fixed inset-0 z-[350] flex flex-col"
      style={{ background: "rgba(0,0,0,0.92)", height: "100dvh", paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      {/* Hidden canvas — rAF loop paints every video frame here for iOS-safe capture */}
      <canvas ref={captureCanvasRef} style={{ display: "none" }} aria-hidden="true" />

      {/* Tab capture toast */}
      {tabToast && (
        <div className="absolute top-16 left-0 right-0 flex justify-center z-20 pointer-events-none">
          <div className="px-5 py-2.5 rounded-full text-sm font-bold text-white" style={{ background: "rgba(16,185,129,0.9)", boxShadow: "0 4px 20px rgba(16,185,129,0.4)" }}>
            {tabToast}
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <div
        className="flex items-center justify-between px-4 py-3 flex-shrink-0"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div className="flex items-center gap-3">
          <span className="text-lg">📷</span>
          <div>
            <p className="text-white font-bold text-sm">{playerName}</p>
            <p className="text-white/40 text-xs">
              {scanQueuePos ? `${t.playerOf(scanQueuePos.current, scanQueuePos.total)} · ` : ""}
              {t.tabsOf(capturedCount, totalTabs)}
            </p>
          </div>
        </div>
        <button
          onClick={handleAbort}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white transition-colors text-xl leading-none"
        >
          ×
        </button>
      </div>

      {/* ── Tab bar — 3 states: active / captured (📷) / scanned (✓) ── */}
      <div
        className="flex items-center gap-1.5 px-4 py-2.5 flex-shrink-0 overflow-x-auto"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        {tabs.map((tab, i) => {
          const isScanned = editableResults.some((r) => r.tab.id === tab.id);
          const isCaptured = !isScanned && !!capturedImages[tab.id];
          const active = i === tabIdx && phase !== "review";

          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(i)}
              disabled={processing}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all disabled:opacity-40"
              style={{
                background: isScanned
                  ? "rgba(34,197,94,0.12)"
                  : isCaptured
                    ? "rgba(59,130,246,0.12)"
                    : active
                      ? "rgba(var(--club-primary-rgb),0.18)"
                      : "rgba(255,255,255,0.05)",
                color: isScanned
                  ? "#4ade80"
                  : isCaptured
                    ? "#60a5fa"
                    : active
                      ? "var(--club-primary)"
                      : "rgba(255,255,255,0.3)",
                border: `1px solid ${
                  isScanned
                    ? "rgba(34,197,94,0.2)"
                    : isCaptured
                      ? "rgba(59,130,246,0.2)"
                      : active
                        ? "rgba(var(--club-primary-rgb),0.3)"
                        : "rgba(255,255,255,0.07)"
                }`,
                cursor: processing ? "not-allowed" : "pointer",
              }}
            >
              <span>{isScanned ? "✓" : isCaptured ? "📷" : tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── Phase: Capture ── */}
      {phase === "capture" && (
        <div className="flex-1 relative min-h-0 bg-black overflow-hidden">
          {/* Full-screen video feed */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Scan frame overlay — ref used to compute crop bounds */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              ref={scanFrameRef}
              className="w-5/6 rounded-2xl"
              style={{
                height: "42%",
                border: "2px solid rgba(var(--club-primary-rgb),0.7)",
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)",
              }}
            />
          </div>

          {/* Instruction bar */}
          <div className="absolute top-0 left-0 right-0 z-10">
            <div
              className="flex items-center gap-2 px-4 py-2.5"
              style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px)" }}
            >
              <span className="text-base">{currentTab.icon}</span>
              <p className="text-xs text-white/80 flex-1">{t.instruction(currentTab.label)}</p>
              {capturedImages[currentTab.id] && (
                <span className="text-[10px] text-blue-400 font-semibold shrink-0">{t.captured}</span>
              )}
            </div>
          </div>

          {/* Status badge */}
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-10">
            <div
              className="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                background: capturedImages[currentTab.id]
                  ? "rgba(59,130,246,0.25)"
                  : videoReady
                    ? "rgba(var(--club-primary-rgb),0.25)"
                    : "rgba(0,0,0,0.6)",
                color: capturedImages[currentTab.id]
                  ? "#60a5fa"
                  : videoReady
                    ? "var(--club-primary)"
                    : "rgba(255,255,255,0.4)",
                border: `1px solid ${
                  capturedImages[currentTab.id]
                    ? "rgba(59,130,246,0.4)"
                    : videoReady
                      ? "rgba(var(--club-primary-rgb),0.4)"
                      : "rgba(255,255,255,0.1)"
                }`,
                backdropFilter: "blur(12px)",
              }}
            >
              {capturedImages[currentTab.id]
                ? t.captured
                : videoReady
                  ? t.captureReady
                  : t.waiting}
            </div>
          </div>

          {/* Camera / capture error overlay */}
          {cameraError && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center p-6 z-10"
              style={{ background: "rgba(0,0,0,0.88)" }}
            >
              <div
                className="w-full max-w-xs rounded-2xl p-5 text-center"
                style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.4)" }}
              >
                <div className="text-2xl mb-3">⚠️</div>
                <p className="text-red-400 text-sm font-bold mb-1">{t.errTitle}</p>
                <p className="text-white/70 text-xs leading-relaxed mb-4 break-words">{cameraError}</p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => setCameraError(null)}
                    className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold"
                    style={{ background: "var(--club-primary)", color: "#fff" }}
                  >
                    {t.retryBtn}
                  </button>
                  <button
                    onClick={() => { setCameraError(null); handleUploadClick(); }}
                    className="w-full px-4 py-2 rounded-xl text-xs font-semibold"
                    style={{
                      background: "rgba(255,255,255,0.08)",
                      color: "rgba(255,255,255,0.6)",
                      border: "1px solid rgba(255,255,255,0.1)",
                    }}
                  >
                    {t.uploadBtn}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Action buttons — pinned to bottom */}
          <div
            className="absolute bottom-0 left-0 right-0 z-20 flex flex-col gap-2 px-4"
            style={{
              paddingTop: "16px",
              paddingBottom: "max(20px, env(safe-area-inset-bottom, 20px))",
              background: "linear-gradient(to top, rgba(0,0,0,0.97) 60%, rgba(0,0,0,0.0))",
            }}
          >
            {/* Primary CTA: Escanear X abas — appears once ≥1 image is captured */}
            {capturedCount > 0 && (
              <button
                onClick={handleScanAll}
                disabled={processing}
                className="w-full py-4 rounded-2xl font-bold text-base transition-all disabled:opacity-40 flex items-center justify-center gap-2"
                style={{
                  background: "linear-gradient(135deg, #16a34a, #15803d)",
                  color: "#fff",
                  boxShadow: "0 4px 24px rgba(22,163,74,0.4)",
                }}
              >
                {t.scanAllBtn(capturedCount)}
              </button>
            )}

            {/* Capture button */}
            <button
              onClick={handleCapture}
              disabled={!videoReady || processing}
              className="w-full py-4 rounded-2xl font-bold text-base transition-all disabled:opacity-40 flex items-center justify-center gap-2"
              style={{
                background: "var(--club-primary)",
                color: "#fff",
                boxShadow: "0 4px 24px rgba(var(--club-primary-rgb),0.5)",
              }}
            >
              {videoReady ? t.captureBtn : t.waiting}
            </button>

            {/* Secondary: skip + upload */}
            <div className="flex gap-2">
              <button
                onClick={handleSkipTab}
                className="flex-1 py-3 rounded-xl font-semibold text-xs"
                style={{
                  background: "rgba(255,255,255,0.1)",
                  color: "rgba(255,255,255,0.7)",
                  border: "1px solid rgba(255,255,255,0.15)",
                }}
              >
                {t.skip}
              </button>
              <button
                onClick={handleUploadClick}
                className="flex-1 py-3 rounded-xl font-semibold text-xs"
                style={{
                  background: "rgba(255,255,255,0.1)",
                  color: "rgba(255,255,255,0.7)",
                  border: "1px solid rgba(255,255,255,0.15)",
                }}
              >
                {t.screenshot}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Phase: Processing ── */}
      {phase === "processing" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="relative w-16 h-16">
            <div className="absolute inset-0 rounded-full border-2 border-white/10" />
            <div
              className="absolute inset-0 rounded-full border-2 border-t-transparent animate-spin"
              style={{ borderColor: "var(--club-primary) transparent transparent transparent" }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-2xl">✨</span>
          </div>
          <div>
            <p className="text-white font-bold text-lg mb-1">{t.processing}</p>
            <p className="text-white/40 text-sm">{t.scanAllBtn(capturedCount)}</p>
          </div>
          <div
            className="rounded-xl px-4 py-3 text-xs text-left w-full max-w-xs"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <p className="text-white/30 leading-relaxed">{t.processingHint}</p>
          </div>
        </div>
      )}

      {/* ── Phase: Review ── */}
      {phase === "review" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div
            className="flex-shrink-0 px-4 py-3"
            style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
          >
            <p className="text-white font-bold text-sm">{t.reviewTitle}</p>
            <p className="text-white/40 text-xs mt-0.5">
              {t.reviewSub(totalScanned)} • {playerName}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {editableResults.length === 0 ? (
              <div className="text-center py-10">
                <p className="text-white/30 text-sm">{t.noData}</p>
              </div>
            ) : (
              editableResults.map((result) => (
                <div key={result.tab.id}>
                  <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest mb-2">
                    {result.tab.icon} {result.tab.label}
                    {result.provider && (
                      <span className="ml-2 normal-case font-normal opacity-60">({result.provider})</span>
                    )}
                  </p>
                  {result.fields.map((sf) => (
                    <div
                      key={sf.field.key}
                      className="flex items-center gap-2 py-2"
                      style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}
                    >
                      <span className="text-white/50 text-xs flex-1">{sf.field.label}</span>
                      {sf.uncertain && <span className="text-yellow-400/70 text-[10px]">⚠</span>}
                      <NumInput
                        value={sf.value}
                        onChange={(v) => updateFieldValue(result.tab.id, sf.field.key, v)}
                      />
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          <div
            className="flex-shrink-0 px-4 space-y-2"
            style={{
              borderTop: "1px solid rgba(255,255,255,0.06)",
              paddingTop: "12px",
              paddingBottom: "max(16px, env(safe-area-inset-bottom, 16px))",
            }}
          >
            <div className="flex gap-2">
              <button
                onClick={handleRetake}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold"
                style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.4)" }}
              >
                {t.retake}
              </button>
              <button
                onClick={nextPlayerName && onNextPlayer ? handleConfirmNext : handleApplyAndExit}
                className="flex-[2] py-3 rounded-xl font-bold text-sm"
                style={{ background: "var(--club-primary)", color: "#fff" }}
              >
                {nextPlayerName ? t.nextPlayerBtn(nextPlayerName) : t.close}
              </button>
            </div>
            {nextPlayerName && onNextPlayer && (
              <button
                onClick={handleApplyAndExit}
                className="w-full py-2 rounded-xl text-xs font-semibold"
                style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.07)" }}
              >
                {t.exitHere}
              </button>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
