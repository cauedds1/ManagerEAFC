import { useMemo, useState, useCallback, useEffect } from "react";
import { getMatches } from "@/lib/matchStorage";
import type { SquadPlayer } from "@/lib/squadCache";
import {
  getInjuries,
  upsertInjury,
  releaseInjury,
  updateInjuryName,
  injuryIdForOccurrence,
  manualInjuryId,
  daysBetween,
  type InjuryRecord,
} from "@/lib/injuryStorage";
import { useLang } from "@/hooks/useLang";
import { CLUBE } from "@/lib/i18n";
import { SectionHelp } from "./SectionHelp";

interface Props {
  careerId: string;
  seasonId: string;
  allPlayers: SquadPlayer[];
  isReadOnly?: boolean;
}

function PlayerPhoto({ src, name }: { src: string; name: string }) {
  const [err, setErr] = useState(!src);
  return (
    <div
      className="w-9 h-9 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center"
      style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}
    >
      {!err ? (
        <img src={src} alt={name} className="w-9 h-9 object-cover" onError={() => setErr(true)} />
      ) : (
        <svg viewBox="0 0 40 40" className="w-6 h-6 text-white/15" fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M4 36c0-8.837 7.163-16 16-16s16 7.163 16 16" />
        </svg>
      )}
    </div>
  );
}

function fmtDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  if (!year || !month || !day) return dateStr;
  return `${day}/${month}/${year}`;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function useInjuries(seasonId: string) {
  const [injuries, setInjuries] = useState<InjuryRecord[]>(() => getInjuries(seasonId));
  const reload = useCallback(() => setInjuries(getInjuries(seasonId)), [seasonId]);
  return { injuries, reload };
}

function syncInjuriesFromMatches(seasonId: string): void {
  const matches = getMatches(seasonId);
  const existingIds = new Set(getInjuries(seasonId).map((r) => r.id));
  const toAdd: InjuryRecord[] = [];

  for (const m of matches) {
    for (const [idStr, ps] of Object.entries(m.playerStats)) {
      if (!ps.injured) continue;
      const playerId = Number(idStr);
      const id = injuryIdForOccurrence(m.id, playerId);
      if (!existingIds.has(id)) {
        existingIds.add(id);
        toAdd.push({
          id,
          playerId,
          injuryName: "",
          matchDate: m.date,
          matchId: m.id,
          opponent: m.opponent,
          minute: ps.injuryMinute,
          createdAt: m.createdAt,
        });
      }
    }
  }

  for (const record of toAdd) {
    upsertInjury(seasonId, record);
  }
}

function ReleaseModal({
  injury,
  playerName,
  onConfirm,
  onClose,
}: {
  injury: InjuryRecord;
  playerName: string;
  onConfirm: (date: string) => void;
  onClose: () => void;
}) {
  const [lang] = useLang();
  const t = CLUBE[lang];
  const [date, setDate] = useState(todayISO());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-5"
        style={{ background: "rgba(18,20,28,0.98)", border: "1px solid rgba(255,255,255,0.1)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="text-white font-bold text-base">{t.releaseModalTitle}</p>
          <p className="text-white/45 text-xs mt-1">
            {playerName} {t.releaseModalSubtitle}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-white/60 text-xs font-semibold">{t.releaseDateLabel}</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl text-white text-sm focus:outline-none"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
          />
          {injury.matchDate && date && (
            <p className="text-white/35 text-xs mt-0.5">
              {t.absentDays.replace("{n}", String(daysBetween(injury.matchDate, date)))}
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white/50 hover:text-white/70 transition-colors"
            style={{ background: "rgba(255,255,255,0.05)" }}
          >
            {t.cancel}
          </button>
          <button
            onClick={() => onConfirm(date)}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90"
            style={{ background: "rgba(34,197,94,0.18)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.3)" }}
          >
            {t.releaseBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

function ActiveInjuryCard({
  injury,
  player,
  seasonId,
  onUpdate,
  isReadOnly,
}: {
  injury: InjuryRecord;
  player: SquadPlayer | undefined;
  seasonId: string;
  onUpdate: () => void;
  isReadOnly?: boolean;
}) {
  const [lang] = useLang();
  const t = CLUBE[lang];
  const [nameInput, setNameInput] = useState(injury.injuryName);
  const [releasing, setReleasing] = useState(false);

  const name = player?.name ?? t.playerFallback.replace("{n}", String(injury.playerId));
  const photo = player?.photo ?? "";
  const pos = player?.positionPtBr;

  const handleNameBlur = () => {
    if (nameInput !== injury.injuryName) {
      updateInjuryName(seasonId, injury.id, nameInput);
      onUpdate();
    }
  };

  const handleRelease = (date: string) => {
    releaseInjury(seasonId, injury.id, date);
    setReleasing(false);
    onUpdate();
  };

  return (
    <>
      {releasing && (
        <ReleaseModal
          injury={injury}
          playerName={name}
          onConfirm={handleRelease}
          onClose={() => setReleasing(false)}
        />
      )}
      <div
        className="rounded-xl overflow-hidden"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(239,68,68,0.2)" }}
      >
        <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
          <PlayerPhoto src={photo} name={name} />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm text-white truncate">{name}</div>
            {pos && (
              <span
                className="text-xs font-bold px-1.5 py-0.5 rounded"
                style={{ background: "rgba(239,68,68,0.15)", color: "#f87171" }}
              >
                {pos}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="text-lg">🤕</span>
            <span className="text-xs font-semibold" style={{ color: "#f87171" }}>{t.injuredBadge}</span>
          </div>
        </div>

        <div className="px-4 py-3 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs text-white/40">
            <span>{fmtDate(injury.matchDate)}</span>
            {injury.opponent && <><span>•</span><span>vs {injury.opponent}</span></>}
            {injury.minute != null && (
              <>
                <span>•</span>
                <span>{injury.minute}'</span>
              </>
            )}
          </div>

          {!isReadOnly && (
          <div className="flex flex-col gap-1">
            <label className="text-white/40 text-xs">{t.injuryNameLabel}</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={handleNameBlur}
              placeholder={t.injuryNamePlaceholder}
              className="w-full px-3 py-2 rounded-lg text-white text-xs focus:outline-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
            />
          </div>
          )}

          {!isReadOnly && (
          <button
            onClick={() => setReleasing(true)}
            className="w-full py-2 rounded-lg text-xs font-bold transition-all hover:opacity-90 active:scale-98"
            style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80", border: "1px solid rgba(34,197,94,0.2)" }}
          >
            {t.releasePlayerBtn}
          </button>
          )}
        </div>
      </div>
    </>
  );
}

function HistoryCard({
  injury,
  player,
}: {
  injury: InjuryRecord;
  player: SquadPlayer | undefined;
}) {
  const [lang] = useLang();
  const t = CLUBE[lang];

  const name = player?.name ?? t.playerFallback.replace("{n}", String(injury.playerId));
  const photo = player?.photo ?? "";
  const pos = player?.positionPtBr;
  const days = injury.releasedAt ? daysBetween(injury.matchDate, injury.releasedAt) : null;

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <PlayerPhoto src={photo} name={name} />
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm text-white truncate">{name}</div>
          {pos && (
            <span
              className="text-xs font-bold px-1.5 py-0.5 rounded"
              style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.4)" }}
            >
              {pos}
            </span>
          )}
        </div>
        {days !== null && (
          <div className="flex-shrink-0 text-right">
            <span className="text-xs font-bold" style={{ color: "rgba(255,255,255,0.5)" }}>
              {days} {days === 1 ? t.daySingular : t.dayPlural}
            </span>
            <p className="text-white/25 text-xs">{t.awayFromGame}</p>
          </div>
        )}
      </div>

      <div
        className="px-4 pb-3 flex flex-col gap-1.5"
        style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}
      >
        {injury.injuryName && (
          <p className="text-white/60 text-xs font-semibold pt-2">🩹 {injury.injuryName}</p>
        )}
        <div className="flex items-center gap-3 text-xs text-white/30 pt-1">
          <span>{t.injuryRecord} {fmtDate(injury.matchDate)}{injury.opponent ? ` vs ${injury.opponent}` : ""}</span>
          {injury.minute != null && <span>• {injury.minute}'</span>}
        </div>
        {injury.releasedAt && (
          <div className="text-xs text-white/30">
            {t.releasedLabel} {fmtDate(injury.releasedAt)}
          </div>
        )}
      </div>
    </div>
  );
}

/** Injuries could only appear as a side effect of registering a match, which
 *  left no way to record one that happened in training or on international
 *  duty — users reported the feature as simply missing. */
function AddInjuryForm({
  allPlayers, injuredIds, onAdd, onCancel, t,
}: {
  allPlayers: SquadPlayer[];
  injuredIds: Set<number>;
  onAdd: (playerId: number, injuryName: string, date: string) => void;
  onCancel: () => void;
  t: Record<string, string>;
}) {
  const [playerId, setPlayerId] = useState<number | "">("");
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const available = useMemo(
    () => allPlayers.filter((p) => !injuredIds.has(p.id)).sort((a, b) => a.name.localeCompare(b.name)),
    [allPlayers, injuredIds],
  );

  const field = "w-full px-3 py-2 rounded-xl text-white text-sm focus:outline-none";
  const fieldStyle = { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", colorScheme: "dark" as const };

  return (
    <div
      className="mx-4 mt-2 rounded-2xl p-4 space-y-3"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}
    >
      <p className="text-white font-bold text-sm">🤕 {t.addInjuryTitle}</p>

      {available.length === 0 ? (
        <p className="text-white/40 text-xs">{t.addInjuryNoPlayers}</p>
      ) : (
        <>
          <select
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value ? Number(e.target.value) : "")}
            className={field}
            style={fieldStyle}
          >
            <option value="" style={{ background: "#0c0c14" }}>{t.addInjuryPickPlayer}</option>
            {available.map((p) => (
              <option key={p.id} value={p.id} style={{ background: "#0c0c14" }}>{p.name}</option>
            ))}
          </select>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.addInjuryNamePlaceholder}
            maxLength={60}
            className={field}
            style={fieldStyle}
          />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={field}
            style={fieldStyle}
          />
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white/50"
              style={{ background: "rgba(255,255,255,0.06)" }}
            >
              {t.addInjuryCancel}
            </button>
            <button
              type="button"
              disabled={playerId === "" || !name.trim()}
              onClick={() => onAdd(Number(playerId), name.trim(), date)}
              className="flex-1 py-2 rounded-xl text-xs font-bold text-white transition-all disabled:opacity-35"
              style={{ background: playerId !== "" && name.trim() ? "var(--club-primary)" : "rgba(255,255,255,0.1)" }}
            >
              {t.addInjurySave}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function LesoesView({ careerId: _careerId, seasonId, allPlayers, isReadOnly }: Props) {
  const [lang] = useLang();
  const t = CLUBE[lang];
  const [tab, setTab] = useState<"ativos" | "historico">("ativos");
  const [adding, setAdding] = useState(false);
  const { injuries, reload } = useInjuries(seasonId);

  const handleAddInjury = useCallback((playerId: number, injuryName: string, date: string) => {
    upsertInjury(seasonId, {
      id: manualInjuryId(),
      playerId,
      injuryName,
      matchDate: date,
      matchId: "",
      opponent: "",
      createdAt: Date.now(),
    });
    setAdding(false);
    reload();
  }, [seasonId, reload]);

  useEffect(() => {
    syncInjuriesFromMatches(seasonId);
    reload();
  }, [seasonId, reload]);

  const playerMap = useMemo(
    () => new Map(allPlayers.map((p) => [p.id, p])),
    [allPlayers],
  );

  const active = useMemo(
    () => injuries.filter((r) => !r.releasedAt).sort((a, b) => b.createdAt - a.createdAt),
    [injuries],
  );

  const history = useMemo(
    () => injuries.filter((r) => !!r.releasedAt).sort((a, b) => b.createdAt - a.createdAt),
    [injuries],
  );

  return (
    <div className="w-full flex flex-col">
      <div className="flex gap-1 items-center px-4 pt-3 pb-1">
        <SectionHelp section="lesoes" />
        {(["ativos", "historico"] as const).map((tabKey) => {
          const label =
            tabKey === "ativos"
              ? `${t.injuredTab}${active.length > 0 ? ` (${active.length})` : ""}`
              : t.historyTab;
          const isActive = tab === tabKey;
          return (
            <button
              key={tabKey}
              onClick={() => setTab(tabKey)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={{
                background: isActive ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.04)",
                color: isActive ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                border: isActive ? "1px solid rgba(var(--club-primary-rgb),0.35)" : "1px solid transparent",
              }}
            >
              {label}
            </button>
          );
        })}
        {!isReadOnly && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={{
              background: adding ? "rgba(255,255,255,0.06)" : "rgba(var(--club-primary-rgb),0.14)",
              color: adding ? "rgba(255,255,255,0.4)" : "var(--club-primary)",
              border: adding ? "1px solid transparent" : "1px solid rgba(var(--club-primary-rgb),0.3)",
            }}
          >
            {adding ? t.addInjuryCancel : `+ ${t.addInjuryBtn}`}
          </button>
        )}
      </div>

      {adding && !isReadOnly && (
        <AddInjuryForm
          allPlayers={allPlayers}
          injuredIds={new Set(active.map((i) => i.playerId))}
          onAdd={handleAddInjury}
          onCancel={() => setAdding(false)}
          t={t as unknown as Record<string, string>}
        />
      )}

      {tab === "ativos" && (
        <div className="px-4 pb-6 pt-2 flex flex-col gap-3">
          {active.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
              <span className="text-5xl">🏥</span>
              <p className="text-white/40 text-sm">{t.noActiveInjuries}</p>
              <p className="text-white/25 text-xs">{t.injuriesAutoNote}</p>
              {!isReadOnly && <p className="text-white/25 text-xs">{t.injuriesManualNote}</p>}
            </div>
          ) : (
            active.map((inj) => (
              <ActiveInjuryCard
                key={inj.id}
                injury={inj}
                player={playerMap.get(inj.playerId)}
                seasonId={seasonId}
                onUpdate={reload}
                isReadOnly={isReadOnly}
              />
            ))
          )}
        </div>
      )}

      {tab === "historico" && (
        <div className="px-4 pb-6 pt-2 flex flex-col gap-3">
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
              <span className="text-5xl">📋</span>
              <p className="text-white/40 text-sm">{t.noInjuryHistory}</p>
              <p className="text-white/25 text-xs">{t.injuryHistoryNote}</p>
            </div>
          ) : (
            history.map((inj) => (
              <HistoryCard
                key={inj.id}
                injury={inj}
                player={playerMap.get(inj.playerId)}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
