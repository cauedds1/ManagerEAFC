import React from "react";
import type { Lang } from "@/lib/i18n";
import { GoalTypePicker } from "@/components/GoalTypePicker";

const G = "#00e676";

export type PosGroup = "GOL" | "DEF" | "MID" | "ATA";

export interface PerfGoal { id: string; minute: string; type: string; assistId?: number | null }

export interface PlayerPerf {
  rating: number;
  goals: PerfGoal[];
  assists: string;
  // stats (strings for input handling)
  shots: string; shotAccuracy: string; passes: string; passesAccuracy: string; keyPasses: string;
  dribbles: string; dribbleSuccess: string; recoveries: string; losses: string;
  tackles: string; tackleSuccess: string; saves: string; penaltiesSaved: string;
  // events
  ownGoal: boolean; ownGoalMinute: string;
  missedPenalty: boolean; missedPenaltyMinute: string;
  yellowCard: boolean; yellowCardMinute: string; yellowCard2: boolean; yellowCard2Minute: string;
  redCard: boolean; redCardMinute: string;
  injured: boolean; injuryMinute: string;
  substituted: boolean; subMinute: string; subDirection: "off" | "on";
  /**
   * The match happened but you were not on the pitch — injured, suspended, or
   * an unused substitute. It still belongs in the log as a club fixture; it is
   * simply not an appearance, so it contributes no minutes, no rating and no
   * stats to your season.
   */
  didNotPlay?: boolean;
  // Full per-tab stats captured via the Full Stats drawer (Player Mode).
  // Persisted verbatim inside the match eventsJson alongside the rest of perf.
  fullStats?: Record<string, number | string>;
}

export function defaultPerf(rating = 7): PlayerPerf {
  return {
    rating, goals: [], assists: "0",
    shots: "0", shotAccuracy: "0", passes: "0", passesAccuracy: "0", keyPasses: "0",
    dribbles: "0", dribbleSuccess: "0", recoveries: "0", losses: "0",
    tackles: "0", tackleSuccess: "0", saves: "0", penaltiesSaved: "0",
    ownGoal: false, ownGoalMinute: "", missedPenalty: false, missedPenaltyMinute: "",
    yellowCard: false, yellowCardMinute: "", yellowCard2: false, yellowCard2Minute: "",
    redCard: false, redCardMinute: "", injured: false, injuryMinute: "",
    substituted: false, subMinute: "", subDirection: "off", didNotPlay: false,
  };
}

/** Minutes played, derived from the substitution event (full match = 90). */
export function perfMinutes(p: PlayerPerf): number {
  if (p.didNotPlay) return 0;
  if (!p.substituted) return 90;
  const raw = parseInt(p.subMinute, 10);
  // Substituted but no minute typed yet → treat as a full match rather than
  // 0min (off) / 90min (on), which read as wildly different data.
  if (isNaN(raw) || raw <= 0) return 90;
  const m = Math.min(120, raw);
  return p.subDirection === "off" ? m : Math.max(0, 90 - Math.min(90, m));
}

const T: Record<Lang, Record<string, string>> = {
  pt: { rating: "Nota", goalsSection: "Gols", addGoal: "+ Gol", noGoals: "Nenhum gol", stats: "Estatísticas", events: "Eventos", minute: "Minuto", min: "min", assists: "Assist.", total: "Total", key: "Chave", shots: "Finalizações", passes: "Passes", dribbles: "Dribles", recLoss: "Rec. / Perdas", rec: "Rec.", loss: "Perdas", duels: "Divididas", saves: "Defesas", pensSaved: "Pênaltis def.", gk: "Goleiro", ownGoal: "Gol contra", missedPen: "Pênalti perdido", yellow: "Cartão amarelo", yellow1: "1º amarelo", yellow2: "2º amarelo", red: "Cartão vermelho", injured: "Lesionado", subbed: "Substituído", subOff: "Saí aos", subOn: "Entrei aos", poor: "Ruim", below: "Abaixo", avg: "Regular", good: "Bom", great: "Ótimo", exc: "Excelente", dnp: "Não joguei esta partida", dnpHint: "A partida fica no seu histórico como jogo do time, mas não conta como jogo seu — sem minutos, sem nota e sem estatísticas na temporada.", },
  en: { rating: "Rating", goalsSection: "Goals", addGoal: "+ Goal", noGoals: "No goals", stats: "Statistics", events: "Events", minute: "Minute", min: "min", assists: "Assists", total: "Total", key: "Key", shots: "Shots", passes: "Passes", dribbles: "Dribbles", recLoss: "Rec. / Losses", rec: "Rec.", loss: "Losses", duels: "Tackles", saves: "Saves", pensSaved: "Pens saved", gk: "Goalkeeper", ownGoal: "Own goal", missedPen: "Missed penalty", yellow: "Yellow card", yellow1: "1st yellow", yellow2: "2nd yellow", red: "Red card", injured: "Injured", subbed: "Substituted", subOff: "Off at", subOn: "On at", poor: "Poor", below: "Below", avg: "Average", good: "Good", great: "Great", exc: "Excellent", dnp: "I did not play this match", dnpHint: "The match stays in your log as a team fixture, but it is not an appearance — no minutes, no rating and no stats added to your season.", },
  de: { rating: "Note", goalsSection: "Tore", addGoal: "+ Tor", noGoals: "Keine Tore", stats: "Statistiken", events: "Ereignisse", minute: "Minute", min: "Min", assists: "Vorlagen", total: "Gesamt", key: "Schlüssel", shots: "Schüsse", passes: "Pässe", dribbles: "Dribblings", recLoss: "Rec. / Verluste", rec: "Rec.", loss: "Verluste", duels: "Zweikämpfe", saves: "Paraden", pensSaved: "Geh. Elfm.", gk: "Torwart", ownGoal: "Eigentor", missedPen: "Verschossen", yellow: "Gelbe Karte", yellow1: "1. Gelb", yellow2: "2. Gelb", red: "Rote Karte", injured: "Verletzt", subbed: "Ausgewechselt", subOff: "Raus in", subOn: "Rein in", poor: "Schwach", below: "Mäßig", avg: "Durchschn.", good: "Gut", great: "Stark", exc: "Exzellent", dnp: "Ich habe nicht gespielt", dnpHint: "Das Spiel bleibt als Team-Partie im Verlauf, zählt aber nicht als Einsatz — keine Minuten, keine Note, keine Statistiken für die Saison.", },
  es: { rating: "Nota", goalsSection: "Goles", addGoal: "+ Gol", noGoals: "Sin goles", stats: "Estadísticas", events: "Eventos", minute: "Minuto", min: "min", assists: "Asist.", total: "Total", key: "Clave", shots: "Tiros", passes: "Pases", dribbles: "Regates", recLoss: "Rec. / Pérdidas", rec: "Rec.", loss: "Pérdidas", duels: "Entradas", saves: "Paradas", pensSaved: "Penaltis par.", gk: "Portero", ownGoal: "Gol en contra", missedPen: "Penalti fallado", yellow: "Tarjeta amarilla", yellow1: "1ª amarilla", yellow2: "2ª amarilla", red: "Tarjeta roja", injured: "Lesionado", subbed: "Sustituido", subOff: "Salí al", subOn: "Entré al", poor: "Malo", below: "Bajo", avg: "Regular", good: "Bueno", great: "Genial", exc: "Excelente", dnp: "No jugué este partido", dnpHint: "El partido queda en tu historial como partido del equipo, pero no cuenta como participación — sin minutos, sin nota y sin estadísticas en la temporada.", },
};

function ratingColor(v: number) {
  if (v < 5) return "#ef4444"; if (v < 6) return "#f97316"; if (v < 7) return "#eab308"; if (v < 8) return "#84cc16"; return "#22c55e";
}
function ratingLabel(t: Record<string, string>, v: number) {
  if (v < 5) return t.poor; if (v < 6) return t.below; if (v < 7) return t.avg; if (v < 8) return t.good; if (v < 9) return t.great; return t.exc;
}
interface Props { perf: PlayerPerf; setPerf: React.Dispatch<React.SetStateAction<PlayerPerf>>; posGroup: PosGroup; lang: Lang; assistOptions?: { id: number; name: string }[] }

export function PlayerPerformanceCard({ perf, setPerf, posGroup, lang, assistOptions = [] }: Props) {
  const t = T[lang] ?? T.pt;
  const assistLabel = lang === "en" ? "Assist" : lang === "de" ? "Vorlage" : lang === "es" ? "Asistencia" : "Assistência";
  const noAssist = lang === "en" ? "No assist" : lang === "de" ? "Keine Vorlage" : lang === "es" ? "Sin asistencia" : "Sem assistência";
  const up = (p: Partial<PlayerPerf>) => setPerf((s) => ({ ...s, ...p }));
  const setStat = (k: keyof PlayerPerf) => (e: React.ChangeEvent<HTMLInputElement>) => up({ [k]: e.target.value } as Partial<PlayerPerf>);

  const numInput = (value: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void, w = "w-14", max = 999, ph?: string) => (
    <input type="number" min={0} max={max} value={value} onChange={onChange} placeholder={ph}
      className={`${w} px-2 py-1.5 rounded-lg text-white text-sm text-right tabular-nums`} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
  );
  const minuteInput = (value: string, key: keyof PlayerPerf) => (
    <div className="flex items-center gap-2 pl-11">
      <span className="text-white/40 text-xs">{t.minute}</span>
      {numInput(value, setStat(key), "w-16", 120, "'")}
    </div>
  );
  const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button type="button" onClick={() => onChange(!checked)} className="flex items-center gap-2 w-full">
      <div className="relative w-9 h-5 rounded-full flex-shrink-0 transition-colors" style={{ background: checked ? G : "rgba(255,255,255,0.1)" }}>
        <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all" style={{ left: checked ? "calc(100% - 1.125rem)" : "0.125rem" }} />
      </div>
      <span className="text-white/70 text-sm">{label}</span>
    </button>
  );

  const statRow = (icon: string, label: string, node: React.ReactNode) => (
    <div className="flex items-center gap-3 py-2 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
      <span className="text-base w-6 text-center flex-shrink-0">{icon}</span>
      <span className="text-white/55 text-xs flex-shrink-0 w-20">{label}</span>
      <div className="flex-1 flex items-center justify-end gap-1">{node}</div>
    </div>
  );

  // Injured, suspended or an unused sub: the fixture still belongs in the log,
  // but nothing below applies, so the rest of the card is put away entirely.
  if (perf.didNotPlay) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <Toggle checked onChange={() => up({ didNotPlay: false })} label={t.dnp} />
        </div>
        <p className="text-white/35 text-xs leading-relaxed px-1">{t.dnpHint}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl p-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <Toggle checked={false} onChange={() => up({ didNotPlay: true })} label={t.dnp} />
      </div>

      {/* NOTA */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.rating}</span>
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: `${ratingColor(perf.rating)}22`, color: ratingColor(perf.rating) }}>{ratingLabel(t, perf.rating)}</span>
            <span className="text-2xl font-black tabular-nums" style={{ color: ratingColor(perf.rating) }}>{perf.rating.toFixed(1)}</span>
          </div>
        </div>
        <input type="range" min={0} max={10} step={0.1} value={perf.rating} onChange={(e) => up({ rating: parseFloat(e.target.value) })} className="w-full" style={{ accentColor: ratingColor(perf.rating) }} />
      </div>

      {/* GOLS */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.goalsSection}</span>
          <button type="button" onClick={() => up({ goals: [...perf.goals, { id: `g-${Date.now()}-${perf.goals.length}`, minute: "", type: "normal" }] })}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: `${G}26`, color: G }}>{t.addGoal}</button>
        </div>
        {perf.goals.length === 0 ? (
          <p className="text-white/20 text-xs text-center py-1">{t.noGoals}</p>
        ) : (
          <div className="space-y-2">
            {perf.goals.map((g, i) => (
              <div key={g.id} className="rounded-xl px-2.5 py-2 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/45 text-[11px] font-semibold">{t.goalsSection} {i + 1}</span>
                  <div className="flex items-center gap-2">
                    <input type="number" min={1} max={120} value={g.minute} placeholder="'" onChange={(e) => up({ goals: perf.goals.map((x, j) => j === i ? { ...x, minute: e.target.value } : x) })}
                      className="w-14 px-2 py-1.5 rounded-lg text-white text-sm text-center" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }} />
                    <button type="button" onClick={() => up({ goals: perf.goals.filter((_, j) => j !== i) })} className="w-6 h-6 flex items-center justify-center text-white/30 hover:text-red-400">×</button>
                  </div>
                </div>
                <GoalTypePicker value={g.type} lang={lang} onChange={(type) => up({ goals: perf.goals.map((x, j) => j === i ? { ...x, type } : x) })} />
                {assistOptions.length > 0 && (
                  <div className="flex items-center gap-2">
                    <label className="text-white/40 text-xs w-16 flex-shrink-0">{assistLabel}</label>
                    <select value={g.assistId ?? ""} onChange={(e) => up({ goals: perf.goals.map((x, j) => j === i ? { ...x, assistId: e.target.value ? Number(e.target.value) : null } : x) })}
                      className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}>
                      <option value="" style={{ background: "#0c0c14" }}>{noAssist}</option>
                      {assistOptions.map((o) => <option key={o.id} value={o.id} style={{ background: "#0c0c14" }}>{o.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ESTATÍSTICAS */}
      <div>
        <span className="text-white/50 text-xs font-medium uppercase tracking-wider block mb-2">{t.stats}</span>
        <div className="space-y-0">
          {posGroup === "GOL" ? (
            <>
              {statRow("🧤", t.saves, numInput(perf.saves, setStat("saves"), "w-16"))}
              {statRow("🥅", t.pensSaved, numInput(perf.penaltiesSaved, setStat("penaltiesSaved"), "w-16"))}
            </>
          ) : (
            <>
              {statRow("⚽", t.shots, <>{numInput(perf.shots, setStat("shots"), "w-14", 999, t.total)}{numInput(perf.shotAccuracy, setStat("shotAccuracy"), "w-12", 100, "%")}<span className="text-white/30 text-xs">%</span></>)}
              {statRow("🎯", t.passes, <>{numInput(perf.passes, setStat("passes"), "w-14", 999, t.total)}{numInput(perf.passesAccuracy, setStat("passesAccuracy"), "w-12", 100, "%")}<span className="text-white/30 text-xs">%</span>{numInput(perf.keyPasses, setStat("keyPasses"), "w-12", 999, t.key)}</>)}
              {statRow("🔄", t.dribbles, <>{numInput(perf.dribbles, setStat("dribbles"), "w-14", 999, t.total)}{numInput(perf.dribbleSuccess, setStat("dribbleSuccess"), "w-12", 100, "%")}<span className="text-white/30 text-xs">%</span></>)}
              {statRow("🛡️", t.recLoss, <>{numInput(perf.recoveries, setStat("recoveries"), "w-14", 999, t.rec)}<span className="text-white/20 text-xs">|</span>{numInput(perf.losses, setStat("losses"), "w-14", 999, t.loss)}</>)}
              {statRow("🅰️", t.assists, numInput(perf.assists, setStat("assists"), "w-14"))}
              {posGroup === "DEF" && statRow("🦵", t.duels, <>{numInput(perf.tackles, setStat("tackles"), "w-14", 999, t.total)}{numInput(perf.tackleSuccess, setStat("tackleSuccess"), "w-12", 100, "%")}<span className="text-white/30 text-xs">%</span></>)}
            </>
          )}
        </div>
      </div>

      {/* EVENTOS */}
      <div>
        <span className="text-white/50 text-xs font-medium uppercase tracking-wider block mb-2">{t.events}</span>
        <div className="space-y-2">
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <Toggle checked={perf.ownGoal} onChange={(v) => up({ ownGoal: v })} label={t.ownGoal} />
            {perf.ownGoal && minuteInput(perf.ownGoalMinute, "ownGoalMinute")}
          </div>
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <Toggle checked={perf.missedPenalty} onChange={(v) => up({ missedPenalty: v })} label={t.missedPen} />
            {perf.missedPenalty && minuteInput(perf.missedPenaltyMinute, "missedPenaltyMinute")}
          </div>
          {/* Yellow */}
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <Toggle checked={perf.yellowCard} onChange={(v) => up(v ? { yellowCard: true } : { yellowCard: false, yellowCardMinute: "", yellowCard2: false, yellowCard2Minute: "", redCard: perf.yellowCard2 ? false : perf.redCard })} label={t.yellow} />
            {perf.yellowCard && (
              <div className="pl-11 space-y-2">
                <div className="flex items-center gap-2"><span className="text-white/40 text-xs w-16 flex-shrink-0">{t.yellow1}</span>{numInput(perf.yellowCardMinute, setStat("yellowCardMinute"), "w-16", 120, "'")}</div>
                <Toggle checked={perf.yellowCard2} onChange={(v) => up(v ? { yellowCard2: true, redCard: true } : { yellowCard2: false, yellowCard2Minute: "", redCard: false })} label={t.yellow2} />
                {perf.yellowCard2 && <div className="flex items-center gap-2"><span className="text-white/40 text-xs w-16 flex-shrink-0">{t.yellow2}</span>{numInput(perf.yellowCard2Minute, setStat("yellowCard2Minute"), "w-16", 120, "'")}</div>}
              </div>
            )}
          </div>
          {/* Red */}
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            {perf.yellowCard2 ? (
              <div className="flex items-center gap-3 opacity-80">
                <div style={{ width: 36, height: 20, borderRadius: 10, flexShrink: 0, background: "rgba(239,68,68,0.35)", border: "1px solid rgba(239,68,68,0.5)", display: "flex", alignItems: "center", padding: 2 }}>
                  <div style={{ width: 16, height: 16, borderRadius: 8, background: "#ef4444", marginLeft: "auto" }} />
                </div>
                <span className="text-white/55 text-sm flex-1">{t.red}</span>
                <span className="text-xs text-white/30 italic">{perf.yellowCard2Minute ? `${perf.yellowCard2Minute}'` : ""}</span>
              </div>
            ) : (
              <>
                <Toggle checked={perf.redCard} onChange={(v) => up({ redCard: v })} label={t.red} />
                {perf.redCard && minuteInput(perf.redCardMinute, "redCardMinute")}
              </>
            )}
          </div>
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <Toggle checked={perf.injured} onChange={(v) => up({ injured: v })} label={t.injured} />
            {perf.injured && minuteInput(perf.injuryMinute, "injuryMinute")}
          </div>
          {/* Substituted → drives minutes */}
          <div className="rounded-xl p-3 space-y-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <Toggle checked={perf.substituted} onChange={(v) => up({ substituted: v })} label={t.subbed} />
            {perf.substituted && (
              <div className="pl-11 space-y-2">
                <div className="flex gap-1.5">
                  {(["off", "on"] as const).map((d) => (
                    <button key={d} type="button" onClick={() => up({ subDirection: d })} className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                      style={{ background: perf.subDirection === d ? `${G}26` : "rgba(255,255,255,0.05)", color: perf.subDirection === d ? G : "rgba(255,255,255,0.4)", border: perf.subDirection === d ? `1px solid ${G}55` : "1px solid rgba(255,255,255,0.08)" }}>
                      {d === "off" ? t.subOff : t.subOn}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2"><span className="text-white/40 text-xs">{t.minute}</span>{numInput(perf.subMinute, setStat("subMinute"), "w-16", 120, "'")}<span className="text-white/30 text-xs">{t.min}</span></div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
