import { useState, useRef, useEffect } from "react";
import type { MatchStats } from "@/types/match";
import { useLang } from "@/hooks/useLang";

const SCANNER_I18N: Record<"pt" | "en" | "de" | "es", Record<string, string>> = {
  pt: {
    title: "Scanner de Estatísticas",
    subtitle: "Tela de resumo da partida",
    uploadHint: "Tire um print da tela de resumo da partida no EA FC e faça o upload abaixo.",
    pickGallery: "Selecionar imagem da galeria",
    useCamera: "Usar câmera",
    analyzing: "Analisando estatísticas...",
    aiRead: "Lido por IA",
    statHeader: "Estatística",
    noValues: "Nenhum valor foi reconhecido. Tente novamente com uma imagem mais nítida.",
    retry: "Tentar novamente",
    cancel: "Cancelar",
    confirm: "Confirmar",
  },
  en: {
    title: "Stats Scanner",
    subtitle: "Match summary screen",
    uploadHint: "Take a screenshot of the EA FC match summary screen and upload it below.",
    pickGallery: "Select image from gallery",
    useCamera: "Use camera",
    analyzing: "Analyzing stats...",
    aiRead: "AI read",
    statHeader: "Stat",
    noValues: "No values were recognized. Try again with a clearer image.",
    retry: "Try again",
    cancel: "Cancel",
    confirm: "Confirm",
  },
  de: {
    title: "Statistik-Scanner",
    subtitle: "Spielzusammenfassung",
    uploadHint: "Mach einen Screenshot der EA FC-Spielzusammenfassung und lade ihn unten hoch.",
    pickGallery: "Bild aus Galerie auswählen",
    useCamera: "Kamera verwenden",
    analyzing: "Statistiken werden analysiert...",
    aiRead: "KI gelesen",
    statHeader: "Statistik",
    noValues: "Keine Werte erkannt. Versuche es erneut mit einem klareren Bild.",
    retry: "Erneut versuchen",
    cancel: "Abbrechen",
    confirm: "Bestätigen",
  },
  es: {
    title: "Escáner de Estadísticas",
    subtitle: "Pantalla de resumen del partido",
    uploadHint: "Toma una captura de pantalla del resumen del partido en EA FC y súbela abajo.",
    pickGallery: "Seleccionar imagen de la galería",
    useCamera: "Usar cámara",
    analyzing: "Analizando estadísticas...",
    aiRead: "Leído por IA",
    statHeader: "Estadística",
    noValues: "No se reconoció ningún valor. Intenta de nuevo con una imagen más clara.",
    retry: "Intentar de nuevo",
    cancel: "Cancelar",
    confirm: "Confirmar",
  },
};

interface ScannedStats {
  homePossession?: number;
  awayPossession?: number;
  homeShots?: number;
  awayShots?: number;
  homeShotsOnTarget?: number;
  awayShotsOnTarget?: number;
  homePassAttempts?: number;
  awayPassAttempts?: number;
  homePassAccuracy?: number;
  awayPassAccuracy?: number;
  homeDuels?: number;
  awayDuels?: number;
  homeCorners?: number;
  awayCorners?: number;
  homeFouls?: number;
  awayFouls?: number;
  homeOffsides?: number;
  awayOffsides?: number;
}

interface StatRow {
  labelPt: string;
  labelEn: string;
  labelDe: string;
  labelEs: string;
  homeKey: keyof ScannedStats;
  awayKey: keyof ScannedStats;
  isPct?: boolean;
}

const STAT_ROWS: StatRow[] = [
  { labelPt: "Posse de bola %", labelEn: "Possession",       labelDe: "Ballbesitz",           labelEs: "Posesión",         homeKey: "homePossession",    awayKey: "awayPossession",    isPct: true },
  { labelPt: "Finalizações",    labelEn: "Shots",             labelDe: "Schüsse",              labelEs: "Tiros",            homeKey: "homeShots",          awayKey: "awayShots" },
  { labelPt: "Fin. no alvo",    labelEn: "Shots on Target",   labelDe: "Schüsse aufs Tor",     labelEs: "Tiros a puerta",   homeKey: "homeShotsOnTarget",  awayKey: "awayShotsOnTarget" },
  { labelPt: "Tent. de passe",  labelEn: "Pass Attempts",     labelDe: "Passversuche",         labelEs: "Intentos de pase", homeKey: "homePassAttempts",   awayKey: "awayPassAttempts" },
  { labelPt: "Precisão passe %",labelEn: "Pass Accuracy",     labelDe: "Passgenauigkeit",      labelEs: "% de pase",        homeKey: "homePassAccuracy",   awayKey: "awayPassAccuracy",  isPct: true },
  { labelPt: "Divididas",       labelEn: "Duels",             labelDe: "Zweikämpfe",           labelEs: "Duelos",           homeKey: "homeDuels",          awayKey: "awayDuels" },
  { labelPt: "Escanteios",      labelEn: "Corners",           labelDe: "Ecken",                labelEs: "Córners",          homeKey: "homeCorners",        awayKey: "awayCorners" },
  { labelPt: "Faltas",          labelEn: "Fouls",             labelDe: "Fouls",                labelEs: "Faltas",           homeKey: "homeFouls",          awayKey: "awayFouls" },
  { labelPt: "Impedimentos",    labelEn: "Offsides",          labelDe: "Abseits",              labelEs: "Fuera de juego",   homeKey: "homeOffsides",       awayKey: "awayOffsides" },
];

function NumInput({
  value,
  onChange,
  isPct,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  isPct?: boolean;
}) {
  const [text, setText] = useState(value != null ? String(value) : "");

  useEffect(() => {
    const n = text === "" ? undefined : parseInt(text, 10);
    if (value !== n) setText(value != null ? String(value) : "");
  }, [value]);

  return (
    <div className="flex items-center gap-0.5">
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        placeholder="—"
        onChange={(e) => {
          const raw = e.target.value.replace(/[^0-9]/g, "");
          setText(raw);
          if (raw === "") { onChange(undefined); return; }
          const n = Math.max(0, Math.min(isPct ? 100 : 9999, parseInt(raw, 10)));
          onChange(isNaN(n) ? undefined : n);
        }}
        className="w-12 px-2 py-1 rounded-lg text-white text-sm font-semibold text-center focus:outline-none tabular-nums"
        style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
      />
      {isPct && <span className="text-white/30 text-xs">%</span>}
    </div>
  );
}

interface Props {
  isHome: boolean;
  clubName: string;
  opponentName: string;
  onConfirm: (stats: Partial<MatchStats>) => void;
  onClose: () => void;
}

type Phase = "idle" | "loading" | "review" | "error";

export function TeamStatsScanner({ isHome, clubName, opponentName, onConfirm, onClose }: Props) {
  const [lang] = useLang();
  const ts = SCANNER_I18N[lang];

  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [provider, setProvider] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [stats, setStats] = useState<ScannedStats>({});

  const myPrefix = isHome ? "home" : "away";
  const oppPrefix = isHome ? "away" : "home";
  const myName = clubName || "Meu time";
  const oppName = opponentName || "Adversário";

  async function processImage(base64: string, mimeType: string) {
    setPhase("loading");
    try {
      const res = await fetch("/api/scan-match-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64, mimeType }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `Erro ${res.status}` }));
        throw new Error((err as { error?: string }).error ?? `Erro ${res.status}`);
      }
      const data = await res.json() as { stats: ScannedStats; provider: string };
      setStats(data.stats ?? {});
      setProvider(data.provider ?? "");
      setPhase("review");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao escanear");
      setPhase("error");
    }
  }

  function handleFile(file: File) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const url = e.target?.result as string;
      setPreview(url);
      const base64 = url.split(",")[1];
      void processImage(base64, file.type || "image/jpeg");
    };
    reader.readAsDataURL(file);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  }

  function handleConfirm() {
    const get = (prefix: string, key: string) => {
      const full = `${prefix}${key.charAt(0).toUpperCase()}${key.slice(1)}` as keyof ScannedStats;
      return stats[full];
    };

    const patch: Partial<MatchStats> = {};

    const myPoss = get(myPrefix, "possession");
    if (myPoss != null) patch.possessionPct = myPoss;

    const myShots = get(myPrefix, "shots");
    if (myShots != null) patch.myShots = myShots;
    const oppShots = get(oppPrefix, "shots");
    if (oppShots != null) patch.opponentShots = oppShots;

    const mySoT = get(myPrefix, "shotsOnTarget");
    if (mySoT != null) patch.myShotsOnTarget = mySoT;
    const oppSoT = get(oppPrefix, "shotsOnTarget");
    if (oppSoT != null) patch.opponentShotsOnTarget = oppSoT;

    const myPA = get(myPrefix, "passAttempts");
    if (myPA != null) patch.myPassAttempts = myPA;
    const oppPA = get(oppPrefix, "passAttempts");
    if (oppPA != null) patch.opponentPassAttempts = oppPA;

    const myPAcc = get(myPrefix, "passAccuracy");
    if (myPAcc != null) patch.myPassAccuracy = myPAcc;
    const oppPAcc = get(oppPrefix, "passAccuracy");
    if (oppPAcc != null) patch.opponentPassAccuracy = oppPAcc;

    const myD = get(myPrefix, "duels");
    if (myD != null) patch.myDuels = myD;
    const oppD = get(oppPrefix, "duels");
    if (oppD != null) patch.opponentDuels = oppD;

    const myC = get(myPrefix, "corners");
    if (myC != null) patch.myCorners = myC;
    const oppC = get(oppPrefix, "corners");
    if (oppC != null) patch.opponentCorners = oppC;

    const myF = get(myPrefix, "fouls");
    if (myF != null) patch.myFouls = myF;
    const oppF = get(oppPrefix, "fouls");
    if (oppF != null) patch.opponentFouls = oppF;

    const myO = get(myPrefix, "offsides");
    if (myO != null) patch.myOffsides = myO;
    const oppO = get(oppPrefix, "offsides");
    if (oppO != null) patch.opponentOffsides = oppO;

    onConfirm(patch);
  }

  function updateStat(key: keyof ScannedStats, val: number | undefined) {
    setStats((prev) => ({ ...prev, [key]: val }));
  }

  const hasAnyData = STAT_ROWS.some((r) => stats[r.homeKey] != null || stats[r.awayKey] != null);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.75)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl flex flex-col"
        style={{
          background: "rgba(14,14,22,0.97)",
          border: "1px solid rgba(255,255,255,0.08)",
          maxHeight: "92dvh",
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">📸</span>
            <div>
              <p className="text-white font-semibold text-sm">{ts.title}</p>
              <p className="text-white/35 text-xs">{ts.subtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-white/40 hover:text-white/70 transition-colors"
            style={{ background: "rgba(255,255,255,0.06)" }}
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-4">
          {/* Idle: upload prompt */}
          {(phase === "idle" || phase === "error") && (
            <div className="space-y-3">
              {phase === "error" && (
                <div className="rounded-xl p-3 text-red-400 text-sm" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
                  {errorMsg}
                </div>
              )}
              {preview && (
                <div className="rounded-xl overflow-hidden" style={{ maxHeight: 160 }}>
                  <img src={preview} alt="preview" className="w-full h-full object-contain" style={{ background: "rgba(0,0,0,0.3)" }} />
                </div>
              )}
              <p className="text-white/40 text-xs text-center">
                {ts.uploadHint}
              </p>
              <button
                onClick={() => fileRef.current?.click()}
                className="w-full flex items-center justify-center gap-3 py-4 rounded-2xl font-semibold text-sm transition-all"
                style={{ background: "rgba(var(--club-primary-rgb),0.12)", border: "1px dashed rgba(var(--club-primary-rgb),0.35)", color: "var(--club-primary)" }}
              >
                <span className="text-lg">🖼️</span>
                {ts.pickGallery}
              </button>
              <button
                onClick={() => {
                  if (fileRef.current) {
                    fileRef.current.setAttribute("capture", "environment");
                    fileRef.current.click();
                  }
                }}
                className="w-full flex items-center justify-center gap-3 py-3.5 rounded-2xl font-medium text-sm transition-all"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.55)" }}
              >
                <span className="text-lg">📷</span>
                {ts.useCamera}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          )}

          {/* Loading */}
          {phase === "loading" && (
            <div className="flex flex-col items-center gap-4 py-10">
              {preview && (
                <div className="rounded-xl overflow-hidden w-full" style={{ maxHeight: 140 }}>
                  <img src={preview} alt="preview" className="w-full h-full object-contain opacity-50" style={{ background: "rgba(0,0,0,0.3)" }} />
                </div>
              )}
              <div
                className="w-10 h-10 rounded-full border-2 border-t-transparent animate-spin"
                style={{ borderColor: "var(--club-primary)", borderTopColor: "transparent" }}
              />
              <p className="text-white/50 text-sm">{ts.analyzing}</p>
              <p className="text-white/25 text-xs">{ts.aiRead}</p>
            </div>
          )}

          {/* Review */}
          {phase === "review" && (
            <div className="space-y-3">
              {provider && (
                <div className="flex items-center justify-between">
                  <p className="text-white/35 text-xs">{ts.aiRead}</p>
                  <span className="text-white/25 text-[10px] font-mono">{provider}</span>
                </div>
              )}
              {/* Column headers */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <p className="text-center text-xs font-semibold truncate" style={{ color: "var(--club-primary)" }}>{myName}</p>
                <p className="text-white/20 text-xs text-center w-24">{ts.statHeader}</p>
                <p className="text-center text-xs font-semibold text-white/40 truncate">{oppName}</p>
              </div>
              {/* Stat rows */}
              <div className="rounded-2xl overflow-hidden divide-y" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", divideColor: "rgba(255,255,255,0.04)" }}>
                {STAT_ROWS.map((row) => {
                  const myVal = stats[row.homeKey];
                  const oppVal = stats[row.awayKey];
                  if (myVal == null && oppVal == null) return null;
                  return (
                    <div key={row.labelPt} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2.5" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
                      <div className="flex justify-center">
                        <NumInput
                          value={isHome ? myVal : oppVal}
                          onChange={(v) => updateStat(isHome ? row.homeKey : row.awayKey, v)}
                          isPct={row.isPct}
                        />
                      </div>
                      <p className="text-white/35 text-xs text-center w-24 leading-tight">
                        {lang === "en" ? row.labelEn : lang === "de" ? row.labelDe : lang === "es" ? row.labelEs : row.labelPt}
                      </p>
                      <div className="flex justify-center">
                        <NumInput
                          value={isHome ? oppVal : myVal}
                          onChange={(v) => updateStat(isHome ? row.awayKey : row.homeKey, v)}
                          isPct={row.isPct}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {!hasAnyData && (
                <p className="text-white/35 text-xs text-center">{ts.noValues}</p>
              )}
              {/* Retry button */}
              <button
                onClick={() => { setPhase("idle"); setStats({}); }}
                className="w-full py-2.5 rounded-xl text-sm font-medium transition-all"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.45)" }}
              >
                {ts.retry}
              </button>
            </div>
          )}
        </div>

        {/* Footer actions */}
        {phase === "review" && (
          <div className="px-5 pb-6 pt-2 flex-shrink-0 flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-3 rounded-2xl text-sm font-medium transition-all"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.5)" }}
            >
              {ts.cancel}
            </button>
            <button
              onClick={handleConfirm}
              disabled={!hasAnyData}
              className="flex-1 py-3 rounded-2xl text-sm font-bold transition-all disabled:opacity-40"
              style={{ background: "var(--club-primary)", color: "#fff" }}
            >
              {ts.confirm}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
