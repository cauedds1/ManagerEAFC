import { useEffect, useState } from "react";
import type { PlayerCareer, PlayerAgentObjective } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { computeOverall, hasAttributes } from "@/lib/playerAttributesSchema";
import { generateObjectives, loadSquadOvrContext, type SquadOvrContext } from "@/lib/playerObjectivesApi";

const G = "#00e676";
const G_RGB = "0,230,118";

const T: Record<Lang, Record<string, string>> = {
  pt: { agent: "Seu Agente", welcome: "Bem-vindo ao {club}!", seasonGreet: "Nova temporada no {club}!", club: "clube", intro: "Vou montar suas metas para a temporada. Antes, confirme seu overall atual:", ovr: "Seu overall", analyzing: "Analisando seu elenco…", squad: "Média do elenco", generate: "Definir meus objetivos", generating: "Pensando nas suas metas…", objectives: "Seus objetivos da temporada", go: "Vamos lá!", season: "Temporada", retry: "Tentar de novo", fail: "Não consegui gerar agora. Tente de novo." },
  en: { agent: "Your Agent", welcome: "Welcome to {club}!", seasonGreet: "New season at {club}!", club: "the club", intro: "I'll set your goals for the season. First, confirm your current overall:", ovr: "Your overall", analyzing: "Analyzing your squad…", squad: "Squad average", generate: "Set my objectives", generating: "Thinking about your goals…", objectives: "Your season objectives", go: "Let's go!", season: "Season", retry: "Try again", fail: "Couldn't generate right now. Try again." },
  de: { agent: "Dein Berater", welcome: "Willkommen bei {club}!", seasonGreet: "Neue Saison bei {club}!", club: "dem Verein", intro: "Ich lege deine Saisonziele fest. Bestätige zuerst dein aktuelles Overall:", ovr: "Dein Overall", analyzing: "Analysiere deinen Kader…", squad: "Kaderschnitt", generate: "Ziele festlegen", generating: "Denke über deine Ziele nach…", objectives: "Deine Saisonziele", go: "Los geht's!", season: "Saison", retry: "Erneut versuchen", fail: "Konnte gerade nicht generieren. Versuch es erneut." },
  es: { agent: "Tu Agente", welcome: "¡Bienvenido al {club}!", seasonGreet: "¡Nueva temporada en el {club}!", club: "club", intro: "Voy a fijar tus metas para la temporada. Antes, confirma tu media actual:", ovr: "Tu media", analyzing: "Analizando tu plantilla…", squad: "Media de la plantilla", generate: "Definir mis objetivos", generating: "Pensando en tus metas…", objectives: "Tus objetivos de la temporada", go: "¡Vamos!", season: "Temporada", retry: "Reintentar", fail: "No pude generar ahora. Inténtalo de nuevo." },
};

const CAT_STYLE: Record<string, { color: string; emoji: string }> = {
  liga: { color: "#34d399", emoji: "🏆" },
  copa: { color: "#60a5fa", emoji: "🥇" },
  individual: { color: "#fbbf24", emoji: "⭐" },
  desenvolvimento: { color: "#c084fc", emoji: "📈" },
  time: { color: "#f87171", emoji: "🤝" },
};

interface Props {
  career: PlayerCareer;
  lang: Lang;
  mode?: "welcome" | "season";
  onClose: () => void;
  onGenerated: (objectives: PlayerAgentObjective[]) => void;
}

export function PlayerAgentIntroModal({ career, lang, mode = "welcome", onClose, onGenerated }: Props) {
  const t = T[lang] ?? T.pt;
  const greeting = (mode === "season" ? t.seasonGreet : t.welcome).replace("{club}", career.clubName || t.club);
  const knownOvr = hasAttributes(career.attributesDetail);
  // Free-typed string so the user can clear/edit; clamped to 40–99 on blur/use.
  const [ovr, setOvr] = useState<string>(String(knownOvr ? computeOverall(career.attributesDetail) : 70));
  const ovrNum = Math.max(40, Math.min(99, parseInt(ovr, 10) || 70));
  const [squadCtx, setSquadCtx] = useState<SquadOvrContext | null>(null);
  const [loadingSquad, setLoadingSquad] = useState(true);
  const [phase, setPhase] = useState<"intro" | "generating" | "done">("intro");
  const [intro, setIntro] = useState("");
  const [objectives, setObjectives] = useState<PlayerAgentObjective[]>([]);
  const [error, setError] = useState(false);

  // Best-effort squad average to compare the player against teammates.
  useEffect(() => {
    let cancelled = false;
    if (!career.clubId) { setLoadingSquad(false); return; }
    loadSquadOvrContext(career.clubId, career.clubName ?? "")
      .then((ctx) => { if (!cancelled) setSquadCtx(ctx); })
      .finally(() => { if (!cancelled) setLoadingSquad(false); });
    return () => { cancelled = true; };
  }, [career.clubId, career.clubName]);

  const generate = async () => {
    setPhase("generating");
    setError(false);
    try {
      const { objectives: objs, intro: msg } = await generateObjectives(career.id, {
        playerOvr: ovrNum,
        ...(squadCtx ?? {}),
        lang,
        seasonYear: career.currentSeason,
        replace: true,
      });
      setObjectives(objs);
      setIntro(msg);
      setPhase("done");
    } catch {
      setError(true);
      setPhase("intro");
    }
  };

  const finish = () => { onGenerated(objectives); onClose(); };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)", zIndex: 250, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))" }}>
      <div style={{ width: "100%", maxWidth: 480, maxHeight: "calc(100vh - 32px)", overflowY: "auto", borderRadius: 22, background: "#0b0b12", border: `1px solid rgba(${G_RGB},0.2)` }}>

        {/* Agent header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "20px 22px", borderBottom: "1px solid rgba(255,255,255,0.07)", background: `linear-gradient(135deg, rgba(${G_RGB},0.12) 0%, transparent 100%)` }}>
          <div style={{ width: 46, height: 46, borderRadius: 14, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)` }}>🧑‍💼</div>
          <div style={{ minWidth: 0 }}>
            <p style={{ color: G, fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.agent}</p>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 17 }}>{greeting}</h2>
          </div>
        </div>

        <div style={{ padding: "20px 22px" }}>
          {/* Club / position chips */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
            {career.clubName && <span style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 8, background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>🏟️ {career.clubName}</span>}
            {career.clubLeague && <span style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 8, background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>🌍 {career.clubLeague}</span>}
            {career.position && <span style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 8, background: `rgba(${G_RGB},0.1)`, color: G, border: `1px solid rgba(${G_RGB},0.25)` }}>{career.position}</span>}
            {career.currentSeason && <span style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 8, background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}>📅 {career.currentSeason}</span>}
          </div>

          {phase !== "done" && (
            <>
              <p style={{ color: "rgba(255,255,255,0.65)", fontSize: 13, lineHeight: 1.55, marginBottom: 16 }}>{t.intro}</p>

              {/* OVR input */}
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>{t.ovr}</label>
                <input type="text" inputMode="numeric" maxLength={2} value={ovr}
                  onChange={(e) => setOvr(e.target.value.replace(/\D/g, "").slice(0, 2))}
                  onBlur={() => setOvr(String(ovrNum))}
                  style={{ width: 80, padding: "10px 12px", borderRadius: 10, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 20, fontWeight: 900, textAlign: "center", outline: "none" }} />
                {/* Squad average indicator */}
                <div style={{ marginLeft: "auto", textAlign: "right" }}>
                  {loadingSquad ? (
                    <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>{t.analyzing}</span>
                  ) : squadCtx?.squadAvgOvr ? (
                    <>
                      <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10 }}>{t.squad}</p>
                      <p style={{ color: "white", fontSize: 16, fontWeight: 900 }}>{squadCtx.squadAvgOvr}</p>
                    </>
                  ) : null}
                </div>
              </div>

              {error && <p style={{ color: "#f87171", fontSize: 12, marginBottom: 12 }}>{t.fail}</p>}

              <button onClick={() => void generate()} disabled={phase === "generating"}
                style={{ width: "100%", padding: 14, borderRadius: 14, background: G, color: "#09090f", fontSize: 14, fontWeight: 900, border: "none", cursor: phase === "generating" ? "default" : "pointer", opacity: phase === "generating" ? 0.7 : 1 }}>
                {phase === "generating" ? `⏳ ${t.generating}` : `✨ ${error ? t.retry : t.generate}`}
              </button>
            </>
          )}

          {phase === "done" && (
            <>
              {/* Agent message */}
              {intro && (
                <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                  <span style={{ fontSize: 18, flexShrink: 0 }}>💬</span>
                  <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, lineHeight: 1.55, fontStyle: "italic" }}>{intro}</p>
                </div>
              )}
              <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>🎯 {t.objectives}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 18 }}>
                {objectives.map((o) => {
                  const cs = CAT_STYLE[(o.category ?? "").toLowerCase()] ?? { color: G, emoji: "🎯" };
                  return (
                    <div key={o.id} style={{ padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: `1px solid ${cs.color}30` }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                        <span style={{ fontSize: 15, flexShrink: 0 }}>{cs.emoji}</span>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ color: "white", fontWeight: 700, fontSize: 13, lineHeight: 1.35 }}>{o.title}</p>
                          {o.description && <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, marginTop: 3, lineHeight: 1.45 }}>{o.description}</p>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button onClick={finish} style={{ width: "100%", padding: 14, borderRadius: 14, background: G, color: "#09090f", fontSize: 14, fontWeight: 900, border: "none", cursor: "pointer" }}>{t.go}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
