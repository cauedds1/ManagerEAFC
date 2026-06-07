import { useState, useMemo, useEffect, useRef, memo } from "react";
import { createPortal } from "react-dom";
import type { SquadResult, SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { PT_BR_TO_POSITION } from "@/lib/squadCache";
import type { TransferRecord } from "@/types/transfer";
import type { Career, Season } from "@/types/career";
import type { MatchRecord } from "@/types/match";
import { getMatches } from "@/lib/matchStorage";
import { aggregatePlayerStats, getAllPlayerOverrides } from "@/lib/playerStatsStorage";
import { syncSeasonFromDb } from "@/lib/dbSync";
import { ElencoView } from "./ElencoView";
import { BaseView } from "./BaseView";
import { BASE as BASE_I18N } from "@/lib/i18n";
import { countPlayerTrophies } from "@/lib/playerTrophies";
import { PlayerStatsTable } from "./PlayerStatsTable";
import { PlayerProfileModal } from "./PlayerProfileModal";
import { LesoesView } from "./LesoesView";
import { SequenciasView } from "./SequenciasView";
import { FinanceiroView } from "./FinanceiroView";
import { ClubStatsView } from "./ClubStatsView";
import { CompetitionResultsView } from "./CompetitionResultsView";
import { TrophyCabinetView } from "./TrophyCabinetView";
import { RecordesView } from "./RecordesView";
import { useLang } from "@/hooks/useLang";
import { CLUBE } from "@/lib/i18n";
import { SectionHelp } from "./SectionHelp";

export const FC_ELENCO_TAB_VIEWED_EVENT = "fc:elenco_tab_viewed";

type ClubeSubTab = "elenco" | "base" | "estatisticas" | "lesoes" | "sequencias" | "financeiro" | "competicoes" | "trofeus" | "recordes";
type StatsMiniTab = "jogadores" | "clube";

interface ClubeViewProps {
  careerId: string;
  seasonId: string;
  seasonLabel?: string;
  career: Career;
  seasons: Season[];
  squad: SquadResult | null;
  squadLoading: boolean;
  squadError: boolean;
  allPlayers: SquadPlayer[];
  historicalPlayers?: SquadPlayer[];
  formerPlayers?: SquadPlayer[];
  transfers: TransferRecord[];
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOverridesUpdated?: () => void;
  onPlayerRemoved?: () => void;
  onImportSquad?: (players: SquadPlayer[]) => void;
  onCustomPlayersChange?: (players: SquadPlayer[]) => void;
  onActiveSquadChange?: (players: SquadPlayer[]) => void;
  isReadOnly?: boolean;
  isFinalized?: boolean;
  finalizedPlayers?: SquadPlayer[];
  finalizedLeftIds?: Set<number>;
  finalizedSeasonStats?: Record<number, { matchesAsStarter: number; totalMinutes: number }>;
  isCustomClub?: boolean;
  isDemo?: boolean;
}

type SeqScope = "atual" | "todas";

function ScopeToggle({ scope, setScope, t }: { scope: SeqScope; setScope: (s: SeqScope) => void; t: typeof CLUBE["pt"] }) {
  return (
    <div className="flex rounded-xl overflow-hidden border border-white/10">
      {(["atual", "todas"] as SeqScope[]).map((s) => (
        <button
          key={s}
          onClick={() => setScope(s)}
          className="px-3 py-1.5 text-xs font-semibold transition-all"
          style={{
            background: scope === s ? "rgba(var(--club-primary-rgb),0.18)" : "rgba(255,255,255,0.04)",
            color: scope === s ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
          }}
        >
          {s === "atual" ? t.scopeCurrent : t.scopeAll}
        </button>
      ))}
    </div>
  );
}

export const ClubeView = memo(function ClubeView({
  careerId,
  seasonId,
  seasonLabel,
  career,
  seasons,
  squad,
  squadLoading,
  squadError,
  allPlayers,
  historicalPlayers,
  formerPlayers,
  transfers,
  onRefresh,
  onOpenSettings,
  onOverridesUpdated,
  onPlayerRemoved,
  onImportSquad,
  onCustomPlayersChange,
  onActiveSquadChange,
  isReadOnly,
  isFinalized,
  finalizedPlayers,
  finalizedLeftIds,
  finalizedSeasonStats,
  isCustomClub,
  isDemo,
}: ClubeViewProps) {
  const [lang] = useLang();
  const t = CLUBE[lang];

  const SUB_TABS = useMemo<{ id: ClubeSubTab; label: string; icon: string }[]>(() => [
    { id: "elenco",       label: t.tabSquad,    icon: "👥" },
    { id: "base",         label: BASE_I18N[lang].tabBase, icon: "🌱" },
    { id: "estatisticas", label: t.tabStats,    icon: "📊" },
    { id: "lesoes",       label: t.tabInjuries, icon: "🤕" },
    { id: "sequencias",   label: t.tabStreaks,  icon: "🔥" },
    { id: "financeiro",   label: t.tabFinance,  icon: "💰" },
    { id: "competicoes",  label: t.tabComps,    icon: "🏆" },
    { id: "trofeus",      label: t.tabTrophies, icon: "🥇" },
    { id: "recordes",     label: t.tabRecords,  icon: "🏅" },
  ], [t, lang]);

  const statsPlayers = historicalPlayers ?? allPlayers;
  const currentPlayerIds = useMemo(() => new Set(allPlayers.map((p) => p.id)), [allPlayers]);
  const formerPlayerIds = useMemo(() => {
    if (!historicalPlayers) return undefined;
    return new Set(historicalPlayers.filter((p) => !currentPlayerIds.has(p.id)).map((p) => p.id));
  }, [historicalPlayers, currentPlayerIds]);
  const loanedPlayerIds = useMemo(() => {
    return new Set(
      transfers
        .filter((t) => t.type === "emprestimo" && t.loanDirection === "saida" && !t.loanEnded && !t.windowPending)
        .map((t) => t.playerId)
    );
  }, [transfers]);
  const [sub, setSub] = useState<ClubeSubTab>("elenco");

  useEffect(() => {
    if (sub === "elenco") {
      window.dispatchEvent(new CustomEvent(FC_ELENCO_TAB_VIEWED_EVENT));
    }
  }, [sub]);

  const [statsMini, setStatsMini] = useState<StatsMiniTab>("jogadores");
  const [seqScope, setSeqScope] = useState<SeqScope>("atual");
  const [statsScope, setStatsScope] = useState<SeqScope>("atual");
  const [profilePlayer, setProfilePlayer] = useState<SquadPlayer | null>(null);
  const [overridesRefreshKey, setOverridesRefreshKey] = useState(0);
  const clubOverrides = useMemo(() => getAllPlayerOverrides(careerId), [careerId, overridesRefreshKey]);
  const backfillSeasonYear = useMemo(() => {
    const m = career.season?.match(/\d{4}/);
    return m ? parseInt(m[0]) : new Date().getFullYear();
  }, [career.season]);
  const [pastSeasonsLoaded, setPastSeasonsLoaded] = useState(false);
  const loadingPastRef = useRef(false);

  const hasMultipleSeasons = seasons.length > 1;
  const allSeasonIds = useMemo(() => seasons.map((s) => s.id), [seasons]);

  useEffect(() => {
    if (statsScope !== "todas" || pastSeasonsLoaded || loadingPastRef.current) return;
    if (allSeasonIds.length <= 1) { setPastSeasonsLoaded(true); return; }
    loadingPastRef.current = true;
    const otherIds = allSeasonIds.filter((id) => id !== seasonId);
    Promise.all(otherIds.map((id) => syncSeasonFromDb(id))).then(() => {
      setPastSeasonsLoaded(true);
      loadingPastRef.current = false;
    }).catch(() => {
      setPastSeasonsLoaded(true);
      loadingPastRef.current = false;
    });
  }, [statsScope, allSeasonIds, seasonId, pastSeasonsLoaded]);

  const allSeasonMatches = useMemo<MatchRecord[]>(
    () => allSeasonIds.flatMap((id) => getMatches(id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allSeasonIds, pastSeasonsLoaded]
  );

  const allStatsOverride = useMemo(
    () => aggregatePlayerStats(allSeasonIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allSeasonIds, pastSeasonsLoaded]
  );

  const expandedStatsPlayers = useMemo(() => {
    if (!hasMultipleSeasons) return statsPlayers;
    const statsPlayerMap = new Map(statsPlayers.map((p) => [p.id, p]));

    // Build a fallback lookup from transfers and formerPlayers so we can
    // resolve player names instead of showing "Jogador #ID".
    const fallbackMap = new Map<number, Partial<SquadPlayer>>();
    for (const fp of (formerPlayers ?? [])) {
      if (!fallbackMap.has(fp.id)) fallbackMap.set(fp.id, fp);
    }
    for (const tr of transfers) {
      if (!fallbackMap.has(tr.playerId)) {
        const pos = tr.playerPositionPtBr as PositionPtBr | undefined;
        fallbackMap.set(tr.playerId, {
          id: tr.playerId,
          name: tr.playerName,
          age: tr.playerAge,
          position: pos ? (PT_BR_TO_POSITION[pos] ?? "Midfielder") : "Midfielder",
          positionPtBr: pos ?? ("MID" as PositionPtBr),
          photo: tr.playerPhoto ?? "",
          number: tr.shirtNumber,
        });
      }
    }

    const extras: SquadPlayer[] = [];
    for (const idStr of Object.keys(allStatsOverride)) {
      const id = Number(idStr);
      if (!statsPlayerMap.has(id)) {
        const known = fallbackMap.get(id);
        extras.push({
          id,
          name: known?.name ?? t.playerFallback.replace("{n}", `#${id}`),
          age: known?.age ?? 0,
          position: known?.position ?? "Midfielder",
          positionPtBr: (known?.positionPtBr ?? "MID") as PositionPtBr,
          photo: known?.photo ?? "",
          number: known?.number ?? 0,
        });
      }
    }
    return extras.length > 0 ? [...statsPlayers, ...extras] : statsPlayers;
  }, [hasMultipleSeasons, statsPlayers, allStatsOverride, formerPlayers, transfers]);

  const expandedFormerPlayerIds = useMemo(() => {
    if (!hasMultipleSeasons) return formerPlayerIds;
    return new Set(expandedStatsPlayers.filter((p) => !currentPlayerIds.has(p.id)).map((p) => p.id));
  }, [hasMultipleSeasons, expandedStatsPlayers, currentPlayerIds, formerPlayerIds]);

  const allMatchesForSeq = useMemo<MatchRecord[] | undefined>(() => {
    if (seqScope === "atual" || !hasMultipleSeasons) return undefined;
    return allSeasonMatches;
  }, [seqScope, hasMultipleSeasons, allSeasonMatches]);

  const seasonsList = useMemo(() => seasons.map((s) => ({ id: s.id, label: s.label })), [seasons]);

  const trophyCounts = useMemo<Record<number, number>>(() => {
    const players = statsScope === "todas" && hasMultipleSeasons ? expandedStatsPlayers : statsPlayers;
    const counts: Record<number, number> = {};
    for (const p of players) {
      const n = countPlayerTrophies(p.id, careerId, seasonsList);
      if (n > 0) counts[p.id] = n;
    }
    return counts;
  // pastSeasonsLoaded triggers recompute once historical match/transfer data is in session storage
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerId, seasonsList, statsPlayers, expandedStatsPlayers, statsScope, hasMultipleSeasons, pastSeasonsLoaded]);

  return (
    <div className="w-full">
      <div
        className="sticky top-0 sm:top-[50px] z-20 flex items-center gap-1 px-4 pt-3 pb-0 overflow-x-auto"
        style={{
          borderBottom: "1px solid var(--surface-border, rgba(255,255,255,0.07))",
          background: "rgba(var(--club-primary-rgb), 0.04)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        {SUB_TABS.map((tab) => {
          const active = sub === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSub(tab.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg text-xs font-medium whitespace-nowrap transition-colors relative"
              style={{
                background: active ? "rgba(var(--club-primary-rgb),0.12)" : "transparent",
                color: active ? "rgb(var(--club-primary-rgb))" : "rgba(255,255,255,0.4)",
                borderBottom: active ? "2px solid rgb(var(--club-primary-rgb))" : "2px solid transparent",
                marginBottom: "-1px",
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
        <div className="ml-auto flex items-center pl-2 pb-1">
          <SectionHelp section={
            sub === "elenco" ? "elenco"
            : sub === "estatisticas" ? "estatisticas"
            : sub === "lesoes" ? "lesoes"
            : sub === "sequencias" ? "sequencias"
            : sub === "financeiro" ? "financeiro"
            : sub === "competicoes" ? "competicoes"
            : sub === "trofeus" ? "trofeus"
            : "recordes"
          } />
        </div>
      </div>

      <div className="w-full">
        {sub === "elenco" && (
          <ElencoView
            careerId={careerId}
            seasonId={seasonId}
            squad={squad}
            squadLoading={squadLoading}
            squadError={squadError}
            allPlayers={allPlayers}
            transfers={transfers}
            formerPlayers={formerPlayers}
            onRefresh={onRefresh}
            onOpenSettings={onOpenSettings}
            onOverridesUpdated={onOverridesUpdated}
            onPlayerRemoved={onPlayerRemoved}
            onImportSquad={onImportSquad}
            onCustomPlayersChange={onCustomPlayersChange}
            onActiveSquadChange={onActiveSquadChange}
            isFinalized={isFinalized}
            finalizedPlayers={finalizedPlayers}
            finalizedLeftIds={finalizedLeftIds}
            finalizedSeasonStats={finalizedSeasonStats}
            isCustomClub={isCustomClub}
            isDemo={isDemo}
            teamId={career.clubId}
            backfillSeasonYear={backfillSeasonYear}
            clubName={career.clubName}
            clubLogoUrl={career.clubLogo || null}
          />
        )}

        {sub === "base" && (
          <BaseView
            careerId={careerId}
            seasonId={seasonId}
            seasonLabel={seasonLabel ?? career.season}
            clubName={career.clubName}
            onPromoted={onRefresh}
            isFinalized={isFinalized}
          />
        )}

        {sub === "estatisticas" && (
          <div className="px-4 sm:px-6">
            <div className="flex items-center justify-between gap-3 pt-4 pb-3 flex-wrap">
              <div className="flex gap-1">
                {(["jogadores", "clube"] as StatsMiniTab[]).map((tab) => {
                  const active = statsMini === tab;
                  return (
                    <button
                      key={tab}
                      onClick={() => setStatsMini(tab)}
                      className="px-4 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200"
                      style={{
                        background: active ? "rgba(var(--club-primary-rgb),0.15)" : "rgba(255,255,255,0.05)",
                        color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                        border: active
                          ? "1px solid rgba(var(--club-primary-rgb),0.25)"
                          : "1px solid rgba(255,255,255,0.07)",
                      }}
                    >
                      {tab === "jogadores" ? t.miniPlayers : t.miniClub}
                    </button>
                  );
                })}
              </div>
              {hasMultipleSeasons && statsMini === "jogadores" && (
                <ScopeToggle scope={statsScope} setScope={setStatsScope} t={t} />
              )}
            </div>

            {statsMini === "jogadores" && (
              <div className="overflow-x-auto">
                <PlayerStatsTable
                  careerId={careerId}
                  seasonId={seasonId}
                  allPlayers={statsScope === "todas" && hasMultipleSeasons ? expandedStatsPlayers : statsPlayers}
                  statsOverride={statsScope === "todas" && hasMultipleSeasons ? allStatsOverride : undefined}
                  matchesOverride={statsScope === "todas" && hasMultipleSeasons ? allSeasonMatches : undefined}
                  formerPlayerIds={statsScope === "todas" && hasMultipleSeasons ? expandedFormerPlayerIds : formerPlayerIds}
                  loanedPlayerIds={loanedPlayerIds}
                  onPlayerProfile={(p) => setProfilePlayer(p)}
                  trophyCounts={trophyCounts}
                />
              </div>
            )}
            {statsMini === "clube" && (
              <ClubStatsView
                careerId={careerId}
                seasonId={seasonId}
                season={career.season}
                seasons={seasons}
                allSeasonMatches={allSeasonMatches}
                allPlayers={statsScope === "todas" && hasMultipleSeasons ? expandedStatsPlayers : statsPlayers}
              />
            )}
          </div>
        )}

        {sub === "lesoes" && (
          <LesoesView careerId={careerId} seasonId={seasonId} allPlayers={allPlayers} isReadOnly={isReadOnly} />
        )}
        {sub === "sequencias" && (
          <div>
            {hasMultipleSeasons && (
              <div className="flex justify-end px-4 sm:px-6 pt-4">
                <ScopeToggle scope={seqScope} setScope={setSeqScope} t={t} />
              </div>
            )}
            <SequenciasView
              careerId={careerId}
              seasonId={seasonId}
              matchesOverride={allMatchesForSeq}
            />
          </div>
        )}
        {sub === "financeiro" && (
          <div className="px-4 sm:px-6 py-6">
            <FinanceiroView
              careerId={careerId}
              seasonId={seasonId}
              transfers={transfers}
              season={career.season}
              isReadOnly={isReadOnly}
            />
          </div>
        )}
        {sub === "competicoes" && (
          <CompetitionResultsView
            careerId={careerId}
            seasonId={seasonId}
            seasons={seasons}
            clubName={career.clubName}
            clubLogoUrl={career.clubLogo || null}
          />
        )}
        {sub === "trofeus" && (
          <TrophyCabinetView careerId={careerId} />
        )}
        {sub === "recordes" && (
          <RecordesView
            careerId={careerId}
            seasons={seasons}
            clubName={career.clubName}
            allPlayers={statsPlayers}
            overrides={clubOverrides}
          />
        )}
      </div>

      {profilePlayer && createPortal(
        <PlayerProfileModal
          careerId={careerId}
          seasonId={seasonId}
          player={profilePlayer}
          override={clubOverrides[profilePlayer.id]}
          onClose={() => setProfilePlayer(null)}
          onUpdated={() => { setOverridesRefreshKey(k => k + 1); setProfilePlayer(null); }}
          allPlayers={allPlayers}
          clubName={career.clubName}
          clubLogoUrl={career.clubLogo || null}
          isReadOnly={isReadOnly}
        />,
        document.body
      )}
    </div>
  );
});
