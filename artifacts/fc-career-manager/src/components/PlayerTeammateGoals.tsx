import type { Lang } from "@/lib/i18n";
import { GoalTypePicker } from "@/components/GoalTypePicker";

const G = "#00e676";

export interface TeamGoal { id: string; minute: string; type: string; assistId: number | null }

export interface AssistOption { id: number; name: string }

const T: Record<Lang, Record<string, string>> = {
  pt: { goals: "Gols", add: "+ Gol", none: "Nenhum gol registrado", minute: "Minuto", assist: "Assistência", noAssist: "Sem assistência", hint: "Registre os gols deste companheiro e quem deu a assistência." },
  en: { goals: "Goals", add: "+ Goal", none: "No goals recorded", minute: "Minute", assist: "Assist", noAssist: "No assist", hint: "Log this teammate's goals and who assisted." },
  de: { goals: "Tore", add: "+ Tor", none: "Keine Tore erfasst", minute: "Minute", assist: "Vorlage", noAssist: "Keine Vorlage", hint: "Erfasse die Tore dieses Mitspielers und den Vorlagengeber." },
  es: { goals: "Goles", add: "+ Gol", none: "Sin goles registrados", minute: "Minuto", assist: "Asistencia", noAssist: "Sin asistencia", hint: "Registra los goles de este compañero y quién asistió." },
};

let _seq = 0;
function newId() { return `tg-${Date.now().toString(36)}-${_seq++}`; }

export function TeammateGoalsEditor({ goals, onChange, assistOptions, lang }: {
  goals: TeamGoal[]; onChange: (goals: TeamGoal[]) => void; assistOptions: AssistOption[]; lang: Lang;
}) {
  const t = T[lang] ?? T.pt;
  const update = (i: number, patch: Partial<TeamGoal>) => onChange(goals.map((g, j) => j === i ? { ...g, ...patch } : g));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.goals}</span>
        <button type="button" onClick={() => onChange([...goals, { id: newId(), minute: "", type: "normal", assistId: null }])}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: `${G}26`, color: G }}>{t.add}</button>
      </div>

      {goals.length === 0 ? (
        <p className="text-white/25 text-xs text-center py-2">{t.none}</p>
      ) : (
        <div className="space-y-2.5">
          {goals.map((g, i) => (
            <div key={g.id} className="rounded-xl px-2.5 py-2.5 space-y-2.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/45 text-[11px] font-semibold">{t.goals} {i + 1}</span>
                <div className="flex items-center gap-2">
                  <input type="number" min={1} max={120} value={g.minute} placeholder="'" onChange={(e) => update(i, { minute: e.target.value })}
                    className="w-14 px-2 py-1.5 rounded-lg text-white text-sm text-center" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
                  <button type="button" onClick={() => onChange(goals.filter((_, j) => j !== i))} className="w-6 h-6 flex items-center justify-center text-white/30 hover:text-red-400">×</button>
                </div>
              </div>
              <GoalTypePicker value={g.type} lang={lang} onChange={(type) => update(i, { type })} />
              <div className="flex items-center gap-2">
                <label className="text-white/40 text-xs w-16 flex-shrink-0">{t.assist}</label>
                <select value={g.assistId ?? ""} onChange={(e) => update(i, { assistId: e.target.value ? Number(e.target.value) : null })}
                  className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}>
                  <option value="" style={{ background: "#0c0c14" }}>{t.noAssist}</option>
                  {assistOptions.map((o) => <option key={o.id} value={o.id} style={{ background: "#0c0c14" }}>{o.name}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
