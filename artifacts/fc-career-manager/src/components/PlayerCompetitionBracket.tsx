import { useState, useMemo } from "react";
import type { Lang } from "@/lib/i18n";
import type { PlayerCompetition } from "@/types/player";
import type { CupRun, BracketSlot } from "@/lib/playerCompetitionEngine";
import { buildBracketTree, manualKey, type ManualSlots } from "@/lib/playerCompetitionEngine";
import { getCompetitionLogoByName } from "@/lib/footballApiMap";
import { updatePlayerCompetition } from "@/lib/playerCompetitionsApi";
import { extractPhase } from "@/lib/playerCompetitionEngine";

// Canonical phases are stored in pt — localize the column headers.
const ROUND_LABELS: Record<string, Partial<Record<Lang, string>>> = {
  "Fase de Grupos": { en: "Group Stage", de: "Gruppenphase", es: "Fase de Grupos" },
  "Playoff de Acesso": { en: "Play-off Round", de: "Playoff-Runde", es: "Playoff de Acceso" },
  "Oitavas de Final": { en: "Round of 16", de: "Achtelfinale", es: "Octavos de Final" },
  "Quartas de Final": { en: "Quarter-finals", de: "Viertelfinale", es: "Cuartos de Final" },
  "Semifinal": { en: "Semi-finals", de: "Halbfinale", es: "Semifinal" },
  "Final": { en: "Final", de: "Finale", es: "Final" },
};
function roundLabel(raw: string, lang: Lang): string {
  const canon = extractPhase(raw);
  if (canon && ROUND_LABELS[canon]?.[lang]) return ROUND_LABELS[canon][lang] as string;
  if (canon && lang === "pt") return canon;
  return raw;
}

const G = "#00e676";
const G_RGB = "0,230,118";

const L: Record<Lang, Record<string, string>> = {
  pt: { champion: "Campeão", eliminated: "Eliminado", running: "Em andamento", agg: "agregado", you: "Você", addMatch: "Registrar jogo", home: "Time A", away: "Time B", save: "Salvar", cancel: "Cancelar", empty: "Nenhuma partida de mata-mata registrada", emptySub: "Registre partidas desta copa com o estágio (ex: Oitavas, Semifinal) e o chaveamento se monta sozinho.", hint: "Seu caminho entra sozinho. Toque num slot vazio para registrar os outros jogos da chave." },
  en: { champion: "Champion", eliminated: "Eliminated", running: "In progress", agg: "aggregate", you: "You", addMatch: "Add match", home: "Team A", away: "Team B", save: "Save", cancel: "Cancel", empty: "No knockout matches recorded", emptySub: "Register this cup's matches with a stage (e.g. Round of 16, Semi-final) and the bracket builds itself.", hint: "Your path fills in automatically. Tap an empty slot to record the other matches of the draw." },
  de: { champion: "Meister", eliminated: "Ausgeschieden", running: "Läuft", agg: "gesamt", you: "Du", addMatch: "Spiel erfassen", home: "Team A", away: "Team B", save: "Speichern", cancel: "Abbrechen", empty: "Keine K.-o.-Spiele erfasst", emptySub: "Erfasse die Spiele dieses Pokals mit einer Phase, und der Baum baut sich selbst.", hint: "Dein Weg wird automatisch eingetragen. Tippe auf ein leeres Feld, um die anderen Spiele zu erfassen." },
  es: { champion: "Campeón", eliminated: "Eliminado", running: "En curso", agg: "agregado", you: "Tú", addMatch: "Registrar partido", home: "Equipo A", away: "Equipo B", save: "Guardar", cancel: "Cancelar", empty: "Ningún partido de eliminatorias registrado", emptySub: "Registra los partidos de esta copa con la fase y el cuadro se arma solo.", hint: "Tu camino se rellena solo. Toca un hueco vacío para registrar los otros partidos del cuadro." },
};

function parseManual(json?: string): ManualSlots {
  try { const v = JSON.parse(json || "{}"); return (v && typeof v === "object") ? v as ManualSlots : {}; }
  catch { return {}; }
}

function TeamRow({ name, logo, score, win, dim, placeholder }: { name: string; logo?: string; score: number | null; win: boolean; dim: boolean; placeholder?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", opacity: dim ? 0.5 : 1 }}>
      {logo ? <img src={logo} alt="" style={{ width: 16, height: 16, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 16, textAlign: "center", flexShrink: 0, fontSize: 12, opacity: 0.5 }}>🛡️</span>}
      <span style={{ flex: 1, minWidth: 0, color: placeholder ? "rgba(255,255,255,0.25)" : win ? "white" : "rgba(255,255,255,0.7)", fontWeight: win ? 800 : 600, fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name || "—"}</span>
      <span style={{ color: win ? G : "rgba(255,255,255,0.5)", fontWeight: 900, fontSize: 13, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{score == null ? "" : score}</span>
    </div>
  );
}

function SlotCard({ slot, clubLogo, lang, onEdit }: { slot: BracketSlot; clubLogo?: string; lang: Lang; onEdit?: () => void }) {
  const t = L[lang] ?? L.pt;
  const filled = slot.isMine || (slot.home || slot.away);
  const won = slot.outcome === "won";
  const lost = slot.outcome === "lost";
  const border = slot.isMine ? (won ? "rgba(0,230,118,0.45)" : lost ? "rgba(248,113,113,0.4)" : `rgba(${G_RGB},0.3)`) : "rgba(255,255,255,0.09)";

  if (!filled) {
    return (
      <button onClick={onEdit} style={{ width: "100%", borderRadius: 10, border: "1px dashed rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.02)", color: "rgba(255,255,255,0.35)", padding: "12px 10px", fontSize: 11.5, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
        <span style={{ fontSize: 14 }}>+</span> {t.addMatch}
      </button>
    );
  }

  return (
    <div style={{ position: "relative", borderRadius: 10, overflow: "hidden", background: slot.isMine ? `rgba(${G_RGB},0.05)` : "rgba(255,255,255,0.03)", border: `1px solid ${border}` }}>
      {slot.isMine && <div style={{ position: "absolute", top: 4, right: 6, fontSize: 8.5, fontWeight: 800, color: G, letterSpacing: "0.05em" }}>{t.you.toUpperCase()}</div>}
      <TeamRow name={slot.home} logo={slot.isMine ? clubLogo : undefined} score={slot.homeScore} win={slot.isMine ? won : (slot.homeScore ?? -1) > (slot.awayScore ?? -1)} dim={slot.isMine ? lost : (slot.homeScore ?? 0) < (slot.awayScore ?? 0)} />
      <div style={{ height: 1, background: "rgba(255,255,255,0.06)" }} />
      <TeamRow name={slot.away} score={slot.awayScore} win={slot.isMine ? lost : (slot.awayScore ?? -1) > (slot.homeScore ?? -1)} dim={slot.isMine ? won : (slot.awayScore ?? 0) < (slot.homeScore ?? 0)} />
      {!slot.isMine && onEdit && (
        <button onClick={onEdit} style={{ position: "absolute", top: 0, right: 0, width: 34, height: 34, borderRadius: 8, background: "rgba(0,0,0,0.3)", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>✎</button>
      )}
      {slot.isMine && (slot.twoLeg || slot.penalties) && (
        <div style={{ padding: "0 10px 5px", display: "flex", gap: 6 }}>
          {slot.twoLeg && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 9 }}>{t.agg}</span>}
          {slot.penalties && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 9 }}>· pen</span>}
        </div>
      )}
    </div>
  );
}

function SlotEditor({ initial, lang, onSave, onCancel }: {
  initial: { home: string; homeScore: number | null; away: string; awayScore: number | null };
  lang: Lang; onSave: (v: { home: string; homeScore: number | null; away: string; awayScore: number | null }) => void; onCancel: () => void;
}) {
  const t = L[lang] ?? L.pt;
  const [home, setHome] = useState(initial.home);
  const [away, setAway] = useState(initial.away);
  const [hs, setHs] = useState(initial.homeScore == null ? "" : String(initial.homeScore));
  const [as, setAs] = useState(initial.awayScore == null ? "" : String(initial.awayScore));
  const inp: React.CSSProperties = { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 7, color: "white", fontSize: 12, padding: "6px 8px", outline: "none", boxSizing: "border-box" };
  const num = (v: string) => v.trim() === "" ? null : Math.max(0, Math.round(Number(v) || 0));
  return (
    <div style={{ borderRadius: 10, border: `1px solid rgba(${G_RGB},0.3)`, background: "#12121c", padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 5 }}>
        <input value={home} onChange={(e) => setHome(e.target.value)} onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" })} placeholder={t.home} style={{ ...inp, flex: 1, minWidth: 0 }} autoFocus />
        <input value={hs} onChange={(e) => setHs(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" style={{ ...inp, width: 38, textAlign: "center" }} />
      </div>
      <div style={{ display: "flex", gap: 5 }}>
        <input value={away} onChange={(e) => setAway(e.target.value)} onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" })} placeholder={t.away} style={{ ...inp, flex: 1, minWidth: 0 }} />
        <input value={as} onChange={(e) => setAs(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" style={{ ...inp, width: 38, textAlign: "center" }} />
      </div>
      <div style={{ display: "flex", gap: 5 }}>
        <button onClick={onCancel} style={{ flex: 1, padding: "6px 0", borderRadius: 7, background: "rgba(255,255,255,0.06)", border: "none", color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
        <button onClick={() => onSave({ home: home.trim(), homeScore: num(hs), away: away.trim(), awayScore: num(as) })} style={{ flex: 1, padding: "6px 0", borderRadius: 7, background: G, border: "none", color: "#09090f", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>{t.save}</button>
      </div>
    </div>
  );
}

export function PlayerCompetitionBracket({ run, comp, careerId, clubName, clubLogo, lang, onSaved }: {
  run: CupRun; comp: PlayerCompetition; careerId: number; clubName: string; clubLogo?: string; lang: Lang; onSaved?: () => void;
}) {
  const t = L[lang] ?? L.pt;
  const compLogo = getCompetitionLogoByName(comp.name);
  const [manual, setManual] = useState<ManualSlots>(() => parseManual(comp.bracketJson));
  const [editing, setEditing] = useState<string | null>(null); // manualKey being edited

  const tree = useMemo(() => buildBracketTree(run, clubName, manual), [run, clubName, manual]);

  const persist = async (next: ManualSlots) => {
    setManual(next);
    try { await updatePlayerCompetition(careerId, comp.id, { bracketJson: JSON.stringify(next) } as never); onSaved?.(); }
    catch { /* keep local */ }
  };

  const saveSlot = (key: string, v: { home: string; homeScore: number | null; away: string; awayScore: number | null }) => {
    const next = { ...manual };
    if (!v.home && !v.away && v.homeScore == null && v.awayScore == null) delete next[key];
    else next[key] = v;
    setEditing(null);
    void persist(next);
  };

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
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        {compLogo ? <img src={compLogo} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} /> : <span style={{ fontSize: 22 }}>🏆</span>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: "white", fontWeight: 800, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{comp.name}</div>
        </div>
        {run.status === "champion" ? (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(251,191,36,0.14)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.3)", fontWeight: 800, fontSize: 12 }}>🏆 {t.champion}</span>
        ) : run.status === "eliminated" ? (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.25)", fontWeight: 700, fontSize: 12 }}>{t.eliminated}</span>
        ) : (
          <span style={{ padding: "5px 12px", borderRadius: 999, background: "rgba(52,211,153,0.1)", color: "#34d399", border: "1px solid rgba(52,211,153,0.2)", fontWeight: 700, fontSize: 12 }}>{t.running}</span>
        )}
      </div>
      <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 11.5, margin: "0 0 16px", lineHeight: 1.4 }}>{t.hint}</p>

      {/* Bracket columns */}
      <div style={{ display: "flex", gap: 14, overflowX: "auto", paddingBottom: 10, alignItems: "stretch" }}>
        {tree.map((round) => (
          <div key={round.roundFromFinal} style={{ flexShrink: 0, width: 208, display: "flex", flexDirection: "column" }}>
            <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8, paddingLeft: 2 }}>{roundLabel(round.label, lang) || "—"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, justifyContent: "space-around", flex: 1 }}>
              {round.slots.map((slot, sIdx) => {
                const key = manualKey(round.keyBase, sIdx);
                if (editing === key) {
                  const cur = manual[key] ?? { home: "", homeScore: null, away: "", awayScore: null };
                  return <SlotEditor key={key} initial={cur} lang={lang} onSave={(v) => saveSlot(key, v)} onCancel={() => setEditing(null)} />;
                }
                return <SlotCard key={key} slot={slot} clubLogo={clubLogo} lang={lang} onEdit={slot.isMine ? undefined : () => setEditing(key)} />;
              })}
            </div>
          </div>
        ))}
        {/* Champion end-cap */}
        {run.status === "champion" && (
          <div style={{ flexShrink: 0, alignSelf: "center", paddingTop: 22, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <div style={{ width: 64, height: 64, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(251,191,36,0.12)", border: "1px solid rgba(251,191,36,0.3)", fontSize: 34, filter: "drop-shadow(0 0 12px rgba(251,191,36,0.4))" }}>🏆</div>
            <span style={{ color: "#fbbf24", fontWeight: 800, fontSize: 12 }}>{t.champion}</span>
          </div>
        )}
      </div>
    </div>
  );
}
