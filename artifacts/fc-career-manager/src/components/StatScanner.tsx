import { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import {
  getTabsForPosition,
  parseOcrText,
  parseResumoOcr,
  type TabConfig,
  type FieldDef,
} from "@/lib/statScannerConfig";

interface Props {
  isGK: boolean;
  playerName: string;
  currentStats: PlayerMatchStats;
  onConfirm: (patch: Partial<PlayerMatchStats>) => void;
  onClose: () => void;
  onNextPlayer?: () => void;
}

type ScanPhase = "guide" | "camera" | "processing" | "review";

interface ScannedField {
  field: FieldDef;
  value: number;
  uncertain: boolean;
}

interface TabResult {
  tab: TabConfig;
  fields: ScannedField[];
  raw?: string;
}

async function loadTesseract() {
  return import("tesseract.js");
}

/**
 * Preprocesses a camera frame of a TV screen for OCR.
 * EA FC has light text on very dark background.
 * We use a binary threshold (rather than soft contrast) which is far more
 * robust against camera noise, glare, and TV scan-line interference.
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

  // Step 1: grayscale + binary threshold
  // EA FC: bright text (~180-255 lum) on dark bg (~0-80 lum).
  // After camera: noise pushes these ranges, but threshold at ~110 still separates them.
  // Step 2: invert so text becomes dark on white (Tesseract works best this way).
  const THRESHOLD = 110;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const binary = lum > THRESHOLD ? 0 : 255; // invert: bright text → 0 (dark)
    data[i] = binary;
    data[i + 1] = binary;
    data[i + 2] = binary;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Preprocesses an uploaded screenshot for OCR.
 * Screenshots are clean — soft contrast + invert works well.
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
    data[i] = inv;
    data[i + 1] = inv;
    data[i + 2] = inv;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

async function runOcr(canvas: HTMLCanvasElement, tab: TabConfig): Promise<TabResult> {
  const Tesseract = await loadTesseract();
  const { data } = await Tesseract.recognize(canvas, "por+eng", {
    logger: () => {},
  });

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

export function StatScanner({ isGK, playerName, currentStats, onConfirm, onClose, onNextPlayer }: Props) {
  const tabs = getTabsForPosition(isGK);
  const [tabIdx, setTabIdx] = useState(0);
  const [phase, setPhase] = useState<ScanPhase>("guide");
  const [results, setResults] = useState<TabResult[]>([]);
  const [processing, setProcessing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [editableResults, setEditableResults] = useState<TabResult[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const captureAfterCountdownRef = useRef(false);

  const currentTab = tabs[tabIdx];
  const isLastTab = tabIdx === tabs.length - 1;
  const totalTabs = tabs.length;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    captureAfterCountdownRef.current = false;
    setVideoReady(false);
    setCountdown(null);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  // Poll every 200ms to detect when video feed has real dimensions.
  // This is more reliable than onLoadedData/onCanPlay which can fire
  // before React attaches the handlers on mobile browsers.
  useEffect(() => {
    if (phase !== "camera") return;
    const poll = setInterval(() => {
      if (videoRef.current && videoRef.current.videoWidth > 0) {
        setVideoReady(true);
      }
    }, 200);
    return () => clearInterval(poll);
  }, [phase]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setVideoReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(
        "Não foi possível acessar a câmera. Verifique as permissões do navegador e tente novamente.",
      );
    }
  }, []);

  const applyTabResult = useCallback(
    (tabResult: TabResult, tab: TabConfig) => {
      setResults((prev) => {
        const next = [...prev];
        const idx = next.findIndex((r) => r.tab.id === tab.id);
        if (idx >= 0) next[idx] = tabResult;
        else next.push(tabResult);
        return next;
      });
      setEditableResults((prev) => {
        const combined = [...prev];
        const idx = combined.findIndex((r) => r.tab.id === tab.id);
        if (idx >= 0) combined[idx] = tabResult;
        else combined.push(tabResult);
        return combined;
      });
      if (isLastTab) {
        setPhase("review");
      } else {
        setTabIdx((i) => i + 1);
        setPhase("guide");
      }
    },
    [isLastTab],
  );

  const handleStartScan = useCallback(async () => {
    setPhase("camera");
    await startCamera();
  }, [startCamera]);

  const handleCapture = useCallback(async () => {
    if (!videoRef.current || processing) return;

    // Check dimensions directly — videoReady is for UI only, not a hard gate
    if (videoRef.current.videoWidth === 0) {
      setCameraError("A câmera ainda não está pronta. Aguarde um instante e tente novamente.");
      return;
    }

    setProcessing(true);
    setPhase("processing");
    stopCamera();

    try {
      const canvas = preprocessForCamera(videoRef.current);
      const tabResult = await runOcr(canvas, currentTab);
      applyTabResult(tabResult, currentTab);
    } catch {
      setCameraError("Erro ao processar a imagem. Tente novamente.");
      setPhase("camera");
      await startCamera();
    } finally {
      setProcessing(false);
    }
  }, [currentTab, processing, startCamera, stopCamera, applyTabResult]);

  // Store handleCapture in a ref so countdown interval can always call the latest version
  const handleCaptureRef = useRef(handleCapture);
  useEffect(() => {
    handleCaptureRef.current = handleCapture;
  }, [handleCapture]);

  const startCountdown = useCallback(() => {
    captureAfterCountdownRef.current = true;
    setCountdown(3);
    countdownRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c === null || c <= 1) {
          clearInterval(countdownRef.current!);
          countdownRef.current = null;
          if (captureAfterCountdownRef.current) {
            captureAfterCountdownRef.current = false;
            // Use rAF to ensure state updates have flushed before capturing
            requestAnimationFrame(() => handleCaptureRef.current());
          }
          return null;
        }
        return c - 1;
      });
    }, 1000);
  }, []);

  const handleUploadClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";

      setProcessing(true);
      setPhase("processing");
      stopCamera();

      try {
        const url = URL.createObjectURL(file);
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Falha ao carregar imagem"));
          img.src = url;
        });
        const canvas = preprocessForUpload(img);
        URL.revokeObjectURL(url);
        const tabResult = await runOcr(canvas, currentTab);
        applyTabResult(tabResult, currentTab);
      } catch {
        setCameraError("Erro ao processar a imagem enviada. Tente novamente.");
        setPhase("guide");
      } finally {
        setProcessing(false);
      }
    },
    [currentTab, applyTabResult, stopCamera],
  );

  const handleSkipTab = useCallback(() => {
    stopCamera();
    if (isLastTab) {
      setPhase("review");
    } else {
      setTabIdx((i) => i + 1);
      setPhase("guide");
    }
  }, [isLastTab, stopCamera]);

  const handleRetake = useCallback(() => {
    setPhase("guide");
    setTabIdx(0);
    setResults([]);
    setEditableResults([]);
    setCameraError(null);
  }, []);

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

  const handleConfirm = useCallback(() => {
    onConfirm(buildPatch());
    setConfirmed(true);
  }, [buildPatch, onConfirm]);

  const handleReplaceAll = useCallback(() => {
    const patch: Partial<PlayerMatchStats> = {};
    for (const result of editableResults) {
      for (const sf of result.fields) {
        (patch as Record<string, unknown>)[sf.field.key] = sf.value;
      }
    }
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
      {/* Hidden file input for upload fallback */}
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
        <div className="flex items-center gap-1.5 px-4 py-3 flex-shrink-0 overflow-x-auto">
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

      {/* Phase: Guide */}
      {phase === "guide" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6 text-center">
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center text-4xl" style={{ background: "rgba(var(--club-primary-rgb),0.12)", border: "2px solid rgba(var(--club-primary-rgb),0.2)" }}>
            {currentTab.icon}
          </div>
          <div>
            <p className="text-white font-bold text-xl mb-2">Aba: {currentTab.label}</p>
            <p className="text-white/50 text-sm leading-relaxed">
              Abra a aba <span className="text-white/80 font-semibold">"{currentTab.label}"</span> no jogo, aponte a câmera para a tela e pressione Capturar.
            </p>
          </div>
          <div className="rounded-xl px-4 py-3 text-sm text-left w-full" style={{ background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.15)" }}>
            <p className="text-yellow-300/70 font-semibold mb-1">💡 Dicas para melhor leitura</p>
            <ul className="text-yellow-200/50 text-xs space-y-1 list-disc list-inside">
              <li>Aumente o brilho da TV/monitor ao máximo</li>
              <li>Mantenha o celular paralelo à tela, sem inclinação</li>
              <li>Espere a câmera focar antes de capturar</li>
            </ul>
          </div>
          {cameraError && (
            <div className="rounded-xl px-4 py-3 text-sm text-left w-full" style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.25)" }}>
              <p className="text-red-400 text-xs">{cameraError}</p>
            </div>
          )}
          <div className="flex flex-col gap-2 w-full max-w-xs">
            <button onClick={handleStartScan} className="w-full py-3.5 rounded-xl font-bold text-base transition-all" style={{ background: "var(--club-primary)", color: "#fff" }}>
              📷 Iniciar câmera
            </button>
            <button onClick={handleUploadClick} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.55)", border: "1px solid rgba(255,255,255,0.08)" }}>
              🖼️ Enviar print (alternativa)
            </button>
            <button onClick={handleSkipTab} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.3)" }}>
              Pular esta aba →
            </button>
          </div>
        </div>
      )}

      {/* Phase: Camera */}
      {phase === "camera" && (
        <div className="flex-1 flex flex-col">
          <div className="relative flex-1 bg-black overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Viewfinder */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-5/6 h-2/3 rounded-2xl" style={{ border: "2px solid rgba(var(--club-primary-rgb),0.7)", boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)" }} />
            </div>

            {/* Camera not-ready indicator */}
            {!videoReady && !cameraError && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-10 rounded-full border-2 border-white/20 border-t-white/70 animate-spin" />
                  <p className="text-white/50 text-sm">Iniciando câmera…</p>
                </div>
              </div>
            )}

            {/* Countdown overlay */}
            {countdown !== null && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="text-white font-black" style={{ fontSize: 96, textShadow: "0 0 40px rgba(0,0,0,0.8)" }}>
                  {countdown}
                </span>
              </div>
            )}

            {/* Camera ready badge */}
            {videoReady && countdown === null && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold" style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.3)" }}>
                  <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                  Câmera pronta
                </div>
              </div>
            )}

            {/* Camera error */}
            {cameraError && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="rounded-xl p-4 text-center" style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)" }}>
                  <p className="text-red-400 text-sm font-semibold mb-3">{cameraError}</p>
                  <button onClick={handleUploadClick} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: "rgba(var(--club-primary-rgb),0.2)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}>
                    🖼️ Enviar print em vez disso
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Capture bar */}
          <div className="flex items-center gap-3 px-4 py-4 flex-shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <button onClick={handleSkipTab} className="flex-1 py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>
              Pular
            </button>
            {videoReady && countdown === null ? (
              <button
                onClick={startCountdown}
                className="flex-[2] py-3.5 rounded-xl font-bold text-base transition-all"
                style={{ background: "var(--club-primary)", color: "#fff" }}
              >
                📸 Capturar (3s)
              </button>
            ) : countdown !== null ? (
              <div className="flex-[2] py-3.5 rounded-xl font-bold text-base text-center" style={{ background: "rgba(var(--club-primary-rgb),0.3)", color: "var(--club-primary)" }}>
                Capturando em {countdown}…
              </div>
            ) : (
              <div className="flex-[2] py-3.5 rounded-xl font-bold text-base text-center opacity-40" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.4)" }}>
                Aguardando câmera…
              </div>
            )}
          </div>
        </div>
      )}

      {/* Phase: Processing */}
      {phase === "processing" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="w-16 h-16 rounded-full border-4 border-white/10 border-t-white/60 animate-spin" />
          <div>
            <p className="text-white font-bold text-lg">Analisando imagem…</p>
            <p className="text-white/40 text-sm mt-1">Reconhecendo números com OCR</p>
          </div>
        </div>
      )}

      {/* Phase: Review */}
      {phase === "review" && (
        <div className="flex-1 overflow-y-auto">
          <div className="px-4 pt-4 pb-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-white font-bold text-base">Revisão dos dados</p>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80" }}>
                {totalScanned} campos
              </span>
            </div>
            <p className="text-white/40 text-xs mb-4">Verifique e ajuste os valores antes de confirmar.</p>

            {editableResults.length === 0 && (
              <div className="text-center py-12">
                <p className="text-white/30 text-sm">Nenhum dado foi lido.</p>
                <p className="text-white/20 text-xs mt-1">Tente aumentar o brilho da TV e manter o celular paralelo à tela.</p>
                <button onClick={handleRetake} className="mt-4 text-sm font-semibold" style={{ color: "var(--club-primary)" }}>
                  Tentar novamente
                </button>
              </div>
            )}

            {editableResults.map((result) => (
              <div key={result.tab.id} className="mb-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-base">{result.tab.icon}</span>
                  <span className="text-white/70 text-xs font-bold uppercase tracking-wider">{result.tab.label}</span>
                </div>
                <div className="rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.07)" }}>
                  {result.fields.map((sf) => (
                    <div key={sf.field.key} className="flex items-center justify-between px-3 py-2.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)", background: sf.uncertain ? "rgba(251,191,36,0.06)" : "transparent" }}>
                      <div className="flex items-center gap-2 min-w-0">
                        {sf.uncertain && <span className="text-yellow-400 text-xs flex-shrink-0">⚠️</span>}
                        <span className="text-white/55 text-xs truncate">{sf.field.label}</span>
                      </div>
                      <NumInput value={sf.value} onChange={(v) => updateFieldValue(result.tab.id, sf.field.key, v)} />
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div className="mt-2 mb-6 space-y-2">
              <button onClick={handleConfirm} className="w-full py-3.5 rounded-xl font-bold text-base" style={{ background: "var(--club-primary)", color: "#fff" }}>
                ✅ Confirmar (mesclar)
              </button>
              <button onClick={handleReplaceAll} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}>
                Substituir tudo
              </button>
              <button onClick={handleRetake} className="w-full py-3 rounded-xl font-semibold text-sm" style={{ background: "rgba(239,68,68,0.08)", color: "rgba(239,68,68,0.6)" }}>
                🔄 Escanear novamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
