// ─────────────────────────────────────────────────────────────────────────────
// Season-end awards: SUGGEST → CONFIRM → ENRICH.
//
// The app only knows what the user registers, so we NEVER fabricate a rival
// leaderboard ("Haaland: 31 goals"). Instead, at season finalize we look ONLY at
// the player's own registered numbers and SUGGEST the individual honours a season
// like that plausibly earns (Ballon d'Or, Golden Boot, Team of the Year, ...).
// The user CONFIRMS the ones the game actually awarded, and we ENRICH them into a
// real trophy in the cabinet + a timeline milestone + a celebratory news post.
//
// Rules are deliberately conservative: better to under-suggest a prize the player
// didn't win than to hand out a fake Ballon d'Or for a mediocre season.
// ─────────────────────────────────────────────────────────────────────────────
import type { PlayerPerfContext } from "./playerPerfContext";

export type AwardGroup = "GOL" | "DEF" | "MID" | "ATA";

export function positionGroup(pos: string): AwardGroup {
  const p = (pos || "").trim().toUpperCase();
  if (["GK", "GOL"].includes(p)) return "GOL";
  if (["CB", "LB", "RB", "LWB", "RWB", "WB", "ZAG", "LAT", "DEF"].includes(p)) return "DEF";
  if (["LW", "RW", "CF", "ST", "FW", "ATA", "SA", "CA"].includes(p)) return "ATA";
  return "MID";
}

// Reason codes are localized in the frontend from `stat`; the backend stays
// language-neutral so the same suggestion renders in pt/en/de/es.
export type AwardReason =
  | "ballonDor" | "topScorer" | "playmaker" | "toty" | "goldenGlove" | "youngStar" | "title";

export interface AwardSuggestion {
  awardType: string;   // TROPHY_REGISTRY key (frontend resolves the label/SVG)
  competition: string; // league name for individual honours, "" otherwise
  season: string;
  priority: number;    // higher = more prestigious → shown first
  reason: AwardReason;
  titleName?: string;  // for `title` (team-trophy) suggestions
  stat: {
    goals: number; assists: number; avgRating: number | null; apps: number;
    cleanSheets: number; motm: number; age: number | null;
  };
}

/**
 * Build the ordered list of award suggestions from the player's own season.
 * `titles` is the free-text list of team trophies the user reported at finalize.
 */
export function suggestAwards(
  ctx: PlayerPerfContext,
  group: AwardGroup,
  titles: string[],
  season: string,
): AwardSuggestion[] {
  const out: AwardSuggestion[] = [];
  const avg = ctx.avgRating;
  const apps = ctx.apps;
  const goals = ctx.goals;
  const assists = ctx.assists;
  const ga = goals + assists;
  const cs = ctx.cleanSheets;
  const age = ctx.age;
  const league = ctx.league || "";
  const stat = { goals, assists, avgRating: avg, apps, cleanSheets: cs, motm: ctx.motm, age };

  // Nothing to reason about without a played season.
  if (apps < 5) {
    // Titles are always worth registering even with few personal apps.
    for (const t of titles) out.push({ awardType: "team-trophy", competition: "", season, priority: 90, reason: "title", titleName: t, stat });
    return out;
  }

  // ── Team titles (the user typed these; one trophy each) ──
  for (const t of titles) {
    out.push({ awardType: "team-trophy", competition: "", season, priority: 92, reason: "title", titleName: t, stat });
  }

  // ── Ballon d'Or — the crown. Only for a genuinely elite all-around season. ──
  const eliteRating = avg != null && avg >= 7.8 && apps >= 25;
  const titledStar = avg != null && avg >= 7.5 && titles.length >= 1 && (ga >= 25 || (group === "GOL" && cs >= 16));
  if (eliteRating || titledStar) {
    out.push({ awardType: "ballon-dor", competition: "", season, priority: 100, reason: "ballonDor", stat });
  }

  // ── Golden Boot — top scorer (attackers, and prolific midfielders). ──
  if ((group === "ATA" && goals >= 18) || (group === "MID" && goals >= 14)) {
    out.push({ awardType: "golden-boot-gen", competition: league, season, priority: 72, reason: "topScorer", stat });
  }

  // ── Playmaker — assist king (midfielders and creative attackers). ──
  if ((group === "MID" && assists >= 12) || (group === "ATA" && assists >= 14)) {
    out.push({ awardType: "medal-individual", competition: league, season, priority: 60, reason: "playmaker", stat });
  }

  // ── Golden Glove — best goalkeeper. ──
  if (group === "GOL" && cs >= 12 && avg != null && avg >= 7.0) {
    out.push({ awardType: "golden-glove-gen", competition: league, season, priority: 72, reason: "goldenGlove", stat });
  }

  // ── Team of the Year — rewarded for sustained high performance. ──
  if (avg != null && avg >= 7.4 && apps >= 22) {
    out.push({ awardType: "toty", competition: "", season, priority: 64, reason: "toty", stat });
  }

  // ── Best Young Player — a standout season from a kid. ──
  if (age != null && age <= 21 && apps >= 15 && avg != null && avg >= 7.1) {
    out.push({ awardType: "best-young-player", competition: "", season, priority: 55, reason: "youngStar", stat });
  }

  // Sort most prestigious first; keep titles grouped high but below the Ballon d'Or.
  out.sort((a, b) => b.priority - a.priority);
  return out;
}
