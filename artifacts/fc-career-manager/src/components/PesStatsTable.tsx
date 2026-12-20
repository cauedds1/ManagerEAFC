import { useMemo, useState } from "react";
import { getAllPlayerOverrides } from "@/lib/playerStatsStorage";
import { getMatches } from "@/lib/matchStorage";
import type { SquadPlayer } from "@/lib/squadCache";
import { useLang } from "@/hooks/useLang";
import { migratePositionOverride } from "@/lib/squadCache";
import {
  PES_FIELDS, PES_GROUPS, PES_GROUP_LABEL, aggregatePes, formatPes, pesLabel,
  type PesGroup, type PesField,
} from "@/lib/pesStats";

/**
 * The squad's season stats in PES mode: one tab per PES group, one column per
 * field PES records. Built from the match records alone — EA FC's derived
 * columns (xG, key passes, duels…) have no PES source and are not shown.
 */
interface Props {
  careerId: string;
  seasonId: string;
  allPlayers: SquadPlayer[];
  matchesOverride?: ReturnType<typeof getMatches>;
  onPlayerProfile?: (player: SquadPlayer) => void;
}

const UI = {
  pt: { player: "Jogador", games: "J", rating: "Nota", none: "Nenhuma partida registrada nesta temporada.", allComps: "Todas as competições" },
  en: { player: "Player", games: "G", rating: "Rating", none: "No match recorded this season.", allComps: "All competitions" },
  de: { player: "Spieler", games: "Sp", rating: "Note", none: "Keine Spiele in dieser Saison.", allComps: "Alle Wettbewerbe" },
  es: { player: "Jugador", games: "PJ", rating: "Nota", none: "Ningún partido registrado esta temporada.", allComps: "Todas las competiciones" },
} as const;

export function PesStatsTable({ careerId, seasonId, allPlayers, matchesOverride, onPlayerProfile }: Props) {
  const [lang] = useLang();
  const u = UI[lang as keyof typeof UI] ?? UI.pt;
  const [group, setGroup] = useState<PesGroup>("attack");
  const [sortKey, setSortKey] = useState<string>("goalsTotal");
  const [asc, setAsc] = useState(false);
  const [competition, setCompetition] = useState("");

  const overrides = useMemo(() => getAllPlayerOverrides(careerId), [careerId]);
  const allMatches = useMemo(() => matchesOverride ?? getMatches(seasonId), [matchesOverride, seasonId]);
  const competitions = useMemo(
    () => [...new Set(allMatches.map((m) => m.tournament).filter(Boolean) as string[])].sort(),
    [allMatches],
  );
  const matches = useMemo(
    () => (competition ? allMatches.filter((m) => m.tournament === competition) : allMatches),
    [allMatches, competition],
  );

  const rows = useMemo(() => allPlayers.map((p) => {
    const played = matches.filter((m) => m.starterIds.includes(p.id) || m.subIds.includes(p.id));
    const lines = played.map((m) => m.playerStats?.[p.id]);
    const ratings = lines.map((s) => s?.rating).filter((r): r is number => typeof r === "number" && r > 0);
    const ov = overrides[p.id];
    return {
      player: p,
      pos: (migratePositionOverride(ov?.positionOverride) ?? p.positionPtBr) as string,
      games: played.length,
      rating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      totals: aggregatePes(lines),
    };
  }).filter((r) => r.games > 0), [allPlayers, matches, overrides]);

  const fields: PesField[] = PES_FIELDS.filter((f) => f.group === group);
  const visible = group === "keeper" ? rows.filter((r) => r.pos === "GOL") : rows;

  const sorted = useMemo(() => {
    const val = (r: typeof rows[number]): number =>
      sortKey === "games" ? r.games
        : sortKey === "rating" ? (r.rating ?? -1)
        : (r.totals[sortKey as keyof typeof r.totals] ?? -1);
    return [...visible].sort((a, b) => (asc ? 1 : -1) * (val(a) - val(b)) || a.player.name.localeCompare(b.player.name));
  }, [visible, sortKey, asc]);

  const sortBy = (k: string) => {
    if (k === sortKey) setAsc((v) => !v);
    else { setSortKey(k); setAsc(false); }
  };
  const pickGroup = (g: PesGroup) => {
    setGroup(g);
    const first = PES_FIELDS.find((f) => f.group === g);
    setSortKey(first ? String(first.key) : "games");
    setAsc(false);
  };

  const th = (k: string, label: string, left = false) => (
    <th
      key={k}
      onClick={() => sortBy(k)}
      className={`px-2 py-2 text-[10px] font-bold uppercase tracking-wider cursor-pointer select-none whitespace-nowrap ${left ? "text-left" : "text-center"}`}
      style={{ color: sortKey === k ? "var(--club-primary)" : "rgba(255,255,255,0.35)" }}
    >
      {label}{sortKey === k ? (asc ? " ↑" : " ↓") : ""}
    </th>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {PES_GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => pickGroup(g)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={{
              background: group === g ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.04)",
              border: group === g ? "1px solid rgba(var(--club-primary-rgb),0.35)" : "1px solid rgba(255,255,255,0.07)",
              color: group === g ? "var(--club-primary)" : "rgba(255,255,255,0.5)",
            }}
          >
            {PES_GROUP_LABEL[g][lang] ?? PES_GROUP_LABEL[g].pt}
          </button>
        ))}
        {competitions.length > 1 && (
          <select
            value={competition}
            onChange={(e) => setCompetition(e.target.value)}
            className="ml-auto text-xs rounded-lg px-2 py-1.5"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.7)" }}
          >
            <option value="">{u.allComps}</option>
            {competitions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="text-white/30 text-xs py-6 text-center">{u.none}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                {th("name", u.player, true)}
                {th("games", u.games)}
                {th("rating", u.rating)}
                {fields.map((f) => th(String(f.key), pesLabel(f, lang)))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr
                  key={r.player.id}
                  onClick={() => onPlayerProfile?.(r.player)}
                  className={onPlayerProfile ? "cursor-pointer hover:bg-white/[0.03]" : ""}
                  style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}
                >
                  <td className="px-2 py-2 text-left">
                    <span className="text-white/85 font-semibold text-xs">{r.player.name}</span>
                    <span className="text-white/30 text-[10px] ml-1.5">{r.pos}</span>
                  </td>
                  <td className="px-2 py-2 text-center text-white/70 tabular-nums text-xs">{r.games}</td>
                  <td className="px-2 py-2 text-center tabular-nums text-xs" style={{ color: "#a78bfa" }}>{r.rating != null ? r.rating.toFixed(1) : "—"}</td>
                  {fields.map((f) => (
                    <td key={String(f.key)} className="px-2 py-2 text-center text-white/70 tabular-nums text-xs">
                      {formatPes(f, r.totals[f.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
