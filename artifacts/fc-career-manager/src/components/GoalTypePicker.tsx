import type { Lang } from "@/lib/i18n";
import { PLAYER_GOAL_TYPES, GOAL_TYPE_ICONS, getGoalTypeLabel, getGoalTypeDesc } from "@/lib/playerGoalTypes";

const G = "#00e676";

// Goal-type selector: icon + label buttons, with a description of the picked
// type underneath. Shared by the user's full card and the teammate goal editor.
export function GoalTypePicker({ value, onChange, lang }: { value: string; onChange: (type: string) => void; lang: Lang }) {
  const selected = value || "normal";
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {PLAYER_GOAL_TYPES.map((type) => {
          const active = selected === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => onChange(type)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-all duration-150"
              style={{
                background: active ? `${G}26` : "rgba(255,255,255,0.05)",
                color: active ? G : "rgba(255,255,255,0.45)",
                border: active ? `1px solid ${G}55` : "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <span>{GOAL_TYPE_ICONS[type]}</span>
              <span>{getGoalTypeLabel(lang, type)}</span>
            </button>
          );
        })}
      </div>
      <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginTop: 7, lineHeight: 1.4 }}>
        {GOAL_TYPE_ICONS[selected as keyof typeof GOAL_TYPE_ICONS]} {getGoalTypeDesc(lang, selected)}
      </p>
    </div>
  );
}
