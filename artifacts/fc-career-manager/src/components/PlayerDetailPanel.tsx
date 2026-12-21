import { getEffectiveToken } from "@/lib/authToken";
import { useState, useMemo, useEffect, useRef, memo } from "react";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { migratePositionOverride } from "@/lib/squadCache";
import type { PlayerOverride, OvrHistoryEntry } from "@/types/playerStats";
import {
  MOOD_COLORS,
  FAN_MORAL_COLORS,
} from "@/types/playerStats";
import {
  getPlayerStats,
  setPlayerStats,
  setPlayerOverride,
  getAllPlayerOverrides,
  addSalaryHistoryEntry,
} from "@/lib/playerStatsStorage";
import { stepPlayerMood, stepPlayerFanMoral } from "@/lib/playerPerformanceEngine";
import { getMomentos, type Momento } from "@/lib/momentoStorage";
import { getMatches } from "@/lib/matchStorage";
import { useLang } from "@/hooks/useLang";
import { useCurrency } from "@/hooks/useCurrency";
import { currencySymbol } from "@/lib/currency";
import { PLAYER_DETAIL, PLAYER_PROFILE, POSITION_DISPLAY, MOOD_LABELS_I18N, FAN_MORAL_LABELS_I18N } from "@/lib/i18n";
import { ratingTier } from "@/lib/ratingScale";

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)",  color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)",  color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)",  color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)",   color: "#f87171" },
};

function overallColor(ov: number): { bg: string; color: string } {
  if (ov >= 90) return { bg: "rgba(245,158,11,0.2)", color: "#fbbf24" };
  if (ov >= 80) return { bg: "rgba(16,185,129,0.2)", color: "#34d399" };
  if (ov >= 70) return { bg: "rgba(20,184,166,0.2)", color: "#2dd4bf" };
  if (ov >= 60) return { bg: "rgba(249,115,22,0.2)", color: "#fb923c" };
  return { bg: "rgba(239,68,68,0.2)", color: "#f87171" };
}

function PlayerPhoto({ src, name, size = 72 }: { src: string; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  const initials = name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div
      className="rounded-2xl flex-shrink-0 overflow-hidden flex items-center justify-center"
      style={{
        width: size, height: size,
        background: "rgba(var(--club-primary-rgb),0.1)",
        border: "2px solid rgba(var(--club-primary-rgb),0.2)",
      }}
    >
      {!err ? (
        <img src={src} alt={name} className="w-full h-full object-cover" onError={() => setErr(true)} />
      ) : (
        <span className="text-white/50 font-black" style={{ fontSize: size * 0.3 }}>{initials}</span>
      )}
    </div>
  );
}

interface LabeledInputProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  min?: number;
  max?: number;
  placeholder?: string;
}

function LabeledInput({ label, value, onChange, type = "text", min, max, placeholder }: LabeledInputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-white/40 text-xs font-semibold tracking-wide uppercase">{label}</label>
      <input
        type={type}
        min={min}
        max={max}
        value={value}
        placeholder={placeholder ?? "—"}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2.5 rounded-xl text-white text-sm font-semibold focus:outline-none transition-colors"
        style={{
          background: "rgba(255,255,255,0.05)",
          border: "1px solid rgba(255,255,255,0.09)",
          fontSize: 16,
        }}
        onFocus={(e) => { e.currentTarget.style.border = "1px solid rgba(var(--club-primary-rgb),0.5)"; }}
        onBlur={(e) => { e.currentTarget.style.border = "1px solid rgba(255,255,255,0.09)"; }}
      />
    </div>
  );
}

interface PlayerDetailPanelProps {
  player: SquadPlayer;
  careerId: string;
  seasonId?: string;
  override?: PlayerOverride;
  clubName?: string;
  onClose: () => void;
  onUpdated: () => void;
  onRemove?: () => void;
  onOpenProfile?: () => void;
  isDemo?: boolean;
}

type Tab = "stats" | "edit" | "momentos";

export const PlayerDetailPanel = memo(function PlayerDetailPanel({
  player,
  careerId,
  seasonId,
  override,
  clubName,
  onClose,
  onUpdated,
  onRemove,
  onOpenProfile,
  isDemo,
}: PlayerDetailPanelProps) {
  const [lang] = useLang();
  const t = PLAYER_DETAIL[lang];
  const tp = PLAYER_PROFILE[lang];
  const currency = useCurrency();
  const [tab, setTab] = useState<Tab>("stats");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const effectiveSeasonId = seasonId ?? careerId;
  const [stats, setStatsState] = useState(() => getPlayerStats(effectiveSeasonId, player.id));

  useEffect(() => {
    setStatsState(getPlayerStats(effectiveSeasonId, player.id));
  }, [effectiveSeasonId, player.id]);

  const playerMomentos = useMemo<Momento[]>(() => {
    if (!seasonId) return [];
    return getMomentos(seasonId).filter((m) => m.playerIds?.includes(player.id));
  }, [seasonId, player.id]);

  const totalMatches = (stats.matchesAsStarter ?? 0) + (stats.matchesAsSubstitute ?? 0);

  const allMatchRatings = useMemo(() => {
    const matches = getMatches(effectiveSeasonId);
    return matches
      .filter((m) => {
        const ps = m.playerStats?.[player.id];
        return ps && ps.rating > 0;
      })
      .map((m) => m.playerStats![player.id].rating);
  }, [effectiveSeasonId, player.id]);

  const avgRating = (() => {
    const r = allMatchRatings.length > 0 ? allMatchRatings : (stats.recentRatings ?? []);
    if (r.length === 0) return null;
    return (r.reduce((a, b) => a + b, 0) / r.length).toFixed(1);
  })();
  const ratingColor = (() => {
    if (!avgRating) return "rgba(255,255,255,0.3)";
    const v = ratingTier(parseFloat(avgRating));
    if (v >= 7.8) return "#34d399";
    if (v >= 7.0) return "#a3e635";
    if (v >= 6.0) return "#fbbf24";
    if (v >= 5.0) return "#fb923c";
    return "#f87171";
  })();

  const displayName     = override?.nameOverride ?? player.name;
  const displayNumber   = override?.shirtNumber ?? player.number;
  const displayOverall  = override?.overall;
  const displayPosition = (migratePositionOverride(override?.positionOverride) ?? player.positionPtBr) as PositionPtBr;
  const displayPhoto    = override?.photoOverride ?? player.photo;

  const [editName,     setEditName]     = useState(displayName);
  const [editNumber,   setEditNumber]   = useState(String(displayNumber ?? ""));
  const [editOverall,  setEditOverall]  = useState(String(displayOverall ?? ""));
  const [editSalary,   setEditSalary]   = useState(String(override?.salary ?? ""));
  const [editPosition, setEditPosition] = useState<PositionPtBr>(displayPosition);
  const [editPhoto,    setEditPhoto]    = useState(override?.photoOverride ?? "");
  const [photoPreviewErr, setPhotoPreviewErr] = useState(false);
  const [editPhotoUploading, setEditPhotoUploading] = useState(false);
  const [editOvrDate,  setEditOvrDate]  = useState(() => new Date().toISOString().slice(0, 10));

  const pos      = POS_STYLE[displayPosition] ?? POS_STYLE.MID;
  const moodStyle = MOOD_COLORS[stats.mood];
  const fanStyle  = FAN_MORAL_COLORS[stats.fanMoral];

  // ── SoFIFA enrichment ────────────────────────────────────────────────────────
  interface SofifaData {
    sofifaId: number;
    overall: number;
    potential: number;
    preferredFoot: string;
    nationality: string;
    heightCm: number | null;
    weightKg: number | null;
    valueEur: number | null;
    sofifaUrl: string;
  }
  const [sofifaData, setSofifaData] = useState<SofifaData | null>(null);
  const [sofifaLoading, setSofifaLoading] = useState(false);
  const sofifaFetchedRef = useRef(false);
  const editPhotoFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sofifaFetchedRef.current || player.id <= 0) return;
    sofifaFetchedRef.current = true;

    const CACHE_KEY = `sofifa_cache_${player.id}`;
    const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const { data, ts } = JSON.parse(raw) as { data: SofifaData; ts: number };
        if (Date.now() - ts < CACHE_TTL) {
          setSofifaData(data);
          return;
        }
      }
    } catch { /* ignore */ }

    setSofifaLoading(true);
    const playerName  = encodeURIComponent(player.name);
    const clubEncoded = encodeURIComponent(clubName ?? "");
    const ovrParam    = override?.overall ? `&ovr=${override.overall}` : "";
    const posParam    = player.positionPtBr ? `&pos=${encodeURIComponent(player.positionPtBr)}` : "";
    fetch(`/api/sofifa/player/${player.id}?name=${playerName}&club=${clubEncoded}${ovrParam}${posParam}`)
      .then((r) => r.ok ? r.json() as Promise<SofifaData> : null)
      .then((data) => {
        if (data) {
          setSofifaData(data);
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ data, ts: Date.now() }));
          } catch { /* ignore */ }
        }
      })
      .catch(() => { /* silently skip */ })
      .finally(() => setSofifaLoading(false));
  }, [player.id, player.name]);

  // Auto-populate fields whenever sofifaData arrives — covers both cache hit and network paths
  useEffect(() => {
    if (!sofifaData) return;
    const cur = getAllPlayerOverrides(careerId)[player.id];
    const patch: Partial<Omit<import("@/types/playerStats").PlayerOverride, "playerId">> = {};
    if (cur?.baseOvr == null)   patch.baseOvr     = sofifaData.overall;
    if (cur?.potential == null) patch.potential   = sofifaData.potential;
    if (cur?.overall == null)   patch.overall     = sofifaData.overall;
    if (cur?.sofifaId == null)  patch.sofifaId    = sofifaData.sofifaId;
    if (!cur?.nationality && sofifaData.nationality) patch.nationality = sofifaData.nationality;
    if (!cur?.height && sofifaData.heightCm)         patch.height     = `${sofifaData.heightCm} cm`;
    if (!cur?.weight && sofifaData.weightKg)         patch.weight     = `${sofifaData.weightKg} kg`;
    if (!cur?.preferredFoot && (sofifaData.preferredFoot === "right" || sofifaData.preferredFoot === "left" || sofifaData.preferredFoot === "both"))
      patch.preferredFoot = sofifaData.preferredFoot as "right" | "left" | "both";
    if (!cur?.marketValue && sofifaData.valueEur && sofifaData.valueEur > 0)
      patch.marketValue = sofifaData.valueEur;
    if (Object.keys(patch).length > 0) {
      setPlayerOverride(careerId, player.id, patch);
      onUpdated();
    }
  // sofifaData is set once — this effect intentionally only re-runs when the player changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sofifaData]);

  const saveEdit = (logHistory = false) => {
    const numberVal  = parseInt(editNumber, 10);
    const overallVal = parseInt(editOverall, 10);
    const salaryVal  = parseInt(editSalary, 10);
    const customDate = logHistory && editOvrDate
      ? new Date(editOvrDate + "T12:00:00").getTime()
      : undefined;
    setPlayerOverride(careerId, player.id, {
      nameOverride:     editName.trim() || undefined,
      photoOverride:    editPhoto.trim() || undefined,
      shirtNumber:      !isNaN(numberVal)  && editNumber.trim()  ? numberVal                              : undefined,
      overall:          !isNaN(overallVal) && editOverall.trim() ? Math.max(1, Math.min(99, overallVal))  : undefined,
      salary:           !isNaN(salaryVal)  && editSalary.trim()  ? Math.max(0, salaryVal)                 : undefined,
      positionOverride: editPosition !== player.positionPtBr     ? editPosition                           : undefined,
    }, logHistory, customDate);
    const currentSalary = override?.salary ?? 0;
    if (!isNaN(salaryVal) && editSalary.trim() && salaryVal > 0 && salaryVal !== currentSalary) {
      addSalaryHistoryEntry(careerId, player.id, salaryVal, customDate);
    }
    setTab("stats");
    onUpdated();
  };

  const cancelEdit = () => {
    setEditName(displayName);
    setEditNumber(String(displayNumber ?? ""));
    setEditOverall(String(displayOverall ?? ""));
    setEditSalary(String(override?.salary ?? ""));
    setEditPosition(displayPosition);
    setEditPhoto(override?.photoOverride ?? "");
    setPhotoPreviewErr(false);
    setEditOvrDate(new Date().toISOString().slice(0, 10));
    setTab("stats");
  };

  const updateStat = (field: "goals" | "assists" | "matchesAsStarter" | "totalMinutes", val: number) => {
    const updated = { ...stats, [field]: Math.max(0, val) };
    setPlayerStats(effectiveSeasonId, player.id, updated);
    setStatsState(updated);
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", background: "rgba(0,0,0,0.65)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex min-h-full items-start justify-center p-4 py-6" style={{ paddingTop: "max(24px, env(safe-area-inset-top))" }}>
      <div
        className="w-full flex flex-col rounded-2xl animate-slide-up overflow-hidden"
        style={{
          maxWidth: 520,
          background: "var(--app-bg-lighter, #141024)",
          border: "1px solid var(--surface-border)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.7)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div
          className="flex items-start justify-between px-6 pt-6 pb-5 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--surface-border)" }}
        >
          <div className="flex items-center gap-4 min-w-0">
            <PlayerPhoto src={displayPhoto} name={displayName} size={72} />
            <div className="flex-1 min-w-0">
              <h2 className="text-white text-lg font-black leading-tight truncate">{displayName}</h2>
              <p className="text-white/40 text-sm mt-0.5">
                {player.age > 0 ? `${player.age} ${t.ageUnit}` : ""}
                {displayNumber != null ? ` · #${displayNumber}` : ""}
              </p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span
                  className="text-xs font-bold px-2.5 py-0.5 rounded-lg"
                  style={{ background: pos.bg, color: pos.color }}
                >
                  {POSITION_DISPLAY[lang][displayPosition] ?? displayPosition}
                </span>
                {displayOverall != null && (
                  <span
                    className="text-xs font-black px-2.5 py-0.5 rounded-lg"
                    style={overallColor(displayOverall)}
                  >
                    {displayOverall} OVR
                  </span>
                )}
                {override?.salary != null && override.salary > 0 && (
                  <span
                    className="text-xs font-semibold px-2.5 py-0.5 rounded-lg"
                    style={{ background: "rgba(96,165,250,0.12)", color: "#60a5fa" }}
                  >
                    {currencySymbol(currency)}{override.salary.toLocaleString(t.dateLocale)}{t.editSalaryUnit}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white/40 hover:text-white/80 transition-all flex-shrink-0 ml-3"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 px-6 pt-4 pb-0 flex-shrink-0 overflow-x-auto">
          {([
            { key: "stats",    label: t.tabStats },
            ...(playerMomentos.length > 0 ? [{ key: "momentos", label: `${t.tabMomentos} (${playerMomentos.length})` }] : []),
          ] as { key: Tab; label: string }[]).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className="flex-shrink-0 flex-1 py-2 rounded-xl text-sm font-semibold transition-all duration-200 whitespace-nowrap"
              style={tab === key
                ? { background: "var(--club-gradient)", color: "#fff", boxShadow: "0 2px 12px rgba(var(--club-primary-rgb),0.3)" }
                : { background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.07)" }
              }
            >
              {label}
            </button>
          ))}
          {onOpenProfile && (
            <button
              onClick={onOpenProfile}
              className="flex-shrink-0 flex-1 py-2 rounded-xl text-sm font-semibold transition-all duration-200 whitespace-nowrap"
              style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              {PLAYER_PROFILE[lang].fullProfileBtn}
            </button>
          )}
        </div>

        {/* ── Scrollable body ── */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-6 py-5 flex flex-col gap-4">

            {tab === "stats" && (
              <>
                {/* ── OVR Base / Atual / Potencial ── */}
                {player.id > 0 && (sofifaLoading || override?.baseOvr != null || override?.potential != null) && (
                  <div
                    className="rounded-xl overflow-hidden"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
                  >
                    {sofifaLoading && override?.baseOvr == null ? (
                      <div className="px-3 py-3 flex items-center gap-2">
                        <span className="text-white/30 text-[10px] font-bold uppercase tracking-widest shrink-0">EA FC 26</span>
                        <span className="text-white/25 text-xs">
                          {lang === "pt" ? "Buscando dados..." : lang === "de" ? "Daten werden geladen..." : lang === "es" ? "Buscando datos..." : "Loading data..."}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3">
                          {([
                            { label: tp.ovrBase,      value: override?.baseOvr,  type: "base" as const },
                            { label: tp.ovrAtual,     value: override?.overall,  type: "atual" as const },
                            { label: tp.ovrPotencial, value: override?.potential, type: "pot" as const },
                          ]).map(({ label, value, type }, i) => {
                            const delta = type === "atual" && override?.baseOvr != null && value != null
                              ? value - override.baseOvr
                              : null;
                            const chipStyle = value != null
                              ? type === "pot"
                                ? { background: "rgba(96,165,250,0.12)", color: "#60a5fa" }
                                : overallColor(value)
                              : {};
                            return (
                              <div
                                key={label}
                                className="flex flex-col items-center gap-1.5 py-3 px-2"
                                style={i < 2 ? { borderRight: "1px solid rgba(255,255,255,0.06)" } : {}}
                              >
                                {value != null ? (
                                  <div className="flex items-center gap-1">
                                    <span
                                      className="text-base font-black tabular-nums leading-none px-2 py-0.5 rounded-lg"
                                      style={chipStyle}
                                    >
                                      {value}
                                    </span>
                                    {delta != null && delta !== 0 && (
                                      <span
                                        className="text-[10px] font-bold"
                                        style={{ color: delta > 0 ? "#34d399" : "#f87171" }}
                                      >
                                        {delta > 0 ? `+${delta}` : delta}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-white/20 text-base font-black leading-none">—</span>
                                )}
                                <span
                                  className="text-[10px] font-bold uppercase tracking-wider text-center"
                                  style={{
                                    color: type === "pot"
                                      ? "rgba(96,165,250,0.7)"
                                      : value != null
                                        ? overallColor(value).color
                                        : "rgba(255,255,255,0.35)",
                                    opacity: 0.8,
                                  }}
                                >{label}</span>
                              </div>
                            );
                          })}
                        </div>
                        {sofifaData && (
                          <div
                            className="px-3 py-2 flex items-center gap-3 flex-wrap"
                            style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}
                          >
                            <span className="text-white/20 text-[10px] font-bold uppercase tracking-widest shrink-0">EA FC 26</span>
                            {sofifaData.preferredFoot && (
                              <span className="text-[10px] font-semibold text-white/30">
                                {sofifaData.preferredFoot === "right"
                                  ? (lang === "pt" ? "Pé direito" : lang === "de" ? "Rechts" : "Right foot")
                                  : sofifaData.preferredFoot === "left"
                                  ? (lang === "pt" ? "Pé esquerdo" : lang === "de" ? "Links" : "Left foot")
                                  : (lang === "pt" ? "Ambos os pés" : lang === "de" ? "Beide Füße" : "Both feet")}
                              </span>
                            )}
                            <a
                              href={sofifaData.sofifaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-semibold ml-auto transition-opacity hover:opacity-80"
                              style={{ color: "#4ade80" }}
                            >
                              SoFIFA ↗
                            </a>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Humor / Torcida */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    {
                      label: t.statMood,
                      badge: MOOD_LABELS_I18N[lang][stats.mood] ?? stats.mood,
                      style: moodStyle,
                      onStep: (delta: number) => {
                        stepPlayerMood(effectiveSeasonId, player.id, delta);
                        setStatsState(getPlayerStats(effectiveSeasonId, player.id));
                      },
                    },
                    {
                      label: t.statFans,
                      badge: FAN_MORAL_LABELS_I18N[lang][stats.fanMoral] ?? stats.fanMoral,
                      style: fanStyle,
                      onStep: (delta: number) => {
                        stepPlayerFanMoral(effectiveSeasonId, player.id, delta);
                        setStatsState(getPlayerStats(effectiveSeasonId, player.id));
                      },
                    },
                  ].map(({ label, badge, style, onStep }) => (
                    <div
                      key={label}
                      className="flex items-center justify-between px-3 py-3 rounded-xl"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
                    >
                      <span className="text-white/35 text-xs font-semibold uppercase tracking-wider">{label}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onStep(-1)}
                          className="w-5 h-5 flex items-center justify-center rounded-md text-white/40 hover:text-white/80 transition-colors text-xs font-black leading-none"
                          style={{ background: "rgba(255,255,255,0.07)" }}
                          aria-label={`Decrease ${label}`}
                        >
                          −
                        </button>
                        <span
                          className="text-xs font-bold px-2.5 py-0.5 rounded-lg"
                          style={{ background: style.bg, color: style.color }}
                        >
                          {badge}
                        </span>
                        <button
                          onClick={() => onStep(1)}
                          className="w-5 h-5 flex items-center justify-center rounded-md text-white/40 hover:text-white/80 transition-colors text-xs font-black leading-none"
                          style={{ background: "rgba(255,255,255,0.07)" }}
                          aria-label={`Increase ${label}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Computed stats */}
                <div
                  className="grid grid-cols-3 rounded-xl overflow-hidden"
                  style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
                >
                  {[
                    {
                      label: t.statAvgRating,
                      value: avgRating ?? "—",
                      color: ratingColor,
                      note:  avgRating ? `${allMatchRatings.length || (stats.recentRatings?.length ?? 0)} ${t.statGames}` : t.statNoData,
                    },
                    {
                      label: t.statMatches,
                      value: totalMatches,
                      color: "rgba(255,255,255,0.85)",
                      note:  `${stats.matchesAsStarter ?? 0}${t.statStarterAbbr} · ${stats.matchesAsSubstitute ?? 0}${t.statBenchAbbr}`,
                    },
                    {
                      label: t.statCards,
                      value: (stats.yellowCards ?? 0) + (stats.redCards ?? 0) > 0
                        ? `${stats.yellowCards ?? 0}🟡 ${stats.redCards ?? 0}🔴`
                        : "—",
                      color: (stats.yellowCards ?? 0) >= 3 || (stats.redCards ?? 0) > 0
                        ? "#fb923c"
                        : "rgba(255,255,255,0.35)",
                      note:  (stats.totalOwnGoals ?? 0) > 0 ? `${stats.totalOwnGoals} ${t.statOwnGoalAbbr}` : t.statClean,
                    },
                  ].map((item, i) => (
                    <div
                      key={item.label}
                      className="flex flex-col items-center gap-1 py-4 px-2"
                      style={i < 2 ? { borderRight: "1px solid rgba(255,255,255,0.06)" } : {}}
                    >
                      <span className="text-lg font-black tabular-nums leading-none" style={{ color: item.color }}>
                        {item.value}
                      </span>
                      <span className="text-white/40 text-[11px] font-semibold mt-0.5">{item.label}</span>
                      <span className="text-white/20 text-[10px]">{item.note}</span>
                    </div>
                  ))}
                </div>

                {/* Editable stats */}
                <div>
                  <p className="text-white/25 text-xs font-semibold uppercase tracking-wider mb-3">{t.logSection}</p>
                  <div className="grid grid-cols-4 gap-2.5">
                    {([
                      { label: t.logGoals,   field: "goals"            as const },
                      { label: t.logAssists, field: "assists"          as const },
                      { label: t.logStarter, field: "matchesAsStarter" as const },
                      { label: t.logMinutes, field: "totalMinutes"     as const },
                    ]).map(({ label, field }) => (
                      <div
                        key={field}
                        className="flex flex-col items-center gap-2 p-3 rounded-xl"
                        style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
                      >
                        <span className="text-white text-xl font-black tabular-nums leading-none">
                          {stats[field]}
                        </span>
                        <span className="text-white/35 text-[10px] text-center leading-tight font-semibold">
                          {label}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={stats[field]}
                          onChange={(e) => updateStat(field, parseInt(e.target.value, 10) || 0)}
                          className="w-full px-1.5 py-1.5 rounded-lg text-white/70 text-xs font-semibold focus:outline-none text-center tabular-nums transition-colors"
                          style={{
                            background: "rgba(255,255,255,0.07)",
                            border: "1px solid rgba(255,255,255,0.1)",
                          }}
                          onFocus={(e) => { e.currentTarget.style.border = "1px solid rgba(var(--club-primary-rgb),0.5)"; }}
                          onBlur={(e) => { e.currentTarget.style.border = "1px solid rgba(255,255,255,0.1)"; }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {!isDemo && (
                  <button
                    onClick={() => {
                      setEditName(displayName);
                      setEditNumber(String(displayNumber ?? ""));
                      setEditOverall(String(displayOverall ?? ""));
                      setEditSalary(String(override?.salary ?? ""));
                      setEditPosition(displayPosition);
                      setEditPhoto(override?.photoOverride ?? "");
                      setPhotoPreviewErr(false);
                      setTab("edit");
                    }}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold transition-all"
                    style={{ background: "rgba(var(--club-primary-rgb),0.1)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.2)" }}
                  >
                    {t.tabEdit} →
                  </button>
                )}

                {onRemove && !isDemo && (
                  <div
                    className="mt-1 p-3 rounded-xl flex items-center justify-between gap-3"
                    style={{ background: "rgba(239,68,68,0.04)", border: "1px solid rgba(239,68,68,0.12)" }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-red-400/80">{t.removeTitle}</p>
                      <p className="text-[10px] text-white/25 leading-snug mt-0.5">
                        {confirmRemove ? t.removeConfirmDesc : t.removeDesc}
                      </p>
                    </div>
                    {confirmRemove ? (
                      <div className="flex gap-1.5 flex-shrink-0">
                        <button
                          onClick={() => setConfirmRemove(false)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white/50 transition-all hover:text-white/80"
                          style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.09)" }}
                        >
                          {t.btnCancel}
                        </button>
                        <button
                          onClick={() => { onRemove(); onClose(); }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-red-400 transition-all hover:opacity-80"
                          style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)" }}
                        >
                          {t.btnConfirm}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmRemove(true)}
                        className="flex-shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-red-400/70 transition-all hover:text-red-400"
                        style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.18)" }}
                      >
                        {t.btnRemove}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            {tab === "momentos" && (
              <div className="flex flex-col gap-3">
                {playerMomentos.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-12 text-center">
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.05)" }}>
                      <svg className="w-6 h-6 text-white/25" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <p className="text-white/40 text-sm">{t.noMomentsWith} {displayName}</p>
                  </div>
                ) : (
                  playerMomentos.map((m) => (
                    <div
                      key={m.id}
                      className="flex gap-3 items-start rounded-xl p-3"
                      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
                    >
                      <div className="w-20 h-14 rounded-lg overflow-hidden shrink-0 bg-black/30">
                        {m.mediaType === "video" ? (
                          <div className="w-full h-full flex items-center justify-center" style={{ background: "rgba(124,92,252,0.12)" }}>
                            <svg className="w-6 h-6 text-purple-400/70" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          </div>
                        ) : (
                          <img src={m.photoDataUrl} alt={m.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <p className="text-white text-sm font-bold leading-snug line-clamp-2">{m.title}</p>
                        <p className="text-white/35 text-xs">🗓 {m.gameDate}</p>
                      </div>
                      <button
                        type="button"
                        title={t.momentoViewTooltip}
                        onClick={() => {
                          document.dispatchEvent(
                            new CustomEvent("fc:open-momentos", { detail: { momentoId: m.id } })
                          );
                          onClose();
                        }}
                        className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white transition-colors"
                        style={{ background: "rgba(255,255,255,0.05)" }}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "edit" && (
              <div className="flex flex-col gap-4">
                <LabeledInput
                  label={t.editName}
                  value={editName}
                  onChange={setEditName}
                  placeholder={player.name}
                />

                <div className="flex flex-col gap-1.5">
                  <label className="text-white/40 text-xs font-semibold tracking-wide uppercase">{t.editPhoto}</label>
                  <div className="flex gap-3 items-start">
                    <div
                      className="flex-shrink-0 rounded-xl overflow-hidden flex items-center justify-center"
                      style={{ width: 52, height: 52, background: "rgba(var(--club-primary-rgb),0.1)", border: "2px solid rgba(var(--club-primary-rgb),0.2)" }}
                    >
                      {editPhoto.trim() && !photoPreviewErr ? (
                        <img
                          src={editPhoto.trim()}
                          alt="preview"
                          className="w-full h-full object-cover"
                          onError={() => setPhotoPreviewErr(true)}
                          onLoad={() => setPhotoPreviewErr(false)}
                        />
                      ) : (
                        <span className="text-white/30 font-black text-base">
                          {displayName.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 flex flex-col gap-1.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editPhoto}
                          onChange={(e) => { setEditPhoto(e.target.value); setPhotoPreviewErr(false); }}
                          placeholder={t.editPhotoPlaceholder}
                          className="flex-1 px-3 py-2.5 rounded-xl text-white text-sm font-semibold focus:outline-none transition-colors"
                          style={{
                            background: "rgba(255,255,255,0.05)",
                            border: "1px solid rgba(255,255,255,0.09)",
                          }}
                          onFocus={(e) => { e.currentTarget.style.border = "1px solid rgba(var(--club-primary-rgb),0.5)"; }}
                          onBlur={(e) => { e.currentTarget.style.border = "1px solid rgba(255,255,255,0.09)"; }}
                        />
                        <button
                          type="button"
                          disabled={editPhotoUploading}
                          onClick={() => editPhotoFileRef.current?.click()}
                          className="flex-shrink-0 flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all disabled:opacity-50"
                          style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.09)" }}
                          title="Enviar imagem do dispositivo"
                        >
                          {editPhotoUploading ? (
                            <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                            </svg>
                          )}
                          {editPhotoUploading ? "..." : "Arquivo"}
                        </button>
                        <input
                          ref={editPhotoFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            setEditPhotoUploading(true);
                            try {
                              const form = new FormData();
                              form.append("file", file);
                              const res = await fetch("/api/storage/uploads/file?folder=uploads", { method: "POST", headers: { ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) }, body: form });
                              if (res.ok) {
                                const { url } = await res.json() as { url: string };
                                setEditPhoto(url); setPhotoPreviewErr(false);
                              } else {
                                const reader = new FileReader();
                                reader.onload = () => { setEditPhoto(reader.result as string); setPhotoPreviewErr(false); };
                                reader.readAsDataURL(file);
                              }
                            } catch {
                              const reader = new FileReader();
                              reader.onload = () => { setEditPhoto(reader.result as string); setPhotoPreviewErr(false); };
                              reader.readAsDataURL(file);
                            } finally {
                              setEditPhotoUploading(false);
                            }
                          }}
                        />
                      </div>
                      {photoPreviewErr && editPhoto.trim() && (
                        <p className="text-[11px] text-red-400/70">{t.editPhotoInvalid}</p>
                      )}
                      {editPhoto.trim() && !photoPreviewErr && (
                        <button
                          type="button"
                          onClick={() => { setEditPhoto(""); setPhotoPreviewErr(false); }}
                          className="self-start text-[11px] text-white/30 hover:text-white/60 transition-colors"
                        >
                          {t.editPhotoRemove}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <LabeledInput
                    label={t.editNumber}
                    value={editNumber}
                    onChange={setEditNumber}
                    type="number"
                    min={1}
                    max={99}
                  />
                  <LabeledInput
                    label={t.editOverall}
                    value={editOverall}
                    onChange={setEditOverall}
                    type="number"
                    min={1}
                    max={99}
                  />
                  <LabeledInput
                    label={t.editSalary}
                    value={editSalary}
                    onChange={setEditSalary}
                    type="number"
                    min={0}
                  />
                </div>

                {editOverall.trim() !== "" && (() => {
                  const newOvrVal = parseInt(editOverall, 10);
                  const newOvr = !isNaN(newOvrVal) ? Math.max(1, Math.min(99, newOvrVal)) : undefined;
                  const isOvrChange = displayOverall != null && newOvr != null && newOvr !== displayOverall;
                  if (!isOvrChange) return null;
                  return (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-white/40 text-xs font-semibold tracking-wide uppercase">
                        {t.editOvrDate}
                      </label>
                      <input
                        type="date"
                        value={editOvrDate}
                        onChange={(e) => setEditOvrDate(e.target.value)}
                        className="w-full rounded-xl px-3 py-2.5 text-sm font-medium text-white/80 outline-none focus:ring-1"
                        style={{
                          background: "rgba(255,255,255,0.06)",
                          border: "1px solid rgba(255,255,255,0.10)",
                          colorScheme: "dark",
                        }}
                      />
                    </div>
                  );
                })()}

                {(() => {
                  const history: OvrHistoryEntry[] = override?.ovrHistory ?? [];
                  const currentOvr = override?.overall;
                  if (history.length === 0 && currentOvr == null) return null;
                  const allEntries = currentOvr != null
                    ? [...history, { ovr: currentOvr, date: override?.ovrUpdatedAt ?? Date.now() }]
                    : history;
                  if (allEntries.length < 2) return null;
                  const fmtDate = (ts: number) => {
                    const d = new Date(ts);
                    return d.toLocaleDateString(t.dateLocale, { month: "short", year: "2-digit" }).replace(". de ", "/").replace(".", "");
                  };
                  return (
                    <div
                      className="p-3 rounded-xl flex flex-col gap-2"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
                    >
                      <p className="text-white/30 text-[10px] font-bold uppercase tracking-wider">{t.editOvrHistory}</p>
                      <div className="flex items-center gap-1 flex-wrap">
                        {allEntries.map((entry, i) => {
                          const isLast = i === allEntries.length - 1;
                          const prevEntry = i > 0 ? allEntries[i - 1] : null;
                          const delta = prevEntry ? entry.ovr - prevEntry.ovr : 0;
                          const color = isLast ? overallColor(entry.ovr).color : "rgba(255,255,255,0.35)";
                          return (
                            <div key={i} className="flex items-center gap-1">
                              {i > 0 && (
                                <span style={{ color: delta > 0 ? "#34d399" : delta < 0 ? "#f87171" : "rgba(255,255,255,0.2)", fontSize: 10 }}>
                                  {delta > 0 ? `▲+${delta}` : delta < 0 ? `▼${delta}` : "→"}
                                </span>
                              )}
                              <div className="flex flex-col items-center">
                                <span
                                  className="font-black tabular-nums text-sm px-2 py-0.5 rounded-lg"
                                  style={{ color, background: isLast ? overallColor(entry.ovr).bg : "transparent" }}
                                >
                                  {entry.ovr}
                                </span>
                                {entry.date > 0 && (
                                  <span className="text-white/20 text-[9px] tabular-nums leading-tight">{fmtDate(entry.date)}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-col gap-1.5">
                  <label className="text-white/40 text-xs font-semibold tracking-wide uppercase">{t.editPosition}</label>
                  <div className="grid grid-cols-4 gap-2">
                    {(["GOL","DEF","MID","ATA"] as PositionPtBr[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => setEditPosition(p)}
                        className="py-2.5 rounded-xl text-xs font-bold transition-all duration-150"
                        style={editPosition === p
                          ? { background: POS_STYLE[p].bg, color: POS_STYLE[p].color, border: `1px solid ${POS_STYLE[p].color}55` }
                          : { background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.35)", border: "1px solid rgba(255,255,255,0.07)" }
                        }
                      >
                        {POSITION_DISPLAY[lang][p] ?? p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Footer ── */}
        <div
          className="flex gap-3 px-6 py-5 flex-shrink-0"
          style={{ borderTop: "1px solid var(--surface-border)" }}
        >
          {tab === "edit" ? (() => {
            const newOvrVal = parseInt(editOverall, 10);
            const newOvr = !isNaN(newOvrVal) && editOverall.trim() ? Math.max(1, Math.min(99, newOvrVal)) : undefined;
            const isOvrChange = displayOverall != null && newOvr != null && newOvr !== displayOverall;
            return (
              <>
                <button
                  onClick={cancelEdit}
                  className="flex-1 py-3 rounded-xl text-sm font-semibold text-white/55 transition-all hover:text-white/80"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
                >
                  {t.btnCancelEdit}
                </button>
                {isOvrChange ? (
                  <>
                    <button
                      onClick={() => saveEdit(false)}
                      className="flex-1 py-3 rounded-xl text-sm font-bold transition-all hover:opacity-90"
                      style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.14)", color: "rgba(255,255,255,0.7)" }}
                    >
                      {t.btnEdit}
                    </button>
                    <button
                      onClick={() => saveEdit(true)}
                      className="flex-1 py-3 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90"
                      style={{ background: "var(--club-gradient)", boxShadow: "0 4px 16px rgba(var(--club-primary-rgb),0.25)" }}
                    >
                      {t.btnUpdateOvr}
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => saveEdit(false)}
                    className="flex-1 py-3 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90"
                    style={{ background: "var(--club-gradient)", boxShadow: "0 4px 16px rgba(var(--club-primary-rgb),0.25)" }}
                  >
                    {t.btnSave}
                  </button>
                )}
              </>
            );
          })() : (
            <button
              onClick={onClose}
              className="flex-1 py-3 rounded-xl text-sm font-semibold text-white/50 transition-all hover:text-white/80"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              {t.btnClose}
            </button>
          )}
        </div>
      </div>
      </div>
    </div>
  );
});
