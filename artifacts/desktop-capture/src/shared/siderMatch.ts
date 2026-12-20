import type { MatchDraft } from "./capture";

/**
 * The match as the game itself reported it, live, through the FC Career Hub
 * Sider module (modules\FCCareerHub\partida_atual.json in the PES folder).
 *
 * What it knows exactly and the screens do not: who played (the game's own
 * team numbers), the competition, the venue, the score as it happened and the
 * clock and side of every goal, and when the match ended. What it does NOT
 * know: names — who scored, who assisted, who came on. Those come from the
 * screens; this checks them.
 */
export interface SiderGoal {
  side: "home" | "away";
  /** Match clock when the score changed: whole minutes and seconds. */
  clockMinute: number;
  clockSecond: number;
  period: number;
}

export interface SiderMatch {
  id: string;
  state: "preparando" | "em_jogo" | "fim";
  startedAt: number;
  updatedAt: number;
  homeTeamId: number | null;
  awayTeamId: number | null;
  tournamentId: number | null;
  stadium: string;
  homeScore: number;
  awayScore: number;
  period: number;
  goals: SiderGoal[];
}

const n = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : null);

/** The module's file, checked field by field; null for anything that is not one. */
export function parseSiderMatch(text: string): SiderMatch | null {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (!raw || raw.versao !== 1 || typeof raw.id !== "string") return null;
  const state = raw.estado === "em_jogo" || raw.estado === "fim" ? raw.estado : "preparando";
  const score = Array.isArray(raw.placar) ? raw.placar : [];
  const goals: SiderGoal[] = [];
  for (const g of Array.isArray(raw.gols) ? raw.gols : []) {
    const o = g as Record<string, unknown>;
    const m = n(o.minuto);
    if (m == null || (o.lado !== "mandante" && o.lado !== "visitante")) continue;
    goals.push({ side: o.lado === "mandante" ? "home" : "away", clockMinute: m, clockSecond: n(o.segundo) ?? 0, period: n(o.periodo) ?? 0 });
  }
  return {
    id: raw.id,
    state,
    startedAt: n(raw.inicio) ?? 0,
    updatedAt: n(raw.atualizado) ?? 0,
    homeTeamId: n(raw.mandante),
    awayTeamId: n(raw.visitante),
    tournamentId: n(raw.torneio),
    stadium: typeof raw.estadio === "string" ? raw.estadio : "",
    homeScore: n(score[0]) ?? 0,
    awayScore: n(score[1]) ?? 0,
    period: n(raw.periodo) ?? 0,
    goals,
  };
}

/**
 * The minute PES prints on its timeline for a goal at this clock.
 *
 * The timeline shows the minute being played, so 6:26 is 7' and 26:52 is 27'.
 * The module looks at the clock a few frames after the ball goes in, so a
 * goal at exactly 85:00 is seen at 85:00 or 85:01 — two seconds of slack keep
 * it at 85'. Stoppage time is printed from the end of the half: 50:01 in the
 * first half is 45+5'. Checked against a real match (Caxias 1 x 6 Inter):
 * every one of its seven goals comes out as the game printed it.
 */
export function timelineMinute(g: SiderGoal): string {
  const total = g.clockMinute * 60 + g.clockSecond;
  const minute = Math.floor(Math.max(0, total - 2) / 60) + 1;
  if (g.period === 1 && minute > 45) return `45+${minute - 45}`;
  if (g.period === 2 && minute > 90) return `90+${minute - 90}`;
  if (g.period === 3 && minute > 105) return `105+${minute - 105}`;
  if (g.period === 4 && minute > 120) return `120+${minute - 120}`;
  return String(minute);
}

/** Which side the user's club played, once known. */
export type MySide = "home" | "away";

/**
 * Which side is the user's, from the game's team number the career was
 * linked to — or, the first time, from the side the screens put the club on.
 */
export function mySideOf(sm: SiderMatch, linkedTeamId: number | null, draft: MatchDraft): MySide | null {
  if (linkedTeamId != null) {
    if (sm.homeTeamId === linkedTeamId) return "home";
    if (sm.awayTeamId === linkedTeamId) return "away";
  }
  if (draft.location === "casa") return "home";
  if (draft.location === "fora") return "away";
  return null;
}

/** The game's team number to remember for the career, once the side is known. */
export function teamIdToLink(sm: SiderMatch, side: MySide): number | null {
  return side === "home" ? sm.homeTeamId : sm.awayTeamId;
}

/**
 * The score as the game kept it, which outranks anything read off a screen:
 * it was counted as it happened. Applied only once the side is known.
 */
export function applySider(draft: MatchDraft, sm: SiderMatch, side: MySide | null): MatchDraft {
  if (!side) return draft;
  const mine = side === "home" ? sm.homeScore : sm.awayScore;
  const theirs = side === "home" ? sm.awayScore : sm.homeScore;
  return {
    ...draft,
    location: draft.location ?? (side === "home" ? "casa" : "fora"),
    myScore: mine,
    opponentScore: theirs,
  };
}

function fold(minute: string): string {
  return minute.replace(/[’'\s]/g, "");
}

/** Minutes in a but not in b, counted (two goals at 62' need two at 62'). */
function missingFrom(a: string[], b: string[]): string[] {
  const left = [...b];
  const out: string[] = [];
  for (const m of a) {
    const i = left.indexOf(m);
    if (i >= 0) left.splice(i, 1);
    else out.push(m);
  }
  return out;
}

/**
 * Where the timeline read off the screens and the game's own record disagree.
 *
 * Silent while the match is still on, or before any timeline was read: a
 * half-read timeline is not wrong, only unfinished — the missing-screens list
 * says that already.
 */
export function siderWarnings(draft: MatchDraft, sm: SiderMatch | null, side: MySide | null): string[] {
  if (!sm || !side || sm.state !== "fim") return [];
  const read = draft.goals.length + draft.opponentGoals.length;
  if (read === 0) return [];
  const mineSide = side;
  const game = (s: MySide) => sm.goals.filter((g) => g.side === s).map(timelineMinute);
  const other: MySide = mineSide === "home" ? "away" : "home";
  const out: string[] = [];
  const check = (label: string, gameMinutes: string[], screenMinutes: string[]) => {
    const notRead = missingFrom(gameMinutes, screenMinutes);
    const extra = missingFrom(screenMinutes, gameMinutes);
    if (notRead.length) out.push(`${label}: o jogo registrou gol aos ${notRead.map((m) => m + "'").join(", ")} que não está na linha do tempo lida — falta um print dos eventos?`);
    if (extra.length) out.push(`${label}: a linha do tempo lida tem gol aos ${extra.map((m) => m + "'").join(", ")} que o jogo não registrou — confira.`);
  };
  check("Seus gols", game(mineSide), draft.goals.map((g) => fold(g.minute)));
  check("Gols do adversário", game(other), draft.opponentGoals.map((g) => fold(g.minute)));
  return out;
}
