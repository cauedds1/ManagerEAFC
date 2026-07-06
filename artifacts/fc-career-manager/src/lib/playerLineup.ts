import type { FormationKey } from "@/lib/formations";

// The starting XI + formation a player-mode match was played with. Persisted
// per match inside eventsJson (key "lineup") and per career in
// career.lineupJson (the default XI picked in the Squad tab).
export interface SavedLineup {
  formation: FormationKey;
  starterIds: (number | null)[];
  /** Sub who came ON → on-minute (badge + minutes calc). */
  subs?: Record<number, number>;
  /** Starter who came OFF → off-minute (minutes calc). */
  subOff?: Record<number, number>;
}

function isValid(l: unknown): l is SavedLineup {
  if (!l || typeof l !== "object") return false;
  const s = (l as SavedLineup).starterIds;
  return Array.isArray(s) && s.some((x) => typeof x === "number");
}

/** Lineup saved inside a match's eventsJson, or null (older matches). */
export function lineupFromEventsJson(eventsJson?: string | null): SavedLineup | null {
  if (!eventsJson) return null;
  try {
    const e = JSON.parse(eventsJson) as { lineup?: unknown };
    return isValid(e.lineup) ? (e.lineup as SavedLineup) : null;
  } catch { return null; }
}

/** The career's default lineup (career.lineupJson), or null. */
export function lineupFromCareerJson(lineupJson?: string | null): SavedLineup | null {
  if (!lineupJson) return null;
  try {
    const l = JSON.parse(lineupJson) as unknown;
    return isValid(l) ? (l as SavedLineup) : null;
  } catch { return null; }
}
