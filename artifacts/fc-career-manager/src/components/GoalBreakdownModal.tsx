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
  const maxCount = Math.max(...minuteEntries.map(e => e.count), 1);

  // ── Group by type ─────────────────────────────────────────────────────────────
  const byType: Record<string, number> = {};
  for (const g of goals) {
    const type = g.goalType ?? "normal";
    byType[type] = (byType[type] ?? 0) + 1;
  }
  const typeEntries = Object.entries(byType)
    .map(([type, count]) => ({ type: type as GoalType, count: Number(count) }))
    .sort((a, b) => b.count - a.count);

  const maxMin = minuteEntries.length ? Math.max(...minuteEntries.map(e => e.minute)) : 90;
  const hasExtra = maxMin > 90;

  const zoneColor = (min: number) =>
    min <= 45 ? "#60a5fa" : min <= 90 ? "#a78bfa" : "#f59e0b";

  const labelMin = (min: number) =>
    min > 90 ? `90+${min - 90}'` : `${min}'`;

  const T = {
    goals: lang === "de" ? "Tore" : lang === "es" ? "Goles" : lang === "en" ? "Goals" : "Gols",
    byMin: lang === "de" ? "Nach Minute" : lang === "es" ? "Por minuto" : lang === "en" ? "By minute" : "Por minuto",
    byType: lang === "de" ? "Nach Art" : lang === "es" ? "Por tipo" : lang === "en" ? "By type" : "Por forma",
    noGoals: lang === "de" ? "Keine Tore" : lang === "es" ? "Sin goles" : lang === "en" ? "No goals" : "Nenhum gol",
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

        <div className="overflow-y-auto flex flex-col gap-5 p-5">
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

                <div className="flex flex-col gap-1.5">
                  {minuteEntries.map(({ minute, count }) => {
                    const zc = zoneColor(minute);
                    const barPct = (count / maxCount) * 100;
                    return (
                      <div key={minute} className="flex items-center gap-2.5">
                        {/* minute label */}
                        <span
                          className="text-[11px] font-bold tabular-nums text-right flex-shrink-0"
                          style={{ color: zc, width: 42 }}
                        >
                          {labelMin(minute)}
                        </span>

                        {/* bar */}
                        <div className="flex-1 h-6 rounded-lg overflow-hidden relative" style={{ background: "rgba(255,255,255,0.04)" }}>
                          <div
                            className="absolute inset-y-0 left-0 rounded-lg flex items-center"
                            style={{
                              width: `${Math.max(barPct, 6)}%`,
                              background: `${zc}22`,
                              borderRight: `2px solid ${zc}`,
                              transition: "width 0.3s ease",
                            }}
                          />
                          {count > 1 && (
                            <span
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black tabular-nums"
                              style={{ color: zc }}
                            >
                              ×{count}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* legend */}
                <div className="flex items-center gap-3 pt-0.5">
                  {[
                    { label: "1'–45'", color: "#60a5fa" },
                    { label: "46'–90'", color: "#a78bfa" },
                    ...(hasExtra ? [{ label: "90'+", color: "#f59e0b" }] : []),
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
                    const icon = GOAL_TYPE_ICONS[type] ?? "⚽";
                    const pct = goals.length > 0 ? Math.round((count / goals.length) * 100) : 0;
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
