import { createPortal } from "react-dom";
import { useLang } from "@/hooks/useLang";
import type { GoalType, GoalEntry } from "@/types/match";
import { GOAL_TYPE_LABELS, GOAL_TYPE_ICONS } from "@/types/match";

interface Props {
  goals: GoalEntry[];
  playerName: string;
  clubColor?: string;
  onClose: () => void;
}

const BANDS = [
  { label: "0–15'",  min: 0,   max: 15,       color: "#60a5fa" },
  { label: "16–30'", min: 16,  max: 30,        color: "#60a5fa" },
  { label: "31–45'", min: 31,  max: 45,        color: "#60a5fa" },
  { label: "46–60'", min: 46,  max: 60,        color: "#a78bfa" },
  { label: "61–75'", min: 61,  max: 75,        color: "#a78bfa" },
  { label: "76–90'", min: 76,  max: 90,        color: "#a78bfa" },
  { label: "90'+",   min: 91,  max: Infinity,  color: "#f59e0b" },
];

export function GoalBreakdownModal({ goals, playerName, clubColor, onClose }: Props) {
  const [lang] = useLang();
  const color = clubColor || "#34d399";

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

  const zoneColor = (min: number) =>
    min <= 45 ? "#60a5fa" : min <= 90 ? "#a78bfa" : "#f59e0b";

  // ── Band grouping ─────────────────────────────────────────────────────────────
  const activeBands = BANDS
    .map(band => ({
      ...band,
      count: goals.filter(g => { const m = g.minute ?? 0; return m >= band.min && m <= band.max; }).length,
    }))
    .filter(b => b.count > 0 && (hasExtra || b.min <= 90));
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
    goals:  lang === "de" ? "Tore"       : lang === "es" ? "Goles"    : lang === "en" ? "Goals"    : "Gols",
    byMin:  lang === "de" ? "Nach Minute": lang === "es" ? "Por minuto": lang === "en" ? "By minute": "Por minuto",
    byType: lang === "de" ? "Nach Art"   : lang === "es" ? "Por tipo"  : lang === "en" ? "By type"  : "Por forma",
    noGoals:lang === "de" ? "Keine Tore" : lang === "es" ? "Sin goles" : lang === "en" ? "No goals" : "Nenhum gol",
    half1:  lang === "de" ? "1. Hz."     : lang === "es" ? "1ª parte"  : lang === "en" ? "1st half" : "1ª parte",
    half2:  lang === "de" ? "2. Hz."     : lang === "es" ? "2ª parte"  : lang === "en" ? "2nd half" : "2ª parte",
    extra:  lang === "de" ? "Verl."      : lang === "es" ? "Prórroga"  : lang === "en" ? "Extra"    : "Prorrog.",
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
          background: "rgba(9,9,18,0.97)",
          border: `1px solid ${color}28`,
          boxShadow: `0 0 60px ${color}15, 0 24px 48px rgba(0,0,0,0.6)`,
          maxHeight: "90dvh",
        }}
      >
        {/* accent bar */}
        <div className="h-[3px] w-full flex-shrink-0" style={{ background: `linear-gradient(90deg, ${color}, ${color}44, transparent)` }} />

        <div className="overflow-y-auto flex flex-col gap-4 p-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-white/35 text-[10px] font-semibold uppercase tracking-widest mb-1 truncate">{playerName}</p>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tabular-nums leading-none" style={{ color }}>{goals.length}</span>
                <span className="text-white/45 text-base font-semibold">{T.goals}</span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white/40 hover:text-white/80 transition-colors flex-shrink-0 mt-1"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {goals.length === 0 ? (
            <p className="text-white/25 text-sm text-center py-8">{T.noGoals}</p>
          ) : (
            <>
              {/* ── By minute ────────────────────────────────────────────────── */}
              <div
                className="rounded-2xl p-4 flex flex-col gap-3"
                style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.055)" }}
              >
                <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest">{T.byMin}</p>

                {/* Compact timeline strip */}
                <div
                  className="relative w-full rounded-lg overflow-hidden"
                  style={{ height: 44, background: "rgba(255,255,255,0.035)" }}
                >
                  {/* half-time divider */}
                  <div
                    className="absolute top-0 bottom-4 w-px"
                    style={{ left: `${(45 / timelineEnd) * 100}%`, background: "rgba(255,255,255,0.12)" }}
                  />
                  {/* 90' divider */}
                  {hasExtra && (
                    <div
                      className="absolute top-0 bottom-4 w-px"
                      style={{ left: `${(90 / timelineEnd) * 100}%`, background: "rgba(255,255,255,0.12)" }}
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
                          opacity: 0.9,
                          minHeight: 4,
                        }}
                      />
                    );
                  })}
                  {/* Axis labels */}
                  <div className="absolute bottom-0.5 left-1.5 text-[8px] leading-none" style={{ color: "rgba(255,255,255,0.22)" }}>0'</div>
                  <div
                    className="absolute bottom-0.5 text-[8px] leading-none"
                    style={{ left: `${(45 / timelineEnd) * 100}%`, transform: "translateX(-50%)", color: "rgba(255,255,255,0.22)" }}
                  >45'</div>
                  {hasExtra ? (
                    <>
                      <div
                        className="absolute bottom-0.5 text-[8px] leading-none"
                        style={{ left: `${(90 / timelineEnd) * 100}%`, transform: "translateX(-50%)", color: "rgba(255,255,255,0.22)" }}
                      >90'</div>
                      <div className="absolute bottom-0.5 right-1.5 text-[8px] leading-none" style={{ color: "#f59e0b", opacity: 0.55 }}>+</div>
                    </>
                  ) : (
                    <div className="absolute bottom-0.5 right-1.5 text-[8px] leading-none" style={{ color: "rgba(255,255,255,0.22)" }}>90'</div>
                  )}
                </div>

                {/* 15-min band bars */}
                {activeBands.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {activeBands.map(band => {
                      const pct = (band.count / maxBandCount) * 100;
                      return (
                        <div key={band.label} className="flex items-center gap-2">
                          <span
                            className="text-[10px] font-bold tabular-nums text-right flex-shrink-0"
                            style={{ color: band.color, width: 36 }}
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
                                background: `${band.color}1a`,
                                borderRight: `2px solid ${band.color}`,
                              }}
                            />
                            <span
                              className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-black tabular-nums"
                              style={{ color: band.color }}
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
                    { label: T.half1, color: "#60a5fa" },
                    { label: T.half2, color: "#a78bfa" },
                    ...(hasExtra ? [{ label: T.extra, color: "#f59e0b" }] : []),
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
                style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.055)" }}
              >
                <p className="text-white/30 text-[10px] font-bold uppercase tracking-widest">{T.byType}</p>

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
                          background: isTop ? `${color}12` : "rgba(255,255,255,0.03)",
                          border: `1px solid ${isTop ? `${color}28` : "rgba(255,255,255,0.06)"}`,
                        }}
                      >
                        <span className="text-xl leading-none flex-shrink-0">{icon}</span>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-black tabular-nums" style={{ color: isTop ? color : "rgba(255,255,255,0.75)" }}>{count}×</span>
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
