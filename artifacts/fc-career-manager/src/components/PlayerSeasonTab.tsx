import { useState, useEffect, useCallback, useMemo } from "react";
import type { PlayerCareer, PlayerMatch, PlayerInjury } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Temporada", secStats: "Estatísticas", secStreaks: "Sequências", secBest: "Melhores", secInjuries: "Lesões", noMatches: "Nenhuma partida registrada nesta temporada", apps: "Jogos", goals: "Gols", assists: "Assist.", minutes: "Minutos", rating: "Nota média", motm: "Melhor em campo", cleanSheets: "Sem sofrer gol", record: "Aproveitamento", wins: "V", draws: "E", losses: "D", bestMatches: "Melhores partidas", streaks: "Sequências", involvement: "Participação em gols", winning: "Vitórias seguidas", scoring: "Jogos marcando", current: "Atual", best: "Recorde", games: "jogos", game: "jogo", injuries: "Lesões", injured: "Lesionado", recovered: "Recuperado", markRecovered: "Marcar como recuperado", recovering: "…", noInjuries: "Nenhuma lesão registrada", injuredSince: "Lesionado desde", vs: "vs", min: "min", you: "Você" },
  en: { title: "Season", secStats: "Statistics", secStreaks: "Streaks", secBest: "Best", secInjuries: "Injuries", noMatches: "No matches registered this season", apps: "Apps", goals: "Goals", assists: "Assists", minutes: "Minutes", rating: "Avg rating", motm: "Man of the match", cleanSheets: "Clean sheets", record: "Win rate", wins: "W", draws: "D", losses: "L", bestMatches: "Best matches", streaks: "Streaks", involvement: "Goal involvement", winning: "Winning run", scoring: "Scoring run", current: "Current", best: "Best", games: "games", game: "game", injuries: "Injuries", injured: "Injured", recovered: "Recovered", markRecovered: "Mark as recovered", recovering: "…", noInjuries: "No injuries recorded", injuredSince: "Injured since", vs: "vs", min: "min", you: "You" },
  de: { title: "Saison", secStats: "Statistiken", secStreaks: "Serien", secBest: "Beste", secInjuries: "Verletzungen", noMatches: "Keine Spiele in dieser Saison", apps: "Spiele", goals: "Tore", assists: "Vorlagen", minutes: "Minuten", rating: "Ø Note", motm: "Spieler des Spiels", cleanSheets: "Zu null", record: "Siegquote", wins: "S", draws: "U", losses: "N", bestMatches: "Beste Spiele", streaks: "Serien", involvement: "Torbeteiligung", winning: "Siegesserie", scoring: "Torserie", current: "Aktuell", best: "Rekord", games: "Spiele", game: "Spiel", injuries: "Verletzungen", injured: "Verletzt", recovered: "Genesen", markRecovered: "Als genesen markieren", recovering: "…", noInjuries: "Keine Verletzungen", injuredSince: "Verletzt seit", vs: "gg.", min: "Min", you: "Du" },
  es: { title: "Temporada", secStats: "Estadísticas", secStreaks: "Rachas", secBest: "Mejores", secInjuries: "Lesiones", noMatches: "Sin partidos en esta temporada", apps: "Partidos", goals: "Goles", assists: "Asist.", minutes: "Minutos", rating: "Nota media", motm: "Mejor del partido", cleanSheets: "Portería a 0", record: "Eficiencia", wins: "V", draws: "E", losses: "D", bestMatches: "Mejores partidos", streaks: "Rachas", involvement: "Participación en goles", winning: "Victorias seguidas", scoring: "Partidos marcando", current: "Actual", best: "Récord", games: "partidos", game: "partido", injuries: "Lesiones", injured: "Lesionado", recovered: "Recuperado", markRecovered: "Marcar como recuperado", recovering: "…", noInjuries: "Sin lesiones registradas", injuredSince: "Lesionado desde", vs: "vs", min: "min", you: "Tú" },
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

export function PlayerSeasonTab({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [injuries, setInjuries] = useState<PlayerInjury[]>([]);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState<number | null>(null);
  const [section, setSection] = useState<"stats" | "streaks" | "best" | "injuries">("stats");
  const seasonLabel = career?.currentSeason ?? "";

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [m, inj] = await Promise.all([
        playerApiFetch<{ matches: PlayerMatch[] }>(`/player/${careerId}/matches`).catch(() => ({ matches: [] as PlayerMatch[] })),
        playerApiFetch<{ injuries: PlayerInjury[] }>(`/player/${careerId}/injuries`).catch(() => ({ injuries: [] as PlayerInjury[] })),
      ]);
      setMatches(m.matches); setInjuries(inj.injuries);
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

  // Season matches in chronological order (for streaks).
  const chrono = useMemo(
    () => matches.filter((m) => (m.seasonYear ?? "") === seasonLabel).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)),
    [matches, seasonLabel],
  );

  const stats = useMemo(() => {
    let goals = 0, assists = 0, minutes = 0, wins = 0, draws = 0, losses = 0, cleanSheets = 0, motm = 0, rSum = 0, rN = 0;
    const myName = (career?.playerName ?? "").trim().toLowerCase();
    for (const m of chrono) {
      goals += m.goals; assists += m.assists; minutes += m.minutesPlayed;
      if (m.result === "vitoria") wins++; else if (m.result === "empate") draws++; else losses++;
      if (m.opponentGoals === 0) cleanSheets++;
      const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { rSum += r; rN++; }
      if (myName && (m.motm ?? "").trim().toLowerCase() === myName) motm++;
    }
    return { apps: chrono.length, goals, assists, minutes, wins, draws, losses, cleanSheets, motm, avg: rN ? rSum / rN : 0, winPct: chrono.length ? Math.round((wins / chrono.length) * 100) : 0 };
  }, [chrono, career]);

  const streaks = useMemo(() => ({
    involvement: streakOf(chrono.map((m) => m.goals > 0 || m.assists > 0)),
    winning: streakOf(chrono.map((m) => m.result === "vitoria")),
    scoring: streakOf(chrono.map((m) => m.goals > 0)),
  }), [chrono]);

  const bestMatches = useMemo(
    () => [...chrono].filter((m) => parseFloat(m.rating) > 0).sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating)).slice(0, 5),
    [chrono],
  );

  const activeInjuries = injuries.filter((i) => i.status === "active");
  const seasonInjuries = injuries.filter((i) => (i.seasonYear ?? "") === seasonLabel || i.status === "active");

  if (loading) {
    return <div className="flex justify-center p-10"><div className="animate-spin" style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} /></div>;
  }

  const medals = ["🥇", "🥈", "🥉", "4", "5"];

  return (
    <div className="max-w-3xl mx-auto">
      {/* Sub-tab bar */}
      <div className="px-4 sm:px-5 pt-4">
        <div className="flex gap-2 overflow-x-auto justify-center sm:justify-start pb-3" style={{ scrollbarWidth: "none" as const, borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          {([["stats", t.secStats, "📊"], ["streaks", t.secStreaks, "🔥"], ["best", t.secBest, "⭐"], ["injuries", t.secInjuries, "🩹"]] as const).map(([id, label, icon]) => {
            const active = section === id;
            return (
              <button key={id} onClick={() => setSection(id)} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex-shrink-0 transition-all" style={{ background: active ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", color: active ? G : "rgba(255,255,255,0.45)", border: active ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.07)" }}>
                <span>{icon}</span>{label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="px-4 sm:px-5 py-5 space-y-5">
        {/* Active injury banner */}
        {activeInjuries.length > 0 && (
          <div className="rounded-2xl p-4 space-y-3" style={{ background: "linear-gradient(135deg, rgba(239,68,68,0.14), rgba(0,0,0,0.1))", border: "1px solid rgba(239,68,68,0.3)" }}>
            {activeInjuries.map((inj) => (
              <div key={inj.id} className="flex items-center gap-3 flex-wrap">
                <span style={{ fontSize: 22 }}>🩹</span>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-sm" style={{ color: "#fca5a5" }}>{t.injured}</p>
                  <p className="text-white/45 text-xs">{t.injuredSince} {inj.date}{inj.opponent ? ` · ${t.vs} ${inj.opponent}` : ""}{inj.minute ? ` · ${inj.minute}'` : ""}</p>
                </div>
                <button onClick={() => void recover(inj.id)} disabled={recovering === inj.id} className="px-3 py-1.5 rounded-lg text-xs font-bold flex-shrink-0" style={{ background: G, color: "#09090f", cursor: "pointer", opacity: recovering === inj.id ? 0.6 : 1 }}>
                  {recovering === inj.id ? t.recovering : `✓ ${t.markRecovered}`}
                </button>
              </div>
            ))}
          </div>
        )}

      {section !== "injuries" && chrono.length === 0 ? (
        <div className="text-center py-20">
          <div className="text-4xl mb-3">📅</div>
          <p className="text-white/30 text-sm">{t.noMatches}</p>
        </div>
      ) : (
        <>
          {/* ── Estatísticas ── */}
          {section === "stats" && (<>
          {/* Stat grid */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {[
              { label: t.apps, value: stats.apps, color: "rgba(255,255,255,0.85)" },
              { label: t.goals, value: stats.goals, color: G },
              { label: t.assists, value: stats.assists, color: "#60a5fa" },
              { label: t.rating, value: stats.avg ? stats.avg.toFixed(2) : "—", color: "#fbbf24" },
              { label: t.minutes, value: stats.minutes, color: "rgba(255,255,255,0.7)" },
              { label: t.motm, value: stats.motm, color: "#c084fc" },
              { label: t.cleanSheets, value: stats.cleanSheets, color: "#34d399" },
              { label: t.record, value: `${stats.winPct}%`, color: G },
            ].map((s) => (
              <div key={s.label} className="rounded-xl px-3 py-3 flex flex-col items-center gap-1" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-2xl font-black tabular-nums" style={{ color: s.color }}>{s.value}</span>
                <span className="text-white/35 text-[10px] font-medium text-center leading-tight">{s.label}</span>
              </div>
            ))}
          </div>

          {/* W-D-L bar */}
          <div className="rounded-xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="flex h-2 rounded-full overflow-hidden mb-2" style={{ background: "rgba(255,255,255,0.06)" }}>
              <div style={{ width: `${(stats.wins / stats.apps) * 100}%`, background: G }} />
              <div style={{ width: `${(stats.draws / stats.apps) * 100}%`, background: "#fbbf24" }} />
              <div style={{ width: `${(stats.losses / stats.apps) * 100}%`, background: "#f87171" }} />
            </div>
            <div className="flex gap-4 text-xs">
              <span style={{ color: G }}>{stats.wins} {t.wins}</span>
              <span style={{ color: "#fbbf24" }}>{stats.draws} {t.draws}</span>
              <span style={{ color: "#f87171" }}>{stats.losses} {t.losses}</span>
            </div>
          </div>
          </>)}

          {/* ── Sequências ── */}
          {section === "streaks" && (
          <div>
            <p className="text-white/35 text-xs font-bold tracking-widest uppercase mb-3">🔥 {t.streaks}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { label: t.involvement, icon: "⚽", s: streaks.involvement, color: G },
                { label: t.winning, icon: "🏆", s: streaks.winning, color: "#fbbf24" },
                { label: t.scoring, icon: "🎯", s: streaks.scoring, color: "#60a5fa" },
              ].map((row) => (
                <div key={row.label} className="rounded-xl px-3.5 py-3" style={{ background: `rgba(${G_RGB},0.04)`, border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-2 mb-2">
                    <span style={{ fontSize: 15 }}>{row.icon}</span>
                    <span className="text-white/55 text-[11px] font-semibold leading-tight">{row.label}</span>
                  </div>
                  <div className="flex items-end gap-3">
                    <div>
                      <span className="text-3xl font-black tabular-nums" style={{ color: row.color }}>{row.s.current}</span>
                      <p className="text-white/30 text-[10px]">{t.current}</p>
                    </div>
                    <div className="ml-auto text-right">
                      <span className="text-base font-black tabular-nums text-white/50">{row.s.best}</span>
                      <p className="text-white/25 text-[10px]">{t.best}</p>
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
              <p className="text-white/35 text-xs font-bold tracking-widest uppercase mb-3">⭐ {t.bestMatches}</p>
              <div className="space-y-2">
                {bestMatches.map((m, i) => {
                  const r = parseFloat(m.rating);
                  const rc = resultColor(m.result);
                  return (
                    <div key={m.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${i === 0 ? `rgba(${G_RGB},0.25)` : "rgba(255,255,255,0.06)"}` }}>
                      <span className="text-base w-6 text-center flex-shrink-0 font-black text-white/40">{medals[i]}</span>
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${rc}1a`, border: `1px solid ${rc}40` }}>
                        <span style={{ color: rc, fontSize: 12, fontWeight: 900 }}>{resultLetter(m.result, t)}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{t.vs} {m.opponentName} <span className="text-white/40 font-normal">{m.myGoals}–{m.opponentGoals}</span></p>
                        <p className="text-white/25 text-[10px]">{[m.competition, m.date].filter(Boolean).join(" · ")}{m.goals > 0 ? ` · ${m.goals}G` : ""}{m.assists > 0 ? ` ${m.assists}A` : ""}</p>
                      </div>
                      <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${ratingColor(r)}18`, border: `1.5px solid ${ratingColor(r)}44` }}>
                        <span style={{ color: ratingColor(r), fontWeight: 900, fontSize: 15 }}>{r.toFixed(1)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-center py-12 text-white/25 text-sm">⭐ —</div>
          ))}

          {/* ── Lesões ── */}
          {section === "injuries" && (
          <div>
            <p className="text-white/35 text-xs font-bold tracking-widest uppercase mb-3">🩹 {t.injuries}</p>
            {seasonInjuries.length === 0 ? (
              <p className="text-white/25 text-xs text-center py-4">{t.noInjuries}</p>
            ) : (
              <div className="space-y-2">
                {seasonInjuries.map((inj) => {
                  const active = inj.status === "active";
                  const c = active ? "#f87171" : G;
                  return (
                    <div key={inj.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                      <span style={{ fontSize: 16 }}>🩹</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white/80 text-xs font-semibold">{inj.date}{inj.opponent ? ` · ${t.vs} ${inj.opponent}` : ""}{inj.minute ? ` · ${inj.minute}'` : ""}</p>
                      </div>
                      {active ? (
                        <button onClick={() => void recover(inj.id)} disabled={recovering === inj.id} className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex-shrink-0" style={{ background: `rgba(${G_RGB},0.14)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, cursor: "pointer" }}>
                          {recovering === inj.id ? t.recovering : `✓ ${t.markRecovered}`}
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: `${c}1a`, color: c }}>{t.recovered}</span>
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
    </div>
  );
}
