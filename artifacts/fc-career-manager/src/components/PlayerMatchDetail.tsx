import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer, PlayerMatch } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type PositionGroup, type PositionPtBr } from "@/lib/squadCache";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { DEFAULT_FORMATION } from "@/lib/formations";
import { proxyImageUrl } from "@/lib/proxyImage";
import { lineupFromEventsJson } from "@/lib/playerLineup";

const G = "#00e676";
const G_RGB = "0,230,118";
const GOLD = "#ffd24a";
const GOLD_RGB = "255,210,74";
const MY_ID = -1;

type Side = "home" | "away";
interface Scorer { name: string; minute: number; side: Side; you?: boolean }
interface PerfGoal { id?: string; minute?: string | number; type?: string }
interface TeamGoal { id?: string; minute?: string | number; type?: string; assistId?: number | null }

const POS_MAP: Record<string, { group: PositionGroup; pt: PositionPtBr }> = {
  GK: { group: "Goalkeeper", pt: "GOL" },
  CB: { group: "Defender", pt: "DEF" }, LB: { group: "Defender", pt: "DEF" }, RB: { group: "Defender", pt: "DEF" },
  CDM: { group: "Midfielder", pt: "MID" }, CM: { group: "Midfielder", pt: "MID" }, CAM: { group: "Midfielder", pt: "MID" },
  LW: { group: "Attacker", pt: "ATA" }, RW: { group: "Attacker", pt: "ATA" }, CF: { group: "Attacker", pt: "ATA" }, ST: { group: "Attacker", pt: "ATA" },
};
const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

const T: Record<Lang, Record<string, string>> = {
  pt: { back: "Voltar", edit: "Editar", starters: "Titulares", motm: "Jogador da partida", stats: "Estatísticas", ratings: "Notas dos jogadores", notes: "Observações", shots: "Finalizações", onTarget: "no alvo", passesL: "Passes", accuracy: "precisão", keyPasses: "Passes-chave", dribbles: "Dribles", tackles: "Divididas", recoveries: "Recuperações", losses: "Perdas", saves: "Defesas", pensSaved: "Pênaltis def.", min: "min", you: "Você", noClub: "Sem elenco para exibir", goalsAbbr: "G", assistsAbbr: "A" },
  en: { back: "Back", edit: "Edit", starters: "Starters", motm: "Man of the match", stats: "Statistics", ratings: "Player ratings", notes: "Notes", shots: "Shots", onTarget: "on target", passesL: "Passes", accuracy: "accuracy", keyPasses: "Key passes", dribbles: "Dribbles", tackles: "Tackles", recoveries: "Recoveries", losses: "Losses", saves: "Saves", pensSaved: "Pens saved", min: "min", you: "You", noClub: "No squad to show", goalsAbbr: "G", assistsAbbr: "A" },
  de: { back: "Zurück", edit: "Bearbeiten", starters: "Startelf", motm: "Spieler des Spiels", stats: "Statistiken", ratings: "Spielernoten", notes: "Notizen", shots: "Schüsse", onTarget: "aufs Tor", passesL: "Pässe", accuracy: "Quote", keyPasses: "Schlüsselpässe", dribbles: "Dribblings", tackles: "Zweikämpfe", recoveries: "Balleroberungen", losses: "Ballverluste", saves: "Paraden", pensSaved: "Geh. Elfmeter", min: "Min", you: "Du", noClub: "Kein Kader", goalsAbbr: "T", assistsAbbr: "V" },
  es: { back: "Volver", edit: "Editar", starters: "Titulares", motm: "Mejor del partido", stats: "Estadísticas", ratings: "Notas de jugadores", notes: "Notas", shots: "Tiros", onTarget: "a puerta", passesL: "Pases", accuracy: "precisión", keyPasses: "Pases clave", dribbles: "Regates", tackles: "Entradas", recoveries: "Recuperaciones", losses: "Pérdidas", saves: "Paradas", pensSaved: "Penaltis par.", min: "min", you: "Tú", noClub: "Sin plantilla", goalsAbbr: "G", assistsAbbr: "A" },
};

function ratingColor(r: number) { return r >= 8 ? "#22c55e" : r >= 7 ? "#84cc16" : r >= 6 ? "#eab308" : r > 0 ? "#f87171" : "rgba(255,255,255,0.3)"; }
function resultColor(r: string) { return r === "vitoria" ? G : r === "derrota" ? "#f87171" : "#fbbf24"; }
function resultLetter(r: string) { return r === "vitoria" ? "V" : r === "derrota" ? "D" : "E"; }
const N = (v: unknown) => { const n = parseInt(String(v ?? ""), 10); return isNaN(n) ? 0 : n; };

function Crest({ src, name, size = 60 }: { src?: string; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {!err ? <img src={proxyImageUrl(src!)} alt={name} style={{ width: size, height: size, objectFit: "contain" }} onError={() => setErr(true)} />
        : <div style={{ width: size, height: size, borderRadius: 12, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.45 }}>⚽</div>}
    </div>
  );
}

function PlayerAvatar({ src, name, size = 30, ring }: { src?: string; name: string; size?: number; ring?: string }) {
  const [err, setErr] = useState(!src);
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.06)", boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!err ? <img src={proxyImageUrl(src!)} alt={name} style={{ width: size, height: size, objectFit: "cover" }} onError={() => setErr(true)} />
        : <svg viewBox="0 0 40 40" style={{ width: size * 0.6, color: "rgba(255,255,255,0.15)" }} fill="currentColor"><circle cx="20" cy="14" r="7" /><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" /></svg>}
    </div>
  );
}

const Section = ({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) => (
  <div style={{ borderRadius: 16, padding: "16px 18px", background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
    <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 14 }}>{icon} {title}</p>
    {children}
  </div>
);

interface Props { match: PlayerMatch; career: PlayerCareer | null; lang: Lang; onClose: () => void; onEdit?: () => void }

export function PlayerMatchDetail({ match: m, career, lang, onClose, onEdit }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadPlayer[]>([]);

  const isHome = m.location !== "fora";
  const ourSide: Side = isHome ? "home" : "away";
  const rNum = parseFloat(m.rating);
  const rc = resultColor(m.result);

  const left = isHome
    ? { crest: m.clubLogo, name: m.clubName, score: m.myGoals }
    : { crest: m.opponentLogo, name: m.opponentName, score: m.opponentGoals };
  const right = isHome
    ? { crest: m.opponentLogo, name: m.opponentName, score: m.opponentGoals }
    : { crest: m.clubLogo, name: m.clubName, score: m.myGoals };

  const parsed = useMemo(() => { try { return JSON.parse(m.eventsJson || "{}") as Record<string, unknown>; } catch { return {}; } }, [m.eventsJson]);
  const perfGoals = (parsed.goals as PerfGoal[] | undefined) ?? [];
  const teamGoals = (parsed.teamGoals as Record<string, TeamGoal[]> | undefined) ?? {};
  const teamRatings = (parsed.teamRatings as Record<string, number> | undefined) ?? {};
  const oppGoals = (parsed.oppGoals as Array<{ minute?: string; name?: string }> | undefined) ?? [];
  // Names snapshotted at save time — survives transfers (current squad ≠ match squad).
  const teamNames = (parsed.teamNames as Record<string, string> | undefined) ?? {};
  const stat = (k: string) => N(parsed[k]);

  // The player as a squad entry, plus the club squad (best XI drives the pitch).
  const myPlayer = useMemo<SquadPlayer | null>(() => {
    if (!career?.playerName) return null;
    const mp = POS_MAP[career.position ?? ""] ?? { group: "Midfielder" as PositionGroup, pt: "MID" as PositionPtBr };
    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : 0;
    return { id: MY_ID, name: career.playerName, age, position: mp.group, positionPtBr: mp.pt, photo: career.photo ?? "" };
  }, [career?.playerName, career?.position, career?.birthYear, career?.photo]);

  useEffect(() => {
    if (!career?.clubId) { setSquad([]); return; }
    let cancelled = false;
    getSquad(career.clubId, career.clubName ?? "").then((r) => { if (!cancelled) setSquad(r.players.filter((p) => p.id !== MY_ID)); }).catch(() => {});
    return () => { cancelled = true; };
  }, [career?.clubId, career?.clubName]);

  const pool = useMemo(() => (myPlayer ? [myPlayer, ...squad] : squad), [myPlayer, squad]);
  // The XI the match was actually saved with (newer matches); older matches
  // fall back to the auto-picked best eleven.
  const savedLineup = useMemo(() => lineupFromEventsJson(m.eventsJson), [m.eventsJson]);
  const starterIds = useMemo(() => {
    if (savedLineup) return savedLineup.starterIds;
    return pool.length >= 11 ? pickBestEleven(pool) : undefined;
  }, [savedLineup, pool]);
  const formation = savedLineup?.formation ?? DEFAULT_FORMATION;
  const nameById = useMemo(() => {
    const map: Record<number, string> = {};
    for (const p of squad) map[p.id] = p.name;
    // The save-time snapshot wins: it reflects the squad the match was played with.
    for (const [id, nm] of Object.entries(teamNames)) if (nm) map[Number(id)] = nm;
    return map;
  }, [squad, teamNames]);
  const ratings = useMemo(() => {
    const r: Record<number, number> = {};
    for (const [id, v] of Object.entries(teamRatings)) { const n = Number(v); if (n > 0) r[Number(id)] = n; }
    if (rNum > 0) r[MY_ID] = rNum;
    return Object.keys(r).length ? r : undefined;
  }, [rNum, teamRatings]);

  // Scorers for the header (our team from goals + teamGoals; opponent from oppGoals).
  const scorers = useMemo<Scorer[]>(() => {
    const list: Scorer[] = [];
    for (const g of perfGoals) list.push({ name: career?.playerName ?? t.you, minute: N(g.minute), side: ourSide, you: true });
    for (const [idStr, arr] of Object.entries(teamGoals)) {
      const id = Number(idStr);
      const nm = id === MY_ID ? (career?.playerName ?? t.you) : (nameById[id] ?? "—");
      for (const g of arr) list.push({ name: nm, minute: N(g.minute), side: ourSide, you: id === MY_ID });
    }
    for (const g of oppGoals) list.push({ name: g.name || "—", minute: N(g.minute), side: ourSide === "home" ? "away" : "home" });
    return list.sort((a, b) => a.minute - b.minute);
  }, [perfGoals, teamGoals, oppGoals, nameById, career?.playerName, ourSide, t.you]);

  const homeScorers = scorers.filter((s) => s.side === "home");
  const awayScorers = scorers.filter((s) => s.side === "away");

  const dateLabel = (() => {
    try { return new Date(m.date + "T00:00:00").toLocaleDateString(lang === "en" ? "en-GB" : lang === "de" ? "de-DE" : lang === "es" ? "es-ES" : "pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }
    catch { return m.date; }
  })();
  const motmIsYou = (m.motm ?? "").trim().toLowerCase() === (career?.playerName ?? "").trim().toLowerCase();

  const statTiles = [
    { label: t.shots, value: stat("shots"), sub: stat("shotAccuracy") > 0 ? `${stat("shotAccuracy")}% ${t.onTarget}` : "" },
    { label: t.passesL, value: stat("passes"), sub: stat("passesAccuracy") > 0 ? `${stat("passesAccuracy")}% ${t.accuracy}` : "" },
    { label: t.keyPasses, value: stat("keyPasses"), sub: "" },
    { label: t.dribbles, value: stat("dribbles"), sub: stat("dribbleSuccess") > 0 ? `${stat("dribbleSuccess")} ✓` : "" },
    { label: t.tackles, value: stat("tackles"), sub: stat("tackleSuccess") > 0 ? `${stat("tackleSuccess")} ✓` : "" },
    { label: t.recoveries, value: stat("recoveries"), sub: "" },
    { label: t.losses, value: stat("losses"), sub: "" },
    ...(stat("saves") > 0 || stat("penaltiesSaved") > 0 ? [{ label: t.saves, value: stat("saves"), sub: stat("penaltiesSaved") > 0 ? `${stat("penaltiesSaved")} pen` : "" }] : []),
  ].filter((s) => s.value > 0 || s.label === t.shots || s.label === t.passesL || s.label === t.tackles);

  // Player ratings list: you + every teammate who has a rating or scored.
  const teammateRows = useMemo(() => {
    const goalsById: Record<number, number> = {};
    for (const [idStr, arr] of Object.entries(teamGoals)) { const id = Number(idStr); if (id !== MY_ID) goalsById[id] = (goalsById[id] ?? 0) + arr.length; }
    const ids = new Set<number>();
    for (const id of Object.keys(goalsById)) ids.add(Number(id));
    for (const [id, v] of Object.entries(teamRatings)) { if (Number(id) !== MY_ID && Number(v) > 0) ids.add(Number(id)); }
    return [...ids].map((id) => {
      const p = squad.find((x) => x.id === id);
      return { id, name: nameById[id] ?? p?.name ?? "—", photo: p?.photo, pos: p?.positionPtBr as PositionPtBr | undefined, goals: goalsById[id] ?? 0, rating: Number(teamRatings[id] ?? 0) };
    }).sort((a, b) => b.rating - a.rating || b.goals - a.goals);
  }, [teamGoals, teamRatings, squad, nameById]);

  const ScorerCol = ({ list, align }: { list: Scorer[]; align: "right" | "left" }) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, textAlign: align, minWidth: 0, flex: 1 }}>
      {list.map((s, i) => (
        <p key={i} style={{ color: "rgba(255,255,255,0.6)", fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {align === "right"
            ? <>{s.minute > 0 ? <span style={{ color: "rgba(255,255,255,0.35)" }}>{s.minute}' </span> : ""}{s.name}{s.you ? " ⚽" : ""}</>
            : <>{s.name}{s.you ? " ⚽" : ""}{s.minute > 0 ? <span style={{ color: "rgba(255,255,255,0.35)" }}> {s.minute}'</span> : ""}</>}
        </p>
      ))}
    </div>
  );

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(6,5,12,0.96)", backdropFilter: "blur(14px)", zIndex: 200, overflowY: "auto" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 1120, margin: "0 auto", padding: "18px clamp(14px, 3vw, 28px) 60px", paddingTop: "max(18px, env(safe-area-inset-top))" }}>

        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <button onClick={onClose} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
            {t.back}
          </button>
          {onEdit && (
            <button onClick={onEdit} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 15px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
              {t.edit}
            </button>
          )}
        </div>

        <div className="grid gap-5 items-start grid-cols-1 lg:grid-cols-[320px_1fr]">

            {/* LEFT: pitch */}
            <div>
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 10 }}>{t.starters}</p>
              {starterIds ? (
                <FootballPitch players={pool} starterIds={starterIds} ratings={ratings} formation={formation} highlightedPlayerId={MY_ID} highlightColor={GOLD} className="w-full" />
              ) : (
                <div style={{ borderRadius: 16, padding: "56px 16px", textAlign: "center", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.25)", fontSize: 13 }}>{t.noClub}</div>
              )}
            </div>

            {/* RIGHT: match info */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* Match header */}
              <div style={{ borderRadius: 18, overflow: "hidden", background: `linear-gradient(150deg, ${rc}14, rgba(255,255,255,0.02) 60%)`, border: "1px solid rgba(255,255,255,0.08)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "14px 18px 2px" }}>
                  <span style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: 700 }}>🏆 {[m.competition, m.stage].filter(Boolean).join(" · ") || "—"}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, textTransform: "capitalize" }}>{dateLabel}</span>
                    <span style={{ width: 22, height: 22, borderRadius: 7, background: rc + "1a", border: `1.5px solid ${rc}55`, color: rc, fontWeight: 900, fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>{resultLetter(m.result)}</span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "14px 18px 20px" }}>
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                    <Crest src={left.crest} name={left.name} size={64} />
                    <span style={{ color: "rgba(255,255,255,0.8)", fontSize: 13.5, fontWeight: 800, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{left.name || "?"}</span>
                  </div>

                  <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, minWidth: 210 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ color: "white", fontWeight: 900, fontSize: 46, lineHeight: 1 }}>{left.score}</span>
                      <span style={{ color: "rgba(255,255,255,0.2)", fontWeight: 300, fontSize: 26 }}>:</span>
                      <span style={{ color: "white", fontWeight: 900, fontSize: 46, lineHeight: 1 }}>{right.score}</span>
                    </div>
                    {(homeScorers.length > 0 || awayScorers.length > 0) && (
                      <div style={{ display: "flex", gap: 12, width: "100%", marginTop: 2 }}>
                        <ScorerCol list={homeScorers} align="right" />
                        <span style={{ width: 1, background: "rgba(255,255,255,0.08)", flexShrink: 0 }} />
                        <ScorerCol list={awayScorers} align="left" />
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                    <Crest src={right.crest} name={right.name} size={64} />
                    <span style={{ color: "rgba(255,255,255,0.8)", fontSize: 13.5, fontWeight: 800, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{right.name || "?"}</span>
                  </div>
                </div>

                {/* MOTM */}
                {m.motm?.trim() && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 18px", background: `rgba(${GOLD_RGB},0.08)`, borderTop: `1px solid rgba(${GOLD_RGB},0.22)` }}>
                    <span style={{ fontSize: 15 }}>⭐</span>
                    <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 12.5, fontWeight: 600 }}>{t.motm}</span>
                    <span style={{ marginLeft: "auto", color: "white", fontSize: 13.5, fontWeight: 800 }}>{m.motm}</span>
                    {motmIsYou && rNum > 0 && <span style={{ padding: "3px 10px", borderRadius: 8, background: GOLD, color: "#1a1206", fontWeight: 900, fontSize: 13 }}>{rNum.toFixed(1)}</span>}
                  </div>
                )}
              </div>

              {/* Statistics */}
              <Section title={t.stats} icon="📊">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10 }}>
                  {statTiles.map((s) => (
                    <div key={s.label} style={{ borderRadius: 12, padding: "12px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                      <p style={{ color: "white", fontSize: 22, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{s.value}</p>
                      <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, fontWeight: 600, marginTop: 4 }}>{s.label}</p>
                      {s.sub && <p style={{ color: `rgba(${G_RGB},0.7)`, fontSize: 10, marginTop: 2 }}>{s.sub}</p>}
                    </div>
                  ))}
                </div>
              </Section>

              {/* Player ratings */}
              <Section title={t.ratings} icon="⭐">
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {/* You */}
                  <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "9px 12px", borderRadius: 12, background: `rgba(${GOLD_RGB},0.08)`, border: `1px solid rgba(${GOLD_RGB},0.28)` }}>
                    <PlayerAvatar src={career?.photo} name={career?.playerName ?? t.you} size={34} ring={GOLD} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ color: "white", fontSize: 13.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{career?.playerName ?? t.you} <span style={{ color: GOLD, fontSize: 10, fontWeight: 800 }}>★ {t.you}</span></p>
                      <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginTop: 1 }}>
                        {myPlayer?.positionPtBr ?? "—"} · {m.minutesPlayed}{t.min}
                        {m.goals > 0 ? ` · ${m.goals}${t.goalsAbbr}` : ""}{m.assists > 0 ? ` ${m.assists}${t.assistsAbbr}` : ""}
                        {m.yellowCards > 0 ? " 🟨" : ""}{m.redCards > 0 ? " 🟥" : ""}
                      </p>
                    </div>
                    <span style={{ minWidth: 44, textAlign: "center", padding: "6px 8px", borderRadius: 9, background: ratingColor(rNum) + "1f", border: `1.5px solid ${ratingColor(rNum)}55`, color: ratingColor(rNum), fontWeight: 900, fontSize: 14 }}>{rNum > 0 ? rNum.toFixed(1) : "—"}</span>
                  </div>
                  {/* Teammates with a rating and/or goals */}
                  {teammateRows.map((r) => {
                    const pos = r.pos ? POS_STYLE[r.pos] : null;
                    return (
                      <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "9px 12px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                        <PlayerAvatar src={r.photo} name={r.name} size={34} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</p>
                          <p style={{ color: pos?.color ?? "rgba(255,255,255,0.4)", fontSize: 11, marginTop: 1 }}>
                            {r.pos ?? "—"}{r.goals > 0 ? ` · ${r.goals}${t.goalsAbbr}` : ""}
                          </p>
                        </div>
                        {r.goals > 0 && <span style={{ color: G, fontSize: 12.5, fontWeight: 800 }}>⚽ {r.goals}</span>}
                        <span style={{ minWidth: 44, textAlign: "center", padding: "6px 8px", borderRadius: 9, background: ratingColor(r.rating) + "1f", border: `1.5px solid ${ratingColor(r.rating)}55`, color: ratingColor(r.rating), fontWeight: 900, fontSize: 14 }}>{r.rating > 0 ? r.rating.toFixed(1) : "—"}</span>
                      </div>
                    );
                  })}
                </div>
              </Section>

              {/* Notes */}
              {m.notes?.trim() && (
                <Section title={t.notes} icon="📝">
                  <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 13, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{m.notes}</p>
                </Section>
              )}
            </div>
        </div>
      </div>
    </div>
  );
}
