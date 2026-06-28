import { playerApiFetch } from "@/lib/playerApi";
import { getSquad } from "@/lib/squadCache";
import type { PlayerAgentObjective } from "@/types/player";

export interface SquadOvrContext {
  squadAvgOvr?: number;
  squadMaxOvr?: number;
  squadSize?: number;
}

export interface GenerateObjectivesBody extends SquadOvrContext {
  playerOvr?: number;
  lang: string;
  seasonYear?: string;
  replace?: boolean;
}

/** Auto-evaluate this season's objectives against the player's real stats. */
export async function evaluateObjectives(
  careerId: number,
  seasonYear?: string,
  lang = "pt",
): Promise<PlayerAgentObjective[]> {
  const { objectives } = await playerApiFetch<{ objectives: PlayerAgentObjective[] }>(
    `/player/${careerId}/objectives/evaluate`,
    { method: "POST", body: JSON.stringify({ seasonYear, lang }) },
  );
  return objectives;
}

export async function generateObjectives(
  careerId: number,
  body: GenerateObjectivesBody,
): Promise<{ objectives: PlayerAgentObjective[]; intro: string }> {
  return playerApiFetch<{ objectives: PlayerAgentObjective[]; intro: string }>(
    `/player/${careerId}/objectives/generate`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

function ovrCacheKey(id: number) { return `fc_player_ovr_${id}`; }
function readCachedOvr(id: number): number | null {
  try { const v = localStorage.getItem(ovrCacheKey(id)); return v ? parseInt(v, 10) : null; } catch { return null; }
}

/**
 * Best-effort squad overall stats for the agent's objective calibration:
 * loads the club's squad and reads each player's SoFIFA OVR (same source/cache
 * as the Elenco tab). Bounded by a timeout so a brand-new career (cold cache)
 * never blocks the agent intro — if it can't gather enough, the AI falls back
 * to reasoning from the club/league alone.
 */
export async function loadSquadOvrContext(
  clubId: number,
  clubName: string,
  timeoutMs = 7000,
): Promise<SquadOvrContext> {
  try {
    const squad = await getSquad(clubId, clubName);
    const players = squad.players ?? [];
    if (players.length === 0) return {};

    const overalls = new Map<number, number>();
    for (const p of players) { const c = readCachedOvr(p.id); if (c && c > 0) overalls.set(p.id, c); }

    const missing = players.filter((p) => !overalls.has(p.id));
    const deadline = Date.now() + timeoutMs;

    // Fetch missing OVRs with low concurrency, stopping at the time budget.
    let idx = 0;
    async function worker() {
      while (idx < missing.length && Date.now() < deadline) {
        const p = missing[idx++];
        try {
          const res = await fetch(`/api/sofifa/player/${p.id}?name=${encodeURIComponent(p.name)}&club=${encodeURIComponent(clubName)}&pos=${encodeURIComponent(p.positionPtBr)}`);
          if (res.ok) {
            const d = (await res.json()) as { overall?: number };
            if (d?.overall && d.overall > 0) {
              overalls.set(p.id, d.overall);
              try { localStorage.setItem(ovrCacheKey(p.id), String(d.overall)); } catch { /* ignore */ }
            }
          }
        } catch { /* ignore */ }
      }
    }
    await Promise.race([
      Promise.all([worker(), worker(), worker()]),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ]);

    const vals = Array.from(overalls.values());
    if (vals.length === 0) return { squadSize: players.length };
    const avg = vals.reduce((s, n) => s + n, 0) / vals.length;
    return { squadAvgOvr: Math.round(avg), squadMaxOvr: Math.max(...vals), squadSize: players.length };
  } catch {
    return {};
  }
}
