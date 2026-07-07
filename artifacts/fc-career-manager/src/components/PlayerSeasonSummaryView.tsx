import { useMemo, useState } from "react";
import type { PlayerSeason, PlayerMatch, PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { parseSeasonSummary } from "@/lib/playerSeasonsApi";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { finished: "Finalizada", wins: "Vitórias", league: "Liga", teams: "times", gf: "GP", ga: "GS", gd: "SG", matches: "Partidas", season: "Temporada", apps: "Jogos", goals: "Gols", assists: "Assist.", rating: "Nota média", motm: "Melhor em campo", bestWin: "Maior vitória", worstLoss: "Pior derrota", yourSeason: "Sua temporada", pts: "pts", close: "Fechar" },
  en: { finished: "Finished", wins: "Wins", league: "League", teams: "teams", gf: "GF", ga: "GA", gd: "GD", matches: "Matches", season: "Season", apps: "Apps", goals: "Goals", assists: "Assists", rating: "Avg rating", motm: "Man of the match", bestWin: "Best win", worstLoss: "Worst loss", yourSeason: "Your season", pts: "pts", close: "Close" },
  de: { finished: "Beendet", wins: "Siege", league: "Liga", teams: "Teams", gf: "ET", ga: "GT", gd: "TD", matches: "Spiele", season: "Saison", apps: "Spiele", goals: "Tore", assists: "Vorlagen", rating: "Ø Note", motm: "Spieler des Spiels", bestWin: "Höchster Sieg", worstLoss: "Höchste Niederlage", yourSeason: "Deine Saison", pts: "Pkt", close: "Schließen" },
  es: { finished: "Finalizada", wins: "Victorias", league: "Liga", teams: "equipos", gf: "GF", ga: "GC", gd: "DG", matches: "Partidos", season: "Temporada", apps: "Partidos", goals: "Goles", assists: "Asist.", rating: "Nota media", motm: "Mejor del partido", bestWin: "Mayor victoria", worstLoss: "Peor derrota", yourSeason: "Tu temporada", pts: "pts", close: "Cerrar" },
};

function Crest({ src, name, size = 28 }: { src?: string | null; name: string; size?: number }) {
  const [err, setErr] = useState(!src);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  if (!src || err) {
    return <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.36, fontWeight: 900, color: "rgba(255,255,255,0.4)" }}>{initials}</div>;
  }
  return <img src={src} alt={name} width={size} height={size} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} onError={() => setErr(true)} />;
}

interface Props {
  season: PlayerSeason;
  matches: PlayerMatch[];
  career: PlayerCareer | null;
  lang: Lang;
  onClose: () => void;
}

export function PlayerSeasonSummaryView({ season, matches, career, lang, onClose }: Props) {
  const t = T[lang] ?? T.pt;
  const league = parseSeasonSummary(season)?.league;

  const seasonMatches = useMemo(() => matches.filter((m) => (m.seasonYear ?? "") === season.label), [matches, season.label]);

  const totals = useMemo(() => {
    let wins = 0, draws = 0, losses = 0, gf = 0, ga = 0, goals = 0, assists = 0, ratingSum = 0, ratingN = 0, motm = 0;
    const myName = (career?.playerName ?? "").trim().toLowerCase();
    for (const m of seasonMatches) {
      if (m.myGoals > m.opponentGoals) wins++; else if (m.myGoals === m.opponentGoals) draws++; else losses++;
      gf += m.myGoals; ga += m.opponentGoals; goals += m.goals; assists += m.assists;
      const r = parseFloat(m.rating); if (!isNaN(r) && r > 0) { ratingSum += r; ratingN++; }
      if (myName && (m.motm ?? "").trim().toLowerCase() === myName) motm++;
    }
    return { apps: seasonMatches.length, wins, draws, losses, gf, ga, goals, assists, avgRating: ratingN ? ratingSum / ratingN : 0, motm };
  }, [seasonMatches, career]);

  const bestWin = useMemo(() => {
    const w = seasonMatches.filter((m) => m.myGoals > m.opponentGoals);
    if (!w.length) return null;
    return w.reduce((best, m) => ((m.myGoals - m.opponentGoals) > (best.myGoals - best.opponentGoals) ? m : best));
  }, [seasonMatches]);

  const worstLoss = useMemo(() => {
    const l = seasonMatches.filter((m) => m.myGoals < m.opponentGoals);
    if (!l.length) return null;
    return l.reduce((worst, m) => ((m.opponentGoals - m.myGoals) > (worst.opponentGoals - worst.myGoals) ? m : worst));
  }, [seasonMatches]);

  const matchCard = (m: PlayerMatch, label: string, color: string, border: string, bg: string) => {
    const isHome = m.location !== "fora";
    const leftName = isHome ? (m.clubName || career?.clubName || "?") : m.opponentName;
    const rightName = isHome ? m.opponentName : (m.clubName || career?.clubName || "?");
    const leftLogo = isHome ? (m.clubLogo || career?.clubLogo) : m.opponentLogo;
    const rightLogo = isHome ? m.opponentLogo : (m.clubLogo || career?.clubLogo);
    const leftScore = isHome ? m.myGoals : m.opponentGoals;
    const rightScore = isHome ? m.opponentGoals : m.myGoals;
    return (
      <div className="rounded-2xl px-5 py-4" style={{ background: bg, border: `1px solid ${border}` }}>
        <div className="mb-3"><span className="text-xs font-black tracking-widest uppercase" style={{ color }}>{label}</span></div>
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-center gap-1.5" style={{ width: 44 }}>
            <Crest src={leftLogo} name={leftName} size={28} />
            <span className="text-white/35 text-center leading-tight w-full" style={{ fontSize: 9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{leftName.split(" ")[0]}</span>
          </div>
          <div className="flex-1 flex flex-col items-center">
            <span className="text-white font-black tabular-nums text-2xl leading-none">{leftScore}<span className="text-white/20 font-light text-lg mx-1">–</span>{rightScore}</span>
            {m.competition && <span className="text-white/30 text-xs mt-1 truncate max-w-full">{m.competition}</span>}
          </div>
          <div className="flex flex-col items-center gap-1.5" style={{ width: 44 }}>
            <Crest src={rightLogo} name={rightName} size={28} />
            <span className="text-white/35 text-center leading-tight w-full" style={{ fontSize: 9, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rightName.split(" ")[0]}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto" style={{ background: "#09090f" }}>
      <div className="sticky top-0 z-10 flex items-center justify-between px-4 sm:px-6 py-3" style={{ background: "rgba(9,9,15,0.92)", backdropFilter: "blur(10px)", borderBottom: "1px solid rgba(255,255,255,0.07)", paddingTop: "max(12px, env(safe-area-inset-top))" }}>
        <h2 className="text-white font-black text-base">{t.season} {season.label}</h2>
        <button onClick={onClose} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white/50 hover:text-white hover:bg-white/10 transition-all">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          {t.close}
        </button>
      </div>

      <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Banner */}
        <div className="rounded-2xl overflow-hidden relative flex items-center gap-5 px-6 py-5" style={{ background: `linear-gradient(135deg, rgba(${G_RGB},0.18) 0%, rgba(0,0,0,0.2) 100%)`, border: `1px solid rgba(${G_RGB},0.2)` }}>
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.2)` }}>
            <Crest src={career?.clubLogo} name={career?.clubName ?? "?"} size={48} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-black px-2 py-0.5 rounded-full" style={{ background: `rgba(${G_RGB},0.2)`, color: G }}>{season.label}</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "rgba(16,185,129,0.15)", color: "#34d399" }}>🏁 {t.finished}</span>
            </div>
            <h1 className="text-xl font-black text-white truncate">{career?.playerName ?? career?.clubName ?? ""}</h1>
            <p className="text-white/40 text-sm truncate">{career?.clubName}{career?.clubLeague ? ` · ${career.clubLeague}` : ""}</p>
          </div>
          <div className="text-right flex-shrink-0">
            <span className="text-3xl font-black text-white tabular-nums">{totals.wins}</span>
            <p className="text-white/30 text-xs">{t.wins}</p>
          </div>
        </div>

        {/* League card */}
        {league && (
          <div className="rounded-2xl px-6 py-5" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <h2 className="text-white/35 text-xs font-bold tracking-widest uppercase mb-4">{t.league}</h2>
            <div className="flex flex-wrap items-end gap-6">
              <div className="flex items-end gap-2">
                <span className="text-5xl font-black text-white tabular-nums leading-none">{league.position}°</span>
                <span className="text-white/30 text-sm mb-1">/ {league.totalTeams} {t.teams}</span>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-center"><div className="text-2xl font-black tabular-nums" style={{ color: "#34d399" }}>{league.wins}</div><div className="text-white/30 text-xs">V</div></div>
                <div className="text-center"><div className="text-2xl font-black tabular-nums text-white/50">{league.draws}</div><div className="text-white/30 text-xs">E</div></div>
                <div className="text-center"><div className="text-2xl font-black tabular-nums" style={{ color: "#f87171" }}>{league.losses}</div><div className="text-white/30 text-xs">D</div></div>
                <div className="px-4 py-2 rounded-xl text-center" style={{ background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)` }}><div className="text-2xl font-black tabular-nums" style={{ color: G }}>{league.points}</div><div className="text-xs font-semibold" style={{ color: `rgba(${G_RGB},0.6)` }}>{t.pts}</div></div>
              </div>
              {(league.goalsFor != null || league.goalsAgainst != null) && (
                <div className="flex items-center gap-3 text-sm">
                  {league.goalsFor != null && <span className="text-white/60"><span className="font-black text-white tabular-nums">{league.goalsFor}</span> {t.gf}</span>}
                  {league.goalsAgainst != null && <span className="text-white/60"><span className="font-black text-white tabular-nums">{league.goalsAgainst}</span> {t.ga}</span>}
                  {league.goalsFor != null && league.goalsAgainst != null && (
                    <span className="font-black tabular-nums text-sm px-2 py-0.5 rounded-lg" style={{ background: (league.goalsFor - league.goalsAgainst) >= 0 ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)", color: (league.goalsFor - league.goalsAgainst) >= 0 ? "#34d399" : "#f87171" }}>{(league.goalsFor - league.goalsAgainst) >= 0 ? "+" : ""}{league.goalsFor - league.goalsAgainst} {t.gd}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Your season (player-centric stats) */}
        <div className="rounded-2xl px-6 py-5" style={{ background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.18)` }}>
          <h2 className="text-xs font-bold tracking-widest uppercase mb-4" style={{ color: G }}>⭐ {t.yourSeason}</h2>
          <div className="flex flex-wrap gap-4">
            {[
              { label: t.apps, value: totals.apps, color: "rgba(255,255,255,0.7)" },
              { label: t.goals, value: totals.goals, color: G },
              { label: t.assists, value: totals.assists, color: "#60a5fa" },
              { label: t.rating, value: totals.avgRating ? totals.avgRating.toFixed(1) : "—", color: "#fbbf24" },
              { label: t.motm, value: totals.motm, color: "#c084fc" },
            ].map(({ label, value, color }) => (
              <div key={label} className="flex flex-col items-center gap-1 px-5 py-3 rounded-xl min-w-[80px]" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-3xl font-black tabular-nums" style={{ color }}>{value}</span>
                <span className="text-white/30 text-xs font-medium text-center">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Best win / worst loss */}
        {(bestWin || worstLoss) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {bestWin ? matchCard(bestWin, t.bestWin, "#34d399", "rgba(16,185,129,0.2)", "rgba(16,185,129,0.06)") : <div />}
            {worstLoss ? matchCard(worstLoss, t.worstLoss, "#f87171", "rgba(239,68,68,0.2)", "rgba(239,68,68,0.06)") : <div />}
          </div>
        )}
      </div>
    </div>
  );
}
