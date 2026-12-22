import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { getCustomTeamLogo, setCustomTeamLogo } from "@/lib/customTeamLogos";
import { getEffectiveToken as getCrestAuthToken } from "@/lib/authToken";
import { createPortal } from "react-dom";
import { proxyImageUrl } from "@/lib/proxyImage";
import type { SquadPlayer } from "@/lib/squadCache";
import { getAllCachedPlayers, refreshPlayerCache, prefetchLeagueSquadsInBackground, injectPlayersIntoCache, nameKey } from "@/lib/squadCache";
import { useIsPWA } from "@/hooks/usePWA";
import { saveDraftToServer, deleteDraftFromServer, loadDraftFromServer } from "@/lib/matchDraftSync";
import { recoverStarterIds, realStarterIds } from "@/lib/matchStarters";
import { RegistroCompletoDrawer } from "./RegistroCompletoDrawer";
import { TeamStatsScanner } from "./TeamStatsScanner";
import { BatchStatScanner } from "./BatchStatScanner";
import { useIsPes } from "@/hooks/useCareerGame";
import { PES_FIELDS, pesLabel } from "@/lib/pesStats";
import type {
  MatchRecord,
  MatchStats,
  PlayerMatchStats,
  PlayerSnapshotEntry,
  MatchLocation,
  GoalEntry,
  OpponentGoalEntry,
  PenaltyShootout,
  PenaltyKick,
} from "@/types/match";
import { LOCATION_ICONS, GOAL_TYPE_ICONS, type GoalType } from "@/types/match";
import { PARTIDAS, getLocationLabel, getGoalTypeLabel, getRatingLabel } from "@/lib/i18n";
import { useLang } from "@/hooks/useLang";
import {
  addMatch,
  updateMatch,
  generateMatchId,
  generateGoalId,
  applyMatchToPlayerStats,
  getMatches,
  getNationalMatches,
} from "@/lib/matchStorage";
import { getAutoFillForTournament } from "@/lib/matchAutoFill";
import { searchNationalTeams, crestUrl as natCrestUrl, nationalTeamName as natTeamName } from "@/lib/nationalTeams";
import { getCustomLineup, getFormation, getBenchOrder } from "@/lib/lineupStorage";
import { getActiveInjuredIds } from "@/lib/injuryStorage";
import { getAllPlayerOverrides, applyOverridesToPlayers } from "@/lib/playerStatsStorage";
import { getCachedClubList } from "@/lib/clubListCache";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { searchStaticClubs } from "@/lib/staticClubList";
import { type FormationKey, DEFAULT_FORMATION, getFormationGroupsByLang, isFormationKey, getFormationGroups } from "@/lib/formations";
import { syncCustomFormations, customFormationKey, type CustomFormation } from "@/lib/customFormations";
import { pesFormationFor } from "@/lib/pesFormation";
import { CustomFormationEditor } from "@/components/CustomFormationEditor";
import { ratingTier } from "@/lib/ratingScale";

function sectorForSlotIndex(slotIndex: number, formationKey: FormationKey): "GOL" | "DEF" | "MID" | "ATA" {
  if (slotIndex === 0) return "GOL";
  const { def, mid } = getFormationGroups(formationKey);
  if (slotIndex <= def) return "DEF";
  if (slotIndex <= def + mid) return "MID";
  return "ATA";
}

interface Props {
  careerId: string;
  seasonId: string;
  season: string;
  clubName: string;
  clubLogoUrl?: string | null;
  allPlayers: SquadPlayer[];
  /** All-time career players (former + transfers + cached teams) for global search fields. */
  globalPlayers?: SquadPlayer[];
  onMatchAdded: (match: MatchRecord) => void;
  onMatchUpdated?: (match: MatchRecord) => void;
  onClose: () => void;
  competitions?: string[];
  editMatch?: MatchRecord;
  /** Isolates the WIP draft (e.g. ":nat" for national-team matches) so club and
   *  national drafts never overwrite each other. Scoped drafts stay local-only. */
  draftScope?: string;
}

interface FirstLegInfo {
  myScore: number;
  opponentScore: number;
  opponent: string;
  tieId: string;
}

interface MatchDraft {
  opponent: string;
  opponentLogoUrl: string | null;
  date: string;
  location: MatchLocation;
  tournament: string;
  stage: string;
  legType: 'single' | 'first_leg' | 'second_leg';
  tieId: string | null;
  firstLegInfo: FirstLegInfo | null;
  myScore: number;
  opponentScore: number;
  tablePosition: string;
  starterIds: number[];
  subIds: number[];
  playerStats: Record<number, PlayerMatchStats>;
  motmPlayerId: number | null;
  motmPlayerName: string;
  opponentGoals: OpponentGoalEntry[];
  myShots: number;
  opponentShots: number;
  possessionPct: number;
  penaltyGoals: number;
  myShotsOnTarget?: number;
  opponentShotsOnTarget?: number;
  myPassAttempts?: number;
  opponentPassAttempts?: number;
  myPassAccuracy?: number;
  opponentPassAccuracy?: number;
  myDuels?: number;
  opponentDuels?: number;
  myCorners?: number;
  opponentCorners?: number;
  myFouls?: number;
  opponentFouls?: number;
  myOffsides?: number;
  opponentOffsides?: number;
  observations: string;
  hasExtraTime: boolean;
  penaltyShootout: PenaltyShootout | null;
  formation?: FormationKey;
}

function draftKey(careerId: string, seasonId: string, scope = "") {
  return `fc-match-draft-${careerId}-${seasonId}${scope}`;
}

function loadSavedDraft(careerId: string, seasonId: string, scope = ""): MatchDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(careerId, seasonId, scope));
    if (!raw) return null;
    return JSON.parse(raw) as MatchDraft;
  } catch {
    return null;
  }
}

function clearSavedDraft(careerId: string, seasonId: string, scope = "") {
  try { localStorage.removeItem(draftKey(careerId, seasonId, scope)); } catch { /* noop */ }
  // Scoped (national) drafts are local-only — the server slot belongs to the club draft.
  if (!scope) void deleteDraftFromServer(seasonId);
}

export function hasSavedDraft(careerId: string, seasonId: string): boolean {
  const d = loadSavedDraft(careerId, seasonId);
  return !!(d && (d.opponent.trim() || d.starterIds.length > 0 || d.myScore > 0 || d.opponentScore > 0));
}

export function discardSavedDraft(careerId: string, seasonId: string) {
  clearSavedDraft(careerId, seasonId);
}

function mkDefault(startedOnBench = false): PlayerMatchStats {
  return {
    startedOnBench,
    rating: 7.0,
    goals: [],
    ownGoal: false,
    missedPenalty: false,
    injured: false,
    substituted: false,
    shots: undefined,
    shotsOnTargetPct: undefined,
    passes: undefined,
    passAccuracy: undefined,
    keyPasses: undefined,
    dribbles: undefined,
    dribblesShortPct: undefined,
    ballRecoveries: undefined,
    ballLosses: undefined,
    accurateSaves: undefined,
    penaltiesSaved: undefined,
  };
}

function getRatingColor(rating: number): { color: string; bg: string; label: string } {
  rating = ratingTier(rating);
  if (rating < 5.0) return { color: "#ef4444", bg: "rgba(239,68,68,0.18)", label: "Ruim" };
  if (rating < 6.0) return { color: "#f97316", bg: "rgba(249,115,22,0.18)", label: "Abaixo" };
  if (rating < 7.0) return { color: "#eab308", bg: "rgba(234,179,8,0.18)", label: "Regular" };
  if (rating < 8.0) return { color: "#84cc16", bg: "rgba(132,204,22,0.18)", label: "Bom" };
  if (rating < 9.0) return { color: "#22c55e", bg: "rgba(34,197,94,0.18)", label: "Ótimo" };
  return { color: "#10b981", bg: "rgba(16,185,129,0.18)", label: "Excelente" };
}

function todayIso(): string {
  return new Date().toISOString().split("T")[0];
}

function buildInitialDraft(seasonId: string, scope = ""): Pick<MatchDraft, "date" | "tournament" | "stage" | "legType" | "tieId" | "firstLegInfo"> {
  // Scoped (national) matches have their own history — prefilling from the
  // club's last match would suggest club tournaments/two-legged ties here.
  const matches = scope ? getNationalMatches(seasonId) : getMatches(seasonId);
  if (matches.length === 0) return { date: todayIso(), tournament: "", stage: "", legType: "single", tieId: null, firstLegInfo: null };
  const last = matches[matches.length - 1];
  const date = last.date ?? todayIso();
  const tournament = last.tournament ?? "";
  if (!tournament) return { date, tournament: "", stage: "", legType: "single", tieId: null, firstLegInfo: null };

  const result = getAutoFillForTournament(matches, tournament);
  const legType = result.twoLeggedContext.isSecondLeg ? "second_leg" as const : "single" as const;
  const tieId = result.twoLeggedContext.isSecondLeg ? result.twoLeggedContext.tieId : null;
  const firstLegInfo: FirstLegInfo | null = result.twoLeggedContext.isSecondLeg
    ? {
        myScore: result.twoLeggedContext.firstLeg.myScore,
        opponentScore: result.twoLeggedContext.firstLeg.opponentScore,
        opponent: result.twoLeggedContext.firstLeg.opponent,
        tieId: result.twoLeggedContext.tieId,
      }
    : null;
  return { date, tournament, stage: result.stage, legType, tieId, firstLegInfo };
}


const TOURNAMENT_CHIPS = ["Campeonato Nacional", "Copa Nacional", "Champions League", "Europa League", "Liga Europa", "Liga dos Campeões", "Copa do Mundo de Clubes"];

/** One row of the match-stats card. The score row above is rendered
 *  home-left / away-right, so these columns follow the same order — otherwise
 *  an away match asks the user to type their own numbers under the opponent's
 *  name. `mine`/`opp` stay semantic; only the placement flips. */
function TeamStatInputRow({
  label, isHome, mine, opp, onMine, onOpp, suffix, emptyAsZero = false, max,
}: {
  label: string;
  isHome: boolean;
  mine: number | undefined;
  opp: number | undefined;
  onMine: (v: number | undefined) => void;
  onOpp: (v: number | undefined) => void;
  suffix?: string;
  emptyAsZero?: boolean;
  max?: number;
}) {
  const cell = (value: number | undefined, onChange: (v: number | undefined) => void) => (
    <div className={suffix ? "flex items-center justify-center gap-0.5" : "flex justify-center"}>
      <NumericInput
        value={value}
        onChange={onChange}
        placeholder={emptyAsZero ? "0" : "—"}
        max={max}
        className={`${suffix ? "w-14" : "w-16"} text-center`}
        emptyAsZero={emptyAsZero}
      />
      {suffix && <span className="text-white/25 text-xs">{suffix}</span>}
    </div>
  );
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      {isHome ? cell(mine, onMine) : cell(opp, onOpp)}
      <span className="text-white/25 text-xs text-center w-20 leading-tight">{label}</span>
      {isHome ? cell(opp, onOpp) : cell(mine, onMine)}
    </div>
  );
}

function NumericInput({
  value,
  onChange,
  min = 0,
  max = 999,
  placeholder = "",
  className = "",
  emptyAsZero = false,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  emptyAsZero?: boolean;
}) {
  const toDisplay = (v: number | undefined) =>
    v != null && !(emptyAsZero && v === 0) ? String(v) : "";

  const [text, setText] = useState(toDisplay(value));

  useEffect(() => {
    const n = text === "" ? (emptyAsZero ? 0 : undefined) : parseInt(text, 10);
    if (value !== n) {
      setText(toDisplay(value));
    }
  }, [value]);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9]/g, "");
        const stripped = raw === "" ? "" : String(parseInt(raw, 10));
        setText(stripped);
        if (stripped === "") { onChange(emptyAsZero ? 0 : undefined); return; }
        const n = Math.max(min, Math.min(max, parseInt(stripped, 10)));
        onChange(isNaN(n) ? (emptyAsZero ? 0 : undefined) : n);
      }}
      className={`px-2.5 py-1.5 rounded-xl text-white text-sm font-semibold focus:outline-none glass tabular-nums ${className}`}
    />
  );
}

function ScoreInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const [raw, setRaw] = useState(value === 0 ? "0" : String(value));

  useEffect(() => {
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n !== value) {
      setRaw(value === 0 ? "0" : String(value));
    }
  }, [value]);

  return (
    <input
      type="text"
      inputMode="numeric"
      value={raw}
      onChange={(e) => {
        const s = e.target.value.replace(/[^\d]/g, "").slice(0, 2);
        const num = s === "" ? 0 : Math.min(99, parseInt(s, 10));
        setRaw(s === "" ? "0" : String(num));
        onChange(num);
      }}
      onFocus={(e) => { if (raw === "0") e.target.select(); }}
      onBlur={() => { if (raw === "") setRaw("0"); }}
      className="rounded-xl text-white font-black text-center focus:outline-none glass tabular-nums"
      style={{
        width: 60, height: 56, fontSize: 28,
        border: "1px solid rgba(255,255,255,0.1)",
        caretColor: "var(--club-primary)",
      }}
    />
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 w-full"
    >
      <div
        className="relative w-9 h-5 rounded-full flex-shrink-0 transition-colors duration-200"
        style={{ background: checked ? "var(--club-primary)" : "rgba(255,255,255,0.1)" }}
      >
        <div
          className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all duration-200"
          style={{ left: checked ? "calc(100% - 1.125rem)" : "0.125rem" }}
        />
      </div>
      <span className="text-white/70 text-sm">{label}</span>
    </button>
  );
}

function RatingBar({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const isPWA = useIsPWA();
  const rc = getRatingColor(value);
  const ratingText = getRatingLabel(lang, value);
  const pct = (value / 10) * 100;
  const stops = ["0", "2", "4", "6", "8", "10"];
  const [editing, setEditing] = useState(false);
  const [rawInput, setRawInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const barGradient =
    value < 5 ? "linear-gradient(to right,#b91c1c,#ef4444)"
    : value < 6 ? "linear-gradient(to right,#ef4444,#f97316)"
    : value < 7 ? "linear-gradient(to right,#f97316,#eab308)"
    : value < 8 ? "linear-gradient(to right,#eab308,#84cc16)"
    : "linear-gradient(to right,#84cc16,#22c55e)";

  const commitEdit = (raw: string) => {
    setEditing(false);
    const cleaned = raw.replace(",", ".");
    const n = parseFloat(cleaned);
    if (!isNaN(n)) {
      onChange(Math.max(0, Math.min(10, Math.round(n * 10) / 10)));
    }
  };

  if (isPWA) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.ratingLabel}</span>
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: rc.bg, color: rc.color }}>{ratingText}</span>
            {editing ? (
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                value={rawInput}
                autoFocus
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9.,]/g, "");
                  setRawInput(raw);
                  // Commit immediately on every keystroke so the rating is
                  // always saved to the draft even if blur never fires
                  // (e.g., iOS does not fire blur when the app is backgrounded).
                  const n = parseFloat(raw.replace(",", "."));
                  if (!isNaN(n)) onChange(Math.max(0, Math.min(10, Math.round(n * 10) / 10)));
                }}
                onBlur={(e) => commitEdit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { (e.target as HTMLInputElement).blur(); }
                  if (e.key === "Escape") { setEditing(false); }
                }}
                className="text-2xl font-black tabular-nums text-right focus:outline-none bg-transparent w-16"
                style={{ color: rc.color, caretColor: rc.color }}
              />
            ) : (
              <button
                type="button"
                onClick={() => { setRawInput(value.toFixed(1)); setEditing(true); }}
                className="text-2xl font-black tabular-nums px-1 rounded-lg active:scale-95 transition-transform"
                style={{ color: rc.color, background: `${rc.bg}` }}
                title="Toque para digitar a nota"
              >
                {value.toFixed(1)}
              </button>
            )}
          </div>
        </div>
        <div className="relative h-2 rounded-full" style={{ background: "rgba(255,255,255,0.07)" }}>
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-all duration-200"
            style={{ width: `${pct}%`, background: barGradient }}
          />
        </div>
        <div className="flex justify-between">
          {stops.map((s) => (
            <span key={s} className="text-white/20 text-[10px] tabular-nums">{s}</span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.ratingLabel}</span>
        <div className="flex items-center gap-2">
          <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ background: rc.bg, color: rc.color }}>{ratingText}</span>
          <span className="text-2xl font-black tabular-nums" style={{ color: rc.color }}>{value.toFixed(1)}</span>
        </div>
      </div>
      <div className="relative h-4 rounded-full overflow-visible" style={{ background: "rgba(255,255,255,0.07)" }}>
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-all duration-100"
          style={{ width: `${pct}%`, background: barGradient }}
        />
        <input
          type="range" min={0} max={100} step={1}
          value={Math.round(value * 10)}
          onChange={(e) => onChange(Number(e.target.value) / 10)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>
      <div className="flex justify-between">
        {stops.map((s) => (
          <span key={s} className="text-white/20 text-xs tabular-nums">{s}</span>
        ))}
      </div>
    </div>
  );
}

const GOAL_TYPES: GoalType[] = ["normal", "cabeca", "bicicleta", "voleio", "fora_area", "falta", "penalti", "contra_ataque", "rebote", "solo"];

function GoalEditor({
  goal, playerIndex, allParticipants, currentPlayerId, onChange, onRemove,
}: {
  goal: GoalEntry; playerIndex: number; allParticipants: SquadPlayer[];
  currentPlayerId: number; onChange: (g: GoalEntry) => void; onRemove: () => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const others = allParticipants.filter((p) => p.id !== currentPlayerId);
  const selectedType = goal.goalType ?? "normal";
  return (
    <div className="glass rounded-xl p-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="text-base">{GOAL_TYPE_ICONS[selectedType]}</span>
        <span className="text-white/50 text-xs">{t.opponentGoalLabel} {playerIndex + 1}</span>
        <button type="button" onClick={onRemove} className="ml-auto w-5 h-5 rounded-full flex items-center justify-center text-white/30 hover:text-red-400 hover:bg-red-400/10 transition-colors text-xs">×</button>
      </div>

      <div className="space-y-1.5">
        <label className="text-white/40 text-[11px] font-semibold uppercase tracking-wide">{t.goalTypeLabel}</label>
        <div className="flex flex-wrap gap-1.5">
          {GOAL_TYPES.map((type) => {
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => onChange({ ...goal, goalType: type })}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-150"
                style={{
                  background: active ? "rgba(var(--club-primary-rgb),0.25)" : "rgba(255,255,255,0.05)",
                  color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                  border: active ? "1px solid rgba(var(--club-primary-rgb),0.4)" : "1px solid rgba(255,255,255,0.07)",
                }}
              >
                <span>{GOAL_TYPE_ICONS[type]}</span>
                <span>{getGoalTypeLabel(lang, type)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="text-white/40 text-xs w-14 flex-shrink-0">{t.goalMinuteLabel}</label>
        <NumericInput value={goal.minute} onChange={(v) => onChange({ ...goal, minute: v ?? 0 })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-white/40 text-xs w-14 flex-shrink-0">{t.assistLabel}</label>
        <select
          value={goal.assistPlayerId ?? ""}
          onChange={(e) => onChange({ ...goal, assistPlayerId: e.target.value ? Number(e.target.value) : undefined })}
          className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none glass"
          style={{ background: "rgba(255,255,255,0.05)" }}
        >
          <option value="">{t.noAssist}</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
    </div>
  );
}

function OpponentGoalEditor({
  goal, index, opponentName, globalPlayers, onChange, onRemove,
}: {
  goal: OpponentGoalEntry; index: number; opponentName: string;
  globalPlayers?: SquadPlayer[];
  onChange: (g: OpponentGoalEntry) => void; onRemove: () => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  return (
    <div className="glass rounded-xl p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-base">⚽</span>
        <span className="text-white/50 text-xs">{opponentName || t.opponent} — {t.opponentGoalLabel} {index + 1}</span>
        <button type="button" onClick={onRemove} className="ml-auto w-5 h-5 rounded-full flex items-center justify-center text-white/30 hover:text-red-400 hover:bg-red-400/10 transition-colors text-xs">×</button>
      </div>
      <div className="flex items-center gap-2">
        <label className="text-white/40 text-xs w-16 flex-shrink-0">{t.goalMinuteLabel}</label>
        <NumericInput value={goal.minute} onChange={(v) => onChange({ ...goal, minute: v ?? 0 })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
      </div>
      <div className="space-y-1">
        <label className="text-white/40 text-xs">{t.playerOptional}</label>
        <MotmAutocomplete
          playerId={null}
          playerName={goal.playerName ?? ""}
          allPlayers={globalPlayers ?? []}
          globalSearch
          onChange={(val) => onChange({ ...goal, playerName: val.playerName || undefined })}
        />
      </div>
    </div>
  );
}

/** Opponent badge that is also an upload button: for a team with no crest
 *  (small clubs outside the catalog) or with the wrong one. Uploaded image becomes the team's crest
 *  everywhere via the global custom-logo map + the draft's opponentLogoUrl. */
function OpponentCrestUpload({ src, name, onUploaded }: { src: string | null; name: string; onUploaded: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const effective = src || getCustomTeamLogo(name) || null;
  const canUpload = !!name.trim() && name.trim() !== "?";

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const token = getCrestAuthToken();
      const res = await fetch("/api/storage/uploads/file?folder=clublogos", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await res.json() as { url?: string };
      if (res.ok && data.url) {
        setCustomTeamLogo(name, data.url);
        onUploaded(data.url);
      }
    } catch { /* keep placeholder — user can retry */ }
    finally { setBusy(false); }
  };

  if (!canUpload) return <ClubBadge src={effective} name={name} size={36} />;
  return (
    <button
      onClick={() => inputRef.current?.click()}
      disabled={busy}
      style={{ position: "relative", background: "none", border: "none", padding: 0, cursor: "pointer", flexShrink: 0 }}
    >
      <ClubBadge key={effective ?? ""} src={effective} name={name} size={36} />
      <span
        className="flex items-center justify-center"
        style={{ position: "absolute", right: -4, bottom: -4, width: 17, height: 17, borderRadius: 9, background: "var(--club-primary, #00e676)", color: "#000", fontSize: 12, fontWeight: 900, lineHeight: 1, boxShadow: "0 2px 6px rgba(0,0,0,0.5)" }}
      >
        {busy ? "…" : effective ? "✎" : "+"}
      </span>
      <input ref={inputRef} type="file" accept="image/*" onChange={(e) => { void pickFile(e); }} style={{ display: "none" }} />
    </button>
  );
}

function ClubBadge({ src, name, size = 28 }: { src: string | null; name: string; size?: number }) {
  const [err, setErr] = useState(false);
  const proxied = proxyImageUrl(src);
  if (!proxied || err) {
    return (
      <div
        className="rounded-lg flex items-center justify-center font-black text-white/40 flex-shrink-0"
        style={{ width: size, height: size, background: "rgba(255,255,255,0.06)", fontSize: size / 3 }}
      >
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return <img src={proxied} alt={name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} onError={() => setErr(true)} />;
}

function OpponentAutocomplete({
  value,
  onChange,
  onSelectClub,
  nationalMode = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onSelectClub: (logo: string | null) => void;
  /** National matches: opponents are COUNTRIES — search the selections catalog. */
  nationalMode?: boolean;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    if (!value.trim() || !open) return [];
    if (nationalMode) {
      return searchNationalTeams(value, 8).map((n) => ({
        id: -1,
        name: natTeamName(n, lang),
        league: lang === "en" ? "National team" : lang === "de" ? "Nationalteam" : lang === "es" ? "Selección" : "Seleção",
        logo: natCrestUrl(n.code),
      }));
    }
    const cached = getCachedClubList();
    if (cached && cached.length > 0) {
      const q = value.toLowerCase().trim();
      return cached
        .filter((c) => c.name.toLowerCase().includes(q) || c.league.toLowerCase().includes(q))
        .slice(0, 8);
    }
    return searchStaticClubs(value);
  }, [value, open, nationalMode, lang]);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder={t.opponentPHEx}
        autoFocus
        className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
        style={{ border: "1px solid rgba(255,255,255,0.08)" }}
      />
      {open && suggestions.length > 0 && (
        <div
          className="absolute z-30 left-0 right-0 mt-1 rounded-2xl overflow-hidden shadow-2xl"
          style={{ background: "rgba(15,15,20,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)" }}
        >
          {suggestions.map((club) => (
            <button
              key={`${club.id}:${club.name}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(club.name);
                onSelectClub(club.logo || null);
                setOpen(false);
              }}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/05 transition-colors text-left"
            >
              <ClubBadge src={club.logo} name={club.name} size={24} />
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-semibold truncate">{club.name}</p>
                <p className="text-white/35 text-xs truncate">{club.league}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlayerAvatar({ photo, name, size = 28 }: { photo?: string; name: string; size?: number }) {
  const [err, setErr] = useState(false);
  if (photo && !err) {
    return (
      <img
        src={photo}
        alt={name}
        style={{ width: size, height: size, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }}
        onError={() => setErr(true)}
      />
    );
  }
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 2) || "?";
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", flexShrink: 0,
      background: "rgba(var(--club-primary-rgb),0.15)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.35, fontWeight: 800,
      color: "var(--club-primary)",
    }}>{initials}</div>
  );
}

/** Normaliza string para busca sem acento e case-insensitive */
function normalizeSearch(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * Collapses entries that refer to the same real player but carry different IDs
 * (the same person scanned across different teams/seasons, or returned by both
 * the local cache and the API). Groups by nameKey + position — the same scheme
 * getAllCachedPlayers uses internally — then keeps the single best record per
 * group. "Best" = own-squad member first, then one with a photo, then the
 * longest (most complete) name.
 */
function dedupePlayersByName(
  players: SquadPlayer[],
  ownSquadIds: Set<number>,
): SquadPlayer[] {
  const hasPhoto = (p: SquadPlayer) => !!(p.photo && p.photo.trim());
  const rank = (p: SquadPlayer) =>
    (ownSquadIds.has(p.id) ? 100 : 0) + (hasPhoto(p) ? 10 : 0) + Math.min(p.name.length, 9) / 10;

  const best = new Map<string, SquadPlayer>();
  const order: string[] = [];
  for (const p of players) {
    const key = `${nameKey(p.name)}:${p.position}`;
    const current = best.get(key);
    if (!current) {
      best.set(key, p);
      order.push(key);
    } else if (rank(p) > rank(current)) {
      best.set(key, p);
    }
  }
  return order.map((k) => best.get(k)!);
}

function MotmAutocomplete({
  playerId,
  playerName,
  allPlayers,
  onChange,
  globalSearch = false,
}: {
  playerId: number | null;
  playerName: string;
  allPlayers: SquadPlayer[];
  onChange: (val: { playerId: number | null; playerName: string }) => void;
  globalSearch?: boolean;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];

  // refreshKey increments on focus so the pool re-reads localStorage
  // whenever the user opens the field (catches players added mid-session).
  const [refreshKey, setRefreshKey] = useState(0);

  const pool = useMemo(() => {
    if (!globalSearch) return allPlayers;
    const cached = getAllCachedPlayers();
    const cachedIds = new Set(cached.map((p) => p.id));
    const extra = allPlayers.filter((p) => !cachedIds.has(p.id));
    return extra.length > 0 ? [...extra, ...cached] : cached;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalSearch, allPlayers, refreshKey]);

  const selectedSquadPlayer = playerId != null ? pool.find((p) => p.id === playerId) ?? null : null;
  const displayName = selectedSquadPlayer?.name ?? playerName;
  const [query, setQuery] = useState(displayName);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setQuery(selectedSquadPlayer?.name ?? playerName);
  }, [playerId, playerName]);

  // When globalSearch is active, fetch matching players from the server DB
  // (covers players that aren't cached locally, e.g. after transfers).
  const [apiResults, setApiResults] = useState<SquadPlayer[]>([]);
  useEffect(() => {
    if (!globalSearch) return;
    const trimmed = query.trim();
    if (trimmed.length < 3) { setApiResults([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json() as { players: SquadPlayer[] };
        setApiResults(data.players ?? []);
      } catch { /* aborted or network error — silent */ }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, globalSearch]);

  const ownSquadIds = useMemo(() => new Set(allPlayers.map((p) => p.id)), [allPlayers]);

  const suggestions = useMemo(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 3) return [];
    const q = normalizeSearch(trimmed);
    const hasPhoto = (p: SquadPlayer) => !!(p.photo && p.photo.trim());
    // Own-squad players are always shown regardless of photo; global cache entries require a photo
    const local = pool.filter(
      (p) => normalizeSearch(p.name).includes(q) && (!globalSearch || ownSquadIds.has(p.id) || hasPhoto(p)),
    );
    if (!globalSearch || apiResults.length === 0) {
      return dedupePlayersByName(local, ownSquadIds).slice(0, 12);
    }
    // Merge: local first, then API-only additions (photo required for API results).
    // Dedupe by name+position so the same player from different sources/IDs appears once.
    const localIds = new Set(local.map((p) => p.id));
    const extra = apiResults.filter((p) => !localIds.has(p.id) && hasPhoto(p));
    return dedupePlayersByName([...local, ...extra], ownSquadIds).slice(0, 15);
  }, [query, open, pool, globalSearch, apiResults, ownSquadIds]);

  const handleSelect = (player: SquadPlayer) => {
    // If this player came from the API search (not in local pool), inject into the
    // in-memory cache so buildPlayerSnapshot() can resolve their photo immediately.
    if (globalSearch && !ownSquadIds.has(player.id)) {
      const inPool = pool.some((p) => p.id === player.id);
      if (!inPool) injectPlayersIntoCache([player]);
    }
    onChange({ playerId: player.id, playerName: player.name });
    setQuery(player.name);
    setOpen(false);
  };

  const handleClear = () => {
    onChange({ playerId: null, playerName: "" });
    setQuery("");
  };

  const handleBlur = () => {
    setTimeout(() => {
      setOpen(false);
      if (query.trim() && !selectedSquadPlayer) {
        onChange({ playerId: null, playerName: query.trim() });
      }
    }, 180);
  };

  const posColors: Record<string, string> = {
    GOL: "#f59e0b", DEF: "#3b82f6", MID: "#22c55e", ATA: "#ef4444",
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (!e.target.value) onChange({ playerId: null, playerName: "" });
            else if (selectedSquadPlayer) onChange({ playerId: null, playerName: e.target.value });
          }}
          onFocus={() => { refreshPlayerCache(); setRefreshKey((k) => k + 1); setOpen(true); }}
          onBlur={handleBlur}
          placeholder={t.searchPlayerPlaceholder}
          className="w-full px-3 py-2.5 pr-9 rounded-xl text-white text-sm focus:outline-none glass"
          style={{ border: "1px solid rgba(255,255,255,0.08)" }}
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/70 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <div
          className="absolute z-30 left-0 right-0 mt-1 rounded-2xl overflow-hidden shadow-2xl"
          style={{ background: "rgba(15,15,20,0.97)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)", maxHeight: 320, overflowY: "auto" }}
        >
          {suggestions.map((player) => (
            <button
              key={player.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(player)}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors text-left"
            >
              <PlayerAvatar photo={player.photo} name={player.name} size={32} />
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-semibold truncate">{player.name}</p>
                <p className="text-[10px] font-bold" style={{ color: posColors[player.positionPtBr] ?? "rgba(255,255,255,0.4)" }}>
                  {player.positionPtBr}
                </p>
              </div>
              {player.age && (
                <span className="text-white/35 text-xs tabular-nums flex-shrink-0">{player.age} {t.ageYears}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const POS_COLOR_BADGE: Record<string, string> = {
  GOL: "#f59e0b",
  DEF: "#3b82f6",
  MID: "#22c55e",
  ATA: "#ef4444",
};

function PlayerPicker({
  allPlayers,
  usedIds,
  onSelect,
  onClose,
  priorityPosition,
}: {
  allPlayers: SquadPlayer[];
  usedIds: Set<number>;
  onSelect: (player: SquadPlayer) => void;
  onClose: () => void;
  priorityPosition?: "GOL" | "DEF" | "MID" | "ATA";
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [filter, setFilter] = useState("");
  const base = allPlayers.filter(
    (p) => !usedIds.has(p.id) && (filter === "" || p.name.toLowerCase().includes(filter.toLowerCase()) || p.positionPtBr.toLowerCase().includes(filter.toLowerCase()))
  );

  const prioritized = priorityPosition && filter === "" ? base.filter((p) => p.positionPtBr === priorityPosition) : [];
  const rest = priorityPosition && filter === "" ? base.filter((p) => p.positionPtBr !== priorityPosition) : base;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const renderRow = (p: SquadPlayer) => (
    <button
      key={p.id}
      onClick={() => onSelect(p)}
      className="w-full flex items-center gap-3 px-4 py-2 hover:bg-white/05 transition-colors text-left"
    >
      <div className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: "rgba(var(--club-primary-rgb),0.06)" }}>
        {p.photo ? <img src={p.photo} alt={p.name} className="w-full h-full object-cover" /> : (
          <svg viewBox="0 0 40 40" className="w-4 h-4 text-white/20" fill="currentColor">
            <circle cx="20" cy="14" r="7" />
            <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
          </svg>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-semibold truncate">{p.name}</p>
      </div>
      <span className="text-xs font-bold px-2 py-0.5 rounded-md flex-shrink-0" style={{ background: POS_COLOR_BADGE[p.positionPtBr] ? `${POS_COLOR_BADGE[p.positionPtBr]}22` : "rgba(255,255,255,0.07)", color: POS_COLOR_BADGE[p.positionPtBr] ?? "rgba(255,255,255,0.5)" }}>
        {p.positionPtBr}
      </span>
    </button>
  );

  return (
    <div
      className="rounded-2xl overflow-hidden shadow-2xl"
      style={{ background: "rgba(12,12,18,0.98)", border: "1px solid rgba(255,255,255,0.12)", backdropFilter: "blur(24px)" }}
    >
      <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
        <p className="text-white/70 text-sm font-semibold">{t.playerPickerTitle}</p>
        <button onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="px-4 py-2.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <input
          type="text"
          autoFocus
          placeholder={t.playerSearchPlaceholder}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full px-3 py-1.5 rounded-xl text-white text-sm focus:outline-none glass"
          style={{ border: "1px solid rgba(255,255,255,0.08)" }}
        />
      </div>
      <div className="overflow-y-auto" style={{ maxHeight: 240 }}>
        {base.length === 0 ? (
          <p className="text-white/25 text-xs text-center py-6">{t.noPlayersAvailable}</p>
        ) : (
          <>
            {prioritized.length > 0 && (
              <>
                <div className="px-4 py-1.5 flex items-center gap-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color: POS_COLOR_BADGE[priorityPosition!] ?? "rgba(255,255,255,0.3)" }}>{priorityPosition}</span>
                  <div className="flex-1 h-px" style={{ background: `${POS_COLOR_BADGE[priorityPosition!] ?? "rgba(255,255,255,0.08)"}33` }} />
                </div>
                {prioritized.map(renderRow)}
                {rest.length > 0 && (
                  <div className="px-4 py-1.5 flex items-center gap-2" style={{ borderTop: "1px solid rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                    <span className="text-[9px] font-bold tracking-widest uppercase text-white/20">—</span>
                  </div>
                )}
              </>
            )}
            {rest.map(renderRow)}
          </>
        )}
      </div>
    </div>
  );
}

function SearchablePlayerSelect({
  allUnused,
  allParticipants,
  selectedId,
  onChange,
}: {
  allUnused: SquadPlayer[];
  allParticipants: SquadPlayer[];
  selectedId?: number;
  onChange: (id: number | undefined) => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dropdownRect, setDropdownRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedPlayer = selectedId != null
    ? (allUnused.find((p) => p.id === selectedId) ?? allParticipants.find((p) => p.id === selectedId))
    : null;

  const filtered = query.trim() === ""
    ? allUnused
    : allUnused.filter((p) =>
        p.name.toLowerCase().includes(query.toLowerCase()) || p.positionPtBr.toLowerCase().includes(query.toLowerCase())
      );

  const updateRect = useCallback(() => {
    if (containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      setDropdownRect({ top: r.bottom + 4, left: r.left, width: r.width });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current && !containerRef.current.contains(e.target as Node) &&
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node)
      ) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("scroll", updateRect, true);
    window.addEventListener("resize", updateRect);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("scroll", updateRect, true);
      window.removeEventListener("resize", updateRect);
    };
  }, [open, updateRect]);

  useEffect(() => {
    if (open) { updateRect(); setQuery(""); setTimeout(() => inputRef.current?.focus(), 30); }
  }, [open, updateRect]);

  if (selectedPlayer && !open) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-xl glass" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
          {selectedPlayer.photo ? (
            <img src={selectedPlayer.photo} alt="" className="w-5 h-5 rounded-full object-cover flex-shrink-0" />
          ) : (
            <div className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}>
              <svg viewBox="0 0 40 40" className="w-3 h-3 text-white/20" fill="currentColor"><circle cx="20" cy="14" r="7"/><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z"/></svg>
            </div>
          )}
          <span className="text-white/90 text-sm font-semibold truncate flex-1">{selectedPlayer.name}</span>
          <span className="text-xs font-bold px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)" }}>{selectedPlayer.positionPtBr}</span>
        </div>
        <button
          type="button"
          onClick={() => { onChange(undefined); }}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/08 transition-colors flex-shrink-0"
          title={t.removeTitle}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/08 transition-colors flex-shrink-0"
          title={t.swapTitle}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
          </svg>
        </button>
      </div>
    );
  }

  const dropdownPortal = open && dropdownRect
    ? createPortal(
        <div
          ref={dropdownRef}
          style={{
            position: "fixed",
            top: dropdownRect.top,
            left: dropdownRect.left,
            width: dropdownRect.width,
            zIndex: 9999,
            borderRadius: "0.75rem",
            overflow: "hidden",
            boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
            background: "rgba(12,12,18,0.98)",
            border: "1px solid rgba(255,255,255,0.12)",
            backdropFilter: "blur(24px)",
          }}
        >
          <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
            {query.trim() === "" ? (
              <p className="text-white/25 text-xs text-center py-5">{t.playerSearchPlaceholder}</p>
            ) : filtered.length === 0 ? (
              <p className="text-white/25 text-xs text-center py-5">{t.noPlayersAvailable}</p>
            ) : (
              filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { onChange(p.id); setOpen(false); setQuery(""); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/[0.06] transition-colors text-left"
                >
                  <div className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: "rgba(var(--club-primary-rgb),0.06)" }}>
                    {p.photo ? <img src={p.photo} alt={p.name} className="w-full h-full object-cover" /> : (
                      <svg viewBox="0 0 40 40" className="w-4 h-4 text-white/20" fill="currentColor"><circle cx="20" cy="14" r="7"/><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z"/></svg>
                    )}
                  </div>
                  <span className="flex-1 text-white text-sm font-semibold truncate">{p.name}</span>
                  <span className="text-xs font-bold px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.45)" }}>
                    {p.positionPtBr}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl glass" style={{ border: "1px solid rgba(var(--club-primary-rgb),0.35)" }}>
        <svg className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "rgba(255,255,255,0.25)" }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={t.playerSearchPlaceholder}
          className="flex-1 bg-transparent text-white/90 text-sm placeholder-white/25 focus:outline-none"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} className="text-white/30 hover:text-white/60">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      {dropdownPortal}
    </div>
  );
}

function PlayerLineupRow({
  player,
  stats,
  isSub,
  allParticipants,
  allUnused,
  subBenchPlayers,
  assistCount,
  onUpdate,
  onRemove,
  onSubPlayerAdded,
  nextPlayerName,
  onNextPlayer,
  scanQueuePos,
  externalScannerOpen,
  onExternalScannerHandled,
}: {
  player: SquadPlayer;
  stats: PlayerMatchStats;
  isSub: boolean;
  allParticipants: SquadPlayer[];
  allUnused: SquadPlayer[];
  subBenchPlayers?: SquadPlayer[];
  assistCount: number;
  onUpdate: (patch: Partial<PlayerMatchStats>) => void;
  onRemove: () => void;
  onSubPlayerAdded?: (playerId: number) => void;
  nextPlayerName?: string;
  onNextPlayer?: () => void;
  scanQueuePos?: { current: number; total: number };
  externalScannerOpen?: boolean;
  onExternalScannerHandled?: () => void;
}) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const [expanded, setExpanded] = useState(false);
  const [showStatsHelp, setShowStatsHelp] = useState(false);
  const [showRegistroCompleto, setShowRegistroCompleto] = useState(false);
  const [autoScanOnOpen, setAutoScanOnOpen] = useState(false);
  const [showTeamScanner, setShowTeamScanner] = useState(false);
  // PES career: the quick stats are PES's own fields.
  const rowIsPes = useIsPes();
  const pesL = (k: keyof PlayerMatchStats) => {
    const f = PES_FIELDS.find((x) => x.key === k);
    return f ? pesLabel(f, lang) : String(k);
  };

  useEffect(() => {
    if (externalScannerOpen) {
      setAutoScanOnOpen(true);
      setShowRegistroCompleto(true);
      onExternalScannerHandled?.();
    }
  }, [externalScannerOpen, onExternalScannerHandled]);
  const isGK = player.positionPtBr === "GOL";
  const rc = getRatingColor(stats.rating ?? 7);
  const safeGoals = stats.goals ?? [];

  const addGoal = () => {
    onUpdate({ goals: [...safeGoals, { id: generateGoalId(), minute: 0 }] });
  };
  const updateGoal = (idx: number, g: GoalEntry) => {
    onUpdate({ goals: safeGoals.map((gp, i) => (i === idx ? g : gp)) });
  };
  const removeGoal = (idx: number) => {
    onUpdate({ goals: safeGoals.filter((_, i) => i !== idx) });
  };

  const handleSubToggle = (on: boolean) => {
    if (!on) onUpdate({ substituted: false, substitutedAtMinute: undefined, substitutedInPlayerId: undefined });
    else onUpdate({ substituted: true });
  };

  return (
    <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.07)", background: "rgba(255,255,255,0.02)" }}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex-1 flex items-center gap-2.5 text-left min-w-0"
        >
          <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: "rgba(var(--club-primary-rgb),0.07)" }}>
            {player.photo ? (
              <img src={player.photo} alt={player.name} className="w-full h-full object-cover" />
            ) : (
              <svg viewBox="0 0 40 40" className="w-4 h-4 text-white/20" fill="currentColor">
                <circle cx="20" cy="14" r="7" />
                <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
              </svg>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm leading-tight truncate">{player.name}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="text-xs font-bold" style={{ color: rc.color }}>{(stats.rating ?? 7).toFixed(1)}</span>
              <span className="text-white/30 text-xs">{player.positionPtBr}</span>
              {isSub && <span className="text-xs" style={{ color: "#2dd4bf" }}>{t.subBadge}</span>}
              {safeGoals.length > 0 && <span className="text-xs text-white/60">⚽ {safeGoals.length}</span>}
              {assistCount > 0 && <span className="text-xs" style={{ color: "#60a5fa" }}>👟 {assistCount > 1 ? assistCount : ""}</span>}
              {stats.ownGoal && <span className="text-xs" style={{ color: "#f87171" }}>GC</span>}
              {stats.yellowCard && !stats.yellowCard2 && <span className="text-xs">🟨</span>}
              {stats.yellowCard2 && <span className="text-xs">🟨🟨</span>}
              {stats.redCard && !stats.yellowCard2 && <span className="text-xs">🟥</span>}
              {stats.substituted && <span className="text-xs text-white/40">🔄</span>}
              {stats.injured && <span className="text-xs text-white/40">🚑</span>}
            </div>
          </div>
          <svg
            className="w-4 h-4 text-white/25 flex-shrink-0 transition-transform duration-200"
            style={{ transform: expanded ? "rotate(180deg)" : "rotate(0)" }}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => { addGoal(); setExpanded(true); }}
          title={t.addGoal}
          aria-label={t.addGoal}
          className="h-7 px-2 rounded-lg flex items-center gap-0.5 justify-center transition-colors flex-shrink-0 text-xs font-bold"
          style={{ background: "rgba(var(--club-primary-rgb),0.12)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.25)" }}
        >
          ⚽<span className="leading-none">+</span>
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white/25 hover:text-red-400 hover:bg-red-400/10 transition-colors flex-shrink-0 text-lg leading-none"
        >
          ×
        </button>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-4 pt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <RatingBar value={stats.rating} onChange={(v) => onUpdate({ rating: v })} />

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.goalsSection}</span>
              <button
                type="button"
                onClick={addGoal}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
                style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)" }}
              >
                {t.addGoal}
              </button>
            </div>
            {safeGoals.length === 0 ? (
              <p className="text-white/20 text-xs text-center py-1">{t.noGoals}</p>
            ) : (
              <div className="space-y-2">
                {safeGoals.map((g, i) => (
                  <GoalEditor
                    key={g.id}
                    goal={g}
                    playerIndex={i}
                    allParticipants={allParticipants}
                    currentPlayerId={player.id}
                    onChange={(gp) => updateGoal(i, gp)}
                    onRemove={() => removeGoal(i)}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-white/50 text-xs font-medium uppercase tracking-wider">{t.statsSection}</span>
              {!isGK && (
                <button
                  type="button"
                  onClick={() => setShowStatsHelp((v) => !v)}
                  className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors flex-shrink-0"
                  style={{
                    background: showStatsHelp ? "rgba(var(--club-primary-rgb),0.25)" : "rgba(255,255,255,0.10)",
                    color: showStatsHelp ? "var(--club-primary)" : "rgba(255,255,255,0.45)",
                    border: showStatsHelp ? "1px solid rgba(var(--club-primary-rgb),0.4)" : "1px solid rgba(255,255,255,0.12)",
                  }}
                  title={t.statsHelpTitle}
                >
                  i
                </button>
              )}
            </div>
            {!isGK && showStatsHelp && (
              <div
                className="rounded-xl px-3 py-2.5 mb-2 space-y-1"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                <p className="text-white/60 text-[10px] font-semibold uppercase tracking-wider mb-1.5">{t.statsHelpTitle}</p>
                {[t.statsHelpShots, t.statsHelpPasses, t.statsHelpDribbles, t.statsHelpRecLoss].map((line) => (
                  <p key={line} className="text-white/45 text-[11px] leading-snug">{line}</p>
                ))}
              </div>
            )}
            <div className="space-y-0">
              {[
                ...(!isGK && rowIsPes ? [
                  {
                    label: pesL("shots"), icon: "⚽",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.shots} onChange={(v) => onUpdate({ shots: v })} placeholder={t.totalPH} className="w-14 text-right" />
                        <span className="text-white/20 text-xs">|</span>
                        <NumericInput emptyAsZero value={stats.shotsOnTarget} onChange={(v) => onUpdate({ shotsOnTarget: v })} placeholder={pesL("shotsOnTarget")} className="w-16 text-right" />
                      </div>
                    ),
                  },
                  {
                    label: pesL("passes"), icon: "🎯",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.passes} onChange={(v) => onUpdate({ passes: v })} placeholder={t.totalPH} className="w-14 text-right" />
                        <NumericInput emptyAsZero value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v != null ? Math.min(100, v) : undefined })} max={100} placeholder="%" className="w-12 text-right" />
                        <span className="text-white/30 text-xs">%</span>
                      </div>
                    ),
                  },
                  { label: pesL("touches"), icon: "👟", node: <NumericInput emptyAsZero value={stats.touches} onChange={(v) => onUpdate({ touches: v })} placeholder="—" className="w-16 text-right" /> },
                  {
                    label: pesL("tackles"), icon: "🛡️",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.tackles} onChange={(v) => onUpdate({ tackles: v })} placeholder={t.totalPH} className="w-14 text-right" />
                        <span className="text-white/20 text-xs">|</span>
                        <NumericInput emptyAsZero value={stats.tacklesWon} onChange={(v) => onUpdate({ tacklesWon: v })} placeholder={pesL("tacklesWon")} className="w-16 text-right" />
                      </div>
                    ),
                  },
                ] : []),
                ...(isGK && rowIsPes ? [
                  { label: pesL("saves"), icon: "🧤", node: <NumericInput emptyAsZero value={stats.saves} onChange={(v) => onUpdate({ saves: v })} placeholder={t.totalPH} className="w-16 text-right" /> },
                  { label: pesL("shotsFaced"), icon: "🥅", node: <NumericInput emptyAsZero value={stats.shotsFaced} onChange={(v) => onUpdate({ shotsFaced: v })} placeholder="—" className="w-16 text-right" /> },
                ] : []),
                ...(!isGK && !rowIsPes ? [
                  {
                    label: t.statShots, icon: "⚽",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.shots} onChange={(v) => onUpdate({ shots: v })} placeholder={t.totalPH} className="w-14 text-right" />
                        <NumericInput emptyAsZero value={stats.shotsOnTargetPct} onChange={(v) => onUpdate({ shotsOnTargetPct: v != null ? Math.min(100, v) : undefined })} max={100} placeholder="%" className="w-12 text-right" />
                        <span className="text-white/30 text-xs">%</span>
                      </div>
                    ),
                  },
                  {
                    label: t.statPasses, icon: "🎯",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.passes} onChange={(v) => onUpdate({ passes: v })} placeholder={t.totalPH} className="w-14 text-right" />
                        <NumericInput emptyAsZero value={stats.passAccuracy} onChange={(v) => onUpdate({ passAccuracy: v != null ? Math.min(100, v) : undefined })} max={100} placeholder="%" className="w-12 text-right" />
                        <span className="text-white/30 text-xs">%</span>
                        <NumericInput emptyAsZero value={stats.keyPasses} onChange={(v) => onUpdate({ keyPasses: v })} placeholder={t.keyPassPH} className="w-14 text-right" />
                      </div>
                    ),
                  },
                  {
                    label: t.statDribbles, icon: "🔄",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.dribbles} onChange={(v) => onUpdate({ dribbles: v })} placeholder={t.dribblesPH} className="w-16 text-right" />
                        <NumericInput emptyAsZero value={stats.dribblesShortPct} onChange={(v) => onUpdate({ dribblesShortPct: v != null ? Math.min(100, v) : undefined })} max={100} placeholder="%" className="w-12 text-right" />
                        <span className="text-white/30 text-xs">%</span>
                      </div>
                    ),
                  },
                  {
                    label: t.statRecLoss, icon: "🛡️",
                    node: (
                      <div className="flex items-center gap-1">
                        <NumericInput emptyAsZero value={stats.ballRecoveries} onChange={(v) => onUpdate({ ballRecoveries: v })} placeholder={t.recoveryPH} className="w-14 text-right" />
                        <span className="text-white/20 text-xs">|</span>
                        <NumericInput emptyAsZero value={stats.ballLosses} onChange={(v) => onUpdate({ ballLosses: v })} placeholder={t.ballLostPH} className="w-14 text-right" />
                      </div>
                    ),
                  },
                ] : []),
                ...(isGK && !rowIsPes ? [
                  { label: t.statSaves, icon: "🧤", node: <NumericInput emptyAsZero value={stats.accurateSaves} onChange={(v) => onUpdate({ accurateSaves: v })} placeholder={t.totalPH} className="w-16 text-right" /> },
                  { label: t.statPenSaved, icon: "🥅", node: <NumericInput emptyAsZero value={stats.penaltiesSaved} onChange={(v) => onUpdate({ penaltiesSaved: v })} placeholder="—" className="w-16 text-right" /> },
                ] : []),
              ].map(({ label, icon, node }) => (
                <div key={label} className="flex items-center gap-3 py-2 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
                  <span className="text-base w-6 text-center flex-shrink-0">{icon}</span>
                  <span className="text-white/55 text-xs flex-shrink-0 w-24">{label}</span>
                  <div className="flex-1 flex items-center justify-end">{node}</div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowRegistroCompleto(true)}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all"
            style={{
              background: "rgba(var(--club-primary-rgb),0.07)",
              border: "1px solid rgba(var(--club-primary-rgb),0.15)",
              color: "var(--club-primary)",
            }}
          >
            <span className="flex items-center gap-2 text-xs font-semibold">
              <span>📋</span>
              <span>{t.fullStatsBtn}</span>
            </span>
            <span className="text-[10px] opacity-50">{t.fullStatsBtnHint}</span>
          </button>

          <div>
            <span className="text-white/50 text-xs font-medium uppercase tracking-wider block mb-2">{t.eventsSection}</span>
            <div className="space-y-2">
              <div className="glass rounded-xl p-3 space-y-2">
                <Toggle checked={stats.ownGoal} onChange={(v) => onUpdate({ ownGoal: v, ownGoalMinute: v ? stats.ownGoalMinute : undefined })} label={t.ownGoalLabel} />
                {stats.ownGoal && (
                  <div className="flex items-center gap-2 pl-11">
                    <span className="text-white/40 text-xs">{t.minuteLabel}</span>
                    <NumericInput value={stats.ownGoalMinute} onChange={(v) => onUpdate({ ownGoalMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                  </div>
                )}
              </div>
              <div className="glass rounded-xl p-3 space-y-2">
                <Toggle checked={stats.missedPenalty} onChange={(v) => onUpdate({ missedPenalty: v, missedPenaltyMinute: v ? stats.missedPenaltyMinute : undefined })} label={t.missedPenaltyLabel} />
                {stats.missedPenalty && (
                  <div className="flex items-center gap-2 pl-11">
                    <span className="text-white/40 text-xs">{t.minuteLabel}</span>
                    <NumericInput value={stats.missedPenaltyMinute} onChange={(v) => onUpdate({ missedPenaltyMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                  </div>
                )}
              </div>
              <div className="glass rounded-xl p-3 space-y-2">
                <Toggle
                  checked={stats.yellowCard ?? false}
                  onChange={(v) => {
                    if (!v) {
                      onUpdate({
                        yellowCard: false,
                        yellowCardMinute: undefined,
                        yellowCard2: false,
                        yellowCard2Minute: undefined,
                        ...(stats.yellowCard2 ? { redCard: false } : {}),
                      });
                    } else {
                      onUpdate({ yellowCard: true });
                    }
                  }}
                  label={t.yellowCardLabel}
                />
                {stats.yellowCard && (
                  <div className="pl-11 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-white/40 text-xs w-20 flex-shrink-0">{t.yellowCard1Label}</span>
                      <NumericInput value={stats.yellowCardMinute} onChange={(v) => onUpdate({ yellowCardMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                    </div>
                    <Toggle
                      checked={stats.yellowCard2 ?? false}
                      onChange={(v) => {
                        if (v) onUpdate({ yellowCard2: true, redCard: true });
                        else onUpdate({ yellowCard2: false, yellowCard2Minute: undefined, redCard: false });
                      }}
                      label={t.yellowCard2Label}
                    />
                    {stats.yellowCard2 && (
                      <div className="flex items-center gap-2">
                        <span className="text-white/40 text-xs w-20 flex-shrink-0">{t.yellowCard2Minute}:</span>
                        <NumericInput value={stats.yellowCard2Minute} onChange={(v) => onUpdate({ yellowCard2Minute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="glass rounded-xl p-3 space-y-2">
                {stats.yellowCard2 ? (
                  <div className="flex items-center gap-3">
                    <div style={{
                      width: 36, height: 20, borderRadius: 10, flexShrink: 0,
                      background: "rgba(239,68,68,0.35)", border: "1px solid rgba(239,68,68,0.5)",
                      display: "flex", alignItems: "center", padding: "2px",
                    }}>
                      <div style={{ width: 16, height: 16, borderRadius: 8, background: "#ef4444", marginLeft: "auto" }} />
                    </div>
                    <span className="text-white/55 text-sm flex-1">{t.redCardLabel}</span>
                    <span className="text-xs text-white/30 italic">
                      {t.yellowCard2Minute}{stats.yellowCard2Minute ? ` — ${stats.yellowCard2Minute}'` : ""}
                    </span>
                  </div>
                ) : (
                  <>
                    <Toggle
                      checked={stats.redCard ?? false}
                      onChange={(v) => onUpdate({ redCard: v, redCardMinute: v ? stats.redCardMinute : undefined })}
                      label={t.redCardLabel}
                    />
                    {stats.redCard && (
                      <div className="flex items-center gap-2 pl-11">
                        <span className="text-white/40 text-xs">{t.minuteLabel}</span>
                        <NumericInput value={stats.redCardMinute} onChange={(v) => onUpdate({ redCardMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="glass rounded-xl p-3 space-y-2">
                <Toggle checked={stats.injured} onChange={(v) => onUpdate({ injured: v, injuryMinute: v ? stats.injuryMinute : undefined })} label={t.injuredLabel} />
                {stats.injured && (
                  <div className="flex items-center gap-2 pl-11">
                    <span className="text-white/40 text-xs">{t.minuteLabel}</span>
                    <NumericInput value={stats.injuryMinute} onChange={(v) => onUpdate({ injuryMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                  </div>
                )}
              </div>
              {!isSub && (
                <div className="glass rounded-xl p-3 space-y-2">
                  <Toggle checked={stats.substituted} onChange={handleSubToggle} label={t.substitutedLabel} />
                  {stats.substituted && (
                    <div className="space-y-2 pl-11">
                      <div className="flex items-center gap-2">
                        <span className="text-white/40 text-xs">{t.minuteLabel}</span>
                        <NumericInput value={stats.substitutedAtMinute} onChange={(v) => onUpdate({ substitutedAtMinute: v })} min={1} max={120} placeholder={t.minutePH} className="w-16" />
                      </div>
                      <div>
                        <span className="text-white/40 text-xs block mb-1">{t.subInLabel}</span>
                        <SearchablePlayerSelect
                          allUnused={subBenchPlayers ?? allUnused}
                          allParticipants={allParticipants}
                          selectedId={stats.substitutedInPlayerId}
                          onChange={(newId) => {
                            onUpdate({ substitutedInPlayerId: newId });
                            if (newId) onSubPlayerAdded?.(newId);
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showRegistroCompleto && (
        <RegistroCompletoDrawer
          playerName={player.name}
          isGK={isGK}
          stats={stats}
          onUpdate={onUpdate}
          onClose={() => { setShowRegistroCompleto(false); setAutoScanOnOpen(false); }}
          onNextPlayer={onNextPlayer}
          nextPlayerName={nextPlayerName}
          autoOpenScanner={autoScanOnOpen}
          scanQueuePos={scanQueuePos}
        />
      )}
    </div>
  );
}

export function RegistrarPartidaModal({
  careerId,
  seasonId,
  season,
  clubName,
  clubLogoUrl,
  allPlayers,
  globalPlayers,
  onMatchAdded,
  onMatchUpdated,
  onClose,
  competitions,
  editMatch, draftScope = "",
}: Props) {
  const [lang] = useLang();
  const t = PARTIDAS[lang];
  const isEditMode = editMatch != null;
  // The starters of the match being edited — rebuilt from the players' own
  // stats if a previous save wiped the list. See `recoverStarterIds`.
  const editStarters = useMemo(() => (editMatch ? recoverStarterIds(editMatch) : []), [editMatch]);
  const [saving, setSaving] = useState(false);
  const [pickerMode, setPickerMode] = useState<"starter" | "sub" | null>(null);
  const editFormation = editMatch?.formation && isFormationKey(editMatch.formation)
    ? editMatch.formation
    : undefined;
  // Trained-position overrides for the current career (Smith MID→DEF etc.).
  // Captured once when the modal mounts so the snapshot saved in the match
  // reflects the player's *trained* position at the moment of registration.
  const [overrides] = useState(() => getAllPlayerOverrides(careerId));
  const playersWithOverrides = useMemo(
    () => applyOverridesToPlayers(allPlayers, overrides),
    [allPlayers, overrides],
  );
  // Default to "campinho" (tactic board) so users land directly on the visual
  // lineup screen with the saved XI auto-filled (issue #2).
  const [lineupMode, setLineupMode] = useState<"lista" | "campinho">("campinho");
  // A PES match registered from the capture, with no formation of its own:
  // the eleven exactly as the game plan screen drew it, saved once as a
  // custom formation. Computed before the custom list so it shows in it.
  const [pesShape] = useState(() => {
    syncCustomFormations(careerId);
    // A draft's formation is only the server's stand-in for the game plan.
    return isEditMode && editMatch && (!editMatch.formation || editMatch.isDraft)
      ? pesFormationFor(careerId, editMatch.pesLineups, allPlayers) : null;
  });
  const [customFormations, setCustomFormations] = useState<CustomFormation[]>(
    () => syncCustomFormations(careerId)
  );
  const [showFormationEditor, setShowFormationEditor] = useState(false);
  const [pitchFormation, setPitchFormation] = useState<FormationKey>(() => {
    syncCustomFormations(careerId);
    if (pesShape) return pesShape.formation;
    if (editFormation) return editFormation;
    // Editing a match that has no formation of its own — one registered from the
    // capture — uses the club's, and NEVER an unrelated saved draft of a new
    // match, which is what this fell through to before.
    if (isEditMode) {
      const club = getFormation(careerId);
      return club && isFormationKey(club) ? club : DEFAULT_FORMATION;
    }
    const saved = loadSavedDraft(careerId, seasonId, draftScope);
    const savedFormation = saved?.formation;
    if (savedFormation && isFormationKey(savedFormation)) return savedFormation;
    const clubFormation = getFormation(careerId);
    return clubFormation && isFormationKey(clubFormation) ? clubFormation : DEFAULT_FORMATION;
  });
  const [pitchSlots, setPitchSlots] = useState<(number | null)[]>(() => {
    // Every edit takes this branch — not only a match that has a formation. A
    // captured match has none, the pitch used to open EMPTY, and saving wrote
    // that emptiness back over the starters.
    if (isEditMode && editMatch) {
      if (pesShape) return [...pesShape.starterIds];
      const ids = editStarters;
      if (realStarterIds(ids).length === 0) return Array(11).fill(null);
      if (ids.some((id) => id === 0) || ids.length === 11) {
        return ids.map((id) => (id === 0 ? null : id));
      }
      const formation = editFormation ?? (() => {
        const club = getFormation(careerId);
        return club && isFormationKey(club) ? club : DEFAULT_FORMATION;
      })();
      const overridden = applyOverridesToPlayers(allPlayers, overrides);
      const starters = ids
        .map((id) => overridden.find((p) => p.id === id))
        .filter(Boolean) as SquadPlayer[];
      const ordered = pickBestEleven(starters, formation);
      const slots: (number | null)[] = Array(11).fill(null);
      ordered.forEach((id, i) => { slots[i] = id; });
      return slots;
    }
    // Restore pitch from saved draft when user resumes editing
    const saved = loadSavedDraft(careerId, seasonId, draftScope);
    if (saved && saved.starterIds && saved.starterIds.length > 0) {
      const ids = saved.starterIds;
      // The draft persists starterIds in pitch-slot order. Place them directly
      // so the user's manual arrangement is preserved exactly — only fall back
      // to pickBestEleven when the saved data is an incomplete/legacy list.
      if (ids.some((id) => id === 0) || ids.length === 11) {
        return ids.map((id) => (id === 0 ? null : id));
      }
      const savedFormation = saved.formation;
      const formation = (savedFormation && isFormationKey(savedFormation) ? savedFormation : null)
        ?? getFormation(careerId)
        ?? DEFAULT_FORMATION;
      const overridden = applyOverridesToPlayers(allPlayers, overrides);
      const starters = ids
        .map((id) => overridden.find((p) => p.id === id))
        .filter(Boolean) as SquadPlayer[];
      const ordered = pickBestEleven(starters, formation);
      const slots: (number | null)[] = Array(11).fill(null);
      ordered.forEach((id, i) => { slots[i] = id; });
      return slots;
    }
    // New match: start empty so the user fills manually or uses Auto Fill
    return Array(11).fill(null);
  });
  const [pitchSelectedId, setPitchSelectedId] = useState<number | null>(null);
  const [pitchPendingSlot, setPitchPendingSlot] = useState<number | null>(null);
  const [pitchSwapMode, setPitchSwapMode] = useState(false);
  const [pitchEjected, setPitchEjected] = useState<Set<number>>(new Set());
  const [swapChoicePending, setSwapChoicePending] = useState<{ pitchPlayerId: number; benchPlayerId: number } | null>(null);
  const [swapSubMinuteEntry, setSwapSubMinuteEntry] = useState<number | undefined>(undefined);
  const [swapSubAskMinute, setSwapSubAskMinute] = useState(false);
  const [sectorMap, setSectorMap] = useState<Record<number, "GOL" | "DEF" | "MID" | "ATA">>({});
  const [showTeamScanner, setShowTeamScanner] = useState(false);
  const [teamStatsMode, setTeamStatsMode] = useState<"simples" | "completo">("simples");
  const [scannerTriggerPlayerId, setScannerTriggerPlayerId] = useState<number | null>(null);
  const [showBatchScanner, setShowBatchScanner] = useState(false);
  // The site's screenshot scanners read EA FC screens. In a PES career they
  // are not offered: PES screens are read by the desktop capture app.
  const isPes = useIsPes();
  // Refs so the unmount cleanup always sees the latest draft/formation values
  // even if a state update is still in-flight when the modal closes.
  const latestDraftRef = useRef<MatchDraft | null>(null);
  const latestFormationRef = useRef<FormationKey | null>(null);
  const matchSavedRef = useRef(false);

  const getPlayerSector = useCallback((playerId: number): "GOL" | "DEF" | "MID" | "ATA" => {
    if (sectorMap[playerId]) return sectorMap[playerId];
    // Use overridden positions so trained players (e.g. Smith MID→DEF) land
    // in the trained sector instead of their original one.
    const player = playersWithOverrides.find((p) => p.id === playerId);
    const pos = player?.positionPtBr;
    if (pos === "GOL" || pos === "DEF" || pos === "MID" || pos === "ATA") return pos;
    return "MID";
  }, [sectorMap, playersWithOverrides]);

  const initial = useMemo(() => buildInitialDraft(seasonId, draftScope), [seasonId, draftScope]);

  const [draft, setDraft] = useState<MatchDraft>(() => {
    if (editMatch) {
      return {
        opponent: editMatch.opponent,
        opponentLogoUrl: editMatch.opponentLogoUrl ?? null,
        date: editMatch.date ?? initial.date,
        location: editMatch.location ?? "casa",
        tournament: editMatch.tournament ?? initial.tournament,
        stage: editMatch.stage ?? initial.stage,
        legType: editMatch.legType ?? 'single',
        tieId: editMatch.tieId ?? null,
        firstLegInfo: null,
        myScore: editMatch.myScore,
        opponentScore: editMatch.opponentScore,
        tablePosition: editMatch.tablePositionBefore != null ? String(editMatch.tablePositionBefore) : "",
        // The game plan's eleven when the draft's own list came up short.
        starterIds: pesShape ? [...pesShape.starterIds] : editStarters,
        subIds: pesShape ? editMatch.subIds.filter((id) => !pesShape.starterIds.includes(id)) : editMatch.subIds,
        playerStats: editMatch.playerStats,
        motmPlayerId: editMatch.motmPlayerId ?? null,
        motmPlayerName: editMatch.motmPlayerName ?? (editMatch.motmPlayerId != null ? allPlayers.find((p) => p.id === editMatch.motmPlayerId)?.name ?? "" : ""),
        opponentGoals: editMatch.opponentGoals ?? [],
        myShots: editMatch.matchStats?.myShots ?? 0,
        opponentShots: editMatch.matchStats?.opponentShots ?? 0,
        possessionPct: editMatch.matchStats?.possessionPct ?? 50,
        penaltyGoals: editMatch.matchStats?.penaltyGoals ?? 0,
        myShotsOnTarget: editMatch.matchStats?.myShotsOnTarget,
        opponentShotsOnTarget: editMatch.matchStats?.opponentShotsOnTarget,
        myPassAttempts: editMatch.matchStats?.myPassAttempts,
        opponentPassAttempts: editMatch.matchStats?.opponentPassAttempts,
        myPassAccuracy: editMatch.matchStats?.myPassAccuracy,
        opponentPassAccuracy: editMatch.matchStats?.opponentPassAccuracy,
        myDuels: editMatch.matchStats?.myDuels,
        opponentDuels: editMatch.matchStats?.opponentDuels,
        myCorners: editMatch.matchStats?.myCorners,
        opponentCorners: editMatch.matchStats?.opponentCorners,
        myFouls: editMatch.matchStats?.myFouls,
        opponentFouls: editMatch.matchStats?.opponentFouls,
        myOffsides: editMatch.matchStats?.myOffsides,
        opponentOffsides: editMatch.matchStats?.opponentOffsides,
        observations: editMatch.observations ?? "",
        hasExtraTime: editMatch.hasExtraTime ?? false,
        penaltyShootout: editMatch.penaltyShootout ?? null,
      };
    }
    const saved = loadSavedDraft(careerId, seasonId, draftScope);
    if (saved) return {
      ...saved,
      legType: (saved as MatchDraft).legType ?? ('single' as const),
      tieId: (saved as MatchDraft).tieId ?? null,
      firstLegInfo: (saved as MatchDraft).firstLegInfo ?? null,
    };
    return {
      opponent: "",
      opponentLogoUrl: null,
      date: initial.date,
      location: "casa",
      tournament: initial.tournament,
      stage: initial.stage,
      legType: initial.legType,
      tieId: initial.tieId,
      firstLegInfo: initial.firstLegInfo,
      myScore: 0,
      opponentScore: 0,
      tablePosition: "",
      starterIds: [],
      subIds: [],
      playerStats: {},
      motmPlayerId: null,
      motmPlayerName: "",
      opponentGoals: [],
      myShots: 0,
      opponentShots: 0,
      possessionPct: 50,
      penaltyGoals: 0,
      observations: "",
      hasExtraTime: false,
      penaltyShootout: null,
    };
  });

  // Score row and stats card must agree on which club sits on the left.
  const statsHome = draft.location !== "fora";

  // Pre-fetch the opponent squad as soon as their name is set, so players
  // are available in goal-scorer / MOTM autocomplete without the user having
  // to open the team page first.
  useEffect(() => {
    const name = draft.opponent.trim();
    if (!name) return;
    let teamId = 0;
    const cached = getCachedClubList();
    if (cached && cached.length > 0) {
      const found = cached.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (found && found.id > 0) teamId = found.id;
    }
    if (!teamId) {
      const results = searchStaticClubs(name);
      const exact = results.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (exact && exact.id > 0) teamId = exact.id;
    }
    if (teamId > 0) {
      void prefetchLeagueSquadsInBackground([{ id: teamId, name }]);
    }
  }, [draft.opponent]); // eslint-disable-line react-hooks/exhaustive-deps

  const SCAN_SECTOR_ORDER: Record<string, number> = { ATA: 0, MID: 1, DEF: 2, GOL: 3 };
  const orderedForScan = useMemo(() => {
    const starterSet = new Set(draft.starterIds);
    return [...draft.starterIds, ...draft.subIds].sort((a, b) => {
      const sA = SCAN_SECTOR_ORDER[getPlayerSector(a)] ?? 1;
      const sB = SCAN_SECTOR_ORDER[getPlayerSector(b)] ?? 1;
      if (sA !== sB) return sA - sB;
      // Within same sector: starters before subs
      return (starterSet.has(a) ? 0 : 1) - (starterSet.has(b) ? 0 : 1);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.starterIds, draft.subIds, getPlayerSector]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevPR = document.body.style.paddingRight;
    const sw = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (sw > 0) document.body.style.paddingRight = `${sw}px`;
    return () => {
      document.body.style.overflow = prev;
      document.body.style.paddingRight = prevPR;
    };
  }, []);

  useEffect(() => {
    if (isEditMode) return;
    latestDraftRef.current = draft;
    latestFormationRef.current = pitchFormation;
    const payload = JSON.stringify({ ...draft, formation: pitchFormation });
    try { localStorage.setItem(draftKey(careerId, seasonId, draftScope), payload); } catch { /* noop */ }
    const timer = setTimeout(() => {
      if (!draftScope) void saveDraftToServer(seasonId, JSON.parse(payload));
    }, 600);
    return () => clearTimeout(timer);
  }, [draft, pitchFormation, isEditMode, careerId, seasonId]);

  // Safety net: flush the very latest draft to localStorage on unmount.
  // Covers the edge case where a state update (e.g. from the last slider move)
  // was still in-flight when the modal closed, so the regular save effect
  // above may not have run for the final value.
  useEffect(() => {
    if (isEditMode) return;
    return () => {
      if (matchSavedRef.current) return; // match was submitted — draft already cleared
      const d = latestDraftRef.current;
      const f = latestFormationRef.current;
      if (!d) return;
      const payload = JSON.stringify({ ...d, formation: f ?? pitchFormation });
      try { localStorage.setItem(draftKey(careerId, seasonId, draftScope), payload); } catch { /* noop */ }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, careerId, seasonId]);

  useEffect(() => {
    if (isEditMode) return;
    if (draftScope) return; // scoped (national) drafts are local-only
    const hasLocalDraft = !!(loadSavedDraft(careerId, seasonId, draftScope));
    if (hasLocalDraft) return;
    const isEmpty = !draft.opponent.trim() && draft.starterIds.length === 0 && draft.myScore === 0 && draft.opponentScore === 0;
    if (!isEmpty) return;
    void loadDraftFromServer(seasonId).then((remote) => {
      if (!remote || typeof remote !== "object") return;
      const r = remote as Record<string, unknown>;
      const hasContent = !!(
        (typeof r.opponent === "string" && r.opponent.trim()) ||
        (Array.isArray(r.starterIds) && (r.starterIds as unknown[]).length > 0)
      );
      if (!hasContent) return;
      setDraft((prev) => ({
        ...prev,
        opponent: (typeof r.opponent === "string" ? r.opponent : prev.opponent),
        opponentLogoUrl: (r.opponentLogoUrl as string | null) ?? prev.opponentLogoUrl,
        date: (typeof r.date === "string" ? r.date : prev.date),
        location: (r.location as typeof prev.location) ?? prev.location,
        tournament: (typeof r.tournament === "string" ? r.tournament : prev.tournament),
        stage: (typeof r.stage === "string" ? r.stage : prev.stage),
        myScore: (typeof r.myScore === "number" ? r.myScore : prev.myScore),
        opponentScore: (typeof r.opponentScore === "number" ? r.opponentScore : prev.opponentScore),
        starterIds: (Array.isArray(r.starterIds) ? r.starterIds as string[] : prev.starterIds),
        subIds: (Array.isArray(r.subIds) ? r.subIds as string[] : prev.subIds),
        playerStats: (r.playerStats as typeof prev.playerStats) ?? prev.playerStats,
        observations: (typeof r.observations === "string" ? r.observations : prev.observations),
      }));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One-shot sync on mount: when a NEW match was opened with a pre-filled
  // pitch (from the user's saved Elenco lineup), make sure draft.starterIds
  // and draft.playerStats reflect those pre-filled players too — otherwise
  // applyMatchToPlayerStats would skip them and the season stats wouldn't
  // increment for the auto-filled XI.
  // Also handles restoring sectorMap when the user resumes a saved draft.
  // Refs intentionally omitted from deps: this must run exactly once on mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (isEditMode) return;
    const slotIds = pitchSlots.filter((id): id is number => id != null && id !== 0);
    const draftHasStarters = draft.starterIds.length > 0;
    if (draftHasStarters && slotIds.length > 0) {
      // User resumed a saved draft: pitchSlots were restored from draft.starterIds.
      // Just sync the sectorMap so the "lista" view shows the correct sectors.
      const newSectorMap: Record<number, "GOL" | "DEF" | "MID" | "ATA"> = {};
      pitchSlots.forEach((id, slotIndex) => {
        if (id != null && id !== 0) {
          newSectorMap[id] = sectorForSlotIndex(slotIndex, pitchFormation);
        }
      });
      setSectorMap(newSectorMap);
      return;
    }
    if (slotIds.length === 0) return;
    setDraft((prev) => {
      const nextStats = { ...prev.playerStats };
      for (const id of slotIds) {
        if (!nextStats[id]) nextStats[id] = mkDefault(false);
      }
      return { ...prev, starterIds: slotIds, playerStats: nextStats };
    });
    const newSectorMap: Record<number, "GOL" | "DEF" | "MID" | "ATA"> = {};
    pitchSlots.forEach((id, slotIndex) => {
      if (id != null && id !== 0) {
        newSectorMap[id] = sectorForSlotIndex(slotIndex, pitchFormation);
      }
    });
    setSectorMap(newSectorMap);
  }, []);

  const onChange = useCallback((patch: Partial<MatchDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTournamentChange = useCallback((tournament: string) => {
    const allMatches = draftScope ? getNationalMatches(seasonId) : getMatches(seasonId);
    const result = getAutoFillForTournament(allMatches, tournament);
    const legType = result.twoLeggedContext.isSecondLeg ? "second_leg" as const : "single" as const;
    const tieId = result.twoLeggedContext.isSecondLeg ? result.twoLeggedContext.tieId : null;
    const firstLegInfo: FirstLegInfo | null = result.twoLeggedContext.isSecondLeg
      ? {
          myScore: result.twoLeggedContext.firstLeg.myScore,
          opponentScore: result.twoLeggedContext.firstLeg.opponentScore,
          opponent: result.twoLeggedContext.firstLeg.opponent,
          tieId: result.twoLeggedContext.tieId,
        }
      : null;
    setDraft((prev) => ({
      ...prev,
      tournament,
      stage: result.stage,
      legType,
      tieId,
      firstLegInfo,
    }));
  }, [seasonId]);

  const updatePlayerStats = useCallback((playerId: number, patch: Partial<PlayerMatchStats>) => {
    setDraft((prev) => {
      const current = prev.playerStats[playerId];
      let myScoreDelta = 0;
      let opponentScoreDelta = 0;
      if (patch.goals !== undefined) {
        myScoreDelta = patch.goals.length - (current?.goals?.length ?? 0);
      }
      if (patch.ownGoal !== undefined && patch.ownGoal !== (current?.ownGoal ?? false)) {
        opponentScoreDelta = patch.ownGoal ? 1 : -1;
      }
      return {
        ...prev,
        myScore: Math.max(0, prev.myScore + myScoreDelta),
        opponentScore: Math.max(0, prev.opponentScore + opponentScoreDelta),
        playerStats: {
          ...prev.playerStats,
          [playerId]: { ...current, ...patch },
        },
      };
    });
  }, []);

  const POS_ORDER: Record<string, number> = { GOL: 0, DEF: 1, MID: 2, ATA: 3 };

  const insertSortedByPosition = useCallback((ids: number[], newId: number, players: SquadPlayer[]): number[] => {
    const newPos = POS_ORDER[players.find((p) => p.id === newId)?.positionPtBr ?? "MID"] ?? 2;
    let insertAt = ids.length;
    for (let i = ids.length - 1; i >= 0; i--) {
      const pos = POS_ORDER[players.find((p) => p.id === ids[i])?.positionPtBr ?? "MID"] ?? 2;
      if (pos <= newPos) { insertAt = i + 1; break; }
      if (i === 0) insertAt = 0;
    }
    const result = [...ids];
    result.splice(insertAt, 0, newId);
    return result;
  }, []);

  const addPlayer = useCallback((player: SquadPlayer, asSub: boolean) => {
    const isSub = asSub;
    setDraft((prev) => {
      if (prev.starterIds.includes(player.id) || prev.subIds.includes(player.id)) return prev;
      const nextStats = { ...prev.playerStats, [player.id]: mkDefault(isSub) };
      if (isSub) {
        return { ...prev, subIds: insertSortedByPosition(prev.subIds, player.id, allPlayers), playerStats: nextStats };
      } else {
        return { ...prev, starterIds: insertSortedByPosition(prev.starterIds, player.id, allPlayers), playerStats: nextStats };
      }
    });
    if (!asSub) {
      const pos = player.positionPtBr;
      const naturalSector: "GOL" | "DEF" | "MID" | "ATA" =
        (pos === "GOL" || pos === "DEF" || pos === "MID" || pos === "ATA") ? pos : "MID";
      setSectorMap((prev) => ({ ...prev, [player.id]: naturalSector }));
    }
    setPickerMode(null);
  }, [allPlayers, insertSortedByPosition]);

  // A substitute who really started (a captured match that misread the
  // line-up): moved into the eleven with everything already recorded for him —
  // rating, numbers, heat map. Removing and adding him back would lose it all.
  const promoteToStarter = useCallback((playerId: number) => {
    setDraft((prev) => {
      if (!prev.subIds.includes(playerId)) return prev;
      const stats = prev.playerStats[playerId];
      return {
        ...prev,
        subIds: prev.subIds.filter((id) => id !== playerId),
        starterIds: insertSortedByPosition(prev.starterIds, playerId, allPlayers),
        playerStats: stats ? { ...prev.playerStats, [playerId]: { ...stats, startedOnBench: false } } : prev.playerStats,
      };
    });
    setPitchSlots((slots) => {
      if (slots.includes(playerId)) return slots;
      const free = slots.indexOf(null);
      if (free === -1) return slots;
      const next = [...slots];
      next[free] = playerId;
      return next;
    });
  }, [allPlayers, insertSortedByPosition]);

  const removePlayer = useCallback((playerId: number) => {
    setDraft((prev) => {
      const starterIds = prev.starterIds.filter((id) => id !== playerId);
      const subIds = prev.subIds.filter((id) => id !== playerId);
      const playerStats = { ...prev.playerStats };
      delete playerStats[playerId];
      const motmPlayerId = prev.motmPlayerId === playerId ? null : prev.motmPlayerId;
      const motmPlayerName = prev.motmPlayerId === playerId ? "" : prev.motmPlayerName;
      return { ...prev, starterIds, subIds, playerStats, motmPlayerId, motmPlayerName };
    });
    setSectorMap((prev) => {
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
  }, []);

  const handleSubPlayerAdded = useCallback((playerId: number) => {
    setDraft((prev) => {
      if (prev.starterIds.includes(playerId) || prev.subIds.includes(playerId)) return prev;
      const player = allPlayers.find((p) => p.id === playerId);
      if (!player) return prev;
      return {
        ...prev,
        subIds: insertSortedByPosition(prev.subIds, playerId, allPlayers),
        playerStats: { ...prev.playerStats, [playerId]: mkDefault(true) },
      };
    });
  }, [allPlayers, insertSortedByPosition]);

  // Players with an active injury this season — never offered as bench/sub
  // candidates and never auto-filled onto the pitch. Declared early so all
  // hooks below (handleAutoFill, benchPlayers, picker pools) can reference it.
  const injuredIds = useMemo(() => getActiveInjuredIds(seasonId), [seasonId]);

  const handleAutoFill = useCallback(() => {
    // Auto Fill must never put injured players on the pitch.
    const healthyPool = playersWithOverrides.filter((p) => !injuredIds.has(p.id));
    // The saved custom lineup belongs to the CLUB squad — in national mode its
    // ids don't exist in this roster and would wipe the pitch to near-empty.
    const saved = draftScope ? null : getCustomLineup(careerId);
    const candidateIds = saved
      ? saved.filter((id) => !injuredIds.has(id))
      : (healthyPool.length > 0 ? pickBestEleven(healthyPool, pitchFormation) : []);
    const validPlayers = candidateIds
      .map((id) => healthyPool.find((p) => p.id === id))
      .filter(Boolean) as SquadPlayer[];
    const orderedIds = pickBestEleven(validPlayers, pitchFormation);
    const newSectorMap: Record<number, "GOL" | "DEF" | "MID" | "ATA"> = {};
    orderedIds.forEach((id, slotIndex) => {
      newSectorMap[id] = sectorForSlotIndex(slotIndex, pitchFormation);
    });
    setSectorMap(newSectorMap);
    setDraft((prev) => {
      const nextStats = { ...prev.playerStats };
      const newStarters: number[] = [];
      for (const id of orderedIds) {
        if (!prev.subIds.includes(id)) {
          newStarters.push(id);
          if (!nextStats[id]) nextStats[id] = mkDefault(false);
        }
      }
      return { ...prev, starterIds: newStarters, playerStats: nextStats };
    });
    if (lineupMode === "campinho") {
      const newSlots: (number | null)[] = Array(11).fill(null);
      orderedIds.forEach((id, i) => { newSlots[i] = id; });
      setPitchSlots(newSlots);
    }
  }, [careerId, playersWithOverrides, lineupMode, pitchFormation, injuredIds]);

  const handleEnterCampinho = useCallback(() => {
    const currentStarters = draft.starterIds
      .map((id) => playersWithOverrides.find((p) => p.id === id))
      .filter(Boolean) as SquadPlayer[];
    const ordered = pickBestEleven(currentStarters, pitchFormation);
    const newSlots: (number | null)[] = Array(11).fill(null);
    ordered.forEach((id, i) => { newSlots[i] = id; });
    setPitchSlots(newSlots);
    setDraft((prev) => {
      const nextStats = { ...prev.playerStats };
      for (const id of prev.starterIds) {
        if (!ordered.includes(id) && !prev.subIds.includes(id)) delete nextStats[id];
      }
      for (const id of ordered) {
        if (!nextStats[id]) nextStats[id] = mkDefault(false);
      }
      return { ...prev, starterIds: ordered, playerStats: nextStats };
    });
    setLineupMode("campinho");
    setPitchSelectedId(null);
    setPitchPendingSlot(null);
    setPitchSwapMode(false);
    setSwapChoicePending(null);
    setSwapSubAskMinute(false);
  }, [draft.starterIds, allPlayers, pitchFormation]);

  const handleEnterLista = useCallback(() => {
    const newStarters = pitchSlots.filter((id): id is number => id !== null);
    const newSectorMap: Record<number, "GOL" | "DEF" | "MID" | "ATA"> = {};
    pitchSlots.forEach((id, slotIndex) => {
      if (id !== null) newSectorMap[id] = sectorForSlotIndex(slotIndex, pitchFormation);
    });
    setSectorMap(newSectorMap);
    setDraft((prev) => {
      const nextStats = { ...prev.playerStats };
      for (const id of Object.keys(nextStats).map(Number)) {
        if (!newStarters.includes(id) && !prev.subIds.includes(id)) delete nextStats[id];
      }
      for (const id of newStarters) {
        if (!nextStats[id]) nextStats[id] = mkDefault(false);
      }
      return { ...prev, starterIds: newStarters, playerStats: nextStats };
    });
    setLineupMode("lista");
    setPitchSelectedId(null);
    setPitchPendingSlot(null);
    setPitchSwapMode(false);
    setSwapChoicePending(null);
    setSwapSubAskMinute(false);
  }, [pitchSlots, pitchFormation]);

  const handlePitchFormationChange = useCallback((newFormation: FormationKey) => {
    setPitchFormation(newFormation);
    const currentPlayers = pitchSlots
      .filter((id): id is number => id !== null)
      .map((id) => allPlayers.find((p) => p.id === id))
      .filter(Boolean) as SquadPlayer[];
    const ordered = pickBestEleven(currentPlayers, newFormation);
    const newSlots: (number | null)[] = Array(11).fill(null);
    ordered.forEach((id, i) => { newSlots[i] = id; });
    setPitchSlots(newSlots);
    setDraft((prev) => ({ ...prev, starterIds: ordered }));
  }, [pitchSlots, allPlayers]);

  const handleFormationSaved = useCallback((key: FormationKey) => {
    setCustomFormations(syncCustomFormations(careerId));
    setShowFormationEditor(false);
    handlePitchFormationChange(key);
  }, [careerId, handlePitchFormationChange]);

  const handlePitchAssign = useCallback((slotIndex: number, player: SquadPlayer) => {
    const evictedId = pitchSlots[slotIndex];
    const existingSlot = pitchSlots.indexOf(player.id);
    const newSlots = [...pitchSlots];
    if (existingSlot !== -1) newSlots[existingSlot] = null;
    newSlots[slotIndex] = player.id;
    setPitchSlots(newSlots);
    setDraft((prev) => {
      const newStats = { ...prev.playerStats };
      if (evictedId !== null && !newSlots.includes(evictedId) && !prev.subIds.includes(evictedId)) {
        delete newStats[evictedId];
      }
      if (!newStats[player.id]) newStats[player.id] = mkDefault(false);
      const newStarterIds = newSlots.filter((id): id is number => id !== null);
      return { ...prev, starterIds: newStarterIds, playerStats: newStats };
    });
    setPitchPendingSlot(null);
    setPitchSelectedId(player.id);
  }, [pitchSlots]);

  const handlePitchRemove = useCallback((playerId: number) => {
    const newSlots = pitchSlots.map((id) => id === playerId ? null : id);
    setPitchSlots(newSlots);
    setPitchEjected((prev) => new Set([...prev, playerId]));
    setDraft((prev) => {
      const starterIds = prev.starterIds.filter((id) => id !== playerId);
      const playerStats = { ...prev.playerStats };
      delete playerStats[playerId];
      const motmPlayerId = prev.motmPlayerId === playerId ? null : prev.motmPlayerId;
      const motmPlayerName = prev.motmPlayerId === playerId ? "" : prev.motmPlayerName;
      return { ...prev, starterIds, playerStats, motmPlayerId, motmPlayerName };
    });
    if (pitchSelectedId === playerId) setPitchSelectedId(null);
  }, [pitchSlots, pitchSelectedId]);

  const handlePitchSwap = useCallback((targetId: number) => {
    const sourceId = pitchSelectedId;
    if (sourceId === null || sourceId === targetId) {
      setPitchSwapMode(false);
      setPitchSelectedId(null);
      return;
    }
    const sourceSlot = pitchSlots.indexOf(sourceId);
    const targetSlot = pitchSlots.indexOf(targetId);
    const sourceOnPitch = sourceSlot !== -1;
    const targetOnPitch = targetSlot !== -1;

    if (sourceOnPitch && targetOnPitch) {
      const newSlots = [...pitchSlots];
      newSlots[sourceSlot] = targetId;
      newSlots[targetSlot] = sourceId;
      setPitchSlots(newSlots);
      setDraft((prev) => ({ ...prev, starterIds: newSlots.filter((id): id is number => id !== null) }));
      setPitchSwapMode(false);
      setPitchSelectedId(null);
    } else if (!sourceOnPitch && !targetOnPitch) {
      setPitchSwapMode(false);
      setPitchSelectedId(null);
    } else {
      const pitchPlayerId = sourceOnPitch ? sourceId : targetId;
      const benchPlayerId = sourceOnPitch ? targetId : sourceId;
      setSwapChoicePending({ pitchPlayerId, benchPlayerId });
      setPitchSwapMode(false);
      setPitchSelectedId(null);
    }
  }, [pitchSelectedId, pitchSlots]);

  const handleSwapRotation = useCallback(() => {
    if (!swapChoicePending) return;
    const { pitchPlayerId, benchPlayerId } = swapChoicePending;
    const benchPlayer = allPlayers.find((p) => p.id === benchPlayerId);
    if (!benchPlayer) { setSwapChoicePending(null); return; }
    const slotIdx = pitchSlots.indexOf(pitchPlayerId);
    if (slotIdx === -1) { setSwapChoicePending(null); return; }
    const newSlots = [...pitchSlots];
    newSlots[slotIdx] = benchPlayerId;
    setPitchSlots(newSlots);
    // Mark rotated-out player as ejected so they reliably reappear in the
    // bench panel regardless of their position in the Elenco config.
    setPitchEjected((prev) => new Set([...prev, pitchPlayerId]));
    setDraft((prev) => {
      const newStats = { ...prev.playerStats };
      if (!prev.subIds.includes(pitchPlayerId)) delete newStats[pitchPlayerId];
      if (!newStats[benchPlayerId]) newStats[benchPlayerId] = mkDefault(false);
      const newStarterIds = newSlots.filter((id): id is number => id !== null);
      return { ...prev, starterIds: newStarterIds, playerStats: newStats };
    });
    setSwapChoicePending(null);
  }, [swapChoicePending, pitchSlots, allPlayers]);

  const handleSwapSub = useCallback(() => {
    setSwapSubMinuteEntry(undefined);
    setSwapSubAskMinute(true);
  }, []);

  const handleSwapSubConfirm = useCallback(() => {
    if (!swapChoicePending) return;
    const { pitchPlayerId, benchPlayerId } = swapChoicePending;
    const benchPlayer = allPlayers.find((p) => p.id === benchPlayerId);
    if (!benchPlayer) { setSwapChoicePending(null); setSwapSubAskMinute(false); return; }
    addPlayer(benchPlayer, true);
    setDraft((prev) => {
      const existing = prev.playerStats[pitchPlayerId] ?? mkDefault(false);
      return {
        ...prev,
        playerStats: {
          ...prev.playerStats,
          [pitchPlayerId]: {
            ...existing,
            substituted: true,
            substitutedAtMinute: swapSubMinuteEntry,
            substitutedInPlayerId: benchPlayerId,
          },
        },
      };
    });
    setSwapChoicePending(null);
    setSwapSubAskMinute(false);
    setSwapSubMinuteEntry(undefined);
  }, [swapChoicePending, allPlayers, addPlayer, swapSubMinuteEntry]);

  const allParticipants = useMemo(
    () => [...draft.starterIds, ...draft.subIds].map((id) => allPlayers.find((p) => p.id === id)).filter((p): p is SquadPlayer => p != null),
    [draft.starterIds, draft.subIds, allPlayers]
  );

  const matchSubPlayers = useMemo(
    () => draft.subIds.map((id) => allPlayers.find((p) => p.id === id)).filter((p): p is SquadPlayer => p != null),
    [draft.subIds, allPlayers]
  );

  const usedIds = useMemo(() => new Set([...draft.starterIds, ...draft.subIds]), [draft.starterIds, draft.subIds]);

  const { benchPlayers, notRelatedPlayers } = useMemo(() => {
    const starterSet = new Set(pitchSlots.filter((id): id is number => id != null && id !== 0));

    const customLineup = draftScope ? null : getCustomLineup(careerId);
    const elencoStarterFullIds = new Set(
      (customLineup && customLineup.filter((id) => id !== 0).length > 0
        ? customLineup
        : pickBestEleven(playersWithOverrides, pitchFormation)
      ).filter((id) => id !== 0),
    );

    const elencoBench = playersWithOverrides.filter((p) => !elencoStarterFullIds.has(p.id));
    const elencoBenchMap = new Map(elencoBench.map((p) => [p.id, p]));
    const order = (draftScope ? null : getBenchOrder(careerId)) ?? [];
    const ordered = order
      .filter((id) => elencoBenchMap.has(id))
      .map((id) => elencoBenchMap.get(id)!);
    const known = new Set(order);
    const extras = elencoBench.filter((p) => !known.has(p.id));
    const fullElencoBench = [...ordered, ...extras];

    // Bench = Elenco starters not on pitch + top-9 Relacionados + any ejected players.
    const elencoStartersNotOnPitch = playersWithOverrides.filter(
      (p) => elencoStarterFullIds.has(p.id) && !starterSet.has(p.id) && !injuredIds.has(p.id),
    );
    const elencoStartersNotOnPitchIds = new Set(elencoStartersNotOnPitch.map((p) => p.id));

    const relacionados = fullElencoBench
      .slice(0, 9)
      .filter((p) => !starterSet.has(p.id) && !injuredIds.has(p.id) && !elencoStartersNotOnPitchIds.has(p.id));

    const related = [...elencoStartersNotOnPitch, ...relacionados];
    const relatedSet = new Set(related.map((p) => p.id));

    const allPlayersMap = new Map(allPlayers.map((p) => [p.id, p]));
    const ejectedFirst = [...pitchEjected]
      .map((id) => allPlayersMap.get(id))
      .filter((p): p is SquadPlayer => p != null && !starterSet.has(p.id) && !injuredIds.has(p.id) && !relatedSet.has(p.id));

    const bench = [...ejectedFirst, ...related];
    const benchSet = new Set(bench.map((p) => p.id));

    // "Não relacionados": fullElencoBench beyond position 9, not on pitch, not injured, not already in bench
    const notRelated = fullElencoBench
      .slice(9)
      .filter((p) => !starterSet.has(p.id) && !injuredIds.has(p.id) && !benchSet.has(p.id));

    return { benchPlayers: bench, notRelatedPlayers: notRelated };
  }, [careerId, allPlayers, pitchSlots, pitchEjected, playersWithOverrides, pitchFormation, injuredIds]);

  const benchPool = useMemo(
    () => [...benchPlayers, ...notRelatedPlayers],
    [benchPlayers, notRelatedPlayers],
  );

  const allUnusedForSub = useCallback((excludeId: number) => {
    const pool = benchPool.length > 0 ? benchPool : allPlayers;
    return pool.filter((p) => !usedIds.has(p.id) && p.id !== excludeId && !injuredIds.has(p.id));
  }, [benchPool, allPlayers, usedIds, injuredIds]);

  // PlayerPicker pool that excludes injured players so they can't be picked
  // as starter/sub via the search dialog.
  const pickerPlayers = useMemo(
    () => allPlayers.filter((p) => !injuredIds.has(p.id)),
    [allPlayers, injuredIds],
  );

  // Set of player IDs that are Elenco starters (or best-11 fallback) — used
  // to show a "T" badge in the bench panel so users know which players are
  // their saved starters.
  const elencoStarterIds = useMemo(() => {
    const customIds = draftScope ? null : getCustomLineup(careerId);
    const ids = customIds && customIds.filter((id) => id !== 0).length > 0
      ? customIds
      : pickBestEleven(playersWithOverrides, pitchFormation);
    return new Set(ids.filter((id) => id !== 0));
  }, [careerId, playersWithOverrides, pitchFormation]);

  const resultLabel = draft.myScore > draft.opponentScore ? "V" : draft.myScore < draft.opponentScore ? "D" : "E";
  const resultColor = draft.myScore > draft.opponentScore ? "#34d399" : draft.myScore < draft.opponentScore ? "#f87171" : "#94a3b8";

  const canSave = draft.opponent.trim().length > 0;

  const buildPlayerSnapshot = useCallback((starterIds: number[], subIds: number[], motmPlayerId: number | null): Record<number, PlayerSnapshotEntry> => {
    const snapshot: Record<number, PlayerSnapshotEntry> = {};
    const ids = new Set([...starterIds, ...subIds]);
    if (motmPlayerId != null) ids.add(motmPlayerId);
    // Build a quick lookup of *current* squad members with overrides applied
    // so the snapshot captures the player's effective name/photo/position at
    // registration time (immutable record of the match).
    const overriddenMap = new Map<number, SquadPlayer>(playersWithOverrides.map((p) => [p.id, p]));
    const globalPool = getAllCachedPlayers();
    for (const id of ids) {
      const overridden = overriddenMap.get(id);
      const fallback = allPlayers.find((pl) => pl.id === id) ?? globalPool.find((pl) => pl.id === id);
      const p = overridden ?? fallback;
      if (p) {
        snapshot[id] = {
          name: p.name,
          photo: p.photo ?? "",
          positionPtBr: p.positionPtBr,
          number: p.number,
        };
      }
    }
    return snapshot;
  }, [allPlayers, playersWithOverrides]);

  const handleConfirm = useCallback(() => {
    if (!canSave || saving) return;
    setSaving(true);
    const fromPitch = lineupMode === "campinho"
      ? pitchSlots.map((id) => id ?? 0)
      : draft.starterIds;
    // Never write an empty pitch over a lineup that exists. If the pitch came up
    // empty on an edit of a match that has starters, something failed to load
    // them — and the record's own list is the better answer than eleven zeros.
    const finalStarterIds = isEditMode && realStarterIds(fromPitch).length === 0 && realStarterIds(editStarters).length > 0
      ? editStarters
      : fromPitch;
    const denseStarterIds = finalStarterIds.filter((id) => id !== 0);
    // Always persist a formation snapshot (issue #1) so the match report
    // shows the exact formation used at registration time and is immutable.
    // In list mode, fall back to the user's saved club formation.
    const finalFormation: FormationKey = lineupMode === "campinho"
      ? pitchFormation
      : (getFormation(careerId) ?? DEFAULT_FORMATION);
    if (isEditMode && editMatch) {
      const playerSnapshot = buildPlayerSnapshot(denseStarterIds, draft.subIds, draft.motmPlayerId);
      const updated: MatchRecord = {
        ...editMatch,
        date: draft.date,
        tournament: draft.tournament,
        stage: draft.stage,
        location: draft.location,
        opponent: draft.opponent.trim(),
        myScore: draft.myScore,
        opponentScore: draft.opponentScore,
        starterIds: finalStarterIds,
        subIds: draft.subIds,
        playerStats: draft.playerStats,
        matchStats: {
          myShots: draft.myShots,
          opponentShots: draft.opponentShots,
          possessionPct: draft.possessionPct,
          penaltyGoals: draft.penaltyGoals || undefined,
          myShotsOnTarget: draft.myShotsOnTarget,
          opponentShotsOnTarget: draft.opponentShotsOnTarget,
          myPassAttempts: draft.myPassAttempts,
          opponentPassAttempts: draft.opponentPassAttempts,
          myPassAccuracy: draft.myPassAccuracy,
          opponentPassAccuracy: draft.opponentPassAccuracy,
          myDuels: draft.myDuels,
          opponentDuels: draft.opponentDuels,
          myCorners: draft.myCorners,
          opponentCorners: draft.opponentCorners,
          myFouls: draft.myFouls,
          opponentFouls: draft.opponentFouls,
          myOffsides: draft.myOffsides,
          opponentOffsides: draft.opponentOffsides,
        },
        motmPlayerId: draft.motmPlayerId ?? undefined,
        motmPlayerName: draft.motmPlayerName.trim() || undefined,
        opponentGoals: draft.opponentGoals.length > 0 ? draft.opponentGoals : undefined,
        tablePositionBefore: draft.tablePosition ? Number(draft.tablePosition) : undefined,
        opponentLogoUrl: draft.opponentLogoUrl ?? undefined,
        hasExtraTime: draft.hasExtraTime || undefined,
        penaltyShootout: draft.penaltyShootout ?? undefined,
        formation: finalFormation,
        legType: draft.legType !== 'single' ? draft.legType : undefined,
        tieId: draft.tieId ?? undefined,
        playerSnapshot: Object.keys(playerSnapshot).length > 0 ? playerSnapshot : editMatch.playerSnapshot,
        // A draft filed by the capture client stays a draft until the two things
        // a match cannot do without are there; saving it then finishes it.
        ...(editMatch.isDraft
          ? (draft.tournament.trim() && draft.opponent.trim()
              ? { isDraft: undefined, draftMissing: undefined }
              : { isDraft: true, draftMissing: [
                  ...(draft.tournament.trim() ? [] : ["competição"]),
                  ...(draft.opponent.trim() ? [] : ["adversário"]),
                ] })
          : {}),
      };
      // Scoped (national) matches live in their own store — the caller persists
      // them via onMatchUpdated; writing here would leak them into the club
      // match list and career aggregates.
      if (!draftScope) updateMatch(seasonId, updated);
      onMatchUpdated?.(updated);
      onClose();
    } else {
      const playerSnapshot = buildPlayerSnapshot(denseStarterIds, draft.subIds, draft.motmPlayerId);
      const match: MatchRecord = {
        id: generateMatchId(),
        careerId,
        season,
        date: draft.date,
        tournament: draft.tournament,
        stage: draft.stage,
        location: draft.location,
        opponent: draft.opponent.trim(),
        myScore: draft.myScore,
        opponentScore: draft.opponentScore,
        starterIds: finalStarterIds,
        subIds: draft.subIds,
        playerStats: draft.playerStats,
        matchStats: {
          myShots: draft.myShots,
          opponentShots: draft.opponentShots,
          possessionPct: draft.possessionPct,
          penaltyGoals: draft.penaltyGoals || undefined,
          myShotsOnTarget: draft.myShotsOnTarget,
          opponentShotsOnTarget: draft.opponentShotsOnTarget,
          myPassAttempts: draft.myPassAttempts,
          opponentPassAttempts: draft.opponentPassAttempts,
          myPassAccuracy: draft.myPassAccuracy,
          opponentPassAccuracy: draft.opponentPassAccuracy,
          myDuels: draft.myDuels,
          opponentDuels: draft.opponentDuels,
          myCorners: draft.myCorners,
          opponentCorners: draft.opponentCorners,
          myFouls: draft.myFouls,
          opponentFouls: draft.opponentFouls,
          myOffsides: draft.myOffsides,
          opponentOffsides: draft.opponentOffsides,
        },
        motmPlayerId: draft.motmPlayerId ?? undefined,
        motmPlayerName: draft.motmPlayerName.trim() || undefined,
        opponentGoals: draft.opponentGoals.length > 0 ? draft.opponentGoals : undefined,
        tablePositionBefore: draft.tablePosition ? Number(draft.tablePosition) : undefined,
        opponentLogoUrl: draft.opponentLogoUrl ?? undefined,
        observations: draft.observations.trim() || undefined,
        hasExtraTime: draft.hasExtraTime || undefined,
        penaltyShootout: draft.penaltyShootout ?? undefined,
        formation: finalFormation,
        legType: draft.legType !== 'single' ? draft.legType : undefined,
        tieId: draft.tieId ?? undefined,
        createdAt: Date.now(),
        playerSnapshot: Object.keys(playerSnapshot).length > 0 ? playerSnapshot : undefined,
      };
      // Scoped (national) matches must NOT touch the club store: addMatch feeds
      // career W/D/L aggregates + the club season blob, and player stats here
      // are the CLUB season stats — a call-up's national goals don't belong in
      // his club numbers. The caller persists national matches separately.
      if (!draftScope) {
        addMatch(seasonId, match);
        applyMatchToPlayerStats(seasonId, denseStarterIds, draft.subIds, draft.playerStats, draft.motmPlayerId);
      }
      matchSavedRef.current = true;
      clearSavedDraft(careerId, seasonId, draftScope);
      onMatchAdded(match);
      onClose();
    }
  }, [canSave, saving, isEditMode, editMatch, seasonId, careerId, season, draft, buildPlayerSnapshot, onMatchAdded, onMatchUpdated, onClose, lineupMode, pitchSlots, pitchFormation]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (swapChoicePending) { setSwapChoicePending(null); setSwapSubAskMinute(false); return; }
        if (pitchSwapMode) { setPitchSwapMode(false); return; }
        onClose();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose, pitchSwapMode, swapChoicePending]);

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div
        className="absolute inset-0"
        style={{ background: "rgba(0,0,0,0.45)", backdropFilter: "blur(4px)" }}
        onClick={onClose}
      />

      <div
        className="relative z-10 w-full sm:max-w-2xl flex flex-col rounded-2xl"
        style={{
          background: "rgba(12,12,20,0.97)",
          border: "1px solid rgba(255,255,255,0.1)",
          boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
          maxHeight: "90vh",
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-4 flex-shrink-0"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-2 h-2 rounded-full"
              style={{ background: resultColor, boxShadow: `0 0 8px ${resultColor}` }}
            />
            <h2 className="text-white font-black text-base">{isEditMode ? t.editMatch : t.registerMatch}</h2>
            {draft.opponent && (
              <span className="text-white/40 text-sm truncate max-w-32">{draft.opponent}</span>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5" style={{ scrollbarGutter: "stable" }}>

          {/* Adversário */}
          <div className="space-y-1.5">
            <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.opponentLabel}</label>
            <OpponentAutocomplete
              value={draft.opponent}
              // Another name is another team: the old crest must not stay with it.
              onChange={(v) => onChange(v.trim().toLowerCase() === draft.opponent.trim().toLowerCase()
                ? { opponent: v }
                : { opponent: v, opponentLogoUrl: null })}
              onSelectClub={(logo) => onChange({ opponentLogoUrl: logo })}
              nationalMode={!!draftScope}
            />
          </div>

          {/* Placar */}
          <div
            className="rounded-2xl px-4 py-3"
            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            {(() => {
              const isHome = statsHome; // same rule as the stats card below
              const oppBadge = (
                <OpponentCrestUpload
                  src={draft.opponentLogoUrl ?? null}
                  name={draft.opponent || "?"}
                  onUploaded={(url) => onChange({ opponentLogoUrl: url })}
                />
              );
              const leftBadge = isHome
                ? <ClubBadge src={clubLogoUrl ?? null} name={clubName} size={36} />
                : oppBadge;
              const leftName  = isHome ? clubName : (draft.opponent || t.opponent);
              const rightBadge = isHome
                ? oppBadge
                : <ClubBadge src={clubLogoUrl ?? null} name={clubName} size={36} />;
              const rightName  = isHome ? (draft.opponent || t.opponent) : clubName;
              const leftInput  = isHome
                ? <ScoreInput value={draft.myScore} onChange={(v) => onChange({ myScore: v })} />
                : <ScoreInput value={draft.opponentScore} onChange={(v) => onChange({ opponentScore: v })} />;
              const rightInput = isHome
                ? <ScoreInput value={draft.opponentScore} onChange={(v) => onChange({ opponentScore: v })} />
                : <ScoreInput value={draft.myScore} onChange={(v) => onChange({ myScore: v })} />;
              return (
                <div className="flex items-center gap-3">
                  {/* Left team */}
                  <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                    {leftBadge}
                    <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{leftName}</span>
                  </div>

                  {/* Score inputs + result */}
                  <div className="flex flex-col items-center gap-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      {leftInput}
                      <span className="text-white/20 font-light" style={{ fontSize: 22 }}>–</span>
                      {rightInput}
                    </div>
                    <span
                      className="text-xs font-bold px-3 py-0.5 rounded-full"
                      style={{
                        background: draft.myScore > draft.opponentScore ? "rgba(16,185,129,0.15)" : draft.myScore < draft.opponentScore ? "rgba(239,68,68,0.15)" : "rgba(148,163,184,0.1)",
                        color: resultColor,
                      }}
                    >
                      {draft.myScore > draft.opponentScore ? t.resultWin : draft.myScore < draft.opponentScore ? t.resultLoss : t.resultDraw}
                    </span>
                  </div>

                  {/* Right team */}
                  <div className="flex flex-col items-center gap-1 flex-shrink-0" style={{ width: 52 }}>
                    {rightBadge}
                    <span className="text-white/35 text-center font-medium leading-tight w-full truncate" style={{ fontSize: 10 }}>{rightName}</span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Prorrogação + Pênaltis */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onChange({ hasExtraTime: !draft.hasExtraTime });
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200 flex-shrink-0"
              style={{
                background: draft.hasExtraTime ? "rgba(251,191,36,0.18)" : "rgba(255,255,255,0.05)",
                color: draft.hasExtraTime ? "#fbbf24" : "rgba(255,255,255,0.35)",
                border: draft.hasExtraTime ? "1px solid rgba(251,191,36,0.35)" : "1px solid rgba(255,255,255,0.08)",
              }}
            >
              {t.extraTimeBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                if (draft.penaltyShootout) {
                  onChange({ penaltyShootout: null });
                } else {
                  onChange({ penaltyShootout: { myScore: 0, opponentScore: 0, kicks: [] } });
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200 flex-shrink-0"
              style={{
                background: draft.penaltyShootout ? "rgba(168,85,247,0.18)" : "rgba(255,255,255,0.05)",
                color: draft.penaltyShootout ? "#c084fc" : "rgba(255,255,255,0.35)",
                border: draft.penaltyShootout ? "1px solid rgba(168,85,247,0.35)" : "1px solid rgba(255,255,255,0.08)",
              }}
            >
              {t.penaltyBtn}
            </button>
            {draft.hasExtraTime && !draft.penaltyShootout && (
              <span className="text-xs text-white/30 italic">{t.extraTimeHint}</span>
            )}
          </div>

          {/* Seção de pênaltis */}
          {draft.penaltyShootout && (() => {
            const ps = draft.penaltyShootout;
            const allInField = [...draft.starterIds, ...draft.subIds].map((id) => allPlayers.find((p) => p.id === id)).filter((p): p is SquadPlayer => !!p);

            const updatePs = (patch: Partial<PenaltyShootout>) =>
              onChange({ penaltyShootout: { ...ps, ...patch } });

            const addKick = () =>
              updatePs({ kicks: [...ps.kicks, { scored: true }] });

            const updateKick = (idx: number, patch: Partial<PenaltyKick>) =>
              updatePs({ kicks: ps.kicks.map((k, i) => (i === idx ? { ...k, ...patch } : k)) });

            const removeKick = (idx: number) =>
              updatePs({ kicks: ps.kicks.filter((_, i) => i !== idx) });

            return (
              <div
                className="rounded-2xl p-4 space-y-4"
                style={{ background: "rgba(168,85,247,0.06)", border: "1px solid rgba(168,85,247,0.2)" }}
              >
                <p className="text-white/50 text-xs font-bold uppercase tracking-wider">{t.penaltySection}</p>

                {/* Penalty score */}
                <div className="flex items-center gap-3">
                  <div className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-white/30 text-xs text-center">{clubName}</span>
                    <ScoreInput
                      value={ps.myScore}
                      onChange={(v) => updatePs({ myScore: v })}
                    />
                  </div>
                  <span className="text-white/20 font-light flex-shrink-0" style={{ fontSize: 18 }}>×</span>
                  <div className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-white/30 text-xs text-center">{draft.opponent || t.opponent}</span>
                    <ScoreInput
                      value={ps.opponentScore}
                      onChange={(v) => updatePs({ opponentScore: v })}
                    />
                  </div>
                </div>

                {/* Goalkeeper saves */}
                <div className="flex items-center gap-3">
                  <span className="text-white/40 text-xs font-medium flex-1">{t.gkSavesLabel}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updatePs({ goalkeeperSaves: Math.max(0, (ps.goalkeeperSaves ?? 0) - 1) })}
                      className="w-7 h-7 rounded-lg text-white/40 hover:text-white/80 transition-colors flex items-center justify-center font-bold"
                      style={{ background: "rgba(255,255,255,0.06)" }}
                    >−</button>
                    <span className="text-white/80 text-sm font-black tabular-nums w-5 text-center">{ps.goalkeeperSaves ?? 0}</span>
                    <button
                      type="button"
                      onClick={() => updatePs({ goalkeeperSaves: (ps.goalkeeperSaves ?? 0) + 1 })}
                      className="w-7 h-7 rounded-lg text-white/40 hover:text-white/80 transition-colors flex items-center justify-center font-bold"
                      style={{ background: "rgba(255,255,255,0.06)" }}
                    >+</button>
                  </div>
                </div>

                {/* Kicks list */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-white/30 text-xs font-medium uppercase tracking-wider">{t.kickersLabel} ({ps.kicks.length})</span>
                    <button
                      type="button"
                      onClick={addKick}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
                      style={{ background: "rgba(168,85,247,0.15)", color: "#c084fc" }}
                    >
                      {t.addKicker}
                    </button>
                  </div>
                  {ps.kicks.length === 0 ? (
                    <p className="text-white/15 text-xs text-center py-2">{t.noKickers}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {ps.kicks.map((kick, idx) => {
                        const kickPlayer = kick.playerId != null ? allInField.find((p) => p.id === kick.playerId) : null;
                        return (
                          <div key={idx} className="flex items-center gap-2 rounded-xl px-2 py-1.5" style={{ background: "rgba(255,255,255,0.03)" }}>
                            <span className="text-white/25 text-xs w-4 flex-shrink-0 tabular-nums">{idx + 1}.</span>
                            {/* Player select */}
                            <div className="flex-1 min-w-0">
                              <select
                                value={kick.playerId ?? ""}
                                onChange={(e) => updateKick(idx, { playerId: e.target.value ? Number(e.target.value) : undefined })}
                                className="w-full bg-transparent text-white text-xs focus:outline-none rounded-lg py-0.5"
                                style={{ border: "1px solid rgba(255,255,255,0.1)", padding: "2px 6px", background: "rgba(255,255,255,0.05)", color: kick.playerId ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.3)" }}
                              >
                                <option value="" style={{ background: "#1a1a2e" }}>{t.selectPlayer}</option>
                                {allInField.map((p) => (
                                  <option key={p.id} value={p.id} style={{ background: "#1a1a2e" }}>{p.name} ({p.positionPtBr})</option>
                                ))}
                              </select>
                              {kickPlayer && (
                                <span className="text-[10px] text-white/30 block mt-0.5 px-1">{kickPlayer.positionPtBr}</span>
                              )}
                            </div>
                            {/* Scored/Missed toggle */}
                            <button
                              type="button"
                              onClick={() => updateKick(idx, { scored: !kick.scored })}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold flex-shrink-0 transition-all"
                              style={{
                                background: kick.scored ? "rgba(34,197,94,0.2)" : "rgba(239,68,68,0.2)",
                                color: kick.scored ? "#4ade80" : "#f87171",
                                border: kick.scored ? "1px solid rgba(34,197,94,0.35)" : "1px solid rgba(239,68,68,0.35)",
                                minWidth: 70,
                              }}
                            >
                              {kick.scored ? t.goalScored : t.goalMissed}
                            </button>
                            {/* Remove */}
                            <button
                              type="button"
                              onClick={() => removeKick(idx)}
                              className="w-6 h-6 flex items-center justify-center text-white/20 hover:text-red-400 transition-colors flex-shrink-0"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Data + Local */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.dateLabel}</label>
              <input
                type="date"
                value={draft.date}
                onChange={(e) => onChange({ date: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
                style={{ border: "1px solid rgba(255,255,255,0.08)", colorScheme: "dark" }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.locationLabel}</label>
              <div className="flex gap-2 h-[42px]">
                {(["casa", "fora", "neutro"] as MatchLocation[]).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => onChange({ location: loc })}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl font-semibold text-xs transition-all duration-200"
                    style={{
                      background: draft.location === loc ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.04)",
                      color: draft.location === loc ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
                      border: draft.location === loc ? "1px solid rgba(var(--club-primary-rgb),0.4)" : "1px solid rgba(255,255,255,0.07)",
                    }}
                  >
                    <span>{LOCATION_ICONS[loc]}</span>
                    <span>{getLocationLabel(lang, loc)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Torneio + Rodada */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.tournamentLabel}</label>
              <input
                type="text"
                value={draft.tournament}
                onChange={(e) => handleTournamentChange(e.target.value)}
                placeholder={t.tournamentPHEx}
                className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
                style={{ border: "1px solid rgba(255,255,255,0.08)" }}
              />
              <div className="flex flex-wrap gap-1">
                {(competitions && competitions.length > 0 ? competitions : TOURNAMENT_CHIPS).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleTournamentChange(chip)}
                    className="px-2 py-0.5 rounded-full text-xs transition-colors"
                    style={{
                      background: draft.tournament === chip ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.05)",
                      color: draft.tournament === chip ? "var(--club-primary)" : "rgba(255,255,255,0.3)",
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.stageLabel}</label>
              <input
                type="text"
                value={draft.stage}
                onChange={(e) => onChange({ stage: e.target.value })}
                placeholder={t.stagePlaceholder}
                className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
                style={{ border: "1px solid rgba(255,255,255,0.08)" }}
              />
              {/* Leg type toggle */}
              <div className="space-y-1.5 pt-0.5">
                <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.legTypeToggleLabel}</label>
                <div className="flex gap-1.5 flex-wrap">
                  {(["single", "first_leg", "second_leg"] as const).map((lt) => {
                    const label = lt === "single" ? t.legTypeSingle : lt === "first_leg" ? t.legTypeFirstLeg : t.legTypeSecondLeg;
                    const active = draft.legType === lt;
                    return (
                      <button
                        key={lt}
                        type="button"
                        onClick={() => {
                          if (lt === "second_leg" && !draft.tieId) {
                            const newTieId = `tie_${Date.now().toString(36)}`;
                            onChange({ legType: lt, tieId: newTieId });
                          } else if (lt !== "second_leg") {
                            onChange({ legType: lt, firstLegInfo: null });
                          } else {
                            onChange({ legType: lt });
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl text-xs font-semibold transition-all"
                        style={{
                          background: active ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.05)",
                          color: active ? "var(--club-primary)" : "rgba(255,255,255,0.3)",
                          border: active ? "1px solid rgba(var(--club-primary-rgb),0.35)" : "1px solid rgba(255,255,255,0.06)",
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {/* Second leg aggregate banner */}
                {draft.legType === "second_leg" && draft.firstLegInfo && (
                  <div
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs"
                    style={{ background: "rgba(var(--club-primary-rgb),0.08)", border: "1px solid rgba(var(--club-primary-rgb),0.2)" }}
                  >
                    <span style={{ color: "var(--club-primary)" }}>🔗 {t.secondLegAggregateLabel}:</span>
                    <span className="text-white font-bold tabular-nums">
                      {draft.firstLegInfo.myScore} – {draft.firstLegInfo.opponentScore}
                    </span>
                    <span className="text-white/40">vs {draft.firstLegInfo.opponent}</span>
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.tablePositionLabel}</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={draft.tablePosition}
                  onChange={(e) => onChange({ tablePosition: e.target.value })}
                  placeholder={t.tablePHEx}
                  className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none glass"
                  style={{ border: "1px solid rgba(255,255,255,0.08)" }}
                />
              </div>
            </div>
          </div>

          {/* Escalação */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-white/40 text-xs font-medium uppercase tracking-wider">
                {t.startersLabel} ({draft.starterIds.length})
              </p>
              <div className="flex items-center gap-2">
                {/* Auto-fill */}
                <button
                  type="button"
                  onClick={handleAutoFill}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200"
                  style={{ background: "rgba(var(--club-primary-rgb),0.12)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.2)" }}
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  {t.autoFill}
                </button>

                {/* Mode toggle: campinho ↔ lista */}
                <button
                  type="button"
                  onClick={() => setLineupMode((m) => m === "campinho" ? "lista" : "campinho")}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200"
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    color: "rgba(255,255,255,0.5)",
                    border: "1px solid rgba(255,255,255,0.1)",
                  }}
                  title={lineupMode === "campinho" ? t.viewLista : t.viewCampinho}
                >
                  {lineupMode === "campinho" ? (
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <rect x="3" y="3" width="18" height="18" rx="2" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="12" y1="3" x2="12" y2="21" strokeLinecap="round" />
                      <line x1="3" y1="12" x2="21" y2="12" strokeLinecap="round" />
                    </svg>
                  )}
                </button>

                {/* Add button (lista mode only) */}
                {lineupMode === "lista" && (
                  <button
                    type="button"
                    onClick={() => setPickerMode((m) => m === "starter" ? null : "starter")}
                    className="w-8 h-8 rounded-xl flex items-center justify-center font-black text-lg transition-all duration-200"
                    style={{
                      background: pickerMode === "starter" ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.06)",
                      color: pickerMode === "starter" ? "var(--club-primary)" : "rgba(255,255,255,0.5)",
                      border: pickerMode === "starter" ? "1px solid rgba(var(--club-primary-rgb),0.4)" : "1px solid rgba(255,255,255,0.08)",
                    }}
                    title={t.addStarterTitle}
                  >
                    +
                  </button>
                )}
              </div>
            </div>

            {allPlayers.length === 0 && (
              <div
                className="rounded-2xl p-4 space-y-1"
                style={{ background: "rgba(251,146,60,0.08)", border: "1px solid rgba(251,146,60,0.3)" }}
              >
                <p className="text-sm font-bold" style={{ color: "#fb923c" }}>⚠️ {t.emptySquadTitle}</p>
                <p className="text-white/50 text-xs leading-relaxed">{t.emptySquadHint}</p>
              </div>
            )}

            {/* Bulk upload: whole-squad performance screenshots read by AI */}
            {orderedForScan.length > 0 && !isPes && (
              <button
                type="button"
                onClick={() => setShowBatchScanner(true)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all"
                style={{ background: "rgba(var(--club-primary-rgb),0.08)", border: "1.5px dashed rgba(var(--club-primary-rgb),0.35)", color: "var(--club-primary)" }}
              >
                🖼️ {lang === "en" ? "Player performance — bulk screenshot upload" : lang === "es" ? "Rendimiento de los jugadores — envío masivo de capturas" : lang === "de" ? "Spielerleistung — Screenshots im Stapel hochladen" : "Desempenho dos jogadores — enviar capturas em massa"}
              </button>
            )}

            {showBatchScanner && (
              <BatchStatScanner
                players={orderedForScan
                  .map((pid) => {
                    const p = allPlayers.find((pl) => pl.id === pid);
                    return p ? { id: p.id, name: p.name, isGK: getPlayerSector(p.id) === "GOL" } : null;
                  })
                  .filter((p): p is { id: number; name: string; isGK: boolean } => p !== null)}
                isHome={statsHome}
                onApply={(patches, teamStats) => {
                  for (const [pid, patch] of Object.entries(patches)) {
                    updatePlayerStats(Number(pid), patch);
                  }
                  if (teamStats) onChange(teamStats as Partial<MatchDraft>);
                  setShowBatchScanner(false);
                }}
                onClose={() => setShowBatchScanner(false)}
              />
            )}

            {/* ============ LISTA MODE ============ */}
            {lineupMode === "lista" && (
              <>
                {pickerMode === "starter" && (
                  <PlayerPicker
                    allPlayers={pickerPlayers}
                    usedIds={usedIds}
                    onSelect={(p) => addPlayer(p, false)}
                    onClose={() => setPickerMode(null)}
                  />
                )}

                {draft.starterIds.length === 0 && pickerMode !== "starter" && (
                  <div
                    className="flex items-center justify-center py-6 rounded-2xl"
                    style={{ border: "1px dashed rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.01)" }}
                  >
                    <p className="text-white/20 text-sm">{t.noStarters}</p>
                  </div>
                )}

                <div className="space-y-2">
                  {(["GOL", "DEF", "MID", "ATA"] as const).map((sector) => {
                    const sectorIds = draft.starterIds.filter((id) => getPlayerSector(id) === sector);
                    if (sectorIds.length === 0) return null;
                    return (
                      <div key={sector}>
                        <div className="flex items-center gap-2 mb-1.5 mt-1">
                          <span className="text-white/25 text-[10px] font-bold tracking-widest">{sector}</span>
                          <div className="flex-1 h-px" style={{ background: "rgba(255,255,255,0.05)" }} />
                        </div>
                        <div className="space-y-2">
                          {sectorIds.map((id) => {
                            const player = allPlayers.find((p) => p.id === id);
                            const stats = draft.playerStats[id];
                            if (!player || !stats) return null;
                            const assistCount = Object.values(draft.playerStats).reduce((n, ps) =>
                              n + (ps.goals ?? []).filter((g) => g.assistPlayerId === id).length, 0);
                            return (
                              <PlayerLineupRow
                                key={id}
                                player={player}
                                stats={stats}
                                isSub={false}
                                allParticipants={allParticipants}
                                allUnused={allUnusedForSub(id)}
                                subBenchPlayers={benchPlayers.length > 0 || notRelatedPlayers.length > 0 ? [...benchPlayers, ...notRelatedPlayers] : undefined}
                                assistCount={assistCount}
                                onUpdate={(patch) => updatePlayerStats(id, patch)}
                                onRemove={() => removePlayer(id)}
                                onSubPlayerAdded={handleSubPlayerAdded}
                                externalScannerOpen={scannerTriggerPlayerId === id}
                                onExternalScannerHandled={() => setScannerTriggerPlayerId(null)}
                                nextPlayerName={(() => { const idx = orderedForScan.indexOf(id); const nid = orderedForScan[idx + 1]; return nid != null ? (allPlayers.find(p => p.id === nid)?.name ?? undefined) : undefined; })()}
                                onNextPlayer={(() => { const idx = orderedForScan.indexOf(id); const nid = orderedForScan[idx + 1]; return nid != null ? () => setScannerTriggerPlayerId(nid) : undefined; })()}
                                scanQueuePos={(() => { const idx = orderedForScan.indexOf(id); return idx >= 0 ? { current: idx + 1, total: orderedForScan.length } : undefined; })()}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* ============ CAMPINHO MODE ============ */}
            {lineupMode === "campinho" && (
              <div className="space-y-3">
                {/* Formation selector */}
                <div className="flex items-center gap-2">
                  <span className="text-white/35 text-xs flex-shrink-0">Formação</span>
                  <select
                    value={pitchFormation}
                    onChange={(e) => handlePitchFormationChange(e.target.value as FormationKey)}
                    className="flex-1 px-2.5 py-1.5 rounded-xl text-white text-sm focus:outline-none"
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" }}
                  >
                    {getFormationGroupsByLang(lang).map((group) => (
                      <optgroup key={group.label} label={group.label} style={{ background: "#0c0c14" }}>
                        {group.formations.map((f) => (
                          <option key={f.key} value={f.key} style={{ background: "#0c0c14" }}>{f.label}</option>
                        ))}
                      </optgroup>
                    ))}
                    {customFormations.length > 0 && (
                      <optgroup label="Personalizada" style={{ background: "#0c0c14" }}>
                        {customFormations.map((cf) => (
                          <option key={cf.id} value={customFormationKey(cf.id)} style={{ background: "#0c0c14" }}>{cf.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {showFormationEditor && (
                  <CustomFormationEditor
                    careerId={careerId}
                    baseFormation={pitchFormation}
                    players={playersWithOverrides}
                    starterIds={pitchSlots.map((id) => id ?? 0)}
                    editing={customFormations.find((cf) => customFormationKey(cf.id) === pitchFormation) ?? null}
                    onClose={() => setShowFormationEditor(false)}
                    onSaved={handleFormationSaved}
                  />
                )}

                {/* Pitch + bench side by side */}
                <div className="flex gap-2" style={{ height: "min(43vh, 290px)" }}>
                  {/* Pitch — left (wrapper for floating controls) */}
                  <div className="relative h-full flex-shrink-0">
                    <FootballPitch
                      players={allPlayers}
                      starterIds={pitchSlots}
                      formation={pitchFormation}
                      ratings={Object.fromEntries(
                        Object.entries(draft.playerStats)
                          .filter(([, s]) => s.rating > 0)
                          .map(([id, s]) => [Number(id), s.rating])
                      )}
                      onEmptySlotClick={(slotIdx) => {
                        if (pitchSwapMode) { setPitchSwapMode(false); setPitchSelectedId(null); return; }
                        setPitchSelectedId(null);
                        setPitchPendingSlot((prev) => prev === slotIdx ? null : slotIdx);
                      }}
                      onPlayerClick={(player) => {
                        if (pitchSwapMode) { handlePitchSwap(player.id); return; }
                        setPitchPendingSlot(null);
                        setPitchSelectedId((prev) => prev === player.id ? null : player.id);
                      }}
                      highlightedPlayerId={pitchSelectedId ?? undefined}
                      pendingSlotIndex={pitchPendingSlot}
                      className="h-full w-auto"
                    />

                    {/* Small pencil — top-left, opens the free-drag formation editor */}
                    <button
                      type="button"
                      onClick={() => setShowFormationEditor(true)}
                      className="absolute top-1.5 left-1.5 flex items-center justify-center w-6 h-6 rounded-md transition-all z-10"
                      style={{
                        background: "rgba(0,0,0,0.55)",
                        border: "1px solid rgba(255,255,255,0.15)",
                        color: "rgba(255,255,255,0.7)",
                        backdropFilter: "blur(6px)",
                      }}
                      title="Editar formação"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>

                    {/* Floating swap button — anchored to pitch top-right */}
                    {pitchSelectedId !== null && !swapChoicePending && (
                      <button
                        type="button"
                        onClick={() => setPitchSwapMode((m) => !m)}
                        className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all z-10"
                        style={{
                          background: pitchSwapMode ? "rgba(var(--club-primary-rgb),0.25)" : "rgba(0,0,0,0.55)",
                          border: pitchSwapMode ? "1px solid rgba(var(--club-primary-rgb),0.6)" : "1px solid rgba(255,255,255,0.15)",
                          color: pitchSwapMode ? "var(--club-primary)" : "rgba(255,255,255,0.6)",
                          backdropFilter: "blur(6px)",
                        }}
                        title={t.swapTooltip}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M7 16V4m0 0L3 8m4-4l4 4" />
                          <path d="M17 8v12m0 0l4-4m-4 4l-4-4" />
                        </svg>
                        {pitchSwapMode ? t.swapWaiting : t.swapTitle}
                      </button>
                    )}

                    {/* Swap choice popup — covers pitch area only */}
                    {swapChoicePending && (() => {
                      const pitchPlayer = allPlayers.find((p) => p.id === swapChoicePending.pitchPlayerId);
                      const benchPlayer = allPlayers.find((p) => p.id === swapChoicePending.benchPlayerId);
                      return (
                        <div className="absolute inset-0 flex items-center justify-center z-20" style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)", borderRadius: 12 }}>
                          <div className="rounded-2xl p-4 flex flex-col gap-3 w-48" style={{ background: "rgba(15,15,25,0.97)", border: "1px solid rgba(255,255,255,0.12)" }}>
                            <p className="text-white/70 text-xs font-semibold text-center leading-tight">
                              {pitchPlayer?.name.split(" ").pop()} ↔ {benchPlayer?.name.split(" ").pop()}
                            </p>
                            {!swapSubAskMinute ? (
                              <>
                                <p className="text-white/30 text-[10px] text-center -mt-1">{t.swapHowQuestion}</p>
                                <button
                                  type="button"
                                  onClick={handleSwapRotation}
                                  className="w-full py-2 rounded-xl text-xs font-bold transition-all"
                                  style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}
                                >
                                  {t.swapRotation}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleSwapSub}
                                  className="w-full py-2 rounded-xl text-xs font-bold transition-all"
                                  style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.7)", border: "1px solid rgba(255,255,255,0.1)" }}
                                >
                                  {t.swapSubstitution}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setSwapChoicePending(null); setSwapSubAskMinute(false); }}
                                  className="text-white/25 text-[10px] text-center hover:text-white/50 transition-colors"
                                >
                                  {t.cancelLabel}
                                </button>
                              </>
                            ) : (
                              <>
                                <p className="text-white/40 text-[10px] text-center -mt-1">{t.swapSubMinuteQuestion}</p>
                                <NumericInput
                                  value={swapSubMinuteEntry}
                                  onChange={(v) => setSwapSubMinuteEntry(v)}
                                  min={1}
                                  max={120}
                                  placeholder={t.minutePH}
                                  className="w-full text-center text-lg font-bold"
                                />
                                <button
                                  type="button"
                                  onClick={handleSwapSubConfirm}
                                  className="w-full py-2 rounded-xl text-xs font-bold transition-all"
                                  style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.85)", border: "1px solid rgba(255,255,255,0.15)" }}
                                >
                                  {t.swapSubConfirm}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSwapSubAskMinute(false)}
                                  className="text-white/25 text-[10px] text-center hover:text-white/50 transition-colors"
                                >
                                  {t.cancelLabel}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Bench (relacionados) — right */}
                  <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
                    {(() => {
                      const slotPos = pitchPendingSlot !== null
                        ? sectorForSlotIndex(pitchPendingSlot, pitchFormation)
                        : pitchSelectedId !== null && pitchSlots.includes(pitchSelectedId)
                          ? getPlayerSector(pitchSelectedId)
                          : null;
                      const posColor = slotPos ? POS_COLOR_BADGE[slotPos] : null;
                      const available = benchPlayers.filter((p) => !usedIds.has(p.id));
                      const priPlayers = slotPos ? available.filter((p) => p.positionPtBr === slotPos) : [];
                      const otherPlayers = slotPos ? available.filter((p) => p.positionPtBr !== slotPos) : available;
                      const usedPlayers = benchPlayers.filter((p) => usedIds.has(p.id));
                      const availableNR = notRelatedPlayers.filter((p) => !usedIds.has(p.id));
                      const priNR = slotPos ? availableNR.filter((p) => p.positionPtBr === slotPos) : [];
                      const otherNR = slotPos ? availableNR.filter((p) => p.positionPtBr !== slotPos) : availableNR;
                      const usedNR = notRelatedPlayers.filter((p) => usedIds.has(p.id));
                      const totalAvailable = available.length + availableNR.length;

                      const renderBenchBtn = (p: SquadPlayer) => {
                        const isUsed = usedIds.has(p.id);
                        const isSelected = pitchSelectedId === p.id;
                        const isSwapTarget = pitchSwapMode && !isUsed && !isSelected;
                        const isPriority = slotPos !== null && p.positionPtBr === slotPos && !isUsed;
                        const isElencoStarter = elencoStarterIds.has(p.id);
                        const badgeColor = POS_COLOR_BADGE[p.positionPtBr];
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={isUsed}
                            onClick={() => {
                              if (isUsed) return;
                              if (pitchSwapMode) { handlePitchSwap(p.id); return; }
                              if (pitchPendingSlot !== null) { handlePitchAssign(pitchPendingSlot, p); return; }
                              setPitchSelectedId((prev) => prev === p.id ? null : p.id);
                            }}
                            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all text-left"
                            style={{
                              background: isUsed ? "rgba(255,255,255,0.02)" : isSelected ? "rgba(var(--club-primary-rgb),0.18)" : isSwapTarget ? "rgba(var(--club-primary-rgb),0.10)" : isPriority ? `${posColor}18` : isElencoStarter && !isUsed ? "rgba(255,255,255,0.05)" : slotPos ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.04)",
                              border: isSelected ? "1px solid rgba(var(--club-primary-rgb),0.5)" : isSwapTarget ? "1px solid rgba(var(--club-primary-rgb),0.35)" : isPriority ? `1px solid ${posColor}44` : isElencoStarter && !isUsed ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(255,255,255,0.06)",
                              opacity: isUsed ? 0.3 : slotPos && !isPriority && !isElencoStarter && !isUsed ? 0.45 : 1,
                            }}
                          >
                            {p.photo ? (
                              <img src={p.photo} alt="" width={20} height={20} style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                            ) : (
                              <div style={{ width: 20, height: 20, borderRadius: "50%", background: "rgba(255,255,255,0.1)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 7, fontWeight: 900, color: "rgba(255,255,255,0.4)" }}>
                                {p.name.split(" ").slice(0, 2).map((w) => w[0]).join("")}
                              </div>
                            )}
                            <span className="flex-1 text-[10px] font-semibold text-white/70 truncate leading-tight">
                              {p.name.split(" ").pop()}
                            </span>
                            {isElencoStarter && !isUsed && (
                              <span className="text-[7px] font-bold flex-shrink-0 px-1 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.4)", letterSpacing: "0.05em" }}>
                                T
                              </span>
                            )}
                            <span className="text-[8px] font-bold flex-shrink-0 px-1 py-0.5 rounded"
                              style={{ background: badgeColor ? `${badgeColor}22` : "rgba(255,255,255,0.07)", color: badgeColor ?? "rgba(255,255,255,0.3)" }}>
                              {p.positionPtBr}
                            </span>
                          </button>
                        );
                      };

                      return (
                        <>
                          <p className="text-white/25 text-[9px] font-bold tracking-widest uppercase mb-1.5 flex-shrink-0">
                            {slotPos ? (
                              <><span style={{ color: posColor ?? undefined }}>{slotPos}</span>{" · "}{t.benchLabel}</>
                            ) : t.benchLabel} ({totalAvailable})
                          </p>
                          <div className="overflow-y-auto flex-1 space-y-1 pr-0.5">
                            {benchPlayers.length === 0 && notRelatedPlayers.length === 0 ? (
                              <p className="text-white/15 text-[10px] text-center py-4">{t.noRelated}</p>
                            ) : (
                              <>
                                {priPlayers.map(renderBenchBtn)}
                                {priPlayers.length > 0 && otherPlayers.length > 0 && (
                                  <div className="py-0.5 flex items-center gap-1.5">
                                    <div className="flex-1 h-px bg-white/10" />
                                  </div>
                                )}
                                {otherPlayers.map(renderBenchBtn)}
                                {usedPlayers.map(renderBenchBtn)}
                                {usedNR.map(renderBenchBtn)}
                                {(availableNR.length > 0 || usedNR.length > 0) && (benchPlayers.length > 0 || usedPlayers.length > 0) && (
                                  <div className="py-0.5 flex items-center gap-1.5">
                                    <div className="flex-1 h-px bg-white/[0.04]" />
                                  </div>
                                )}
                                {priNR.map(renderBenchBtn)}
                                {priNR.length > 0 && otherNR.length > 0 && (
                                  <div className="py-0.5 flex items-center gap-1.5">
                                    <div className="flex-1 h-px bg-white/10" />
                                  </div>
                                )}
                                {otherNR.map(renderBenchBtn)}
                              </>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Player picker for pending slot (fallback when no bench players) */}
                {pitchPendingSlot !== null && benchPlayers.filter((p) => !usedIds.has(p.id)).length === 0 && notRelatedPlayers.filter((p) => !usedIds.has(p.id)).length === 0 && (
                  <PlayerPicker
                    allPlayers={pickerPlayers}
                    usedIds={usedIds}
                    onSelect={(player) => handlePitchAssign(pitchPendingSlot, player)}
                    onClose={() => setPitchPendingSlot(null)}
                    priorityPosition={sectorForSlotIndex(pitchPendingSlot, pitchFormation)}
                  />
                )}

                {/* Selected player stats */}
                {pitchSelectedId !== null && (() => {
                  const player = allPlayers.find((p) => p.id === pitchSelectedId);
                  const stats = draft.playerStats[pitchSelectedId];
                  if (!player || !stats) return null;
                  const assistCount = Object.values(draft.playerStats).reduce((n, ps) =>
                    n + (ps.goals ?? []).filter((g) => g.assistPlayerId === pitchSelectedId).length, 0);
                  return (
                    <div
                      className="rounded-2xl overflow-hidden"
                      style={{ border: "1px solid rgba(var(--club-primary-rgb),0.25)", background: "rgba(var(--club-primary-rgb),0.04)" }}
                    >
                      <PlayerLineupRow
                        key={`pitch-${pitchSelectedId}`}
                        player={player}
                        stats={stats}
                        isSub={false}
                        allParticipants={allParticipants}
                        allUnused={allUnusedForSub(pitchSelectedId)}
                        subBenchPlayers={benchPlayers.length > 0 || notRelatedPlayers.length > 0 ? [...benchPlayers, ...notRelatedPlayers] : undefined}
                        assistCount={assistCount}
                        onUpdate={(patch) => updatePlayerStats(pitchSelectedId, patch)}
                        onRemove={() => handlePitchRemove(pitchSelectedId)}
                        onSubPlayerAdded={handleSubPlayerAdded}
                        externalScannerOpen={scannerTriggerPlayerId === pitchSelectedId}
                        onExternalScannerHandled={() => setScannerTriggerPlayerId(null)}
                        nextPlayerName={(() => { const idx = orderedForScan.indexOf(pitchSelectedId); const nid = orderedForScan[idx + 1]; return nid != null ? (allPlayers.find(p => p.id === nid)?.name ?? undefined) : undefined; })()}
                        onNextPlayer={(() => { const idx = orderedForScan.indexOf(pitchSelectedId); const nid = orderedForScan[idx + 1]; return nid != null ? () => setScannerTriggerPlayerId(nid) : undefined; })()}
                        scanQueuePos={(() => { const idx = orderedForScan.indexOf(pitchSelectedId); return idx >= 0 ? { current: idx + 1, total: orderedForScan.length } : undefined; })()}
                      />
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Substitutos */}
            <div className="flex items-center justify-between pt-1">
              <p className="text-white/40 text-xs font-medium uppercase tracking-wider">
                {t.subsLabel} ({draft.subIds.length})
              </p>
              <button
                type="button"
                onClick={() => setPickerMode((m) => m === "sub" ? null : "sub")}
                className="w-8 h-8 rounded-xl flex items-center justify-center font-black text-lg transition-all duration-200"
                style={{
                  background: pickerMode === "sub" ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.06)",
                  color: pickerMode === "sub" ? "var(--club-primary)" : "rgba(255,255,255,0.5)",
                  border: pickerMode === "sub" ? "1px solid rgba(var(--club-primary-rgb),0.4)" : "1px solid rgba(255,255,255,0.08)",
                }}
                title={t.addSubTitle}
              >
                +
              </button>
            </div>

            {pickerMode === "sub" && (
              <PlayerPicker
                allPlayers={pickerPlayers}
                usedIds={usedIds}
                onSelect={(p) => addPlayer(p, true)}
                onClose={() => setPickerMode(null)}
              />
            )}

            <div className="space-y-2">
              {draft.subIds.map((id) => {
                const player = allPlayers.find((p) => p.id === id);
                const stats = draft.playerStats[id];
                if (!player || !stats) return null;
                const assistCount = Object.values(draft.playerStats).reduce((n, ps) =>
                  n + (ps.goals ?? []).filter((g) => g.assistPlayerId === id).length, 0);
                return (
                  <div key={id} className="space-y-1">
                    <PlayerLineupRow
                      player={player}
                      stats={stats}
                      isSub={true}
                      allParticipants={allParticipants}
                      allUnused={allUnusedForSub(id)}
                      assistCount={assistCount}
                      onUpdate={(patch) => updatePlayerStats(id, patch)}
                      onRemove={() => removePlayer(id)}
                    />
                    <button
                      type="button"
                      onClick={() => promoteToStarter(id)}
                      className="ml-2 px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors"
                      style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.08)" }}
                      title={lang === "en" ? "Move to the starting eleven, keeping his numbers" : "Passar para os titulares, mantendo os números dele"}
                    >
                      {lang === "en" ? "↑ Starter" : lang === "de" ? "↑ Startelf" : "↑ Titular"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Gols do adversário */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-white/40 text-xs font-medium uppercase tracking-wider">
                  ⚽ {t.opponentGoalsLabel} {draft.opponent || t.opponent}
                </label>
                <button
                  type="button"
                  onClick={() => onChange({ opponentGoals: [...draft.opponentGoals, { id: generateGoalId(), minute: 0, playerName: undefined }], opponentScore: draft.opponentScore + 1 })}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
                  style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.6)" }}
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  {t.addGoalBtn}
                </button>
              </div>
              {draft.opponentGoals.length > 0 && (
                <div className="space-y-2">
                  {draft.opponentGoals.map((g, idx) => (
                    <OpponentGoalEditor
                      key={g.id}
                      goal={g}
                      index={idx}
                      opponentName={draft.opponent}
                      globalPlayers={globalPlayers}
                      onChange={(updated) => onChange({ opponentGoals: draft.opponentGoals.map((og, i) => i === idx ? updated : og) })}
                      onRemove={() => onChange({ opponentGoals: draft.opponentGoals.filter((_, i) => i !== idx), opponentScore: Math.max(0, draft.opponentScore - 1) })}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* MOTM */}
            <div className="space-y-1.5 pt-1">
              <label className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.motmLabel}</label>
              <MotmAutocomplete
                playerId={draft.motmPlayerId}
                playerName={draft.motmPlayerName}
                allPlayers={globalPlayers ?? allPlayers}
                globalSearch
                onChange={(val) => onChange({ motmPlayerId: val.playerId, motmPlayerName: val.playerName })}
              />
            </div>
          </div>

          {/* Estatísticas da partida */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.matchStatsSection}</p>
              <div className="flex items-center gap-2">
                {/* Mode toggle */}
                <div className="flex rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
                  {(["simples", "completo"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTeamStatsMode(mode)}
                      className="px-2.5 py-1 text-[11px] font-semibold transition-all capitalize"
                      style={teamStatsMode === mode
                        ? { background: "var(--club-primary)", color: "#fff" }
                        : { background: "transparent", color: "rgba(255,255,255,0.35)" }}
                    >
                      {mode === "simples" ? "Simples" : "Completo"}
                    </button>
                  ))}
                </div>
                {!isPes && <button
                  type="button"
                  onClick={() => setShowTeamScanner(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
                  style={{ background: "rgba(var(--club-primary-rgb),0.12)", border: "1px solid rgba(var(--club-primary-rgb),0.25)", color: "var(--club-primary)" }}
                >
                  📸 Escanear
                </button>}
              </div>
            </div>
            <div
              className="rounded-2xl p-4 space-y-4"
              style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              {/* Column headers — same order as the score row above */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <p className="text-center text-xs font-semibold truncate" style={statsHome ? { color: "var(--club-primary)" } : { color: "rgba(255,255,255,0.35)" }}>
                  {statsHome ? clubName : (draft.opponent || t.opponent)}
                </p>
                <span className="w-20" />
                <p className="text-center text-xs font-semibold truncate" style={statsHome ? { color: "rgba(255,255,255,0.35)" } : { color: "var(--club-primary)" }}>
                  {statsHome ? (draft.opponent || t.opponent) : clubName}
                </p>
              </div>
              {/* Finalizações — always visible */}
              <TeamStatInputRow
                label="Finalizações"
                isHome={statsHome}
                mine={draft.myShots}
                opp={draft.opponentShots}
                onMine={(v) => onChange({ myShots: v ?? 0 })}
                onOpp={(v) => onChange({ opponentShots: v ?? 0 })}
              />
              {/* Completo-only fields */}
              {teamStatsMode === "completo" && (<>
                <TeamStatInputRow
                  label="Tent. passe"
                  isHome={statsHome}
                  mine={draft.myPassAttempts}
                  opp={draft.opponentPassAttempts}
                  onMine={(v) => onChange({ myPassAttempts: v })}
                  onOpp={(v) => onChange({ opponentPassAttempts: v })}
                />
                <TeamStatInputRow
                  label="Precisão passe"
                  isHome={statsHome}
                  suffix="%"
                  max={100}
                  mine={draft.myPassAccuracy}
                  opp={draft.opponentPassAccuracy}
                  onMine={(v) => onChange({ myPassAccuracy: v != null ? Math.min(100, v) : undefined })}
                  onOpp={(v) => onChange({ opponentPassAccuracy: v != null ? Math.min(100, v) : undefined })}
                />
                <TeamStatInputRow
                  label="Divididas"
                  isHome={statsHome}
                  mine={draft.myDuels}
                  opp={draft.opponentDuels}
                  onMine={(v) => onChange({ myDuels: v })}
                  onOpp={(v) => onChange({ opponentDuels: v })}
                />
              </>)}
              {/* Posse de bola — always visible */}
              <div className="border-t pt-3" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-white/40 text-xs">{t.possessionSection}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold tabular-nums" style={statsHome ? { color: "var(--club-primary)" } : { color: "rgba(255,255,255,0.4)" }}>
                        {statsHome ? draft.possessionPct : 100 - draft.possessionPct}%
                      </span>
                      <span className="text-xs" style={statsHome ? { color: "rgba(255,255,255,0.25)" } : { color: "var(--club-primary)" }}>
                        — {statsHome ? 100 - draft.possessionPct : draft.possessionPct}%
                      </span>
                    </div>
                  </div>
                  <div className="relative h-4 rounded-full" style={{ background: "rgba(255,255,255,0.07)" }}>
                    <div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{
                        width: `${statsHome ? draft.possessionPct : 100 - draft.possessionPct}%`,
                        background: statsHome ? "var(--club-primary)" : "rgba(255,255,255,0.25)",
                        opacity: 0.8,
                      }}
                    />
                    <input
                      type="range" min={0} max={100} step={1}
                      value={statsHome ? draft.possessionPct : 100 - draft.possessionPct}
                      onChange={(e) => {
                        const left = Number(e.target.value);
                        onChange({ possessionPct: statsHome ? left : 100 - left });
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <div className="flex justify-between text-xs text-white/20">
                    <span>{statsHome ? clubName : (draft.opponent || t.opponent)}</span>
                    <span>{statsHome ? (draft.opponent || t.opponent) : clubName}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {showTeamScanner && (
            <TeamStatsScanner
              isHome={statsHome}
              clubName={clubName}
              opponentName={draft.opponent}
              onConfirm={(patch) => {
                onChange(patch as Partial<MatchDraft>);
                setShowTeamScanner(false);
              }}
              onClose={() => setShowTeamScanner(false)}
            />
          )}

          {/* Observações */}
          <div className="space-y-2">
            <p className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.observationsSection}</p>
            <textarea
              value={draft.observations}
              onChange={(e) => onChange({ observations: e.target.value })}
              placeholder={t.observationsPlaceholder}
              rows={4}
              className="w-full px-3.5 py-3 rounded-2xl text-white text-sm focus:outline-none resize-none glass leading-relaxed"
              style={{
                border: "1px solid rgba(255,255,255,0.08)",
                background: "rgba(255,255,255,0.03)",
                color: "rgba(255,255,255,0.8)",
                caretColor: "var(--club-primary)",
              }}
            />
            <p className="text-white/20 text-xs">{t.observationsSub}</p>
          </div>

          <div className="h-1" />
        </div>

        {/* Footer */}
        <div
          className="flex-shrink-0 px-5 py-4"
          style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }}
        >
          {!canSave && (
            <p className="text-white/30 text-xs text-center mb-2">{t.missingOpponent}</p>
          )}
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canSave || saving}
            className="w-full py-3.5 rounded-2xl font-black text-sm text-white transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed disabled:scale-100"
            style={{ background: canSave ? "var(--club-gradient)" : "rgba(255,255,255,0.08)" }}
          >
            {saving ? (isEditMode ? t.updating : t.saving) : (isEditMode ? t.updateMatch : t.saveMatch)}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
