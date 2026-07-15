import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import type { Lang } from "@/lib/i18n";
import { getSquad, getAllCachedPlayers, fetchSquadFromBackend, type SquadPlayer, type SquadResult, type PositionPtBr, type PositionGroup } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { playerApiFetch, playerRawFetch } from "@/lib/playerApi";
import { findNationalTeamByNationality, resolveNationalTeamAfId } from "@/lib/nationalTeams";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { getFormationGroupsByLang, DEFAULT_FORMATION, type FormationKey } from "@/lib/formations";
import { fetchSquadDeltas, signTeammate, releaseTeammate, deleteSquadMember, type SquadDeltas } from "@/lib/playerSquadApi";
import { PlayerClubTransferModal } from "@/components/PlayerClubTransferModal";
import { lineupFromCareerJson } from "@/lib/playerLineup";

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
  pt: { heading: "Elenco", players: "jogadores", years: "anos", noClub: "Selecione um clube ao criar a carreira para ver o elenco", empty: "Nenhum jogador encontrado", loadErr: "Não foi possível carregar o elenco", you: "Você", starters: "Titulares", related: "Relacionados", formation: "Formação", transfer: "Transferir", edit: "Editar elenco", done: "Concluir", addPlayer: "Adicionar companheiro", searchPh: "Digite o nome do jogador…", noResults: "Nenhum jogador encontrado", remove: "Remover", searching: "Buscando…" },
  en: { heading: "Squad", players: "players", years: "y.o.", noClub: "Pick a club when creating the career to see the squad", empty: "No players found", loadErr: "Couldn't load the squad", you: "You", starters: "Starters", related: "Squad", formation: "Formation", transfer: "Transfer", edit: "Edit squad", done: "Done", addPlayer: "Add teammate", searchPh: "Type a player's name…", noResults: "No players found", remove: "Remove", searching: "Searching…" },
  de: { heading: "Kader", players: "Spieler", years: "J.", noClub: "Wähle bei der Karriereerstellung einen Verein, um den Kader zu sehen", empty: "Keine Spieler gefunden", loadErr: "Kader konnte nicht geladen werden", you: "Du", starters: "Startelf", related: "Kader", formation: "Formation", transfer: "Wechsel", edit: "Kader bearbeiten", done: "Fertig", addPlayer: "Mitspieler hinzufügen", searchPh: "Spielernamen eingeben…", noResults: "Keine Spieler gefunden", remove: "Entfernen", searching: "Suche…" },
  es: { heading: "Plantilla", players: "jugadores", years: "años", noClub: "Elige un club al crear la carrera para ver la plantilla", empty: "No se encontraron jugadores", loadErr: "No se pudo cargar la plantilla", you: "Tú", starters: "Titulares", related: "Plantilla", formation: "Formación", transfer: "Transferir", edit: "Editar plantilla", done: "Listo", addPlayer: "Agregar compañero", searchPh: "Escribe el nombre del jugador…", noResults: "No se encontraron jugadores", remove: "Quitar", searching: "Buscando…" },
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

function PlayerRow({ player, years, me, youLabel, ovr, onClick, selected, onRemove, removeLabel }: { player: SquadPlayer; years: string; me?: boolean; youLabel: string; ovr?: number; onClick?: () => void; selected?: boolean; onRemove?: () => void; removeLabel?: string }) {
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
      {onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          title={removeLabel}
          style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 7, background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, lineHeight: 1, padding: 0 }}
        >×</button>
      )}
    </div>
  );
}

function ovrCacheKey(id: number) { return `fc_player_ovr_${id}`; }
function readCachedOvr(id: number): number | null {
  try { const v = localStorage.getItem(ovrCacheKey(id)); return v ? parseInt(v, 10) : null; } catch { return null; }
}

interface Props { career: PlayerCareer | null; lang: Lang; allClubs?: ClubEntry[]; onCareerUpdated?: () => void; teamContext?: "club" | "national"; }

export function PlayerSquadView({ career, lang, allClubs = [], onCareerUpdated, teamContext = "club" }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [formation, setFormation] = useState<FormationKey>(DEFAULT_FORMATION);
  const [overalls, setOveralls] = useState<Record<number, number>>({});
  const [starterIds, setStarterIds] = useState<(number | null)[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const fetchedRef = useRef<Set<number>>(new Set());

  const careerId = career?.id ?? 0;
  // In national context, the "team" is the national side — its real current
  // squad loads from the same api-football-backed cache as clubs, by team id.
  const national = teamContext === "national";
  const clubId = national ? (career?.nationalTeamId ?? 0) : (career?.clubId ?? 0);
  const clubName = national ? (career?.nationalTeamName ?? "") : (career?.clubName ?? "");
  // A club exists when there's a real id OR a custom-club name (clubId=0).
  const hasClub = clubId > 0 || clubName.trim().length > 0;
  // Squad deltas for an id-less selection get a scoped name so they can never
  // collide with a custom CLUB that happens to share the name (key name:peru).
  const deltaName = national && clubId <= 0 ? `${clubName} (Seleção)` : clubName;

  // Manual squad edits: added teammates + removed base players, scoped to this
  // career + club, persisted in the DB so they survive across devices/seasons.
  const [deltas, setDeltas] = useState<SquadDeltas>({ added: [], removedIds: [], members: [] });
  const refetchDeltas = useCallback(async () => {
    if (!careerId || !hasClub) { setDeltas({ added: [], removedIds: [], members: [] }); return; }
    setDeltas(await fetchSquadDeltas(careerId, clubId, deltaName));
  }, [careerId, clubId, clubName, hasClub]);
  useEffect(() => { void refetchDeltas(); }, [refetchDeltas]);
  const added = deltas.added;
  const removedSet = useMemo(() => new Set(deltas.removedIds), [deltas.removedIds]);

  // Transfer + edit UI state.
  const [showTransfer, setShowTransfer] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SquadPlayer[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);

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

  // Retroactive id resolution: careers that saved a national team before the
  // server resolver existed (or while the API key was down) have a name but
  // id 0 — try once per mount to resolve and persist so the auto-squad and the
  // real federation crest start working. -1 (explicitly ended) is left alone.
  const resolveTriedRef = useRef(false);
  useEffect(() => {
    if (!national || resolveTriedRef.current) return;
    const name = (career?.nationalTeamName ?? "").trim();
    if (!careerId || !name || (career?.nationalTeamId ?? 0) !== 0) return;
    resolveTriedRef.current = true;
    void (async () => {
      // Saved names are localized ("Escócia") — map back to the English name
      // the resolver searches with; unknown/custom names go through as-is.
      const entry = findNationalTeamByNationality(name);
      const resolved = await resolveNationalTeamAfId(entry?.en ?? name);
      if (!resolved) return;
      try {
        await playerRawFetch(`/api/player/careers/${careerId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nationalTeamId: resolved.id, nationalTeamLogo: resolved.logo }),
        });
        onCareerUpdated?.();
      } catch { /* retried on next visit */ }
    })();
  }, [national, careerId, career?.nationalTeamName, career?.nationalTeamId]);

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
    const base = (squad?.players ?? []).filter((p) => p.id !== MY_ID && !removedSet.has(p.id));
    // Added teammates not already present in the base roster.
    const baseIds = new Set(base.map((p) => p.id));
    const extras = added.filter((p) => !baseIds.has(p.id));
    const roster = [...base, ...extras];
    return myPlayer ? [myPlayer, ...roster] : roster;
  }, [squad, myPlayer, added, removedSet]);

  // Persist squad strength (avg/max OVR + size) to the career so the AI
  // narrative knows whether the player is the squad's star. Fires once the
  // sofifa overalls are enriched enough, and only when the values change.
  const persistedAvgRef = useRef<number>(-1);
  useEffect(() => {
    // CLUB squad strength only — viewing the national roster must never stamp
    // its (usually elite) OVRs over the club's numbers used by the AI narrative.
    if (national || !careerId || !clubId) return;
    const rated = allPlayers.filter((p) => p.id !== MY_ID).map((p) => overalls[p.id]).filter((o): o is number => o != null && o > 0);
    if (rated.length < 5) return;
    const avg = Math.round(rated.reduce((a, b) => a + b, 0) / rated.length);
    const max = Math.max(...rated);
    const size = allPlayers.filter((p) => p.id !== MY_ID).length;
    if (avg === persistedAvgRef.current) return;
    if (career?.squadAvgOvr === avg && career?.squadMaxOvr === max && career?.squadSize === size) { persistedAvgRef.current = avg; return; }
    persistedAvgRef.current = avg;
    void playerApiFetch(`/player/careers/${careerId}`, { method: "PATCH", body: JSON.stringify({ squadAvgOvr: avg, squadMaxOvr: max, squadSize: size }) }).catch(() => {});
  }, [overalls, allPlayers, careerId, clubId, career?.squadAvgOvr, career?.squadMaxOvr, career?.squadSize]);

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

  // True after the user rearranged the XI by hand; blocks auto re-seeding and
  // gates persistence. Switching team/context is not a user edit — unlock
  // re-seeding so the other side's saved XI (or auto-pick) can load. Declared
  // (and reset) BEFORE the seed effect so the flag is already clear when a
  // team switch re-seeds in the same effect pass.
  const lineupDirtyRef = useRef(false);
  useEffect(() => { lineupDirtyRef.current = false; }, [clubId, clubName, national]);

  // Seed/refresh the starting XI as the roster materializes. Manual national
  // rosters arrive via DELTAS (after — or entirely without — the base squad
  // fetch: an id-less selection keeps squad === null forever), so seeding only
  // on `squad` left starterIds stale/empty there and tap-to-swap dead. The
  // saved lineup for THIS context (club and national XIs are stored
  // separately) wins when every id is still in the roster; otherwise auto-pick.
  // A user-touched arrangement is never clobbered (dirty flag, reset on team
  // switch below).
  useEffect(() => {
    if (!squad && !national) return;          // club waits for the base squad
    if (allPlayers.length === 0) return;
    if (lineupDirtyRef.current) return;       // user's arrangement wins
    const saved = lineupFromCareerJson(national ? career?.nationalLineupJson : career?.lineupJson);
    if (saved && saved.starterIds.length === 11) {
      const ids = new Set(allPlayers.map((p) => p.id));
      if (saved.starterIds.every((id) => id != null && ids.has(id))) {
        setFormation(saved.formation ?? DEFAULT_FORMATION);
        setStarterIds([...saved.starterIds]);
        setSelectedId(null);
        return;
      }
    }
    setStarterIds(pickBestEleven(allPlayers));
    setSelectedId(null);
  }, [squad, allPlayers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist lineup edits to the career (default XI for new matches). Only after
  // a user touch — the auto-pick seed must not overwrite a saved lineup. Club
  // and national XIs go to separate fields so toggling contexts never clobbers.
  useEffect(() => {
    if (!lineupDirtyRef.current || !careerId) return;
    if (starterIds.length !== 11 || !starterIds.some((x) => x != null)) return;
    const field = national ? "nationalLineupJson" : "lineupJson";
    const handle = setTimeout(() => {
      void playerApiFetch(`/player/careers/${careerId}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: JSON.stringify({ formation, starterIds }) }),
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(handle);
  }, [formation, starterIds, careerId, national]);

  // Click a player, then click another → swap them (starter↔starter or sub a
  // bench player in). The selected player pulses until the next action.
  const handleSelect = (id: number) => {
    if (selectedId == null) { setSelectedId(id); return; }
    if (selectedId === id) { setSelectedId(null); return; }
    lineupDirtyRef.current = true;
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

  // Funnel search (Feature B): local cache first, then the global DB search —
  // same source the manager uses. Excludes players already in the roster.
  const rosterIds = useMemo(() => new Set(allPlayers.map((p) => p.id)), [allPlayers]);
  useEffect(() => {
    if (!editMode) return;
    const q = search.trim();
    if (q.length < 2) { setResults([]); setSearchBusy(false); return; }
    let cancelled = false;
    setSearchBusy(true);
    const lower = q.toLowerCase();
    const local = getAllCachedPlayers().filter((p) => p.name.toLowerCase().includes(lower)).slice(0, 25);
    setResults(local.filter((p) => !rosterIds.has(p.id)).slice(0, 12));
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/players/search?q=${encodeURIComponent(q)}`);
          if (!res.ok || cancelled) return;
          const data = (await res.json()) as { players?: SquadPlayer[] };
          const remote = (data.players ?? []).map((p) => ({ ...p, photo: p.photo || (p.id > 0 ? `https://media.api-sports.io/football/players/${p.id}.png` : "") }));
          const merged = new Map<number, SquadPlayer>();
          for (const p of [...local, ...remote]) { if (!rosterIds.has(p.id)) merged.set(p.id, p); }
          if (!cancelled) setResults(Array.from(merged.values()).slice(0, 12));
        } catch { /* ignore */ }
        finally { if (!cancelled) setSearchBusy(false); }
      })();
    }, 280);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [search, editMode, rosterIds]);

  const handleAdd = useCallback(async (p: SquadPlayer) => {
    if (!careerId || !hasClub) return;
    await signTeammate(careerId, clubId, deltaName, { ...p, photo: proxyImageUrl(p.photo) }, { season: career?.currentSeason });
    setSearch("");
    setResults([]);
    void refetchDeltas();
  }, [careerId, clubId, clubName, career?.currentSeason, refetchDeltas]);

  const handleRemove = useCallback(async (id: number) => {
    if (!careerId || !hasClub || id === MY_ID) return;
    const p = allPlayers.find((x) => x.id === id);
    if (!p) return;
    // A manually-added player is dropped outright; a base player is hidden via
    // a "removed" delta so it can be restored later.
    const addedMember = deltas.members.find((m) => m.externalId === id && m.kind === "added");
    if (addedMember) await deleteSquadMember(careerId, addedMember.id);
    else await releaseTeammate(careerId, clubId, deltaName, p, { season: career?.currentSeason });
    void refetchDeltas();
  }, [careerId, clubId, clubName, career?.currentSeason, allPlayers, deltas.members, refetchDeltas]);

  const handleTransferred = useCallback(() => {
    setShowTransfer(false);
    setEditMode(false);
    onCareerUpdated?.();
  }, [onCareerUpdated]);

  const total = allPlayers.length;

  return (
    <div style={{ padding: "20px 16px 32px" }}>
      {/* Team header — club or national side */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        {(() => {
          // In the national context the crest + subtitle follow the selection, not
          // the club. The saved crest may be a raw api-sports URL, which the CDN
          // refuses to serve to browsers — always route it through the proxy.
          const teamLogo = national ? proxyImageUrl(career?.nationalTeamLogo ?? "") : (career?.clubLogo ?? "");
          const leaguePart = national ? "" : (career?.clubLeague ? `${career.clubLeague} · ` : "");
          return (
            <>
              {teamLogo ? (
                <img src={/^(https?:|data:|blob:)/.test(teamLogo) ? teamLogo : proxyImageUrl(teamLogo)} alt="" style={{ width: 40, height: 40, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
              ) : (
                <div style={{ width: 40, height: 40, borderRadius: 10, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{national ? "🏳️" : "⚽"}</div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>{clubName || t.heading}</h2>
                <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 4 }}>
                  {leaguePart}{total > 0 ? `${total} ${t.players}` : t.heading}
                </p>
              </div>
            </>
          );
        })()}

        {/* Transfer + Edit controls */}
        {career && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {hasClub && (
              <button
                onClick={() => { setEditMode((v) => !v); setSearch(""); setResults([]); setSelectedId(null); }}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, background: editMode ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.05)", border: editMode ? `1px solid rgba(${G_RGB},0.45)` : "1px solid rgba(255,255,255,0.1)", color: editMode ? G : "rgba(255,255,255,0.65)" }}
              >
                {editMode ? (
                  <><svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>{t.done}</>
                ) : (
                  <><svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>{t.edit}</>
                )}
              </button>
            )}
            {/* Club transfers don't exist on the national side — you don't transfer to Brazil. */}
            {!national && (
              <button
                onClick={() => setShowTransfer(true)}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G }}
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>
                {t.transfer}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Some selections have no api-football id yet → no auto roster; say so
          instead of showing a silently empty squad. */}
      {national && clubId <= 0 && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 12, background: "rgba(56,189,248,0.06)", border: "1px solid rgba(56,189,248,0.2)", color: "rgba(255,255,255,0.55)", fontSize: 12, lineHeight: 1.5 }}>
          {lang === "en" ? "Automatic roster is unavailable for this national team — use Edit squad to add the call-ups manually."
            : lang === "de" ? "Automatischer Kader für dieses Nationalteam nicht verfügbar — füge die Spieler manuell hinzu."
            : lang === "es" ? "La plantilla automática no está disponible para esta selección — añade los convocados manualmente."
            : "Elenco automático indisponível para esta seleção — use Editar elenco para adicionar os convocados manualmente."}
        </div>
      )}

      {/* Valid national id but the roster came back empty — the data source
          (api-football key) is down/inactive on the server. Say so and offer a
          retry instead of a silently empty pitch. */}
      {national && clubId > 0 && !loading && (squad?.players?.length ?? 0) === 0 && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 12, background: "rgba(56,189,248,0.06)", border: "1px solid rgba(56,189,248,0.2)", color: "rgba(255,255,255,0.55)", fontSize: 12, lineHeight: 1.5, display: "flex", flexDirection: "column", gap: 8 }}>
          <span>
            {lang === "en" ? "Couldn't load this national team's current roster — the data source may be temporarily unavailable. You can retry or add the call-ups manually via Edit squad."
              : lang === "de" ? "Der aktuelle Kader dieses Nationalteams konnte nicht geladen werden — die Datenquelle ist evtl. vorübergehend nicht verfügbar. Versuche es erneut oder füge die Spieler manuell hinzu."
              : lang === "es" ? "No se pudo cargar la plantilla actual de esta selección — la fuente de datos puede estar temporalmente no disponible. Reintenta o añade los convocados manualmente."
              : "Não foi possível carregar o elenco atual desta seleção — a fonte de dados pode estar temporariamente indisponível. Tente novamente ou adicione os convocados manualmente em Editar elenco."}
          </span>
          <button
            onClick={() => {
              setLoading(true);
              void fetchSquadFromBackend(clubId)
                .then((res) => { if (res && res.players.length > 0) setSquad(res); })
                .finally(() => setLoading(false));
            }}
            style={{ alignSelf: "flex-start", padding: "7px 14px", borderRadius: 9, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.35)", color: "#38bdf8", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {lang === "en" ? "Retry" : lang === "de" ? "Erneut versuchen" : lang === "es" ? "Reintentar" : "Tentar novamente"}
          </button>
        </div>
      )}

      {/* Edit mode: funnel-search to add a teammate (exactly like the manager) */}
      {editMode && hasClub && (
        <div style={{ marginBottom: 16, padding: "14px 14px 12px", borderRadius: 14, background: `rgba(${G_RGB},0.04)`, border: `1px solid rgba(${G_RGB},0.16)` }}>
          <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: G, marginBottom: 9 }}>{t.addPlayer}</p>
          <div style={{ position: "relative" }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPh}
              autoFocus
              style={{ width: "100%", padding: "10px 13px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 13, outline: "none", boxSizing: "border-box" }}
            />
            {search.trim().length >= 2 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 5, maxHeight: 280, overflowY: "auto" }}>
                {results.length === 0 ? (
                  <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, padding: "10px 4px" }}>{searchBusy ? t.searching : t.noResults}</p>
                ) : results.map((p) => {
                  const pos = POS_STYLE[p.positionPtBr] ?? POS_STYLE.MID;
                  return (
                    <button key={p.id} onClick={() => handleAdd(p)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer", textAlign: "left", width: "100%" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.03)")}>
                      <PlayerPhoto src={proxyImageUrl(p.photo)} name={p.name} size={32} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ color: "white", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                        {p.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5, marginTop: 1 }}>{p.age} {t.years}</p>}
                      </div>
                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: pos.bg, color: pos.color, flexShrink: 0 }}>{p.positionPtBr}</span>
                      <span style={{ color: G, fontSize: 18, fontWeight: 700, flexShrink: 0, lineHeight: 1 }}>+</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {!hasClub ? (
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
              <select value={formation} onChange={(e) => { lineupDirtyRef.current = true; setFormation(e.target.value as FormationKey); }} style={{ flex: 1, padding: "7px 10px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 12, outline: "none", colorScheme: "dark" }}>
                {getFormationGroupsByLang(lang).map((group) => (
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
              {sorted.map((p) => <PlayerRow key={p.id} player={p} years={t.years} me={p.id === MY_ID} youLabel={t.you} ovr={overalls[p.id]} onClick={() => handleSelect(p.id)} selected={selectedId === p.id} onRemove={editMode && p.id !== MY_ID ? () => handleRemove(p.id) : undefined} removeLabel={t.remove} />)}
            </div>
          </div>
        </div>
      )}

      {showTransfer && career && (
        <PlayerClubTransferModal
          career={career}
          allClubs={allClubs}
          lang={lang}
          onClose={() => setShowTransfer(false)}
          onTransferred={handleTransferred}
        />
      )}
    </div>
  );
}
