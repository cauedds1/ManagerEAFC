import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import { getTabsForLang, type TabConfig, type FieldDef, type ScanTab } from "@/lib/statScannerConfig";
import { useLang } from "@/hooks/useLang";

interface Props {
  isGK: boolean;
  playerName: string;
  currentStats: PlayerMatchStats;
  onConfirm: (patch: Partial<PlayerMatchStats>) => void;
  onPartialSave?: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
  initialTabId?: ScanTab;
}

type ScanPhase = "camera" | "processing" | "review";

interface ScannedField {
  field: FieldDef;
  value: number;
  uncertain: boolean;
}

interface TabResult {
  tab: TabConfig;
  fields: ScannedField[];
  provider?: string;
  detectedTab?: string;
  tabMismatch?: boolean;
}

// ─── i18n ─────────────────────────────────────────────────────────────────────

const UI = {
  pt: {
    beta: "Scanner Beta",
    instruction: (label: string) => `Abra a aba "${label}" no jogo e aponte a câmera para a TV`,
    mismatchTitle: "Aba errada detectada!",
    mismatchDetail: (detected: string, expected: string) =>
      `A IA viu "${detected}", mas esperávamos "${expected}". Abra a aba certa e tente de novo.`,
    processing: "Lendo com IA…",
    processingTab: "Aba:",
    processingHint: "O Gemini está analisando a imagem. Aguarde alguns segundos.",
    skip: "Pular",
    screenshot: "🖼️ Print",
    scanBtn: "✨ Ler com IA (Gemini)",
    cameraErr: "Não foi possível acessar a câmera. Verifique as permissões.",
    uploadBtn: "🖼️ Enviar print",
    reviewTitle: "Revisar dados escaneados",
    reviewSub: (n: number) => `${n} campo${n !== 1 ? "s" : ""} detectado${n !== 1 ? "s" : ""}`,
    noData: "Nenhum dado detectado.",
    retake: "↩ Redigitalizar",
    close: "✓ Fechar",
    replaceAll: "Substituir tudo (sobrescrever)",
    waiting: "⏳ Aguardando câmera…",
    cameraReady: "📷 Pronto — clique em Ler com IA",
  },
  en: {
    beta: "Scanner Beta",
    instruction: (label: string) => `Open the "${label}" tab in the game and point the camera at the screen`,
    mismatchTitle: "Wrong tab detected!",
    mismatchDetail: (detected: string, expected: string) =>
      `AI detected "${detected}", but expected "${expected}". Open the correct tab and try again.`,
    processing: "Reading with AI…",
    processingTab: "Tab:",
    processingHint: "Gemini is analyzing the image. Please wait a few seconds.",
    skip: "Skip",
    screenshot: "🖼️ Screenshot",
    scanBtn: "✨ Scan with AI (Gemini)",
    cameraErr: "Could not access camera. Check browser permissions.",
    uploadBtn: "🖼️ Upload screenshot",
    reviewTitle: "Review scanned data",
    reviewSub: (n: number) => `${n} field${n !== 1 ? "s" : ""} detected`,
    noData: "No data detected.",
    retake: "↩ Rescan",
    close: "✓ Close",
    replaceAll: "Replace all (overwrite existing)",
    waiting: "⏳ Waiting for camera…",
    cameraReady: "📷 Ready — click Scan with AI",
  },
  de: {
    beta: "Scanner Beta",
    instruction: (label: string) => `Öffne die Registerkarte "${label}" im Spiel und richte die Kamera auf den Bildschirm`,
    mismatchTitle: "Falsche Registerkarte erkannt!",
    mismatchDetail: (detected: string, expected: string) =>
      `KI hat "${detected}" erkannt, aber "${expected}" erwartet. Öffne die richtige Registerkarte und versuche es erneut.`,
    processing: "KI liest…",
    processingTab: "Registerkarte:",
    processingHint: "Gemini analysiert das Bild. Bitte warte einige Sekunden.",
    skip: "Überspringen",
    screenshot: "🖼️ Screenshot",
    scanBtn: "✨ Mit KI scannen (Gemini)",
    cameraErr: "Kamerazugriff fehlgeschlagen. Browserberechtigungen prüfen.",
    uploadBtn: "🖼️ Screenshot hochladen",
    reviewTitle: "Gescannte Daten prüfen",
    reviewSub: (n: number) => `${n} Feld${n !== 1 ? "er" : ""} erkannt`,
    noData: "Keine Daten erkannt.",
    retake: "↩ Erneut scannen",
    close: "✓ Schließen",
    replaceAll: "Alles ersetzen (vorhandene überschreiben)",
    waiting: "⏳ Warte auf Kamera…",
    cameraReady: "📷 Bereit — KI-Scan klicken",
  },
};

// ─── AI OCR ───────────────────────────────────────────────────────────────────

async function runAiOcr(
  base64: string,
  mimeType: string,
  tab: TabConfig,
): Promise<TabResult & { provider?: string }> {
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
    detectedTab?: string;
    tabMismatch?: boolean;
  };

  const fields: ScannedField[] = (data.fields || [])
    .map((f) => {
      const fieldDef = tab.fields.find((fd) => fd.key === f.key);
      if (!fieldDef) return null;
      return { field: fieldDef, value: f.value, uncertain: false } as ScannedField;
    })
    .filter(Boolean) as ScannedField[];

  return { tab, fields, provider: data.provider, detectedTab: data.detectedTab, tabMismatch: data.tabMismatch };
}

// ─── Numeric input component ──────────────────────────────────────────────────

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
  currentStats,
  onConfirm,
  onPartialSave,
  onClose,
  onNextPlayer,
  initialTabId,
}: Props) {
  const [lang] = useLang();
  const t = UI[lang];
  const tabs = getTabsForLang(isGK, lang);

  const initialIdx = initialTabId ? Math.max(0, tabs.findIndex((tb) => tb.id === initialTabId)) : 0;

  const [tabIdx, setTabIdx] = useState(initialIdx);
  const [phase, setPhase] = useState<ScanPhase>("camera");
  const [results, setResults] = useState<TabResult[]>([]);
  const [editableResults, setEditableResults] = useState<TabResult[]>([]);
  const [processing, setProcessing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [tabMismatchWarning, setTabMismatchWarning] = useState<{ expected: string; detected: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);

  const currentTab = tabs[tabIdx];
  const totalTabs = tabs.length;

  // ── Camera lifecycle ──────────────────────────────────────────────────────

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setVideoReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    // NOTE: do NOT clear cameraError here — the error must remain visible
    // so the user can read it. Clear it only at the start of a new scan attempt.
    setVideoReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      // Poll for the video element — it may not be in the DOM yet if
      // setPhase("camera") was called just before this (React hasn't re-rendered).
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
    }
  }, [t.cameraErr]);

  // Auto-start camera on mount
  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  // Poll for video readiness
  useEffect(() => {
    if (phase !== "camera") return;
    const poll = setInterval(() => {
      if (videoRef.current && videoRef.current.videoWidth > 0) setVideoReady(true);
    }, 200);
    return () => clearInterval(poll);
  }, [phase]);

  // Continuously paint video frames into a hidden canvas via rAF.
  // This is the only reliable capture method on iOS Safari, where
  // canvas.drawImage(video) in a one-shot call returns a black frame
  // because the GPU-rendered video frame isn't accessible to the CPU
  // canvas context at that instant. rAF keeps the canvas in sync with
  // the video decoder output on every browser tick.
  useEffect(() => {
    if (phase !== "camera") {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const drawFrame = () => {
      const video = videoRef.current;
      const canvas = captureCanvasRef.current;
      if (video && canvas && video.videoWidth > 0 && !video.paused && !video.ended) {
        if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
        if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
        canvas.getContext("2d")?.drawImage(video, 0, 0);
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

  const handleTabClick = useCallback(
    async (idx: number) => {
      if (processing) return;
      setTabMismatchWarning(null);
      setCameraError(null);
      setTabIdx(idx);
      if (phase === "review") {
        setPhase("camera");
        await startCamera();
      }
    },
    [processing, phase, startCamera],
  );

  // ── Apply result from AI scan ─────────────────────────────────────────────

  const applyTabResult = useCallback(
    async (tabResult: TabResult) => {
      setTabMismatchWarning(null);

      // Update results state
      setResults((prev) => {
        const next = [...prev];
        const idx = next.findIndex((r) => r.tab.id === tabResult.tab.id);
        if (idx >= 0) next[idx] = tabResult; else next.push(tabResult);
        return next;
      });
      setEditableResults((prev) => {
        const combined = [...prev];
        const idx = combined.findIndex((r) => r.tab.id === tabResult.tab.id);
        if (idx >= 0) combined[idx] = tabResult; else combined.push(tabResult);
        return combined;
      });

      // Immediately fill fields in the drawer — works even if scanner is closed
      if (onPartialSave && tabResult.fields.length > 0) {
        const patch: Partial<PlayerMatchStats> = {};
        for (const sf of tabResult.fields) {
          (patch as Record<string, unknown>)[sf.field.key] = sf.value;
        }
        onPartialSave(patch);
      }

      // Advance: next tab or review
      const curTabIdx = tabs.findIndex((tb) => tb.id === tabResult.tab.id);
      const nextIdx = curTabIdx + 1;
      if (nextIdx >= tabs.length) {
        stopCamera();
        setPhase("review");
      } else {
        setTabIdx(nextIdx);
        setPhase("camera");
        await startCamera();
      }
    },
    [tabs, stopCamera, startCamera, onPartialSave],
  );

  // ── Capture with AI ───────────────────────────────────────────────────────

  const handleAiCapture = useCallback(async () => {
    if (!videoRef.current || processing) return;
    if (videoRef.current.videoWidth === 0) {
      setCameraError(t.cameraErr);
      return;
    }
    setCameraError(null); // clear any previous error before new attempt
    setProcessing(true);
    setPhase("processing");

    // Stop the rAF loop first so the canvas holds the last painted frame
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    try {
      const out = document.createElement("canvas");
      const ctx = out.getContext("2d")!;
      let captured = false;

      // Strategy 1 — rAF live canvas (most reliable on iOS Safari).
      // The rAF loop keeps captureCanvasRef painted every frame while in
      // camera phase, so we just copy from it synchronously.
      const live = captureCanvasRef.current;
      if (live && live.width > 0 && live.height > 0) {
        out.width = live.width;
        out.height = live.height;
        ctx.drawImage(live, 0, 0);
        captured = true;
      }

      // Strategy 2 — ImageCapture.grabFrame() (Chrome/Android, newer Safari).
      if (!captured) {
        const track = streamRef.current?.getVideoTracks()[0];
        if (track && typeof ImageCapture !== "undefined") {
          try {
            const ic = new ImageCapture(track) as ImageCapture & { grabFrame(): Promise<ImageBitmap> };
            const bitmap = await ic.grabFrame();
            out.width = bitmap.width;
            out.height = bitmap.height;
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
            captured = true;
          } catch { /* fall through */ }
        }
      }

      // Strategy 3 — direct drawImage(video) last resort.
      if (!captured) {
        out.width = videoRef.current.videoWidth;
        out.height = videoRef.current.videoHeight;
        ctx.drawImage(videoRef.current, 0, 0);
      }

      stopCamera();

      // Guard: convert canvas to JPEG, catching SecurityError (tainted canvas on iOS).
      let base64: string;
      try {
        const dataUrl = out.toDataURL("image/jpeg", 0.9);
        base64 = dataUrl.split(",")[1] ?? "";
      } catch {
        throw new Error("Não foi possível capturar o frame. Verifique as permissões da câmera e recarregue o app.");
      }

      // Guard: reject blank/empty frames before hitting the server.
      if (!base64 || base64.length < 1000) {
        throw new Error("Frame capturado está vazio ou inválido. Aguarde a câmera estabilizar e tente novamente.");
      }
      const tabResult = await runAiOcr(base64, "image/jpeg", currentTab);

      if (tabResult.tabMismatch && tabResult.detectedTab) {
        const tabLabelMap = Object.fromEntries(tabs.map((tb) => [tb.id, tb.label]));
        setTabMismatchWarning({
          expected: currentTab.label,
          detected: tabLabelMap[tabResult.detectedTab] ?? tabResult.detectedTab,
        });
        setPhase("camera");
        await startCamera();
      } else {
        await applyTabResult(tabResult);
      }
    } catch (err) {
      console.error("[StatScanner] scan error:", err);
      const msg = err instanceof Error ? err.message : "Error";
      setCameraError(msg);
      setPhase("camera");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  }, [currentTab, processing, startCamera, stopCamera, applyTabResult, t, tabs]);

  // ── Upload / screenshot ───────────────────────────────────────────────────

  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      setCameraError(null); // clear any previous error before new attempt
      setProcessing(true);
      setPhase("processing");
      stopCamera();
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(",")[1]);
          reader.onerror = () => reject(new Error("Failed to read file"));
          reader.readAsDataURL(file);
        });
        const mimeType = file.type || "image/jpeg";
        const tabResult = await runAiOcr(base64, mimeType, currentTab);

        if (tabResult.tabMismatch && tabResult.detectedTab) {
          const tabLabelMap = Object.fromEntries(tabs.map((tb) => [tb.id, tb.label]));
          setTabMismatchWarning({
            expected: currentTab.label,
            detected: tabLabelMap[tabResult.detectedTab] ?? tabResult.detectedTab,
          });
          setPhase("camera");
          await startCamera();
        } else {
          await applyTabResult(tabResult);
        }
      } catch (err) {
        console.error("[StatScanner] upload scan error:", err);
        const msg = err instanceof Error ? err.message : "Error";
        setCameraError(msg);
        setPhase("camera");
        await startCamera();
      } finally {
        setProcessing(false);
      }
    },
    [currentTab, tabs, stopCamera, startCamera, applyTabResult],
  );

  // ── Skip tab ──────────────────────────────────────────────────────────────

  const handleSkipTab = useCallback(async () => {
    if (tabIdx === tabs.length - 1) {
      stopCamera();
      setPhase("review");
    } else {
      setTabIdx((i) => i + 1);
    }
  }, [tabIdx, tabs.length, stopCamera]);

  // ── Retake (reset from tab 0) ─────────────────────────────────────────────

  const handleRetake = useCallback(async () => {
    setPhase("camera");
    setTabIdx(0);
    setResults([]);
    setEditableResults([]);
    setCameraError(null);
    setTabMismatchWarning(null);
    await startCamera();
  }, [startCamera]);

  // ── Review actions ────────────────────────────────────────────────────────

  const handleClose = useCallback(() => {
    // Data was already saved via onPartialSave — just close
    onClose();
  }, [onClose]);

  const handleReplaceAll = useCallback(() => {
    const patch: Partial<PlayerMatchStats> = {};
    for (const result of editableResults)
      for (const sf of result.fields)
        (patch as Record<string, unknown>)[sf.field.key] = sf.value;
    onConfirm(patch);
    onClose();
  }, [editableResults, onConfirm, onClose]);

  const updateFieldValue = useCallback((tabId: string, fieldKey: string, value: number) => {
    setEditableResults((prev) =>
      prev.map((r) =>
        r.tab.id === tabId
          ? { ...r, fields: r.fields.map((sf) => (sf.field.key === fieldKey ? { ...sf, value, uncertain: false } : sf)) }
          : r,
      ),
    );
  }, []);

  const totalScanned = editableResults.reduce((acc, r) => acc + r.fields.length, 0);

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  return createPortal(
    <div
      className="fixed inset-0 z-[350] flex flex-col"
      style={{ background: "rgba(0,0,0,0.92)", height: "100dvh" }}
    >
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      {/* Hidden canvas kept in DOM — rAF loop paints every video frame here so
          capture is always available regardless of browser GPU acceleration */}
      <canvas ref={captureCanvasRef} style={{ display: "none" }} aria-hidden="true" />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-center gap-3">
          <span className="text-lg">📷</span>
          <div>
            <p className="text-white font-bold text-sm">{playerName}</p>
            <p className="text-white/40 text-xs">{t.beta}</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white transition-colors text-xl leading-none"
        >
          ×
        </button>
      </div>

      {/* Tab navigation — always visible, clickable */}
      <div
        className="flex items-center gap-1.5 px-4 py-2.5 flex-shrink-0 overflow-x-auto"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        {tabs.map((tab, i) => {
          const done = results.some((r) => r.tab.id === tab.id);
          const active = i === tabIdx && phase !== "review";
          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(i)}
              disabled={processing}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all disabled:opacity-40"
              style={{
                background: done
                  ? "rgba(34,197,94,0.12)"
                  : active
                    ? "rgba(var(--club-primary-rgb),0.18)"
                    : "rgba(255,255,255,0.05)",
                color: done ? "#4ade80" : active ? "var(--club-primary)" : "rgba(255,255,255,0.3)",
                border: `1px solid ${done ? "rgba(34,197,94,0.2)" : active ? "rgba(var(--club-primary-rgb),0.3)" : "rgba(255,255,255,0.07)"}`,
                cursor: processing ? "not-allowed" : "pointer",
              }}
            >
              <span>{done ? "✓" : tab.icon}</span>
              <span>{tab.label}</span>
              <span className="text-[10px] opacity-50">{i + 1}/{totalTabs}</span>
            </button>
          );
        })}
      </div>

      {/* Phase: Camera */}
      {(phase === "camera") && (
        <div className="flex-1 relative min-h-0 bg-black overflow-hidden">
          {/* Full-screen video feed */}
          <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" />

          {/* Scan frame */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className="w-5/6 rounded-2xl"
              style={{
                height: "42%",
                border: "2px solid rgba(var(--club-primary-rgb),0.7)",
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)",
              }}
            />
          </div>

          {/* Instruction bar — top overlay */}
          <div className="absolute top-0 left-0 right-0 z-10">
            {tabMismatchWarning ? (
              <div
                className="flex items-start gap-2 px-4 py-2.5"
                style={{ background: "rgba(239,68,68,0.88)", backdropFilter: "blur(8px)" }}
              >
                <span className="text-base mt-0.5">⚠️</span>
                <div className="flex-1">
                  <p className="text-white text-xs font-semibold">{t.mismatchTitle}</p>
                  <p className="text-white/80 text-xs mt-0.5">
                    {t.mismatchDetail(tabMismatchWarning.detected, tabMismatchWarning.expected)}
                  </p>
                </div>
                <button
                  onClick={() => setTabMismatchWarning(null)}
                  className="text-white/60 hover:text-white text-lg leading-none mt-0.5"
                >
                  ×
                </button>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 px-4 py-2.5"
                style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(8px)" }}
              >
                <span className="text-base">{currentTab.icon}</span>
                <p className="text-xs text-white/80 flex-1">{t.instruction(currentTab.label)}</p>
              </div>
            )}
          </div>

          {/* Status badge — center top */}
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-10">
            <div
              className="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                background: videoReady ? "rgba(var(--club-primary-rgb),0.25)" : "rgba(0,0,0,0.6)",
                color: videoReady ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                border: `1px solid ${videoReady ? "rgba(var(--club-primary-rgb),0.4)" : "rgba(255,255,255,0.1)"}`,
                backdropFilter: "blur(12px)",
              }}
            >
              {videoReady ? (lang === "de" ? "📷 Bereit" : lang === "en" ? "📷 Ready" : "📷 Pronto") : t.waiting}
            </div>
          </div>

          {/* Camera error overlay — high contrast, always visible */}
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
                <p className="text-red-400 text-sm font-bold mb-1">Erro no scan</p>
                <p className="text-white/70 text-xs leading-relaxed mb-4 break-words">{cameraError}</p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => setCameraError(null)}
                    className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold"
                    style={{
                      background: "var(--club-primary)",
                      color: "#fff",
                    }}
                  >
                    Tentar novamente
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

          {/* Action buttons — absolutely pinned to bottom, always visible */}
          <div
            className="absolute bottom-0 left-0 right-0 z-20 flex flex-col gap-2 px-4"
            style={{
              paddingTop: "16px",
              paddingBottom: "max(20px, env(safe-area-inset-bottom, 20px))",
              background: "linear-gradient(to top, rgba(0,0,0,0.97) 60%, rgba(0,0,0,0.0))",
            }}
          >
            {/* Main AI scan button */}
            <button
              onClick={handleAiCapture}
              disabled={!videoReady || processing}
              className="w-full py-4 rounded-2xl font-bold text-base transition-all disabled:opacity-40 flex items-center justify-center gap-2"
              style={{
                background: "var(--club-primary)",
                color: "#fff",
                boxShadow: "0 4px 24px rgba(var(--club-primary-rgb),0.5)",
              }}
            >
              ✨ {t.scanBtn.replace("✨ ", "")}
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

      {/* Phase: Processing */}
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
            <p className="text-white/40 text-sm">{t.processingTab} {currentTab.label}</p>
          </div>
          <div
            className="rounded-xl px-4 py-3 text-xs text-left w-full max-w-xs"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <p className="text-white/30 leading-relaxed">{t.processingHint}</p>
          </div>
        </div>
      )}

      {/* Phase: Review */}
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
                      <NumInput value={sf.value} onChange={(v) => updateFieldValue(result.tab.id, sf.field.key, v)} />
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
                onClick={handleClose}
                className="flex-[2] py-2.5 rounded-xl font-bold text-sm"
                style={{ background: "var(--club-primary)", color: "#fff" }}
              >
                {t.close}
              </button>
            </div>
            {onNextPlayer && (
              <button
                onClick={() => { onClose(); onNextPlayer(); }}
                className="w-full py-2.5 rounded-xl text-xs font-semibold"
                style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}
              >
                {lang === "pt" ? "Próximo jogador →" : lang === "de" ? "Nächster Spieler →" : "Next player →"}
              </button>
            )}
            <button
              onClick={handleReplaceAll}
              className="w-full py-2 rounded-xl text-xs font-semibold"
              style={{
                background: "rgba(239,68,68,0.08)",
                color: "rgba(239,68,68,0.6)",
                border: "1px solid rgba(239,68,68,0.12)",
              }}
            >
              {t.replaceAll}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
