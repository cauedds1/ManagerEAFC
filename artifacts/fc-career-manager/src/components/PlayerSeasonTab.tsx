import { useState, useEffect, useCallback, useMemo } from "react";
import type { PlayerCareer, PlayerMatch, PlayerInjury } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import { PlayerMatchDetail } from "./PlayerMatchDetail";
import type { Lang } from "@/lib/i18n";
import { isAppearance } from "@/lib/playerAppearance";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Temporada", secStats: "Estatísticas", secStreaks: "Sequências", secBest: "Melhores", secInjuries: "Lesões", noMatches: "Nenhuma partida registrada nesta temporada", apps: "Jogos", goals: "Gols", assists: "Assist.", minutes: "Minutos", rating: "Nota média", motm: "Melhor em campo", cleanSheets: "Sem sofrer gol", record: "Aproveitamento", wins: "V", draws: "E", losses: "D", bestMatches: "Melhores partidas", streaks: "Sequências", involvement: "Participação em gols", winning: "Vitórias seguidas", scoring: "Jogos marcando", current: "Atual", best: "Recorde", games: "jogos", game: "jogo", injuries: "Lesões", injured: "Lesionado", recovered: "Recuperado", markRecovered: "Marcar como recuperado", recovering: "…", noInjuries: "Nenhuma lesão registrada", injuredSince: "Lesionado desde", vs: "vs", min: "min", you: "Você", form: "Forma da temporada", record2: "Aproveitamento", overview: "Visão geral", yellow: "Amarelos", red: "Vermelhos", cards: "Cartões", avgOnPitch: "Média em campo" },
  en: { title: "Season", secStats: "Statistics", secStreaks: "Streaks", secBest: "Best", secInjuries: "Injuries", noMatches: "No matches registered this season", apps: "Apps", goals: "Goals", assists: "Assists", minutes: "Minutes", rating: "Avg rating", motm: "Man of the match", cleanSheets: "Clean sheets", record: "Win rate", wins: "W", draws: "D", losses: "L", bestMatches: "Best matches", streaks: "Streaks", involvement: "Goal involvement", winning: "Winning run", scoring: "Scoring run", current: "Current", best: "Best", games: "games", game: "game", injuries: "Injuries", injured: "Injured", recovered: "Recovered", markRecovered: "Mark as recovered", recovering: "…", noInjuries: "No injuries recorded", injuredSince: "Injured since", vs: "vs", min: "min", you: "You", form: "Season form", record2: "Win rate", overview: "Overview", yellow: "Yellow", red: "Red", cards: "Cards", avgOnPitch: "Avg on pitch" },
  de: { title: "Saison", secStats: "Statistiken", secStreaks: "Serien", secBest: "Beste", secInjuries: "Verletzungen", noMatches: "Keine Spiele in dieser Saison", apps: "Spiele", goals: "Tore", assists: "Vorlagen", minutes: "Minuten", rating: "Ø Note", motm: "Spieler des Spiels", cleanSheets: "Zu null", record: "Siegquote", wins: "S", draws: "U", losses: "N", bestMatches: "Beste Spiele", streaks: "Serien", involvement: "Torbeteiligung", winning: "Siegesserie", scoring: "Torserie", current: "Aktuell", best: "Rekord", games: "Spiele", game: "Spiel", injuries: "Verletzungen", injured: "Verletzt", recovered: "Genesen", markRecovered: "Als genesen markieren", recovering: "…", noInjuries: "Keine Verletzungen", injuredSince: "Verletzt seit", vs: "gg.", min: "Min", you: "Du", form: "Saisonform", record2: "Siegquote", overview: "Übersicht", yellow: "Gelb", red: "Rot", cards: "Karten", avgOnPitch: "Ø auf dem Platz" },
  es: { title: "Temporada", secStats: "Estadísticas", secStreaks: "Rachas", secBest: "Mejores", secInjuries: "Lesiones", noMatches: "Sin partidos en esta temporada", apps: "Partidos", goals: "Goles", assists: "Asist.", minutes: "Minutos", rating: "Nota media", motm: "Mejor del partido", cleanSheets: "Portería a 0", record: "Eficiencia", wins: "V", draws: "E", losses: "D", bestMatches: "Mejores partidos", streaks: "Rachas", involvement: "Participación en goles", winning: "Victorias seguidas", scoring: "Partidos marcando", current: "Actual", best: "Récord", games: "partidos", game: "partido", injuries: "Lesiones", injured: "Lesionado", recovered: "Recuperado", markRecovered: "Marcar como recuperado", recovering: "…", noInjuries: "Sin lesiones registradas", injuredSince: "Lesionado desde", vs: "vs", min: "min", you: "Tú", form: "Forma de la temporada", record2: "Eficiencia", overview: "Resumen", yellow: "Amarillas", red: "Rojas", cards: "Tarjetas", avgOnPitch: "Media en campo" },
};

function ratingColor(r: number) { return r >= 8 ? "#22c55e" : r >= 7 ? "#84cc16" : r >= 6 ? "#eab308" : r > 0 ? "#f87171" : "rgba(255,255,255,0.3)"; }
function resultColor(r: string) { return r === "vitoria" ? G : r === "derrota" ? "#f87171" : "#fbbf24"; }
function resultLetter(r: string, t: Record<string, string>) { return r === "vitoria" ? t.wins : r === "derrota" ? t.losses : t.draws; }

function streakOf(flags: boolean[]): { current: number; best: number } {
  let best = 0, run = 0, current = 0;
  for (const f of flags) { if (f) { run++; if (run > best) best = run; } else run = 0; }
  for (let i = flags.length - 1; i >= 0; i--) { if (flags[i]) current++; else break; }
  return { current, best };
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

interface KpiDef { label: string; value: string | number; color: string; icon: string; tint: string; subLabel?: string; subValue?: string }

function KpiCard({ k }: { k: KpiDef }) {
  return (
    <div
      className="relative overflow-hidden rounded-2xl flex flex-col gap-1.5"
      style={{ padding: "18px 16px", minHeight: 112, background: `linear-gradient(150deg, ${k.tint}, rgba(255,255,255,0.02))`, border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: k.color, opacity: 0.85 }} />
      <div className="flex items-center justify-between">
        <span style={{ fontSize: 18, lineHeight: 1 }}>{k.icon}</span>
      </div>
      <span className="font-black tabular-nums leading-none" style={{ color: k.color, fontSize: 30 }}>{k.value}</span>
      <span className="text-white/40 text-[11px] font-semibold leading-tight">{k.label}</span>
      {k.subValue && (
        <div className="mt-auto pt-2 flex items-center justify-between gap-1" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <span className="text-white/30 text-[10px] font-medium leading-tight truncate">{k.subLabel}</span>
          <span className="tabular-nums text-[11px] font-bold flex-shrink-0" style={{ color: k.color }}>{k.subValue}</span>
        </div>
      )}
    </div>
  );
}

// Yellow + red cards share a single tile — two mini-stats side by side.
function CardsCard({ yellows, reds, label }: { yellows: number; reds: number; label: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl flex flex-col gap-1.5" style={{ padding: "18px 16px", minHeight: 112, background: "linear-gradient(150deg, rgba(251,191,36,0.07), rgba(248,113,113,0.06))", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "linear-gradient(90deg, #fbbf24, #f87171)", opacity: 0.9 }} />
      <div className="flex items-center gap-1" style={{ fontSize: 16, lineHeight: 1 }}>🟨<span style={{ color: "rgba(255,255,255,0.2)" }}>/</span>🟥</div>
      <div className="flex items-end gap-4">
        <div className="flex items-center gap-1.5">
          <span style={{ width: 12, height: 16, borderRadius: 2, background: "#fbbf24", flexShrink: 0 }} />
          <span className="font-black tabular-nums leading-none" style={{ color: "#fbbf24", fontSize: 28 }}>{yellows}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span style={{ width: 12, height: 16, borderRadius: 2, background: "#f87171", flexShrink: 0 }} />
          <span className="font-black tabular-nums leading-none" style={{ color: "#f87171", fontSize: 28 }}>{reds}</span>
        </div>
      </div>
      <span className="text-white/40 text-[11px] font-semibold leading-tight">{label}</span>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3.5">
      <span style={{ fontSize: 16 }}>{icon}</span>
      <h3 className="text-white/55 text-xs font-bold tracking-[0.16em] uppercase">{children}</h3>
    </div>
  );
}

export function PlayerSeasonTab({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [injuries, setInjuries] = useState<PlayerInjury[]>([]);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState<number | null>(null);
  const [section, setSection] = useState<"stats" | "streaks" | "best" | "injuries">("stats");
  const [viewing, setViewing] = useState<PlayerMatch | null>(null);
  const seasonLabel = career?.currentSeason ?? "";

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [m, inj] = await Promise.all([
        playerApiFetch<{ matches: PlayerMatch[] }>(`/player/${careerId}/matches`).catch(() => ({ matches: [] as PlayerMatch[] })),
        playerApiFetch<{ injuries: PlayerInjury[] }>(`/player/${careerId}/injuries`).catch(() => ({ injuries: [] as PlayerInjury[] })),
      ]);
      // Club-context season stats (national games have their own context).
      setMatches((m.matches ?? []).filter((x) => (x.teamContext ?? "club") === "club")); setInjuries(inj.injuries);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchAll(); }, [fetchAll]);

  const recover = async (id: number) => {
    setRecovering(id);
    try {
      await playerApiFetch(`/player/injuries/${id}`, { method: "PATCH", body: JSON.stringify({ status: "recovered" }) });
      setInjuries((arr) => arr.map((x) => x.id === id ? { ...x, status: "recovered", recoveredAt: Date.now() } : x));
    } catch { /* ignore */ }
    finally { setRecovering(null); }
  };

  // Matches you actually featured in. Fixtures logged while injured or
  // suspended stay in the history but are not your season.
  const chrono = useMemo(
    () => matches
      .filter((m) => (!m.seasonYear || m.seasonYear === seasonLabel) && isAppearance(m))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)),
    [matches, seasonLabel],
  );

  const stats = useMemo(() => {
    let goals = 0, assists = 0, minutes = 0, wins = 0, draws = 0, losses = 0, cleanSheets = 0, motm = 0, rSum = 0, rN = 0, yellows = 0, reds = 0;
    const myName = (career?.playerName ?? "").trim().toLowerCase();
    for (const m of chrono) {
      goals += m.goals; assists += m.assists; minutes += m.minutesPlayed;
      yellows += m.yellowCards ?? 0; reds += m.redCards ?? 0;
      if (m.result === "vitoria") wins++; else if (m.result === "empate") draws++; else losses++;
      if (m.opponentGoals === 0) cleanSheets++;
      const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { rSum += r; rN++; }
      if (myName && (m.motm ?? "").trim().toLowerCase() === myName) motm++;
    }
    const apps = chrono.length;
    return { apps, goals, assists, minutes, wins, draws, losses, cleanSheets, motm, yellows, reds, avgMin: apps ? Math.round(minutes / apps) : 0, avg: rN ? rSum / rN : 0, winPct: apps ? Math.round((wins / apps) * 100) : 0 };
  }, [chrono, career]);

  const streaks = useMemo(() => ({
    involvement: streakOf(chrono.map((m) => m.goals > 0 || m.assists > 0)),
    winning: streakOf(chrono.map((m) => m.result === "vitoria")),
    scoring: streakOf(chrono.map((m) => m.goals > 0)),
  }), [chrono]);

  const bestMatches = useMemo(
    () => [...chrono].filter((m) => parseFloat(m.rating) > 0).sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating)).slice(0, 6),
    [chrono],
  );

  const activeInjuries = injuries.filter((i) => i.status === "active");
  const seasonInjuries = injuries.filter((i) => (i.seasonYear ?? "") === seasonLabel || i.status === "active");

  if (loading) {
    return <div className="flex justify-center p-16"><div className="animate-spin" style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>;
  }

  const medals = ["🥇", "🥈", "🥉", "4", "5", "6"];

  const kpis: KpiDef[] = [
    { label: t.apps, value: stats.apps, color: "rgba(255,255,255,0.92)", icon: "📋", tint: "rgba(255,255,255,0.05)" },
    { label: t.goals, value: stats.goals, color: G, icon: "⚽", tint: `rgba(${G_RGB},0.08)` },
    { label: t.assists, value: stats.assists, color: "#60a5fa", icon: "🎯", tint: "rgba(96,165,250,0.08)" },
    { label: t.rating, value: stats.avg ? stats.avg.toFixed(2) : "—", color: "#fbbf24", icon: "⭐", tint: "rgba(251,191,36,0.08)" },
    { label: t.minutes, value: stats.minutes, color: "rgba(255,255,255,0.75)", icon: "⏱️", tint: "rgba(255,255,255,0.04)", subLabel: t.avgOnPitch, subValue: `${stats.avgMin}'` },
    { label: t.motm, value: stats.motm, color: "#c084fc", icon: "🏅", tint: "rgba(192,132,252,0.08)" },
    { label: t.cleanSheets, value: stats.cleanSheets, color: "#34d399", icon: "🧤", tint: "rgba(52,211,153,0.08)" },
    { label: t.record, value: `${stats.winPct}%`, color: G, icon: "📈", tint: `rgba(${G_RGB},0.08)` },
  ];

  const PILLS = [["stats", t.secStats, "📊"], ["streaks", t.secStreaks, "🔥"], ["best", t.secBest, "⭐"], ["injuries", t.secInjuries, "🩹"]] as const;
  const empty = section !== "injuries" && chrono.length === 0;

  return (
    <div className="w-full" style={{ padding: "20px clamp(16px, 3vw, 32px) 56px" }}>
      <div className="w-full">

        {/* Section pills */}
        <div className="flex gap-2 flex-wrap mb-6">
          {PILLS.map(([id, label, icon]) => {
            const active = section === id;
            return (
              <button key={id} onClick={() => setSection(id)} className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold whitespace-nowrap transition-all" style={{ background: active ? `rgba(${G_RGB},0.16)` : "rgba(255,255,255,0.04)", color: active ? G : "rgba(255,255,255,0.5)", border: active ? `1px solid rgba(${G_RGB},0.4)` : "1px solid rgba(255,255,255,0.07)", boxShadow: active ? `0 4px 18px rgba(${G_RGB},0.14)` : "none" }}>
                <span>{icon}</span>{label}
              </button>
            );
          })}
        </div>

        {/* Active injury banner (always visible) */}
        {activeInjuries.length > 0 && (
          <div className="rounded-2xl p-4 space-y-3 mb-6" style={{ background: "linear-gradient(135deg, rgba(239,68,68,0.16), rgba(0,0,0,0.1))", border: "1px solid rgba(239,68,68,0.32)" }}>
            {activeInjuries.map((inj) => (
              <div key={inj.id} className="flex items-center gap-3 flex-wrap">
                <span style={{ fontSize: 22 }}>🩹</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm" style={{ color: "#fca5a5" }}>{t.injured}</p>
                  <p className="text-white/45 text-xs">{t.injuredSince} {inj.date}{inj.opponent ? ` · ${t.vs} ${inj.opponent}` : ""}{inj.minute ? ` · ${inj.minute}'` : ""}</p>
                </div>
                <button onClick={() => void recover(inj.id)} disabled={recovering === inj.id} className="px-3.5 py-2 rounded-xl text-xs font-bold flex-shrink-0" style={{ background: G, color: "#09090f", cursor: "pointer", opacity: recovering === inj.id ? 0.6 : 1 }}>
                  {recovering === inj.id ? t.recovering : `✓ ${t.markRecovered}`}
                </button>
              </div>
            ))}
          </div>
        )}

        {empty ? (
          <div className="text-center py-24 rounded-3xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
            <div className="text-5xl mb-4">📅</div>
            <p className="text-white/35 text-sm">{t.noMatches}</p>
          </div>
        ) : (
          <>
            {/* ── Estatísticas ── */}
            {section === "stats" && (
              <div className="space-y-6">
                {/* KPI grid — fills the width */}
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
                  {kpis.slice(0, 7).map((k) => <KpiCard key={k.label} k={k} />)}
                  <CardsCard yellows={stats.yellows} reds={stats.reds} label={t.cards} />
                  {kpis.slice(7).map((k) => <KpiCard key={k.label} k={k} />)}
                </div>

                {/* Two-column dashboard: form (left, wide) + record breakdown (right) */}
                <div className="grid gap-4" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(280px, 1fr)" }}>
                  {/* Season form */}
                  <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <SectionTitle icon="🗓️">{t.form}</SectionTitle>
                    <div className="flex flex-wrap gap-2">
                      {chrono.map((m) => {
                        const rc = resultColor(m.result);
                        return (
                          <div key={m.id} title={`${t.vs} ${m.opponentName} ${m.myGoals}–${m.opponentGoals}`} className="flex flex-col items-center gap-1" style={{ width: 52 }}>
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${rc}1f`, border: `1px solid ${rc}55` }}>
                              <span style={{ color: rc, fontSize: 13, fontWeight: 900 }}>{resultLetter(m.result, t)}</span>
                            </div>
                            <span className="text-white/35 text-[10px] tabular-nums">{m.myGoals}-{m.opponentGoals}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Win-rate breakdown */}
                  <div className="rounded-2xl p-5 flex flex-col" style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <SectionTitle icon="📈">{t.record2}</SectionTitle>
                    <div className="flex items-baseline gap-2 mb-4">
                      <span className="font-black tabular-nums" style={{ color: G, fontSize: 40, lineHeight: 1 }}>{stats.winPct}%</span>
                    </div>
                    <div className="flex h-2.5 rounded-full overflow-hidden mb-3" style={{ background: "rgba(255,255,255,0.06)" }}>
                      <div style={{ width: `${(stats.wins / Math.max(1, stats.apps)) * 100}%`, background: G }} />
                      <div style={{ width: `${(stats.draws / Math.max(1, stats.apps)) * 100}%`, background: "#fbbf24" }} />
                      <div style={{ width: `${(stats.losses / Math.max(1, stats.apps)) * 100}%`, background: "#f87171" }} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-auto">
                      {[[stats.wins, t.wins, G], [stats.draws, t.draws, "#fbbf24"], [stats.losses, t.losses, "#f87171"]].map(([n, l, c], i) => (
                        <div key={i} className="rounded-xl py-2.5 text-center" style={{ background: `${c as string}12`, border: `1px solid ${c as string}30` }}>
                          <p className="font-black tabular-nums" style={{ color: c as string, fontSize: 20 }}>{n as number}</p>
                          <p className="text-white/40 text-[10px] font-semibold">{l as string}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Sequências ── */}
            {section === "streaks" && (
              <div>
                <SectionTitle icon="🔥">{t.streaks}</SectionTitle>
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
                  {[
                    { label: t.involvement, icon: "⚽", s: streaks.involvement, color: G },
                    { label: t.winning, icon: "🏆", s: streaks.winning, color: "#fbbf24" },
                    { label: t.scoring, icon: "🎯", s: streaks.scoring, color: "#60a5fa" },
                  ].map((row) => (
                    <div key={row.label} className="rounded-2xl p-5" style={{ background: `linear-gradient(150deg, ${row.color}10, rgba(255,255,255,0.02))`, border: "1px solid rgba(255,255,255,0.07)" }}>
                      <div className="flex items-center gap-2 mb-4">
                        <span style={{ fontSize: 18 }}>{row.icon}</span>
                        <span className="text-white/60 text-sm font-semibold leading-tight">{row.label}</span>
                      </div>
                      <div className="flex items-end justify-between">
                        <div>
                          <span className="font-black tabular-nums leading-none" style={{ color: row.color, fontSize: 44 }}>{row.s.current}</span>
                          <p className="text-white/35 text-[11px] mt-1">{t.current}</p>
                        </div>
                        <div className="text-right">
                          <span className="font-black tabular-nums text-white/55" style={{ fontSize: 22 }}>{row.s.best}</span>
                          <p className="text-white/25 text-[11px]">{t.best}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Melhores partidas ── */}
            {section === "best" && (
              bestMatches.length > 0 ? (
                <div>
                  <SectionTitle icon="⭐">{t.bestMatches}</SectionTitle>
                  <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))" }}>
                    {bestMatches.map((m, i) => {
                      const r = parseFloat(m.rating);
                      const rc = resultColor(m.result);
                      return (
                        <div key={m.id} onClick={() => setViewing(m)} className="flex items-center gap-3 rounded-2xl px-4 py-3 cursor-pointer transition-transform active:scale-[0.99]" style={{ background: i === 0 ? `linear-gradient(135deg, rgba(${G_RGB},0.08), rgba(255,255,255,0.02))` : "rgba(255,255,255,0.03)", border: `1px solid ${i === 0 ? `rgba(${G_RGB},0.28)` : "rgba(255,255,255,0.06)"}` }}>
                          <span className="text-lg w-6 text-center flex-shrink-0 font-black text-white/40">{medals[i]}</span>
                          <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${rc}1a`, border: `1px solid ${rc}40` }}>
                            <span style={{ color: rc, fontSize: 13, fontWeight: 900 }}>{resultLetter(m.result, t)}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-sm font-semibold truncate">{t.vs} {m.opponentName} <span className="text-white/40 font-normal">{m.myGoals}–{m.opponentGoals}</span></p>
                            <p className="text-white/25 text-[10px] truncate">{[m.competition, m.date].filter(Boolean).join(" · ")}{m.goals > 0 ? ` · ${m.goals}G` : ""}{m.assists > 0 ? ` ${m.assists}A` : ""}</p>
                          </div>
                          <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${ratingColor(r)}18`, border: `1.5px solid ${ratingColor(r)}44` }}>
                            <span style={{ color: ratingColor(r), fontWeight: 900, fontSize: 16 }}>{r.toFixed(1)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-center py-16 text-white/25 text-sm">⭐ —</div>
              )
            )}

            {/* ── Lesões ── */}
            {section === "injuries" && (
              <div>
                <SectionTitle icon="🩹">{t.injuries}</SectionTitle>
                {seasonInjuries.length === 0 ? (
                  <div className="text-center py-16 rounded-3xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)" }}>
                    <div className="text-4xl mb-3">💪</div>
                    <p className="text-white/30 text-sm">{t.noInjuries}</p>
                  </div>
                ) : (
                  <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))" }}>
                    {seasonInjuries.map((inj) => {
                      const active = inj.status === "active";
                      const c = active ? "#f87171" : G;
                      return (
                        <div key={inj.id} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${active ? "rgba(248,113,113,0.22)" : "rgba(255,255,255,0.06)"}` }}>
                          <span style={{ fontSize: 18 }}>🩹</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-white/80 text-xs font-semibold truncate">{inj.date}{inj.opponent ? ` · ${t.vs} ${inj.opponent}` : ""}{inj.minute ? ` · ${inj.minute}'` : ""}</p>
                          </div>
                          {active ? (
                            <button onClick={() => void recover(inj.id)} disabled={recovering === inj.id} className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex-shrink-0" style={{ background: `rgba(${G_RGB},0.14)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, cursor: "pointer" }}>
                              {recovering === inj.id ? t.recovering : `✓ ${t.markRecovered}`}
                            </button>
                          ) : (
                            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0" style={{ background: `${c}1a`, color: c }}>{t.recovered}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {viewing && (
        <PlayerMatchDetail match={viewing} career={career} lang={lang} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}
