import { useState, useEffect, useRef } from "react";
import type { PlayerMatch, PlayerCareer } from "@/types/player";
import { playerApiFetch } from "@/lib/playerApi";
import type { Lang } from "@/lib/i18n";
import { ClubBadge, ScoreInput, OpponentAutocomplete } from "@/components/PlayerMatchPickers";
import { MatchLineupEditor } from "@/components/MatchLineupEditor";
import { PlayerPerformanceCard, defaultPerf, perfMinutes, type PlayerPerf, type PosGroup } from "@/components/PlayerPerformanceCard";
import { PlayerFullStatsDrawer, type FullStatsValues } from "@/components/PlayerFullStatsDrawer";
import { type TeamGoal } from "@/components/PlayerTeammateGoals";
import type { SquadPlayer } from "@/lib/squadCache";
import { playerAutoFillForCompetition, findFirstLegInfo, recentCompetitions, type FirstLegInfo } from "@/lib/playerMatchAutoFill";
import { savePlayerDraft, loadPlayerDraft, clearPlayerDraft } from "@/lib/playerMatchDraft";
import { lineupFromEventsJson, lineupFromCareerJson, type SavedLineup } from "@/lib/playerLineup";
import { getPlayerAutoNewsEnabled } from "@/lib/playerAutoNewsPref";

const MY_ID = -1;

interface DraftShape { form: MatchForm; perf: PlayerPerf; oppGoals: OppGoal[]; teamGoals?: Record<number, TeamGoal[]>; teamRatings?: Record<number, number>; teamMinutes?: Record<number, number>; lineup?: SavedLineup | null; extra?: boolean; pens?: boolean; penWinner?: "us" | "them" | "" }

// A boolean flag stored inside eventsJson (extraTime / penalties).
function flagFromMatch(m: PlayerMatch, key: "extraTime" | "penalties"): boolean {
  if (!m.eventsJson) return false;
  try { return !!(JSON.parse(m.eventsJson) as Record<string, unknown>)[key]; } catch { return false; }
}

// Teammate goals are stored alongside the user's perf inside eventsJson.
function teamGoalsFromMatch(m: PlayerMatch): Record<number, TeamGoal[]> {
  if (!m.eventsJson) return {};
  try {
    const e = JSON.parse(m.eventsJson) as { teamGoals?: Record<number, TeamGoal[]> };
    return e.teamGoals ?? {};
  } catch { return {}; }
}

// Per-teammate match ratings, also stored inside eventsJson.
function teamRatingsFromMatch(m: PlayerMatch): Record<number, number> {
  if (!m.eventsJson) return {};
  try {
    const e = JSON.parse(m.eventsJson) as { teamRatings?: Record<number, number> };
    return e.teamRatings ?? {};
  } catch { return {}; }
}

// Per-teammate minutes for this match, stored inside eventsJson.
function teamMinutesFromMatch(m: PlayerMatch): Record<number, number> {
  if (!m.eventsJson) return {};
  try {
    const e = JSON.parse(m.eventsJson) as { teamMinutes?: Record<number, number> };
    return e.teamMinutes ?? {};
  } catch { return {}; }
}

// Opponent goal entries (minute + scorer name), stored inside eventsJson so
// they survive edits and feed the match-summary scorer columns.
function oppGoalsFromMatch(m: PlayerMatch): OppGoal[] {
  if (!m.eventsJson) return [];
  try {
    const e = JSON.parse(m.eventsJson) as { oppGoals?: OppGoal[] };
    return Array.isArray(e.oppGoals) ? e.oppGoals : [];
  } catch { return []; }
}

interface Props {
  careerId: number;
  editMatch: PlayerMatch | null;
  allMatches?: PlayerMatch[];
  lang: Lang;
  /** Whether this match belongs to the club or the national-team side. */
  teamContext?: "club" | "national";
  onClose: () => void;
  onSaved: (match: PlayerMatch) => void;
}

type Leg = "single" | "first_leg" | "second_leg";
type Loc = "casa" | "fora" | "neutro";
interface OppGoal { minute: string; name: string }

// Match-level fields. The player's personal performance lives in `perf`.
type MatchForm = {
  date: string; clubName: string; clubLogo: string; opponentName: string; opponentLogo: string;
  competition: string; stage: string; location: Loc; legType: Leg; tieId: string; tablePosition: string; motm: string;
  myGoals: string; opponentGoals: string; seasonYear: string; notes: string;
};

const defaultForm: MatchForm = {
  date: new Date().toISOString().slice(0, 10),
  clubName: "", clubLogo: "", opponentName: "", opponentLogo: "", competition: "", stage: "", location: "casa", legType: "single", tieId: "", tablePosition: "", motm: "",
  myGoals: "0", opponentGoals: "0", seasonYear: "", notes: "",
};

/**
 * The next match falls on the career's calendar, not on today's real date.
 *
 * Someone six seasons into a save is playing in 2031; defaulting to the real
 * date put every new match years away from the rest of the career. A week past
 * the latest match registered is the ordinary league cadence and is right far
 * more often than "today" ever was — and it stays editable.
 */
function nextMatchDate(matches: PlayerMatch[]): string {
  let latest = "";
  for (const m of matches) {
    if (m.date && m.date > latest) latest = m.date;
  }
  if (!latest) return new Date().toISOString().slice(0, 10);
  const d = new Date(`${latest}T12:00:00Z`);
  if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

function toForm(m: PlayerMatch): MatchForm {
  return {
    date: m.date, clubName: m.clubName, clubLogo: m.clubLogo ?? "", opponentName: m.opponentName, opponentLogo: m.opponentLogo ?? "",
    competition: m.competition, stage: m.stage ?? "", location: (m.location as Loc) ?? "casa", legType: (m.legType as Leg) ?? "single", tieId: m.tieId ?? "", tablePosition: m.tablePosition ?? "", motm: m.motm ?? "",
    myGoals: String(m.myGoals), opponentGoals: String(m.opponentGoals), seasonYear: m.seasonYear, notes: m.notes,
  };
}

// Restore the performance card from a saved match: prefer the rich eventsJson,
// otherwise reconstruct from the summary columns (older matches).
function perfFromMatch(m: PlayerMatch): PlayerPerf {
  if (m.eventsJson) { try { return { ...defaultPerf(), ...(JSON.parse(m.eventsJson) as Partial<PlayerPerf>) }; } catch { /* fall through */ } }
  const r0 = parseFloat(m.rating);
  const p = defaultPerf(isNaN(r0) ? 7 : r0);
  p.assists = String(m.assists);
  p.shots = String(m.shots); p.shotAccuracy = String(m.shotAccuracy ?? 0); p.passes = String(m.passes ?? 0);
  p.passesAccuracy = String(m.passesAccuracy); p.keyPasses = String(m.keyPasses);
  p.dribbles = String(m.dribbles ?? 0); p.dribbleSuccess = String(m.dribbleSuccess ?? 0);
  p.recoveries = String(m.recoveries ?? 0); p.losses = String(m.losses ?? 0);
  p.tackles = String(m.tackles ?? 0); p.tackleSuccess = String(m.tackleSuccess ?? 0);
  p.saves = String(m.saves ?? 0); p.penaltiesSaved = String(m.penaltiesSaved ?? 0);
  p.goals = Array.from({ length: m.goals }, (_, i) => ({ id: `g-${i}`, minute: "", type: "normal" }));
  p.yellowCard = m.yellowCards >= 1; p.yellowCard2 = m.yellowCards >= 2; p.redCard = m.redCards >= 1;
  if (m.minutesPlayed < 90) { p.substituted = true; p.subDirection = "off"; p.subMinute = String(m.minutesPlayed); }
  return p;
}

function N(v: string): number { return parseInt(v, 10) || 0; }

const LOC_ICON: Record<Loc, string> = { casa: "🏟️", fora: "✈️", neutro: "🏳️" };

const POS_GROUP: Record<string, PosGroup> = {
  GK: "GOL", CB: "DEF", LB: "DEF", RB: "DEF",
  CDM: "MID", CM: "MID", CAM: "MID",
  LW: "ATA", RW: "ATA", CF: "ATA", ST: "ATA",
};

const T = {
  pt: { title: "Registrar Partida", edit: "Editar Partida", save: "Salvar Partida", saving: "Salvando…", missing: "Preencha o nome do adversário para salvar", opponent: "Adversário", opponentPH: "Ex: Real Madrid", extra: "Prorrogação", pens: "Pênaltis", date: "Data", local: "Local", casa: "Casa", fora: "Fora", neutro: "Neutro", tournament: "Torneio", tournamentPH: "Ex: Premier League", stage: "Estágio / Rodada", stagePH: "Rodada 8", legLabel: "Tipo de jogo", single: "Jogo único", first: "Jogo de ida", second: "Jogo de volta", tablePos: "Posição na tabela", tablePH: "Ex: 3", perf: "Seu desempenho", minutes: "Minutos", rating: "Nota", goals: "Gols", assists: "Assist.", yellow: "Amarelos", red: "Vermelho", showStats: "Mostrar stats detalhados", hideStats: "Ocultar stats detalhados", starters: "Titulares", formation: "Formação", bench: "Banco", subs: "Substitutos", oppGoals: "Gols do adversário", addGoal: "Adicionar gol", motm: "Melhor em campo (MOTM)", motmPH: "Buscar ou digitar nome do jogador…", notes: "Observações", min: "min", shots: "Chutes", shotsOT: "No alvo", keyPass: "Passes-chave", dribAtt: "Dribles tent.", dribComp: "Dribles comp.", passAcc: "Precisão (%)", tackles: "Desarmes", intercep: "Intercep.", duelsW: "Duelos venc.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas sof.", win: "Vitória", draw: "Empate", loss: "Derrota", aggFirstLeg: "Placar da ida", aggTotal: "Agregado", scan: "Escanear", scanning: "Lendo imagem…", scanned: "estatísticas preenchidas — revise e salve", scanFail: "Não consegui ler a imagem. Tente uma foto mais nítida.", shotsGrp: "Finalizações", passesGrp: "Passes", dribblesGrp: "Dribles", recLossGrp: "Rec. / Perdas", total: "Total", keyAbbr: "Chave", dribAbbr: "Dribles", recAbbr: "Rec.", lossAbbr: "Perdas", yourMinutes: "Sua minutagem", started: "Jogo todo", subOff: "Saí aos", subOn: "Entrei aos", subMin: "min", duelsGrp: "Divididas", gkGrp: "Goleiro", savesLabel: "Defesas", pensSavedLabel: "Pênaltis def.", clickToRegister: "Toque num jogador para registrar — você abre a tabela completa; um companheiro, só o gol + assistência.", teammateGoals: "Gols do companheiro", close: "Fechar", fullStats: "Registro Completo" },
  en: { title: "Register Match", edit: "Edit Match", save: "Save Match", saving: "Saving…", missing: "Fill in the opponent name to save", opponent: "Opponent", opponentPH: "e.g. Real Madrid", extra: "Extra time", pens: "Penalties", date: "Date", local: "Venue", casa: "Home", fora: "Away", neutro: "Neutral", tournament: "Tournament", tournamentPH: "e.g. Premier League", stage: "Stage / Round", stagePH: "Round 8", legLabel: "Match type", single: "Single", first: "First leg", second: "Second leg", tablePos: "Table position", tablePH: "e.g. 3", perf: "Your performance", minutes: "Minutes", rating: "Rating", goals: "Goals", assists: "Assists", yellow: "Yellow", red: "Red", showStats: "Show detailed stats", hideStats: "Hide detailed stats", starters: "Starters", formation: "Formation", bench: "Bench", subs: "Substitutes", oppGoals: "Opponent goals", addGoal: "Add goal", motm: "Man of the match (MOTM)", motmPH: "Search or type player name…", notes: "Notes", min: "min", shots: "Shots", shotsOT: "On target", keyPass: "Key passes", dribAtt: "Drib. att.", dribComp: "Drib. comp.", passAcc: "Accuracy (%)", tackles: "Tackles", intercep: "Intercep.", duelsW: "Duels won", duelsT: "Duels tot.", foulsC: "Fouls com.", foulsS: "Fouls suf.", win: "Win", draw: "Draw", loss: "Loss", aggFirstLeg: "First leg", aggTotal: "Agg.", scan: "Scan", scanning: "Reading image…", scanned: "stats filled — review and save", scanFail: "Couldn't read the image. Try a sharper photo.", shotsGrp: "Shots", passesGrp: "Passes", dribblesGrp: "Dribbles", recLossGrp: "Rec. / Losses", total: "Total", keyAbbr: "Key", dribAbbr: "Dribbles", recAbbr: "Rec.", lossAbbr: "Losses", yourMinutes: "Your minutes", started: "Full match", subOff: "Subbed off at", subOn: "Came on at", subMin: "min", duelsGrp: "Tackles", gkGrp: "Goalkeeper", savesLabel: "Saves", pensSavedLabel: "Pens saved", clickToRegister: "Tap a player to register — you open the full table; a teammate, just the goal + assist.", teammateGoals: "Teammate goals", close: "Close", fullStats: "Full Stats" },
  de: { title: "Spiel erfassen", edit: "Spiel bearbeiten", save: "Spiel speichern", saving: "Speichern…", missing: "Gib den Gegner ein, um zu speichern", opponent: "Gegner", opponentPH: "z.B. Real Madrid", extra: "Verlängerung", pens: "Elfmeter", date: "Datum", local: "Ort", casa: "Heim", fora: "Auswärts", neutro: "Neutral", tournament: "Wettbewerb", tournamentPH: "z.B. Premier League", stage: "Phase / Runde", stagePH: "Runde 8", legLabel: "Spieltyp", single: "Einzelspiel", first: "Hinspiel", second: "Rückspiel", tablePos: "Tabellenplatz", tablePH: "z.B. 3", perf: "Deine Leistung", minutes: "Minuten", rating: "Note", goals: "Tore", assists: "Vorlagen", yellow: "Gelb", red: "Rot", showStats: "Detailstats anzeigen", hideStats: "Detailstats ausblenden", starters: "Startelf", formation: "Formation", bench: "Bank", subs: "Auswechsl.", oppGoals: "Gegentore", addGoal: "Tor hinzufügen", motm: "Spieler des Spiels", motmPH: "Spieler suchen oder eingeben…", notes: "Notizen", min: "Min", shots: "Schüsse", shotsOT: "Aufs Tor", keyPass: "Schlüsselp.", dribAtt: "Dribbl. vers.", dribComp: "Dribbl. erf.", passAcc: "Quote (%)", tackles: "Zweik.", intercep: "Abfang.", duelsW: "Duelle gew.", duelsT: "Duelle ges.", foulsC: "Fouls", foulsS: "Gefoult", win: "Sieg", draw: "Unent.", loss: "Niederl.", aggFirstLeg: "Hinspiel", aggTotal: "Gesamt", scan: "Scannen", scanning: "Bild wird gelesen…", scanned: "Statistiken ausgefüllt — prüfen und speichern", scanFail: "Bild konnte nicht gelesen werden. Schärferes Foto versuchen.", shotsGrp: "Schüsse", passesGrp: "Pässe", dribblesGrp: "Dribblings", recLossGrp: "Rec. / Verluste", total: "Gesamt", keyAbbr: "Schlüssel", dribAbbr: "Dribbl.", recAbbr: "Rec.", lossAbbr: "Verluste", yourMinutes: "Deine Minuten", started: "Ganzes Spiel", subOff: "Ausgew. in Min.", subOn: "Eingew. in Min.", subMin: "Min", duelsGrp: "Zweikämpfe", gkGrp: "Torwart", savesLabel: "Paraden", pensSavedLabel: "Geh. Elfmeter", clickToRegister: "Tippe einen Spieler an, um zu erfassen — du öffnest die volle Tabelle; ein Mitspieler nur Tor + Vorlage.", teammateGoals: "Tore des Mitspielers", close: "Schließen", fullStats: "Vollständige Stats" },
  es: { title: "Registrar Partido", edit: "Editar Partido", save: "Guardar Partido", saving: "Guardando…", missing: "Completa el nombre del rival para guardar", opponent: "Rival", opponentPH: "Ej: Real Madrid", extra: "Prórroga", pens: "Penaltis", date: "Fecha", local: "Sede", casa: "Local", fora: "Visitante", neutro: "Neutral", tournament: "Torneo", tournamentPH: "Ej: Premier League", stage: "Fase / Jornada", stagePH: "Jornada 8", legLabel: "Tipo de partido", single: "Único", first: "Ida", second: "Vuelta", tablePos: "Posición en tabla", tablePH: "Ej: 3", perf: "Tu desempeño", minutes: "Minutos", rating: "Nota", goals: "Goles", assists: "Asist.", yellow: "Amarillas", red: "Roja", showStats: "Mostrar stats detalladas", hideStats: "Ocultar stats detalladas", starters: "Titulares", formation: "Formación", bench: "Banca", subs: "Suplentes", oppGoals: "Goles del rival", addGoal: "Agregar gol", motm: "Mejor del partido", motmPH: "Buscar o escribir nombre…", notes: "Notas", min: "min", shots: "Disparos", shotsOT: "A puerta", keyPass: "Pases clave", dribAtt: "Regates int.", dribComp: "Regates comp.", passAcc: "Precisión (%)", tackles: "Entradas", intercep: "Intercep.", duelsW: "Duelos gan.", duelsT: "Duelos tot.", foulsC: "Faltas com.", foulsS: "Faltas rec.", win: "Victoria", draw: "Empate", loss: "Derrota", aggFirstLeg: "Marcador ida", aggTotal: "Global", scan: "Escanear", scanning: "Leyendo imagen…", scanned: "estadísticas rellenadas — revisa y guarda", scanFail: "No pude leer la imagen. Prueba una foto más nítida.", shotsGrp: "Tiros", passesGrp: "Pases", dribblesGrp: "Regates", recLossGrp: "Rec. / Pérdidas", total: "Total", keyAbbr: "Clave", dribAbbr: "Regates", recAbbr: "Rec.", lossAbbr: "Pérdidas", yourMinutes: "Tus minutos", started: "Partido completo", subOff: "Salí al min", subOn: "Entré al min", subMin: "min", duelsGrp: "Entradas", gkGrp: "Portero", savesLabel: "Paradas", pensSavedLabel: "Penaltis par.", clickToRegister: "Toca un jugador para registrar — tú abres la tabla completa; un compañero, solo el gol + asistencia.", teammateGoals: "Goles del compañero", close: "Cerrar", fullStats: "Estadísticas completas" },
};

const CHIPS = ["Premier League", "Champions League", "Copa", "La Liga"];

export function RegistrarPartidaJogadorModal({ careerId, editMatch, allMatches = [], lang, teamContext = "club", onClose, onSaved }: Props) {
  // Restore an in-progress draft when registering a new match.
  const draft0 = editMatch ? null : loadPlayerDraft<DraftShape>(careerId, teamContext);
  const [form, setForm] = useState<MatchForm>(
    editMatch ? toForm(editMatch) : (draft0?.form ?? { ...defaultForm, date: nextMatchDate(allMatches) }),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [extra, setExtra] = useState(editMatch ? flagFromMatch(editMatch, "extraTime") : (draft0?.extra ?? false));
  const [pens, setPens] = useState(editMatch ? flagFromMatch(editMatch, "penalties") : (draft0?.pens ?? false));
  // Who won the shootout — needed by the competition engine when a knockout tie
  // is level (the result field is derived from the leg score, so it can't tell).
  const [penWinner, setPenWinner] = useState<"us" | "them" | "">(() => {
    if (editMatch) {
      try { const v = (JSON.parse(editMatch.eventsJson || "{}") as { penaltyWinner?: string }).penaltyWinner; return v === "us" || v === "them" ? v : ""; } catch { return ""; }
    }
    return draft0?.penWinner ?? "";
  });
  const [oppGoals, setOppGoals] = useState<OppGoal[]>(editMatch ? oppGoalsFromMatch(editMatch) : (draft0?.oppGoals ?? []));
  const [career, setCareer] = useState<PlayerCareer | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const scanFileRef = useRef<HTMLInputElement>(null);
  // The player's personal performance (rating, goals, stats, events).
  const [perf, setPerf] = useState<PlayerPerf>(editMatch ? perfFromMatch(editMatch) : (draft0?.perf ?? defaultPerf()));
  // Teammate goals (scorer id → goals), the squad pool, and which player's
  // registration popup is open.
  const [teamGoals, setTeamGoals] = useState<Record<number, TeamGoal[]>>(editMatch ? teamGoalsFromMatch(editMatch) : (draft0?.teamGoals ?? {}));
  const [teamRatings, setTeamRatings] = useState<Record<number, number>>(editMatch ? teamRatingsFromMatch(editMatch) : (draft0?.teamRatings ?? {}));
  // Per-teammate minutes for this match (lineup: starter=90 / subbed = calc).
  const [teamMinutes, setTeamMinutes] = useState<Record<number, number>>(editMatch ? teamMinutesFromMatch(editMatch) : (draft0?.teamMinutes ?? {}));
  // The starting XI + formation this match is being registered with. Restored
  // from the saved match (edit) or the draft; persisted inside eventsJson.
  const [lineup, setLineup] = useState<SavedLineup | null>(editMatch ? lineupFromEventsJson(editMatch.eventsJson) : (draft0?.lineup ?? null));
  const [pool, setPool] = useState<SquadPlayer[]>([]);
  // Whether the "my performance" editor (full stats card) is open.
  const [showMyPerf, setShowMyPerf] = useState(false);
  // Whether the Full Stats drawer (per-tab EA FC stats + scan) is open.
  const [showFullStats, setShowFullStats] = useState(false);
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
        // Always stamp the CURRENT club (a stale draft may carry the club from
        // before a transfer); season keeps the draft value when already set.
        if (!editMatch) setForm((f) => ({
          ...f,
          // National matches represent the national team as "my team".
          clubName: teamContext === "national" ? (career.nationalTeamName ?? "") : (career.clubName ?? ""),
          clubLogo: teamContext === "national" ? (career.nationalTeamLogo ?? "") : (career.clubLogo ?? ""),
          seasonYear: f.seasonYear || (career.currentSeason ?? ""),
        }));
      })
      .catch(() => {});
  }, [careerId, editMatch]);

  // Persist the in-progress draft so nothing is lost on minimize/close — but
  // only once there's actual content (open-then-close shouldn't write junk).
  useEffect(() => {
    if (editMatch) return;
    const meaningful = form.opponentName.trim().length > 0 || perf.goals.length > 0 || oppGoals.length > 0 || Object.keys(teamGoals).length > 0;
    if (!meaningful) return;
    savePlayerDraft(careerId, { form, perf, oppGoals, teamGoals, teamRatings, teamMinutes, lineup, extra, pens, penWinner }, teamContext);
  }, [form, perf, oppGoals, teamGoals, teamRatings, teamMinutes, lineup, extra, pens, penWinner, editMatch, careerId]);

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
      // Adopt the FIRST leg's tie key when one exists for this competition +
      // opponent — a random id would split the two legs into separate ties
      // (breaking the aggregate) in the competition engine.
      const found = findFirstLegInfo({ tieId: form.tieId || null, competition: form.competition, opponent: form.opponentName, excludeId: editMatch?.id }, allMatches);
      const tieId = form.tieId || (found ? (found.tieId || `tie_${found.id}`) : `tie_${Date.now().toString(36)}`);
      setFirstLegInfo(found);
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
  // Assists you provided on teammate goals.
  const userAssistsFromTeam = Object.values(teamGoals).flat().filter((g) => g.assistId === MY_ID).length;

  // Tagging yourself as the assister moves the Assists counter itself rather
  // than being added on top of it at save time. Storing both double-counted:
  // type 1, tag one teammate goal, and the match was saved with 2.
  const prevTeamAssistsRef = useRef(userAssistsFromTeam);
  useEffect(() => {
    const delta = userAssistsFromTeam - prevTeamAssistsRef.current;
    prevTeamAssistsRef.current = userAssistsFromTeam;
    if (delta === 0) return;
    setPerf((p) => ({ ...p, assists: String(Math.max(0, N(p.assists) + delta)) }));
  }, [userAssistsFromTeam]);
  // Goal-count badges for the lineup (you + teammates).
  const goalCountById: Record<number, number> = { [MY_ID]: perf.goals.length };
  for (const [id, arr] of Object.entries(teamGoals)) goalCountById[Number(id)] = arr.length;

  // Adding/removing one of YOUR goals bumps the team score too, mirroring how
  // teammate and opponent goals already keep the scoreline in sync.
  const setPerfSynced: React.Dispatch<React.SetStateAction<PlayerPerf>> = (action) => {
    const np = typeof action === "function" ? (action as (p: PlayerPerf) => PlayerPerf)(perf) : action;
    const delta = np.goals.length - perf.goals.length;
    if (delta !== 0) setForm((f) => ({ ...f, myGoals: String(Math.max(0, N(f.myGoals) + delta)) }));
    setPerf(np);
  };

  // Adding/removing a teammate goal bumps the team score, like opponent goals.
  const setTeamGoalsFor = (scorerId: number, goals: TeamGoal[]) => {
    const delta = goals.length - (teamGoals[scorerId]?.length ?? 0);
    if (delta !== 0) setForm((f) => ({ ...f, myGoals: String(Math.max(0, N(f.myGoals) + delta)) }));
    setTeamGoals((prev) => {
      const next = { ...prev };
      if (goals.length === 0) delete next[scorerId]; else next[scorerId] = goals;
      return next;
    });
  };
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
    setSaveError(null);
    try {
      // Not on the pitch: the fixture is recorded, the personal line is empty.
      // Writing a rating of 0 rather than the slider's default keeps it out of
      // every average, all of which already ignore non-positive ratings.
      const dnp = perf.didNotPlay === true;
      const yc = dnp ? 0 : perf.yellowCard2 ? 2 : perf.yellowCard ? 1 : 0;
      const rc = dnp ? 0 : perf.redCard || perf.yellowCard2 ? 1 : 0;
      // Snapshot the names of every teammate referenced by this match, so the
      // summary still resolves them after a transfer (squad ids change clubs).
      const teamNames: Record<number, string> = {};
      const referencedIds = new Set<number>([
        ...Object.keys(teamGoals).map(Number),
        ...Object.keys(teamRatings).map(Number),
        ...Object.keys(teamMinutes).map(Number),
        ...Object.values(teamGoals).flat().map((g) => g.assistId).filter((x): x is number => x != null),
        ...perf.goals.map((g) => g.assistId).filter((x): x is number => x != null),
        ...(lineup?.starterIds ?? []).filter((x): x is number => x != null),
      ]);
      for (const id of referencedIds) {
        const p = pool.find((x) => x.id === id);
        if (p) teamNames[id] = p.name;
      }
      // Preserve names from a previous save for ids no longer in the pool.
      if (editMatch?.eventsJson) {
        try {
          const prev = (JSON.parse(editMatch.eventsJson) as { teamNames?: Record<number, string> }).teamNames ?? {};
          for (const [id, nm] of Object.entries(prev)) if (referencedIds.has(Number(id)) && !teamNames[Number(id)]) teamNames[Number(id)] = nm;
        } catch { /* ignore */ }
      }
      const body = {
        teamContext: editMatch ? (editMatch.teamContext ?? "club") : teamContext,
        date: form.date, clubName: form.clubName, clubLogo: form.clubLogo, opponentName: form.opponentName, opponentLogo: form.opponentLogo,
        competition: form.competition, stage: form.stage, location: form.location, legType: form.legType, tieId: form.tieId, tablePosition: form.tablePosition, motm: form.motm,
        result, myGoals: my, opponentGoals: op, minutesPlayed: perfMinutes(perf),
        rating: dnp ? "0" : perf.rating.toFixed(1),
        goals: dnp ? 0 : perf.goals.length, assists: dnp ? 0 : N(perf.assists), yellowCards: yc, redCards: rc,
        seasonYear: form.seasonYear || career?.currentSeason || "2025/26", notes: form.notes,
        shots: dnp ? 0 : N(perf.shots), shotAccuracy: dnp ? 0 : N(perf.shotAccuracy), passes: dnp ? 0 : N(perf.passes), passesAccuracy: dnp ? 0 : N(perf.passesAccuracy), keyPasses: dnp ? 0 : N(perf.keyPasses),
        dribbles: dnp ? 0 : N(perf.dribbles), dribbleSuccess: dnp ? 0 : N(perf.dribbleSuccess), recoveries: dnp ? 0 : N(perf.recoveries), losses: dnp ? 0 : N(perf.losses),
        tackles: dnp ? 0 : N(perf.tackles), tackleSuccess: dnp ? 0 : N(perf.tackleSuccess), saves: dnp ? 0 : N(perf.saves), penaltiesSaved: dnp ? 0 : N(perf.penaltiesSaved),
        eventsJson: JSON.stringify({ ...perf, teamGoals, teamRatings, teamMinutes, oppGoals, teamNames, extraTime: extra, penalties: pens, ...(pens && penWinner ? { penaltyWinner: penWinner } : {}), ...(lineup ? { lineup } : {}) }),
      };
      // lang rides along so the auto-news post comes out in the CURRENT app
      // language (users.lang in the DB can be stale → mixed-language feed).
      const autoNewsQS = !editMatch
        ? `?lang=${lang}${!getPlayerAutoNewsEnabled(careerId) ? "&autoNews=0" : ""}`
        : "";
      const path = editMatch ? `/player/${careerId}/matches/${editMatch.id}` : `/player/${careerId}/matches${autoNewsQS}`;
      const data = await playerApiFetch<{ match: PlayerMatch }>(path, { method: editMatch ? "PATCH" : "POST", body: JSON.stringify(body) });
      if (!editMatch) clearPlayerDraft(careerId, teamContext);
      onSaved(data.match);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(lang === "en" ? `Failed to save match (${msg}). Try again.`
        : lang === "de" ? `Fehler beim Speichern (${msg}). Erneut versuchen.`
        : lang === "es" ? `Error al guardar el partido (${msg}). Intenta de nuevo.`
        : `Erro ao salvar a partida (${msg}). Tente novamente.`);
    } finally { setSaving(false); }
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
      // The numeric stat keys map 1:1 to perf fields; cards/goals/rating too.
      const statKeys = new Set(["shots", "shotAccuracy", "passes", "passesAccuracy", "keyPasses", "dribbles", "dribbleSuccess", "recoveries", "losses", "tackles", "tackleSuccess", "saves", "penaltiesSaved", "assists"]);
      const s = data.stats ?? {};
      let filled = false;
      setPerf((p) => {
        const np = { ...p };
        for (const [k, v] of Object.entries(s)) {
          if (statKeys.has(k)) { (np as Record<string, unknown>)[k] = String(v); filled = true; }
        }
        if (data.rating != null) { np.rating = data.rating; filled = true; }
        if (typeof s.goals === "number" && s.goals > 0) {
          np.goals = Array.from({ length: s.goals }, (_, i) => ({ id: `g-scan-${i}`, minute: "", type: "normal" }));
          filled = true;
        }
        if (typeof s.yellowCards === "number") { np.yellowCard = s.yellowCards >= 1; np.yellowCard2 = s.yellowCards >= 2; }
        if (typeof s.redCards === "number" && s.redCards >= 1) np.redCard = true;
        return np;
      });
      // Keep the scoreline in sync with scanned goals (mirrors setPerfSynced;
      // only bumps upward — never shrinks a user-set score).
      if (typeof s.goals === "number" && s.goals > 0) {
        const delta = s.goals - perf.goals.length;
        if (delta > 0) setForm((f) => ({ ...f, myGoals: String(N(f.myGoals) + delta) }));
      }
      setScanMsg(filled ? t.scanned : t.scanFail);
    } catch {
      setScanMsg(t.scanFail);
    } finally {
      setScanning(false);
    }
  };

  // ── Full Stats drawer (own player) ────────────────────────────────────────
  // Prefill: previously saved full stats (perf.fullStats, restored from
  // eventsJson on edit) overlaid with the live basic perf fields wherever the
  // keys overlap, so recent edits to the simple card always win.
  const buildFullStatsInitial = (): FullStatsValues => {
    const basics: FullStatsValues = {
      goalsTotal: perf.goals.length,
      assists: N(perf.assists),
      shots: N(perf.shots),
      shotsOnTargetPct: N(perf.shotAccuracy),
      passes: N(perf.passes),
      passAccuracy: N(perf.passesAccuracy),
      keyPasses: N(perf.keyPasses),
      dribbles: N(perf.dribbles),
      dribblesShortPct: N(perf.dribbleSuccess),
      ballRecoveries: N(perf.recoveries),
      ballLosses: N(perf.losses),
      dividasTotal: N(perf.tackles),
      dividasTotalWonPct: N(perf.tackleSuccess),
      accurateSaves: N(perf.saves),
      penaltiesSaved: N(perf.penaltiesSaved),
      minutesPlayed: perfMinutes(perf),
    };
    return { ...(perf.fullStats ?? {}), ...basics };
  };

  // Confirm: store the full object in perf.fullStats (persisted via eventsJson)
  // and write the overlapping basic fields back into perf so the existing
  // summary columns and aggregates keep working.
  const handleFullStatsConfirm = (vals: FullStatsValues) => {
    const num = (k: string): number | undefined => {
      const v = vals[k];
      if (v == null || v === "") return undefined;
      const n = typeof v === "number" ? v : parseFloat(v);
      return isNaN(n) ? undefined : n;
    };
    setPerfSynced((p) => {
      const np: PlayerPerf = { ...p, fullStats: vals };
      const writeBack: [keyof PlayerPerf, string][] = [
        ["assists", "assists"], ["shots", "shots"], ["shotAccuracy", "shotsOnTargetPct"],
        ["passes", "passes"], ["passesAccuracy", "passAccuracy"], ["keyPasses", "keyPasses"],
        ["dribbles", "dribbles"], ["dribbleSuccess", "dribblesShortPct"],
        ["recoveries", "ballRecoveries"], ["losses", "ballLosses"],
        ["tackles", "dividasTotal"], ["tackleSuccess", "dividasTotalWonPct"],
        ["saves", "accurateSaves"], ["penaltiesSaved", "penaltiesSaved"],
      ];
      for (const [perfKey, statKey] of writeBack) {
        const v = num(statKey);
        if (v != null) (np as unknown as Record<string, unknown>)[perfKey] = String(v);
      }
      // Scanned goal totals only grow the goal list (mirrors the simple scan) —
      // never shrink user-entered goals with minutes/types/assists.
      const g = num("goalsTotal");
      if (g != null && g > p.goals.length) {
        np.goals = [
          ...p.goals,
          ...Array.from({ length: g - p.goals.length }, (_, i) => ({ id: `g-fs-${Date.now()}-${i}`, minute: "", type: "normal" })),
        ];
      }
      return np;
    });
    setShowFullStats(false);
  };

  const chip = (active: boolean): React.CSSProperties => ({
    background: active ? "rgba(0,230,118,0.18)" : "rgba(255,255,255,0.05)",
    color: active ? "#00e676" : "rgba(255,255,255,0.32)",
    border: active ? "1px solid rgba(0,230,118,0.35)" : "1px solid rgba(255,255,255,0.07)",
  });

  return (
    <div className="no-number-spin" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(14px)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px", paddingTop: "max(16px, env(safe-area-inset-top))", paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
      {/* dvh (not vh) so the footer's Save button stays visible above the iOS
          Safari toolbar — 100vh overflows the visible viewport on mobile. */}
      <div style={{ width: "100%", maxWidth: 672, borderRadius: 20, background: "rgba(10,8,22,0.98)", border: "1px solid rgba(255,255,255,0.1)", display: "flex", flexDirection: "column", maxHeight: "calc(100dvh - 32px)" }}>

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
            <OpponentAutocomplete value={form.opponentName}
              placeholder={(editMatch ? (editMatch.teamContext ?? "club") : teamContext) === "national" ? (lang === "en" ? "e.g. Argentina" : lang === "de" ? "z.B. Argentinien" : "Ex: Argentina") : t.opponentPH}
              nationalMode={(editMatch ? (editMatch.teamContext ?? "club") : teamContext) === "national"}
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

          {/* Shootout winner — drives knockout advance/eliminate when level */}
          {pens && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                {lang === "en" ? "Who won the shootout?" : lang === "de" ? "Wer gewann das Elfmeterschießen?" : lang === "es" ? "¿Quién ganó los penaltis?" : "Quem venceu nos pênaltis?"}
              </span>
              {(["us", "them"] as const).map((w) => (
                <button key={w} type="button" onClick={() => setPenWinner(penWinner === w ? "" : w)} className="px-3 py-1.5 rounded-xl text-xs font-bold" style={{ background: penWinner === w ? (w === "us" ? "rgba(0,230,118,0.18)" : "rgba(248,113,113,0.18)") : "rgba(255,255,255,0.05)", color: penWinner === w ? (w === "us" ? "#00e676" : "#f87171") : "rgba(255,255,255,0.4)", border: penWinner === w ? `1px solid ${w === "us" ? "rgba(0,230,118,0.4)" : "rgba(248,113,113,0.4)"}` : "1px solid rgba(255,255,255,0.08)" }}>
                  {w === "us"
                    ? (lang === "en" ? "We did" : lang === "de" ? "Wir" : lang === "es" ? "Nosotros" : "Nós")
                    : (lang === "en" ? "Opponent" : lang === "de" ? "Gegner" : lang === "es" ? "El rival" : "Adversário")}
                </button>
              ))}
            </div>
          )}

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

          {/* Lineup → click a player to register. You open your performance
              (separate button); a teammate gets an inline goal + assist card.
              The pitch swap mechanic mirrors the manager exactly. */}
          <div className="rounded-2xl p-4" style={{ background: "rgba(0,230,118,0.05)", border: "1px solid rgba(0,230,118,0.18)" }}>
            <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "#00e676" }}>⭐ {t.perf}</p>
            <MatchLineupEditor
              career={career}
              lang={lang}
              teamContext={editMatch ? (editMatch.teamContext ?? "club") : teamContext}
              onPoolChange={setPool}
              goalCountById={goalCountById}
              teamGoals={teamGoals}
              onTeamGoalsChange={setTeamGoalsFor}
              teamRatings={teamRatings}
              onTeamRatingChange={(id, r) => setTeamRatings((prev) => { const n = { ...prev }; if (r > 0) n[id] = r; else delete n[id]; return n; })}
              onTeamMinutesChange={editMatch && !lineup ? undefined : setTeamMinutes}
              onOpenMyPerf={() => setShowMyPerf(true)}
              myRating={perf.rating}
              initialLineup={lineup}
              defaultLineup={editMatch ? null : lineupFromCareerJson(teamContext === "national" ? career?.nationalLineupJson : career?.lineupJson)}
              onLineupChange={setLineup}
              emitInitialLineup={!editMatch}
            />
          </div>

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
          {saveError && <p className="text-xs text-center mb-2" style={{ color: "#f87171" }}>{saveError}</p>}
          <button type="button" onClick={() => void handleSave()} disabled={!canSave || saving} className="w-full py-3.5 rounded-2xl font-black text-sm" style={{ background: canSave ? "#00e676" : "rgba(255,255,255,0.08)", color: canSave ? "#09090f" : "rgba(255,255,255,0.4)", border: "none", cursor: canSave ? "pointer" : "not-allowed", boxShadow: canSave ? "0 4px 16px rgba(0,230,118,0.3)" : "none" }}>
            {saving ? t.saving : t.save}
          </button>
        </div>
      </div>

      {/* Your performance editor (full stats card) — opened from the lineup. */}
      {showMyPerf && (
        <div className="no-number-spin" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", backdropFilter: "blur(10px)", zIndex: 210, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))", paddingBottom: "max(16px, env(safe-area-inset-bottom))" }} onClick={() => setShowMyPerf(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 560, maxHeight: "calc(100dvh - 32px)", display: "flex", flexDirection: "column", borderRadius: 20, background: "rgba(10,8,22,0.99)", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 24px 70px rgba(0,0,0,0.6)" }}>
            {/* Header */}
            <div className="flex items-center gap-3 px-5 py-4 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
              <div style={{ width: 38, height: 38, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 2px #ffd24a" }}>
                {career?.photo
                  ? <img src={career.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  : <svg viewBox="0 0 40 40" style={{ width: 22, color: "rgba(255,255,255,0.2)" }} fill="currentColor"><circle cx="20" cy="14" r="7" /><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" /></svg>}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-black text-base truncate">{career?.playerName || t.perf}</p>
                <p className="text-white/40 text-xs">{t.perf}</p>
              </div>
              <input ref={scanFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleScanFile(e)} />
              <button type="button" onClick={() => scanFileRef.current?.click()} disabled={scanning}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold flex-shrink-0"
                style={{ background: scanning ? "rgba(255,255,255,0.06)" : "rgba(0,230,118,0.14)", border: "1px solid rgba(0,230,118,0.3)", color: scanning ? "rgba(255,255,255,0.4)" : "#00e676", cursor: scanning ? "default" : "pointer" }}>
                {scanning ? <><span style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid #00e676", borderTopColor: "transparent" }} className="animate-spin" />{t.scanning}</> : <>📷 {t.scan}</>}
              </button>
              <button onClick={() => setShowMyPerf(false)} className="w-8 h-8 rounded-xl flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4" style={{ scrollbarGutter: "stable" }}>
              {scanMsg && <p className="text-xs mb-3" style={{ color: scanMsg === t.scanned ? "#00e676" : "#f87171" }}>{scanMsg}</p>}
              <button type="button" onClick={() => setShowFullStats(true)}
                className="w-full mb-4 py-2.5 rounded-xl text-xs font-bold"
                style={{ background: "rgba(0,230,118,0.08)", border: "1px dashed rgba(0,230,118,0.35)", color: "#00e676", cursor: "pointer" }}>
                📊 {t.fullStats}
              </button>
              <PlayerPerformanceCard perf={perf} setPerf={setPerfSynced} posGroup={posGroup} lang={lang}
                assistOptions={pool.filter((p) => p.id !== MY_ID).map((p) => ({ id: p.id, name: p.name }))} />
            </div>
            {/* Footer */}
            <div className="flex-shrink-0 px-5 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}>
              <button type="button" onClick={() => setShowMyPerf(false)} className="w-full py-2.5 rounded-xl font-bold text-sm" style={{ background: "rgba(0,230,118,0.14)", border: "1px solid rgba(0,230,118,0.3)", color: "#00e676", cursor: "pointer" }}>
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Stats drawer (own player) — per-tab EA FC stats with scan. */}
      {showFullStats && (
        <PlayerFullStatsDrawer
          playerName={career?.playerName || t.perf}
          isGK={career?.position === "GK"}
          lang={lang}
          initialValues={buildFullStatsInitial()}
          onConfirm={handleFullStatsConfirm}
          onClose={() => setShowFullStats(false)}
        />
      )}
    </div>
  );
}
