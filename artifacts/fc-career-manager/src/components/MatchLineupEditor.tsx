import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type PositionPtBr, type PositionGroup } from "@/lib/squadCache";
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
  pt: { starters: "Titulares", bench: "Banco", autofill: "Preencher auto", you: "Você", formation: "Formação", years: "anos", noClub: "Selecione um clube na carreira para escalar", yourMinutes: "Sua minutagem", fullMatch: "Jogo todo", subOff: "Saí aos", subOn: "Entrei aos", min: "min" },
  en: { starters: "Starters", bench: "Bench", autofill: "Auto-fill", you: "You", formation: "Formation", years: "y.o.", noClub: "Set a club on the career to pick a lineup", yourMinutes: "Your minutes", fullMatch: "Full match", subOff: "Off at", subOn: "On at", min: "min" },
  de: { starters: "Startelf", bench: "Bank", autofill: "Auto-füllen", you: "Du", formation: "Formation", years: "J.", noClub: "Wähle einen Verein, um aufzustellen", yourMinutes: "Deine Minuten", fullMatch: "Ganzes Spiel", subOff: "Raus in", subOn: "Rein in", min: "Min" },
  es: { starters: "Titulares", bench: "Banca", autofill: "Autocompletar", you: "Tú", formation: "Formación", years: "años", noClub: "Elige un club en la carrera para alinear", yourMinutes: "Tus minutos", fullMatch: "Completo", subOff: "Salí al", subOn: "Entré al", min: "min" },
};

function Photo({ src, name, size = 32, ring }: { src: string; name: string; size?: number; ring?: string }) {
  const [err, setErr] = useState(!src);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!err ? <img src={src} alt={name} style={{ width: size, height: size, objectFit: "cover" }} onError={() => setErr(true)} />
        : <svg viewBox="0 0 40 40" style={{ width: size * 0.6, color: "rgba(255,255,255,0.15)" }} fill="currentColor"><circle cx="20" cy="14" r="7" /><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" /></svg>}
    </div>
  );
}

type SubType = "none" | "off" | "on";

interface Props { career: PlayerCareer | null; lang: Lang; initialMinutes?: number; onMinutesChange?: (minutes: number) => void; }

export function MatchLineupEditor({ career, lang, initialMinutes, onMinutesChange }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadPlayer[]>([]);
  const [formation, setFormation] = useState<FormationKey>(DEFAULT_FORMATION);
  const [starterIds, setStarterIds] = useState<(number | null)[]>(Array(11).fill(null));
  const [sel, setSel] = useState<{ type: "player"; id: number } | { type: "slot"; index: number } | null>(null);

  // Minutes are derived from the player's substitution: full match = 90,
  // subbed off at M = M, came on at M = 90 - M.
  const [subType, setSubType] = useState<SubType>(() => (initialMinutes != null && initialMinutes < 90 ? "off" : "none"));
  const [subMinute, setSubMinute] = useState<number>(() => (initialMinutes != null && initialMinutes < 90 ? initialMinutes : 60));
  const myMinutes = subType === "none" ? 90 : subType === "off" ? Math.max(0, Math.min(120, subMinute)) : Math.max(0, 90 - Math.max(0, Math.min(90, subMinute)));
  useEffect(() => { onMinutesChange?.(myMinutes); }, [myMinutes, onMinutesChange]);

  const clubId = career?.clubId ?? 0;
  const clubName = career?.clubName ?? "";

  useEffect(() => {
    if (!clubId || clubId <= 0) { setSquad([]); return; }
    let cancelled = false;
    getSquad(clubId, clubName).then((r) => { if (!cancelled) setSquad(r.players); }).catch(() => {});
    return () => { cancelled = true; };
  }, [clubId, clubName]);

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

  const place = (id: number, slot: number) => setStarterIds((st) => {
    const next = [...st];
    const old = next.indexOf(id); if (old >= 0) next[old] = null;
    next[slot] = id; return next;
  });
  const swap = (a: number, b: number) => setStarterIds((st) => {
    const next = [...st]; const ai = next.indexOf(a), bi = next.indexOf(b);
    if (ai >= 0 && bi >= 0) { const tmp = next[ai]; next[ai] = next[bi]; next[bi] = tmp; }
    else if (ai >= 0) next[ai] = b; else if (bi >= 0) next[bi] = a;
    return next;
  });

  const clickPlayer = (id: number) => {
    if (!sel) { setSel({ type: "player", id }); return; }
    if (sel.type === "slot") { place(id, sel.index); setSel(null); return; }
    if (sel.id === id) { setSel(null); return; }
    swap(sel.id, id); setSel(null);
  };
  const clickSlot = (index: number) => {
    if (!sel) { setSel({ type: "slot", index }); return; }
    if (sel.type === "player") { place(sel.id, index); setSel(null); return; }
    setSel({ type: "slot", index });
  };
  const autoFill = () => { if (pool.length) { setStarterIds(pickBestEleven(pool)); setSel(null); } };

  const selPlayerId = sel?.type === "player" ? sel.id : undefined;
  const pendingSlot = sel?.type === "slot" ? sel.index : null;

  if (!clubId || clubId <= 0) {
    return <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, textAlign: "center", padding: "16px 0" }}>{t.noClub}</p>;
  }

  return (
    <div className="space-y-3">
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
        <select value={formation} onChange={(e) => setFormation(e.target.value as FormationKey)} className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}>
          {FORMATION_GROUPS.map((group) => (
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
            highlightedPlayerId={selPlayerId}
            highlightColor={selPlayerId === MY_ID ? GOLD : undefined}
            pulseHighlight
            pendingSlotIndex={pendingSlot}
            onPlayerClick={(p) => clickPlayer(p.id)}
            onEmptySlotClick={clickSlot}
            className="h-full w-auto"
          />
        </div>
        {/* Bench */}
        <div className="flex-1 min-w-0 flex flex-col">
          <p className="text-white/35 text-[10px] font-bold uppercase tracking-wider mb-1.5">{t.bench} ({bench.length})</p>
          <div className="flex-1 overflow-y-auto pr-1 space-y-1.5" style={{ scrollbarWidth: "none" as const }}>
            {bench.map((p) => {
              const me = p.id === MY_ID;
              const selected = selPlayerId === p.id;
              const pos = POS_STYLE[p.positionPtBr] ?? POS_STYLE.MID;
              return (
                <div key={p.id} onClick={() => clickPlayer(p.id)} className={selected ? "pulse-swap" : undefined}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 9px", borderRadius: 10, cursor: "pointer",
                    background: me ? `rgba(${GOLD_RGB},0.12)` : selected ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.04)",
                    border: me ? `1.5px solid rgba(${GOLD_RGB},0.55)` : selected ? `1.5px solid rgba(${G_RGB},0.55)` : "1px solid rgba(255,255,255,0.06)" }}>
                  <Photo src={p.photo} name={p.name} size={30} ring={me ? GOLD : undefined} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}{me ? ` · ${t.you}` : ""}</p>
                    {p.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>{p.age} {t.years}</p>}
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 5, background: me ? `rgba(${GOLD_RGB},0.18)` : pos.bg, color: me ? GOLD : pos.color, flexShrink: 0 }}>{p.positionPtBr}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Your minutes (auto-detected from substitution) */}
      <div className="rounded-xl px-3 py-2.5" style={{ background: `rgba(${GOLD_RGB},0.07)`, border: `1px solid rgba(${GOLD_RGB},0.22)` }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold" style={{ color: GOLD }}>⏱ {t.yourMinutes}</span>
          <span className="text-sm font-black tabular-nums" style={{ color: GOLD }}>{myMinutes}&apos;</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(["none", "off", "on"] as SubType[]).map((st) => {
            const active = subType === st;
            const label = st === "none" ? t.fullMatch : st === "off" ? t.subOff : t.subOn;
            return (
              <button key={st} type="button" onClick={() => setSubType(st)} className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                style={{ background: active ? `rgba(${GOLD_RGB},0.18)` : "rgba(255,255,255,0.05)", color: active ? GOLD : "rgba(255,255,255,0.4)", border: active ? `1px solid rgba(${GOLD_RGB},0.4)` : "1px solid rgba(255,255,255,0.08)" }}>
                {label}
              </button>
            );
          })}
          {subType !== "none" && (
            <div className="flex items-center gap-1.5 ml-auto">
              <input type="number" min={1} max={120} value={subMinute} onChange={(e) => setSubMinute(parseInt(e.target.value, 10) || 0)}
                className="w-14 px-2 py-1.5 rounded-lg text-white text-sm text-center" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }} />
              <span className="text-white/35 text-xs">{t.min}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
