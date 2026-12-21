import type { SquadPlayer } from "@/lib/squadCache";
import { expandAliases } from "@/lib/playerAliases";

export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips what the game's own layout leaves behind when a name is too long for
 * its box. The clip lands mid-glyph and the reader sees the remnant as
 * punctuation — "DOUGLAS BACELAR" comes back as "DOUGLAS BA(" — which then
 * fails every comparison, because no real name contains a bracket.
 */
function stripClipArtifacts(s: string): string {
  return s
    .replace(/[([{<|\\/]+\s*$/u, "")   // a clipped glyph read as punctuation
    .replace(/[^\p{L}\p{N}\s'’-]+/gu, " ") // anything else that is not part of a name
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Scores a name that the screen cut short against a full one.
 *
 * Containment already catches a name clipped at the end of its last word
 * ("FABRÍC" inside "Fabrício Santana"). What it misses is a clip that lands
 * after a space, where the final token is a stump: "GALEGO EM" against
 * "Galego Emerson". Every token has to be a prefix of the candidate's token in
 * the same place, and the first one has to be long enough to mean something —
 * otherwise "A S" would match half the squad.
 */
function truncationScore(query: string, candidate: string): number {
  const q = tokens(stripClipArtifacts(query));
  const c = tokens(candidate);
  if (q.length === 0 || c.length === 0) return 0;
  if (q.length > c.length) return 0;
  if (q[0].length < 3) return 0;
  if (q.join("").length < 5) return 0;

  for (let i = 0; i < q.length; i++) {
    if (!c[i].startsWith(q[i])) return 0;
  }
  // Below an outright containment hit (0.9): this is a reading of a name the
  // screen did not finish showing, so it should lose to anything complete.
  return 0.88;
}

/**
 * A deliberately weak signal, scored below the matching threshold so it can
 * never decide anything — it exists only to put a name in front of the user.
 *
 * When a clip lands mid-word the reader sometimes gets the stump wrong, and
 * "GALEGO EN" never resolves to "Galego Emerson" by any honest comparison.
 * Without this the user is shown an unmatched slot and no suggestion at all,
 * and has to find the player themselves — while the app could see perfectly
 * well which one it probably is. Sharing a distinctive first name is enough
 * to be worth offering, and far too little to act on.
 */
function suggestionScore(query: string, candidate: string): number {
  const q = tokens(stripClipArtifacts(query));
  const c = tokens(candidate);
  if (q.length === 0 || c.length === 0) return 0;
  if (q[0].length < 4 || q[0] !== c[0]) return 0;
  return 0.55;
}

function tokens(s: string): string[] {
  return normalizeName(s).split(" ").filter(Boolean);
}

function score(query: string, candidate: string): number {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  // Containment shortcut: only when the shorter side is meaningful (≥ 4 chars)
  // to avoid "Ed" matching "Ederson" with a high score.
  const shorter = q.length <= c.length ? q : c;
  if (shorter.length >= 4 && (c.includes(q) || q.includes(c))) return 0.9;

  const qt = tokens(query);
  const ct = tokens(candidate);
  if (qt.length === 0 || ct.length === 0) return 0;

  const qLast = qt[qt.length - 1];
  const cLast = ct[ct.length - 1];

  let s = 0;
  if (qLast === cLast && qLast.length >= 3) {
    s = 0.75;
    const qFirst = qt[0]?.[0] ?? "";
    const cFirst = ct[0]?.[0] ?? "";
    if (qFirst && cFirst && qFirst === cFirst) s += 0.1;
    const cSet = new Set(ct);
    const overlap = qt.filter((t) => cSet.has(t)).length / qt.length;
    s += overlap * 0.1;
  }
  return s;
}

// Alias-aware score: when the query has known nicknames (e.g. "Savinho" → "Sávio"),
// take the best score across all variants so candidates spelled with the canonical
// name still match.
function aliasAwareScore(query: string, candidate: string): number {
  // The clipped form is tried alongside the raw one: an artifact at the end
  // ("DOUGLAS BA(") otherwise defeats containment, which is the comparison
  // most likely to succeed.
  const cleaned = stripClipArtifacts(query);
  let best = Math.max(
    score(query, candidate),
    cleaned !== query ? score(cleaned, candidate) : 0,
    truncationScore(query, candidate),
    suggestionScore(query, candidate),
  );

  const variants = expandAliases(query);
  // An alias group counts only when the name read IS one of its spellings, or
  // a clipped piece of one. A name that merely contains an alias ("Bruno
  // Praxedes" contains "bruno") is someone else: taking the group threw the
  // surname away and registered Bruno Praxedes as Bruno Henrique.
  const q = normalizeName(query);
  const ownGroup = variants.some((v) => normalizeName(v).includes(q));
  for (const v of ownGroup ? variants : []) {
    if (v === query) continue;
    const s = Math.max(score(v, candidate), truncationScore(v, candidate));
    if (s > best) best = s;
  }
  return best;
}

export interface SearchHit {
  id: number;
  name: string;
  photo: string;
  age: number;
  position: string;
  teamId: number;
}

interface MatchOpts {
  minScore?: number;
  minMargin?: number;
}

export function findBestPlayerMatch(
  name: string,
  pool: SquadPlayer[],
  opts: MatchOpts = {},
): { player: SquadPlayer; score: number } | null {
  const minScore = opts.minScore ?? 0.75;
  const minMargin = opts.minMargin ?? 0.15;
  if (!name?.trim() || pool.length === 0) return null;
  const scored = pool
    .map((p) => ({ player: p, score: aliasAwareScore(name, p.name) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < minScore) return null;
  const second = scored[1]?.score ?? 0;
  if (second >= minScore && best.score - second < minMargin) return null;
  return best;
}

export function findBestSearchHit(
  name: string,
  hits: SearchHit[],
  opts: MatchOpts = {},
): SearchHit | null {
  const minScore = opts.minScore ?? 0.75;
  const minMargin = opts.minMargin ?? 0.15;
  if (!name?.trim() || hits.length === 0) return null;
  const scored = hits
    .map((h) => ({ hit: h, score: aliasAwareScore(name, h.name) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < minScore) return null;
  const second = scored[1]?.score ?? 0;
  if (second >= minScore && best.score - second < minMargin) return null;
  return best.hit;
}

// ── Lineup resolution ────────────────────────────────────────────────────────

export type LineupOutcome = "matched" | "ambiguous" | "unmatched";

export interface ResolvedSlot {
  /** The name exactly as the screen showed it, artifacts and all. */
  readName: string;
  outcome: LineupOutcome;
  /** Set only when the outcome is "matched". */
  player?: SquadPlayer;
  score?: number;
  /** Plausible alternatives, best first — what the picker offers the user. */
  candidates: { player: SquadPlayer; score: number }[];
}

export interface ResolvedLineup {
  slots: ResolvedSlot[];
  /** True when every slot resolved on its own and nothing needs a decision. */
  clean: boolean;
}

/**
 * Resolves a captured lineup against the squad.
 *
 * The three outcomes exist because they need three different answers, and
 * collapsing them is how bad data gets in:
 *
 *  - matched    — one candidate clearly ahead. Filled in, no questions.
 *  - ambiguous  — two candidates too close to separate. The screen genuinely
 *                 does not say which, so the app must not decide: picking the
 *                 higher score here would register someone else's match.
 *  - unmatched  — nothing close. Usually a player the squad has never heard
 *                 of: a signing made in-game but not yet added here, a youth
 *                 promotion, or a name the reader got wrong.
 *
 * Nothing is dropped and nothing is invented. An unresolved slot stays in the
 * draft carrying the name as read, so the user sees what the screen said and
 * decides; an empty slot is a fact, a guessed one is a fabrication.
 *
 * A player already used by an earlier slot is not offered again — the same
 * footballer cannot occupy two places in one eleven, and allowing it turns one
 * misread into two wrong slots.
 */
export function resolveLineup(
  readNames: string[],
  pool: SquadPlayer[],
  opts: MatchOpts = {},
): ResolvedLineup {
  const minScore = opts.minScore ?? 0.75;
  const minMargin = opts.minMargin ?? 0.15;
  const taken = new Set<number>();
  const slots: ResolvedSlot[] = [];

  for (const readName of readNames) {
    const scored = pool
      .filter((p) => !taken.has(p.id))
      .map((p) => ({ player: p, score: aliasAwareScore(readName, p.name) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score);

    // Only ever offer alternatives that are actually plausible; a list of
    // near-zero scores is noise the user has to read past.
    const candidates = scored.filter((s) => s.score >= 0.5).slice(0, 5);
    const best = scored[0];
    const second = scored[1]?.score ?? 0;

    if (!best || best.score < minScore) {
      slots.push({ readName, outcome: "unmatched", candidates });
      continue;
    }
    if (second >= minScore && best.score - second < minMargin) {
      slots.push({ readName, outcome: "ambiguous", candidates });
      continue;
    }

    taken.add(best.player.id);
    slots.push({ readName, outcome: "matched", player: best.player, score: best.score, candidates });
  }

  return { slots, clean: slots.every((s) => s.outcome === "matched") };
}
