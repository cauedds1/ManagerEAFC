import { useState, useEffect, useMemo, useRef } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type PositionPtBr, type PositionGroup } from "@/lib/squadCache";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { getFormationGroupsByLang, DEFAULT_FORMATION, type FormationKey } from "@/lib/formations";
import type { SavedLineup } from "@/lib/playerLineup";
import { TeammateGoalsEditor, type TeamGoal } from "@/components/PlayerTeammateGoals";
import { fetchSquadDeltas } from "@/lib/playerSquadApi";
import { ratingTier } from "@/lib/ratingScale";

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
  pt: { starters: "Titulares", bench: "Banco", autofill: "Preencher auto", you: "Você", formation: "Formação", years: "anos", noClub: "Selecione um clube na carreira para escalar", myPerf: "Registrar meu desempenho", teammateGoals: "Gols do companheiro", swap: "Trocar", swapWait: "Escolha…", swapTip: "Selecione um jogador do banco para trocar", swapHow: "Como foi essa movimentação?", swapRotation: "🔄 Rotação (pré-jogo)", swapSub: "↩ Substituição", swapMin: "Em que minuto entrou?", swapConfirm: "Confirmar", cancel: "Cancelar", cameOn: "Entrou aos", rating: "Nota", min: "min", tapHint: "Toque num jogador: você abre seu desempenho, um companheiro registra gol + assistência. Use Trocar para mexer na escalação." },
  en: { starters: "Starters", bench: "Bench", autofill: "Auto-fill", you: "You", formation: "Formation", years: "y.o.", noClub: "Set a club on the career to pick a lineup", myPerf: "Register my performance", teammateGoals: "Teammate goals", swap: "Swap", swapWait: "Choose…", swapTip: "Pick a bench player to swap", swapHow: "How was this movement?", swapRotation: "🔄 Rotation (pre-match)", swapSub: "↩ Substitution", swapMin: "What minute did they come on?", swapConfirm: "Confirm", cancel: "Cancel", cameOn: "On at", rating: "Rating", min: "min", tapHint: "Tap a player: you open your performance, a teammate logs goal + assist. Use Swap to change the lineup." },
  de: { starters: "Startelf", bench: "Bank", autofill: "Auto-füllen", you: "Du", formation: "Formation", years: "J.", noClub: "Wähle einen Verein, um aufzustellen", myPerf: "Meine Leistung erfassen", teammateGoals: "Tore des Mitspielers", swap: "Tauschen", swapWait: "Wählen…", swapTip: "Wähle einen Bankspieler zum Tauschen", swapHow: "Wie war diese Bewegung?", swapRotation: "🔄 Rotation (vor Spiel)", swapSub: "↩ Auswechslung", swapMin: "In welcher Minute eingewechselt?", swapConfirm: "Bestätigen", cancel: "Abbrechen", cameOn: "Rein in", rating: "Note", min: "Min", tapHint: "Tippe einen Spieler: du öffnest deine Leistung, ein Mitspieler erfasst Tor + Vorlage. Nutze Tauschen zum Ändern." },
  es: { starters: "Titulares", bench: "Banca", autofill: "Autocompletar", you: "Tú", formation: "Formación", years: "años", noClub: "Elige un club en la carrera para alinear", myPerf: "Registrar mi desempeño", teammateGoals: "Goles del compañero", swap: "Cambiar", swapWait: "Elige…", swapTip: "Elige un jugador de la banca para cambiar", swapHow: "¿Cómo fue este movimiento?", swapRotation: "🔄 Rotación (pre-partido)", swapSub: "↩ Sustitución", swapMin: "¿En qué minuto entró?", swapConfirm: "Confirmar", cancel: "Cancelar", cameOn: "Entró al", rating: "Nota", min: "min", tapHint: "Toca un jugador: tú abres tu desempeño, un compañero registra gol + asistencia. Usa Cambiar para mover la alineación." },
};

function Photo({ src, name, size = 32, ring }: { src: string; name: string; size?: number; ring?: string }) {
  const [err, setErr] = useState(!src);
  // Reset the fallback when the source changes — the selected-player card reuses
  // this instance across players, so a stale error would hide a valid photo.
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!err ? <img src={src} alt={name} style={{ width: size, height: size, objectFit: "cover" }} onError={() => setErr(true)} />
        : <svg viewBox="0 0 40 40" style={{ width: size * 0.6, color: "rgba(255,255,255,0.15)" }} fill="currentColor"><circle cx="20" cy="14" r="7" /><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" /></svg>}
    </div>
  );
}

interface Props {
  career: PlayerCareer | null;
  lang: Lang;
  onPoolChange?: (players: SquadPlayer[]) => void;
  goalCountById?: Record<number, number>;
  teamGoals: Record<number, TeamGoal[]>;
  onTeamGoalsChange: (scorerId: number, goals: TeamGoal[]) => void;
  teamRatings: Record<number, number>;
  onTeamRatingChange: (playerId: number, rating: number) => void;
  onTeamMinutesChange?: (minutes: Record<number, number>) => void;
  onOpenMyPerf: () => void;
  myRating?: number;
  /** The lineup this match was saved/drafted with — restored instead of the auto XI. */
  initialLineup?: SavedLineup | null;
  /** The career's default XI (Squad tab) — seeds NEW matches when every id is present. */
  defaultLineup?: SavedLineup | null;
  /** Fired whenever formation/starters/subs change so the parent can persist them. */
  onLineupChange?: (lineup: SavedLineup) => void;
  /** Emit the auto-seeded lineup too (new matches). Edits only emit after a user touch. */
  emitInitialLineup?: boolean;
  /** Club vs national side — picks which squad (and id) to load. */
  teamContext?: "club" | "national";
}

function ratingColor(r: number) { r = ratingTier(r); return r >= 8 ? "#22c55e" : r >= 7 ? "#84cc16" : r >= 6 ? "#eab308" : r > 0 ? "#f87171" : "rgba(255,255,255,0.35)"; }

export function MatchLineupEditor({ career, lang, onPoolChange, goalCountById, teamGoals, onTeamGoalsChange, teamRatings, onTeamRatingChange, onTeamMinutesChange, onOpenMyPerf, myRating, initialLineup, defaultLineup, onLineupChange, emitInitialLineup, teamContext = "club" }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadPlayer[]>([]);
  const [formation, setFormation] = useState<FormationKey>(initialLineup?.formation ?? DEFAULT_FORMATION);
  const [starterIds, setStarterIds] = useState<(number | null)[]>(
    initialLineup && initialLineup.starterIds.length > 0
      ? [...initialLineup.starterIds, ...Array(Math.max(0, 11 - initialLineup.starterIds.length)).fill(null)].slice(0, 11)
      : Array(11).fill(null),
  );
  // A user touched the lineup (swap/auto-fill/formation) — gates emissions on edit.
  const lineupDirtyRef = useRef(false);

  // Manager-identical pitch interaction state.
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [swapMode, setSwapMode] = useState(false);
  const [swapChoice, setSwapChoice] = useState<{ pitchPlayerId: number; benchPlayerId: number } | null>(null);
  const [askMinute, setAskMinute] = useState(false);
  const [subMinute, setSubMinute] = useState("");
  // Players who came ON as a substitution → on-minute (badge + minutes calc).
  const [subs, setSubs] = useState<Record<number, number>>(initialLineup?.subs ?? {});
  // Players who came OFF as a substitution → off-minute (minutes calc).
  const [subOff, setSubOff] = useState<Record<number, number>>(initialLineup?.subOff ?? {});

  const national = teamContext === "national";
  const clubId = national ? (career?.nationalTeamId ?? 0) : (career?.clubId ?? 0);
  const clubName = national ? (career?.nationalTeamName ?? "") : (career?.clubName ?? "");
  const hasClub = clubId > 0 || clubName.trim().length > 0;
  // Same delta scoping as PlayerSquadView for id-less selections.
  const deltaName = national && clubId <= 0 ? `${clubName} (Seleção)` : clubName;

  // Effective squad: base roster (real clubs) − released + signed teammates.
  // Custom clubs (clubId=0) build their squad purely from signings.
  useEffect(() => {
    if (!hasClub) { setSquad([]); return; }
    let cancelled = false;
    void (async () => {
      try {
        const base = clubId > 0 ? (await getSquad(clubId, clubName)).players : [];
        const deltas = career?.id ? await fetchSquadDeltas(career.id, clubId, deltaName) : { added: [], removedIds: [] };
        if (cancelled) return;
        const removed = new Set(deltas.removedIds);
        const baseIds = new Set(base.map((p) => p.id));
        setSquad([...base.filter((p) => !removed.has(p.id)), ...deltas.added.filter((p) => !baseIds.has(p.id))]);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [clubId, clubName, hasClub, career?.id]);

  const myPlayer = useMemo<SquadPlayer | null>(() => {
    if (!career?.playerName) return null;
    const m = POS_MAP[career.position ?? ""] ?? { group: "Midfielder" as PositionGroup, pt: "MID" as PositionPtBr };
    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : 0;
    return { id: MY_ID, name: career.playerName, age, position: m.group, positionPtBr: m.pt, photo: career.photo ?? "" };
  }, [career?.playerName, career?.position, career?.birthYear, career?.photo]);

  const pool = useMemo(() => (myPlayer ? [myPlayer, ...squad.filter((p) => p.id !== MY_ID)] : squad), [squad, myPlayer]);
  const starterSet = useMemo(() => new Set(starterIds.filter((x): x is number => x != null)), [starterIds]);
  const bench = useMemo(() => {
    const list = pool.filter((p) => !starterSet.has(p.id));
    const me = list.find((p) => p.id === MY_ID) ?? null;
    const rest = list.filter((p) => p.id !== MY_ID).sort((a, b) => (SECTOR_ORDER[a.positionPtBr] ?? 9) - (SECTOR_ORDER[b.positionPtBr] ?? 9) || a.name.localeCompare(b.name));
    return me ? [me, ...rest] : rest;
  }, [pool, starterSet]);

  // Seed the XI once the squad is loaded: a restored lineup wins; otherwise the
  // career's default lineup (when every id is still in the squad); else auto-pick.
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || pool.length < 11) return;
    const ids = new Set(pool.map((p) => p.id));
    if (starterIds.some((x) => x != null)) {
      seededRef.current = true;
      // A DRAFT lineup made at a previous club may reference players no longer
      // in the squad — reseed instead of showing broken slots. Saved matches
      // (emitInitialLineup=false) keep their historical XI untouched.
      if (emitInitialLineup && !starterIds.every((id) => id == null || ids.has(id))) {
        setStarterIds(pickBestEleven(pool));
        setSubs({});
        setSubOff({});
      }
      return;
    }
    seededRef.current = true;
    if (defaultLineup && defaultLineup.starterIds.length === 11) {
      if (defaultLineup.starterIds.every((id) => id != null && ids.has(id))) {
        setFormation(defaultLineup.formation ?? DEFAULT_FORMATION);
        setStarterIds([...defaultLineup.starterIds]);
        return;
      }
    }
    setStarterIds(pickBestEleven(pool));
  }, [pool, starterIds, defaultLineup, emitInitialLineup]);

  // Surface lineup changes so the parent can persist them with the match. On
  // edits of old matches (emitInitialLineup=false) only user touches emit —
  // the auto-seeded XI must not overwrite what the match was saved with.
  useEffect(() => {
    if (!onLineupChange) return;
    if (!emitInitialLineup && !lineupDirtyRef.current) return;
    if (!starterIds.some((x) => x != null)) return;
    onLineupChange({ formation, starterIds, subs, subOff });
  }, [formation, starterIds, subs, subOff, onLineupChange, emitInitialLineup]);

  // Surface the pool to the parent (assist candidates for teammate goals).
  useEffect(() => { onPoolChange?.(pool); }, [pool, onPoolChange]);

  // Per-teammate minutes for THIS match (the manager model): a starter plays 90
  // unless subbed off (off-minute); a sub plays 90 − on-minute. Persisted so the
  // Clubs hub can count who actually played together.
  const teamMinutes = useMemo(() => {
    const mins: Record<number, number> = {};
    for (const id of starterIds) {
      if (id == null || id === MY_ID) continue;
      mins[id] = subs[id] != null ? Math.max(0, 90 - subs[id]) : 90;
    }
    for (const [idStr, off] of Object.entries(subOff)) {
      const id = Number(idStr);
      if (id === MY_ID) continue;
      mins[id] = off;
    }
    return mins;
  }, [starterIds, subs, subOff]);
  useEffect(() => { onTeamMinutesChange?.(teamMinutes); }, [teamMinutes, onTeamMinutesChange]);

  const autoFill = () => { if (pool.length) { lineupDirtyRef.current = true; setStarterIds(pickBestEleven(pool)); } };

  // ── Selection + swap, mirroring the manager pitch exactly ──
  const handleSwap = (targetId: number) => {
    const sourceId = selectedId;
    lineupDirtyRef.current = true;
    setSwapMode(false);
    if (sourceId === null || sourceId === targetId) { setSelectedId(null); return; }
    const sourceSlot = starterIds.indexOf(sourceId);
    const targetSlot = starterIds.indexOf(targetId);
    const sourceOnPitch = sourceSlot !== -1;
    const targetOnPitch = targetSlot !== -1;

    if (sourceOnPitch && targetOnPitch) {
      const next = [...starterIds];
      next[sourceSlot] = targetId;
      next[targetSlot] = sourceId;
      setStarterIds(next);
      setSelectedId(null);
    } else if (!sourceOnPitch && !targetOnPitch) {
      setSelectedId(null);
    } else {
      const pitchPlayerId = sourceOnPitch ? sourceId : targetId;
      const benchPlayerId = sourceOnPitch ? targetId : sourceId;
      setSwapChoice({ pitchPlayerId, benchPlayerId });
      setSelectedId(null);
    }
  };

  const applySwapIn = (record: boolean) => {
    if (!swapChoice) return;
    lineupDirtyRef.current = true;
    const { pitchPlayerId, benchPlayerId } = swapChoice;
    const slotIdx = starterIds.indexOf(pitchPlayerId);
    if (slotIdx === -1) { setSwapChoice(null); setAskMinute(false); return; }
    const next = [...starterIds];
    next[slotIdx] = benchPlayerId;
    setStarterIds(next);
    const m = Math.max(0, Math.min(120, parseInt(subMinute, 10) || 0));
    setSubs((prev) => {
      const np = { ...prev };
      delete np[pitchPlayerId];
      if (record && m > 0) np[benchPlayerId] = m;
      else delete np[benchPlayerId];
      return np;
    });
    setSubOff((prev) => {
      const np = { ...prev };
      delete np[benchPlayerId]; // the incoming player is no longer "off"
      if (record && m > 0) np[pitchPlayerId] = m; // outgoing came off at minute m
      else delete np[pitchPlayerId];
      return np;
    });
    setSelectedId(benchPlayerId);
    setSwapChoice(null);
    setAskMinute(false);
    setSubMinute("");
  };

  const clickPlayer = (id: number) => {
    if (swapMode) { handleSwap(id); return; }
    setSelectedId((prev) => prev === id ? null : id);
  };

  const ratings = useMemo(() => {
    const r: Record<number, number> = { ...teamRatings };
    if (myRating && myRating > 0) r[MY_ID] = myRating;
    return Object.keys(r).length ? r : undefined;
  }, [myRating, teamRatings]);
  const selPlayer = selectedId != null ? pool.find((p) => p.id === selectedId) ?? null : null;

  if (!hasClub) {
    return <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, textAlign: "center", padding: "16px 0" }}>{t.noClub}</p>;
  }

  return (
    <div className="space-y-3">
      {/* Dedicated "my performance" entry (separate from the pitch click). */}
      <button type="button" onClick={onOpenMyPerf} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold"
        style={{ background: `rgba(${GOLD_RGB},0.14)`, color: GOLD, border: `1px solid rgba(${GOLD_RGB},0.4)` }}>
        ⭐ {t.myPerf}{myRating && myRating > 0 ? ` · ${myRating.toFixed(1)}` : ""}
      </button>

      <p className="text-white/35 text-[11px] leading-snug">{t.tapHint}</p>

      {/* Header: Titulares + auto-fill */}
      <div className="flex items-center justify-between">
        <p className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.starters} ({starterSet.size})</p>
        <button type="button" onClick={autoFill} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold" style={{ background: `rgba(${G_RGB},0.14)`, color: G, border: `1px solid rgba(${G_RGB},0.3)` }}>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          {t.autofill}
        </button>
      </div>

      {/* Formation */}
      <div className="flex items-center gap-2">
        <span className="text-white/35 text-xs flex-shrink-0">{t.formation}</span>
        <select value={formation} onChange={(e) => { lineupDirtyRef.current = true; setFormation(e.target.value as FormationKey); }} className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}>
          {getFormationGroupsByLang(lang).map((group) => (
            <optgroup key={group.label} label={group.label} style={{ background: "#0c0c14" }}>
              {group.formations.map((f) => <option key={f.key} value={f.key} style={{ background: "#0c0c14" }}>{f.label}</option>)}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Pitch + bench */}
      <div className="flex gap-2" style={{ height: "min(46vh, 320px)" }}>
        <div className="relative h-full flex-shrink-0">
          <FootballPitch
            players={pool}
            starterIds={starterIds}
            formation={formation}
            ratings={ratings}
            highlightedPlayerId={selectedId ?? undefined}
            highlightColor={selectedId === MY_ID ? GOLD : undefined}
            pulseHighlight
            onPlayerClick={(p) => clickPlayer(p.id)}
            className="h-full w-auto"
          />

          {/* Floating swap button — top-right, only when a player is selected. */}
          {selectedId !== null && !swapChoice && (
            <button type="button" onClick={() => setSwapMode((m) => !m)}
              className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all z-10"
              style={{
                background: swapMode ? `rgba(${G_RGB},0.25)` : "rgba(0,0,0,0.55)",
                border: swapMode ? `1px solid rgba(${G_RGB},0.6)` : "1px solid rgba(255,255,255,0.15)",
                color: swapMode ? G : "rgba(255,255,255,0.6)",
                backdropFilter: "blur(6px)",
              }}
              title={t.swapTip}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 16V4m0 0L3 8m4-4l4 4" /><path d="M17 8v12m0 0l4-4m-4 4l-4-4" />
              </svg>
              {swapMode ? t.swapWait : t.swap}
            </button>
          )}

          {/* Swap choice popup — covers the pitch only. */}
          {swapChoice && (() => {
            const pp = pool.find((p) => p.id === swapChoice.pitchPlayerId);
            const bp = pool.find((p) => p.id === swapChoice.benchPlayerId);
            return (
              <div className="absolute inset-0 flex items-center justify-center z-20" style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)", borderRadius: 12 }}>
                <div className="rounded-2xl p-4 flex flex-col gap-3 w-48" style={{ background: "rgba(15,15,25,0.97)", border: "1px solid rgba(255,255,255,0.12)" }}>
                  <p className="text-white/70 text-xs font-semibold text-center leading-tight">
                    {pp?.name.split(" ").pop()} ↔ {bp?.name.split(" ").pop()}
                  </p>
                  {!askMinute ? (
                    <>
                      <p className="text-white/30 text-[10px] text-center -mt-1">{t.swapHow}</p>
                      <button type="button" onClick={() => applySwapIn(false)} className="w-full py-2 rounded-xl text-xs font-bold" style={{ background: `rgba(${G_RGB},0.15)`, color: G, border: `1px solid rgba(${G_RGB},0.3)` }}>{t.swapRotation}</button>
                      <button type="button" onClick={() => { setSubMinute(""); setAskMinute(true); }} className="w-full py-2 rounded-xl text-xs font-bold" style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>{t.swapSub}</button>
                      <button type="button" onClick={() => { setSwapChoice(null); setAskMinute(false); }} className="text-white/25 text-[10px] text-center hover:text-white/50">{t.cancel}</button>
                    </>
                  ) : (
                    <>
                      <p className="text-white/40 text-[10px] text-center -mt-1">{t.swapMin}</p>
                      <input type="number" min={1} max={120} value={subMinute} onChange={(e) => setSubMinute(e.target.value)} placeholder="'"
                        className="w-full text-center text-lg font-bold px-2 py-1.5 rounded-xl text-white" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }} />
                      <button type="button" onClick={() => applySwapIn(true)} className="w-full py-2 rounded-xl text-xs font-bold" style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.85)", border: "1px solid rgba(255,255,255,0.15)" }}>{t.swapConfirm}</button>
                      <button type="button" onClick={() => setAskMinute(false)} className="text-white/25 text-[10px] text-center hover:text-white/50">{t.cancel}</button>
                    </>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Bench */}
        <div className="flex-1 min-w-0 flex flex-col">
          <p className="text-white/35 text-[10px] font-bold uppercase tracking-wider mb-1.5">{t.bench} ({bench.length})</p>
          <div className="flex-1 overflow-y-auto pr-1 space-y-1.5" style={{ scrollbarWidth: "none" as const }}>
            {bench.map((p) => {
              const me = p.id === MY_ID;
              const selected = selectedId === p.id;
              const swapTarget = swapMode && !selected;
              const goals = goalCountById?.[p.id] ?? 0;
              const pos = POS_STYLE[p.positionPtBr] ?? POS_STYLE.MID;
              return (
                <div key={p.id} onClick={() => clickPlayer(p.id)} className={selected ? "pulse-swap" : undefined}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 9px", borderRadius: 10, cursor: "pointer",
                    background: me ? `rgba(${GOLD_RGB},0.12)` : selected ? `rgba(${G_RGB},0.16)` : swapTarget ? `rgba(${G_RGB},0.08)` : "rgba(255,255,255,0.04)",
                    border: me ? `1.5px solid rgba(${GOLD_RGB},0.55)` : selected ? `1.5px solid rgba(${G_RGB},0.55)` : swapTarget ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.06)" }}>
                  <Photo src={p.photo} name={p.name} size={30} ring={me ? GOLD : undefined} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}{me ? ` · ${t.you}` : ""}</p>
                    {p.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>{p.age} {t.years}</p>}
                  </div>
                  {goals > 0 && <span style={{ fontSize: 10, fontWeight: 800, color: G, flexShrink: 0 }}>⚽{goals > 1 ? `×${goals}` : ""}</span>}
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 5, background: me ? `rgba(${GOLD_RGB},0.18)` : pos.bg, color: me ? GOLD : pos.color, flexShrink: 0 }}>{p.positionPtBr}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected player card — appears below the pitch, manager-style. */}
      {selPlayer && (() => {
        const me = selPlayer.id === MY_ID;
        const pos = POS_STYLE[selPlayer.positionPtBr] ?? POS_STYLE.MID;
        const subMin = subs[selPlayer.id];
        return (
          <div className="rounded-2xl overflow-hidden" style={{ border: me ? `1px solid rgba(${GOLD_RGB},0.3)` : `1px solid rgba(${G_RGB},0.25)`, background: me ? `rgba(${GOLD_RGB},0.05)` : `rgba(${G_RGB},0.04)` }}>
            <div className="flex items-center gap-2.5 px-3 py-2.5">
              <Photo src={selPlayer.photo} name={selPlayer.name} size={34} ring={me ? GOLD : undefined} />
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm truncate">{selPlayer.name}{me ? ` · ${t.you}` : ""}</p>
                <div className="flex items-center gap-2">
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 5, background: me ? `rgba(${GOLD_RGB},0.18)` : pos.bg, color: me ? GOLD : pos.color }}>{selPlayer.positionPtBr}</span>
                  {subMin > 0 && <span className="text-white/40 text-[10px]">↩ {t.cameOn} {subMin}{t.min}</span>}
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="w-7 h-7 flex items-center justify-center text-white/30 hover:text-white/70">×</button>
            </div>

            <div className="px-3 pb-3">
              {me ? (
                <button type="button" onClick={onOpenMyPerf} className="w-full py-2.5 rounded-xl text-sm font-bold" style={{ background: `rgba(${GOLD_RGB},0.14)`, color: GOLD, border: `1px solid rgba(${GOLD_RGB},0.4)` }}>
                  ⭐ {t.myPerf}
                </button>
              ) : (
                <div className="space-y-3">
                  {/* Teammate rating */}
                  {(() => {
                    const rv = teamRatings[selPlayer.id] ?? 0;
                    const rc = ratingColor(rv);
                    return (
                      <div className="rounded-xl px-3 py-2.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.rating}</span>
                          <span className="tabular-nums font-black text-base" style={{ color: rc }}>{rv > 0 ? rv.toFixed(1) : "—"}</span>
                        </div>
                        <input type="range" min={0} max={10} step={0.1} value={rv} onChange={(e) => onTeamRatingChange(selPlayer.id, parseFloat(e.target.value))} className="w-full" style={{ accentColor: rc }} />
                      </div>
                    );
                  })()}
                  <TeammateGoalsEditor
                    goals={teamGoals[selPlayer.id] ?? []}
                    onChange={(goals) => onTeamGoalsChange(selPlayer.id, goals)}
                    assistOptions={pool.filter((p) => p.id !== selPlayer.id).map((p) => ({ id: p.id, name: p.id === MY_ID ? `${p.name} · ${t.you}` : p.name }))}
                    lang={lang}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
