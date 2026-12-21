import type { PesLineups, PesLineupPlayer } from "./pesOverall";
import type { FormationGroups, FormationKey } from "./formations";
import { customFormationKey, getCustomFormations, saveCustomFormation } from "./customFormations";

/**
 * The user's PES eleven as the game plan screen drew it: each player where the
 * reader found him (x 0–1 left to right, y 0–1 from the opponent's goal down
 * to the user's own), turned into a formation the site's pitches can draw.
 */

/** Pitch viewBox is 320 × 440, goalkeeper near y 400, forwards near 70–100. */
const toPitch = (p: PesLineupPlayer): [number, number] => [
  Math.round(20 + (p.x ?? 0.5) * 280),
  Math.round(50 + (p.y ?? 0.5) * 360),
];

/** Slot order the site uses: goalkeeper, then from the back line forward, left to right. */
function slotOrder(starters: PesLineupPlayer[]): PesLineupPlayer[] {
  const gk = starters.find((p) => p.position === "GO")
    ?? [...starters].sort((a, b) => (b.y ?? 0) - (a.y ?? 0))[0];
  const rest = starters.filter((p) => p !== gk);
  // Deepest first; players within a few hundredths of the line's first one
  // in depth stand on that line, read left to right.
  rest.sort((a, b) => (b.y ?? 0) - (a.y ?? 0));
  const lines: PesLineupPlayer[][] = [];
  for (const p of rest) {
    const line = lines[lines.length - 1];
    if (line && Math.abs((line[0].y ?? 0) - (p.y ?? 0)) <= 0.05) line.push(p);
    else lines.push([p]);
  }
  return [gk, ...lines.flatMap((line) => line.sort((a, b) => (a.x ?? 0) - (b.x ?? 0)))];
}

function groupsOf(formation: string, ordered: PesLineupPlayer[]): FormationGroups {
  const nums = formation.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length >= 2 && nums.reduce((a, b) => a + b, 0) === 10) {
    return { def: nums[0], ata: nums[nums.length - 1], mid: nums.slice(1, -1).reduce((a, b) => a + b, 0) };
  }
  const field = ordered.slice(1);
  const def = field.filter((p) => (p.y ?? 0) >= 0.7).length;
  const ata = field.filter((p) => (p.y ?? 1) <= 0.35).length;
  return { def, ata, mid: field.length - def - ata };
}

/** Whether a match carries a full eleven with positions, tied to the squad. */
export function pesElevenOf(
  lineups: PesLineups | undefined | null,
  squad: { id: number; name: string }[] = [],
): PesLineupPlayer[] | null {
  if (!lineups?.mySide) return null;
  const read = lineups[lineups.mySide].starters;
  if (read.length !== 11) return null;
  if (!read.every((p) => typeof p.x === "number" && typeof p.y === "number")) return null;
  // A starter the server could not tie to the squad (two look-alike names)
  // is tied here when exactly one squad member has that very name.
  const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim();
  const used = new Set(read.map((p) => p.playerId).filter((id): id is number => id != null));
  const starters = read.map((p) => {
    if (p.playerId != null) return p;
    const same = squad.filter((s) => !used.has(s.id) && fold(s.name) === fold(p.name));
    if (same.length !== 1) return p;
    used.add(same[0].id);
    return { ...p, playerId: same[0].id };
  });
  if (!starters.every((p) => p.playerId != null)) return null;
  return starters;
}

/** Same shape: every position within a few units of the other's. */
function sameShape(a: [number, number][], b: [number, number][]): boolean {
  return a.length === b.length && a.every(([x, y], i) => Math.abs(x - b[i][0]) <= 14 && Math.abs(y - b[i][1]) <= 14);
}

/**
 * The formation for this match, saved once per shape in the career's custom
 * formations ("PES 4-2-1-3"), and the starters in its slot order. Reused when
 * the same shape comes back, so ten matches in one system make one entry.
 * Null when the match has no full eleven with positions.
 */
export function pesFormationFor(
  careerId: string, lineups: PesLineups | undefined | null,
  squad: { id: number; name: string }[] = [],
): { formation: FormationKey; starterIds: number[] } | null {
  const eleven = pesElevenOf(lineups, squad);
  if (!eleven || !careerId) return null;
  const ordered = slotOrder(eleven);
  const positions = ordered.map(toPitch);
  const starterIds = ordered.map((p) => p.playerId!);
  const pesName = lineups![lineups!.mySide!].formation.trim();

  const existing = getCustomFormations(careerId).find((cf) => cf.name.startsWith("PES") && sameShape(cf.positions, positions));
  if (existing) return { formation: customFormationKey(existing.id), starterIds };

  const taken = new Set(getCustomFormations(careerId).map((cf) => cf.name));
  const base = `PES ${pesName || "personalizada"}`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;
  // The sector counts come from the game's own formation, not a base one:
  // they are what pickBestEleven and the position labels go by.
  const saved = saveCustomFormation(careerId, { name, positions, base: "4-3-3", groups: groupsOf(pesName, ordered) });
  return { formation: customFormationKey(saved.id), starterIds };
}
