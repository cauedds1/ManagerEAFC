import { resolveNames } from "./squadMatch";
/**
 * Both line-ups of a PES match, from the "Plano de jogo" screen, with the names
 * the pitch cuts short completed from the full-time ratings list (and, for the
 * user's own side, from the squad).
 */

export interface PesLineupPlayer {
  name: string;
  position: string;
  overall: number | null;
  /** On the pitch only: 0–1 from the left, 0–1 from the end the team attacks. */
  x?: number;
  y?: number;
  captain?: boolean;
  number?: number;
  rating?: number;
  /** The squad player, for the user's own side, once the name is known. */
  playerId?: number;
  /** The player's picture, from the squad in the database, when the name matched one. */
  photo?: string;
}

export interface PesLineupSide {
  team: string;
  coach: string;
  formation: string;
  starters: PesLineupPlayer[];
  bench: PesLineupPlayer[];
}

export interface PesGamePlan { home: PesLineupSide; away: PesLineupSide }

export interface RatingsRow { number: number | null; name: string; rating: number }

export interface PesRatingsList {
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  mvp: string;
  home: RatingsRow[];
  away: RatingsRow[];
}

export const PES_POSITIONS = ["GO", "ZC", "LE", "LD", "VOL", "MLG", "MLE", "MLD", "MAT", "PTE", "PTD", "SA", "CA"];

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const int = (v: unknown, lo: number, hi: number): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return v != null && v !== "" && isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};
const frac = (v: unknown): number | undefined => {
  const n = Number(v);
  return v != null && isFinite(n) ? Math.min(1, Math.max(0, n)) : undefined;
};

function cleanPlayer(raw: unknown, onPitch: boolean): PesLineupPlayer | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = str(o.name);
  const position = str(o.position).toUpperCase();
  if (!name) return null;
  const p: PesLineupPlayer = { name, position: PES_POSITIONS.includes(position) ? position : position.slice(0, 4), overall: int(o.overall, 30, 99) };
  if (onPitch) {
    p.x = frac(o.x);
    p.y = frac(o.y);
    if (o.captain === true) p.captain = true;
  }
  return p;
}

function cleanSide(raw: unknown): PesLineupSide | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const starters = (Array.isArray(o.starters) ? o.starters : []).map((p) => cleanPlayer(p, true)).filter((p): p is PesLineupPlayer => !!p).slice(0, 11);
  const bench = (Array.isArray(o.bench) ? o.bench : []).map((p) => cleanPlayer(p, false)).filter((p): p is PesLineupPlayer => !!p).slice(0, 15);
  if (starters.length < 7) return null;
  const formation = str(o.formation).replace(/[^\d-]/g, "");
  return { team: str(o.team), coach: str(o.coach), formation: /^\d(-\d){2,4}$/.test(formation) ? formation : "", starters, bench };
}

export function cleanGamePlan(raw: Record<string, unknown>): PesGamePlan | null {
  const home = cleanSide(raw.home);
  const away = cleanSide(raw.away);
  return home && away ? { home, away } : null;
}

function cleanRows(raw: unknown): RatingsRow[] {
  const out: RatingsRow[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const name = str(o.name);
    const rating = Number(typeof o.rating === "string" ? o.rating.replace(",", ".") : o.rating);
    if (!name || !isFinite(rating) || rating < 0 || rating > 10) continue;
    out.push({ number: int(o.number, 1, 99), name, rating: Math.round(rating * 10) / 10 });
    if (out.length >= 20) break;
  }
  return out;
}

export function cleanRatingsList(raw: Record<string, unknown>): PesRatingsList | null {
  const home = cleanRows(raw.home);
  const away = cleanRows(raw.away);
  if (home.length + away.length === 0) return null;
  return {
    homeTeam: str(raw.homeTeam), awayTeam: str(raw.awayTeam),
    homeScore: int(raw.homeScore, 0, 99), awayScore: int(raw.awayScore, 0, 99),
    mvp: str(raw.mvp), home, away,
  };
}

// ── Completing names ─────────────────────────────────────────────────────────

/** Letters only, no accents, lower case: "Félix Torres" → "felixtorres". */
export function foldName(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * What is left of a name the pitch cut short: the letters before the cut.
 * "Guillerm" → "guillerm", "Gabriel I" (a bar read as I) → "gabriel",
 * "Sergio R" → "sergior".
 */
function visiblePrefix(name: string): string {
  const parts = name.trim().split(/\s+/);
  // A last part of one capital "I", "l" or "|" is usually the edge of a badge, not a letter.
  if (parts.length > 1 && /^[Il|]$/.test(parts[parts.length - 1])) parts.pop();
  return foldName(parts.join(" "));
}

/**
 * The full name a cut name stands for, among the candidates: the only one that
 * starts with what is visible (on the whole name, or on its last word, for
 * the players known by a surname). Nothing when none or more than one fit —
 * a wrong name is worse than a short one.
 */
export function completeName(cut: string, candidates: string[]): string | null {
  const prefix = visiblePrefix(cut);
  if (prefix.length < 3) return null;
  const exact = candidates.filter((c) => foldName(c) === prefix);
  if (exact.length === 1) return exact[0];
  const fits = candidates.filter((c) => {
    const f = foldName(c);
    if (f.startsWith(prefix)) return true;
    const words = c.trim().split(/\s+/);
    return words.length > 1 && foldName(words.slice(1).join(" ")).startsWith(prefix);
  });
  return fits.length === 1 ? fits[0] : null;
}

/**
 * The full names, the shirt numbers and the ratings onto one side's line-up.
 * Each candidate is used once: two cut names can never become the same player.
 */
export function completeSide(side: PesLineupSide, rows: RatingsRow[], squad: string[] = []): PesLineupSide {
  const left = [...rows];
  const fill = (p: PesLineupPlayer): PesLineupPlayer => {
    const full = completeName(p.name, left.map((r) => r.name));
    if (full) {
      const i = left.findIndex((r) => r.name === full);
      const row = left.splice(i, 1)[0];
      return { ...p, name: row.name, number: row.number ?? undefined, rating: row.rating };
    }
    const fromSquad = squad.length ? completeName(p.name, squad) : null;
    return fromSquad ? { ...p, name: fromSquad } : p;
  };
  return { ...side, starters: side.starters.map(fill), bench: side.bench.map(fill) };
}

function sameTeam(a: string, b: string): boolean {
  const fa = foldName(a), fb = foldName(b);
  return !!fa && !!fb && (fa.includes(fb) || fb.includes(fa));
}

/**
 * Both sides completed. The ratings list belongs to the same match only when
 * its club names agree with the plan's: a ratings screen from another match
 * would hand out the wrong names.
 */
export function completeGamePlan(plan: PesGamePlan, ratings: PesRatingsList | null, mySquad: string[], mySide: "home" | "away" | null, theirSquad: string[] = []): PesGamePlan {
  let home: RatingsRow[] = [], away: RatingsRow[] = [];
  if (ratings) {
    if (sameTeam(plan.home.team, ratings.homeTeam) && sameTeam(plan.away.team, ratings.awayTeam)) {
      home = ratings.home; away = ratings.away;
    } else if (sameTeam(plan.home.team, ratings.awayTeam) && sameTeam(plan.away.team, ratings.homeTeam)) {
      home = ratings.away; away = ratings.home;
    }
  }
  return {
    home: completeSide(plan.home, home, mySide === "home" ? mySquad : mySide === "away" ? theirSquad : []),
    away: completeSide(plan.away, away, mySide === "away" ? mySquad : mySide === "home" ? theirSquad : []),
  };
}

/**
 * The opponent of a PES match, found in the database by the name the game
 * printed ("NOVO HAMBURGO"), and its squad — for the players' pictures.
 *
 * Only a name that settles it is used: the same name exactly, or the one club
 * whose name contains it (or is contained in it). "Internacional" against
 * both "Internacional" and "Internacional de Limeira" picks the exact one; two
 * partial fits pick none. No club, no pictures, and nothing else changes.
 */
export function pickClub(teamName: string, clubs: { id: number; name: string }[], excludeId = 0): number | null {
  const key = foldName(teamName);
  if (key.length < 3) return null;
  const pool = clubs.filter((c) => c.id !== excludeId);
  const exact = pool.filter((c) => foldName(c.name) === key);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;
  const partial = pool.filter((c) => {
    const f = foldName(c.name);
    return f.length >= 3 && (f.includes(key) || key.includes(f));
  });
  return partial.length === 1 ? partial[0].id : null;
}

// ── Pictures from anywhere in the database ───────────────────────────────────

/**
 * Whether a name looks whole rather than cut by the game's badge: its last word
 * has at least four letters. "Kelvin Pinheiro", "Vitinho" pass; "Kelvin P",
 * "Filipe Sa" do not. Only a whole name is looked up outside the club — a stub
 * would fit too many people.
 */
export function looksFull(name: string): boolean {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  return foldName(words[words.length - 1]).length >= 4;
}

/** The word a database search starts from: the surname, folded ("Maripán" → "maripan"). */
export function searchKey(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.length ? foldName(words[words.length - 1]) : "";
}

/**
 * The one player in the whole database a full name stands for, or nobody.
 *
 * In the Master League players change clubs, so a player may no longer be in
 * the club the game shows him at; his picture still is in the database, under
 * the club he really plays for. Outside the club the bar is higher: the name
 * must match strongly (the same name, or the same surname with the same
 * initial — "Kelvin Pinheiro" and "K. Pinheiro"), and NO other player in the
 * database may fit it as well. Two "Vitinho"s, two "Juninho"s: no picture rather
 * than the wrong face.
 */
export function pickGlobal<T extends { id: number; name: string }>(name: string, pool: T[]): T | null {
  if (!looksFull(name)) return null;
  const unique = new Map<number, T>();
  for (const p of pool) if (!unique.has(p.id)) unique.set(p.id, p);
  const scored = resolveNames([name], [...unique.values()], { minScore: 0.85, minMargin: 1 }).slots[0];
  if (scored.outcome !== "matched" || !scored.player) return null;
  // A rival is someone the name fits just as well: same name, or same surname
  // and initial. "L. Pinheiro" is no rival to "Kelvin Pinheiro".
  const rivals = scored.candidates.filter((c) => c.player.id !== scored.player!.id && c.score >= 0.85);
  return rivals.length === 0 ? (unique.get(scored.player.id) ?? null) : null;
}
