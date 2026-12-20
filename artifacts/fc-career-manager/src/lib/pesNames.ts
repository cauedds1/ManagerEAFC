/**
 * How alike two player names look, 0 to 1 — the same measure the server uses
 * to complete cut names (api-server/src/lib/pesLineups.ts, nameLikeness):
 * letter pairs in common, or the share of the start they have in common,
 * against the whole name and each of its words.
 */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

export function nameLikeness(a: string, b: string): number {
  const fa = fold(a);
  if (!fa) return 0;
  const words = [b, ...b.trim().split(/\s+/)].map(fold).filter((w) => w.length >= 3);
  let best = 0;
  for (const w of words) {
    if (w === fa) return 1;
    const x = bigrams(fa), y = bigrams(w);
    const pool = [...y];
    let common = 0;
    for (const g of x) { const i = pool.indexOf(g); if (i >= 0) { pool.splice(i, 1); common++; } }
    const dice = x.length + y.length ? (2 * common) / (x.length + y.length) : 0;
    let p = 0;
    while (p < fa.length && p < w.length && fa[p] === w[p]) p++;
    best = Math.max(best, dice, p / Math.max(fa.length, w.length));
  }
  return best;
}

/**
 * Ties the user's PES eleven to the match's real starters. A line-up read
 * before the server learned to complete misread names ("Rene" for Ronaldo)
 * left starters with no squad id; the match itself knows who started. Those
 * left over on each side are paired by how alike their names look — all of
 * them when the counts agree, only close ones otherwise. Returns, per starter
 * index, the squad id to use.
 */
export function tieToStarters(
  starters: { name: string; playerId?: number; line?: string }[],
  matchStarterIds: number[],
  nameOf: (id: number) => string | undefined,
  lineOfId: (id: number) => string | undefined = () => undefined,
): (number | undefined)[] {
  const ids: (number | undefined)[] = starters.map((p) => (p.playerId != null && matchStarterIds.includes(p.playerId) ? p.playerId : undefined));
  const free = matchStarterIds.filter((id) => !ids.includes(id) && nameOf(id));
  const pending = starters.map((_, i) => i).filter((i) => ids[i] == null);
  const all = pending.length === free.length;
  const pairs: { i: number; id: number; s: number }[] = [];
  for (const i of pending) for (const id of free) {
    // Same line on the pitch (an attacker for an attacker) counts for a lot
    // when the name alone is a stub.
    const same = starters[i].line != null && starters[i].line === lineOfId(id) ? 0.4 : 0;
    // "A. Bernabéi" — a stub that starts with the squad name's initial.
    const initial = nameOf(id)!.match(/^([A-Za-zÀ-ÿ])\.\s/)?.[1];
    const ini = initial && fold(starters[i].name)[0] === fold(initial) ? 0.15 : 0;
    pairs.push({ i, id, s: nameLikeness(starters[i].name, nameOf(id)!) + same + ini });
  }
  pairs.sort((a, b) => b.s - a.s);
  const used = new Set<number>();
  for (const { i, id, s } of pairs) {
    if (ids[i] != null || used.has(id)) continue;
    if (!all && s < 0.6) continue;
    ids[i] = id; used.add(id);
  }
  return ids;
}
