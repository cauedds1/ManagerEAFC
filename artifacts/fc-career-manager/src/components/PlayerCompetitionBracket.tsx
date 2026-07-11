import type { Lang } from "@/lib/i18n";
import type { CupRun, CupRound } from "@/lib/playerCompetitionEngine";
import { getCompetitionLogoByName } from "@/lib/footballApiMap";

const G = "#00e676";

const L: Record<Lang, Record<string, string>> = {
  pt: { champion: "Campeão", eliminated: "Eliminado", running: "Em andamento", agg: "agregado", empty: "Nenhuma partida de mata-mata registrada", emptySub: "Registre partidas desta copa com o estágio (ex: Oitavas, Semifinal) e o chaveamento se monta sozinho." },
  en: { champion: "Champion", eliminated: "Eliminated", running: "In progress", agg: "aggregate", empty: "No knockout matches recorded", emptySub: "Register this cup's matches with a stage (e.g. Round of 16, Semi-final) and the bracket builds itself." },
  de: { champion: "Meister", eliminated: "Ausgeschieden", running: "Läuft", agg: "gesamt", empty: "Keine K.-o.-Spiele erfasst", emptySub: "Erfasse die Spiele dieses Pokals mit einer Phase, und der Baum baut sich selbst." },
  es: { champion: "Campeón", eliminated: "Eliminado", running: "En curso", agg: "agregado", empty: "Ningún partido de eliminatorias registrado", emptySub: "Registra los partidos de esta copa con la fase y el cuadro se arma solo." },
};

function TeamRow({ name, logo, score, win, dim }: { name: string; logo?: string; score: number; win: boolean; dim: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", opacity: dim ? 0.45 : 1 }}>
      {logo ? <img src={logo} alt="" style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 18, textAlign: "center", flexShrink: 0 }}>🛡️</span>}
      <span style={{ flex: 1, minWidth: 0, color: win ? "white" : "rgba(255,255,255,0.7)", fontWeight: win ? 800 : 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
      <span style={{ color: win ? G : "rgba(255,255,255,0.55)", fontWeight: 900, fontSize: 14, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{score}</span>
    </div>
  );
}

function RoundCard({ r, clubName, clubLogo, lang }: { r: CupRound; clubName: string; clubLogo?: string; lang: Lang }) {
  const t = L[lang] ?? L.pt;
  const won = r.outcome === "won";
  const lost = r.outcome === "lost";
  const borderColor = won ? "rgba(0,230,118,0.4)" : lost ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.1)";
  return (
    <div style={{ flexShrink: 0, width: 210 }}>
      <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, paddingLeft: 2 }}>{r.stage || "—"}</div>
      <div style={{ borderRadius: 12, overflow: "hidden", background: "rgba(255,255,255,0.03)", border: `1px solid ${borderColor}` }}>
        <TeamRow name={clubName} logo={clubLogo} score={r.myScore} win={won} dim={lost} />
        <div style={{ height: 1, background: "rgba(255,255,255,0.06)" }} />
        <TeamRow name={r.opponent} logo={r.opponentLogo} score={r.oppScore} win={lost} dim={won} />
      </div>
      {(r.twoLeg || r.penalties) && (
        <div style={{ marginTop: 4, paddingLeft: 2, display: "flex", gap: 6 }}>
          {r.twoLeg && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>{t.agg}</span>}
          {r.penalties && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>· pen</span>}
        </div>
      )}
    </div>
  );
}

function Connector({ won }: { won: boolean }) {
  return (
    <div style={{ flexShrink: 0, alignSelf: "center", display: "flex", alignItems: "center", paddingTop: 20 }}>
      <svg width={22} height={14} viewBox="0 0 22 14" fill="none">
        <path d="M1 7h20M15 1l6 6-6 6" stroke={won ? G : "rgba(255,255,255,0.2)"} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function PlayerCompetitionBracket({ run, compName, clubName, clubLogo, lang }: {
  run: CupRun; compName: string; clubName: string; clubLogo?: string; lang: Lang;
}) {
  const t = L[lang] ?? L.pt;
  const compLogo = getCompetitionLogoByName(compName);

  if (run.rounds.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "36px 12px" }}>
        <div style={{ fontSize: 34, marginBottom: 10, opacity: 0.5 }}>🏆</div>
        <p style={{ color: "rgba(255,255,255,0.6)", fontWeight: 700, fontSize: 14, margin: "0 0 6px" }}>{t.empty}</p>
        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12.5, margin: 0, lineHeight: 1.5, maxWidth: 320, marginInline: "auto" }}>{t.emptySub}</p>
      </div>
    );
  }

  return (
    <div>
      {/* Status banner */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        {compLogo ? <img src={compLogo} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} /> : <span style={{ fontSize: 22 }}>🏆</span>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: "white", fontWeight: 800, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{compName}</div>
        </div>
        {run.status === "champion" ? (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(251,191,36,0.14)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.3)", fontWeight: 800, fontSize: 12 }}>🏆 {t.champion}</span>
        ) : run.status === "eliminated" ? (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.25)", fontWeight: 700, fontSize: 12 }}>{t.eliminated}</span>
        ) : (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(52,211,153,0.1)", color: "#34d399", border: "1px solid rgba(52,211,153,0.2)", fontWeight: 700, fontSize: 12 }}>{t.running}</span>
        )}
      </div>

      {/* Horizontal run / bracket */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 4, overflowX: "auto", paddingBottom: 8 }}>
        {run.rounds.map((r, i) => (
          <div key={r.key} style={{ display: "flex", alignItems: "flex-start" }}>
            <RoundCard r={r} clubName={clubName} clubLogo={clubLogo} lang={lang} />
            {i < run.rounds.length - 1 && <Connector won={r.outcome === "won"} />}
          </div>
        ))}
        {/* Trophy end-cap when champion */}
        {run.status === "champion" && (
          <>
            <Connector won />
            <div style={{ flexShrink: 0, alignSelf: "center", paddingTop: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <div style={{ width: 64, height: 64, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(251,191,36,0.12)", border: "1px solid rgba(251,191,36,0.3)", fontSize: 34, filter: "drop-shadow(0 0 12px rgba(251,191,36,0.4))" }}>🏆</div>
              <span style={{ color: "#fbbf24", fontWeight: 800, fontSize: 12 }}>{t.champion}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
