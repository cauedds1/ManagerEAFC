import { useState, useEffect, useMemo, useRef } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type SquadResult, type PositionPtBr, type PositionGroup } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { FORMATION_GROUPS, DEFAULT_FORMATION, type FormationKey } from "@/lib/formations";

const G = "#00e676";
const G_RGB = "0,230,118";
const GOLD = "#ffd24a";
const GOLD_RGB = "255,210,74";
const MY_ID = -1;
const SECTOR_ORDER: Record<PositionPtBr, number> = { GOL: 0, DEF: 1, MID: 2, ATA: 3 };

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

const POS_MAP: Record<string, { group: PositionGroup; pt: PositionPtBr }> = {
  GK: { group: "Goalkeeper", pt: "GOL" },
  CB: { group: "Defender", pt: "DEF" }, LB: { group: "Defender", pt: "DEF" }, RB: { group: "Defender", pt: "DEF" },
  CDM: { group: "Midfielder", pt: "MID" }, CM: { group: "Midfielder", pt: "MID" }, CAM: { group: "Midfielder", pt: "MID" },
  LW: { group: "Attacker", pt: "ATA" }, RW: { group: "Attacker", pt: "ATA" }, CF: { group: "Attacker", pt: "ATA" }, ST: { group: "Attacker", pt: "ATA" },
};

const T = {
  pt: { heading: "Elenco", players: "jogadores", years: "anos", noClub: "Selecione um clube ao criar a carreira para ver o elenco", empty: "Nenhum jogador encontrado", loadErr: "Não foi possível carregar o elenco", you: "Você", starters: "Titulares", related: "Relacionados", formation: "Formação" },
  en: { heading: "Squad", players: "players", years: "y.o.", noClub: "Pick a club when creating the career to see the squad", empty: "No players found", loadErr: "Couldn't load the squad", you: "You", starters: "Starters", related: "Squad", formation: "Formation" },
  de: { heading: "Kader", players: "Spieler", years: "J.", noClub: "Wähle bei der Karriereerstellung einen Verein, um den Kader zu sehen", empty: "Keine Spieler gefunden", loadErr: "Kader konnte nicht geladen werden", you: "Du", starters: "Startelf", related: "Kader", formation: "Formation" },
  es: { heading: "Plantilla", players: "jugadores", years: "años", noClub: "Elige un club al crear la carrera para ver la plantilla", empty: "No se encontraron jugadores", loadErr: "No se pudo cargar la plantilla", you: "Tú", starters: "Titulares", related: "Plantilla", formation: "Formación" },
};

function ovrStyle(ovr: number): { bg: string; color: string } {
  if (ovr >= 84) return { bg: "rgba(168,85,247,0.2)", color: "#c084fc" };
  if (ovr >= 75) return { bg: "rgba(16,185,129,0.2)", color: "#34d399" };
  if (ovr >= 65) return { bg: "rgba(255,255,255,0.08)", color: "#d1d5db" };
  return { bg: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" };
}

function PlayerPhoto({ src, name, size = 38, ring }: { src: string; name: string; size?: number; ring?: string }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(!src);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!error ? (
        <img src={src} alt={name} style={{ width: size, height: size, objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity 0.2s" }} onLoad={() => setLoaded(true)} onError={() => setError(true)} />
      ) : (
        <svg viewBox="0 0 40 40" style={{ width: size * 0.62, height: size * 0.62, color: "rgba(255,255,255,0.15)" }} fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
        </svg>
      )}
    </div>
  );
}

function OvrBadge({ ovr }: { ovr: number }) {
  const s = ovrStyle(ovr);
  return <span style={{ fontSize: 12, fontWeight: 900, padding: "2px 8px", borderRadius: 7, background: s.bg, color: s.color, flexShrink: 0, minWidth: 30, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{ovr}</span>;
}

function PlayerRow({ player, years, me, youLabel, ovr, onClick, selected }: { player: SquadPlayer; years: string; me?: boolean; youLabel: string; ovr?: number; onClick?: () => void; selected?: boolean }) {
  const pos = POS_STYLE[player.positionPtBr] ?? POS_STYLE.MID;
  if (me) {
    return (
      <div onClick={onClick} className={selected ? "pulse-swap" : undefined} style={{ gridColumn: "1 / -1", cursor: onClick ? "pointer" : "default", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 14, background: `linear-gradient(135deg, rgba(${GOLD_RGB},0.2), rgba(${GOLD_RGB},0.05))`, border: `2px solid rgba(${GOLD_RGB},${selected ? 0.9 : 0.6})`, boxShadow: `0 0 ${selected ? 32 : 24}px rgba(${GOLD_RGB},${selected ? 0.32 : 0.18})` }}>
        <PlayerPhoto src={player.photo} name={player.name} size={46} ring={GOLD} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "white", fontSize: 15, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</span>
            <span style={{ fontSize: 9, fontWeight: 900, color: "#1a1206", background: GOLD, padding: "2px 7px", borderRadius: 6, flexShrink: 0, textTransform: "uppercase", letterSpacing: "0.06em" }}>★ {youLabel}</span>
          </div>
          {player.age > 0 && <p style={{ color: `rgba(${GOLD_RGB},0.75)`, fontSize: 11, marginTop: 2, fontWeight: 600 }}>{player.age} {years}</p>}
        </div>
        <span style={{ fontSize: 12, fontWeight: 800, padding: "3px 10px", borderRadius: 7, background: `rgba(${GOLD_RGB},0.18)`, color: GOLD, flexShrink: 0, border: `1px solid rgba(${GOLD_RGB},0.4)` }}>{player.positionPtBr}</span>
      </div>
    );
  }
  return (
    <div onClick={onClick} className={selected ? "pulse-swap" : undefined} style={{ cursor: onClick ? "pointer" : "default", display: "flex", alignItems: "center", gap: 9, padding: "7px 10px", borderRadius: 11, background: selected ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.04)", border: selected ? `1.5px solid rgba(${G_RGB},0.55)` : "1px solid rgba(255,255,255,0.06)" }}>
      <PlayerPhoto src={player.photo} name={player.name} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ color: "white", fontSize: 12.5, fontWeight: 600, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</p>
        {player.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5, marginTop: 1 }}>{player.age} {years}</p>}
      </div>
      {ovr != null && <OvrBadge ovr={ovr} />}
      <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: pos.bg, color: pos.color, flexShrink: 0 }}>{player.positionPtBr}</span>
    </div>
  );
}

function ovrCacheKey(id: number) { return `fc_player_ovr_${id}`; }
function readCachedOvr(id: number): number | null {
  try { const v = localStorage.getItem(ovrCacheKey(id)); return v ? parseInt(v, 10) : null; } catch { return null; }
}

interface Props { career: PlayerCareer | null; lang: Lang; }

export function PlayerSquadView({ career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [formation, setFormation] = useState<FormationKey>(DEFAULT_FORMATION);
  const [overalls, setOveralls] = useState<Record<number, number>>({});
  const [starterIds, setStarterIds] = useState<(number | null)[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const fetchedRef = useRef<Set<number>>(new Set());

  const clubId = career?.clubId ?? 0;
  const clubName = career?.clubName ?? "";

  useEffect(() => {
    if (!clubId || clubId <= 0) { setSquad(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(false);
    getSquad(clubId, clubName)
      .then((res) => { if (!cancelled) setSquad(res); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [clubId, clubName]);

  // Enrich overalls from SoFIFA (same source manager uses), cached + low concurrency.
  useEffect(() => {
    const players = squad?.players ?? [];
    if (players.length === 0) return;
    const seed: Record<number, number> = {};
    for (const p of players) { const c = readCachedOvr(p.id); if (c) seed[p.id] = c; }
    if (Object.keys(seed).length) setOveralls((prev) => ({ ...prev, ...seed }));

    const missing = players.filter((p) => p.id > 0 && !seed[p.id] && !fetchedRef.current.has(p.id));
    if (missing.length === 0) return;
    let cancelled = false;
    let idx = 0;
    const worker = async () => {
      while (idx < missing.length && !cancelled) {
        const p = missing[idx++];
        fetchedRef.current.add(p.id);
        try {
          const res = await fetch(`/api/sofifa/player/${p.id}?name=${encodeURIComponent(p.name)}&club=${encodeURIComponent(clubName)}&pos=${encodeURIComponent(p.positionPtBr)}`);
          if (res.ok) {
            const d = (await res.json()) as { overall?: number };
            if (d?.overall && d.overall > 0) {
              try { localStorage.setItem(ovrCacheKey(p.id), String(d.overall)); } catch { /* ignore */ }
              if (!cancelled) setOveralls((prev) => ({ ...prev, [p.id]: d.overall as number }));
            }
          }
        } catch { /* ignore */ }
      }
    };
    Promise.all([worker(), worker(), worker()]).catch(() => {});
    return () => { cancelled = true; };
  }, [squad, clubName]);

  const myPlayer = useMemo<SquadPlayer | null>(() => {
    if (!career?.playerName) return null;
    const m = POS_MAP[career.position ?? ""] ?? { group: "Midfielder" as PositionGroup, pt: "MID" as PositionPtBr };
    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : 0;
    return { id: MY_ID, name: career.playerName, age, position: m.group, positionPtBr: m.pt, photo: career.photo ?? "" };
  }, [career?.playerName, career?.position, career?.birthYear, career?.photo]);

  const allPlayers = useMemo<SquadPlayer[]>(() => {
    const base = squad?.players ?? [];
    return myPlayer ? [myPlayer, ...base.filter((p) => p.id !== MY_ID)] : base;
  }, [squad, myPlayer]);

  // Squad list = reserves only (starters live on the pitch, not in the list).
  // Within it: the user first (if benched), then by sector, then by overall.
  const sorted = useMemo(() => {
    // Use the controlled lineup, or the same auto-pick the pitch falls back to,
    // so the bench list always mirrors who's actually on the pitch.
    const effective = starterIds.length === 11 ? starterIds : (allPlayers.length >= 11 ? pickBestEleven(allPlayers) : []);
    const starterSet = new Set(effective.filter((x): x is number => x != null));
    const bench = allPlayers.filter((p) => !starterSet.has(p.id));
    const me = bench.find((p) => p.id === MY_ID) ?? null;
    const rest = bench.filter((p) => p.id !== MY_ID).sort((a, b) => {
      const s = (SECTOR_ORDER[a.positionPtBr] ?? 9) - (SECTOR_ORDER[b.positionPtBr] ?? 9);
      if (s !== 0) return s;
      return (overalls[b.id] ?? 0) - (overalls[a.id] ?? 0) || a.name.localeCompare(b.name);
    });
    return me ? [me, ...rest] : rest;
  }, [allPlayers, starterIds, overalls]);

  // Initialize the starting XI once a squad loads (auto-pick best eleven).
  useEffect(() => {
    if (!squad) return;
    setStarterIds(pickBestEleven(allPlayers));
    setSelectedId(null);
  }, [squad]); // eslint-disable-line react-hooks/exhaustive-deps

  // Click a player, then click another → swap them (starter↔starter or sub a
  // bench player in). The selected player pulses until the next action.
  const handleSelect = (id: number) => {
    if (selectedId == null) { setSelectedId(id); return; }
    if (selectedId === id) { setSelectedId(null); return; }
    const a = selectedId, b = id;
    setStarterIds((st) => {
      const next = [...st];
      const ai = next.indexOf(a), bi = next.indexOf(b);
      if (ai >= 0 && bi >= 0) { const tmp = next[ai]; next[ai] = next[bi]; next[bi] = tmp; }
      else if (ai >= 0) next[ai] = b;
      else if (bi >= 0) next[bi] = a;
      return next;
    });
    setSelectedId(null);
  };

  const total = allPlayers.length;
  const hasClub = clubId > 0;

  return (
    <div style={{ padding: "20px 16px 32px" }}>
      {/* Club header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        {career?.clubLogo ? (
          <img src={proxyImageUrl(career.clubLogo)} alt="" style={{ width: 40, height: 40, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
        ) : (
          <div style={{ width: 40, height: 40, borderRadius: 10, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>⚽</div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>{clubName || t.heading}</h2>
          <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 4 }}>
            {career?.clubLeague ? `${career.clubLeague} · ` : ""}{total > 0 ? `${total} ${t.players}` : t.heading}
          </p>
        </div>
      </div>

      {!hasClub && !myPlayer ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.noClub}</div>
      ) : loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(248,113,113,0.7)", fontSize: 13 }}>{t.loadErr}</div>
      ) : total === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.empty}</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
          {/* Pitch — left */}
          <div style={{ width: 360, maxWidth: "100%", flexShrink: 0 }}>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 10 }}>{t.starters} (11)</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, flexShrink: 0 }}>{t.formation}</span>
              <select value={formation} onChange={(e) => setFormation(e.target.value as FormationKey)} style={{ flex: 1, padding: "7px 10px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 12, outline: "none", colorScheme: "dark" }}>
                {FORMATION_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label} style={{ background: "#0c0c14" }}>
                    {group.formations.map((f) => <option key={f.key} value={f.key} style={{ background: "#0c0c14" }}>{f.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div style={{ height: "min(58vh, 460px)", display: "flex", justifyContent: "center" }}>
              <FootballPitch
                players={allPlayers}
                starterIds={starterIds.length === 11 ? starterIds : undefined}
                formation={formation}
                highlightedPlayerId={selectedId ?? undefined}
                highlightColor={selectedId === MY_ID ? GOLD : undefined}
                pulseHighlight
                onPlayerClick={(p) => handleSelect(p.id)}
                className="h-full w-auto"
              />
            </div>
          </div>

          {/* Squad list — right, multi-column grid to avoid endless scroll */}
          <div style={{ flex: 1, minWidth: 280 }}>
            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 10 }}>{t.related} ({sorted.length})</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(232px, 1fr))", gap: 8 }}>
              {sorted.map((p) => <PlayerRow key={p.id} player={p} years={t.years} me={p.id === MY_ID} youLabel={t.you} ovr={overalls[p.id]} onClick={() => handleSelect(p.id)} selected={selectedId === p.id} />)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
