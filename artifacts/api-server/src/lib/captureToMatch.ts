import { resolveNames, type SquadMember, type ResolvedNames } from "./squadMatch";
import { cleanGamePlan, cleanRatingsList, mvpOf, completeGamePlan, type PesGamePlan } from "./pesLineups";

/**
 * Turning a capture into a match the app can read.
 *
 * The client reads a screen and ends up with names, a score and a pile of
 * numbers. A match in this product is player ids, a fixed stat shape and a
 * record the season's engines already know how to count. This is the join, and
 * it is the last place where a wrong guess becomes permanent.
 *
 * Two rules run through all of it.
 *
 * Nothing is invented. A name that did not resolve leaves no player in the
 * match — it comes back in `unresolved` so the user is told. An empty slot is
 * a fact; a guessed one is a fabrication that nobody will ever re-check.
 *
 * Nothing unknown is written as zero. A stat the screen did not show is absent,
 * not nil: zero shots is a claim about the match, and a season of them would
 * quietly poison every average the app computes.
 */

export interface CapturedPlayer {
  name: string;
  rating?: number | null;
  fields?: { key: string; value: number }[];
  /** PES heat map read by the client: 14 rows × 10 columns, levels 0–4. */
  heatmap?: unknown;
}

/** The heat map shape the client produces; anything else is not stored. */
const HEATMAP_CELLS = 140;
function heatmapOf(v: unknown): number[] | null {
  return Array.isArray(v)
    && v.length === HEATMAP_CELLS
    && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 4)
    ? (v as number[])
    : null;
}

export interface CaptureGoal { minute?: string; scorer?: string; assist?: string | null }
export interface CaptureSub { minute?: string; on?: string | null; off?: string | null }
export interface CaptureCard { minute?: string; player?: string; kind?: "yellow" | "secondYellow" | "red" }

export interface CaptureDraft {
  competition?: string;
  stage?: string;
  location?: string | null;
  opponent?: string;
  myScore?: number | null;
  opponentScore?: number | null;
  lineup?: { name: string }[];
  players?: CapturedPlayer[];
  matchStats?: Record<string, number>;
  goals?: CaptureGoal[];
  opponentGoals?: { minute?: string; scorer?: string }[];
  substitutions?: CaptureSub[];
  /** The other side's changes: used only to tell its starters from who came on. */
  opponentSubs?: CaptureSub[];
  /** Cards shown to the USER'S side. The other side's are never kept. */
  cards?: CaptureCard[];
  startedAt?: number;
  /** PES: the game's own number for the competition, sent by the Sider module. */
  pesTournamentId?: number;
  /** PES "Plano de jogo": both line-ups, as the reader returned them. */
  pesGamePlan?: unknown;
  /** PES "Pontuação dos jogadores": everyone who played, names in full. */
  pesRatings?: unknown;
}

/**
 * Both PES line-ups, cut names completed, and the user's own players tied to
 * the squad. Null when no game plan was read.
 */
export function pesLineupsFor(draft: CaptureDraft, squad: SquadMember[], opponentSquad: SquadMember[] = []): (PesGamePlan & { mySide: "home" | "away" | null }) | null {
  const raw = draft.pesGamePlan;
  const plan = raw && typeof raw === "object" ? cleanGamePlan(raw as Record<string, unknown>) : null;
  if (!plan) return null;
  const ratingsRaw = draft.pesRatings;
  const ratings = ratingsRaw && typeof ratingsRaw === "object" ? cleanRatingsList(ratingsRaw as Record<string, unknown>) : null;
  const mySide = draft.location === "casa" ? "home" : draft.location === "fora" ? "away" : null;
  const onNames = (subs: CaptureSub[] | undefined) => (subs ?? []).map((s) => s.on ?? "").filter(Boolean);
  const done = completeGamePlan(plan, ratings, squad.map((s) => s.name), mySide, opponentSquad.map((s) => s.name), {
    myCameOn: onNames(draft.substitutions),
    theirCameOn: draft.opponentSubs ? onNames(draft.opponentSubs) : undefined,
    myPlayers: (draft.players ?? []).map((p) => p.name),
  });
  // Each player tied to the database by name within his own club: the id for
  // the user's side, the picture for both. No match, no picture — never a
  // picture of somebody else.
  const tie = (side: PesGamePlan["home"], members: SquadMember[], withId: boolean) => {
    if (members.length === 0) return;
    const all = [...side.starters, ...side.bench];
    const resolved = resolveNames(all.map((p) => p.name), members);
    resolved.slots.forEach((slot, i) => {
      if (slot.outcome !== "matched" || !slot.player) return;
      if (withId) all[i].playerId = slot.player.id;
      const photo = members.find((m) => m.id === slot.player!.id)?.photo;
      if (photo) all[i].photo = photo;
    });
  };
  if (mySide) {
    tie(done[mySide], squad, true);
    tie(done[mySide === "home" ? "away" : "home"], opponentSquad, false);
  }
  return { ...done, mySide };
}

/**
 * Per-player numbers a match record keeps.
 *
 * An allowlist, not a passthrough: the readers emit whatever a screen happens
 * to show, and a key this app does not know would ride into the stored match
 * and sit there forever. Every name here exists on PlayerMatchStats.
 */
const PLAYER_STAT_KEYS = new Set([
  "goalsTotal", "assists", "shots", "shotsOnTargetPct", "passes", "passAccuracy",
  "keyPasses", "dribblesCompleted", "dribblesSuccessRate", "ballRecoveries",
  "ballLosses", "saves", "penaltiesSaved", "foulsCommitted", "offsides",
  "minutesPlayed", "dividasTotal", "dividasTotalWonPct", "tackles",
  "interceptions", "clearances", "crosses", "touches", "penaltyGoals",
]);

/** Team-level numbers, same reasoning. */
const MATCH_STAT_KEYS = new Set([
  "myShots", "opponentShots", "possessionPct", "penaltyGoals",
  "myShotsOnTarget", "opponentShotsOnTarget", "myPassAttempts",
  "opponentPassAttempts", "myPassAccuracy", "opponentPassAccuracy",
  "myDuels", "opponentDuels", "myCorners", "opponentCorners",
  "myFouls", "opponentFouls", "myOffsides", "opponentOffsides",
]);

export interface BuiltMatch {
  match: Record<string, unknown>;
  /** Names the squad could not account for, exactly as the screen showed them. */
  unresolved: string[];
  /** How many of the eleven landed on a real player. */
  matchedCount: number;
}

export interface BuildArgs {
  /** The opponent's squad from the database (PES line-ups: pictures and full names). */
  opponentSquad?: SquadMember[];
  draft: CaptureDraft;
  squad: SquadMember[];
  careerId: string;
  /** The season's label, which is what a match record stores. */
  season: string;
  /** Supplied by the caller so the id and timestamps are testable. */
  now?: number;
  id?: string;
  /** The career's game. PES stat lines are stored under PES keys. */
  game?: "pes" | "eafc";
}

/**
 * PES's stat line, as the PES reader names it, mapped to the keys the site
 * stores. The reader returns "TOTAL (SUB)" rows as `key` + `keyAccurate`;
 * each bracketed half means something specific per row.
 */
const PES_KEY_MAP: Record<string, string> = {
  goalsTotal: "goalsTotal",
  penaltyGoals: "penaltyGoalsScored",
  freeKickGoals: "freeKickGoals",
  assists: "assists",
  shots: "shots",
  shotsAccurate: "shotsOnTarget",          // "Chutes (a gol)"
  passes: "passes",
  crosses: "crossAttempts",
  foulsCommitted: "foulsCommitted",
  foulsCommittedAccurate: "offsides",      // "Faltas (impedimento)"
  freeKicksTaken: "freeKicksTaken",
  cornersTaken: "cornersTaken",
  interceptions: "interceptions",
  minutesPlayed: "minutesPlayed",
  touches: "touches",
  distanceDribbled: "distanceDribbled",
  averageSpeed: "averageSpeed",
  tackles: "tackles",
  tacklesAccurate: "tacklesWon",           // "Desarmes (certos)"
  clearances: "clearances",
  shotsFaced: "shotsFaced",
  shotsFacedAccurate: "shotsOnTargetFaced", // "Chutes sofridos (a gol)"
  saves: "saves",
};

/** A PES stat line in site keys, with pass accuracy worked out from "Passes (Certos)". */
export function pesStatsFromFields(fields: { key: string; value: unknown }[]): Record<string, number> {
  const raw: Record<string, number> = {};
  for (const f of fields) {
    const v = num(f.value);
    if (v != null) raw[f.key] = v;
  }
  const out: Record<string, number> = {};
  for (const [from, to] of Object.entries(PES_KEY_MAP)) {
    if (raw[from] != null) out[to] = raw[from];
  }
  if (raw.passes != null && raw.passes > 0 && raw.passesAccurate != null) {
    out.passAccuracy = Math.round((raw.passesAccurate / raw.passes) * 100);
  }
  return out;
}

/**
 * Drops a goal that two captures of the scrolled timeline read at different
 * minutes (83' in one, 81' in the next). Only when the list holds more goals
 * than the scoreline, only for the same scorer within a few minutes, and never
 * below the score: a real brace that fits the score is left alone. The first
 * reading is kept, with the assist if only the other one had it.
 */
export function dropRepeatedGoals<T extends { scorer?: string | null; assist?: string | null; minute?: unknown }>(goals: T[], score: number | null): T[] {
  if (score == null || goals.length <= score) return goals;
  const fold = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const at = (v: unknown) => parseInt(String(v ?? "").match(/\d+/)?.[0] ?? "", 10);
  const out: T[] = [];
  let extra = goals.length - score;
  for (const g of goals) {
    const twin = extra > 0 && fold(g.scorer)
      ? out.find((o) => fold(o.scorer) === fold(g.scorer) && Math.abs(at(o.minute) - at(g.minute)) <= 5
          && (!o.assist || !g.assist || fold(o.assist) === fold(g.assist)))
      : undefined;
    if (!twin) { out.push(g); continue; }
    if (!twin.assist && g.assist) twin.assist = g.assist;
    extra--;
  }
  return out;
}

function cleanLocation(v: unknown): "casa" | "fora" | "neutro" {
  // Defaults to neutral rather than home: "casa" is a claim, and the draft
  // only leaves this unset when the reader could not tell.
  return v === "casa" || v === "fora" ? v : "neutro";
}

function num(v: unknown): number | null {
  return typeof v === "number" && isFinite(v) ? v : null;
}

/**
 * Builds the match.
 *
 * The eleven come from the lineup the team sheet showed. Anyone with stats who
 * was not in it is recorded as a substitute — which is what a player appearing
 * only on the performance screen actually was.
 */
export function buildMatch(args: BuildArgs): BuiltMatch {
  const { draft, squad, careerId, season } = args;
  const now = args.now ?? Date.now();

  const lineupNames = (draft.lineup ?? []).map((p) => p.name).filter(Boolean);
  const lineup: ResolvedNames = resolveNames(lineupNames, squad);

  const starterIds: number[] = [];
  const unresolved: string[] = [];

  for (const slot of lineup.slots) {
    if (slot.outcome === "matched" && slot.player) {
      starterIds.push(slot.player.id);
    } else {
      unresolved.push(slot.readName);
    }
  }

  // PES: the game plan holds both elevens. When no team sheet was read, the
  // user's eleven comes from it; the opponent's name too.
  const pesLineups = args.game === "pes" ? pesLineupsFor(draft, squad, args.opponentSquad ?? []) : null;
  let opponent = draft.opponent ?? "";
  if (pesLineups?.mySide) {
    const mine = pesLineups[pesLineups.mySide];
    if (starterIds.length === 0) {
      for (const p of mine.starters) {
        if (p.playerId != null && !starterIds.includes(p.playerId)) starterIds.push(p.playerId);
        else if (p.playerId == null) unresolved.push(p.name);
      }
    }
    if (!opponent) opponent = pesLineups[pesLineups.mySide === "home" ? "away" : "home"].team;
  }

  // Resolved against the WHOLE squad, not what the lineup left over: a starter
  // is exactly who the performance screen is most likely to be talking about,
  // and excluding him means his numbers land nowhere. Whether he started is a
  // separate question, answered by starterIds just below.
  const captured = (draft.players ?? []).filter((p) => p.name?.trim());
  const byName = resolveNames(captured.map((p) => p.name), squad);

  const playerStats: Record<number, Record<string, unknown>> = {};
  const subIds: number[] = [];

  byName.slots.forEach((slot, i) => {
    const source = captured[i];
    if (slot.outcome !== "matched" || !slot.player) {
      unresolved.push(slot.readName);
      return;
    }

    const id = slot.player.id;
    const startedOnBench = !starterIds.includes(id);
    if (startedOnBench) subIds.push(id);

    const stats: Record<string, unknown> = {
      startedOnBench,
      // The shape requires a rating. Zero would read as an awful performance,
      // so an unread one is recorded as six — the game's own neutral mark —
      // and the user can see the match said nothing about it.
      rating: num(source?.rating) ?? 6,
      goals: [],
      ownGoal: false,
      missedPenalty: false,
      injured: false,
      substituted: false,
    };

    if (args.game === "pes") {
      Object.assign(stats, pesStatsFromFields(source?.fields ?? []));
    } else {
      for (const field of source?.fields ?? []) {
        if (!PLAYER_STAT_KEYS.has(field.key)) continue;
        const value = num(field.value);
        if (value != null) stats[field.key] = value;
      }
    }

    const heatmap = heatmapOf(source?.heatmap);
    if (heatmap) stats.heatmap = heatmap;

    playerStats[id] = stats;
  });

  // ── The timeline ───────────────────────────────────────────────────────────
  //
  // Goals are what turn a scoreline into a record, so they are resolved
  // against the squad like everyone else: a scorer the squad cannot account
  // for is reported, not invented, and his goal is simply not attributed.
  const minuteOf = (raw: unknown): number => {
    // "90+1" is the ninety-first minute as far as anything here is concerned.
    const m = String(raw ?? "").match(/\d+/);
    const n = m ? parseInt(m[0], 10) : NaN;
    return isFinite(n) ? Math.max(0, Math.min(130, n)) : 0;
  };

  const ensure = (id: number): Record<string, unknown> => {
    if (!playerStats[id]) {
      playerStats[id] = {
        startedOnBench: !starterIds.includes(id),
        rating: 6,
        goals: [],
        ownGoal: false,
        missedPenalty: false,
        injured: false,
        substituted: false,
      };
    }
    return playerStats[id];
  };

  const findOne = (name: string): SquadMember | null => {
    if (!name?.trim()) return null;
    const r = resolveNames([name], squad);
    const slot = r.slots[0];
    return slot?.outcome === "matched" && slot.player ? slot.player : null;
  };

  let goalId = 0;
  const timelineAssists = new Map<number, number>();
  for (const goal of dropRepeatedGoals(draft.goals ?? [], num(draft.myScore))) {
    const scorer = findOne(goal.scorer ?? "");
    if (!scorer) {
      if (goal.scorer?.trim()) unresolved.push(goal.scorer.trim());
      continue;
    }
    const assister = goal.assist ? findOne(goal.assist) : null;
    if (goal.assist?.trim() && !assister) unresolved.push(goal.assist.trim());

    const entry: Record<string, unknown> = {
      id: `g-${now.toString(36)}-${goalId++}`,
      minute: minuteOf(goal.minute),
    };
    if (assister) entry.assistPlayerId = assister.id;

    const stats = ensure(scorer.id);
    (stats.goals as unknown[]).push(entry);
    // Kept alongside the entries, because that is what the season's counters
    // read; the list is what the match screen shows.
    stats.goalsTotal = (stats.goals as unknown[]).length;

    if (assister) {
      ensure(assister.id);
      timelineAssists.set(assister.id, (timelineAssists.get(assister.id) ?? 0) + 1);
    }
  }
  // The player's own stat screen may already count these assists ("Assistências"),
  // so the timeline's are not added on top: the larger of the two wins. Adding
  // them counted every assist twice for a player whose screen was read.
  for (const [id, count] of timelineAssists) {
    const a = playerStats[id];
    const shown = typeof a.assists === "number" ? a.assists : 0;
    a.assists = Math.max(shown, count);
  }

  for (const sub of draft.substitutions ?? []) {
    const off = sub.off ? findOne(sub.off) : null;
    const on = sub.on ? findOne(sub.on) : null;
    if (sub.off?.trim() && !off) unresolved.push(sub.off.trim());
    if (sub.on?.trim() && !on) unresolved.push(sub.on.trim());

    if (off) {
      const stats = ensure(off.id);
      stats.substituted = true;
      stats.substitutedAtMinute = minuteOf(sub.minute);
      if (on) stats.substitutedInPlayerId = on.id;
    }
    if (on) {
      const stats = ensure(on.id);
      // He came on, so he did not start — unless the team sheet says he did,
      // in which case the sheet is the better evidence and is left alone.
      if (!starterIds.includes(on.id)) {
        stats.startedOnBench = true;
        if (!subIds.includes(on.id)) subIds.push(on.id);
      }
      if (off) stats.substitutedForPlayerId = off.id;
    }
  }

  // ── PES: an eleven that came out short ───────────────────────────────────
  //
  // Without a readable game plan only some starters are known, but the other
  // screens still say who they were: everyone who played and did not come on
  // started. Ratings list and individual records name everyone who played; the
  // timeline names who came on. Nothing is filled past eleven, and a player on
  // the pitch for part of the match with nothing saying he was taken off is
  // left out, because he may have come on in a change that was not captured.
  let motm: { motmPlayerId?: number; motmPlayerName: string } | null = null;
  if (args.game === "pes") {
    const side = draft.location === "casa" ? "home" : draft.location === "fora" ? "away" : null;
    const list = side && draft.pesRatings && typeof draft.pesRatings === "object"
      ? cleanRatingsList(draft.pesRatings as Record<string, unknown>) : null;
    const played: number[] = [];
    for (const row of (list && side ? list[side] : [])) {
      const p = findOne(row.name);
      if (!p) continue;
      if (!playerStats[p.id]) ensure(p.id).rating = row.rating;
      if (!played.includes(p.id)) played.push(p.id);
    }
    for (const id of Object.keys(playerStats).map(Number)) if (!played.includes(id)) played.push(id);

    const cameOn = new Set<number>();
    for (const sub of draft.substitutions ?? []) {
      const on = sub.on ? findOne(sub.on) : null;
      if (on) cameOn.add(on.id);
    }
    if (starterIds.length < 11 && cameOn.size > 0) {
      for (const id of played) {
        if (starterIds.length >= 11) break;
        if (starterIds.includes(id) || cameOn.has(id)) continue;
        const s = playerStats[id];
        const minutes = typeof s.minutesPlayed === "number" ? s.minutesPlayed : null;
        if (minutes != null && minutes < 90 && !s.substituted && !s.redCard) continue;
        starterIds.push(id);
        s.startedOnBench = false;
        const i = subIds.indexOf(id);
        if (i >= 0) subIds.splice(i, 1);
      }
      // Goalkeeper, defence, midfield, attack: the order the pitch is drawn in.
      const line = (id: number): number => {
        const p = squad.find((m) => m.id === id);
        const pos = `${p?.positionPtBr ?? ""} ${p?.position ?? ""}`.toUpperCase();
        if (/GOL|GOALKEEPER|\bGK\b/.test(pos)) return 0;
        if (/DEF/.test(pos)) return 1;
        if (/ATA|ATT|FORWARD/.test(pos)) return 3;
        return 2;
      };
      starterIds.sort((a, b) => line(a) - line(b));
    }
    for (const id of played) {
      if (!starterIds.includes(id) && !subIds.includes(id)) subIds.push(id);
    }

    // The MVP medal. An opponent has no id here, and the name alone is what
    // the match page shows; without a known side nobody is credited.
    const mvp = list && side ? mvpOf(list) : null;
    if (mvp) {
      const mine = mvp.side === side ? findOne(mvp.name) : null;
      motm = mine ? { motmPlayerId: mine.id, motmPlayerName: mine.name } : { motmPlayerName: mvp.name };
    }
  }

  // ── A player taken off started the match ──────────────────────────────────
  //
  // The game plan's names are read by a model that knows real squads, and a
  // name drawn small or cut on the pitch came back as a real teammate who was
  // not even playing: Pedro Raul, taken off at 75', was filed as Bruno Henrique
  // up front and Pedro Raul as a substitute. The timeline is the better
  // evidence. Someone taken off who is not among the starters takes the place
  // of the one starter nothing else in the match mentions — no rating, no
  // stats, no event. With more than one such starter there is no telling which,
  // and nothing is changed.
  for (const sub of draft.substitutions ?? []) {
    const off = sub.off ? findOne(sub.off) : null;
    if (!off || starterIds.includes(off.id)) continue;
    const silent = starterIds.filter((id) => !playerStats[id]);
    if (silent.length !== 1) continue;
    const wrong = silent[0];
    starterIds[starterIds.indexOf(wrong)] = off.id;
    const i = subIds.indexOf(off.id);
    if (i >= 0) subIds.splice(i, 1);
    const stats = ensure(off.id);
    stats.startedOnBench = false;
    delete stats.substitutedForPlayerId;
    if (pesLineups?.mySide) {
      const slot = pesLineups[pesLineups.mySide].starters.find((p) => p.playerId === wrong);
      if (slot) {
        slot.playerId = off.id;
        slot.name = off.name;
        if (off.photo) slot.photo = off.photo; else delete slot.photo;
      }
    }
  }

  // Cards, in the convention the rest of the app uses: a second yellow is
  // `yellowCard` + `yellowCard2` + the `redCard` it brings, with the red taking
  // the second yellow's minute; a straight red is `redCard` with its own.
  for (const card of draft.cards ?? []) {
    const player = findOne(card.player ?? "");
    if (!player) {
      if (card.player?.trim()) unresolved.push(card.player.trim());
      continue;
    }
    const stats = ensure(player.id);
    const minute = minuteOf(card.minute);
    if (card.kind === "yellow") {
      stats.yellowCard = true;
      stats.yellowCardMinute = minute;
    } else if (card.kind === "secondYellow") {
      stats.yellowCard = true;
      stats.yellowCard2 = true;
      stats.yellowCard2Minute = minute;
      stats.redCard = true;
    } else if (card.kind === "red") {
      stats.redCard = true;
      stats.redCardMinute = minute;
    }
  }

  // Conceded goals are the opponent's players, who are not in this squad, so
  // the name is kept as printed rather than resolved against anyone.
  //
  // A goal with no readable name is kept too. It used to be filtered out, which
  // meant a 2–0 could be filed with one conceded goal listed and nothing saying
  // why. The name was never the point: `playerName` is optional on this entry
  // and the match page already falls back to the opponent's own name, so the
  // event survives with everything it is actually needed for — that it
  // happened, and when.
  const opponentGoals = (draft.opponentGoals ?? []).map((g, i) => {
    const name = (g.scorer ?? "").trim();
    return {
      id: `og-${now.toString(36)}-${i}`,
      minute: minuteOf(g.minute),
      ...(name ? { playerName: name } : {}),
    };
  });

  const matchStats: Record<string, number> = {};
  for (const [key, value] of Object.entries(draft.matchStats ?? {})) {
    if (!MATCH_STAT_KEYS.has(key)) continue;
    const n = num(value);
    if (n != null) matchStats[key] = n;
  }
  // PES prints completed passes, not a percentage ("133 (115)"). A value over
  // a hundred can only be that count, and then both columns are counts.
  if (args.game === "pes" && ((matchStats.myPassAccuracy ?? 0) > 100 || (matchStats.opponentPassAccuracy ?? 0) > 100)) {
    const pct = (done: number | undefined, tried: number | undefined): number | undefined =>
      done != null && tried ? Math.min(100, Math.round((done / tried) * 100)) : undefined;
    const mine = pct(matchStats.myPassAccuracy, matchStats.myPassAttempts);
    const theirs = pct(matchStats.opponentPassAccuracy, matchStats.opponentPassAttempts);
    if (mine != null) matchStats.myPassAccuracy = mine; else delete matchStats.myPassAccuracy;
    if (theirs != null) matchStats.opponentPassAccuracy = theirs; else delete matchStats.opponentPassAccuracy;
  }
  // The shape requires these three; the rest are optional. An unread one stays
  // at zero only because the type leaves no room to say "not shown".
  matchStats.myShots ??= 0;
  matchStats.opponentShots ??= 0;
  matchStats.possessionPct ??= 0;

  const playedAt = new Date(args.now ?? draft.startedAt ?? now).toISOString().slice(0, 10);

  return {
    match: {
      id: args.id ?? `cap-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      careerId,
      season,
      date: playedAt,
      tournament: draft.competition ?? "",
      // Kept with the match: it is how the next one of the same competition
      // gets its name (see competitionFor in routes/matches).
      ...(args.game === "pes" && num(draft.pesTournamentId) != null ? { pesTournamentId: draft.pesTournamentId } : {}),
      stage: draft.stage ?? "",
      location: cleanLocation(draft.location),
      opponent,
      myScore: num(draft.myScore) ?? 0,
      opponentScore: num(draft.opponentScore) ?? 0,
      starterIds,
      subIds,
      playerStats,
      matchStats,
      ...(motm ?? {}),
      ...(opponentGoals.length > 0 ? { opponentGoals } : {}),
      ...(pesLineups ? { pesLineups } : {}),
      // Only when the site cannot draw the eleven from the positions read: with
      // all of them, it builds the exact shape itself and a fixed formation
      // here would stand in its way.
      ...(pesFormation(pesLineups) && !hasPositions(pesLineups) ? { formation: pesFormation(pesLineups)! } : {}),
      createdAt: now,
      // Marks where this came from, so the app can tell a captured match from
      // one typed in by hand.
      source: "capture",
      // Not counted into the season's totals yet: the web app does that once,
      // when it first sees the match (or when a draft is finished).
      statsApplied: false,
      ...(crucialMissing(draft).length > 0
        ? { isDraft: true, draftMissing: crucialMissing(draft) }
        : {}),
    },
    unresolved,
    matchedCount: starterIds.length,
  };
}

/**
 * The name the user gave the competition with this number, from the career's
 * matches, newest first. Drafts say nothing: their name is still missing.
 */
export function competitionFor(tournamentId: number, matches: unknown[]): string {
  for (const raw of matches) {
    const m = raw as { pesTournamentId?: unknown; tournament?: unknown; isDraft?: unknown } | null;
    if (!m || m.isDraft === true || m.pesTournamentId !== tournamentId) continue;
    const name = typeof m.tournament === "string" ? m.tournament.trim() : "";
    if (name) return name;
  }
  return "";
}

/** Everything a match needs before it is worth storing. */
export function crucialMissing(draft: CaptureDraft): string[] {
  // The venue is worth asking for but not worth holding a match back: it has a
  // sensible default. A match without a competition, an opponent or a score
  // cannot be filed as if it were whole.
  return missingForMatch(draft).filter((m) => m !== "mando de campo");
}

/** Whether the draft holds anything at all worth keeping. */
export function hasAnything(draft: CaptureDraft): boolean {
  return Boolean(
    draft.competition?.trim() || draft.opponent?.trim() ||
    num(draft.myScore) != null || num(draft.opponentScore) != null ||
    (draft.lineup?.length ?? 0) > 0 || (draft.players?.length ?? 0) > 0 ||
    (draft.goals?.length ?? 0) > 0 || (draft.opponentGoals?.length ?? 0) > 0 ||
    Object.keys(draft.matchStats ?? {}).length > 0,
  );
}

export function missingForMatch(draft: CaptureDraft): string[] {
  const missing: string[] = [];
  if (!draft.competition?.trim()) missing.push("competição");
  if (!draft.opponent?.trim()) missing.push("adversário");
  if (draft.location !== "casa" && draft.location !== "fora") missing.push("mando de campo");
  if (num(draft.myScore) == null || num(draft.opponentScore) == null) missing.push("placar");
  return missing;
}

/**
 * The user's formation as the site names it, from the PES game plan. Only
 * shapes the site draws; anything else is left out and the site keeps its own
 * default. PES "4-2-1-3" (two holding, one attacking midfielder) is drawn as
 * the site's 4-3-3.
 */
const SITE_FORMATIONS = new Set([
  "4-3-3", "4-4-2", "4-2-3-1", "4-1-2-1-2", "4-4-1-1", "4-5-1", "4-2-2-2", "4-2-4",
  "4-1-4-1", "4-1-3-2", "3-4-1-2", "3-4-2-1", "3-4-3", "3-1-4-2", "3-5-2", "3-5-1-1",
  "5-2-1-2", "5-2-2-1", "5-3-2", "5-4-1",
]);
const PES_ALIASES: Record<string, string> = { "4-2-1-3": "4-3-3", "4-1-2-3": "4-3-3", "4-3-2-1": "4-5-1" };
export function pesFormation(l: { home: { formation: string }; away: { formation: string }; mySide: "home" | "away" | null } | null): string | null {
  if (!l?.mySide) return null;
  const raw = (l[l.mySide].formation ?? "").replace(/[^\d-]/g, "");
  const f = PES_ALIASES[raw] ?? raw;
  return SITE_FORMATIONS.has(f) ? f : null;
}

/** The user's eleven all have a place on the pitch and a squad id. */
function hasPositions(l: { home: PesGamePlan["home"]; away: PesGamePlan["away"]; mySide: "home" | "away" | null } | null): boolean {
  if (!l?.mySide) return false;
  const s = l[l.mySide].starters;
  // Ids are not required: the site ties a starter the server left open.
  return s.length === 11 && s.every((p) => typeof p.x === "number" && typeof p.y === "number");
}
