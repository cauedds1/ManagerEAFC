import { createPortal } from "react-dom";
import { useLang } from "@/hooks/useLang";
import type { GoalType, GoalEntry } from "@/types/match";
import { GOAL_TYPE_LABELS, GOAL_TYPE_ICONS } from "@/types/match";

interface Props {
  goals: GoalEntry[];
  playerName: string;
  onClose: () => void;
}

const BANDS = [
  { label: "0–15'",  min: 0,  max: 15,       hue: "first"  },
  { label: "16–30'", min: 16, max: 30,        hue: "first"  },
  { label: "31–45'", min: 31, max: 45,        hue: "first"  },
  { label: "46–60'", min: 46, max: 60,        hue: "second" },
  { label: "61–75'", min: 61, max: 75,        hue: "second" },
  { label: "76–90'", min: 76, max: 90,        hue: "second" },
  { label: "90'+",   min: 91, max: Infinity,  hue: "extra"  },
] as const;

const ZONE_COLORS = { first: "#60a5fa", second: "#a78bfa", extra: "#f59e0b" } as const;
type Hue = keyof typeof ZONE_COLORS;

export function GoalBreakdownModal({ goals, playerName, onClose }: Props) {
  const [lang] = useLang();

  // ── Group by minute ──────────────────────────────────────────────────────────
  const byMinute: Record<number, number> = {};
  for (const g of goals) {
    const m = g.minute ?? 0;
    byMinute[m] = (byMinute[m] ?? 0) + 1;
  }
  const minuteEntries = Object.entries(byMinute)
    .map(([m, c]) => ({ minute: Number(m), count: Number(c) }))
    .sort((a, b) => a.minute - b.minute);

  const maxMin = minuteEntries.length ? Math.max(...minuteEntries.map(e => e.minute)) : 90;
  const hasExtra = maxMin > 90;
  const timelineEnd = Math.max(maxMin + 4, 94);
  const maxBarH = minuteEntries.length ? Math.max(...minuteEntries.map(e => e.count)) : 1;

  const zoneColor = (min: number): string =>
    min <= 45 ? ZONE_COLORS.first : min <= 90 ? ZONE_COLORS.second : ZONE_COLORS.extra;

  // ── Band grouping ─────────────────────────────────────────────────────────────
  const activeBands = BANDS
    .map(band => ({
      ...band,
      count: goals.filter(g => { const m = g.minute ?? 0; return m >= band.min && m <= band.max; }).length,
    }))
    .filter(b => b.count > 0 && (hasExtra || b.hue !== "extra"));
  const maxBandCount = activeBands.length ? Math.max(...activeBands.map(b => b.count)) : 1;

  // ── Group by type ─────────────────────────────────────────────────────────────
  const byType: Record<string, number> = {};
  for (const g of goals) {
    const type = g.goalType ?? "normal";
    byType[type] = (byType[type] ?? 0) + 1;
  }
  const typeEntries = Object.entries(byType)
    .map(([type, count]) => ({ type: type as GoalType, count: Number(count) }))
    .sort((a, b) => b.count - a.count);

  const T = {
    goals:  lang === "de" ? "Tore"        : lang === "es" ? "Goles"     : lang === "en" ? "Goals"    : "Gols",
    byMin:  lang === "de" ? "Nach Minute" : lang === "es" ? "Por minuto": lang === "en" ? "By minute": "Por minuto",
    byType: lang === "de" ? "Nach Art"    : lang === "es" ? "Por tipo"  : lang === "en" ? "By type"  : "Por forma",
    noGoals:lang === "de" ? "Keine Tore"  : lang === "es" ? "Sin goles" : lang === "en" ? "No goals" : "Nenhum gol",
    half1:  lang === "de" ? "1. Hz."      : lang === "es" ? "1ª parte"  : lang === "en" ? "1st half" : "1ª parte",
    half2:  lang === "de" ? "2. Hz."      : lang === "es" ? "2ª parte"  : lang === "en" ? "2nd half" : "2ª parte",
    extra:  lang === "de" ? "Verl."       : lang === "es" ? "Prórroga"  : lang === "en" ? "Extra"    : "Prorrog.",
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="relative w-full max-w-sm rounded-3xl overflow-hidden flex flex-col"
        style={{
          background: "var(--app-bg, #09090f)",
          border: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.2)",
          boxShadow: "0 0 70px rgba(var(--club-primary-rgb, 0,230,118), 0.12), 0 24px 48px rgba(0,0,0,0.65)",
          maxHeight: "90dvh",
        }}
      >
        {/* Club-gradient accent bar */}
        <div className="h-[3px] w-full flex-shrink-0" style={{ background: "var(--club-gradient, linear-gradient(90deg,#00e676,#00b0ff))" }} />

        {/* Header with subtle club glow */}
        <div
          className="px-5 pt-4 pb-3 flex items-start justify-between gap-3 flex-shrink-0"
          style={{ borderBottom: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.08)" }}
        >
          <div>
            <p className="text-white/35 text-[10px] font-semibold uppercase tracking-widest mb-1 truncate">{playerName}</p>
            <div className="flex items-baseline gap-2">
              <span
                className="text-5xl font-black tabular-nums leading-none"
                style={{ color: "var(--club-primary, #00e676)" }}
              >
                {goals.length}
              </span>
              <span className="text-white/45 text-base font-semibold">{T.goals}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white/40 hover:text-white/80 transition-colors flex-shrink-0 mt-1"
            style={{
              background: "rgba(var(--club-primary-rgb, 0,230,118), 0.06)",
              border: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.12)",
            }}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto flex flex-col gap-3 p-4">
          {goals.length === 0 ? (
            <p className="text-white/25 text-sm text-center py-8">{T.noGoals}</p>
          ) : (
            <>
              {/* ── By minute ────────────────────────────────────────────────── */}
              <div
                className="rounded-2xl p-4 flex flex-col gap-3"
                style={{
                  background: "rgba(var(--club-primary-rgb, 0,230,118), 0.04)",
                  border: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.1)",
                }}
              >
                <p
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: "rgba(var(--club-primary-rgb, 0,230,118), 0.5)" }}
                >
                  {T.byMin}
                </p>

                {/* Timeline strip */}
                <div
                  className="relative w-full rounded-lg overflow-hidden"
                  style={{
                    height: 48,
                    background: "rgba(var(--club-primary-rgb, 0,230,118), 0.04)",
                    border: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.08)",
                  }}
                >
                  {/* half-time divider */}
                  <div
                    className="absolute top-0 bottom-4 w-px"
                    style={{ left: `${(45 / timelineEnd) * 100}%`, background: "rgba(255,255,255,0.1)" }}
                  />
                  {/* 90' divider */}
                  {hasExtra && (
                    <div
                      className="absolute top-0 bottom-4 w-px"
                      style={{ left: `${(90 / timelineEnd) * 100}%`, background: "rgba(255,255,255,0.1)" }}
                    />
                  )}
                  {/* Goal bars */}
                  {minuteEntries.map(({ minute, count }) => {
                    const leftPct = (Math.min(minute, timelineEnd) / timelineEnd) * 100;
                    const heightPct = Math.max((count / maxBarH) * 80, 14);
                    return (
                      <div
                        key={minute}
                        className="absolute bottom-4 rounded-t-sm"
                        style={{
                          left: `${leftPct}%`,
                          height: `${heightPct}%`,
                          width: 4,
                          transform: "translateX(-50%)",
                          background: zoneColor(minute),
                          minHeight: 4,
                          opacity: 0.9,
                        }}
                      />
                    );
                  })}
                  {/* Axis labels */}
                  <span className="absolute bottom-0.5 left-1.5 text-[8px] leading-none text-white/20">0'</span>
                  <span
                    className="absolute bottom-0.5 text-[8px] leading-none text-white/20"
                    style={{ left: `${(45 / timelineEnd) * 100}%`, transform: "translateX(-50%)" }}
                  >45'</span>
                  {hasExtra ? (
                    <>
                      <span
                        className="absolute bottom-0.5 text-[8px] leading-none text-white/20"
                        style={{ left: `${(90 / timelineEnd) * 100}%`, transform: "translateX(-50%)" }}
                      >90'</span>
                      <span className="absolute bottom-0.5 right-1.5 text-[8px] leading-none" style={{ color: "#f59e0b", opacity: 0.55 }}>+</span>
                    </>
                  ) : (
                    <span className="absolute bottom-0.5 right-1.5 text-[8px] leading-none text-white/20">90'</span>
                  )}
                </div>

                {/* 15-min band bars */}
                {activeBands.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {activeBands.map(band => {
                      const isTop = band.count === maxBandCount;
                      const zc = ZONE_COLORS[band.hue as Hue];
                      const pct = (band.count / maxBandCount) * 100;
                      return (
                        <div key={band.label} className="flex items-center gap-2">
                          <span
                            className="text-[10px] font-bold tabular-nums text-right flex-shrink-0"
                            style={{ color: isTop ? "var(--club-primary, #00e676)" : zc, width: 36, opacity: isTop ? 1 : 0.65 }}
                          >
                            {band.label}
                          </span>
                          <div
                            className="flex-1 h-5 rounded-md overflow-hidden relative"
                            style={{ background: "rgba(255,255,255,0.04)" }}
                          >
                            <div
                              className="absolute inset-y-0 left-0 rounded-md"
                              style={{
                                width: `${Math.max(pct, 4)}%`,
                                background: isTop
                                  ? "rgba(var(--club-primary-rgb, 0,230,118), 0.15)"
                                  : `${zc}18`,
                                borderRight: isTop
                                  ? "2px solid var(--club-primary, #00e676)"
                                  : `2px solid ${zc}`,
                              }}
                            />
                            <span
                              className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-black tabular-nums"
                              style={{ color: isTop ? "var(--club-primary, #00e676)" : zc }}
                            >
                              {band.count}×
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Legend */}
                <div className="flex items-center gap-3">
                  {[
                    { label: T.half1, color: ZONE_COLORS.first },
                    { label: T.half2, color: ZONE_COLORS.second },
                    ...(hasExtra ? [{ label: T.extra, color: ZONE_COLORS.extra }] : []),
                  ].map(z => (
                    <div key={z.label} className="flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: z.color }} />
                      <span className="text-[10px] text-white/30">{z.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* ── By type ──────────────────────────────────────────────────── */}
              <div
                className="rounded-2xl p-4 flex flex-col gap-3"
                style={{
                  background: "rgba(var(--club-primary-rgb, 0,230,118), 0.04)",
                  border: "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.1)",
                }}
              >
                <p
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: "rgba(var(--club-primary-rgb, 0,230,118), 0.5)" }}
                >
                  {T.byType}
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {typeEntries.map(({ type, count }) => {
                    const label = GOAL_TYPE_LABELS[type] ?? String(type);
                    const icon  = GOAL_TYPE_ICONS[type]  ?? "⚽";
                    const pct   = goals.length > 0 ? Math.round((count / goals.length) * 100) : 0;
                    const isTop = count === typeEntries[0].count;
                    return (
                      <div
                        key={type}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2.5"
                        style={{
                          background: isTop
                            ? "rgba(var(--club-primary-rgb, 0,230,118), 0.1)"
                            : "rgba(255,255,255,0.03)",
                          border: isTop
                            ? "1px solid rgba(var(--club-primary-rgb, 0,230,118), 0.22)"
                            : "1px solid rgba(255,255,255,0.06)",
                        }}
                      >
                        <span className="text-xl leading-none flex-shrink-0">{icon}</span>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className="text-sm font-black tabular-nums"
                              style={{ color: isTop ? "var(--club-primary, #00e676)" : "rgba(255,255,255,0.75)" }}
                            >
                              {count}×
                            </span>
                            <span className="text-[10px] text-white/25">{pct}%</span>
                          </div>
                          <span className="text-[10px] text-white/45 truncate leading-tight">{label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
