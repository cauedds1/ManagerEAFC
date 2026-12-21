import { expandAliases } from "../data/playerAliases";

/**
 * Matching a name read off the screen to a player in the squad.
 *
 * The capture client reads NAMES. A match in this product holds player ids, so
 * something has to bridge them, and it has to happen here: the client cannot,
 * because the squad lives in the database, and doing it in the browser would
 * mean the user opening the app before a captured match counted — which is the
 * opposite of what the client is for.
 *
 * ── On being a second copy ──
 *
 * The web app has the same matcher, in playerNameMatch.ts. Two copies of a
 * fuzzy matcher is how two halves of one product start disagreeing about who a
 * footballer is — the browser fills a slot and the server leaves it empty, and
 * neither is obviously wrong.
 *
 * It is a copy anyway because the frontend consumes no workspace packages, and
 * restructuring its build to share this is a bigger, riskier change than the
 * feature it would serve. So the drift is guarded instead: the test suite runs
 * BOTH implementations over the same names and asserts they agree, so a change
 * to either one that moves a result fails the build rather than quietly
 * registering the wrong player.
 */

export interface SquadMember {
  id: number;
  name: string;
  position?: string;
  positionPtBr?: string;
  /** Picture, when the squad has one: shown on the PES line-up pitch. */
  photo?: string;
}

export function normalizeName(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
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
  return (s || "")
    .replace(/[([{<|\\/]+\s*$/u, "")
    .replace(/[^\p{L}\p{N}\s'’-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normalizeName(s).split(" ").filter(Boolean);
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
 */
function suggestionScore(query: string, candidate: string): number {
  const q = tokens(stripClipArtifacts(query));
  const c = tokens(candidate);
  if (q.length === 0 || c.length === 0) return 0;
  if (q[0].length < 4 || q[0] !== c[0]) return 0;
  return 0.55;
}

function score(query: string, candidate: string): number {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  // Containment shortcut: only when the shorter side is meaningful (>= 4 chars)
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

/**
 * Alias-aware score: when the query has known nicknames ("Savinho" → "Sávio"),
 * take the best across all variants so candidates spelled with the canonical
 * name still match.
 */
function aliasAwareScore(query: string, candidate: string): number {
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

export type MatchOutcome = "matched" | "ambiguous" | "unmatched";

export interface ResolvedSlot {
  /** The name exactly as the screen showed it, artifacts and all. */
  readName: string;
  outcome: MatchOutcome;
  /** Set only when the outcome is "matched". */
  player?: SquadMember;
  score?: number;
  /** Plausible alternatives, best first. */
  candidates: { player: SquadMember; score: number }[];
}

export interface ResolvedNames {
  slots: ResolvedSlot[];
  /** True when every name resolved on its own and nothing needs a decision. */
  clean: boolean;
}

export interface MatchOpts {
  minScore?: number;
  minMargin?: number;
}

/**
 * Resolves a list of captured names against the squad.
 *
 * The three outcomes exist because they need three different answers, and
 * collapsing them is how bad data gets in:
 *
 *  - matched    — one candidate clearly ahead. Filled in, no questions.
 *  - ambiguous  — two candidates too close to separate. The screen genuinely
 *                 does not say which, so nothing is decided: picking the higher
 *                 score here would register someone else's match.
 *  - unmatched  — nothing close. Usually a player the squad has never heard of:
 *                 a signing made in-game but not added here, a youth promotion,
 *                 or a name the reader got wrong.
 *
 * Nothing is dropped and nothing is invented. An unresolved name comes back as
 * it was read, so the caller can report it; an empty slot is a fact, a guessed
 * one is a fabrication.
 *
 * A player already taken by an earlier name is not offered again — the same
 * footballer cannot occupy two places in one eleven, and allowing it turns one
 * misread into two wrong slots.
 */
export function resolveNames(
  readNames: string[],
  pool: SquadMember[],
  opts: MatchOpts = {},
): ResolvedNames {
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

    const candidates = scored.filter((s) => s.score >= 0.5).slice(0, 5);
    const best = scored[0];
    const second = scored[1]?.score ?? 0;

    if (!best || best.score < minScore) {
      slots.push({ readName, outcome: "unmatched", candidates });
      continue;
    }
    // A name that is exactly one squad member's whole name is that member,
    // however close the others come ("Kauan" is not "Alves Kauan", and
    // "Bruno Gomes" is not "Bruno Henrique").
    const exact = scored.filter((s) => normalizeName(s.player.name) === normalizeName(readName));
    if (exact.length === 1 && exact[0] === best) {
      taken.add(best.player.id);
      slots.push({ readName, outcome: "matched", player: best.player, score: best.score, candidates });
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

/** The ids that resolved, in the order the names arrived. */
export function matchedIds(resolved: ResolvedNames): number[] {
  return resolved.slots
    .filter((s) => s.outcome === "matched" && s.player)
    .map((s) => s.player!.id);
}

/** The names that did not, so the caller can say so instead of staying quiet. */
export function unresolvedNames(resolved: ResolvedNames): string[] {
  return resolved.slots.filter((s) => s.outcome !== "matched").map((s) => s.readName);
}
