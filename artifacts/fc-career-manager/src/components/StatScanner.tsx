import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import {
  getTabsForPosition,
  parseOcrText,
  parseResumoOcr,
  countLabelMatches,
  type TabConfig,
  type FieldDef,
} from "@/lib/statScannerConfig";

interface Props {
  isGK: boolean;
  playerName: string;
  currentStats: PlayerMatchStats;
  onConfirm: (patch: Partial<PlayerMatchStats>) => void;
  onPartialSave?: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
}

type ScanPhase = "camera" | "processing" | "review";
type AutoScanStatus = "idle" | "scanning" | "found" | "error";
type ProcessingMode = "ocr" | "ai";

interface ScannedField {
  field: FieldDef;
  value: number;
  uncertain: boolean;
}

interface TabResult {
  tab: TabConfig;
  fields: ScannedField[];
  raw?: string;
  provider?: string;
  detectedTab?: string;
  tabMismatch?: boolean;
}

async function loadTesseract() {
  return import("tesseract.js");
}

/**
 * Computes Otsu's optimal threshold from image luminance histogram.
 * Adapts automatically to screen brightness / ambient lighting.
 */
function computeOtsuThreshold(data: Uint8ClampedArray): number {
  const hist = new Array(256).fill(0);
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[lum]++;
  }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0, wB = 0, maxVar = 0, threshold = 110;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const variance = wB * wF * (mB - mF) ** 2;
    if (variance > maxVar) { maxVar = variance; threshold = t; }
  }
  return threshold;
}

/**
 * Preprocesses a camera frame using Otsu's adaptive threshold.
 * EA FC: bright text on dark background → threshold separates them,
 * then invert so text is dark on white (Tesseract preference).
 */
function preprocessForCamera(source: HTMLVideoElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const W = source.videoWidth;
  const H = source.videoHeight;
  if (!W || !H) return canvas;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0, W, H);
  const imageData = ctx.getImageData(0, 0, W, H);
  const data = imageData.data;
  const threshold = computeOtsuThreshold(data);
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const binary = lum > threshold ? 0 : 255; // invert: bright text → dark
    data[i] = binary;
    data[i + 1] = binary;
    data[i + 2] = binary;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Preprocesses an uploaded screenshot for OCR.
 */
function preprocessForUpload(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  if (!W || !H) return canvas;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, W, H);
  const imageData = ctx.getImageData(0, 0, W, H);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const contrast = Math.min(255, Math.max(0, (lum - 128) * 2.5 + 128));
    const inv = 255 - contrast;
    data[i] = inv; data[i + 1] = inv; data[i + 2] = inv;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

async function runAiOcr(base64: string, mimeType: string, tab: TabConfig): Promise<TabResult & { provider?: string }> {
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
    const err = await response.json().catch(() => ({ error: `Erro ${response.status}` }));
    throw new Error((err as { error?: string }).error ?? `Erro ${response.status}`);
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

  return {
    tab,
    fields,
    raw: "",
    provider: data.provider,
    detectedTab: data.detectedTab,
    tabMismatch: data.tabMismatch,
  };
}

async function runOcr(canvas: HTMLCanvasElement, tab: TabConfig): Promise<TabResult> {
  const Tesseract = await loadTesseract();
  const { data } = await Tesseract.recognize(canvas, "por+eng", { logger: () => {} });
  const rawText = data.text ?? "";
  const parsed = parseOcrText(rawText, tab);

  const fields: ScannedField[] = tab.fields
    .map((f) => {
      const val = (parsed as Record<string, unknown>)[f.key];
      if (val === undefined || val === null) return null;
      const num = typeof val === "number" ? val : parseFloat(String(val));
      if (isNaN(num)) return null;
      const uncertain = f.isPct ? num > 100 : num > 200;
      return { field: f, value: num, uncertain } as ScannedField;
    })
    .filter(Boolean) as ScannedField[];

  const tabResult: TabResult = { tab, fields, raw: rawText };
  const resumo = parseResumoOcr(rawText);
  if (resumo.rating && !fields.some((f) => f.field.key === "rating")) {
    tabResult.fields = [
      { field: { key: "rating", label: "Nota total (auto)" }, value: resumo.rating, uncertain: false },
      ...fields,
    ];
  }
  return tabResult;
}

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

export function StatScanner({ isGK, playerName, currentStats, onConfirm, onPartialSave, onClose, onNextPlayer }: Props) {
  const tabs = getTabsForPosition(isGK);
  const [tabIdx, setTabIdx] = useState(0);
  const [phase, setPhase] = useState<ScanPhase>("camera");
  const [results, setResults] = useState<TabResult[]>([]);
  const [processing, setProcessing] = useState(false);
  const [processingMode, setProcessingMode] = useState<ProcessingMode>("ocr");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [editableResults, setEditableResults] = useState<TabResult[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [autoScanStatus, setAutoScanStatus] = useState<AutoScanStatus>("idle");
  const [tabMismatchWarning, setTabMismatchWarning] = useState<{ expected: string; detected: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAutoScanningRef = useRef(false);
  const autoScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabIdxRef = useRef(tabIdx);

  useEffect(() => { tabIdxRef.current = tabIdx; }, [tabIdx]);

  const currentTab = tabs[tabIdx];
  const isLastTab = tabIdx === tabs.length - 1;
  const totalTabs = tabs.length;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (autoScanTimerRef.current) {
      clearTimeout(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }
    isAutoScanningRef.current = false;
    setVideoReady(false);
    setAutoScanStatus("idle");
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setVideoReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError("Não foi possível acessar a câmera. Verifique as permissões do navegador.");
    }
  }, []);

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

  // Store applyAutoResult in ref to avoid stale closures in timer
  const applyAutoResultRef = useRef<((tabResult: TabResult) => void) | null>(null);

  const applyAutoResult = useCallback((tabResult: TabResult) => {
    const curTabIdx = tabIdxRef.current;
    const curTab = tabs[curTabIdx];
    const curIsLast = curTabIdx === tabs.length - 1;

    setResults((prev) => {
      const next = [...prev];
      const idx = next.findIndex((r) => r.tab.id === curTab.id);
      if (idx >= 0) next[idx] = tabResult; else next.push(tabResult);
      return next;
    });
    setEditableResults((prev) => {
      const combined = [...prev];
      const idx = combined.findIndex((r) => r.tab.id === curTab.id);
      if (idx >= 0) combined[idx] = tabResult; else combined.push(tabResult);
      return combined;
    });

    if (curIsLast) {
      stopCamera();
      setPhase("review");
    } else {
      // Advance tab but keep camera running
      setTabIdx((i) => i + 1);
    }
  }, [tabs, stopCamera]);

  useEffect(() => { applyAutoResultRef.current = applyAutoResult; }, [applyAutoResult]);

  // Auto-scan loop: runs every 3s while camera is active and ready
  useEffect(() => {
    if (phase !== "camera" || !videoReady) return;

    const runOnce = async () => {
      if (isAutoScanningRef.current) return;
      if (!videoRef.current || videoRef.current.videoWidth === 0) return;
      isAutoScanningRef.current = true;
      setAutoScanStatus("scanning");
      try {
        const curTab = tabs[tabIdxRef.current];
        const canvas = preprocessForCamera(videoRef.current);
        const tabResult = await runOcr(canvas, curTab);
        // Gate 1: raw OCR text must contain ≥2 real EA FC field labels
        // This prevents false-positives on paper, walls, or unrelated text
        const labelCount = countLabelMatches(tabResult.raw ?? "", curTab);
        if (labelCount < 2) {
          setAutoScanStatus("idle");
        } else if (tabResult.fields.length >= 2) {
          setAutoScanStatus("found");
          await new Promise((r) => setTimeout(r, 800));
          applyAutoResultRef.current?.(tabResult);
          return; // don't schedule next — tab changed or review opened
        } else {
          setAutoScanStatus("idle");
        }
      } catch {
        setAutoScanStatus("error");
        setTimeout(() => setAutoScanStatus("idle"), 1500);
      } finally {
        isAutoScanningRef.current = false;
      }
      scheduleNext();
    };

    const scheduleNext = () => {
      autoScanTimerRef.current = setTimeout(runOnce, 3000);
    };

    // First scan after 1.5s
    autoScanTimerRef.current = setTimeout(runOnce, 1500);

    return () => {
      if (autoScanTimerRef.current) clearTimeout(autoScanTimerRef.current);
    };
  }, [phase, videoReady, tabIdx, tabs]);

  const applyTabResult = useCallback(async (tabResult: TabResult) => {
    setTabMismatchWarning(null);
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
    // Save this tab's fields immediately so closing scanner mid-way preserves progress
    if (onPartialSave && tabResult.fields.length > 0) {
      const patch: Partial<PlayerMatchStats> = {};
      for (const sf of tabResult.fields) {
        (patch as Record<string, unknown>)[sf.field.key] = sf.value;
      }
      onPartialSave(patch);
    }
    if (tabIdx === tabs.length - 1) {
      setPhase("review");
    } else {
      setTabIdx((i) => i + 1);
      setPhase("camera");
      await startCamera();
    }
  }, [tabIdx, tabs.length, startCamera, onPartialSave]);

  // Manual capture with Tesseract (free, offline)
  const handleCapture = useCallback(async () => {
    if (!videoRef.current || processing) return;
    if (videoRef.current.videoWidth === 0) {
      setCameraError("A câmera ainda não está pronta. Aguarde um instante.");
      return;
    }
    if (autoScanTimerRef.current) { clearTimeout(autoScanTimerRef.current); autoScanTimerRef.current = null; }
    isAutoScanningRef.current = false;

    setProcessing(true);
    setProcessingMode("ocr");
    setPhase("processing");
    stopCamera();
    try {
      const canvas = preprocessForCamera(videoRef.current);
      const tabResult = await runOcr(canvas, currentTab);
      await applyTabResult(tabResult);
    } catch {
      setCameraError("Erro ao processar a imagem. Tente novamente.");
      setPhase("camera");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  }, [currentTab, processing, startCamera, stopCamera, applyTabResult]);

  // Manual capture with Gemini AI (more accurate, uses API)
  const handleAiCapture = useCallback(async () => {
    if (!videoRef.current || processing) return;
    if (videoRef.current.videoWidth === 0) {
      setCameraError("A câmera ainda não está pronta. Aguarde um instante.");
      return;
    }
    if (autoScanTimerRef.current) { clearTimeout(autoScanTimerRef.current); autoScanTimerRef.current = null; }
    isAutoScanningRef.current = false;

    setProcessing(true);
    setProcessingMode("ai");
    setPhase("processing");
    stopCamera();
    try {
      const canvas = document.createElement("canvas");
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      canvas.getContext("2d")!.drawImage(videoRef.current, 0, 0);
      const base64 = canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
      const tabResult = await runAiOcr(base64, "image/jpeg", currentTab);
      if (tabResult.tabMismatch && tabResult.detectedTab) {
        // Wrong tab detected — warn user and go back to camera
        const tabLabels: Record<string, string> = {
          resumo: "Resumo", posse: "Posse de Bola", finalizacoes: "Finalizações",
          passes: "Passes", defesa: "Defesa", gl: "Goleiro",
        };
        setTabMismatchWarning({
          expected: currentTab.label,
          detected: tabLabels[tabResult.detectedTab] ?? tabResult.detectedTab,
        });
        setPhase("camera");
        await startCamera();
      } else {
        await applyTabResult(tabResult);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar com IA.";
      setCameraError(msg + " Tente novamente.");
      setPhase("camera");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  }, [currentTab, processing, startCamera, stopCamera, applyTabResult]);

  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      setProcessing(true);
      setPhase("processing");
      stopCamera();
      try {
        setProcessingMode("ai");
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(",")[1]);
        reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
        reader.readAsDataURL(file);
      });
      const mimeType = file.type || "image/jpeg";
      const tabResult = await runAiOcr(base64, mimeType, currentTab);
      await applyTabResult(tabResult);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar com IA.";
      setCameraError(msg + " Tente novamente.");
      setPhase("camera");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  },
  [currentTab, stopCamera, startCamera, applyTabResult],
  );

  const handleSkipTab = useCallback(async () => {
    if (autoScanTimerRef.current) { clearTimeout(autoScanTimerRef.current); autoScanTimerRef.current = null; }
    isAutoScanningRef.current = false;
    if (isLastTab) { stopCamera(); setPhase("review"); }
    else { setTabIdx((i) => i + 1); }
  }, [isLastTab, stopCamera]);

  const handleRetake = useCallback(async () => {
    setPhase("camera");
    setTabIdx(0);
    setResults([]);
    setEditableResults([]);
    setCameraError(null);
    setAutoScanStatus("idle");
    await startCamera();
  }, [startCamera]);

  const buildPatch = useCallback((): Partial<PlayerMatchStats> => {
    const patch: Partial<PlayerMatchStats> = {};
    for (const result of editableResults) {
      for (const sf of result.fields) {
        const key = sf.field.key as keyof PlayerMatchStats;
        const existing = currentStats[key];
        if (existing === undefined || existing === null || existing === 0) {
          (patch as Record<string, unknown>)[key] = sf.value;
        }
      }
    }
    return patch;
  }, [editableResults, currentStats]);

  const handleConfirm = useCallback(() => { onConfirm(buildPatch()); setConfirmed(true); }, [buildPatch, onConfirm]);
  const handleReplaceAll = useCallback(() => {
    const patch: Partial<PlayerMatchStats> = {};
    for (const result of editableResults)
      for (const sf of result.fields)
        (patch as Record<string, unknown>)[sf.field.key] = sf.value;
    onConfirm(patch);
    setConfirmed(true);
  }, [editableResults, onConfirm]);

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

  // Auto-scan status indicator config
  const autoScanLabel =
    autoScanStatus === "scanning" ? "🔍 Detectando..." :
    autoScanStatus === "found"    ? "✅ Lido!" :
    autoScanStatus === "error"    ? "⚠️ Tente novamente" :
    videoReady ? "⏳ Aguardando..." : "📷 Iniciando câmera...";

  const autoScanColor =
    autoScanStatus === "found"  ? "#4ade80" :
    autoScanStatus === "error"  ? "#f87171" :
    autoScanStatus === "scanning" ? "var(--club-primary)" :
    "rgba(255,255,255,0.4)";

  if (confirmed) {
    return createPortal(
      <div className="fixed inset-0 z-[350] flex items-center justify-center" style={{ background: "rgba(0,0,0,0.85)" }}>
        <div className="rounded-2xl p-8 text-center flex flex-col items-center gap-4 max-w-xs w-full mx-4" style={{ background: "#1a1030", border: "1px solid rgba(255,255,255,0.1)" }}>
          <span className="text-5xl">✅</span>
          <p className="text-white font-bold text-lg">{totalScanned} campos preenchidos</p>
          <p className="text-white/50 text-sm">Stats de <span className="text-white/80 font-semibold">{playerName}</span> salvos.</p>
          <div className="flex flex-col gap-2 w-full mt-2">
            {onNextPlayer && (
              <button onClick={() => { onClose(); onNextPlayer(); }} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(var(--club-primary-rgb),0.2)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}>
                Próximo jogador →
              </button>
            )}
            <button onClick={onClose} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)" }}>
              Fechar
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[350] flex flex-col" style={{ background: "rgba(0,0,0,0.92)" }}>
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-center gap-3">
          <span className="text-lg">📷</span>
          <div>
            <p className="text-white font-bold text-sm">{playerName}</p>
            <p className="text-white/40 text-xs">Scanner Beta</p>
          </div>
        </div>
        <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white transition-colors text-xl leading-none">×</button>
      </div>

      {/* Progress tabs */}
      {phase !== "review" && (
        <div className="flex items-center gap-1.5 px-4 py-2.5 flex-shrink-0 overflow-x-auto" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          {tabs.map((tab, i) => {
            const done = results.some((r) => r.tab.id === tab.id);
            const current = i === tabIdx;
            return (
              <div key={tab.id} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all" style={{ background: done ? "rgba(34,197,94,0.12)" : current ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.05)", color: done ? "#4ade80" : current ? "var(--club-primary)" : "rgba(255,255,255,0.3)", border: `1px solid ${done ? "rgba(34,197,94,0.2)" : current ? "rgba(var(--club-primary-rgb),0.3)" : "rgba(255,255,255,0.07)"}` }}>
                <span>{done ? "✓" : tab.icon}</span>
                <span>{tab.label}</span>
                <span className="text-[10px] opacity-50">{i + 1}/{totalTabs}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Phase: Camera */}
      {phase === "camera" && (
        <div className="flex-1 flex flex-col">
          {/* Tab mismatch warning */}
          {tabMismatchWarning ? (
            <div className="flex-shrink-0 flex items-start gap-2 px-4 py-2.5" style={{ background: "rgba(239,68,68,0.12)", borderBottom: "1px solid rgba(239,68,68,0.2)" }}>
              <span className="text-base mt-0.5">⚠️</span>
              <div className="flex-1">
                <p className="text-red-400 text-xs font-semibold">Aba errada detectada!</p>
                <p className="text-white/60 text-xs mt-0.5">
                  A IA viu <span className="text-white font-semibold">"{tabMismatchWarning.detected}"</span>, mas esperávamos{" "}
                  <span className="text-white font-semibold">"{tabMismatchWarning.expected}"</span>. Abra a aba certa no jogo e tente de novo.
                </p>
              </div>
              <button onClick={() => setTabMismatchWarning(null)} className="text-white/30 hover:text-white/60 text-lg leading-none mt-0.5">×</button>
            </div>
          ) : (
            <div className="flex-shrink-0 flex items-center gap-2 px-4 py-2" style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}>
              <span className="text-base">{currentTab.icon}</span>
              <p className="text-xs text-white/70 flex-1">
                Abra a aba <span className="text-white font-semibold">"{currentTab.label}"</span> no jogo e aponte a câmera para a TV
              </p>
            </div>
          )}

          {/* Viewfinder */}
          <div className="relative flex-1 bg-black overflow-hidden">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />

            {/* Scan frame */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-5/6 h-2/3 rounded-2xl" style={{ border: "2px solid rgba(var(--club-primary-rgb),0.7)", boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)" }} />
            </div>

            {/* Auto-scan status badge */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2">
              <div
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all"
                style={{
                  background: autoScanStatus === "found" ? "rgba(34,197,94,0.2)" : autoScanStatus === "scanning" ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(0,0,0,0.5)",
                  color: autoScanColor,
                  border: `1px solid ${autoScanStatus === "found" ? "rgba(34,197,94,0.35)" : autoScanStatus === "scanning" ? "rgba(var(--club-primary-rgb),0.35)" : "rgba(255,255,255,0.1)"}`,
                  backdropFilter: "blur(8px)",
                }}
              >
                {autoScanStatus === "scanning" && <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--club-primary)" }} />}
                {autoScanLabel}
              </div>
            </div>

            {/* Camera error */}
            {cameraError && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="rounded-xl p-4 text-center" style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)" }}>
                  <p className="text-red-400 text-sm font-semibold mb-3">{cameraError}</p>
                  <button onClick={handleUploadClick} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: "rgba(var(--club-primary-rgb),0.2)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}>
                    🖼️ Enviar print
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom bar */}
          <div className="flex flex-col gap-1.5 px-4 py-3 flex-shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="flex items-center gap-2">
              <button onClick={handleSkipTab} className="py-2.5 px-3 rounded-xl font-semibold text-xs" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.35)" }}>
                Pular
              </button>
              <button onClick={handleUploadClick} className="py-2.5 px-3 rounded-xl font-semibold text-xs" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.35)" }}>
                🖼️ Print
              </button>
              <button
                onClick={handleCapture}
                disabled={!videoReady || processing}
                className="flex-1 py-2.5 rounded-xl font-semibold text-xs transition-all disabled:opacity-40"
                style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.55)", border: "1px solid rgba(255,255,255,0.1)" }}
              >
                📸 OCR
              </button>
            </div>
            <button
              onClick={handleAiCapture}
              disabled={!videoReady || processing}
              className="w-full py-3 rounded-xl font-bold text-sm transition-all disabled:opacity-40 flex items-center justify-center gap-2"
              style={{ background: "var(--club-primary)", color: "#fff" }}
            >
              <span>✨</span>
              <span>Ler com IA (Gemini)</span>
            </button>
          </div>
        </div>
      )}

      {/* Phase: Processing */}
      {phase === "processing" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="relative w-16 h-16">
            <div className="absolute inset-0 rounded-full border-2 border-white/10" />
            <div className="absolute inset-0 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: "var(--club-primary) transparent transparent transparent" }} />
            <span className="absolute inset-0 flex items-center justify-center text-2xl">
              {processingMode === "ai" ? "✨" : "🔍"}
            </span>
          </div>
          <div>
            <p className="text-white font-bold text-lg mb-1">
              {processingMode === "ai" ? "Lendo com IA…" : "Lendo estatísticas…"}
            </p>
            <p className="text-white/40 text-sm">Aba: {currentTab.label}</p>
          </div>
          <div className="rounded-xl px-4 py-3 text-xs text-left w-full max-w-xs" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
            {processingMode === "ai" ? (
              <p className="text-white/30 leading-relaxed">
                O Gemini está analisando a imagem e extraindo os dados do jogador. Aguarde alguns segundos.
              </p>
            ) : (
              <p className="text-white/30 leading-relaxed">O OCR pode levar alguns segundos dependendo da qualidade da imagem.</p>
            )}
          </div>
        </div>
      )}

      {/* Phase: Review */}
      {phase === "review" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-shrink-0 px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <p className="text-white font-bold text-sm">Revisar dados escaneados</p>
            <p className="text-white/40 text-xs mt-0.5">{totalScanned} campo{totalScanned !== 1 ? "s" : ""} detectado{totalScanned !== 1 ? "s" : ""} • {playerName}</p>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {editableResults.length === 0 ? (
              <div className="text-center py-10">
                <p className="text-white/30 text-sm">Nenhum dado detectado.</p>
              </div>
            ) : (
              editableResults.map((result) => (
                <div key={result.tab.id}>
                  <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest mb-2">
                    {result.tab.icon} {result.tab.label}
                  </p>
                  {result.fields.map((sf) => (
                    <div key={sf.field.key} className="flex items-center gap-2 py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                      <span className="text-white/50 text-xs flex-1">{sf.field.label}</span>
                      {sf.uncertain && <span className="text-yellow-400/70 text-[10px]">⚠</span>}
                      <NumInput value={sf.value} onChange={(v) => updateFieldValue(result.tab.id, sf.field.key, v)} />
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          <div className="flex-shrink-0 px-4 py-3 space-y-2" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="flex gap-2">
              <button onClick={handleRetake} className="flex-1 py-2.5 rounded-xl text-xs font-semibold" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.4)" }}>
                ↩ Redigitalizar
              </button>
              <button onClick={handleConfirm} className="flex-[2] py-2.5 rounded-xl font-bold text-sm" style={{ background: "var(--club-primary)", color: "#fff" }}>
                Confirmar (mesclar)
              </button>
            </div>
            <button onClick={handleReplaceAll} className="w-full py-2 rounded-xl text-xs font-semibold" style={{ background: "rgba(239,68,68,0.08)", color: "rgba(239,68,68,0.6)", border: "1px solid rgba(239,68,68,0.12)" }}>
              Substituir tudo (sobrescrever campos existentes)
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
