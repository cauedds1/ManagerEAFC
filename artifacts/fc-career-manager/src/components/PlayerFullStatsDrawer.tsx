import { useState } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats } from "@/types/match";
import { StatScanner } from "./StatScanner";
import { getTabsForLang, type ScanTab, type TabConfig, type FieldDef } from "@/lib/statScannerConfig";
import type { Lang } from "@/lib/i18n";

// Player Mode "Full Stats" drawer — ports the manager-mode full-stats scan
// drawer (RegistroCompletoDrawer) to the user's OWN athlete: same tabs, same
// per-tab fields and per-tab Scan (camera / screenshot → AI fill), but for a
// single player — no "next player" flow. GK tab replaces the outfield tabs
// when the career position is GK.
//
// Values are kept as a loose Record so the full object can be persisted
// verbatim inside the match eventsJson (perf.fullStats).

export type FullStatsValues = Record<string, number | string>;

interface Props {
  playerName: string;
  isGK: boolean;
  lang: Lang;
  initialValues: FullStatsValues;
  onConfirm: (values: FullStatsValues) => void;
  onClose: () => void;
}

// ─── i18n ─────────────────────────────────────────────────────────────────────

const UI: Record<Lang, { title: string; scan: string; confirm: string; empty: string }> = {
  pt: { title: "Registro Completo", scan: "📷 Escanear", confirm: "Confirmar", empty: "—" },
  en: { title: "Full Stats", scan: "📷 Scan", confirm: "Confirm", empty: "—" },
  de: { title: "Vollständige Stats", scan: "📷 Scannen", confirm: "Bestätigen", empty: "—" },
  es: { title: "Estadísticas completas", scan: "📷 Escanear", confirm: "Confirmar", empty: "—" },
};

// statScannerConfig ships pt/en/de labels only — Spanish falls back to English.
function labelLang(lang: Lang): Lang {
  return lang === "es" ? "en" : lang;
}

// ─── Field row ────────────────────────────────────────────────────────────────

function FieldRow({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: number | string | undefined;
  onChange: (v: number | undefined) => void;
}) {
  return (
    <div className="flex items-center gap-2 py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
      <span className="text-white/50 text-xs flex-1 leading-snug">{field.label}</span>
      <div className="flex items-center gap-1 flex-shrink-0">
        <input
          type="number"
          step={field.isDecimal ? "0.1" : "1"}
          min={0}
          max={field.isPct ? 100 : undefined}
          value={value ?? ""}
          onChange={(e) => {
            const v = e.target.value === "" ? undefined : parseFloat(e.target.value);
            onChange(field.isPct && v != null ? Math.min(100, v) : v);
          }}
          placeholder="—"
          className="w-16 text-right text-xs font-semibold bg-transparent text-white focus:outline-none"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.12)" }}
        />
        {field.isPct && <span className="text-white/30 text-xs">%</span>}
      </div>
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export function PlayerFullStatsDrawer({ playerName, isGK, lang, initialValues, onConfirm, onClose }: Props) {
  const t = UI[lang] ?? UI.pt;
  const tabs: TabConfig[] = getTabsForLang(isGK, labelLang(lang));
  const [activeTab, setActiveTab] = useState<ScanTab>(tabs[0].id);
  const [values, setValues] = useState<FullStatsValues>(initialValues);
  const [showScanner, setShowScanner] = useState(false);

  const setField = (key: string, v: number | undefined) => {
    setValues((prev) => {
      const next = { ...prev };
      if (v == null) delete next[key];
      else next[key] = v;
      return next;
    });
  };

  // The scanner writes numeric patches keyed exactly like our values object.
  const applyPatch = (patch: Partial<PlayerMatchStats>) => {
    setValues((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(patch)) {
        if (typeof v === "number") next[k] = v;
      }
      return next;
    });
  };

  // Minimal valid stats object for the scanner (it only reads field values it
  // scanned itself; the numeric snapshot rides along for completeness).
  const scannerStats: PlayerMatchStats = {
    startedOnBench: false,
    rating: 0,
    goals: [],
    ownGoal: false,
    missedPenalty: false,
    injured: false,
    substituted: false,
    ...(Object.fromEntries(
      Object.entries(values).filter(([, v]) => typeof v === "number"),
    ) as unknown as Partial<PlayerMatchStats>),
  };

  const currentTab = tabs.find((tb) => tb.id === activeTab) ?? tabs[0];

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[250]"
        style={{ background: "rgba(0,0,0,0.6)" }}
        onClick={onClose}
      />
      <div
        className="no-number-spin fixed inset-x-0 bottom-0 z-[260] rounded-t-2xl flex flex-col"
        style={{
          background: "#0f0a1e",
          border: "1px solid rgba(255,255,255,0.1)",
          maxHeight: "calc(100dvh - 24px)",
        }}
      >
        {/* Handle + Header */}
        <div className="flex-shrink-0 pt-3 pb-2 px-4">
          <div className="w-10 h-1 rounded-full mx-auto mb-3" style={{ background: "rgba(255,255,255,0.12)" }} />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-white font-bold text-sm">{t.title}</p>
              <p className="text-white/40 text-xs truncate max-w-[180px]">{playerName}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => { e.stopPropagation(); setShowScanner(true); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
                style={{
                  background: "rgba(0,230,118,0.12)",
                  color: "#00e676",
                  border: "1px solid rgba(0,230,118,0.25)",
                }}
              >
                {t.scan}
              </button>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/35 hover:text-white transition-colors text-xl leading-none"
              >
                ×
              </button>
            </div>
          </div>
        </div>

        {/* Tab strip */}
        <div className="flex-shrink-0 flex gap-1 px-4 pb-2 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold flex-shrink-0 transition-all"
                style={{
                  background: active ? "rgba(0,230,118,0.15)" : "rgba(255,255,255,0.05)",
                  color: active ? "#00e676" : "rgba(255,255,255,0.4)",
                  border: active ? "1px solid rgba(0,230,118,0.28)" : "1px solid rgba(255,255,255,0.07)",
                }}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }} />

        {/* Tab content — fields come straight from the shared scan config */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {currentTab.fields.map((field) => (
            <FieldRow
              key={field.key}
              field={field}
              value={values[field.key]}
              onChange={(v) => setField(field.key, v)}
            />
          ))}
        </div>

        {/* Footer */}
        <div
          className="flex-shrink-0 px-4 pt-3"
          style={{
            borderTop: "1px solid rgba(255,255,255,0.06)",
            paddingBottom: "max(12px, env(safe-area-inset-bottom, 12px))",
          }}
        >
          <button
            onClick={() => onConfirm(values)}
            className="w-full py-2.5 rounded-xl font-bold text-sm"
            style={{ background: "#00e676", color: "#09090f" }}
          >
            {t.confirm}
          </button>
        </div>
      </div>

      {showScanner && (
        <StatScanner
          isGK={isGK}
          playerName={playerName}
          currentStats={scannerStats}
          initialTabId={activeTab}
          onPartialSave={applyPatch}
          onConfirm={(patch) => {
            applyPatch(patch);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </>,
    document.body,
  );
}
