import type { SeasonObjective } from "@/lib/seasonObjectivesStorage";
import { useLang } from "@/hooks/useLang";

interface SeasonObjectivesCardProps {
  objectives: SeasonObjective[];
  seasonLabel?: string;
}

const STATUS_CONFIG = {
  pending: {
    emoji: "🎯",
    colorClass: "text-white/70",
    bg: "rgba(255,255,255,0.05)",
    border: "rgba(255,255,255,0.10)",
    dot: "#6b7280",
  },
  achieved: {
    emoji: "✅",
    colorClass: "text-emerald-400",
    bg: "rgba(34,197,94,0.07)",
    border: "rgba(34,197,94,0.22)",
    dot: "#22c55e",
  },
  failed: {
    emoji: "❌",
    colorClass: "text-red-400",
    bg: "rgba(239,68,68,0.07)",
    border: "rgba(239,68,68,0.22)",
    dot: "#ef4444",
  },
};

const SEVERITY_LABELS: Record<string, { pt: string; en: string; de: string; color: string }> = {
  minor:    { pt: "Leve",     en: "Minor",    de: "Gering",   color: "#eab308" },
  moderate: { pt: "Moderada", en: "Moderate", de: "Mittel",   color: "#f97316" },
  major:    { pt: "Grave",    en: "Major",    de: "Schwer",   color: "#ef4444" },
};

const TYPE_LABELS: Record<string, { pt: string; en: string; de: string; icon: string }> = {
  league_position: { pt: "Liga",  en: "League", de: "Liga",  icon: "🏆" },
  cup_round:       { pt: "Copa",  en: "Cup",    de: "Pokal", icon: "🥇" },
  custom:          { pt: "Meta",  en: "Goal",   de: "Ziel",  icon: "⭐" },
};

const SECTION_TITLE: Record<string, string> = {
  pt: "Objetivos",
  en: "Objectives",
  de: "Saisonziele",
};

const SEVERITY_LABEL: Record<string, string> = {
  pt: "Severidade",
  en: "Severity",
  de: "Schwere",
};

const FAILED_AT_MATCH: Record<string, string> = {
  pt: "falhou na partida",
  en: "failed at match",
  de: "gescheitert in Spiel",
};

const ACHIEVED_AT_MATCH: Record<string, string> = {
  pt: "Alcançado na partida",
  en: "Achieved at match",
  de: "Erreicht in Spiel",
};

export function SeasonObjectivesCard({ objectives, seasonLabel }: SeasonObjectivesCardProps) {
  const [lang] = useLang();

  if (objectives.length === 0) return null;

  const achieved = objectives.filter((o) => o.status === "achieved").length;
  const failed   = objectives.filter((o) => o.status === "failed").length;
  const pending  = objectives.filter((o) => o.status === "pending").length;

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ border: "1px solid rgba(255,255,255,0.07)", background: "rgba(255,255,255,0.025)" }}
    >
      {/* Compact header */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs">🎯</span>
          <span className="text-white/40 text-xs font-bold tracking-widest uppercase">
            {SECTION_TITLE[lang] ?? SECTION_TITLE.en}
          </span>
          {seasonLabel && (
            <span className="text-white/20 text-xs">· {seasonLabel}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {achieved > 0 && (
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(34,197,94,0.12)", color: "#22c55e" }}>
              {achieved} ✅
            </span>
          )}
          {failed > 0 && (
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(239,68,68,0.12)", color: "#ef4444" }}>
              {failed} ❌
            </span>
          )}
          {pending > 0 && (
            <span className="text-xs font-bold px-1.5 py-0.5 rounded-full" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.35)" }}>
              {pending} 🎯
            </span>
          )}
        </div>
      </div>

      {/* Compact objective list */}
      <div className="px-3 pb-3 flex flex-col gap-1.5">
        {objectives.map((obj) => {
          const cfg      = STATUS_CONFIG[obj.status] ?? STATUS_CONFIG.pending;
          const typeInfo = TYPE_LABELS[obj.type]   ?? TYPE_LABELS.custom;
          const sevInfo  = obj.failSeverity ? SEVERITY_LABELS[obj.failSeverity] : null;
          const typeLabel = lang === "de" ? typeInfo.de : lang === "en" ? typeInfo.en : typeInfo.pt;

          return (
            <div
              key={obj.id}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl"
              style={{ background: cfg.bg, border: `1px solid ${cfg.border}` }}
            >
              {/* Status dot */}
              <div
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ background: cfg.dot }}
              />

              {/* Type badge */}
              <span
                className="text-xs font-semibold px-1.5 py-0.5 rounded-md flex-shrink-0"
                style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.35)" }}
              >
                {typeInfo.icon} {typeLabel}
              </span>

              {/* Target */}
              <span className={`text-xs font-semibold flex-1 min-w-0 truncate ${cfg.colorClass}`}>
                {obj.target}
              </span>

              {/* Competition */}
              {obj.competition && (
                <span className="text-xs text-white/25 flex-shrink-0 truncate max-w-[80px] hidden sm:block">
                  {obj.competition}
                </span>
              )}

              {/* Severity or achieved info */}
              {obj.status === "failed" && sevInfo && (
                <span className="text-xs font-semibold flex-shrink-0" style={{ color: sevInfo.color }}>
                  {lang === "de" ? sevInfo.de : lang === "en" ? sevInfo.en : sevInfo.pt}
                </span>
              )}
              {obj.status === "achieved" && obj.achievedAtMatch != null && (
                <span className="text-xs text-emerald-400/50 flex-shrink-0 hidden sm:block">
                  #{obj.achievedAtMatch}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
