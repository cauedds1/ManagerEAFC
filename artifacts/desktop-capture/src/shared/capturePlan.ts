import type { CaptureAction, MatchDraft, CapturedPlayer } from "./capture";

/**
 * What to do with a captured frame.
 *
 * Kept away from Electron on purpose. Everything here is a decision — which
 * reader a key should call, how large a grab should be, how a reader's answer
 * merges into the draft — and every one of those can be got wrong in a way that
 * only shows up as a wrong match weeks later. None of it needs a window, a
 * screen or a running game to check.
 */

/** Which game the user plays. The screens differ, so the readers differ. */
export type Game = "pes" | "eafc";

/**
 * The reader each key calls.
 *
 * The player screens are the reason this is not a constant. PES prints every
 * player's rating on one screen, so one capture reads the whole squad; EA FC
 * shows one player at a time and the key is pressed per player. Sending a PES
 * screen to the EA FC reader does not fail — it returns one plausible player
 * and silently loses ten.
 *
 * @returns null for an action that captures nothing.
 */
export function endpointFor(action: CaptureAction, game: Game): string | null {
  switch (action) {
    case "kickoff": return "/api/scan-kickoff";
    case "matchStats": return "/api/scan-match-stats";
    case "playerStats":
      return game === "pes" ? "/api/scan-pes-performance" : "/api/scan-player-match-stats";
    default: return null;
  }
}

/** Whether one press of this key can be repeated to add more to the draft. */
export function isRepeatable(action: CaptureAction, game: Game): boolean {
  // In PES the single performance screen holds everyone, so pressing again
  // re-reads the same screen rather than adding a player.
  return action === "playerStats" && game === "eafc";
}

// ── How big a grab should be ─────────────────────────────────────────────────

/**
 * The widest grab sent to a reader.
 *
 * Player names and table rows are small text, so resolution is what makes them
 * readable and downscaling is not a free saving. The cap exists only to bound
 * the request: the server accepts a 10MB body, and a 5K screen at full size
 * would push a JPEG past it.
 */
const MAX_WIDTH = 3840;

/**
 * The pixel size to ask the capturer for.
 *
 * Electron reports a display in logical points, so a 4K screen at 150% scaling
 * reports 2560×1440. Asking for that gives a grab at two thirds of the real
 * resolution — and the text a reader needs is exactly what gets lost. The
 * scale factor is what turns points back into pixels.
 */
export function captureSize(
  width: number, height: number, scaleFactor: number,
): { width: number; height: number } {
  const scale = scaleFactor > 0 ? scaleFactor : 1;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (w <= MAX_WIDTH) return { width: w, height: h };
  // Capped on the long edge, aspect kept: a squashed grab reads worse than a
  // smaller one.
  return { width: MAX_WIDTH, height: Math.max(1, Math.round((h * MAX_WIDTH) / w)) };
}

// ── Merging a reader's answer into the draft ─────────────────────────────────

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | null => {
  if (typeof v !== "number" || !isFinite(v)) return null;
  return v;
};

export interface KickoffRead {
  competition?: unknown;
  stage?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  location?: unknown;
  opponent?: unknown;
  lineup?: unknown;
}

/**
 * Fills the fixture in.
 *
 * A second kick-off read replaces the first rather than merging: pressing the
 * key again means the user is looking at a team sheet, and if it is a different
 * match the old competition and opponent must not survive. What is kept is
 * everything a kick-off screen cannot know — the score, the players, the
 * pictures — because those come from later screens of the same match.
 */
export function applyKickoff(draft: MatchDraft, read: KickoffRead): MatchDraft {
  const lineup = Array.isArray(read.lineup)
    ? read.lineup
      .map((p) => {
        if (typeof p === "string") return { name: p.trim() };
        const o = p as { name?: unknown; isGk?: unknown; isCaptain?: unknown };
        return { name: str(o?.name), isGk: o?.isGk === true, isCaptain: o?.isCaptain === true };
      })
      .filter((p) => p.name.length > 0)
    : [];

  const location = read.location === "casa" || read.location === "fora" ? read.location : null;

  return {
    ...draft,
    competition: str(read.competition),
    stage: str(read.stage),
    homeTeam: str(read.homeTeam),
    awayTeam: str(read.awayTeam),
    opponent: str(read.opponent),
    location,
    lineup,
    // Said out loud rather than guessed. The reader returns null when it could
    // not tell which crest is the user's, and a coin toss here puts the match
    // in the wrong column of the season.
    warnings: location == null
      ? addWarning(draft.warnings, "Não deu para saber se o jogo é em casa ou fora — confirme antes de registrar.")
      : draft.warnings.filter((w) => !w.startsWith("Não deu para saber se o jogo")),
  };
}

export interface MatchStatsRead {
  stats?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  homeScore?: unknown;
  awayScore?: unknown;
}

/** Which side of the screen is the user's club. */
export type Side = "home" | "away";

function fold(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Works out which column belongs to the user.
 *
 * The reader returns the screen as it is laid out — home on the left, away on
 * the right — and says nothing about whose it is. Getting this wrong does not
 * fail: it records the opponent's possession, shots and score as the user's,
 * which looks entirely plausible in the season summary.
 *
 * The kick-off screen already settled it, so that answer is preferred. Falling
 * back to the club's name covers a full-time screen captured on its own.
 *
 * @returns null when neither says. Nothing is recorded in that case.
 */
export function resolveSide(
  location: string | null,
  clubName: string,
  homeTeam: string,
  awayTeam: string,
): Side | null {
  if (location === "casa") return "home";
  if (location === "fora") return "away";

  const club = fold(clubName);
  if (!club) return null;
  const home = fold(homeTeam);
  const away = fold(awayTeam);

  const hits = (a: string, b: string) =>
    a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));

  const isHome = hits(home, club);
  const isAway = hits(away, club);
  // Both sides matching means the comparison told us nothing — two clubs with
  // a shared word in their names, which is common.
  if (isHome && !isAway) return "home";
  if (isAway && !isHome) return "away";
  return null;
}

/** Reader key -> the pair of fields a match record keeps. */
const STAT_FIELDS: { read: string; mine: string; theirs: string }[] = [
  { read: "Shots", mine: "myShots", theirs: "opponentShots" },
  { read: "ShotsOnTarget", mine: "myShotsOnTarget", theirs: "opponentShotsOnTarget" },
  { read: "PassAttempts", mine: "myPassAttempts", theirs: "opponentPassAttempts" },
  { read: "PassAccuracy", mine: "myPassAccuracy", theirs: "opponentPassAccuracy" },
  { read: "Duels", mine: "myDuels", theirs: "opponentDuels" },
  { read: "Corners", mine: "myCorners", theirs: "opponentCorners" },
  { read: "Fouls", mine: "myFouls", theirs: "opponentFouls" },
  { read: "Offsides", mine: "myOffsides", theirs: "opponentOffsides" },
];

/**
 * Fills in the score and the end-of-match numbers.
 *
 * The reader speaks in home and away; a match record speaks in mine and
 * theirs. Everything here is that translation, and it is skipped entirely when
 * the side could not be established — half a match with the right numbers is
 * recoverable, a full one with the columns swapped is not.
 */
export function applyMatchStats(draft: MatchDraft, read: MatchStatsRead, clubName = ""): MatchDraft {
  const side = resolveSide(draft.location, clubName, str(read.homeTeam), str(read.awayTeam));

  if (!side) {
    return {
      ...draft,
      warnings: addWarning(
        draft.warnings,
        "Não deu para saber qual time na tela é o seu — o placar e as estatísticas não foram gravados.",
      ),
    };
  }

  const mineFirst = side === "home";
  const raw = (read.stats && typeof read.stats === "object" ? read.stats : {}) as Record<string, unknown>;
  const pick = (key: string) => num(raw[`${mineFirst ? "home" : "away"}${key}`]);
  const other = (key: string) => num(raw[`${mineFirst ? "away" : "home"}${key}`]);

  const stats: Record<string, number> = { ...draft.matchStats };
  for (const { read: key, mine, theirs } of STAT_FIELDS) {
    const a = pick(key);
    const b = other(key);
    if (a != null) stats[mine] = a;
    if (b != null) stats[theirs] = b;
  }
  // Possession is one number in a match record — the user's share.
  const possession = pick("Possession");
  if (possession != null) stats.possessionPct = possession;

  const myScore = num(mineFirst ? read.homeScore : read.awayScore);
  const theirScore = num(mineFirst ? read.awayScore : read.homeScore);

  return {
    ...draft,
    myScore: myScore ?? draft.myScore,
    opponentScore: theirScore ?? draft.opponentScore,
    matchStats: stats,
    warnings: draft.warnings.filter((w) => !w.startsWith("Não deu para saber qual time")),
  };
}

export interface PlayersRead {
  players?: unknown;
}

/**
 * Adds the players a performance screen reported.
 *
 * Matched by name, so re-reading a screen updates those players instead of
 * listing them twice — which is what pressing the key again in EA FC, or
 * re-reading the same PES screen after a misread, actually means.
 */
export function applyPlayers(draft: MatchDraft, read: PlayersRead): MatchDraft {
  if (!Array.isArray(read.players)) return draft;

  const byName = new Map(draft.players.map((p) => [p.name.toLowerCase(), p]));

  for (const raw of read.players) {
    const o = raw as { name?: unknown; rating?: unknown; detectedTab?: unknown; fields?: unknown };
    const name = str(o?.name);
    if (!name) continue;

    const fields = Array.isArray(o?.fields)
      ? (o.fields as unknown[])
        .map((f) => {
          const fo = f as { key?: unknown; value?: unknown };
          const value = num(fo?.value);
          return value == null ? null : { key: str(fo?.key), value };
        })
        .filter((f): f is { key: string; value: number } => f != null && f.key.length > 0)
      : [];

    const existing = byName.get(name.toLowerCase());
    const merged: CapturedPlayer = {
      name,
      rating: num(o?.rating) ?? existing?.rating,
      detectedTab: str(o?.detectedTab) || existing?.detectedTab,
      // Later fields win, earlier ones survive: a second screen of the same
      // player usually carries a different tab's numbers.
      fields: mergeFields(existing?.fields ?? [], fields),
    };
    byName.set(name.toLowerCase(), merged);
  }

  return { ...draft, players: [...byName.values()] };
}

function mergeFields(
  before: { key: string; value: number }[],
  after: { key: string; value: number }[],
): { key: string; value: number }[] {
  const map = new Map(before.map((f) => [f.key, f]));
  for (const f of after) map.set(f.key, f);
  return [...map.values()];
}

/** Keeps one copy of each warning, in the order they first appeared. */
function addWarning(warnings: string[], message: string): string[] {
  return warnings.includes(message) ? warnings : [...warnings, message];
}

// ── Telling the user what is in the draft ────────────────────────────────────

/**
 * One line for the heads-up display.
 *
 * Says what is MISSING rather than what is present. The user presses this key
 * because they are about to register and want to know whether they can — "11
 * jogadores, 2 telas" does not answer that, and "falta o placar" does.
 */
export function missingFromDraft(draft: MatchDraft | null): string[] {
  if (!draft) return ["tudo"];
  const missing: string[] = [];
  if (!draft.competition) missing.push("competição");
  if (!draft.opponent) missing.push("adversário");
  if (draft.location == null) missing.push("mando de campo");
  if (draft.myScore == null || draft.opponentScore == null) missing.push("placar");
  if (draft.lineup.length === 0) missing.push("escalação");
  return missing;
}

export function draftSummary(draft: MatchDraft | null): string {
  if (!draft) return "Nenhuma partida em andamento.";

  const missing = missingFromDraft(draft);

  const score = draft.myScore != null && draft.opponentScore != null
    ? ` ${draft.myScore}–${draft.opponentScore}`
    : "";
  const fixture = draft.opponent ? `${draft.opponent}${score}` : "partida em andamento";

  if (missing.length === 0) {
    return `${fixture} · pronto para registrar`;
  }
  return `${fixture} · falta ${missing.join(", ")}`;
}

/** Whether the draft holds the minimum a match needs. */
export function draftIsComplete(draft: MatchDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.competition &&
    draft.opponent &&
    draft.location != null &&
    draft.myScore != null &&
    draft.opponentScore != null,
  );
}
