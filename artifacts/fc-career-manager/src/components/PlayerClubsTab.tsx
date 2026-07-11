import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer, PlayerMatch, PlayerClubEntry, PlayerAward } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerRawFetch } from "@/lib/playerApi";
import { proxyImageUrl } from "@/lib/proxyImage";
import { PlayerMatchDetail } from "./PlayerMatchDetail";

const G = "#00e676";
const G_RGB = "0,230,118";
const GOLD = "#ffd24a";
const MY_ID = -1;

type StatType = "goals" | "assists" | "appearances" | "cleanSheets";
interface ClubRecord { key: string; statType: StatType; scope: "season" | "career"; holder: string; value: number; season?: string; mine: number; broken: boolean; progress: number }

interface TeamGoal { minute?: string; type?: string; assistId?: number | null }
interface PerfGoalLite { assistId?: number | null }
interface Events { teamGoals?: Record<string, TeamGoal[]>; teamMinutes?: Record<string, number>; teamNames?: Record<string, number | string>; goals?: PerfGoalLite[] }

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Clubes", none: "Nenhum clube na carreira ainda", games: "Jogos", ga: "G/A", goals: "Gols", assists: "Assist.", titles: "Títulos", avgRating: "Nota média", current: "Atual", back: "Voltar", spell: "Passagem", teammates: "Companheiros mais presentes", assistedBy: "Quem mais te deu assistência", assistedTo: "Para quem você mais deu assistência", topMatches: "Melhores partidas", records: "Recordes quebrados", together: "jogos juntos", noData: "Sem dados suficientes ainda", vs: "vs", record: "Recorde", you: "Você", min: "min", broke: "Você bateu!", holder: "Recordista" },
  en: { title: "Clubs", none: "No clubs in the career yet", games: "Games", ga: "G/A", goals: "Goals", assists: "Assists", titles: "Titles", avgRating: "Avg rating", current: "Current", back: "Back", spell: "Spell", teammates: "Most-present teammates", assistedBy: "Who assisted you most", assistedTo: "Who you assisted most", topMatches: "Best matches", records: "Records broken", together: "games together", noData: "Not enough data yet", vs: "vs", record: "Record", you: "You", min: "min", broke: "You broke it!", holder: "Holder" },
  de: { title: "Vereine", none: "Noch keine Vereine", games: "Spiele", ga: "T/V", goals: "Tore", assists: "Vorlagen", titles: "Titel", avgRating: "Ø Note", current: "Aktuell", back: "Zurück", spell: "Zeit", teammates: "Häufigste Mitspieler", assistedBy: "Wer dich am meisten bediente", assistedTo: "Wen du am meisten bedientest", topMatches: "Beste Spiele", records: "Gebrochene Rekorde", together: "Spiele zusammen", noData: "Noch nicht genug Daten", vs: "gg.", record: "Rekord", you: "Du", min: "Min", broke: "Gebrochen!", holder: "Halter" },
  es: { title: "Clubes", none: "Aún no hay clubes", games: "Partidos", ga: "G/A", goals: "Goles", assists: "Asist.", titles: "Títulos", avgRating: "Nota media", current: "Actual", back: "Volver", spell: "Etapa", teammates: "Compañeros más presentes", assistedBy: "Quién más te asistió", assistedTo: "A quién más asististe", topMatches: "Mejores partidos", records: "Récords batidos", together: "partidos juntos", noData: "Datos insuficientes", vs: "vs", record: "Récord", you: "Tú", min: "min", broke: "¡Lo batiste!", holder: "Poseedor" },
};

const STAT_LABEL: Record<Lang, Record<StatType, string>> = {
  pt: { goals: "Gols", assists: "Assistências", appearances: "Jogos", cleanSheets: "Jogos sem sofrer" },
  en: { goals: "Goals", assists: "Assists", appearances: "Appearances", cleanSheets: "Clean sheets" },
  de: { goals: "Tore", assists: "Vorlagen", appearances: "Spiele", cleanSheets: "Zu-null-Spiele" },
  es: { goals: "Goles", assists: "Asistencias", appearances: "Partidos", cleanSheets: "Porterías a 0" },
};

function ratingColor(r: number) { return r >= 8 ? "#22c55e" : r >= 7 ? "#84cc16" : r >= 6 ? "#eab308" : r > 0 ? "#f87171" : "rgba(255,255,255,0.3)"; }
function normName(s: string) { return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "_").trim(); }

function Crest({ src, name, size = 44 }: { src?: string; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {!err ? <img src={proxyImageUrl(src!)} alt={name} style={{ width: size, height: size, objectFit: "contain" }} onError={() => setErr(true)} />
        : <div style={{ width: size, height: size, borderRadius: 10, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.45 }}>⚽</div>}
    </div>
  );
}

// A merged club the player passed through (may span several history spells).
interface ClubAgg {
  key: string; name: string; logo: string; league: string;
  spells: { start: string; end: string }[];
  isCurrent: boolean;
  games: number; goals: number; assists: number; ratingSum: number; ratingN: number; titles: number;
  matches: PlayerMatch[];
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

export function PlayerClubsTab({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [history, setHistory] = useState<PlayerClubEntry[]>([]);
  const [awards, setAwards] = useState<PlayerAward[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      // Club spells only — a national team must never show up as a "club".
      playerRawFetch(`/api/player/${careerId}/matches`).then((r) => r.ok ? r.json() : { matches: [] }).then((d: { matches: PlayerMatch[] }) => (d.matches ?? []).filter((m) => (m.teamContext ?? "club") === "club")),
      playerRawFetch(`/api/player/${careerId}/clubs`).then((r) => r.ok ? r.json() : { clubs: [] }).then((d: { clubs: PlayerClubEntry[] }) => d.clubs ?? []),
      playerRawFetch(`/api/player/${careerId}/awards`).then((r) => r.ok ? r.json() : { awards: [] }).then((d: { awards: PlayerAward[] }) => d.awards ?? []),
    ]).then(([m, c, a]) => { if (!cancelled) { setMatches(m); setHistory(c); setAwards(a); } })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [careerId]);

  // Merge history spells + matches into one club entry per club (by normalized name).
  const clubs = useMemo<ClubAgg[]>(() => {
    const byKey = new Map<string, ClubAgg>();
    const ensure = (name: string, logo: string, league: string): ClubAgg => {
      const key = normName(name);
      let c = byKey.get(key);
      if (!c) { c = { key, name, logo, league, spells: [], isCurrent: false, games: 0, goals: 0, assists: 0, ratingSum: 0, ratingN: 0, titles: 0, matches: [] }; byKey.set(key, c); }
      if (!c.logo && logo) c.logo = logo;
      if (!c.league && league) c.league = league;
      return c;
    };
    for (const h of history) {
      if (!h.clubName?.trim()) continue;
      const c = ensure(h.clubName, h.clubLogo ?? "", h.leagueName ?? "");
      c.spells.push({ start: h.startSeason ?? "", end: h.endSeason ?? "" });
      if (!h.endSeason?.trim()) c.isCurrent = true;
    }
    // Also fold in clubs that only exist via matches (defensive).
    for (const m of matches) {
      if (!m.clubName?.trim()) continue;
      const c = ensure(m.clubName, m.clubLogo ?? "", "");
      c.games += 1; c.goals += m.goals; c.assists += m.assists;
      const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { c.ratingSum += r; c.ratingN += 1; }
      c.matches.push(m);
    }
    // Current club from the career always counts as current + present.
    if (career?.clubName?.trim()) { const c = ensure(career.clubName, career.clubLogo ?? "", career.clubLeague ?? ""); c.isCurrent = true; }
    // Titles: awards whose season falls within any of the club's spells.
    for (const c of byKey.values()) {
      c.titles = awards.filter((a) => {
        const s = (a.season ?? "").trim();
        if (!s) return false;
        return c.spells.some((sp) => {
          const start = sp.start || "0000/00"; const end = sp.end || "9999/99";
          return s >= start && s <= end;
        });
      }).length;
    }
    return [...byKey.values()].sort((a, b) => (b.isCurrent ? 1 : 0) - (a.isCurrent ? 1 : 0) || b.games - a.games);
  }, [history, matches, awards, career?.clubName, career?.clubLogo, career?.clubLeague]);

  const selected = selectedKey ? clubs.find((c) => c.key === selectedKey) ?? null : null;

  if (loading) {
    return <div style={{ display: "flex", justifyContent: "center", padding: 60 }}><div style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" /></div>;
  }

  return (
    <div style={{ width: "100%", padding: "20px clamp(16px, 3vw, 32px) 56px" }}>
      {selected
        ? <ClubDetail club={selected} careerId={careerId} career={career} lang={lang} t={t} onBack={() => setSelectedKey(null)} />
        : (
          <>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, marginBottom: 18 }}>🏛️ {t.title}</h2>
            {clubs.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 0", color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.none}</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12 }}>
                {clubs.map((c) => (
                  <button key={c.key} onClick={() => setSelectedKey(c.key)}
                    style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", borderRadius: 16, cursor: "pointer", textAlign: "left",
                      background: c.isCurrent ? `linear-gradient(135deg, rgba(${G_RGB},0.09), rgba(255,255,255,0.02))` : "rgba(255,255,255,0.025)",
                      border: c.isCurrent ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.07)" }}>
                    <Crest src={c.logo} name={c.name} size={48} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ color: "white", fontWeight: 800, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                        {c.isCurrent && <span style={{ fontSize: 9, fontWeight: 800, color: G, background: `rgba(${G_RGB},0.14)`, padding: "2px 7px", borderRadius: 6, flexShrink: 0 }}>{t.current}</span>}
                      </div>
                      <div style={{ display: "flex", gap: 14, marginTop: 8 }}>
                        <Mini label={t.games} value={c.games} />
                        <Mini label={t.ga} value={`${c.goals}/${c.assists}`} color={G} />
                        <Mini label={t.titles} value={c.titles} color={c.titles > 0 ? GOLD : undefined} />
                      </div>
                    </div>
                    <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.3)" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
    </div>
  );
}

function Mini({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div>
      <p style={{ color: color ?? "white", fontWeight: 900, fontSize: 17, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{value}</p>
      <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, marginTop: 2 }}>{label}</p>
    </div>
  );
}

// ─────────────────────────── Club detail ───────────────────────────

function ClubDetail({ club, careerId, career, lang, t, onBack }: {
  club: ClubAgg; careerId: number; career: PlayerCareer | null; lang: Lang; t: typeof T["pt"]; onBack: () => void;
}) {
  const [records, setRecords] = useState<ClubRecord[]>([]);
  const [viewing, setViewing] = useState<PlayerMatch | null>(null);

  // Records for this club (past clubs key by name; current club passes its id).
  useEffect(() => {
    const isCurrent = normName(career?.clubName ?? "") === club.key;
    const clubId = isCurrent ? (career?.clubId ?? 0) : 0;
    playerRawFetch(`/api/player/${careerId}/club-records?clubName=${encodeURIComponent(club.name)}&clubId=${clubId}`)
      .then((r) => r.ok ? r.json() : { records: [] })
      .then((d: { records: ClubRecord[] }) => setRecords((d.records ?? []).filter((r) => r.broken)))
      .catch(() => {});
  }, [careerId, club.key, club.name, career?.clubName, career?.clubId]);

  // Name fallback for the CURRENT club: matches saved before the full-XI name
  // snapshot existed can still resolve teammates from the live squad.
  const [squadNames, setSquadNames] = useState<Record<number, string>>({});
  useEffect(() => {
    const isCurrent = normName(career?.clubName ?? "") === club.key;
    if (!isCurrent || !career?.clubId || career.clubId <= 0) { setSquadNames({}); return; }
    let cancelled = false;
    import("@/lib/squadCache").then(({ getSquad }) =>
      getSquad(career.clubId!, career.clubName ?? "").then((r) => {
        if (cancelled) return;
        const m: Record<number, string> = {};
        for (const p of r.players) m[p.id] = p.name;
        setSquadNames(m);
      }),
    ).catch(() => {});
    return () => { cancelled = true; };
  }, [club.key, career?.clubId, career?.clubName]);

  // Aggregate teammates / assists from the eventsJson of this club's matches.
  const detail = useMemo(() => {
    const names = new Map<number, string>();
    const setName = (id: number, nm?: number | string) => { if (typeof nm === "string" && nm.trim()) names.set(id, nm); };
    const together = new Map<number, { games: number; minutes: number }>();
    const gotFromMe = new Map<number, number>();   // teammate ← my assist (I assisted them)
    const gaveToMe = new Map<number, number>();     // teammate → assisted my goal
    for (const m of club.matches) {
      let e: Events = {};
      try { e = JSON.parse(m.eventsJson || "{}") as Events; } catch { /* ignore */ }
      for (const [id, nm] of Object.entries(e.teamNames ?? {})) setName(Number(id), nm);
      for (const [idStr, mins] of Object.entries(e.teamMinutes ?? {})) {
        const id = Number(idStr); if (id === MY_ID) continue;
        const acc = together.get(id) ?? { games: 0, minutes: 0 };
        if (mins > 0) { acc.games += 1; acc.minutes += mins; }
        together.set(id, acc);
      }
      for (const [scorerStr, goals] of Object.entries(e.teamGoals ?? {})) {
        const scorer = Number(scorerStr);
        for (const g of goals) if (g.assistId === MY_ID && scorer !== MY_ID) gotFromMe.set(scorer, (gotFromMe.get(scorer) ?? 0) + 1);
      }
      for (const g of e.goals ?? []) {
        if (g.assistId != null && g.assistId !== MY_ID) gaveToMe.set(g.assistId, (gaveToMe.get(g.assistId) ?? 0) + 1);
      }
    }
    const nameOf = (id: number) => names.get(id) ?? squadNames[id] ?? "—";
    const topTogether = [...together.entries()].filter(([, v]) => v.games > 0).sort((a, b) => b[1].games - a[1].games || b[1].minutes - a[1].minutes).slice(0, 6).map(([id, v]) => ({ id, name: nameOf(id), games: v.games, minutes: v.minutes }));
    const topAssistedTo = [...gotFromMe.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, name: nameOf(id), count: n }));
    const topAssistedBy = [...gaveToMe.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, name: nameOf(id), count: n }));
    const topMatches = [...club.matches].filter((m) => parseFloat(m.rating) > 0).sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating)).slice(0, 5);
    return { topTogether, topAssistedTo, topAssistedBy, topMatches };
  }, [club.matches, squadNames]);

  const avg = club.ratingN ? (club.ratingSum / club.ratingN) : 0;
  const spellLabel = club.spells.map((s) => s.end ? `${s.start}–${s.end}` : `${s.start || "—"}–${t.current}`).join(" · ");

  return (
    <div>
      <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer", marginBottom: 18 }}>
        <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
        {t.back}
      </button>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "20px 22px", borderRadius: 20, marginBottom: 18, background: `linear-gradient(135deg, rgba(${G_RGB},0.07), rgba(255,255,255,0.02))`, border: "1px solid rgba(255,255,255,0.08)" }}>
        <Crest src={club.logo} name={club.name} size={64} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 24, lineHeight: 1 }}>{club.name}</h2>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12.5, marginTop: 5 }}>{[club.league, spellLabel].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      {/* Big stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10, marginBottom: 20 }}>
        <Big label={t.games} value={club.games} />
        <Big label={t.goals} value={club.goals} color={G} />
        <Big label={t.assists} value={club.assists} color="#60a5fa" />
        <Big label={t.avgRating} value={avg ? avg.toFixed(2) : "—"} color="#fbbf24" />
        <Big label={t.titles} value={club.titles} color={club.titles > 0 ? GOLD : undefined} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
        {/* Teammates */}
        <Section icon="🤝" title={t.teammates}>
          {detail.topTogether.length === 0 ? <Empty t={t} /> : detail.topTogether.map((p, i) => (
            <Row key={p.id} rank={i + 1} name={p.name} right={`${p.games} ${t.together}`} />
          ))}
        </Section>

        {/* Who assisted me */}
        <Section icon="🎯" title={t.assistedBy}>
          {detail.topAssistedBy.length === 0 ? <Empty t={t} /> : detail.topAssistedBy.map((p, i) => (
            <Row key={p.id} rank={i + 1} name={p.name} right={`${p.count}×`} rightColor="#60a5fa" />
          ))}
        </Section>

        {/* Who I assisted */}
        <Section icon="🅰️" title={t.assistedTo}>
          {detail.topAssistedTo.length === 0 ? <Empty t={t} /> : detail.topAssistedTo.map((p, i) => (
            <Row key={p.id} rank={i + 1} name={p.name} right={`${p.count}×`} rightColor={G} />
          ))}
        </Section>

        {/* Top matches */}
        <Section icon="⭐" title={t.topMatches}>
          {detail.topMatches.length === 0 ? <Empty t={t} /> : detail.topMatches.map((m, i) => {
            const r = parseFloat(m.rating);
            return (
              <div key={m.id} onClick={() => setViewing(m)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", cursor: "pointer" }}>
                <span style={{ width: 20, textAlign: "center", color: "rgba(255,255,255,0.35)", fontWeight: 800, fontSize: 12, flexShrink: 0 }}>{["🥇", "🥈", "🥉", "4", "5"][i]}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ color: "white", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.vs} {m.opponentName} <span style={{ color: "rgba(255,255,255,0.4)", fontWeight: 400 }}>{m.myGoals}–{m.opponentGoals}</span></p>
                  <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 10 }}>{[m.competition, m.date].filter(Boolean).join(" · ")}</p>
                </div>
                <span style={{ minWidth: 40, textAlign: "center", padding: "5px 8px", borderRadius: 9, background: ratingColor(r) + "1f", border: `1.5px solid ${ratingColor(r)}55`, color: ratingColor(r), fontWeight: 900, fontSize: 13, flexShrink: 0 }}>{r.toFixed(1)}</span>
              </div>
            );
          })}
        </Section>

        {/* Records broken */}
        {records.length > 0 && (
          <Section icon="🏆" title={t.records}>
            {records.map((r) => (
              <div key={r.key} style={{ padding: "9px 4px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ color: "white", fontSize: 13, fontWeight: 700 }}>{STAT_LABEL[lang][r.statType]} {r.scope === "season" ? "🗓️" : "∞"}</span>
                  <span style={{ color: GOLD, fontSize: 11, fontWeight: 800 }}>✓ {t.broke}</span>
                </div>
                <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10.5, marginTop: 2 }}>
                  {t.you}: <b style={{ color: "white" }}>{r.mine}</b> · {t.holder}: {r.holder} ({r.value}{r.season ? `, ${r.season}` : ""})
                </p>
              </div>
            ))}
          </Section>
        )}

        {viewing && (
          <PlayerMatchDetail match={viewing} career={career} lang={lang} onClose={() => setViewing(null)} />
        )}
      </div>
    </div>
  );
}

function Big({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{ borderRadius: 14, padding: "16px 14px", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <p style={{ color: color ?? "white", fontWeight: 900, fontSize: 26, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{value}</p>
      <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 600, marginTop: 5 }}>{label}</p>
    </div>
  );
}

function Section({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div style={{ borderRadius: 16, padding: "16px 18px", background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>{icon} {title}</p>
      <div>{children}</div>
    </div>
  );
}

function Row({ rank, name, right, rightColor }: { rank: number; name: string; right: string; rightColor?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 4px" }}>
      <span style={{ width: 18, textAlign: "center", color: "rgba(255,255,255,0.3)", fontWeight: 800, fontSize: 12, flexShrink: 0 }}>{rank}</span>
      <span style={{ flex: 1, minWidth: 0, color: "white", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
      <span style={{ color: rightColor ?? "rgba(255,255,255,0.5)", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{right}</span>
    </div>
  );
}

function Empty({ t }: { t: typeof T["pt"] }) {
  return <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, textAlign: "center", padding: "10px 0" }}>{t.noData}</p>;
}
