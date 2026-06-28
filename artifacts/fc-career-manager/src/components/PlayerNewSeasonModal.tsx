import { useState } from "react";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Nova Temporada", hint: "A temporada anterior fica salva com seu histórico.", label: "Temporada", create: "Começar Temporada", creating: "Criando…", cancel: "Cancelar" },
  en: { title: "New Season", hint: "The previous season stays saved with its history.", label: "Season", create: "Start Season", creating: "Creating…", cancel: "Cancel" },
  de: { title: "Neue Saison", hint: "Die vorherige Saison bleibt mit ihrem Verlauf gespeichert.", label: "Saison", create: "Saison starten", creating: "Wird erstellt…", cancel: "Abbrechen" },
  es: { title: "Nueva Temporada", hint: "La temporada anterior queda guardada con su historial.", label: "Temporada", create: "Empezar Temporada", creating: "Creando…", cancel: "Cancelar" },
};

interface Props {
  defaultLabel: string;
  lang: Lang;
  saving?: boolean;
  onCancel: () => void;
  onConfirm: (label: string) => void;
}

export function PlayerNewSeasonModal({ defaultLabel, lang, saving, onCancel, onConfirm }: Props) {
  const t = T[lang] ?? T.pt;
  const [label, setLabel] = useState(defaultLabel);
  const canSave = label.trim().length > 0;

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center px-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }} onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="w-full max-w-sm rounded-2xl flex flex-col overflow-hidden shadow-2xl" style={{ background: "#0b0b12", border: `1px solid rgba(${G_RGB},0.2)` }}>
        <div className="flex items-center justify-between px-6 py-5" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <h2 className="text-white font-black text-base">{t.title}</h2>
          <button onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-lg text-white/30 hover:text-white/70 hover:bg-white/10 transition-all">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="px-6 py-5 flex flex-col gap-4">
          <p className="text-white/40 text-xs leading-relaxed">{t.hint}</p>
          <div className="flex flex-col gap-1.5">
            <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.label}</label>
            <input
              value={label} onChange={(e) => setLabel(e.target.value)} autoFocus maxLength={20}
              onKeyDown={(e) => { if (e.key === "Enter" && canSave && !saving) onConfirm(label.trim()); }}
              className="w-full px-3 py-2.5 rounded-xl text-white text-sm font-bold focus:outline-none tabular-nums"
              style={{ background: "rgba(255,255,255,0.06)", border: `1px solid rgba(${G_RGB},0.25)` }}
            />
          </div>
        </div>
        <div className="px-6 py-4 flex gap-3" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/06 transition-all">{t.cancel}</button>
          <button onClick={() => canSave && onConfirm(label.trim())} disabled={!canSave || saving} className="flex-1 py-2.5 rounded-xl text-sm font-black transition-all hover:opacity-90 active:scale-95 disabled:opacity-50" style={{ background: G, color: "#09090f" }}>
            {saving ? t.creating : t.create}
          </button>
        </div>
      </div>
    </div>
  );
}
