import { db, clubsTable, squadPlayersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { buildAndSaveSquad } from "../routes/squad";
import { pickClub, pickGlobal, looksFull, searchKey, type PesLineupSide } from "./pesLineups";
import type { SquadMember } from "./squadMatch";

export async function opponentSquad(teamName: string, myTeamId: number): Promise<SquadMember[]> {
  if (!teamName.trim()) return [];
  try {
    const clubs = await db.select({ id: clubsTable.id, name: clubsTable.name }).from(clubsTable);
    const id = pickClub(teamName, clubs, myTeamId);
    if (id == null) return [];
    const load = () => db
      .select({ id: squadPlayersTable.playerId, name: squadPlayersTable.name, position: squadPlayersTable.position, photo: squadPlayersTable.photo })
      .from(squadPlayersTable)
      .where(eq(squadPlayersTable.teamId, id));
    let rows = await load();
    // Not cached yet: fetched once, as the site does when a club is opened.
    if (rows.length === 0) {
      await buildAndSaveSquad(id).catch(() => null);
      rows = await load();
    }
    return rows.map((r: { id: number; name: string; position: string; photo: string }) => ({ id: r.id, name: r.name, position: r.position, photo: r.photo || undefined }));
  } catch (err) {
    console.warn("[pesOpponent] squad lookup failed:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Pictures for players the club lookup left without one, found by name in the
 * whole database (see pickGlobal for how strict that is).
 *
 * One query for all of them, narrowed by surname so the database does the
 * sifting; accents are folded on both sides so "Maripan" finds "Maripán".
 *
 * @returns picture by the name as asked.
 */
export async function photosAnywhere(names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(names.filter(looksFull))];
  const keys = [...new Set(wanted.map(searchKey).filter((k) => k.length >= 4))].slice(0, 40);
  if (keys.length === 0) return out;
  try {
    const folded = sql`translate(lower("name"), 'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny')`;
    const rows = await db.execute<{ player_id: number; name: string; photo: string }>(sql`
      SELECT "player_id", "name", "photo"
        FROM "squad_players"
       WHERE "photo" <> ''
         AND (${sql.join(keys.map((k) => sql`${folded} LIKE ${"%" + k + "%"}`), sql` OR `)})
       LIMIT 3000
    `);
    const pool: { id: number; name: string; photo: string }[] = rows.rows.map((r: { player_id: number; name: string; photo: string }) => ({ id: Number(r.player_id), name: r.name, photo: r.photo }));
    for (const n of wanted) {
      const hit = pickGlobal(n, pool);
      if (hit?.photo) out.set(n, hit.photo);
    }
  } catch (err) {
    console.warn("[pesOpponent] picture search failed:", err instanceof Error ? err.message : err);
  }
  return out;
}

/** Fills, in place, the pictures still missing on both line-ups. */
export async function fillMissingPhotos(lineups: { home: PesLineupSide; away: PesLineupSide }): Promise<number> {
  const missing = [lineups.home, lineups.away].flatMap((s) => [...s.starters, ...s.bench]).filter((p) => !p.photo);
  if (missing.length === 0) return 0;
  const found = await photosAnywhere(missing.map((p) => p.name));
  let n = 0;
  for (const p of missing) {
    const photo = found.get(p.name);
    if (photo) { p.photo = photo; n++; }
  }
  return n;
}
