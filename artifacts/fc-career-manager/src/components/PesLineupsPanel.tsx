import { useMemo, useState } from "react";
import type { PesLineups, PesLineupSide, PesLineupPlayer } from "@/lib/pesOverall";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { FootballPitch } from "@/components/FootballPitch";
import { useLang } from "@/hooks/useLang";
import { tieToStarters } from "@/lib/pesNames";

/**
 * Both PES line-ups as the game plan showed them, on the site's own pitch:
 * each eleven where it stood, with pictures where the database has the
 * player, the PES position and overall over each one, and the bench below.
 */

const COPY = {
  pt: { title: "Escalações", bench: "Reservas", coach: "Técnico", yours: "Seu time" },
  en: { title: "Line-ups", bench: "Substitutes", coach: "Coach", yours: "Your team" },
  de: { title: "Aufstellungen", bench: "Ersatzbank", coach: "Trainer", yours: "Dein Team" },
  es: { title: "Alineaciones", bench: "Suplentes", coach: "Entrenador", yours: "Tu equipo" },
};

/** Badge colours by line, as the game uses them. */
export function badgeColor(pos: string): string {
  if (pos === "GO") return "#f59e0b";
  if (["ZC", "LE", "LD"].includes(pos)) return "#60a5fa";
  if (["VOL", "MLG", "MLE", "MLD", "MAT"].includes(pos)) return "#4ade80";
  return "#f87171";
}

function lineOf(pos: string): PositionPtBr {
  if (pos === "GO") return "GOL";
  if (["ZC", "LE", "LD"].includes(pos)) return "DEF";
  if (["VOL", "MLG", "MLE", "MLD", "MAT"].includes(pos)) return "MID";
  return "ATA";
}

/**
 * Where each starter stands, in the pitch's units (320 × 440).
 *
 * Left to right as the game drew them. Top to bottom by row: players the game
 * drew at nearly the same height share a row, and the rows are spread evenly
 * from the goalkeeper to the front line, so a name never runs into the tag of
 * the player behind. Inside a row, the game's small steps (a winger a little
 * higher than the striker) are kept, at half size.
 */
function spots(all: PesLineupPlayer[]): [number, number][] {
  const fallbackY = (p: PesLineupPlayer) => { const l = lineOf(p.position); return l === "GOL" ? 0.93 : l === "DEF" ? 0.72 : l === "MID" ? 0.48 : 0.18; };
  const ys = all.map((p) => p.y ?? fallbackY(p));
  const xs = all.map((p) => {
    if (p.x != null) return p.x;
    const line = lineOf(p.position);
    const mates = all.filter((q) => lineOf(q.position) === line && q.x == null);
    return (mates.indexOf(p) + 1) / (mates.length + 1);
  });
  // Rows, from the front: a new row starts more than 0.07 below the last one.
  const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b]);
  const rowOf: number[] = new Array(all.length).fill(0);
  const rowTop: number[] = [];
  let row = -1, last = -1;
  for (const i of order) {
    if (row < 0 || ys[i] - last > 0.07) { row++; rowTop.push(ys[i]); }
    rowOf[i] = row; last = ys[i];
  }
  const rows = row + 1;
  const TOP = 85, BOTTOM = 400;
  const step = rows > 1 ? (BOTTOM - TOP) / (rows - 1) : 0;
  const px = xs.map((x) => 30 + Math.min(1, Math.max(0, x)) * 260);
  // Inside a row, circles never closer than a circle and its name: the game
  // packs a full back right against a centre back, which on this pitch put
  // one picture over the other.
  const GAP = 56, LEFT = 30, RIGHT = 290;
  for (let r = 0; r < rows; r++) {
    const idx = all.map((_, i) => i).filter((i) => rowOf[i] === r).sort((a, b) => px[a] - px[b]);
    if (idx.length < 2) continue;
    const gap = Math.min(GAP, (RIGHT - LEFT) / (idx.length - 1));
    for (let k = 1; k < idx.length; k++) px[idx[k]] = Math.max(px[idx[k]], px[idx[k - 1]] + gap);
    const over = px[idx[idx.length - 1]] - RIGHT;
    if (over > 0) for (const i of idx) px[i] -= over;
    for (let k = idx.length - 2; k >= 0; k--) px[idx[k]] = Math.min(px[idx[k]], px[idx[k + 1]] - gap);
    const under = LEFT - px[idx[0]];
    if (under > 0) for (const i of idx) px[i] += under;
  }
  return all.map((_, i) => {
    const base = rows > 1 ? TOP + rowOf[i] * step : 240;
    const nudge = (ys[i] - rowTop[rowOf[i]]) * 380 * 0.5;
    return [Math.round(px[i]), Math.round(Math.min(405, base + nudge))];
  });
}

/**
 * The name under a player's circle. Normally the surname; but when the game cut
 * the name ("Kelvin P", "Filipe Sa" — the badge sits over the rest) and nothing
 * completed it, the surname is a stub of one to three letters, and the first
 * name says more.
 */
export function pitchLabel(name: string): string | undefined {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return undefined;
  const last = parts[parts.length - 1].replace(/[.|]/g, "");
  return last.length <= 3 ? parts.slice(0, -1).join(" ") : undefined;
}

/** A person's outline on grey, for a player with no picture (as chat apps do). */
function Silhouette() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 rounded-full" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#cfd8dc" />
      <clipPath id="pes-sil"><circle cx="12" cy="12" r="12" /></clipPath>
      <g clipPath="url(#pes-sil)" fill="white">
        <circle cx="12" cy="9.6" r="4.3" />
        <ellipse cx="12" cy="21.8" rx="7.9" ry="6.7" />
      </g>
    </svg>
  );
}

/** A bench player's picture, or the outline when there is none or it fails to load. */
function BenchAvatar({ photo }: { photo?: string }) {
  const [failed, setFailed] = useState(false);
  if (!photo || failed) return <Silhouette />;
  return <img src={photo} alt="" className="h-6 w-6 shrink-0 rounded-full bg-white object-cover" loading="lazy" onError={() => setFailed(true)} />;
}

function SideBlock({ side, mine, ownPlayers, onPlayerClick, t, idBase, matchStarterIds = [], matchRatings = {} }: {
  side: PesLineupSide; mine: boolean; ownPlayers: SquadPlayer[]; onPlayerClick?: (p: SquadPlayer) => void;
  t: typeof COPY.pt; idBase: number; matchStarterIds?: number[]; matchRatings?: Record<number, number>;
}) {
  const data = useMemo(() => {
    const byId = new Map(ownPlayers.map((p) => [p.id, p]));
    // The user's eleven tied to who really started, so a misread name shows
    // the right player and his picture (see tieToStarters).
    const tied = mine && matchStarterIds.length > 0
      ? tieToStarters(
          side.starters.map((p) => ({ ...p, line: lineOf(p.position) })),
          matchStarterIds, (id) => byId.get(id)?.name, (id) => byId.get(id)?.positionPtBr)
      : side.starters.map((p) => p.playerId);
    const players: SquadPlayer[] = [];
    const starterIds: number[] = [];
    const positions: [number, number][] = [];
    const ratings: Record<number, number> = {};
    const extras: Record<number, { badge?: { text: string; color: string }; captain?: boolean; label?: string }> = {};
    const where = spots(side.starters);
    side.starters.forEach((p, i) => {
      // The user's own players keep their real id (click opens their card);
      // everyone else gets a stand-in id of their own.
      const ownId = tied[i];
      const id = mine && ownId != null && byId.has(ownId) ? ownId : idBase - i;
      const own = mine ? byId.get(id) : undefined;
      // A name the reader cut or misread gives way to the squad's own.
      const name = own && p.playerId !== id ? own.name : p.name;
      players.push({
        id, name, age: 0,
        position: own?.position ?? "Midfielder",
        positionPtBr: lineOf(p.position),
        photo: own?.photo || p.photo || "",
        number: p.number ?? own?.number,
      });
      starterIds.push(id);
      positions.push(where[i]);
      // The match's own rating wins: it is the one the user checked.
      const r = mine && matchRatings[id] > 0 ? matchRatings[id] : p.rating;
      if (r != null) ratings[id] = r;
      extras[id] = { badge: { text: `${p.position} ${p.overall ?? "–"}`, color: badgeColor(p.position) }, captain: p.captain, label: pitchLabel(name) };
    });
    return { players, starterIds, positions, ratings, extras, byId };
  }, [side, mine, ownPlayers, idBase, matchStarterIds, matchRatings]);

  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-black text-white">
            {side.team || "?"}
            {side.formation ? <span className="ml-2 text-xs font-bold text-white/40">{side.formation}</span> : null}
          </p>
          {side.coach && <p className="truncate text-[11px] text-white/40">{t.coach}: {side.coach}</p>}
        </div>
        {mine && <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-emerald-300" style={{ background: "rgba(16,185,129,0.12)" }}>{t.yours}</span>}
      </div>
      <FootballPitch
        players={data.players}
        starterIds={data.starterIds}
        slotPositions={data.positions}
        ratings={data.ratings}
        extras={data.extras}
        silhouettes
        onPlayerClick={mine && onPlayerClick ? (p) => { const own = data.byId.get(p.id); if (own) onPlayerClick(own); } : undefined}
        className="w-full"
      />
      {side.bench.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-white/30">{t.bench}</p>
          <div className="space-y-1">
            {side.bench.map((p, i) => {
              const own = mine && p.playerId != null ? data.byId.get(p.playerId) : undefined;
              const photo = own?.photo || p.photo;
              return (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <BenchAvatar photo={photo} />
                  <span className="w-8 text-center text-[10px] font-bold" style={{ color: badgeColor(p.position) }}>{p.position}</span>
                  <span className="flex-1 truncate text-white/75">{p.name}</span>
                  <span className="font-bold text-white/60">{p.overall ?? "–"}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function PesLineupsPanel({ lineups, ownPlayers = [], onPlayerClick, starterIds, ratings }: {
  lineups: PesLineups;
  ownPlayers?: SquadPlayer[];
  onPlayerClick?: (p: SquadPlayer) => void;
  /** The match's own starters, to tie a misread eleven to the right players. */
  starterIds?: number[];
  /** The match's ratings by squad id. */
  ratings?: Record<number, number>;
}) {
  const [lang] = useLang();
  const t = COPY[lang as keyof typeof COPY] ?? COPY.pt;
  return (
    <div className="rounded-2xl p-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-white/30">{t.title}</p>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <SideBlock side={lineups.home} mine={lineups.mySide === "home"} ownPlayers={ownPlayers} onPlayerClick={onPlayerClick} t={t} idBase={-1000} matchStarterIds={starterIds} matchRatings={ratings} />
        <SideBlock side={lineups.away} mine={lineups.mySide === "away"} ownPlayers={ownPlayers} onPlayerClick={onPlayerClick} t={t} idBase={-2000} matchStarterIds={starterIds} matchRatings={ratings} />
      </div>
    </div>
  );
}
