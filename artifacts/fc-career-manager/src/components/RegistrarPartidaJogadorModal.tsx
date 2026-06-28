import { useState, useEffect, useRef } from "react";
import type { PlayerMatch, PlayerCareer } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";
import { ClubBadge, ScoreInput, OpponentAutocomplete } from "@/components/PlayerMatchPickers";
import { MatchLineupEditor } from "@/components/MatchLineupEditor";
import { playerAutoFillForCompetition, findFirstLegInfo, recentCompetitions, type FirstLegInfo } from "@/lib/playerMatchAutoFill";

interface Props {
  careerId: number;
  editMatch: PlayerMatch | null;
  allMatches?: PlayerMatch[];
  lang: Lang;
  onClose: () => void;
  onSaved: (match: PlayerMatch) => void;
}

type Leg = "single" | "first_leg" | "second_leg";
type Loc = "casa" | "fora" | "neutro";
interface OppGoal { minute: string; name: string }

type MatchForm = {
  date: string; clubName: string; clubLogo: string; opponentName: string; opponentLogo: string;
  competition: string; stage: string; location: Loc; legType: Leg; tieId: string; tablePosition: string; motm: string;
  myGoals: string; opponentGoals: string; rating: string;
  goals: string; assists: string; yellowCards: string; redCards: string; seasonYear: string; notes: string;
  // Compact stat layout (Finalizações / Passes / Dribles / Rec.-Perdas)
  shots: string; shotAccuracy: string; passes: string; passesAccuracy: string; keyPasses: string;
  dribbles: string; dribbleSuccess: string; recoveries: string; losses: string;
  // Position-specific: defenders (divididas), goalkeepers (defesas)
  tackles: string; tackleSuccess: string; saves: string; penaltiesSaved: string;
};

const defaultForm: MatchForm = {
  date: new Date().toISOString().slice(0, 10),
  clubName: "", clubLogo: "", opponentName: "", opponentLogo: "", competition: "", stage: "", location: "casa", legType: "single", tieId: "", tablePosition: "", motm: "",
  myGoals: "0", opponentGoals: "0", rating: "7", goals: "0", assists: "0",
  yellowCards: "0", redCards: "0", seasonYear: "", notes: "",
  shots: "0", shotAccuracy: "0", passes: "0", passesAccuracy: "0", keyPasses: "0",
  dribbles: "0", dribbleSuccess: "0", recoveries: "0", losses: "0",
  tackles: "0", tackleSuccess: "0", saves: "0", penaltiesSaved: "0",
};

function toForm(m: PlayerMatch): MatchForm {
  return {
    date: m.date, clubName: m.clubName, clubLogo: m.clubLogo ?? "", opponentName: m.opponentName, opponentLogo: m.opponentLogo ?? "",
    competition: m.competition, stage: m.stage ?? "", location: (m.location as Loc) ?? "casa", legType: (m.legType as Leg) ?? "single", tieId: m.tieId ?? "", tablePosition: m.tablePosition ?? "", motm: m.motm ?? "",
    myGoals: String(m.myGoals), opponentGoals: String(m.opponentGoals), rating: m.rating,
    goals: String(m.goals), assists: String(m.assists), yellowCards: String(m.yellowCards), redCards: String(m.redCards),
    seasonYear: m.seasonYear, notes: m.notes,
    shots: String(m.shots), shotAccuracy: String(m.shotAccuracy ?? 0), passes: String(m.passes ?? 0), passesAccuracy: String(m.passesAccuracy), keyPasses: String(m.keyPasses),
    dribbles: String(m.dribbles ?? 0), dribbleSuccess: String(m.dribbleSuccess ?? 0), recoveries: String(m.recoveries ?? 0), losses: String(m.losses ?? 0),
    tackles: String(m.tackles ?? 0), tackleSuccess: String(m.tackleSuccess ?? 0), saves: String(m.saves ?? 0), penaltiesSaved: String(m.penaltiesSaved ?? 0),
  };
}

function N(v: string): number { return parseInt(v, 10) || 0; }

const LOC_ICON: Record<Loc, string> = { casa: "🏟️", fora: "✈️", neutro: "🏳️" };

type PosGroup = "GOL" | "DEF" | "MID" | "ATA";
const POS_GROUP: Record<string, PosGroup> = {
  GK: "GOL", CB: "DEF", LB: "DEF", RB: "DEF",
  CDM: "MID", CM: "MID", CAM: "MID",
  LW: "ATA", RW: "ATA", CF: "ATA", ST: "ATA",
};

const T = {
  pt: { title: "Registrar Partida", edit: "Editar Partida", save: "Salvar Partida", saving: "Salvando…", missing: "Preencha o nome do adversário para salvar", opponent: "Adversário", opponentPH: "Ex: Real Madrid", extra: "Prorrogação", pens: "Pênaltis", date: "Data", local: "Local", casa: "Casa", fora: "Fora", neutro: "Neutro", tournament: "Torneio", tournamentPH: "Ex: Premier League", stage: "Estágio / Rodada", stagePH: "Rodada 8", legLabel: "Tipo de jogo", single: "Jogo único", first: "Jogo de ida", second: "Jogo de volta", tablePos: "Posição na tabela", tablePH: "Ex: 3", perf: "Seu desempenho", minutes: "Minutos", rating: "Nota", goals: "Gols", assists: "Assist.", yellow: "Amarelos", red: "Vermelho", showStats: "Mostrar stats detalhados", hideStats: "Ocultar stats detalhados", starters: "Titulares", formation: "Formação", bench: "Banco", subs: "Substitutos", oppGoals: "Gols do adversário", addGoal: "Adicionar gol", motm: "Melhor em campo (MOTM)", motmPH: "Buscar ou digitar nome do jogador…", notes: "Observações", min: "min", shots: "Chutes", shotsOT: "No alvo", keyPass: "Passes-chave", dribAtt: "Dribles tent.", dribComp: "Dribles comp.", passAcc: "Precisão (%)", tackles: "Desarmes", intercep: "Intercep.", duelsW: "Duelos venc.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas sof.", win: "Vitória", draw: "Empate", loss: "Derrota", aggFirstLeg: "Placar da ida", aggTotal: "Agregado", scan: "Escanear", scanning: "Lendo imagem…", scanned: "estatísticas preenchidas — revise e salve", scanFail: "Não consegui ler a imagem. Tente uma foto mais nítida.", shotsGrp: "Finalizações", passesGrp: "Passes", dribblesGrp: "Dribles", recLossGrp: "Rec. / Perdas", total: "Total", keyAbbr: "Chave", dribAbbr: "Dribles", recAbbr: "Rec.", lossAbbr: "Perdas", yourMinutes: "Sua minutagem", started: "Jogo todo", subOff: "Saí aos", subOn: "Entrei aos", subMin: "min", duelsGrp: "Divididas", gkGrp: "Goleiro", savesLabel: "Defesas", pensSavedLabel: "Pênaltis def." },
  en: { title: "Register Match", edit: "Edit Match", save: "Save Match", saving: "Saving…", missing: "Fill in the opponent name to save", opponent: "Opponent", opponentPH: "e.g. Real Madrid", extra: "Extra time", pens: "Penalties", date: "Date", local: "Venue", casa: "Home", fora: "Away", neutro: "Neutral", tournament: "Tournament", tournamentPH: "e.g. Premier League", stage: "Stage / Round", stagePH: "Round 8", legLabel: "Match type", single: "Single", first: "First leg", second: "Second leg", tablePos: "Table position", tablePH: "e.g. 3", perf: "Your performance", minutes: "Minutes", rating: "Rating", goals: "Goals", assists: "Assists", yellow: "Yellow", red: "Red", showStats: "Show detailed stats", hideStats: "Hide detailed stats", starters: "Starters", formation: "Formation", bench: "Bench", subs: "Substitutes", oppGoals: "Opponent goals", addGoal: "Add goal", motm: "Man of the match (MOTM)", motmPH: "Search or type player name…", notes: "Notes", min: "min", shots: "Shots", shotsOT: "On target", keyPass: "Key passes", dribAtt: "Drib. att.", dribComp: "Drib. comp.", passAcc: "Accuracy (%)", tackles: "Tackles", intercep: "Intercep.", duelsW: "Duels won", duelsT: "Duels tot.", foulsC: "Fouls com.", foulsS: "Fouls suf.", win: "Win", draw: "Draw", loss: "Loss", aggFirstLeg: "First leg", aggTotal: "Agg.", scan: "Scan", scanning: "Reading image…", scanned: "stats filled — review and save", scanFail: "Couldn't read the image. Try a sharper photo.", shotsGrp: "Shots", passesGrp: "Passes", dribblesGrp: "Dribbles", recLossGrp: "Rec. / Losses", total: "Total", keyAbbr: "Key", dribAbbr: "Dribbles", recAbbr: "Rec.", lossAbbr: "Losses", yourMinutes: "Your minutes", started: "Full match", subOff: "Subbed off at", subOn: "Came on at", subMin: "min", duelsGrp: "Tackles", gkGrp: "Goalkeeper", savesLabel: "Saves", pensSavedLabel: "Pens saved" },
  de: { title: "Spiel erfassen", edit: "Spiel bearbeiten", save: "Spiel speichern", saving: "Speichern…", missing: "Gib den Gegner ein, um zu speichern", opponent: "Gegner", opponentPH: "z.B. Real Madrid", extra: "Verlängerung", pens: "Elfmeter", date: "Datum", local: "Ort", casa: "Heim", fora: "Auswärts", neutro: "Neutral", tournament: "Wettbewerb", tournamentPH: "z.B. Premier League", stage: "Phase / Runde", stagePH: "Runde 8", legLabel: "Spieltyp", single: "Einzelspiel", first: "Hinspiel", second: "Rückspiel", tablePos: "Tabellenplatz", tablePH: "z.B. 3", perf: "Deine Leistung", minutes: "Minuten", rating: "Note", goals: "Tore", assists: "Vorlagen", yellow: "Gelb", red: "Rot", showStats: "Detailstats anzeigen", hideStats: "Detailstats ausblenden", starters: "Startelf", formation: "Formation", bench: "Bank", subs: "Auswechsl.", oppGoals: "Gegentore", addGoal: "Tor hinzufügen", motm: "Spieler des Spiels", motmPH: "Spieler suchen oder eingeben…", notes: "Notizen", min: "Min", shots: "Schüsse", shotsOT: "Aufs Tor", keyPass: "Schlüsselp.", dribAtt: "Dribbl. vers.", dribComp: "Dribbl. erf.", passAcc: "Quote (%)", tackles: "Zweik.", intercep: "Abfang.", duelsW: "Duelle gew.", duelsT: "Duelle ges.", foulsC: "Fouls", foulsS: "Gefoult", win: "Sieg", draw: "Unent.", loss: "Niederl.", aggFirstLeg: "Hinspiel", aggTotal: "Gesamt", scan: "Scannen", scanning: "Bild wird gelesen…", scanned: "Statistiken ausgefüllt — prüfen und speichern", scanFail: "Bild konnte nicht gelesen werden. Schärferes Foto versuchen.", shotsGrp: "Schüsse", passesGrp: "Pässe", dribblesGrp: "Dribblings", recLossGrp: "Rec. / Verluste", total: "Gesamt", keyAbbr: "Schlüssel", dribAbbr: "Dribbl.", recAbbr: "Rec.", lossAbbr: "Verluste", yourMinutes: "Deine Minuten", started: "Ganzes Spiel", subOff: "Ausgew. in Min.", subOn: "Eingew. in Min.", subMin: "Min", duelsGrp: "Zweikämpfe", gkGrp: "Torwart", savesLabel: "Paraden", pensSavedLabel: "Geh. Elfmeter" },
  es: { title: "Registrar Partido", edit: "Editar Partido", save: "Guardar Partido", saving: "Guardando…", missing: "Completa el nombre del rival para guardar", opponent: "Rival", opponentPH: "Ej: Real Madrid", extra: "Prórroga", pens: "Penaltis", date: "Fecha", local: "Sede", casa: "Local", fora: "Visitante", neutro: "Neutral", tournament: "Torneo", tournamentPH: "Ej: Premier League", stage: "Fase / Jornada", stagePH: "Jornada 8", legLabel: "Tipo de partido", single: "Único", first: "Ida", second: "Vuelta", tablePos: "Posición en tabla", tablePH: "Ej: 3", perf: "Tu desempeño", minutes: "Minutos", rating: "Nota", goals: "Goles", assists: "Asist.", yellow: "Amarillas", red: "Roja", showStats: "Mostrar stats detalladas", hideStats: "Ocultar stats detalladas", starters: "Titulares", formation: "Formación", bench: "Banca", subs: "Suplentes", oppGoals: "Goles del rival", addGoal: "Agregar gol", motm: "Mejor del partido", motmPH: "Buscar o escribir nombre…", notes: "Notas", min: "min", shots: "Disparos", shotsOT: "A puerta", keyPass: "Pases clave", dribAtt: "Regates int.", dribComp: "Regates comp.", passAcc: "Precisión (%)", tackles: "Entradas", intercep: "Intercep.", duelsW: "Duelos gan.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas rec.", win: "Victoria", draw: "Empate", loss: "Derrota", aggFirstLeg: "Marcador ida", aggTotal: "Global", scan: "Escanear", scanning: "Leyendo imagen…", scanned: "estadísticas rellenadas — revisa y guarda", scanFail: "No pude leer la imagen. Prueba una foto más nítida.", shotsGrp: "Tiros", passesGrp: "Pases", dribblesGrp: "Regates", recLossGrp: "Rec. / Pérdidas", total: "Total", keyAbbr: "Clave", dribAbbr: "Regates", recAbbr: "Rec.", lossAbbr: "Pérdidas", yourMinutes: "Tus minutos", started: "Partido completo", subOff: "Salí al min", subOn: "Entré al min", subMin: "min", duelsGrp: "Entradas", gkGrp: "Portero", savesLabel: "Paradas", pensSavedLabel: "Penaltis par." },
};

const CHIPS = ["Premier League", "Champions League", "Copa", "La Liga"];

export function RegistrarPartidaJogadorModal({ careerId, editMatch, allMatches = [], lang, onClose, onSaved }: Props) {
  const [form, setForm] = useState<MatchForm>(editMatch ? toForm(editMatch) : defaultForm);
  const [saving, setSaving] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [extra, setExtra] = useState(false);
  const [pens, setPens] = useState(false);
  const [oppGoals, setOppGoals] = useState<OppGoal[]>([]);
  const [career, setCareer] = useState<PlayerCareer | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const scanFileRef = useRef<HTMLInputElement>(null);
  // Minutes are auto-detected from the lineup/substitution on the pitch.
  const [autoMinutes, setAutoMinutes] = useState<number>(editMatch ? editMatch.minutesPlayed : 90);
  // First-leg result shown in the aggregate banner when this is a second leg.
  const [firstLegInfo, setFirstLegInfo] = useState<FirstLegInfo | null>(() =>
    editMatch && editMatch.legType === "second_leg"
      ? findFirstLegInfo({ tieId: editMatch.tieId, competition: editMatch.competition, opponent: editMatch.opponentName, excludeId: editMatch.id }, allMatches)
      : null,
  );
  const t = T[lang] ?? T.pt;

  useEffect(() => {
    void playerApiFetch<{ career: PlayerCareer }>(`/player/careers/${careerId}`)
      .then(({ career }) => {
        setCareer(career);
        if (!editMatch) setForm((f) => ({
          ...f,
          clubName: f.clubName || (career.clubName ?? ""),
          clubLogo: f.clubLogo || (career.clubLogo ?? ""),
          seasonYear: f.seasonYear || (career.currentSeason ?? ""),
        }));
      })
      .catch(() => {});
  }, [careerId, editMatch]);

  const set = (field: keyof MatchForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));
  const patch = (p: Partial<MatchForm>) => setForm((f) => ({ ...f, ...p }));

  // Picking/typing a competition auto-fills the next stage (last round + 1 /
  // next knockout phase) and detects when the next match is a second leg.
  const handleCompetitionChange = (competition: string) => {
    const af = playerAutoFillForCompetition(allMatches, competition, editMatch?.id);
    setFirstLegInfo(af.firstLeg);
    patch({ competition, stage: af.stage, legType: af.legType, tieId: af.tieId ?? "" });
  };

  // Flipping the leg type: a second leg gets a tie id + looks up its first leg.
  const handleLegChange = (lt: Leg) => {
    if (lt === "second_leg") {
      const tieId = form.tieId || `tie_${Date.now().toString(36)}`;
      setFirstLegInfo(findFirstLegInfo({ tieId, competition: form.competition, opponent: form.opponentName, excludeId: editMatch?.id }, allMatches));
      patch({ legType: lt, tieId });
    } else {
      setFirstLegInfo(null);
      patch({ legType: lt, tieId: "" });
    }
  };

  const compChips = (() => {
    const recent = recentCompetitions(allMatches);
    const merged: string[] = [];
    for (const c of [...recent, ...CHIPS]) {
      if (!merged.some((x) => x.toLowerCase() === c.toLowerCase())) merged.push(c);
    }
    return merged.slice(0, 6);
  })();

  const posGroup: PosGroup = POS_GROUP[career?.position ?? ""] ?? "ATA";
  const my = N(form.myGoals), op = N(form.opponentGoals);
  const isHome = form.location !== "fora";
  const result = my > op ? "vitoria" : my < op ? "derrota" : "empate";
  const resultColor = result === "vitoria" ? "#10b981" : result === "derrota" ? "#ef4444" : "#94a3b8";
  const resultLabel = result === "vitoria" ? t.win : result === "derrota" ? t.loss : t.draw;
  const canSave = form.opponentName.trim().length > 0;

  const inputCls = "w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass";
  const inputSt = { border: "1px solid rgba(255,255,255,0.08)" } as const;
  const lblCls = "text-white/40 text-xs font-medium uppercase tracking-wider";

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const body = {
        date: form.date, clubName: form.clubName, clubLogo: form.clubLogo, opponentName: form.opponentName, opponentLogo: form.opponentLogo,
        competition: form.competition, stage: form.stage, location: form.location, legType: form.legType, tieId: form.tieId, tablePosition: form.tablePosition, motm: form.motm,
        result, myGoals: my, opponentGoals: op, minutesPlayed: autoMinutes, rating: form.rating,
        goals: N(form.goals), assists: N(form.assists), yellowCards: N(form.yellowCards), redCards: N(form.redCards),
        seasonYear: form.seasonYear, notes: form.notes,
        shots: N(form.shots), shotAccuracy: N(form.shotAccuracy), passes: N(form.passes), passesAccuracy: N(form.passesAccuracy), keyPasses: N(form.keyPasses),
        dribbles: N(form.dribbles), dribbleSuccess: N(form.dribbleSuccess), recoveries: N(form.recoveries), losses: N(form.losses),
        tackles: N(form.tackles), tackleSuccess: N(form.tackleSuccess), saves: N(form.saves), penaltiesSaved: N(form.penaltiesSaved),
      };
      const path = editMatch ? `/player/${careerId}/matches/${editMatch.id}` : `/player/${careerId}/matches`;
      const data = await playerApiFetch<{ match: PlayerMatch }>(path, { method: editMatch ? "PATCH" : "POST", body: JSON.stringify(body) });
      onSaved(data.match);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    setScanning(true); setScanMsg(null);
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const base64 = dataUrl.split(",")[1] ?? "";
      const data = await playerApiFetch<{ stats: Record<string, number>; rating?: number; count: number }>(
        "/player/match-stats/scan",
        { method: "POST", body: JSON.stringify({ image: base64, mimeType: file.type || "image/jpeg" }) },
      );
      const patchObj: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.stats ?? {})) {
        if (k in defaultForm) patchObj[k] = String(v);
      }
      if (data.rating != null) patchObj.rating = String(data.rating);
      if (Object.keys(patchObj).length > 0) {
        setForm((f) => ({ ...f, ...patchObj }));
        setShowStats(true);
        setScanMsg(t.scanned);
      } else {
        setScanMsg(t.scanFail);
      }
    } catch {
      setScanMsg(t.scanFail);
    } finally {
      setScanning(false);
    }
  };

  const stat = (label: string, field: keyof MatchForm, max?: number) => (
    <div>
      <label className="text-white/35 text-[10px] font-medium uppercase tracking-wide block mb-1">{label}</label>
      <input type="number" min={0} max={max} value={form[field] as string} onChange={set(field)} className={inputCls} style={inputSt} />
    </div>
  );

  // Compact stat layout (Finalizações / Passes / Dribles / Rec.-Perdas)
  const mini = (caption: string, field: keyof MatchForm, isPct?: boolean) => (
    <div className="flex-1 min-w-0">
      <label className="text-white/30 text-[9px] font-medium uppercase tracking-wide block mb-1 truncate">{caption}{isPct ? " %" : ""}</label>
      <input type="number" min={0} max={isPct ? 100 : 999} value={form[field] as string} onChange={set(field)} className="w-full px-2 py-2 rounded-xl text-white text-sm text-center glass" style={inputSt} />
    </div>
  );
  const statGroup = (icon: string, label: string, children: React.ReactNode) => (
    <div className="rounded-xl px-3 py-2.5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="flex items-center gap-2 mb-2"><span style={{ fontSize: 13 }}>{icon}</span><span className="text-white/55 text-xs font-semibold">{label}</span></div>
      <div className="flex gap-2">{children}</div>
    </div>
  );

  const chip = (active: boolean): React.CSSProperties => ({
    background: active ? "rgba(0,230,118,0.18)" : "rgba(255,255,255,0.05)",
    color: active ? "#00e676" : "rgba(255,255,255,0.32)",
    border: active ? "1px solid rgba(0,230,118,0.35)" : "1px solid rgba(255,255,255,0.07)",
  });

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px" }}>
      <div style={{ width: "100%", maxWidth: 672, borderRadius: 20, background: "rgba(10,8,22,0.98)", border: "1px solid rgba(255,255,255,0.1)", display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 32px)" }}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: resultColor, boxShadow: `0 0 8px ${resultColor}` }} />
            <h2 className="text-white font-black text-base">{editMatch ? t.edit : t.title}</h2>
            {form.opponentName && <span className="text-white/40 text-sm truncate">{form.opponentName}</span>}
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5" style={{ scrollbarGutter: "stable" }}>

          {/* Opponent */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.opponent} <span style={{ color: "#ef4444" }}>*</span></label>
            <OpponentAutocomplete value={form.opponentName} placeholder={t.opponentPH}
              onChange={(v) => patch({ opponentName: v })} onSelectClub={(logo) => patch({ opponentLogo: logo ?? "" })} />
          </div>

          {/* Scoreline */}
          <div className="rounded-2xl px-4 py-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                <ClubBadge src={(isHome ? form.clubLogo : form.opponentLogo) || null} name={(isHome ? form.clubName : form.opponentName) || "?"} size={36} />
                <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{(isHome ? form.clubName : form.opponentName) || (isHome ? t.casa : t.opponent)}</span>
              </div>
              <div className="flex flex-col items-center gap-1.5 flex-1">
                <div className="flex items-center gap-2">
                  <ScoreInput value={isHome ? my : op} onChange={(v) => patch(isHome ? { myGoals: String(v) } : { opponentGoals: String(v) })} />
                  <span className="text-white/20 font-light" style={{ fontSize: 22 }}>–</span>
                  <ScoreInput value={isHome ? op : my} onChange={(v) => patch(isHome ? { opponentGoals: String(v) } : { myGoals: String(v) })} />
                </div>
                <span className="text-xs font-bold px-3 py-0.5 rounded-full" style={{ background: result === "vitoria" ? "rgba(16,185,129,0.15)" : result === "derrota" ? "rgba(239,68,68,0.15)" : "rgba(148,163,184,0.1)", color: resultColor }}>{resultLabel}</span>
              </div>
              <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                <ClubBadge src={(isHome ? form.opponentLogo : form.clubLogo) || null} name={(isHome ? form.opponentName : form.clubName) || "?"} size={36} />
                <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{(isHome ? form.opponentName : form.clubName) || (isHome ? t.opponent : t.casa)}</span>
              </div>
            </div>
          </div>

          {/* Extra time / Penalties */}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setExtra(!extra)} className="px-3 py-1.5 rounded-xl text-xs font-semibold flex-shrink-0" style={{ background: extra ? "rgba(251,191,36,0.18)" : "rgba(255,255,255,0.05)", color: extra ? "#fbbf24" : "rgba(255,255,255,0.35)", border: extra ? "1px solid rgba(251,191,36,0.35)" : "1px solid rgba(255,255,255,0.08)" }}>⏱ {t.extra}</button>
            <button type="button" onClick={() => setPens(!pens)} className="px-3 py-1.5 rounded-xl text-xs font-semibold flex-shrink-0" style={{ background: pens ? "rgba(168,85,247,0.18)" : "rgba(255,255,255,0.05)", color: pens ? "#c084fc" : "rgba(255,255,255,0.35)", border: pens ? "1px solid rgba(168,85,247,0.35)" : "1px solid rgba(255,255,255,0.08)" }}>🥅 {t.pens}</button>
          </div>

          {/* Date + Venue */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className={lblCls}>{t.date}</label>
              <input type="date" value={form.date} onChange={set("date")} className={inputCls} style={{ ...inputSt, colorScheme: "dark" }} />
            </div>
            <div className="space-y-1.5">
              <label className={lblCls}>{t.local}</label>
              <div className="flex gap-2 h-[42px]">
                {(["casa", "fora", "neutro"] as Loc[]).map((loc) => (
                  <button key={loc} type="button" onClick={() => patch({ location: loc })} className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl font-semibold text-xs" style={chip(form.location === loc)}>
                    <span>{LOC_ICON[loc]}</span><span>{t[loc]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tournament + Stage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className={lblCls}>{t.tournament}</label>
              <input value={form.competition} onChange={(e) => handleCompetitionChange(e.target.value)} placeholder={t.tournamentPH} className={inputCls} style={inputSt} />
              <div className="flex flex-wrap gap-1">
                {compChips.map((c) => (
                  <button key={c} type="button" onClick={() => handleCompetitionChange(c)} className="px-2 py-0.5 rounded-full text-xs" style={{ background: form.competition === c ? "rgba(0,230,118,0.2)" : "rgba(255,255,255,0.05)", color: form.competition === c ? "#00e676" : "rgba(255,255,255,0.3)" }}>{c}</button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className={lblCls}>{t.stage}</label>
              <input value={form.stage} onChange={set("stage")} placeholder={t.stagePH} className={inputCls} style={inputSt} />
              <div className="space-y-1.5 pt-0.5">
                <label className={lblCls}>{t.legLabel}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {(["single", "first_leg", "second_leg"] as Leg[]).map((lt) => (
                    <button key={lt} type="button" onClick={() => handleLegChange(lt)} className="px-2.5 py-1 rounded-xl text-xs font-semibold" style={chip(form.legType === lt)}>
                      {lt === "single" ? t.single : lt === "first_leg" ? t.first : t.second}
                    </button>
                  ))}
                </div>
                {/* Second-leg aggregate banner */}
                {form.legType === "second_leg" && firstLegInfo && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs" style={{ background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.2)" }}>
                    <span style={{ color: "#00e676" }}>🔗 {t.aggFirstLeg}:</span>
                    <span className="text-white font-bold tabular-nums">{firstLegInfo.myScore} – {firstLegInfo.opponentScore}</span>
                    <span className="text-white/40 truncate">vs {firstLegInfo.opponent}</span>
                    {(() => {
                      const aggMine = firstLegInfo.myScore + my;
                      const aggOpp = firstLegInfo.opponentScore + op;
                      return <span className="ml-auto whitespace-nowrap" style={{ color: aggMine > aggOpp ? "#10b981" : aggMine < aggOpp ? "#ef4444" : "#94a3b8", fontWeight: 800 }}>{t.aggTotal} {aggMine}–{aggOpp}</span>;
                    })()}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Table position */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.tablePos}</label>
            <input type="number" min={1} max={99} value={form.tablePosition} onChange={set("tablePosition")} placeholder={t.tablePH} className={inputCls} style={inputSt} />
          </div>

          {/* Player performance */}
          <div className="rounded-2xl p-4" style={{ background: "rgba(0,230,118,0.05)", border: "1px solid rgba(0,230,118,0.18)" }}>
            <div className="flex items-center justify-between mb-3 gap-2">
              <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "#00e676" }}>⭐ {t.perf}</p>
              <input ref={scanFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleScanFile(e)} />
              <button type="button" onClick={() => scanFileRef.current?.click()} disabled={scanning}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold flex-shrink-0"
                style={{ background: scanning ? "rgba(255,255,255,0.06)" : "rgba(0,230,118,0.14)", border: "1px solid rgba(0,230,118,0.3)", color: scanning ? "rgba(255,255,255,0.4)" : "#00e676", cursor: scanning ? "default" : "pointer" }}>
                {scanning ? (
                  <><span style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid #00e676", borderTopColor: "transparent" }} className="animate-spin" />{t.scanning}</>
                ) : (
                  <>📷 {t.scan}</>
                )}
              </button>
            </div>
            {scanMsg && <p className="text-xs mb-3" style={{ color: scanMsg === t.scanned ? "#00e676" : "#f87171" }}>{scanMsg}</p>}
            <div className="grid grid-cols-3 gap-3 mb-3">
              <div>
                <label className="text-white/35 text-[10px] font-medium uppercase tracking-wide block mb-1">{t.rating}</label>
                <input value={form.rating} onChange={set("rating")} placeholder="7.5" className={inputCls} style={inputSt} />
              </div>
              {stat(t.goals, "goals")}
              {stat(t.assists, "assists")}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {stat(t.yellow, "yellowCards", 2)}
              {stat(t.red, "redCards", 1)}
            </div>
            <button onClick={() => setShowStats(!showStats)} className="w-full mt-3 px-3 py-2 rounded-xl text-left text-xs" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.45)" }}>
              {showStats ? "▲" : "▼"} {showStats ? t.hideStats : t.showStats}
            </button>
            {showStats && (
              <div className="space-y-2 mt-3">
                {posGroup === "GOL" ? (
                  statGroup("🧤", t.gkGrp, <>{mini(t.savesLabel, "saves")}{mini(t.pensSavedLabel, "penaltiesSaved")}</>)
                ) : (
                  <>
                    {statGroup("⚽", t.shotsGrp, <>{mini(t.total, "shots")}{mini("", "shotAccuracy", true)}</>)}
                    {statGroup("🎯", t.passesGrp, <>{mini(t.total, "passes")}{mini("", "passesAccuracy", true)}{mini(t.keyAbbr, "keyPasses")}</>)}
                    {statGroup("⚡", t.dribblesGrp, <>{mini(t.dribAbbr, "dribbles")}{mini("", "dribbleSuccess", true)}</>)}
                    {statGroup("🛡", t.recLossGrp, <>{mini(t.recAbbr, "recoveries")}{mini(t.lossAbbr, "losses")}</>)}
                    {posGroup === "DEF" && statGroup("🦵", t.duelsGrp, <>{mini(t.total, "tackles")}{mini("", "tackleSuccess", true)}</>)}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Lineup — interactive; minutes auto-detected from substitution */}
          <MatchLineupEditor career={career} lang={lang} initialMinutes={autoMinutes} onMinutesChange={setAutoMinutes} />

          {/* Opponent goals */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className={lblCls}>⚽ {t.oppGoals} {form.opponentName ? `· ${form.opponentName}` : ""}</label>
              <button type="button" onClick={() => { setOppGoals((g) => [...g, { minute: "", name: "" }]); patch({ opponentGoals: String(op + 1) }); }} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.6)" }}>
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>{t.addGoal}
              </button>
            </div>
            {oppGoals.map((g, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={g.minute} onChange={(e) => setOppGoals((arr) => arr.map((x, j) => j === i ? { ...x, minute: e.target.value.replace(/\D/g, "").slice(0, 3) } : x))} placeholder="'" className="w-14 px-2 py-2 rounded-xl text-white text-sm text-center glass" style={inputSt} />
                <input value={g.name} onChange={(e) => setOppGoals((arr) => arr.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} placeholder={t.opponent} className={inputCls} style={inputSt} />
                <button type="button" onClick={() => { setOppGoals((arr) => arr.filter((_, j) => j !== i)); patch({ opponentGoals: String(Math.max(0, op - 1)) }); }} className="w-7 h-7 flex items-center justify-center text-white/30 hover:text-red-400 flex-shrink-0">×</button>
              </div>
            ))}
          </div>

          {/* MOTM */}
          <div className="space-y-1.5">
            <label className={lblCls}>⭐ {t.motm}</label>
            <input value={form.motm} onChange={set("motm")} placeholder={t.motmPH} className={inputCls} style={inputSt} />
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className={lblCls}>{t.notes}</label>
            <textarea value={form.notes} onChange={set("notes")} rows={3} className={inputCls} style={{ ...inputSt, resize: "none" }} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 px-5 py-4" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
          {!canSave && <p className="text-white/30 text-xs text-center mb-2">{t.missing}</p>}
          <button type="button" onClick={() => void handleSave()} disabled={!canSave || saving} className="w-full py-3.5 rounded-2xl font-black text-sm" style={{ background: canSave ? "#00e676" : "rgba(255,255,255,0.08)", color: canSave ? "#09090f" : "rgba(255,255,255,0.4)", border: "none", cursor: canSave ? "pointer" : "not-allowed", boxShadow: canSave ? "0 4px 16px rgba(0,230,118,0.3)" : "none" }}>
            {saving ? t.saving : t.save}
          </button>
        </div>
      </div>
    </div>
  );
}
