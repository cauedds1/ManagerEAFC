import { leagueKey } from "@/lib/textNormalize";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useLang, detectLang } from "@/hooks/useLang";
import { useIsNarrow } from "@/hooks/use-mobile";
import { PAINEL, DASHBOARD } from "@/lib/i18n";
import type { Career, Season } from "@/types/career";
import { SettingsPage } from "./SettingsPage";
import { ComunidadeView } from "./ComunidadeView";
import {
  getSquad,
  clearSquadCache,
  ageSquadInCache,
  consolidateSquadForNewSeason,
  applyConsolidatedSquadToCache,
  getAllCachedPlayers,
  prefetchLeagueSquadsInBackground,
  triggerGlobalSquadPrefetch,
  type SquadResult,
  type SquadPlayer,
  PT_BR_TO_POSITION,
  migratePositionOverride,
} from "@/lib/squadCache";
import { getCachedClubList } from "@/lib/clubListCache";
import { STATIC_CLUBS } from "@/lib/staticClubList";
import { getAllPlayerOverrides, setPlayerOverride, deletePlayerStats, deletePlayerOverride } from "@/lib/playerStatsStorage";
import { proxyImageUrl } from "@/lib/proxyImage";
import { setAppPath, subscribePath, trackEvent, MANAGER_TAB_ALIAS } from "@/lib/routeSync";
import { getTransfers, addTransfer, updateTransfer, removeTransfer, saveTransfers, maybeEmitReturningCriaForTransfer } from "@/lib/transferStorage";
import { getTransferWindow, saveTransferWindow, type TransferWindowState } from "@/lib/transferWindowStorage";
import { getRivals } from "@/lib/rivalsStorage";
import { fetchPortals } from "@/lib/customPortalStorage";
import { fetchPortalPhotos, type PortalPhotos } from "@/lib/portalPhotosStorage";
import { addPost as addNewsPost, getPosts as getNoticiaPosts, getPostsEn as getNoticiaPostsEn, generatePostId, generateCommentId, dedupeWelcomePosts, NEWS_UPDATED_EVENT } from "@/lib/noticiaStorage";
import { getFanMood, setFanMood, computeFanMoodDelta, getFanMoodLabel, isEliteClub } from "@/lib/fanMoodStorage";
import { getBoardMood, setBoardMood, computeBoardMoodDelta, getBoardMoodLabel, getBoardCrisisStreak, setBoardCrisisStreak, getLeagueExpectedOvr, isInGracePeriod } from "@/lib/boardMoodStorage";
import { getSeasonObjectives, saveSeasonObjectives, markObjectiveFailed, markObjectiveAchieved, computeCupFailureSeverity, normalizeRound, severityBoardPenalty, isLeaguePositionAchieved } from "@/lib/seasonObjectivesStorage";
import type { SeasonObjective } from "@/lib/seasonObjectivesStorage";
import { reconcileCupObjectives, tieForMatch } from "@/lib/cupObjectiveEngine";
import { calcSquadAvgOvr } from "@/lib/playerContext";
import type { TransferRecord } from "@/types/transfer";
import { getMatches, getMatchesWithDrafts, updateMatch, preloadMatchesIntoSession } from "@/lib/matchStorage";
import type { MatchRecord } from "@/types/match";
import { runPerformanceEngine } from "@/lib/playerPerformanceEngine";
import { copyPlayerMoodsToNewSeason, getAllPlayerStats } from "@/lib/playerStatsStorage";
import { getLeaguePosition, setLeaguePosition, type LeaguePosition } from "@/lib/leagueStorage";
import { DOMESTIC_LEAGUES, INTERNATIONAL_LEAGUES } from "@/lib/footballApiMap";
import { getCompetitionStandings, setCompetitionStandings } from "@/lib/competitionStandingsStorage";
import { processMatchForCompetitions, recalculateAllCompetitionGoals, reprocessAllMatchesForCompetitions } from "@/lib/competitionMatchEngine";
import { InitialContextBanner } from "./InitialContextBanner";
import { runAutoNews, runRumorNews, runPromotionRelegationNews, runSeasonEndRecording, leagueTierLevel } from "@/lib/autoNewsService";
import { getAutoNewsEnabled } from "@/lib/autoNewsPreference";
import type { NewsPost, NewsSource, NewsCategory } from "@/types/noticias";
import type { BoardMember, DiretoriaMessage } from "@/types/diretoria";
import { PainelView } from "./PainelView";
import { NewsTicker } from "./NewsTicker";
import { ClubeView, FC_ELENCO_TAB_VIEWED_EVENT } from "./ClubeView";
import { TransferenciasView } from "./TransferenciasView";
import { PartidasView } from "./PartidasView";
import { NoticiasView, type BgGenParams, type AiPreview, type NoticiaGeneratedDetail, FC_NOTICIA_GENERATED_EVENT } from "./NoticiasView";
import { DiretoriaView } from "./DiretoriaView";
import { MomentosView } from "./MomentosView";
import { SeasonSelectModal } from "./SeasonSelectModal";
import { ManagerNationalTeamModal } from "./ManagerNationalTeamModal";
import { ManagerNationalView } from "./ManagerNationalView";
import { PlayerContextSwitchOverlay } from "./PlayerContextSwitchOverlay";
import { NewSeasonWizard } from "./NewSeasonWizard";
import { DefineObjectivesModal } from "./DefineObjectivesModal";
import { FinalizeSeasonModal } from "./FinalizeSeasonModal";
import { SeasonSummaryView } from "./SeasonSummaryView";
import { getSeasons, createSeason, activateSeason, generateSeasonId, updateSeasonLabel } from "@/lib/seasonStorage";
import { ensureCareerAndSeason1, deleteCareer, updateCareerLeague, saveCareer } from "@/lib/careerStorage";
import { hydrateInitialContext } from "@/lib/initialContextHydration";
import { syncSeasonFromDb, syncCareerFromDb } from "@/lib/dbSync";
import {
  getMembers,
  addMember,
  getConversation,
  saveConversation,
  addNotification,
  getMemberCooldowns,
  setMemberCooldown,
  setPendingMeetingTrigger,
  generateMessageId,
  generateMemberId,
  FC_BOARD_MEMBER_ADDED_EVENT,
} from "@/lib/diretoriaStorage";
import { getClubPresident, buildFallbackPresident } from "@/lib/clubPresidents";
import { FC_MOMENTO_SAVED_EVENT } from "@/lib/momentoStorage";
import { CUSTOM_PORTALS_EVENT } from "@/lib/customPortalStorage";
import { getFinanceiroSettings, computeFinancialSnapshot } from "@/lib/financeiroStorage";
import { COUNTRIES, countryName } from "@/lib/countryList";
import { getFormerPlayers, addFormerPlayer, saveFormerPlayers, getCustomPlayers, saveCustomPlayers, getHiddenPlayerIds } from "@/lib/customPlayersStorage";
import { buildPlayerPerformanceContext, buildSquadOvrContext } from "@/lib/playerContext";
import { getAiHeaders } from "@/lib/apiStorage";
import { getUserPlan, getPlanLimits } from "@/lib/userPlan";
import {
  countUnreadDiretoria,
  countUnreadNoticias,
  initNoticiasSeenAt,
  markNoticiasRead,
  markDiretoriaRead,
} from "@/lib/unreadStorage";
import { NotificationToast, type ToastItem } from "./NotificationToast";
import { NotificationPopup, fetchPendingNotification } from "./NotificationPopup";
import { OnboardingEntry, PlanUpgradeEntry } from "./OnboardingEntry";
import { MissionWidget } from "./MissionWidget";
import { CuriosityTeaser, type TeaserKey } from "./CuriosityTeaser";
import {
  isOnboardingSeen,
  markOnboardingSeen,
  getSeenPlan,
  setSeenPlan,
  completeMission,
  isMissionComplete,
  allMissionsForPlanDone,
  getPlanDeltaMissions,
  FC_MISSION_COMPLETE_EVENT,
} from "@/lib/missionStorage";
import { activeCareerGame } from "@/lib/ratingScale";

interface DashboardProps {
  career: Career;
  onSeasonChange: (season: string) => void;
  onGoToCareers: () => void;
  onChangeClub: () => void;
  onReloadClubs: () => void;
  onDeleteCareer?: () => void;
  onSyncData?: () => Promise<void>;
  onCareerUpdated?: (career: Career) => void;
  initialTab?: CareerTab;
  isDemo?: boolean;
}

type CareerTab = "resumo" | "painel" | "partidas" | "clube" | "transferencias" | "noticias" | "diretoria" | "momentos" | "comunidade" | "configuracoes";
type BgGenStatus = "idle" | "generating" | "done" | "error";

const TABS: { id: CareerTab; label: string; icon: React.ReactNode }[] = [
  {
    id: "painel",
    label: "painel",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
  },
  {
    id: "partidas",
    label: "partidas",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c0 0 2.5 4 2.5 9s-2.5 9-2.5 9M12 3c0 0-2.5 4-2.5 9s2.5 9 2.5 9M3 12h18" />
      </svg>
    ),
  },
  {
    id: "clube",
    label: "clube",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: "transferencias",
    label: "transferencias",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
      </svg>
    ),
  },
  {
    id: "noticias",
    label: "noticias",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 12h6m-6-4h2" />
      </svg>
    ),
  },
  {
    id: "diretoria",
    label: "diretoria",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
  },
  {
    id: "momentos",
    label: "momentos",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: "comunidade",
    label: "comunidade",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20h10M9 7a3 3 0 116 0 3 3 0 01-6 0zM3 10a2 2 0 114 0 2 2 0 01-4 0zm14 0a2 2 0 114 0 2 2 0 01-4 0z" />
      </svg>
    ),
  },
];

function saveDiretoriaNotificationAsChatMessage(careerId: string, memberId: string, preview: string): void {
  const content = preview.trim();
  if (!content) return;
  const existing = getConversation(careerId, memberId);
  const lastMessage = existing.at(-1);
  if (lastMessage?.role === "character" && lastMessage.content === content) return;
  saveConversation(careerId, memberId, [
    ...existing,
    {
      id: generateMessageId(),
      role: "character",
      content,
      timestamp: Date.now(),
    },
  ]);
}

function useClubLogo(career: Career): string | null {
  const [src, setSrc] = useState<string | null>(() => {
    if (career.clubLogo) return proxyImageUrl(career.clubLogo);
    if (career.clubId > 0) return `/api/proxy/image?url=${encodeURIComponent(`https://media.api-sports.io/football/teams/${career.clubId}.png`)}`;
    return null;
  });

  useEffect(() => {
    if (career.clubLogo) { setSrc(proxyImageUrl(career.clubLogo)); return; }
    if (career.clubId > 0) { setSrc(`/api/proxy/image?url=${encodeURIComponent(`https://media.api-sports.io/football/teams/${career.clubId}.png`)}`); return; }
    setSrc(null);
  }, [career.clubName, career.clubLogo, career.clubId]);

  return src;
}

function getCurrentUserId(): number | undefined {
  try {
    const imp = sessionStorage.getItem("fc_impersonation_user");
    if (imp) { const u = JSON.parse(imp) as { id?: number }; if (u.id) return u.id; }
    const raw = localStorage.getItem("fc_auth_user");
    if (!raw) return undefined;
    const u = JSON.parse(raw) as { id?: number };
    return u.id;
  } catch { return undefined; }
}

function CoachEditModal({ career, onSave, onClose }: { career: Career; onSave: (coach: Career["coach"]) => void; onClose: () => void }) {
  const [lang] = useLang();
  const tD = DASHBOARD[lang];
  const [name, setName] = useState(career.coach.name);
  const [age, setAge] = useState(String(career.coach.age));
  const [nationality, setNationality] = useState(career.coach.nationality);
  const [nationalityFlag, setNationalityFlag] = useState(career.coach.nationalityFlag);
  const [photo, setPhoto] = useState<string | undefined>(career.coach.photo);
  const [countrySearch, setCountrySearch] = useState("");
  const [showCountryList, setShowCountryList] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; age?: string }>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredCountries = COUNTRIES.filter((c) => {
    const s = countrySearch.toLowerCase();
    return c.name.toLowerCase().includes(s) || countryName(c, lang).toLowerCase().includes(s);
  });

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setPhoto(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    const errs: { name?: string; age?: string } = {};
    if (!name.trim()) errs.name = tD.errNameRequired;
    const ageNum = parseInt(age, 10);
    if (!age.trim() || isNaN(ageNum) || ageNum < 18 || ageNum > 80) errs.age = tD.errAgeInvalid;
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    onSave({ name: name.trim(), nationality, nationalityFlag, age: parseInt(age, 10), photo });
  };

  const initials = name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl"
        style={{ background: "rgba(12,12,20,0.98)", border: "1px solid rgba(255,255,255,0.1)" }}
      >
        <div className="px-6 pt-6 pb-4 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <h2 className="text-white font-black text-lg">{tD.editCoachTitle}</h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-xl text-white/40 hover:text-white hover:bg-white/10 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {/* Photo */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="relative w-24 h-24 rounded-2xl overflow-hidden group transition-all"
              style={{
                background: photo ? "transparent" : "rgba(var(--club-primary-rgb),0.08)",
                border: photo ? "3px solid var(--club-primary)" : "2px dashed rgba(var(--club-primary-rgb),0.3)",
              }}
            >
              {photo ? (
                <img src={photo} alt={name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1">
                  <span className="text-white/60 text-xl font-black">{initials}</span>
                  <span className="text-white/30 text-[10px] font-bold">{tD.coachPhotoLabel}</span>
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </div>
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
          </div>
          {photo && (
            <div className="flex justify-center">
              <button onClick={() => setPhoto(undefined)} className="text-[11px] text-white/30 hover:text-red-400 transition-colors">{tD.coachRemovePhoto}</button>
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-[11px] font-bold tracking-widest uppercase text-white/40 mb-1.5">{tD.coachName}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl text-white text-sm font-medium focus:outline-none"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: errors.name ? "1px solid rgba(239,68,68,0.5)" : "1px solid rgba(255,255,255,0.1)",
              }}
              placeholder={tD.coachNamePlaceholder}
            />
            {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name}</p>}
          </div>

          {/* Age */}
          <div>
            <label className="block text-[11px] font-bold tracking-widest uppercase text-white/40 mb-1.5">{tD.coachAge}</label>
            <input
              type="number"
              min={18} max={80}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl text-white text-sm font-medium focus:outline-none"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: errors.age ? "1px solid rgba(239,68,68,0.5)" : "1px solid rgba(255,255,255,0.1)",
              }}
              placeholder="ex: 45"
            />
            {errors.age && <p className="text-red-400 text-xs mt-1">{errors.age}</p>}
          </div>

          {/* Nationality */}
          <div className="relative">
            <label className="block text-[11px] font-bold tracking-widest uppercase text-white/40 mb-1.5">{tD.coachNationality}</label>
            <button
              type="button"
              onClick={() => setShowCountryList((v) => !v)}
              className="w-full px-4 py-2.5 rounded-xl text-white text-sm font-medium text-left flex items-center justify-between"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
            >
              <span>{nationalityFlag} {countryName({ name: nationality, flag: nationalityFlag }, lang)}</span>
              <svg className="w-4 h-4 text-white/40" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
            {showCountryList && (
              <div className="absolute z-10 mt-1 w-full rounded-2xl overflow-hidden shadow-2xl" style={{ background: "rgba(15,15,25,0.99)", border: "1px solid rgba(255,255,255,0.1)" }}>
                <div className="p-2">
                  <input
                    autoFocus
                    type="text"
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                    placeholder={tD.coachSearchCountry}
                    className="w-full px-3 py-1.5 rounded-lg text-white text-xs focus:outline-none"
                    style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.08)" }}
                  />
                </div>
                <div className="overflow-y-auto" style={{ maxHeight: 160 }}>
                  {filteredCountries.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => { setNationality(c.name); setNationalityFlag(c.flag); setShowCountryList(false); setCountrySearch(""); }}
                      className="w-full px-4 py-2 text-left text-xs text-white hover:bg-white/5 transition-colors"
                    >
                      {c.flag} {countryName(c, lang)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 pb-6">
          <button
            onClick={handleSave}
            className="w-full py-3 rounded-xl text-sm font-black transition-all"
            style={{ background: "var(--club-primary)", color: "#000" }}
          >
            {tD.coachSave}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function CoachAvatar({ career }: { career: Career }) {
  const [imgErr, setImgErr] = useState(false);
  const { photo, name } = career.coach;
  const initials = name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div
      className="w-9 h-9 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center"
      style={{ border: "1.5px solid rgba(var(--club-primary-rgb),0.3)", background: "rgba(var(--club-primary-rgb),0.08)" }}
    >
      {photo && !imgErr ? (
        <img src={photo} alt={name} className="w-full h-full object-cover" onError={() => setImgErr(true)} />
      ) : (
        <span className="text-white/60 text-xs font-bold">{initials}</span>
      )}
    </div>
  );
}

const DASHBOARD_LEAGUE_NAMES = new Set(DOMESTIC_LEAGUES.map((l) => leagueKey(l.name)));

/**
 * Captured matches filed before this moment never get after-match effects:
 * they were registered before the dashboard learned to react to them, and a
 * news story about a match from weeks ago reads as a bug, not a feature.
 */
const CAPTURE_EFFECTS_SINCE = Date.UTC(2026, 11, 20);

export function Dashboard({ career, onSeasonChange, onGoToCareers, onChangeClub, onReloadClubs, onDeleteCareer, onSyncData, onCareerUpdated, initialTab, isDemo }: DashboardProps) {
  const [lang] = useLang();
  const isNarrow = useIsNarrow();
  const painelTabLabel = PAINEL[lang].tabLabel;
  const t = DASHBOARD[lang];
  const tabLabels: Record<string, string> = {
    partidas: t.tabPartidas,
    clube: t.tabClube,
    transferencias: t.tabTransferencias,
    noticias: t.tabNoticias,
    diretoria: t.tabDiretoria,
    momentos: t.tabMomentos,
    comunidade: lang === "de" ? "Community" : lang === "en" ? "Community" : lang === "es" ? "Comunidad" : "Comunidade",
  };
  const userPlan = getUserPlan();
  const teamId = career.clubId > 0 ? career.clubId : 0;

  const logoUrl = useClubLogo(career);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const hiddenAtRef = useRef<number>(0);
  const logoImgRef = useCallback((el: HTMLImageElement | null) => {
    if (!el) return;
    if (el.complete) {
      if (el.naturalWidth > 0) setImgLoaded(true);
      else setImgError(true);
    }
  }, []);
  const [activeTab, setActiveTab] = useState<CareerTab>(initialTab ?? "painel");
  const [showMobileMore, setShowMobileMore] = useState(false);
  const [highlightMomentoId, setHighlightMomentoId] = useState<string | undefined>();
  const [portalPhotos, setPortalPhotos] = useState<PortalPhotos>({});
  const [customPortalPhotos, setCustomPortalPhotos] = useState<Record<string, string>>({});
  const [focusedPostId, setFocusedPostId] = useState<string | undefined>();

  const [seasons, setSeasons] = useState<Season[]>([]);
  const [activeSeasonId, setActiveSeasonId] = useState<string>(career.currentSeasonId ?? career.id);
  const [activeSeasonLabel, setActiveSeasonLabel] = useState<string>(career.season);
  const [showCoachEdit, setShowCoachEdit] = useState(false);
  const [showSeasonModal, setShowSeasonModal] = useState(false);
  // ── Club ⇄ National-team context (manager can coach any selection) ──
  const [teamContext, setTeamContext] = useState<"club" | "national">(() => {
    try { return localStorage.getItem(`fc_mgr_ctx_${career.id}`) === "national" ? "national" : "club"; } catch { return "club"; }
  });
  const [showNatModal, setShowNatModal] = useState(false);
  const [ctxAnim, setCtxAnim] = useState<null | { from?: string; to?: string; label: string }>(null);
  const [showNewSeasonWizard, setShowNewSeasonWizard] = useState(false);
  const [showDefineObjectivesPrompt, setShowDefineObjectivesPrompt] = useState(false);
  const [creatingNewSeason, setCreatingNewSeason] = useState(false);
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [finalizeTargetSeasonId, setFinalizeTargetSeasonId] = useState<string | null>(null);
  const [dbSynced, setDbSynced] = useState(false);
  const isReadOnly = isDemo || (seasons.length > 0 && seasons.find((s) => s.id === activeSeasonId)?.isActive === false);
  // editModeOverride: pencil button on past-season banner temporarily unlocks editing
  const [editModeOverride, setEditModeOverride] = useState(false);

  const [squad, setSquad] = useState<SquadResult | null>(null);
  const [squadLoading, setSquadLoading] = useState(true);
  const [squadError, setSquadError] = useState(false);
  const [refetchKey, setRefetchKey] = useState(0);

  const [transfers, setTransfers] = useState<TransferRecord[]>(
    () => getTransfers(activeSeasonId)
  );

  const [transferWindow, setTransferWindow] = useState<TransferWindowState>(
    () => getTransferWindow(activeSeasonId)
  );

  const [matches, setMatches] = useState<MatchRecord[]>(
    () => getMatches(activeSeasonId)
  );
  // Matches the capture client filed with something crucial missing. Kept apart
  // from `matches` so no count or list sees them; re-read whenever the season's
  // matches change, and after an edit that may have finished one.
  const [draftTick, setDraftTick] = useState(0);
  const draftMatches = useMemo<MatchRecord[]>(
    () => getMatchesWithDrafts(activeSeasonId).filter((m) => m.isDraft),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeSeasonId, matches, draftTick],
  );

  const [leaguePositionState, setLeaguePositionState] = useState<LeaguePosition | null>(
    () => getLeaguePosition(activeSeasonId)
  );

  const [noticiasPosts, setNoticiasPosts] = useState(
    () => getNoticiaPosts(activeSeasonId)
  );

  const tickerPosts = useMemo(() => {
    if (lang === "en" || lang === "de" || lang === "es") {
      const enPosts = getNoticiaPostsEn(activeSeasonId);
      if (enPosts.length > 0) return enPosts;
    }
    return noticiasPosts;
  }, [lang, noticiasPosts, activeSeasonId]);

  useEffect(() => { setImgLoaded(false); setImgError(false); }, [logoUrl]);

  // Auto-sync when coming back to foreground after >60s in background
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible") {
        const away = Date.now() - hiddenAtRef.current;
        if (hiddenAtRef.current > 0 && away > 60_000) {
          hiddenAtRef.current = 0;
          if (onSyncData) void onSyncData();
          // The season's own log too, not just the career list. The desktop
          // capture client writes matches straight to the server while this
          // tab sits in the background, and coming back from the game is
          // exactly when the user looks for them — before this, they only
          // appeared after a reload or a season switch.
          if (activeSeasonId) {
            void syncSeasonFromDb(activeSeasonId)
              .then(() => setMatches(getMatches(activeSeasonId)))
              .catch(() => { /* the next sync tries again */ });
          }
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [onSyncData, activeSeasonId]);

  const handleSync = useCallback(async () => {
    if (isSyncing || !onSyncData) return;
    setIsSyncing(true);
    try { await onSyncData(); } finally { setIsSyncing(false); }
  }, [isSyncing, onSyncData]);

  useEffect(() => {
    let cancelled = false;
    setSquadLoading(true);
    setSquadError(false);
    getSquad(teamId, career.clubName)
      .then((result) => {
        if (!cancelled) { setSquad(result); setSquadLoading(false); }
      })
      .catch(() => {
        if (!cancelled) { setSquadError(true); setSquadLoading(false); }
      });
    return () => { cancelled = true; };
  }, [teamId, career.clubName, refetchKey]);

  useEffect(() => {
    setDbSynced(false);
    backfillDoneRef.current = false;
    (async () => {
      try {
      const initialSeasonId = await ensureCareerAndSeason1(career);

      // Seed initial board/fan moods from AI-parsed ongoing career context (once per career, persisted in localStorage)
      const moodSeedKey = `fc-mood-seeded-${career.id}`;
      if (!localStorage.getItem(moodSeedKey)) {
        // Awaited: the sync from the database below must not read the season
        // before the starting moods are saved.
        await Promise.all([
          career.initialBoardMood != null ? setBoardMood(initialSeasonId, career.initialBoardMood).catch(() => {}) : null,
          career.initialFanMood != null ? setFanMood(initialSeasonId, career.initialFanMood).catch(() => {}) : null,
        ]);
        localStorage.setItem(moodSeedKey, "1");
      }

      await syncCareerFromDb(career.id);
      applyConsolidatedSquadToCache(career.id, teamId, career.clubName);

      // Load all seasons first so we know which is truly active
      const loaded = (await getSeasons(career.id)).sort((a, b) => b.label.localeCompare(a.label));
      setSeasons(loaded);

      // Determine the correct active season (not necessarily the first/initial one)
      let effectiveSeasonId = initialSeasonId;
      if (loaded.length > 0) {
        const active = loaded.find((s) => s.isActive) ?? loaded[loaded.length - 1];
        effectiveSeasonId = active.id;
        setActiveSeasonId(active.id);
        setActiveSeasonLabel(active.label);
      } else {
        setActiveSeasonId((prev) => (prev === career.id ? initialSeasonId : prev));
      }

      // Sync and load data for the ACTIVE season (not the initial/first one)
      await syncSeasonFromDb(effectiveSeasonId);

      // Pre-popula Transferências/Partidas/Rivais a partir do contexto inicial extraído pela IA.
      // SEMPRE hidrata na temporada inicial (season 1), nunca na temporada ativa atual:
      // o initialContext sempre se refere à temporada de início da carreira. Para carreiras
      // que já avançaram para a season 2+, isto re-enriquece registros legados na season 1
      // sem poluir a temporada corrente. Idempotente via flag v2 em localStorage.
      if (initialSeasonId !== effectiveSeasonId) {
        await syncSeasonFromDb(initialSeasonId);
      }
      await hydrateInitialContext(career, initialSeasonId);

      // Preload all remaining past seasons' matches from localStorage into the
      // in-memory session store. This ensures getAllMatchesForCareer() returns
      // complete cross-season data (H2H, player stats) immediately on startup,
      // without requiring the user to navigate to the Seasons / Clube tab first.
      // Reads only from localStorage — no network calls, synchronous and fast.
      const alreadySynced = new Set([effectiveSeasonId, initialSeasonId]);
      const pastSeasonIds = loaded.map((s) => s.id).filter((id) => !alreadySynced.has(id));
      if (pastSeasonIds.length > 0) preloadMatchesIntoSession(pastSeasonIds);

      const loadedTransfers = getTransfers(effectiveSeasonId);
      const existingOverrides = getAllPlayerOverrides(career.id);
      for (const t of loadedTransfers) {
        const isIncoming = t.type === "compra" ||
          (t.type === "emprestimo" && t.loanDirection === "entrada") ||
          !t.type;
        if (isIncoming && t.playerOverall && t.playerOverall > 0 &&
            !existingOverrides[t.playerId]?.overall) {
          setPlayerOverride(career.id, t.playerId, { overall: t.playerOverall });
        }
      }
      setTransfers(loadedTransfers);
      setTransferWindow(getTransferWindow(effectiveSeasonId));
      setMatches(getMatches(effectiveSeasonId));
      setLeaguePositionState(getLeaguePosition(effectiveSeasonId));
      setOverrides(getAllPlayerOverrides(career.id));
      setFormerPlayers(getFormerPlayers(career.id));
      setCustomPlayers(getCustomPlayers(career.id));
      setActiveSquadPlayers(null);

      // Default to "resumo" tab if the active season is already finalized
      const activeSeason = loaded.find((s) => s.id === effectiveSeasonId);
      if (activeSeason?.finalized) {
        setActiveTab("resumo");
      }
      } catch (err) {
        console.error("[Dashboard] Career init error:", err);
      } finally {
        setDbSynced(true);
      }
    })();
  }, [career.id]);

  const loadSeasons = useCallback(async () => {
    const loaded = (await getSeasons(career.id)).sort((a, b) => b.label.localeCompare(a.label));
    setSeasons(loaded);
    if (loaded.length > 0) {
      const active = loaded.find((s) => s.isActive) ?? loaded[loaded.length - 1];
      setActiveSeasonId(active.id);
      setActiveSeasonLabel(active.label);
    }
  }, [career.id]);

  const switchToSeason = useCallback(async (season: Season) => {
    setShowSeasonModal(false);
    await syncSeasonFromDb(season.id);
    setActiveSeasonId(season.id);
    setActiveSeasonLabel(season.label);
    setTransfers(getTransfers(season.id));
    setTransferWindow(getTransferWindow(season.id));
    setMatches(getMatches(season.id));
    setLeaguePositionState(getLeaguePosition(season.id));
    setNoticiasPosts(getNoticiaPosts(season.id));
    if (season.finalized) setActiveTab("resumo");
    else setActiveTab("painel");
  }, []);

  const handleRefreshSquad = useCallback(() => {
    clearSquadCache(teamId, career.clubName);
    setSquad(null);
    setRefetchKey((k) => k + 1);
    setCustomPlayers(getCustomPlayers(career.id));
    setOverrides(getAllPlayerOverrides(career.id));
  }, [teamId, career.clubName, career.id]);

  const [overrides, setOverrides] = useState(() => getAllPlayerOverrides(career.id));

  const refreshOverrides = useCallback(() => {
    setOverrides(getAllPlayerOverrides(career.id));
  }, [career.id]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [windowActivatedCount, setWindowActivatedCount] = useState(0);
  const [diretoriaUnread, setDiretoriaUnread] = useState(0);
  const [noticiasUnread, setNoticiasUnread] = useState(0);
  const [fanMoodScore, setFanMoodScore] = useState<number>(() => getFanMood(career.currentSeasonId ?? career.id));
  const [boardMoodScore, setBoardMoodScore] = useState<number>(() => getBoardMood(career.currentSeasonId ?? career.id));
  const [seasonObjectives, setSeasonObjectives] = useState<SeasonObjective[]>(() => getSeasonObjectives(career.currentSeasonId ?? career.id));

  const [bgGenStatus, setBgGenStatus] = useState<BgGenStatus>("idle");
  const [bgGenLabel, setBgGenLabel] = useState("");
  const bgGenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backfillDoneRef = useRef(false);
  const squadPrefetchDoneRef = useRef(false);
  const compPhaseBackfillDoneRef = useRef(false);
  const cupObjectiveRepairDoneRef = useRef(false);
  const [aiUsageToday, setAiUsageToday] = useState<number | undefined>(undefined);
  const [aiUsageLimit, setAiUsageLimit] = useState<number | undefined>(undefined);
  // Incremented whenever Dashboard updates competition standings externally,
  // so CompetitionsCard knows to re-sync from storage.
  const [standingsVersion, setStandingsVersion] = useState(0);

  // The AI used to receive only competition NAMES and assumed all of them were
  // live, so it wrote things like "segue na briga pelo Gauchão" for a cup the
  // club had already been eliminated from. Send the real standing instead.
  const buildCompetitionsStatus = useCallback(() => {
    return getCompetitionStandings(activeSeasonId).map((c) => ({
      name: c.name,
      type: c.type,
      eliminated: c.eliminated,
      phase: c.phase,
      position: c.position,
      totalTeams: c.totalTeams,
    }));
  }, [activeSeasonId]);

  // ─── Admin notification popup ────────────────────────────────────────────────
  const [pendingNotification, setPendingNotification] = useState<{
    id: number; title: string; body: string; imageUrl: string | null; requiresResponse: boolean;
  } | null>(null);

  // ─── Onboarding state ───────────────────────────────────────────────────────
  const [showOnboardingEntry, setShowOnboardingEntry] = useState(false);
  const [showUpgradeEntry, setShowUpgradeEntry] = useState(false);
  const [upgradedFromPlan, setUpgradedFromPlan] = useState<"free" | "pro" | "ultra">("free");
  const [showMissions, setShowMissions] = useState(false);
  const [activeTeaserTrigger, setActiveTeaserTrigger] = useState<TeaserKey | null>(null);
  const [missionKey, setMissionKey] = useState(0);

  useEffect(() => {
    return () => { if (bgGenTimerRef.current) clearTimeout(bgGenTimerRef.current); };
  }, []);

  // ─── Onboarding initialization ──────────────────────────────────────────────
  useEffect(() => {
    if (!dbSynced || isDemo) return;
    fetchPendingNotification().then((notif) => {
      if (notif) setPendingNotification(notif);
    });
  }, [dbSynced, isDemo]);

  useEffect(() => {
    if (!dbSynced || isDemo) return;
    const seenPlan = getSeenPlan(career.id);
    if (!seenPlan) {
      // First time ever for this career
      if (!isOnboardingSeen(career.id)) {
        setShowOnboardingEntry(true);
      } else {
        setShowMissions(true);
      }
      setSeenPlan(career.id, userPlan);
      return;
    }
    if (seenPlan !== userPlan) {
      // Plan changed — show upgrade card
      const delta = getPlanDeltaMissions(seenPlan, userPlan);
      if (delta.length > 0) {
        setUpgradedFromPlan(seenPlan);
        setShowUpgradeEntry(true);
      }
      setSeenPlan(career.id, userPlan);
    }
    setShowMissions(true);
  }, [dbSynced, isDemo, career.id, userPlan]);

  useEffect(() => {
    setFanMoodScore(getFanMood(activeSeasonId));
    setBoardMoodScore(getBoardMood(activeSeasonId));
    setSeasonObjectives(getSeasonObjectives(activeSeasonId));
  }, [activeSeasonId, dbSynced]);

  // First-visit objectives prompt: show when active season has no objectives and user hasn't been prompted
  useEffect(() => {
    if (!dbSynced || isDemo) return;
    const promptKey = `fc-objectives-prompted-${activeSeasonId}`;
    const alreadyPrompted = localStorage.getItem(promptKey) === "1";
    if (alreadyPrompted) return;
    const objs = getSeasonObjectives(activeSeasonId);
    if (objs.length === 0) {
      setShowDefineObjectivesPrompt(true);
    }
  }, [activeSeasonId, dbSynced, isDemo]);

  useEffect(() => {
    fetchPortalPhotos(career.id).then(setPortalPhotos).catch(() => {});
  }, [career.id]);

  useEffect(() => {
    fetchPortals(career.id).then((portals) => {
      const map: Record<string, string> = {};
      for (const p of portals) {
        if (p.photo) map[p.id] = p.photo;
      }
      setCustomPortalPhotos(map);
    }).catch(() => {});
  }, [career.id]);

  useEffect(() => {
    initNoticiasSeenAt(activeSeasonId);
    setDiretoriaUnread(countUnreadDiretoria(career.id));
    setNoticiasUnread(countUnreadNoticias(activeSeasonId));
  }, [career.id, activeSeasonId]);

  useEffect(() => {
    const headers = getAiHeaders();
    if (!headers.Authorization) return;
    fetch("/api/noticias/ai-usage", { headers })
      .then(r => r.ok ? r.json() : null)
      .then((data: { aiUsageToday?: number; aiUsageLimit?: number } | null) => {
        if (!data) return;
        if (typeof data.aiUsageToday === "number") setAiUsageToday(data.aiUsageToday);
        if (typeof data.aiUsageLimit === "number") setAiUsageLimit(data.aiUsageLimit);
      })
      .catch(() => {});
  }, []);

  const addToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleNoticiaGenerateBackground = useCallback(async (params: BgGenParams) => {
    if (bgGenTimerRef.current) clearTimeout(bgGenTimerRef.current);
    setBgGenLabel(params.description.slice(0, 48) + (params.description.length > 48 ? "…" : ""));
    setBgGenStatus("generating");

    try {
      const headers = getAiHeaders();

      const res = await fetch("/api/noticias/generate", {
        method: "POST",
        headers,
        body: JSON.stringify({ game: activeCareerGame(),
          description: params.description,
          clubName: career.clubName,
          season: career.season,
          source: params.source,
          category: params.category,
          clubLeague: effectiveLeague || undefined,
          currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
          competitionsStatus: buildCompetitionsStatus(),
          squadRoster: allPlayers.map((p) => p.name),
          clubTitles: career.clubTitles?.length ? career.clubTitles : undefined,
          clubDescription: career.clubDescription || undefined,
          projeto: career.projeto || undefined,
          backstory: career.backstory || undefined,
          playersContext: params.playerContextStr || undefined,
          squadOvrContext: params.squadOvrContext || undefined,
          teamFormContext: params.teamFormContext || undefined,
          historicalContext: params.historicalContext,
          recentPostsContext: params.recentPostsContext,
          customPortal: params.customPortal,
          rivals: activeSeasonId && getRivals(activeSeasonId).length ? getRivals(activeSeasonId) : undefined,
          matchPlayerContext: params.lastMatchPlayerContext || undefined,
          playerHistoryContext: params.playerHistoryContext || undefined,
          attachedMatchContext: params.attachedMatchContext || undefined,
          fanMoodScore,
          fanMoodLabel: `${getFanMoodLabel(fanMoodScore, lang).emoji} ${getFanMoodLabel(fanMoodScore, lang).label}`,
          lang: params.lang ?? detectLang(),
        }),
      });

      if (!res.ok) {
        try {
          const errData = await res.json() as { code?: string; limit?: number };
          if (errData.code === "PLAN_LIMIT_REACHED") {
            trackEvent("plan_limit_hit", { feature: "manager_ai" });
            if (typeof errData.limit === "number") {
              setAiUsageToday(errData.limit);
              setAiUsageLimit(errData.limit);
            }
            setBgGenStatus("idle");
            return;
          }
        } catch {}
        setBgGenStatus("error");
        bgGenTimerRef.current = setTimeout(() => setBgGenStatus("idle"), 5000);
        return;
      }

      const data = (await res.json()) as AiPreview & { aiUsageToday?: number; aiUsageLimit?: number };
      if (typeof data.aiUsageToday === "number") setAiUsageToday(data.aiUsageToday);
      if (typeof data.aiUsageLimit === "number") setAiUsageLimit(data.aiUsageLimit);

      const post: NewsPost = {
        id: generatePostId(),
        careerId: params.careerId,
        source: (data.source as NewsSource) ?? "fanpage",
        sourceHandle: data.sourceHandle,
        sourceName: data.sourceName,
        ...(data.title?.trim() ? { title: data.title.trim() } : {}),
        content: data.content,
        ...(params.imageUrl ? { imageUrl: params.imageUrl } : {}),
        ...(params.videoUrl ? { videoUrl: params.videoUrl, videoKey: params.videoKey } : {}),
        ...(params.customPortal ? { customPortalId: params.customPortal.id } : {}),
        likes: data.likes,
        commentsCount: data.commentsCount,
        sharesCount: data.sharesCount,
        comments: data.comments.map((c) => ({
          id: generateCommentId(),
          username: c.username,
          displayName: c.displayName,
          content: c.content,
          likes: c.likes,
          personality: (c.personality as NewsPost["comments"][0]["personality"]) ?? "neutro",
          replies: Array.isArray(c.replies)
            ? (c.replies as typeof data.comments).map((r) => ({
                id: generateCommentId(),
                username: r.username,
                displayName: r.displayName,
                content: r.content,
                likes: r.likes,
                personality: (r.personality as NewsPost["comments"][0]["personality"]) ?? "neutro",
                createdAt: Date.now() - Math.floor(Math.random() * 3_600_000),
              }))
            : [],
          createdAt: Date.now() - Math.floor(Math.random() * 3_600_000),
        })),
        createdAt: Date.now(),
        category: (data.category as NewsCategory) ?? "geral",
        ...(params.attachedMatchId ? { matchId: params.attachedMatchId } : {}),
      };

      addNewsPost(params.seasonId, post);
      const detail: NoticiaGeneratedDetail = { post, seasonId: params.seasonId };
      window.dispatchEvent(new CustomEvent<NoticiaGeneratedDetail>(FC_NOTICIA_GENERATED_EVENT, { detail }));

      setBgGenStatus("done");
      bgGenTimerRef.current = setTimeout(() => setBgGenStatus("idle"), 4000);
    } catch {
      setBgGenStatus("error");
      bgGenTimerRef.current = setTimeout(() => setBgGenStatus("idle"), 5000);
    }
  }, [career, fanMoodScore, seasons, activeSeasonId]);

  const handleTabChange = useCallback((tab: CareerTab) => {
    setActiveTab(tab);
    if (tab === "diretoria") {
      markDiretoriaRead(career.id);
      setDiretoriaUnread(0);
    }
    if (tab === "noticias") {
      markNoticiasRead(activeSeasonId);
      setNoticiasUnread(0);
    }
  }, [career.id, activeSeasonId, userPlan]);

  useEffect(() => {
    const handler = () => {
      if (!isMissionComplete(career.id, "free_view_squad")) {
        completeMission(career.id, "free_view_squad");
      }
      if (userPlan !== "ultra") {
        setActiveTeaserTrigger("after_squad_rumor");
      }
    };
    window.addEventListener(FC_ELENCO_TAB_VIEWED_EVENT, handler);
    return () => window.removeEventListener(FC_ELENCO_TAB_VIEWED_EVENT, handler);
  }, [career.id, userPlan]);

  useEffect(() => {
    const handler = (e: Event) => {
      const momentoId = (e as CustomEvent<{ momentoId: string }>).detail?.momentoId;
      if (momentoId) {
        setActiveTab("momentos");
        setHighlightMomentoId(momentoId);
      }
    };
    document.addEventListener("fc:open-momentos", handler);
    return () => document.removeEventListener("fc:open-momentos", handler);
  }, []);

  useEffect(() => {
    setNoticiasPosts(getNoticiaPosts(activeSeasonId));
  }, [activeSeasonId]);

  // Re-read whenever the stored feed changes for any reason — a save, or a
  // sync pulling posts from the server. Previously only a season switch or a
  // user-generated post refreshed this, so synced news needed a manual reload.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ seasonId?: string }>).detail;
      if (detail?.seasonId && detail.seasonId !== activeSeasonId) return;
      setNoticiasPosts(getNoticiaPosts(activeSeasonId));
    };
    window.addEventListener(NEWS_UPDATED_EVENT, handler);
    return () => window.removeEventListener(NEWS_UPDATED_EVENT, handler);
  }, [activeSeasonId]);

  useEffect(() => {
    const handler = (e: Event) => {
      const { seasonId, post, isAutoGenerated } = (e as CustomEvent<NoticiaGeneratedDetail>).detail ?? {};
      if (seasonId !== activeSeasonId) return;

      setNoticiasPosts(getNoticiaPosts(activeSeasonId));

      if (!isMissionComplete(career.id, "free_gen_news")) {
        completeMission(career.id, "free_gen_news");
      }

      if (userPlan === "pro" || userPlan === "ultra") {
        const posts = getNoticiaPosts(activeSeasonId);
        if (posts.length >= 3 && !isMissionComplete(career.id, "pro_gen_3_news")) {
          completeMission(career.id, "pro_gen_3_news");
        }
      }

      // Ultra mission 1: completes when the auto-news engine generates its first post
      if (userPlan === "ultra" && isAutoGenerated) {
        if (!isMissionComplete(career.id, "ultra_auto_news")) {
          completeMission(career.id, "ultra_auto_news");
        }
      }

      // Ultra mission 2: generate a rumor post (transfer category)
      if (userPlan === "ultra" && post?.category === "transferencia") {
        if (!isMissionComplete(career.id, "ultra_rumor")) {
          completeMission(career.id, "ultra_rumor");
        }
      }

      // Teaser: auto-news for non-ultra
      if (userPlan !== "ultra") {
        setActiveTeaserTrigger("after_news_auto");
      }
    };
    window.addEventListener(FC_NOTICIA_GENERATED_EVENT, handler);
    return () => window.removeEventListener(FC_NOTICIA_GENERATED_EVENT, handler);
  }, [activeSeasonId, career.id, userPlan]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ careerId: string }>).detail;
      if (detail?.careerId !== career.id) return;
      if (!isMissionComplete(career.id, "pro_setup_diretoria")) {
        completeMission(career.id, "pro_setup_diretoria");
      }
    };
    window.addEventListener(FC_BOARD_MEMBER_ADDED_EVENT, handler);
    return () => window.removeEventListener(FC_BOARD_MEMBER_ADDED_EVENT, handler);
  }, [career.id]);

  useEffect(() => {
    const handler = () => {
      if (!isMissionComplete(career.id, "pro_save_momento")) {
        completeMission(career.id, "pro_save_momento");
      }
      // Teaser: video-news for non-ultra — fires after the user actually uploads a momento
      if (userPlan !== "ultra") {
        setActiveTeaserTrigger("after_momento_videonews");
      }
    };
    window.addEventListener(FC_MOMENTO_SAVED_EVENT, handler);
    return () => window.removeEventListener(FC_MOMENTO_SAVED_EVENT, handler);
  }, [career.id, userPlan]);

  useEffect(() => {
    const handler = () => {
      if (userPlan === "ultra" && !isMissionComplete(career.id, "ultra_portal")) {
        completeMission(career.id, "ultra_portal");
      }
    };
    window.addEventListener(CUSTOM_PORTALS_EVENT, handler);
    return () => window.removeEventListener(CUSTOM_PORTALS_EVENT, handler);
  }, [career.id, userPlan]);

  // Repair feeds that were flooded by the duplicated welcome post before the
  // unlock effect was made idempotent. Runs once per season; a no-op after.
  useEffect(() => {
    if (!activeSeasonId) return;
    const removed = dedupeWelcomePosts(activeSeasonId, career.id);
    if (removed > 0) setNoticiasPosts(getNoticiaPosts(activeSeasonId));
  }, [activeSeasonId, career.id]);

  useEffect(() => {
    const handler = (_e: Event) => {
      void _e;

      if (allMissionsForPlanDone(career.id, "free")) {
        const freeGuardKey = `fc_free_unlock_fired_${career.id}`;
        if (!localStorage.getItem(freeGuardKey)) {
          localStorage.setItem(freeGuardKey, "1");

          const runFreeUnlock = async () => {
            const activeLang = detectLang();
            const existingMembers = getMembers(career.id);
            const alreadyHasPresidente = existingMembers.some((m) => m.role === "presidente");
            if (!alreadyHasPresidente) {
              let presData = getClubPresident(career.clubId);

              if (!presData) {
                try {
                  const aiRes = await fetch("/api/diretoria/generate-member", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      roleLabel: "Presidente",
                      clubName: career.clubName,
                      clubCountry: career.clubCountry,
                      clubLeague: career.clubLeague,
                      existingMembers: [],
                      lang: detectLang(),
                    }),
                  });
                  if (aiRes.ok) {
                    const aiData = (await aiRes.json()) as {
                      name?: string;
                      personalityStyle?: string;
                      patience?: number;
                      description?: string;
                    };
                    if (aiData.name) {
                      presData = {
                        name: aiData.name,
                        personality: (aiData.personalityStyle as import("@/types/diretoria").PersonalityStyle) ?? "diplomatico",
                        patience: aiData.patience ?? 65,
                        description: aiData.description ?? "",
                      };
                    }
                  }
                } catch {
                  /* ignore network errors; fall through to static fallback */
                }
                if (!presData) {
                  presData = buildFallbackPresident(career.clubId, career.clubCountry);
                }
              }

              const newMember: BoardMember = {
                id: generateMemberId(),
                name: presData.name,
                role: "presidente",
                roleLabel: activeLang === "en" ? "President" : "Presidente",
                description: presData.description,
                descriptionEn: presData.descriptionEn,
                personalityStyle: presData.personality,
                patience: presData.patience,
                mood: "bom",
                avatarColor: "#8B5CF6",
                createdAt: Date.now(),
                messageLimit: 15,
                userMessagesSent: 0,
              };
              addMember(career.id, newMember);

              const introContent = activeLang === "en"
                ? `Hello, manager! I'm ${presData.name}, president of ${career.clubName}. You've completed all the starter missions — that shows real commitment and we're on the right track. Congratulations! I'll be here whenever you need to talk about the club. I have high expectations for our work together.`
                : `Olá, treinador! Sou ${presData.name}, presidente do ${career.clubName}. Você completou todas as missões iniciais — isso mostra comprometimento e estamos no caminho certo. Parabéns! Vou estar aqui sempre que precisar conversar sobre o clube. Tenho grandes expectativas para o nosso trabalho juntos.`;
              const introMsg: DiretoriaMessage = {
                id: generateMessageId(),
                role: "character",
                content: introContent,
                timestamp: Date.now(),
              };
              saveConversation(career.id, newMember.id, [introMsg]);
              addNotification(career.id, { memberId: newMember.id, preview: introContent, triggeredAt: Date.now() });
              addToast({
                type: "diretoria",
                title: activeLang === "en" ? `${presData.name} (President)` : `${presData.name} (Presidente)`,
                preview: introContent,
              });
            }

            const welcomeContent = activeLang === "en"
              ? "Welcome to FC Career Manager!\n\nYou've completed the welcome missions and unlocked the full app. Your journey as a manager starts here — every decision matters, every season writes your story.\n\nWhat you can do now:\n• Board — chat with the president and club staff\n• News — generate and share career news with AI\n• Squad — track transfers, loans and contract renewals\n• Album — document special moments with photos and videos\n• Matches — follow games, results and season stats\n\nYour club president is already in the Board tab waiting to hear from you. Good luck, manager — football is waiting."
              : "Bem-vindo ao FC Career Manager!\n\nVocê completou as missões de boas-vindas e desbloqueou o aplicativo completo. Aqui começa a sua jornada como treinador — cada decisão importa, cada temporada escreve a sua história.\n\nO que você pode fazer agora:\n• Diretoria — converse com o presidente e os membros da comissão do clube\n• Notícias — gere e compartilhe notícias sobre a sua carreira com IA\n• Elenco — registre transferências, empréstimos e renovações de contrato\n• Álbum — documente momentos especiais com fotos e vídeos\n• Jogos — acompanhe partidas, resultados e estatísticas da temporada\n\nO presidente do seu clube já está na aba Diretoria aguardando o primeiro contato. Boa sorte, treinador — o futebol está esperando por você.";
            const welcomePost: NewsPost = {
              id: `welcome-${career.id}`,
              careerId: career.id,
              source: "custom",
              sourceHandle: "@fccareerapp",
              sourceName: "FC Career Manager",
              sourcePhotoUrl: "/fcm-logo.png",
              content: welcomeContent,
              likes: 0,
              commentsCount: 0,
              sharesCount: 0,
              comments: [],
              createdAt: Date.now(),
              category: "conquista",
            };
            if (!getNoticiaPosts(activeSeasonId).some((p) => p.id === welcomePost.id)) {
              addNewsPost(activeSeasonId, welcomePost);
            }
            addToast({
              type: "noticias",
              title: activeLang === "en" ? "FC Career Manager" : "FC Career Manager",
              preview: activeLang === "en"
                ? "Missions completed! Welcome to the full app."
                : "Missões concluídas! Bem-vindo ao app completo.",
            });
          };

          void runFreeUnlock();
        }
      }

      if (userPlan === "pro" && allMissionsForPlanDone(career.id, "pro")) {
        const proGuardKey = `fc_pro_congrats_fired_${career.id}`;
        if (!localStorage.getItem(proGuardKey)) {
          const president = getMembers(career.id).find((m) => m.role === "presidente");
          if (president) {
            localStorage.setItem(proGuardKey, "1");
            const proLang = detectLang();
            const content = proLang === "en"
              ? `Congratulations, manager! You've completed all the plan missions and shown a high level of commitment to ${career.clubName}. The club is growing and I'm very pleased with your work. Keep it up — great achievements are ahead!`
              : `Parabéns, treinador! Você concluiu todas as missões do plano e demonstrou alto nível de comprometimento com o ${career.clubName}. O clube está evoluindo e estou muito satisfeito com o seu trabalho. Continue nesse ritmo — grandes conquistas estão por vir!`;
            const congratsMsg: DiretoriaMessage = {
              id: generateMessageId(),
              role: "character",
              content,
              timestamp: Date.now(),
            };
            const existing = getConversation(career.id, president.id);
            saveConversation(career.id, president.id, [...existing, congratsMsg]);
            addNotification(career.id, { memberId: president.id, preview: content, triggeredAt: Date.now() });
          }
        }
      }

      if (userPlan === "ultra" && allMissionsForPlanDone(career.id, "ultra")) {
        const ultraGuardKey = `fc_ultra_congrats_fired_${career.id}`;
        if (!localStorage.getItem(ultraGuardKey)) {
          const president = getMembers(career.id).find((m) => m.role === "presidente");
          if (president) {
            localStorage.setItem(ultraGuardKey, "1");
            const ultraLang = detectLang();
            const content = ultraLang === "en"
              ? `Impressive, manager! You've completed every mission at the highest level. ${career.clubName} has an elite manager at the helm. The fans and the entire board are proud of what you've built here. Keep up this dedication — the future of this club is bright!`
              : `Impressionante, treinador! Você completou todas as missões no mais alto nível. O ${career.clubName} tem um técnico de elite no comando. A torcida e toda a diretoria estão orgulhosas do que você construiu aqui. Continue com essa dedicação — o futuro deste clube é brilhante!`;
            const congratsMsg: DiretoriaMessage = {
              id: generateMessageId(),
              role: "character",
              content,
              timestamp: Date.now(),
            };
            const existing = getConversation(career.id, president.id);
            saveConversation(career.id, president.id, [...existing, congratsMsg]);
            addNotification(career.id, { memberId: president.id, preview: content, triggeredAt: Date.now() });
          }
        }
      }
    };

    window.addEventListener(FC_MISSION_COMPLETE_EVENT, handler);
    return () => window.removeEventListener(FC_MISSION_COMPLETE_EVENT, handler);
  }, [career.id, career.clubId, career.clubName, career.clubCountry, userPlan, activeSeasonId]);

  const cachedPhotoMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of getAllCachedPlayers()) {
      if (p.photo) map.set(p.id, p.photo);
    }
    for (const t of transfers) {
      if (t.playerPhoto && t.playerId) map.set(t.playerId, t.playerPhoto);
    }
    return map;
  }, [transfers]);

  const transferredPlayers: SquadPlayer[] = useMemo(() => transfers.map((t) => {
    const pos = migratePositionOverride(t.playerPositionPtBr) ?? "MID";
    return {
      id: t.playerId,
      name: overrides[t.playerId]?.nameOverride ?? t.playerName,
      age: t.playerAge,
      position: PT_BR_TO_POSITION[pos] ?? "Midfielder",
      positionPtBr: pos,
      photo: overrides[t.playerId]?.photoOverride || t.playerPhoto || cachedPhotoMap.get(t.playerId) || "",
      number: overrides[t.playerId]?.shirtNumber ?? t.shirtNumber,
    };
  }), [transfers, overrides, cachedPhotoMap]);

  const squadPlayers: SquadPlayer[] = useMemo(() => (squad?.players ?? []).map((p) => {
    const ovr = overrides[p.id];
    const posOvr = ovr?.positionOverride
      ? migratePositionOverride(ovr.positionOverride)
      : undefined;
    return {
      ...p,
      photo: ovr?.photoOverride || p.photo || cachedPhotoMap.get(p.id) || "",
      name: ovr?.nameOverride ?? p.name,
      number: ovr?.shirtNumber ?? p.number,
      ...(posOvr ? { positionPtBr: posOvr, position: PT_BR_TO_POSITION[posOvr] ?? p.position } : {}),
    };
  }), [squad, overrides, cachedPhotoMap]);

  // Only effective (non-pending) transfers affect the squad
  const effectiveTransfers = useMemo(() => transfers.filter((t) => !t.windowPending), [transfers]);

  const { removedIds, removedNames } = useMemo(() => {
    const soldPlayerIds = new Set(
      effectiveTransfers.filter((t) => t.type === "venda").map((t) => t.playerId),
    );
    const soldPlayerNames = new Set(
      effectiveTransfers
        .filter((t) => t.type === "venda" && !effectiveTransfers.find((c) => (!c.type || c.type === "compra") && c.playerId === t.playerId))
        .map((t) => t.playerName.toLowerCase().trim()),
    );

    const loanedOutIds = new Set(
      effectiveTransfers
        .filter((t) => t.type === "emprestimo" && t.loanDirection === "saida" && !t.loanEnded)
        .map((t) => t.playerId),
    );
    const loanedOutNames = new Set(
      effectiveTransfers
        .filter((t) => t.type === "emprestimo" && t.loanDirection === "saida" && !t.loanEnded)
        .map((t) => t.playerName.toLowerCase().trim()),
    );
    return {
      removedIds: new Set([...soldPlayerIds, ...loanedOutIds]),
      removedNames: new Set([...soldPlayerNames, ...loanedOutNames]),
    };
  }, [effectiveTransfers]);

  // Pending incoming transfers don't join the squad yet
  const effectiveTransferredPlayers = useMemo(() => transferredPlayers.filter(
    (p) => !transfers.find((t) => t.windowPending && t.playerId === p.id)
  ), [transferredPlayers, transfers]);

  const newTransferredPlayers = useMemo(() => {
    const existingIds = new Set(squadPlayers.map((p) => p.id));
    return effectiveTransferredPlayers.filter(
      (p) => !existingIds.has(p.id) && !removedIds.has(p.id),
    );
  }, [effectiveTransferredPlayers, squadPlayers, removedIds]);

  const [formerPlayers, setFormerPlayers] = useState<SquadPlayer[]>(
    () => getFormerPlayers(career.id)
  );

  const [customPlayers, setCustomPlayers] = useState<SquadPlayer[]>(
    () => getCustomPlayers(career.id)
  );

  const [hiddenPlayerIds, setHiddenPlayerIds] = useState<number[]>(
    () => getHiddenPlayerIds(career.id)
  );

  const handleCustomPlayersChange = useCallback((players: SquadPlayer[]) => {
    setCustomPlayers(players);
  }, []);

  const [activeSquadPlayers, setActiveSquadPlayers] = useState<SquadPlayer[] | null>(null);
  const handleActiveSquadChange = useCallback((players: SquadPlayer[]) => {
    setActiveSquadPlayers(players);
  }, []);

  const handleCoachSave = useCallback((coach: Career["coach"]) => {
    const updated = { ...career, coach, updatedAt: Date.now() };
    saveCareer(updated);
    onCareerUpdated?.(updated);
    setShowCoachEdit(false);
  }, [career, onCareerUpdated]);

  const allPlayers = useMemo(() => {
    const hiddenSet = new Set(hiddenPlayerIds);
    const activeCustomPlayers = customPlayers.filter(
      (p) => !removedIds.has(p.id) && !removedNames.has(p.name.toLowerCase().trim()) && !hiddenSet.has(p.id),
    );
    const customNames = new Set(activeCustomPlayers.map((p) => p.name.toLowerCase().trim()));
    const base = [
      ...squadPlayers.filter(
        (p) =>
          !removedIds.has(p.id) &&
          !removedNames.has(p.name.toLowerCase().trim()) &&
          !customNames.has(p.name.toLowerCase().trim()) &&
          !hiddenSet.has(p.id),
      ),
      ...newTransferredPlayers.filter((p) => !customNames.has(p.name.toLowerCase().trim()) && !hiddenSet.has(p.id)),
    ];
    const baseIds = new Set(base.map((p) => p.id));
    const extra = activeCustomPlayers.filter((p) => !baseIds.has(p.id));
    return [...base, ...extra];
  }, [squadPlayers, removedIds, removedNames, newTransferredPlayers, customPlayers, hiddenPlayerIds]);

  const handlePlayerRemoved = useCallback(() => {
    setFormerPlayers(getFormerPlayers(career.id));
    setHiddenPlayerIds(getHiddenPlayerIds(career.id));
  }, [career.id]);

  const handleImportSquad = useCallback((players: SquadPlayer[]) => {
    void consolidateSquadForNewSeason(teamId, career.clubName, players, career.id);
    setSquad({
      players,
      source: squad?.source ?? "api-football",
      cachedAt: Date.now(),
    });
  }, [teamId, career.clubName, squad?.source]);

  const handlePlayerLeftInTrade = useCallback((player: SquadPlayer) => {
    addFormerPlayer(career.id, player);
    setFormerPlayers(getFormerPlayers(career.id));
  }, [career.id]);

  const allPlayersWithFormer = useMemo(() => {
    const currentIds = new Set(allPlayers.map((p) => p.id));
    return [
      ...allPlayers,
      ...formerPlayers.filter((p) => !currentIds.has(p.id)),
    ];
  }, [allPlayers, formerPlayers]);

  // Transfers from ALL seasons — used to reconstruct player data for historical views.
  const allCareerTransfers = useMemo(
    () => seasons.flatMap((s) => getTransfers(s.id)),
    [seasons],
  );

  // The most comprehensive possible player list for the career:
  // current squad + explicitly tracked former players + every player found in
  // any transfer record across ALL seasons + all squad-cache snapshots.
  // Used for match detail and finalized-season views so sold/former players
  // never disappear from historical data.
  const allTimeCareerPlayers = useMemo(() => {
    const map = new Map<number, SquadPlayer>(allPlayersWithFormer.map((p) => [p.id, p]));
    // Squad cache (all teams/clubs ever stored in localStorage)
    for (const p of getAllCachedPlayers()) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    // Every player who appeared in any transfer record across all seasons
    for (const t of allCareerTransfers) {
      if (!map.has(t.playerId)) {
        const pos = migratePositionOverride(t.playerPositionPtBr) ?? "MID";
        map.set(t.playerId, {
          id: t.playerId,
          name: t.playerName,
          age: t.playerAge,
          position: PT_BR_TO_POSITION[pos] ?? "Midfielder",
          positionPtBr: pos,
          photo: t.playerPhoto ?? "",
          number: t.shirtNumber,
        });
      }
    }
    // Apply photoOverride so that custom photos set by the user in the Elenco
    // view are reflected in historical match views. Without this, matches
    // registered before a photo was added show a blank avatar even though the
    // player has a photo now (the override lives outside the squad record).
    return Array.from(map.values()).map((p) => {
      const photoOverride = overrides[p.id]?.photoOverride;
      if (!photoOverride) return p;
      return { ...p, photo: photoOverride };
    });
  }, [allPlayersWithFormer, allCareerTransfers, overrides]);

  // ─── Best-effort backfill: add playerSnapshot to old matches that lack it ───
  useEffect(() => {
    if (!dbSynced || seasons.length === 0 || backfillDoneRef.current) return;
    if (allTimeCareerPlayers.length === 0) return;
    backfillDoneRef.current = true;

    const playerMap = new Map<number, { name: string; photo: string; positionPtBr: string; number?: number }>(
      allTimeCareerPlayers.map((p) => [
        p.id,
        { name: p.name, photo: p.photo ?? "", positionPtBr: p.positionPtBr ?? "", number: p.number },
      ])
    );

    let activeSeasonNeedsRefresh = false;

    for (const season of seasons) {
      const seasonMatches = getMatches(season.id);
      for (const match of seasonMatches) {
        const hasSnapshot = match.playerSnapshot && Object.keys(match.playerSnapshot).length > 0;
        if (hasSnapshot) continue;

        const allPlayerIds = [...(match.starterIds ?? []), ...(match.subIds ?? [])];
        const snapshot: Record<number, { name: string; photo: string; positionPtBr: string; number?: number }> = {};

        for (const pid of allPlayerIds) {
          const player = playerMap.get(pid);
          if (!player) continue;
          snapshot[pid] = player;
        }

        if (Object.keys(snapshot).length === 0) continue;

        updateMatch(season.id, { ...match, playerSnapshot: snapshot });
        if (season.id === activeSeasonId) activeSeasonNeedsRefresh = true;
      }
    }

    if (activeSeasonNeedsRefresh) {
      setMatches(getMatches(activeSeasonId));
    }

    if (dbSynced) {
      setNoticiasPosts(getNoticiaPosts(activeSeasonId));
    }
  }, [dbSynced, seasons, allTimeCareerPlayers, activeSeasonId]);

  // ─── Competition phase backfill ──────────────────────────────────────────────
  // Reprocess all existing matches once per session to sync competition phases
  // and goals for matches registered before the match engine was introduced.
  useEffect(() => {
    if (!dbSynced || matches.length === 0 || compPhaseBackfillDoneRef.current) return;
    const standings = getCompetitionStandings(activeSeasonId);
    if (standings.length === 0) return;
    compPhaseBackfillDoneRef.current = true;
    const updated = reprocessAllMatchesForCompetitions(matches, standings);
    setCompetitionStandings(activeSeasonId, updated);
    setStandingsVersion((v) => v + 1);
  }, [dbSynced, matches, activeSeasonId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Cup objective repair ────────────────────────────────────────────────────
  // Earlier builds settled a knockout round on a single leg, so a 3-1 defeat
  // away marked the manager eliminated even after a 4-0 win at home overturned
  // it — and the flag was one-way, so nothing could take it back. Deriving the
  // objectives again from every match repairs those seasons on open.
  //
  // Board mood is deliberately left alone: a penalty applied back then is
  // history, and re-scoring it here would double-count.
  useEffect(() => {
    if (!dbSynced || matches.length === 0 || cupObjectiveRepairDoneRef.current) return;
    const objectives = getSeasonObjectives(activeSeasonId);
    if (objectives.length === 0) return;
    cupObjectiveRepairDoneRef.current = true;

    const avgOvr = calcSquadAvgOvr(allPlayers, getAllPlayerOverrides(career.id));
    const expectedOvr = getLeagueExpectedOvr(activeSeason?.competitions?.[0] ?? career.clubLeague);
    const repaired = reconcileCupObjectives(objectives, matches, {
      squadAvgOvr: avgOvr,
      opponentOvrEstimate: avgOvr == null || avgOvr <= expectedOvr + 4 ? expectedOvr : null,
    });
    if (repaired.changed) {
      saveSeasonObjectives(activeSeasonId, repaired.objectives);
      setSeasonObjectives(repaired.objectives);
    }
  }, [dbSynced, matches, activeSeasonId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-fetch all league team squads in background so players are always available
  // in match registration autocomplete (goal scorer, MOTM, assists) without needing
  // to manually open each opposing team first.
  useEffect(() => {
    if (!dbSynced || squadPrefetchDoneRef.current) return;
    squadPrefetchDoneRef.current = true;

    const allLeagues = [...DOMESTIC_LEAGUES, ...INTERNATIONAL_LEAGUES];
    const leagueName = career.clubLeague;
    if (!leagueName) return;

    const league = allLeagues.find(
      (l) => l.name === leagueName || (l as { displayName?: string }).displayName === leagueName,
    );
    if (!league) return;

    // Prefer the full club list if already cached; fall back to static list
    const cached = getCachedClubList();
    let teams: Array<{ id: number; name: string }>;
    if (cached && cached.length > 0) {
      teams = cached
        .filter((c) => c.leagueId === league.id && c.id > 0)
        .map((c) => ({ id: c.id, name: c.name }));
    } else {
      teams = STATIC_CLUBS
        .filter(
          (c) =>
            c.league === league.name ||
            c.league === ((league as { displayName?: string }).displayName ?? ""),
        )
        .map((c) => ({ id: c.id, name: c.name }));
    }

    if (teams.length === 0) return;
    void prefetchLeagueSquadsInBackground(teams);

    // Also trigger a server-side bulk prefetch for ALL known clubs so the shared
    // DB is populated for every user. The server skips teams already fresh in the DB.
    // Guarded by a 7-day localStorage key so it fires at most once per week per browser.
    const allTeamIds = STATIC_CLUBS.filter((c) => c.id > 0).map((c) => c.id);
    void triggerGlobalSquadPrefetch(allTeamIds);
  }, [dbSynced]); // eslint-disable-line react-hooks/exhaustive-deps

  // For the elenco (squad) display in historical (read-only) seasons, include former
  // players who were NOT sold/loaned out in that specific season — they were still
  // squad members during that season.
  const elencoPlayers = useMemo(() => {
    if (!isReadOnly) return allPlayers;
    const currentIds = new Set(allPlayers.map((p) => p.id));
    return [
      ...allPlayers,
      ...formerPlayers.filter(
        (p) => !currentIds.has(p.id) && !removedIds.has(p.id) && !removedNames.has(p.name.toLowerCase().trim())
      ),
    ];
  }, [allPlayers, formerPlayers, removedIds, removedNames, isReadOnly]);

  // For finalized seasons: build the list of players who played ≥ 1 minute,
  // with the ones who left the club flagged for dimmed display.
  const finalizedSquadData = useMemo(() => {
    const seasonFinalized = !!seasons.find((s) => s.id === activeSeasonId)?.finalized;
    if (!seasonFinalized) return null;
    const stats = getAllPlayerStats(activeSeasonId);

    // Use the most comprehensive player map available so players who left the
    // club (even without going through explicit transfer flow) still appear.
    const playerMap = new Map(allTimeCareerPlayers.map((p) => [p.id, p]));

    const players = Object.entries(stats)
      .filter(([, s]) => s.totalMinutes >= 1)
      .map(([id]) => playerMap.get(Number(id)))
      .filter((p): p is SquadPlayer => p != null);
    const leftIds = new Set(players.filter((p) => removedIds.has(p.id)).map((p) => p.id));
    return { finalizedPlayers: players, finalizedLeftIds: leftIds, finalizedSeasonStats: stats };
  }, [seasons, activeSeasonId, allTimeCareerPlayers, removedIds]);

  const handleWindowToggle = useCallback(() => {
    if (transferWindow.open) {
      // Closing window
      const next = { open: false, openCount: transferWindow.openCount };
      saveTransferWindow(activeSeasonId, next);
      setTransferWindow(next);
      setWindowActivatedCount(0);
    } else {
      // Opening window — activate all pending transfers
      if (transferWindow.openCount >= 2) return;
      const next = { open: true, openCount: transferWindow.openCount + 1 };
      saveTransferWindow(activeSeasonId, next);
      setTransferWindow(next);

      setTransfers((prev) => {
        const pendingOuts = prev.filter(
          (t) => t.windowPending && (t.type === "venda" || (t.type === "emprestimo" && t.loanDirection === "saida"))
        );
        for (const t of pendingOuts) {
          const player = allPlayers.find((p) => p.id === t.playerId);
          if (player) addFormerPlayer(career.id, player);
        }
        if (pendingOuts.length > 0) {
          setFormerPlayers(getFormerPlayers(career.id));
        }
        const incomingCount = prev.filter(
          (t) => t.windowPending && (t.type === "compra" || !t.type || (t.type === "emprestimo" && t.loanDirection === "entrada"))
        ).length;
        setWindowActivatedCount(incomingCount);
        const justActivated = prev.filter((t) => t.windowPending);
        const activated = prev.map((t) => t.windowPending ? { ...t, windowPending: false } : t);
        saveTransfers(activeSeasonId, activated);
        for (const t of justActivated) {
          maybeEmitReturningCriaForTransfer(activeSeasonId, { ...t, windowPending: false });
        }
        return activated;
      });
    }
  }, [activeSeasonId, allPlayers, career.id, transferWindow]);

  const handleTransferAdded = useCallback((transfer: TransferRecord) => {
    addTransfer(activeSeasonId, transfer);
    setTransfers((prev) => [...prev, transfer]);
  }, [activeSeasonId]);

  const handleTransferUpdated = useCallback((id: string, changes: Partial<TransferRecord>) => {
    updateTransfer(activeSeasonId, id, changes);
    setTransfers((prev) => {
      const updated = prev.map((t) => t.id === id ? { ...t, ...changes } : t);
      if (changes.playerOverall != null && changes.playerOverall > 0) {
        const t = prev.find((t) => t.id === id);
        if (t) {
          const isIncoming = t.type === "compra" ||
            (t.type === "emprestimo" && t.loanDirection === "entrada") ||
            !t.type;
          // Only sync OVR from transfer data if the player has no existing manual override.
          // This prevents transfer edits from overwriting a user-set OVR.
          if (isIncoming && !getAllPlayerOverrides(career.id)[t.playerId]?.overall) {
            setPlayerOverride(career.id, t.playerId, { overall: changes.playerOverall });
          }
        }
      }
      return updated;
    });
  }, [activeSeasonId, career.id]);

  const handleTransferCancelled = useCallback((transfer: TransferRecord) => {
    removeTransfer(activeSeasonId, transfer.id);
    setTransfers((prev) => prev.filter((t) => t.id !== transfer.id));
    const isIncoming = transfer.type === "compra" ||
      (transfer.type === "emprestimo" && transfer.loanDirection === "entrada") ||
      !transfer.type;
    if (isIncoming) {
      deletePlayerStats(activeSeasonId, transfer.playerId);
      deletePlayerOverride(career.id, transfer.playerId);
    }
  }, [activeSeasonId, career.id]);

  const handleNewPost = useCallback((post: NewsPost) => {
    const title = post.title ?? "Nova notícia";
    const preview = post.sourceName ?? post.source ?? "Notícias";
    addToast({ type: "noticias", title, preview });
    setNoticiasUnread((prev) => prev + 1);
    window.dispatchEvent(new CustomEvent<NoticiaGeneratedDetail>(FC_NOTICIA_GENERATED_EVENT, {
      detail: { post, seasonId: activeSeasonId, isAutoGenerated: true },
    }));
  }, [addToast, activeSeasonId]);

  const handleHighValueSigning = useCallback((playerName: string, ovr: number, position: string, fromClub?: string, deltaVsAvg?: number, isPending?: boolean) => {
    const headers = getAiHeaders();
    const fromClubStr = fromClub ? ` do ${fromClub}` : " de jogador livre";
    const deltaStr = deltaVsAvg != null && deltaVsAvg > 0 ? `, ${deltaVsAvg} pontos acima da média do elenco` : "";
    const seasonLabel = seasons.find((s) => s.id === activeSeasonId)?.label ?? career.season;
    const windowCtx = isPending
      ? ` A janela de transferências está FECHADA — o jogador ainda não se apresentou e só estará disponível quando a janela abrir.`
      : ` A janela de transferências está ABERTA — o jogador já está disponível no elenco.`;
    void fetch("/api/noticias/generate", {
      method: "POST",
      headers,
      body: JSON.stringify({ game: activeCareerGame(),
        description: `${career.clubName} anuncia a contratação de ${playerName} (${position}, OVR ${ovr})${fromClubStr}${deltaStr}. Um reforço de alto nível que eleva o patamar do elenco.${windowCtx}`,
        clubName: career.clubName,
        season: seasonLabel,
        source: "espn",
        category: "transferencia",
        clubLeague: effectiveLeague || undefined,
        currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
        competitionsStatus: buildCompetitionsStatus(),
        squadRoster: allPlayers.map((p) => p.name),
        clubDescription: career.clubDescription || undefined,
        projeto: career.projeto || undefined,
        backstory: career.backstory || undefined,
        lang: detectLang(),
      }),
    }).then(async (res) => {
      if (!res.ok) return;
      const data = await res.json() as {
        source: string; sourceHandle: string; sourceName: string; category: string;
        title?: string; content: string; likes: number; commentsCount: number; sharesCount: number;
        comments: Array<{ username: string; displayName: string; content: string; likes: number; personality?: string; replies?: unknown[] }>;
      };
      const { generatePostId, generateCommentId, addPost } = await import("@/lib/noticiaStorage");
      const post: NewsPost = {
        id: generatePostId(),
        careerId: career.id,
        source: (data.source as NewsPost["source"]) ?? "espn",
        sourceHandle: data.sourceHandle,
        sourceName: data.sourceName,
        title: data.title,
        content: data.content,
        likes: data.likes ?? 0,
        commentsCount: data.commentsCount ?? 0,
        sharesCount: data.sharesCount ?? 0,
        comments: (data.comments ?? []).map((c) => ({
          id: generateCommentId(),
          username: c.username,
          displayName: c.displayName,
          content: c.content,
          likes: c.likes ?? 0,
          personality: c.personality as NewsPost["comments"][number]["personality"],
          replies: [],
          createdAt: Date.now(),
        })),
        category: "transferencia",
        createdAt: Date.now(),
      };
      addPost(activeSeasonId, post);
      handleNewPost(post);
    }).catch(() => {});
  }, [activeSeasonId, career.id, career.clubName, career.clubLeague, career.clubDescription, career.projeto, career.season, career.competitions, seasons, handleNewPost]);

  const runDiretoriaTriggers = useCallback(async (updatedMatches: MatchRecord[], currentAllPlayers: SquadPlayer[], isClassico?: boolean, rivalName?: string, fanMood?: number, fanMoodLabelStr?: string, boardMood?: number, boardMoodLabelStr?: string, boardCrisisStreakVal?: number) => {
    const members = getMembers(career.id);
    if (members.length === 0) return;

    const matchCount = updatedMatches.length;
    const cooldowns = getMemberCooldowns(career.id, activeSeasonId);
    const MIN_MATCHES_BETWEEN_NOTIFS = 3;

    const eligibleMembers = members
      .filter((m) => (cooldowns[m.id] ?? -99) <= matchCount - MIN_MATCHES_BETWEEN_NOTIFS)
      .map((m) => ({
        id: m.id,
        name: m.name,
        roleLabel: m.roleLabel,
        description: m.description,
        mood: m.mood,
        patience: m.patience,
      }));

    const leaguePos = getLeaguePosition(activeSeasonId);
    const finSettings = getFinanceiroSettings(activeSeasonId);
    const finSnapshot = computeFinancialSnapshot(finSettings, transfers, getAllPlayerOverrides(career.id));
    const prevMatch = updatedMatches.slice(-2, -1)[0];
    const lastCheckedAt = prevMatch?.createdAt ?? 0;

    const recentMatches = updatedMatches.slice(-10).reverse().map((m) => ({
      opponent: m.opponent,
      myScore: m.myScore,
      opponentScore: m.opponentScore,
      result: m.myScore > m.opponentScore ? "vitoria" as const
              : m.myScore < m.opponentScore ? "derrota" as const
              : "empate" as const,
      tournament: m.tournament,
      date: m.date,
      createdAt: m.createdAt,
    }));

    const context = {
      clubName: career.clubName,
      clubLeague: effectiveLeague,
      currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
      competitionsStatus: buildCompetitionsStatus(),
      season: career.season,
      coachName: career.coach.name,
      squadSize: currentAllPlayers.length,
      transfersCount: transfers.length,
      recentMatches,
      leaguePosition: leaguePos,
      transferBudget: finSettings.transferBudget > 0 ? finSettings.transferBudget : undefined,
      remainingTransferBudget: finSettings.transferBudget > 0 ? finSnapshot.remainingTransferBudget : undefined,
      currentWageBill: finSettings.salaryBudget > 0 ? finSnapshot.currentWageBill : undefined,
      salaryBudget: finSettings.salaryBudget > 0 ? finSettings.salaryBudget : undefined,
      wageRoom: finSettings.salaryBudget > 0 ? finSnapshot.wageRoom : undefined,
      netSpend: finSettings.transferBudget > 0 ? finSnapshot.netSpend : undefined,
      projeto: career.projeto,
      ongoingNarrative: career.initialContext?.narrativeSummary,
      ongoingMissions: career.initialContext?.missions?.map((m) => m.title).filter(Boolean),
    };

    const playerPerf = buildPlayerPerformanceContext(activeSeasonId, currentAllPlayers, career.id);
    const squadOvrCtx = buildSquadOvrContext(currentAllPlayers, getAllPlayerOverrides(career.id));
    const headers = getAiHeaders();

    try {
      const res = await fetch("/api/diretoria/check-triggers", {
        method: "POST",
        headers,
        body: JSON.stringify({
          context,
          members: eligibleMembers,
          lastCheckedAt,
          playerPerformance: playerPerf.length > 0 ? playerPerf : undefined,
          squadOvrContext: squadOvrCtx || undefined,
          isClassico: isClassico || undefined,
          rivalName: rivalName || undefined,
          fanMoodScore: fanMood ?? undefined,
          fanMoodLabel: fanMoodLabelStr ?? undefined,
          boardMoodScore: boardMood ?? undefined,
          boardMoodLabel: boardMoodLabelStr ?? undefined,
          boardCrisisStreak: boardCrisisStreakVal ?? undefined,
          lang: detectLang(),
        }),
      });
      if (!res.ok) return;
      const data = await res.json() as {
        notifications: { memberId: string; preview: string }[];
        meetingTrigger: { reason: string; severity: "low" | "medium" | "high" } | null;
      };

      if (data.notifications?.length) {
        for (const n of data.notifications) {
          addNotification(career.id, { memberId: n.memberId, preview: n.preview, triggeredAt: Date.now() });
          saveDiretoriaNotificationAsChatMessage(career.id, n.memberId, n.preview);
          setMemberCooldown(career.id, activeSeasonId, n.memberId, matchCount);
          const member = members.find((m) => m.id === n.memberId);
          addToast({ type: "diretoria", title: member?.name ?? "Diretoria", preview: n.preview });
        }
        setDiretoriaUnread(countUnreadDiretoria(career.id));

        const firstNotif = data.notifications[0];
        if (firstNotif && Math.random() < 0.20) {
          void fetchPortals(career.id).then((customPortals) => {
            const jornalistico = customPortals.find((p) => p.tone === "jornalistico");
            if (!jornalistico) return;
            const headers = getAiHeaders();
            const triggerMember = members.find((m) => m.id === firstNotif.memberId);
            const meetingTriggerReason = data.meetingTrigger?.reason || undefined;
            void fetch("/api/noticias/generate-leak", {
              method: "POST",
              headers,
              body: JSON.stringify({
                clubName: career.clubName,
                season: career.season,
                clubLeague: effectiveLeague || undefined,
                currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
                competitionsStatus: buildCompetitionsStatus(),
                squadRoster: allPlayers.map((p) => p.name),
                notificationPreview: firstNotif.preview,
                memberName: triggerMember?.name || undefined,
                meetingReason: meetingTriggerReason,
                customPortal: {
                  id: jornalistico.id,
                  name: jornalistico.name,
                  description: jornalistico.description,
                  tone: jornalistico.tone,
                },
                lang: detectLang(),
              }),
            }).then(async (leakRes) => {
              if (!leakRes.ok) return;
              const leakData = await leakRes.json() as {
                source: string; sourceHandle: string; sourceName: string;
                title?: string; content: string;
                likes: number; commentsCount: number; sharesCount: number;
                comments: Array<{ username: string; displayName: string; content: string; likes: number; personality?: string }>;
              };
              const leakPost: NewsPost = {
                id: generatePostId(),
                careerId: career.id,
                source: (leakData.source as NewsPost["source"]) ?? "custom",
                sourceHandle: leakData.sourceHandle,
                sourceName: leakData.sourceName,
                title: leakData.title,
                content: leakData.content,
                likes: leakData.likes ?? 0,
                commentsCount: leakData.commentsCount ?? 0,
                sharesCount: leakData.sharesCount ?? 0,
                comments: (leakData.comments ?? []).map((c) => ({
                  id: generateCommentId(),
                  username: c.username,
                  displayName: c.displayName,
                  content: c.content,
                  likes: c.likes ?? 0,
                  personality: c.personality as NewsPost["comments"][number]["personality"],
                  replies: [],
                  createdAt: Date.now(),
                })),
                category: "geral",
                createdAt: Date.now(),
                postTag: "leak",
                customPortalId: jornalistico.id,
              };
              addNewsPost(activeSeasonId, leakPost);
              handleNewPost(leakPost);
            }).catch(() => {});
          });
        }
      }

      if (data.meetingTrigger) {
        setPendingMeetingTrigger(career.id, data.meetingTrigger);
      }
    } catch {
    }
  }, [career.id, career.clubName, career.clubLeague, career.season, career.coach.name, career.projeto, career.competitions, activeSeasonId, seasons, transfers, addToast, handleNewPost]);

  // League W/D/L is always derived from the match log (synonym-aware via
  // leagueKey), matching by the user-configured domestic_league name with a
  // fallback to the hardcoded set for seasons that haven't migrated yet.
  const computeLeagueWDL = useCallback((allMatches: MatchRecord[]) => {
    const compStandings = getCompetitionStandings(activeSeasonId);
    const domLeagueEntry = compStandings.find((s) => s.type === "domestic_league");
    const leagueOnly = allMatches.filter((m) =>
      domLeagueEntry
        ? leagueKey(m.tournament) === leagueKey(domLeagueEntry.name)
        : DASHBOARD_LEAGUE_NAMES.has(leagueKey(m.tournament)),
    );
    let wins = 0, draws = 0, losses = 0;
    for (const m of leagueOnly) {
      if (m.penaltyShootout != null) {
        if (m.penaltyShootout.myScore > m.penaltyShootout.opponentScore) wins++;
        else losses++;
      } else if (m.myScore > m.opponentScore) {
        wins++;
      } else if (m.myScore === m.opponentScore) {
        draws++;
      } else {
        losses++;
      }
    }
    return { wins, draws, losses, matchCount: leagueOnly.length };
  }, [activeSeasonId]);

  const computeAndSaveLeaguePosition = useCallback((
    tablePosition: number,
    allMatches: MatchRecord[],
  ): LeaguePosition => {
    const { wins, draws, losses } = computeLeagueWDL(allMatches);
    const existing = getLeaguePosition(activeSeasonId);
    const updated: LeaguePosition = {
      position: tablePosition,
      totalTeams: existing?.totalTeams ?? 20,
      wins,
      draws,
      losses,
      points: wins * 3 + draws,
    };
    setLeaguePosition(activeSeasonId, updated);
    setLeaguePositionState(updated);
    return updated;
  }, [activeSeasonId, computeLeagueWDL]);

  // Self-heal: the stored league record is an aggregate written at
  // registration time, so name-matching fixes ("Brasileirão" ≡ "Série A") and
  // match deletions never reached it. Recompute from the log when it drifts.
  useEffect(() => {
    const { wins, draws, losses, matchCount } = computeLeagueWDL(matches);
    const existing = getLeaguePosition(activeSeasonId);
    if (!existing) {
      if (matchCount === 0) return;
      const compStandings = getCompetitionStandings(activeSeasonId);
      const dom = compStandings.find((s) => s.type === "domestic_league");
      const created: LeaguePosition = {
        position: dom?.position ?? 1,
        totalTeams: dom?.totalTeams ?? 20,
        wins,
        draws,
        losses,
        points: wins * 3 + draws,
      };
      setLeaguePosition(activeSeasonId, created);
      setLeaguePositionState(created);
      return;
    }
    if (existing.wins !== wins || existing.draws !== draws || existing.losses !== losses) {
      const updated: LeaguePosition = { ...existing, wins, draws, losses, points: wins * 3 + draws };
      setLeaguePosition(activeSeasonId, updated);
      setLeaguePositionState(updated);
    }
  }, [matches, activeSeasonId, computeLeagueWDL]);

  const handleMatchUpdated = useCallback((match: MatchRecord) => {
    setDraftTick((n) => n + 1);
    setMatches((prev) => {
      // A draft that was just finished enters the list here for the first time.
      const known = prev.some((m) => m.id === match.id);
      const updated = known
        ? prev.map((m) => m.id === match.id ? match : m)
        : (match.isDraft ? prev : [...prev, match]);
      if (match.tablePositionBefore != null) {
        const { wins, draws, losses } = computeLeagueWDL(updated);
        const existing = getLeaguePosition(activeSeasonId);
        const newPos: LeaguePosition = {
          position: match.tablePositionBefore,
          totalTeams: existing?.totalTeams ?? 20,
          wins,
          draws,
          losses,
          points: wins * 3 + draws,
        };
        setLeaguePosition(activeSeasonId, newPos);
        setLeaguePositionState(newPos);
      }

      // Recalculate all competition goals/group-stats after any match edit
      const _allStandings = getCompetitionStandings(activeSeasonId);
      if (_allStandings.length > 0) {
        setCompetitionStandings(activeSeasonId, recalculateAllCompetitionGoals(updated, _allStandings));
        setStandingsVersion((v) => v + 1);
      }

      return updated;
    });
  }, [activeSeasonId, computeLeagueWDL]);

  /**
   * Everything a finished match sets off: fan and board mood, cup objectives,
   * league position, competition standings, automatic news, rumours and the
   * board's reactions. `matches` is the season's list WITHOUT this match.
   *
   * The editor runs it as it saves a match. A match filed by the desktop client
   * never passes through the editor, so the dashboard runs it for that one once
   * it sees it finished — see the effect after this callback.
   */
  const runPostMatchEffects = useCallback((match: MatchRecord, matches: MatchRecord[]) => {
    const updatedMatches = [...matches, match];
    setTimeout(() => runPerformanceEngine(activeSeasonId), 50);

    if (match.tablePositionBefore != null) {
      computeAndSaveLeaguePosition(match.tablePositionBefore, updatedMatches);
    }

    // Auto-update competition standings (phase, elimination, goals) from match result
    {
      const currentStandings = getCompetitionStandings(activeSeasonId);
      if (currentStandings.length > 0) {
        const newStandings = processMatchForCompetitions(match, updatedMatches, currentStandings);
        if (newStandings) {
          setCompetitionStandings(activeSeasonId, newStandings);
          setStandingsVersion((v) => v + 1);
        }
      }
    }

    // Background-prefetch the opponent's squad so their players are always
    // available in future match registrations (goal scorer, MOTM, assist)
    // without the user needing to open that team manually.
    if (match.opponent) {
      const cachedClubs = getCachedClubList();
      let opponentTeamId = 0;
      if (cachedClubs && cachedClubs.length > 0) {
        const found = cachedClubs.find(
          (c) => c.name.toLowerCase() === match.opponent.toLowerCase(),
        );
        if (found && found.id > 0) opponentTeamId = found.id;
      }
      if (!opponentTeamId) {
        const found = STATIC_CLUBS.find(
          (c) => c.name.toLowerCase() === match.opponent.toLowerCase(),
        );
        if (found && found.id > 0) opponentTeamId = found.id;
      }
      if (opponentTeamId > 0) {
        void prefetchLeagueSquadsInBackground([{ id: opponentTeamId, name: match.opponent }]);
      }
    }

    const seasonLabel = seasons.find((s) => s.id === activeSeasonId)?.label ?? activeSeasonLabel;
    const leaguePos = getLeaguePosition(activeSeasonId);

    const rivals = getRivals(activeSeasonId);
    const rivalName = rivals.find(
      (r) => r.toLowerCase() === match.opponent.toLowerCase(),
    ) ?? undefined;
    const isClassico = rivalName != null;

    const currentMood = getFanMood(activeSeasonId);
    const sortedMatches = [...matches].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let unbeatenStreak = 0;
    for (let i = sortedMatches.length - 1; i >= 0; i--) {
      const m = sortedMatches[i];
      if (m.myScore > m.opponentScore || m.myScore === m.opponentScore) {
        unbeatenStreak++;
      } else {
        break;
      }
    }
    let losingStreak = 0;
    for (let i = sortedMatches.length - 1; i >= 0; i--) {
      const m = sortedMatches[i];
      if (m.myScore < m.opponentScore) {
        losingStreak++;
      } else {
        break;
      }
    }
    const squadAvgOvr = calcSquadAvgOvr(allPlayers, getAllPlayerOverrides(career.id));
    const clubTotalTitles = career.clubTitles?.reduce((sum, t) => sum + t.count, 0);
    const leagueAvgOvr = getLeagueExpectedOvr(effectiveLeague);
    const isEliteOpponent = isEliteClub(match.opponent);
    const moodDelta = computeFanMoodDelta(match.myScore, match.opponentScore, isClassico, unbeatenStreak, clubTotalTitles, squadAvgOvr ?? undefined, leagueAvgOvr, isEliteOpponent, losingStreak);
    const newMoodScore = Math.max(0, Math.min(100, currentMood + moodDelta));
    void setFanMood(activeSeasonId, newMoodScore);
    setFanMoodScore(newMoodScore);
    const moodInfo = getFanMoodLabel(newMoodScore, lang);
    const currentBoardMood = getBoardMood(activeSeasonId);
    const boardDelta = computeBoardMoodDelta({
      myScore: match.myScore,
      opponentScore: match.opponentScore,
      matchCount: updatedMatches.length,
      squadAvgOvr,
      league: effectiveLeague,
      projeto: career.projeto,
      leaguePosition: leaguePos ? { position: leaguePos.position ?? 0, totalTeams: leaguePos.totalTeams ?? 20 } : null,
    });

    // Cup objective evaluation — must run before setting final board score.
    //
    // Cup objectives are re-derived from the whole match list rather than
    // nudged by this one result. A first-leg defeat looks exactly like an
    // elimination until the return leg exists, so the decision has to stay
    // reversible — see cupObjectiveEngine.
    let cupObjectivePenalty = 0;
    const objectivesBefore = getSeasonObjectives(activeSeasonId);
    const opponentOvrEstimate = (squadAvgOvr == null || squadAvgOvr <= leagueAvgOvr + 4)
      ? leagueAvgOvr
      : null;
    const reconciled = reconcileCupObjectives(objectivesBefore, updatedMatches, {
      squadAvgOvr,
      opponentOvrEstimate,
    });
    if (reconciled.changed) {
      saveSeasonObjectives(activeSeasonId, reconciled.objectives);
      setSeasonObjectives(reconciled.objectives);
    }
    for (const failed of reconciled.newlyFailed) {
      cupObjectivePenalty += severityBoardPenalty(failed.failSeverity ?? "moderate");
    }

    // Fans react to being knocked out, not to dropping a leg — a 3-1 defeat
    // that a 4-0 return leg overturns costs nothing. Only a settled tie counts.
    const eliminatedNow = tieForMatch(match, updatedMatches)?.outcome === "lost";
    if (eliminatedNow) {
      // Getting knocked out hurts fans well beyond a regular loss — scaled by
      // how deep the run was (semi/final cuts deepest) and worse in clássicos.
      const elimIdx = normalizeRound(match.stage);
      const elimPenalty = elimIdx >= 3 ? 12 : elimIdx === 2 ? 8 : 5;
      const adjustedMood = Math.max(0, Math.min(100, newMoodScore - (isClassico ? Math.round(elimPenalty * 1.5) : elimPenalty)));
      if (adjustedMood !== newMoodScore) {
        void setFanMood(activeSeasonId, adjustedMood);
        setFanMoodScore(adjustedMood);
      }
    }

    // League position objectives are deliberately NOT evaluated mid-season here.
    // They reflect where the team FINISHES, not a moment-in-time standing, so the
    // achievement / failure decision is made once in handleNewSeasonConfirm when
    // the season ends.

    // Apply grace period: all penalties (match delta + objective failures) halved in first 8 matches
    const gracePeriod = isInGracePeriod(updatedMatches.length);
    const effectivePenalty = gracePeriod && cupObjectivePenalty > 0
      ? Math.ceil(cupObjectivePenalty / 2)
      : cupObjectivePenalty;

    // Compute final board score in a single path: base delta minus any cup objective penalties
    const finalBoardMoodScore = Math.max(0, Math.min(100, currentBoardMood + boardDelta - effectivePenalty));
    void setBoardMood(activeSeasonId, finalBoardMoodScore);
    setBoardMoodScore(finalBoardMoodScore);
    const boardMoodInfo = getBoardMoodLabel(finalBoardMoodScore, lang);

    const prevCrisisStreak = getBoardCrisisStreak(activeSeasonId);
    const newCrisisStreak = finalBoardMoodScore < 20 ? prevCrisisStreak + 1 : 0;
    setBoardCrisisStreak(activeSeasonId, newCrisisStreak);

    const planLimits = getPlanLimits(userPlan);

    if (planLimits.autoNewsEnabled && getAutoNewsEnabled(career.id)) {
      void runAutoNews(match, {
        careerId: career.id,
        seasonId: activeSeasonId,
        season: seasonLabel,
        clubName: career.clubName,
        clubCrest: logoUrl,
        clubColor: career.clubPrimary,
        clubLeague: effectiveLeague,
        currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
        competitionsStatus: buildCompetitionsStatus(),
        clubTitles: career.clubTitles,
        clubDescription: career.clubDescription,
        projeto: career.projeto,
        backstory: career.backstory,
        allMatches: updatedMatches,
        allPlayers,
        transfers,
        leaguePosition: leaguePos,
        rivals,
        fanMoodScore: newMoodScore,
        fanMoodLabel: `${moodInfo.emoji} ${moodInfo.label}`,
        onNewPost: handleNewPost,
        onError: (msg) => addToast({ type: "error", title: "Notícias automáticas", preview: msg }),
      });
    }

    setTimeout(() => {
      void runDiretoriaTriggers(updatedMatches, allPlayers, isClassico, rivalName, newMoodScore, `${moodInfo.emoji} ${moodInfo.label}`, finalBoardMoodScore, `${boardMoodInfo.emoji} ${boardMoodInfo.label}`, newCrisisStreak);
    }, 1500);

    if (planLimits.autoNewsEnabled && getAutoNewsEnabled(career.id)) {
      setTimeout(() => {
        void fetchPortals(career.id).then((customPortals) => {
          void runRumorNews({
            careerId: career.id,
            seasonId: activeSeasonId,
            season: seasonLabel,
            clubName: career.clubName,
            clubLeague: effectiveLeague,
            currentCompetitions: currentCompetitions.length ? currentCompetitions : undefined,
            competitionsStatus: buildCompetitionsStatus(),
            clubDescription: career.clubDescription,
            projeto: career.projeto,
            backstory: career.backstory,
            allMatches: updatedMatches,
            allPlayers,
            transfers,
            customPortals,
            fanMoodScore: newMoodScore,
            fanMoodLabel: `${moodInfo.emoji} ${moodInfo.label}`,
            onNewPost: handleNewPost,
          });
        });
      }, 3000);
    }
  }, [activeSeasonId, allPlayers, seasons, activeSeasonLabel, career.id, career.clubName, career.clubLeague, career.clubTitles, career.clubDescription, career.projeto, career.competitions, runDiretoriaTriggers, handleNewPost, computeAndSaveLeaguePosition, logoUrl, career.clubPrimary]);

  const handleMatchAdded = useCallback((match: MatchRecord) => {
    // Mission: free_log_match
    if (!isMissionComplete(career.id, "free_log_match")) {
      completeMission(career.id, "free_log_match");
    }
    // Teaser: show diretoria reaction for Free users
    const planLimitsCheck = getPlanLimits(userPlan);
    if (!planLimitsCheck.diretoriaEnabled) {
      setActiveTeaserTrigger("after_match_diretoria");
    }

    setMatches([...matches, match]);
    runPostMatchEffects(match, matches);
  }, [career.id, userPlan, matches, runPostMatchEffects]);

  // Matches filed by the desktop client reach the season straight from the
  // server, so the editor never ran their after-match effects: no news, no fan
  // or board reaction. Run them here, once per match, oldest first, as soon as
  // the match is finished (a draft waits until the user completes it).
  //
  // The mark goes on the record and is synced, so the first dashboard to see
  // the match is the only one that reacts to it. Matches captured before this
  // existed are marked without reacting: announcing a month-old win as news
  // would be worse than not announcing it.
  const postEffectsRunningRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    // Waits for the squad too: news and the board read it, and right after a
    // sync it can still be loading.
    if (!dbSynced || isDemo || !activeSeasonId || allPlayers.length === 0) return;
    const pending = matches
      .filter((m) => m.source === "capture" && !m.isDraft && !m.effectsApplied
        && !postEffectsRunningRef.current.has(m.id))
      .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    if (pending.length === 0) return;

    let list = matches;
    for (const m of pending) {
      postEffectsRunningRef.current.add(m.id);
      const marked: MatchRecord = { ...m, effectsApplied: true };
      // Marked before reacting: a re-render while the news is being written
      // must not start a second round for the same match.
      updateMatch(activeSeasonId, marked);
      // updateMatch may count the match's stats on the way (statsApplied); keep
      // the stored record, or a later save from state would undo that mark.
      const stored = getMatchesWithDrafts(activeSeasonId).find((x) => x.id === m.id) ?? marked;
      list = list.map((x) => (x.id === m.id ? stored : x));
      if ((m.createdAt ?? 0) >= CAPTURE_EFFECTS_SINCE) {
        runPostMatchEffects(stored, list.filter((x) => x.id !== m.id));
      }
    }
    setMatches(list);
  }, [matches, dbSynced, isDemo, activeSeasonId, allPlayers.length, runPostMatchEffects]);

  const handleNewSeasonConfirm = useCallback(async (label: string, competitions: string[], objectives: SeasonObjective[]) => {
    setCreatingNewSeason(true);
    try {
      const newId = generateSeasonId();
      copyPlayerMoodsToNewSeason(activeSeasonId, newId);

      // Archive every player from the current squad as a "former player" so
      // they always appear in multi-season historical stats, even if they leave
      // without going through the explicit transfer flow.
      const existingFormer = getFormerPlayers(career.id);
      const existingFormerIds = new Set(existingFormer.map((p) => p.id));
      const newFormerEntries = allPlayers.filter((p) => !existingFormerIds.has(p.id));
      if (newFormerEntries.length > 0) {
        saveFormerPlayers(career.id, [...existingFormer, ...newFormerEntries]);
        setFormerPlayers(getFormerPlayers(career.id));
      }

      // Consolidate the effective squad (sold players removed, bought players added)
      // into the cache BEFORE clearing transfers, so the next season inherits the
      // exact same squad that ended the previous one.
      // Awaited so the DB write is guaranteed to complete — a fire-and-forget write
      // could fail silently, causing bought/custom players to vanish on next reload.
      await consolidateSquadForNewSeason(teamId, career.clubName, allPlayers, career.id);

      // Prune customPlayers: remove any player who was sold or loaned out this
      // season. Without this, a player bought in a previous season (added to
      // customPlayers as a safety-net) who is then sold will remain in
      // customPlayers. In the new season there are no "venda" transfers yet, so
      // removedIds is empty and the player reappears in allPlayers.
      {
        const prunedCustom = customPlayers.filter(
          (p) => !removedIds.has(p.id) && !removedNames.has(p.name.toLowerCase().trim()),
        );
        if (prunedCustom.length !== customPlayers.length) {
          saveCustomPlayers(career.id, prunedCustom);
          setCustomPlayers(prunedCustom);
        }
      }

      // Safety net: persist any bought players (type="compra") that are not already
      // in customPlayers to the customPlayers list. This ensures they survive a squad
      // reload even if the consolidatedSquad DB write fails, because customPlayers is
      // a separate independently-synced key.
      const boughtPlayers = effectiveTransfers
        .filter((t) => t.type === "compra")
        .map((t) => {
          const pos = migratePositionOverride(t.playerPositionPtBr) ?? "MID";
          return {
            id: t.playerId,
            name: overrides[t.playerId]?.nameOverride ?? t.playerName,
            age: t.playerAge,
            position: PT_BR_TO_POSITION[pos] ?? "Midfielder",
            positionPtBr: pos,
            photo: overrides[t.playerId]?.photoOverride || t.playerPhoto || "",
            number: overrides[t.playerId]?.shirtNumber ?? t.shirtNumber,
          } as SquadPlayer;
        });
      if (boughtPlayers.length > 0) {
        const existingCustom = getCustomPlayers(career.id);
        const existingCustomIds = new Set(existingCustom.map((p) => p.id));
        const newCustomEntries = boughtPlayers.filter((p) => !existingCustomIds.has(p.id));
        if (newCustomEntries.length > 0) {
          saveCustomPlayers(career.id, [...existingCustom, ...newCustomEntries]);
          setCustomPlayers(getCustomPlayers(career.id));
        }
      }

      ageSquadInCache(teamId, career.clubName);
      setSquad((prev) => ({
        players: allPlayers.map((p) => ({ ...p, age: p.age + 1 })),
        source: prev?.source ?? "api-football",
        cachedAt: Date.now(),
      }));
      // Cancel any in-flight getSquad fetch that may have started before the season
      // transition. The next fetch triggered by the new refetchKey will immediately
      // return the consolidated localStorage cache (no network call needed), so there
      // is no visible loading state.
      setRefetchKey((k) => k + 1);

      const oldLeague = seasons.find((s) => s.id === activeSeasonId)?.competitions?.[0] ?? career.clubLeague ?? "";
      const newLeague = competitions[0] ?? "";

      // Keep the career's own league/competitions in sync with whatever the user
      // chose in the wizard.  This prevents stale championship data from bleeding
      // into the next season's wizard pre-fill or into AI news prompts.
      if (competitions.length > 0) {
        updateCareerLeague(career.id, competitions[0], competitions);
      }

      const newSeason = await createSeason(career.id, label, competitions, true, newId);
      if (newSeason) {
        await activateSeason(newSeason.id);
        onSeasonChange(label);
        await loadSeasons();
        setActiveSeasonId(newSeason.id);
        setActiveSeasonLabel(label);
        const carryLoans = transfers.filter(
          (t) => t.type === "emprestimo" && !t.loanEnded,
        );
        if (carryLoans.length > 0) {
          saveTransfers(newSeason.id, carryLoans);
        }
        setTransfers(carryLoans);
        setTransferWindow({ open: false, openCount: 0 });
        setMatches([]);
        setShowNewSeasonWizard(false);
        setShowSeasonModal(false);

        const prevLeaguePos = getLeaguePosition(activeSeasonId);
        // Top-4 covers league champions (position 1 is already ≤ 4).
        // Cup titles are not reliably stored separately from objective achievement,
        // so the bonus is restricted to verifiable league finish.
        const prevTop4OrChampion = prevLeaguePos && prevLeaguePos.position <= 4;

        // Evaluate any pending league_position objectives from the ending season
        let endOfSeasonLeaguePenalty = 0;
        const endingSeasonObjs = getSeasonObjectives(activeSeasonId);
        const pendingLeagueEndObjs = endingSeasonObjs.filter(
          (o) => o.status === "pending" && o.type === "league_position",
        );
        if (pendingLeagueEndObjs.length > 0) {
          for (const obj of pendingLeagueEndObjs) {
            const achieved = prevLeaguePos
              ? isLeaguePositionAchieved(obj.target, prevLeaguePos.position ?? 0, prevLeaguePos.totalTeams)
              : false;
            if (achieved) {
              markObjectiveAchieved(activeSeasonId, obj.id, matches.length);
            } else {
              const severity = obj.failSeverity ?? "moderate";
              markObjectiveFailed(activeSeasonId, obj.id, severity, matches.length);
              endOfSeasonLeaguePenalty += severityBoardPenalty(severity);
            }
          }
        }

        const initialBoardMood = Math.max(0, Math.min(100, (prevTop4OrChampion ? 60 : 50) - endOfSeasonLeaguePenalty));
        void setBoardMood(newSeason.id, initialBoardMood);
        setBoardMoodScore(initialBoardMood);

        if (objectives.length > 0) {
          saveSeasonObjectives(newSeason.id, objectives);
          setSeasonObjectives(objectives);
        } else {
          setSeasonObjectives([]);
        }

        const endingSeasonLabel = seasons.find((s) => s.id === activeSeasonId)?.label ?? "Temporada Anterior";
        runSeasonEndRecording(career.id, activeSeasonId, endingSeasonLabel, allPlayers);

        if (oldLeague && newLeague && oldLeague !== newLeague && leagueTierLevel(oldLeague) !== leagueTierLevel(newLeague) && getPlanLimits(userPlan).autoNewsEnabled && getAutoNewsEnabled(career.id)) {
          setTimeout(() => {
            void runPromotionRelegationNews({
              careerId: career.id,
              newSeasonId: newSeason.id,
              newSeasonLabel: label,
              clubName: career.clubName,
              clubDescription: career.clubDescription,
              projeto: career.projeto,
              oldLeague,
              newLeague,
              onNewPost: handleNewPost,
            });
          }, 2000);
        }
      }
    } finally {
      setCreatingNewSeason(false);
    }
  }, [activeSeasonId, allPlayers, career.id, career.clubName, career.clubLeague, career.clubDescription, career.projeto, seasons, teamId, loadSeasons, onSeasonChange, handleNewPost, effectiveTransfers, overrides]);

  const activeSeason = seasons.find((s) => s.id === activeSeasonId);
  const displayLabel = activeSeason?.label ?? activeSeasonLabel;
  const effectiveLeague = activeSeason?.competitions?.[0] ?? career.clubLeague;
  const currentCompetitions = activeSeason?.competitions ?? career.competitions ?? [];
  const isFinalized = !!activeSeason?.finalized;
  // Reset edit override whenever the user switches to a different season
  useEffect(() => { setEditModeOverride(false); }, [activeSeasonId]);
  // National-team context derived identity (header swaps club → selection).
  const natMode = teamContext === "national" && !!career.nationalTeamName;
  const natLogo = proxyImageUrl(career.nationalTeamLogo || "") || undefined;
  const displayLogo = natMode ? (natLogo ?? null) : logoUrl;
  const displayName = natMode ? (career.nationalTeamName ?? "") : career.clubName;
  const displaySub = natMode
    ? (lang === "en" ? "National team" : lang === "de" ? "Nationalmannschaft" : lang === "es" ? "Selección nacional" : "Seleção nacional")
    : effectiveLeague;
  // Reset the header logo fade/error state whenever the displayed crest changes
  // (club ⇄ national swap), otherwise a failed club logo leaves the national
  // crest permanently hidden behind the initials fallback.
  useEffect(() => { setImgError(false); setImgLoaded(false); }, [displayLogo]);
  // Normalize a stale stored "national" context (job left on another device):
  // otherwise the first toggle tap plays a dead club→club animation.
  useEffect(() => {
    if (teamContext === "national" && !career.nationalTeamName) {
      setTeamContext("club");
      try { localStorage.setItem(`fc_mgr_ctx_${career.id}`, "club"); } catch { /* private mode */ }
    }
  }, [teamContext, career.nationalTeamName, career.id]);
  // URL mirror: every tab gets its own path for analytics/deep links. The
  // national view sets /manager/selecao/{sub} itself while mounted.
  useEffect(() => {
    if (natMode) return;
    setAppPath(`/manager/${activeTab}`);
  }, [activeTab, natMode]);
  // Browser/PWA back: walk to the tab in the popped URL instead of leaving.
  const popHandlerRef = useRef<(segs: string[]) => void>(() => {});
  popHandlerRef.current = (segs) => {
    if (natMode || segs[0] !== "manager" || segs[1] === "selecao" || segs[1] === "national") return;
    const target = (MANAGER_TAB_ALIAS[segs[1] ?? ""] ?? segs[1]) as CareerTab;
    const VALID: CareerTab[] = ["resumo", "painel", "partidas", "clube", "transferencias", "noticias", "diretoria", "momentos", "comunidade", "configuracoes"];
    if (target && VALID.includes(target) && target !== activeTab) handleTabChange(target);
  };
  useEffect(() => subscribePath((segs) => popHandlerRef.current(segs)), []);
  const handleToggleContext = () => {
    if (!natMode) {
      if (!career.nationalTeamName) { setShowNatModal(true); return; }
      setCtxAnim({ from: logoUrl ?? undefined, to: natLogo, label: career.nationalTeamName });
    } else {
      setCtxAnim({ from: natLogo, to: logoUrl ?? undefined, label: career.clubName });
    }
  };
  const finishCtxSwitch = useCallback(() => {
    setCtxAnim(null);
    setTeamContext((prev) => {
      const next = prev === "club" ? "national" : "club";
      try { localStorage.setItem(`fc_mgr_ctx_${career.id}`, next); } catch { /* private mode */ }
      return next;
    });
  }, [career.id]);

  // Effective states: edit override temporarily lifts read-only restrictions on past seasons
  const effectiveReadOnly  = isReadOnly  && !editModeOverride;
  const effectiveFinalized = isFinalized && !editModeOverride;

  const handleFinalizeSeason = useCallback((seasonId: string) => {
    setFinalizeTargetSeasonId(seasonId);
    setShowFinalizeModal(true);
  }, []);

  const handleFinalizeConfirm = useCallback(() => {
    if (!finalizeTargetSeasonId) return;
    setSeasons((prev) => prev.map((s) => s.id === finalizeTargetSeasonId ? { ...s, finalized: true } : s));
    setShowFinalizeModal(false);
    setFinalizeTargetSeasonId(null);
    setActiveTab("resumo");
  }, [finalizeTargetSeasonId]);

  if (!dbSynced) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3" style={{ color: "var(--club-primary, #00e676)" }}>
        <svg className="animate-spin w-8 h-8" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        <span className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>{t.loadingCareer}</span>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col">
      {showNatModal && (
        <ManagerNationalTeamModal
          career={career}
          lang={lang}
          onClose={() => setShowNatModal(false)}
          onSaved={(updated) => {
            setShowNatModal(false);
            onCareerUpdated?.(updated);
            if (updated.nationalTeamName && teamContext === "club") {
              // First selection chosen from the club side → switch with the animation.
              setCtxAnim({ from: logoUrl ?? undefined, to: proxyImageUrl(updated.nationalTeamLogo || "") || undefined, label: updated.nationalTeamName });
            } else if (!updated.nationalTeamName && teamContext === "national") {
              // Left the national job while inside it → back to the club.
              setTeamContext("club");
              try { localStorage.setItem(`fc_mgr_ctx_${career.id}`, "club"); } catch { /* private mode */ }
            }
          }}
        />
      )}
      {ctxAnim && (
        <PlayerContextSwitchOverlay fromLogo={ctxAnim.from} toLogo={ctxAnim.to} toLabel={ctxAnim.label} accent="#38bdf8" onDone={finishCtxSwitch} />
      )}
      {showSeasonModal && (
        <SeasonSelectModal
          seasons={seasons}
          activeSeasonId={activeSeasonId}
          onSelect={switchToSeason}
          onNewSeason={!isDemo ? () => { setShowSeasonModal(false); setShowNewSeasonWizard(true); } : undefined}
          onRenameSeason={(seasonId, newLabel) => {
            void updateSeasonLabel(seasonId, newLabel);
            setSeasons((prev) => prev.map((s) => s.id === seasonId ? { ...s, label: newLabel } : s));
            if (seasonId === activeSeasonId) setActiveSeasonLabel(newLabel);
          }}
          onFinalizeSeason={!isDemo ? handleFinalizeSeason : undefined}
          onClose={() => setShowSeasonModal(false)}
        />
      )}
      {showFinalizeModal && finalizeTargetSeasonId && (() => {
        const targetSeason = seasons.find((s) => s.id === finalizeTargetSeasonId);
        return (
          <FinalizeSeasonModal
            seasonId={finalizeTargetSeasonId}
            seasonLabel={targetSeason?.label ?? displayLabel}
            careerId={career.id}
            onFinalize={handleFinalizeConfirm}
            onCancel={() => { setShowFinalizeModal(false); setFinalizeTargetSeasonId(null); }}
          />
        );
      })()}
      {showNewSeasonWizard && (
        <NewSeasonWizard
          existingSeasons={seasons}
          currentCompetitions={activeSeason?.competitions}
          clubLeague={career.clubLeague}
          onConfirm={handleNewSeasonConfirm}
          onCancel={() => setShowNewSeasonWizard(false)}
          isLoading={creatingNewSeason}
        />
      )}
      {showCoachEdit && (
        <CoachEditModal career={career} onSave={handleCoachSave} onClose={() => setShowCoachEdit(false)} />
      )}
      {showDefineObjectivesPrompt && (
        <DefineObjectivesModal
          seasonLabel={activeSeasonLabel}
          currentCompetitions={activeSeason?.competitions ?? career.competitions}
          onConfirm={(objectives) => {
            saveSeasonObjectives(activeSeasonId, objectives);
            setSeasonObjectives(objectives);
            localStorage.setItem(`fc-objectives-prompted-${activeSeasonId}`, "1");
            setShowDefineObjectivesPrompt(false);
          }}
          onSkip={() => {
            localStorage.setItem(`fc-objectives-prompted-${activeSeasonId}`, "1");
            setShowDefineObjectivesPrompt(false);
          }}
        />
      )}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <header
          className="relative w-full overflow-hidden glass"
          style={{ borderBottom: "1px solid var(--surface-border)", paddingTop: "env(safe-area-inset-top, 0px)" }}
        >
          <div
            className="absolute inset-0 opacity-15"
            style={{ backgroundImage: `radial-gradient(circle at 15% 50%, var(--club-primary) 0%, transparent 55%), radial-gradient(circle at 85% 50%, var(--club-secondary) 0%, transparent 55%)` }}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-5">
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <div className="flex items-center gap-2 min-w-0">
                {!isDemo && (
                  <>
                    <button
                      onClick={onGoToCareers}
                      className="flex items-center gap-1.5 text-white/40 hover:text-white/80 text-xs font-medium transition-colors duration-200 flex-shrink-0"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                      {t.breadcrumb}
                    </button>
                    <span className="text-white/15 text-xs">/</span>
                  </>
                )}
                <button
                  onClick={() => !isDemo && setShowCoachEdit(true)}
                  className="flex items-center gap-1.5 min-w-0 group"
                  title={isDemo ? undefined : t.editCoachTooltip}
                  style={{ cursor: isDemo ? "default" : "pointer" }}
                >
                  <CoachAvatar career={career} />
                  <span className="text-white/50 text-xs font-medium truncate max-w-[100px] sm:max-w-32 group-hover:text-white/80 transition-colors">{career.coach.name}</span>
                </button>
              </div>

              {!isDemo && (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    onClick={() => setActiveTab("configuracoes")}
                    className="flex items-center justify-center w-11 h-11 rounded-xl text-white/50 hover:text-white transition-all duration-200 glass glass-hover"
                    title={t.settingsTooltip}
                    style={activeTab === "configuracoes" ? { color: "var(--club-primary)", background: "rgba(var(--club-primary-rgb),0.1)" } : {}}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 sm:gap-4">
                <div
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center flex-shrink-0"
                  style={{ background: "rgba(var(--club-primary-rgb),0.1)", border: "1px solid rgba(var(--club-primary-rgb),0.15)", boxShadow: "0 0 30px rgba(var(--club-primary-rgb),0.1)" }}
                >
                  {displayLogo && !imgError ? (
                    <img
                      key={displayLogo}
                      ref={logoImgRef}
                      src={displayLogo}
                      alt={displayName}
                      className={`w-9 h-9 sm:w-12 sm:h-12 object-contain transition-opacity duration-300 ${imgLoaded ? "opacity-100" : "opacity-0"}`}
                      onLoad={() => setImgLoaded(true)}
                      onError={() => setImgError(true)}
                    />
                  ) : (
                    <span className="text-xl sm:text-2xl font-black text-white/40">{displayName.substring(0, 2).toUpperCase()}</span>
                  )}
                </div>

                <div className="min-w-0">
                  <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight truncate">{displayName}</h1>
                  <p className="text-white/50 text-xs sm:text-sm" style={natMode ? { color: "rgba(56,189,248,0.8)" } : undefined}>{displaySub}</p>
                  {!natMode && (career.clubStadium || career.clubFounded) && (
                    <p className="text-white/20 text-xs mt-0.5 truncate hidden sm:block">
                      {career.clubStadium && <span>{career.clubStadium}</span>}
                      {career.clubStadium && career.clubFounded && <span> · </span>}
                      {career.clubFounded && <span>{t.foundedIn} {career.clubFounded}</span>}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                {!natMode && (() => {
                  const moodInfo = getFanMoodLabel(fanMoodScore, lang);
                  const pct = Math.max(0, Math.min(100, fanMoodScore));
                  const boardInfo = getBoardMoodLabel(boardMoodScore, lang);
                  const bPct = Math.max(0, Math.min(100, boardMoodScore));
                  return (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <div
                        className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-lg"
                        style={{
                          background: `${moodInfo.color}14`,
                          border: `1px solid ${moodInfo.color}30`,
                        }}
                        title={t.moodTooltip.replace("{label}", moodInfo.label).replace("{score}", String(fanMoodScore))}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs flex-shrink-0" style={{ lineHeight: 1 }}>{moodInfo.emoji}</span>
                          <span className="text-xs text-white/30 font-medium flex-shrink-0">{t.fanMoodLabel}</span>
                          <span className="text-xs font-semibold flex-shrink-0" style={{ color: moodInfo.color }}>{moodInfo.label}</span>
                          <div
                            className="relative flex-shrink-0 rounded-full overflow-hidden"
                            style={{
                              width: 48,
                              height: 4,
                              background: "linear-gradient(to right, #ef4444 0%, #f97316 25%, #eab308 50%, #22c55e 75%, #16a34a 100%)",
                            }}
                          >
                            <div
                              className="absolute inset-y-0 right-0"
                              style={{
                                width: `${100 - pct}%`,
                                background: "rgba(0,0,0,0.72)",
                                transition: "width 0.6s cubic-bezier(0.4,0,0.2,1)",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                      <div
                        className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-lg"
                        style={{
                          background: `${boardInfo.color}14`,
                          border: `1px solid ${boardInfo.color}30`,
                        }}
                        title={t.boardMoodTooltip.replace("{label}", boardInfo.label).replace("{score}", String(boardMoodScore))}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs flex-shrink-0" style={{ lineHeight: 1 }}>{boardInfo.emoji}</span>
                          <span className="text-xs text-white/30 font-medium flex-shrink-0">{t.boardMoodLabel}</span>
                          <span className="text-xs font-semibold flex-shrink-0" style={{ color: boardInfo.color }}>{boardInfo.label}</span>
                          <div
                            className="relative flex-shrink-0 rounded-full overflow-hidden"
                            style={{
                              width: 48,
                              height: 4,
                              background: "linear-gradient(to right, #ef4444 0%, #f97316 25%, #eab308 50%, #22c55e 75%, #16a34a 100%)",
                            }}
                          >
                            <div
                              className="absolute inset-y-0 right-0"
                              style={{
                                width: `${100 - bPct}%`,
                                background: "rgba(0,0,0,0.72)",
                                transition: "width 0.6s cubic-bezier(0.4,0,0.2,1)",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                <div className="flex items-center gap-1.5">
                  <span className="text-white/40 text-xs">{t.seasonLabel}</span>
                  <button
                    onClick={() => setShowSeasonModal(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold text-sm text-white hover:bg-white/10 transition-colors duration-200 group glass"
                  >
                    {displayLabel}
                    {isReadOnly && !isDemo && !editModeOverride && (
                      <span className="text-xs font-normal text-white/40 px-1.5 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.06)" }}>
                        {t.readOnlyBadge}
                      </span>
                    )}
                    {editModeOverride && (
                      <span className="text-xs font-semibold px-1.5 py-0.5 rounded text-blue-300" style={{ background: "rgba(59,130,246,0.18)" }}>
                        ✏️
                      </span>
                    )}
                    <svg className="w-3 h-3 text-white/30 group-hover:text-white/60 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  {/* Pencil edit button — only for past (read-only) seasons, never demo */}
                  {isReadOnly && !isDemo && (
                    editModeOverride ? (
                      <button
                        onClick={() => setEditModeOverride(false)}
                        title={t.exitEditMode}
                        className="flex items-center justify-center w-7 h-7 rounded-lg transition-all active:scale-95 hover:opacity-80"
                        style={{ background: "rgba(59,130,246,0.22)", border: "1px solid rgba(59,130,246,0.4)", color: "#93c5fd" }}
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    ) : (
                      <button
                        onClick={() => setEditModeOverride(true)}
                        title={t.editSeason}
                        className="flex items-center justify-center w-7 h-7 rounded-lg transition-all active:scale-95 hover:opacity-80"
                        style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.18)", color: "rgba(255,255,255,0.6)" }}
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 112.828 2.828L11.828 15.828a2 2 0 01-1.414.586H9v-2a2 2 0 01.586-1.414z" />
                        </svg>
                      </button>
                    )
                  )}
                </div>
                {!isDemo && (
                  <button
                    onClick={onChangeClub}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold text-xs text-white transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] glass glass-hover"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                    </svg>
                    {t.swapClub}
                  </button>
                )}
                {!isDemo && <button
                  onClick={handleToggleContext}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold text-xs transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] glass glass-hover"
                  style={natMode ? { color: "#38bdf8", border: "1px solid rgba(56,189,248,0.4)" } : { color: "white" }}
                >
                  {natMode
                    ? (natLogo ? <img src={natLogo} alt="" className="w-4 h-4 object-contain" /> : <span>🏳️</span>)
                    : <span>🌍</span>}
                  <span className="max-w-[110px] truncate">{natMode ? career.nationalTeamName : (lang === "en" ? "National team" : lang === "de" ? "Nationalteam" : lang === "es" ? "Selección" : "Seleção")}</span>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                  </svg>
                </button>}
              </div>
            </div>
          </div>
        </header>

        <div
          data-dashboard-nav="1"
          className="flex sticky z-30 flex-col"
          style={{ top: "env(safe-area-inset-top, 0px)", background: "rgba(var(--club-primary-rgb), 0.06)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", borderBottom: "1px solid var(--surface-border)", display: natMode ? "none" : undefined }}
        >
          <div className="w-full px-2 sm:px-4">
            <div className="flex overflow-x-auto scrollbar-none snap-x w-full justify-evenly" style={{ WebkitOverflowScrolling: "touch" }}>
              {isFinalized && (() => {
                const active = activeTab === "resumo";
                return (
                  <button
                    key="resumo"
                    onClick={() => handleTabChange("resumo")}
                    className="relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 snap-start"
                    style={{ color: active ? "var(--club-primary)" : "rgba(255,255,255,0.35)" }}
                  >
                    <span style={{ color: active ? "var(--club-primary)" : "rgba(255,255,255,0.3)" }}>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </span>
                    {!isNarrow && t.tabResumo}
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                        style={{ background: "var(--club-primary)" }}
                      />
                    )}
                  </button>
                );
              })()}
              {TABS.filter((tab) => !isDemo || tab.id !== "configuracoes").map((tab) => {
                const active = activeTab === tab.id;
                const unreadCount =
                  tab.id === "diretoria" ? diretoriaUnread
                  : tab.id === "noticias" ? noticiasUnread
                  : 0;
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className="relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 snap-start"
                    style={{
                      color: active ? "var(--club-primary)" : "rgba(255,255,255,0.35)",
                    }}
                  >
                    <span style={{ color: active ? "var(--club-primary)" : "rgba(255,255,255,0.3)" }}>
                      {tab.icon}
                    </span>
                    {!isNarrow && (tab.id === "painel" ? painelTabLabel : (tabLabels[tab.id] ?? tab.label))}
                    {tab.id === "transferencias" && transfers.length > 0 && (
                      <span
                        className="text-xs font-bold px-1.5 py-0.5 rounded-full tabular-nums min-w-[20px] text-center"
                        style={{
                          background: active ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(255,255,255,0.08)",
                          color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)",
                        }}
                      >
                        {transfers.length}
                      </span>
                    )}
                    {!active && unreadCount > 0 && (
                      <span
                        className="text-xs font-bold px-1.5 py-0.5 rounded-full tabular-nums min-w-[20px] text-center"
                        style={{
                          background: "rgba(239,68,68,0.85)",
                          color: "#fff",
                        }}
                      >
                        {unreadCount}
                      </span>
                    )}
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                        style={{ background: "var(--club-primary)" }}
                      />
                    )}
                  </button>
                );
              })}
              {/* Persistent mission "?" reopen button */}
              {showMissions && !showOnboardingEntry && !showUpgradeEntry && !isDemo && (
                <button
                  onClick={() => {
                    localStorage.setItem(`fc_widget_collapsed_${career.id}`, "0");
                    setShowMissions(true);
                    setMissionKey((k) => k + 1);
                  }}
                  className="my-auto ml-2 mr-1 flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all hover:scale-105 active:scale-95"
                  style={{
                    background: "rgba(var(--club-primary-rgb),0.15)",
                    border: "1px solid rgba(var(--club-primary-rgb),0.3)",
                    color: "var(--club-primary)",
                  }}
                  title={lang === "de" ? "Missionen" : lang === "en" ? "Missions" : lang === "es" ? "Misiones" : "Missões"}
                >
                  ?
                </button>
              )}
            </div>
          </div>
        </div>

        {isReadOnly && !isDemo && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            {editModeOverride ? (
              /* ── Edit-override active: blue banner ── */
              <div
                className="rounded-xl px-4 py-3 flex items-center gap-3 text-sm flex-wrap"
                style={{ background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.25)" }}
              >
                <svg className="w-4 h-4 text-blue-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 112.828 2.828L11.828 15.828a2 2 0 01-1.414.586H9v-2a2 2 0 01.586-1.414z" />
                </svg>
                <span className="text-blue-300/90 min-w-0">
                  {t.editModeActivePre}<strong>{displayLabel}</strong>{t.editModeActivePost}
                </span>
                <button
                  onClick={() => setEditModeOverride(false)}
                  className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-300 hover:text-white hover:bg-blue-500/20 transition-all whitespace-nowrap flex-shrink-0"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  {t.exitEditMode}
                </button>
              </div>
            ) : (
              /* ── Default: yellow read-only banner ── */
              <div
                className="rounded-xl px-4 py-3 flex items-center gap-3 text-sm flex-wrap"
                style={{ background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)" }}
              >
                <svg className="w-4 h-4 text-yellow-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span className="text-yellow-400/80 min-w-0">
                  {t.readOnlyBannerPre}<strong>{displayLabel}</strong>{t.readOnlyBannerPost}
                </span>
                <button
                  onClick={() => setShowSeasonModal(true)}
                  className="ml-auto text-yellow-400/70 hover:text-yellow-400 text-xs font-semibold underline whitespace-nowrap flex-shrink-0"
                >
                  {t.goToCurrent}
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === "painel" && noticiasPosts.length > 0 && (
          <div className="max-w-7xl mx-auto">
            <NewsTicker
              posts={tickerPosts}
              portalPhotos={portalPhotos}
              customPortalPhotos={customPortalPhotos}
              onClickPost={(postId) => {
                setFocusedPostId(postId);
                setActiveTab("noticias");
              }}
              lang={lang}
              clubLogoUrl={logoUrl}
            />
          </div>
        )}

        {natMode && (
          <ManagerNationalView
            career={career}
            seasonId={activeSeasonId}
            seasonLabel={displayLabel}
            lang={lang}
            isReadOnly={effectiveReadOnly || effectiveFinalized || !!isDemo}
            onManageTeam={() => setShowNatModal(true)}
          />
        )}
        {!natMode && activeTab === "clube" && (
          <div className="pb-0">
          <ClubeView
            careerId={career.id}
            seasonId={activeSeasonId}
            seasonLabel={seasons.find((s) => s.id === activeSeasonId)?.label ?? activeSeasonLabel}
            career={career}
            seasons={seasons}
            squad={squad}
            squadLoading={squadLoading}
            squadError={squadError}
            allPlayers={elencoPlayers}
            historicalPlayers={allTimeCareerPlayers}
            formerPlayers={formerPlayers}
            transfers={transfers}
            onRefresh={handleRefreshSquad}
            onOpenSettings={() => setActiveTab("configuracoes")}
            onOverridesUpdated={refreshOverrides}
            onPlayerRemoved={handlePlayerRemoved}
            onImportSquad={handleImportSquad}
            onCustomPlayersChange={handleCustomPlayersChange}
            onActiveSquadChange={handleActiveSquadChange}
            isReadOnly={effectiveReadOnly}
            isFinalized={effectiveFinalized}
            finalizedPlayers={finalizedSquadData?.finalizedPlayers}
            finalizedLeftIds={finalizedSquadData?.finalizedLeftIds}
            finalizedSeasonStats={finalizedSquadData?.finalizedSeasonStats}
            isCustomClub={career.isCustomClub}
            isDemo={isDemo}
          />
          </div>
        )}
        {!natMode && activeTab !== "clube" && (
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6 pb-6">
            {activeTab === "resumo" && isFinalized && (
              <SeasonSummaryView
                careerId={career.id}
                seasonId={activeSeasonId}
                seasonLabel={displayLabel}
                career={career}
                allPlayers={allTimeCareerPlayers}
                clubLogoUrl={logoUrl}
              />
            )}
            {activeTab === "painel" && (
              <>
                <InitialContextBanner career={career} />
                <PainelView
                  careerId={career.id}
                  seasonId={activeSeasonId}
                  clubName={career.clubName}
                  clubLeague={career.clubLeague}
                  clubLogoUrl={logoUrl}
                  allPlayers={allTimeCareerPlayers}
                  squadPlayers={elencoPlayers}
                  squadSize={allPlayers.length}
                  season={displayLabel}
                  matches={matches}
                  transferCount={transfers.length}
                  competitions={activeSeason?.competitions ?? career.competitions}
                  isReadOnly={effectiveReadOnly}
                  onNavigateToSettings={!isDemo ? () => setActiveTab("configuracoes") : undefined}
                  leaguePosition={leaguePositionState}
                  seasonObjectives={seasonObjectives}
                  standingsVersion={standingsVersion}
                />
              </>
            )}
            {activeTab === "partidas" && (
              <PartidasView
                careerId={career.id}
                seasonId={activeSeasonId}
                season={displayLabel}
                clubName={career.clubName}
                clubLogoUrl={logoUrl}
                matches={matches}
                draftMatches={draftMatches}
                allPlayers={allTimeCareerPlayers}
                squadPlayers={activeSquadPlayers ?? elencoPlayers}
                globalPlayers={allTimeCareerPlayers}
                onMatchAdded={handleMatchAdded}
                onMatchUpdated={handleMatchUpdated}
                onMatchDeleted={(id) => { setDraftTick((n) => n + 1); setMatches((prev) => prev.filter((m) => m.id !== id)); }}
                competitions={activeSeason?.competitions ?? career.competitions}
                isReadOnly={effectiveReadOnly}
                onNavigateToPost={(postId) => {
                  setFocusedPostId(postId);
                  setActiveTab("noticias");
                }}
              />
            )}
            {activeTab === "transferencias" && (
              <TransferenciasView
                careerId={career.id}
                seasonId={activeSeasonId}
                transfers={transfers}
                season={displayLabel}
                clubName={career.clubName}
                clubLogoUrl={logoUrl}
                allPlayers={allPlayers}
                onTransferAdded={handleTransferAdded}
                onTransferUpdated={handleTransferUpdated}
                onTransferCancelled={handleTransferCancelled}
                onHighValueSigning={handleHighValueSigning}
                onPlayerLeftInTrade={handlePlayerLeftInTrade}
                transferWindowOpen={transferWindow.open}
                transferWindowOpenCount={transferWindow.openCount}
                onToggleWindow={!effectiveReadOnly ? handleWindowToggle : undefined}
                windowActivatedCount={windowActivatedCount}
                isReadOnly={effectiveReadOnly}
              />
            )}
            {activeTab === "noticias" && (
              <NoticiasView
                career={career}
                seasonId={activeSeasonId}
                allPlayers={allTimeCareerPlayers}
                matches={matches}
                pastSeasons={seasons.filter((s) => !s.isActive)}
                isReadOnly={effectiveReadOnly}
                onGenerateBackground={handleNoticiaGenerateBackground}
                userPlan={userPlan}
                aiUsageToday={aiUsageToday}
                aiUsageLimit={aiUsageLimit}
                focusedPostId={focusedPostId}
                onClearFocusedPost={() => setFocusedPostId(undefined)}
                clubLogoUrl={logoUrl}
                isDemo={isDemo}
              />
            )}
            {activeTab === "diretoria" && (
              <DiretoriaView
                career={career}
                seasonId={activeSeasonId}
                matches={matches}
                transfers={transfers}
                squadSize={allPlayers.length}
                allPlayers={allTimeCareerPlayers}
                effectiveLeague={effectiveLeague}
                currentCompetitions={currentCompetitions}
                userPlan={userPlan}
                freeMissionsDone={allMissionsForPlanDone(career.id, "free")}
                isDemo={isDemo}
                onNewPost={handleNewPost}
              />
            )}
            {activeTab === "momentos" && (
              <MomentosView
                seasonId={activeSeasonId}
                allSeasonIds={seasons.map((s) => s.id)}
                isReadOnly={effectiveReadOnly}
                allPlayers={allPlayers}
                highlightMomentoId={highlightMomentoId}
                onClearHighlight={() => setHighlightMomentoId(undefined)}
              />
            )}
            {activeTab === "comunidade" && !isDemo && (
              <ComunidadeView career={career} lang={lang} viewerUserId={getCurrentUserId()} />
            )}
            {activeTab === "configuracoes" && !isDemo && (
              <SettingsPage
                onReloadClubs={onReloadClubs}
                careerId={career.id}
                seasonId={activeSeasonId}
                onDeleteCareer={onDeleteCareer ? () => { deleteCareer(career.id); onDeleteCareer(); } : undefined}
                userPlan={userPlan}
              />
            )}
          </div>
        )}
      </div>
      {bgGenStatus !== "idle" && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[400] flex items-center gap-3 px-4 py-3 rounded-2xl shadow-2xl transition-all duration-300"
          style={{
            background: bgGenStatus === "done"
              ? "rgba(16,185,129,0.15)"
              : bgGenStatus === "error"
              ? "rgba(239,68,68,0.15)"
              : "rgba(18,14,31,0.95)",
            border: `1px solid ${bgGenStatus === "done" ? "rgba(16,185,129,0.35)" : bgGenStatus === "error" ? "rgba(239,68,68,0.35)" : "rgba(255,255,255,0.12)"}`,
            backdropFilter: "blur(16px)",
            minWidth: 260,
            maxWidth: "90vw",
          }}
        >
          {bgGenStatus === "generating" && (
            <svg className="w-4 h-4 animate-spin flex-shrink-0" fill="none" viewBox="0 0 24 24" style={{ color: "var(--club-primary)" }}>
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          )}
          {bgGenStatus === "done" && (
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "#34d399" }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
          {bgGenStatus === "error" && (
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} style={{ color: "#f87171" }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-white/90 text-sm font-semibold leading-tight">
              {bgGenStatus === "generating" && t.bgGenGenerating}
              {bgGenStatus === "done" && t.bgGenDone}
              {bgGenStatus === "error" && t.bgGenError}
            </p>
            {bgGenLabel && (
              <p className="text-white/40 text-xs mt-0.5 truncate">{bgGenLabel}</p>
            )}
          </div>
          <button
            onClick={() => { if (bgGenTimerRef.current) clearTimeout(bgGenTimerRef.current); setBgGenStatus("idle"); }}
            className="w-6 h-6 flex items-center justify-center rounded-lg text-white/30 hover:text-white/60 transition-colors flex-shrink-0"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
      <NotificationToast toasts={toasts} onDismiss={dismissToast} />

      {/* Onboarding Entry — first time */}
      {showOnboardingEntry && (
        <OnboardingEntry
          plan={userPlan}
          clubName={career.clubName}
          clubLogoUrl={logoUrl}
          onDone={() => {
            markOnboardingSeen(career.id);
            setShowOnboardingEntry(false);
            setShowMissions(true);
          }}
        />
      )}

      {/* Plan Upgrade Entry */}
      {showUpgradeEntry && (
        <PlanUpgradeEntry
          oldPlan={upgradedFromPlan}
          newPlan={userPlan}
          onDone={() => {
            setShowUpgradeEntry(false);
            setShowMissions(true);
          }}
        />
      )}

      {/* Mission Widget */}
      {showMissions && !showOnboardingEntry && !showUpgradeEntry && !isDemo && (
        <MissionWidget
          key={missionKey}
          careerId={career.id}
          plan={userPlan}
          onNavigateTab={(tab) => handleTabChange(tab as CareerTab)}
        />
      )}

      {/* Curiosity Teasers */}
      {activeTeaserTrigger && (
        <CuriosityTeaser
          careerId={career.id}
          trigger={activeTeaserTrigger}
          onDismiss={() => setActiveTeaserTrigger(null)}
        />
      )}

      {/* Admin Notification Popup */}
      {pendingNotification && (
        <NotificationPopup
          notification={pendingNotification}
          onDismiss={() => setPendingNotification(null)}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 hidden"
        style={{
          background: "rgba(10,8,20,0.95)",
          borderTop: "1px solid rgba(255,255,255,0.08)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          ...(natMode ? { display: "none" } : {}),
        }}
      >
        <div className="flex items-stretch">
          {(
            [
              {
                id: "painel" as CareerTab,
                label: painelTabLabel,
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                  </svg>
                ),
                badge: 0,
              },
              {
                id: "partidas" as CareerTab,
                label: tabLabels["partidas"] ?? "partidas",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c0 0 2.5 4 2.5 9s-2.5 9-2.5 9M12 3c0 0-2.5 4-2.5 9s2.5 9 2.5 9M3 12h18" />
                  </svg>
                ),
                badge: 0,
              },
              {
                id: "clube" as CareerTab,
                label: tabLabels["clube"] ?? "clube",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                ),
                badge: 0,
              },
              {
                id: "diretoria" as CareerTab,
                label: tabLabels["diretoria"] ?? "diretoria",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                ),
                badge: diretoriaUnread,
              },
            ] as { id: CareerTab; label: string; icon: React.ReactNode; badge: number }[]
          ).map(({ id, label, icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => { handleTabChange(id); setShowMobileMore(false); }}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 relative"
                style={{ color: active ? "var(--club-primary)" : "rgba(255,255,255,0.4)" }}
              >
                {active && (
                  <span
                    className="absolute top-0 left-[15%] right-[15%] h-0.5 rounded-full"
                    style={{ background: "var(--club-primary)" }}
                  />
                )}
                <span className="relative">
                  {icon}
                  {!active && badge > 0 && (
                    <span
                      className="absolute -top-1 -right-1.5 min-w-[14px] h-3.5 rounded-full flex items-center justify-center text-[9px] font-bold px-0.5"
                      style={{ background: "rgba(239,68,68,0.9)", color: "#fff" }}
                    >
                      {badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium capitalize leading-none">{label}</span>
              </button>
            );
          })}
          {/* Mais / More */}
          {(() => {
            const moreActive = showMobileMore || ["transferencias", "noticias", "momentos", "configuracoes", "resumo"].includes(activeTab);
            const moreBadge = noticiasUnread + (transfers.length > 0 ? 1 : 0);
            return (
              <button
                onClick={() => setShowMobileMore((v) => !v)}
                aria-label={lang === "de" ? "Weitere Navigationsoptionen" : lang === "en" ? "More navigation options" : lang === "es" ? "Más opciones de navegación" : "Mais opções de navegação"}
                aria-expanded={showMobileMore}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 px-1 relative"
                style={{ color: moreActive ? "var(--club-primary)" : "rgba(255,255,255,0.4)" }}
              >
                {moreActive && (
                  <span
                    className="absolute top-0 left-[15%] right-[15%] h-0.5 rounded-full"
                    style={{ background: "var(--club-primary)" }}
                  />
                )}
                <span className="relative">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                  {!moreActive && moreBadge > 0 && (
                    <span
                      className="absolute -top-1 -right-1.5 min-w-[14px] h-3.5 rounded-full flex items-center justify-center text-[9px] font-bold px-0.5"
                      style={{ background: "rgba(239,68,68,0.9)", color: "#fff" }}
                    >
                      {moreBadge > 9 ? "9+" : moreBadge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-none">{lang === "de" ? "Mehr" : lang === "en" ? "More" : lang === "es" ? "Más" : "Mais"}</span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Mobile More Sheet */}
      {showMobileMore && (
        <div
          className="fixed inset-0 z-[41] sm:hidden"
          onClick={() => setShowMobileMore(false)}
        >
          <div
            className="absolute bottom-4 left-2 right-2 rounded-2xl overflow-hidden shadow-2xl"
            style={{
              background: "rgba(12,10,22,0.98)",
              border: "1px solid rgba(255,255,255,0.1)",
              backdropFilter: "blur(24px)",
              WebkitBackdropFilter: "blur(24px)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {(
              [
                ...(isFinalized ? [{ id: "resumo" as CareerTab, label: t.tabResumo, badge: 0 }] : []),
                { id: "transferencias" as CareerTab, label: tabLabels["transferencias"] ?? "transferências", badge: transfers.length },
                { id: "noticias" as CareerTab, label: tabLabels["noticias"] ?? "notícias", badge: noticiasUnread },
                { id: "momentos" as CareerTab, label: tabLabels["momentos"] ?? "momentos", badge: 0 },
                ...(!isDemo ? [{ id: "configuracoes" as CareerTab, label: lang === "de" ? "Einstellungen" : lang === "en" ? "Settings" : lang === "es" ? "Ajustes" : "Configurações", badge: 0 }] : []),
              ] as { id: CareerTab; label: string; badge: number }[]
            ).map(({ id, label, badge }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => { handleTabChange(id); setShowMobileMore(false); }}
                  className="w-full flex items-center justify-between px-5 py-3.5"
                  style={{
                    borderBottom: "1px solid rgba(255,255,255,0.05)",
                    color: active ? "var(--club-primary)" : "rgba(255,255,255,0.75)",
                  }}
                >
                  <span className="font-medium capitalize">{label}</span>
                  {badge > 0 && (
                    <span
                      className="text-xs font-bold px-1.5 py-0.5 rounded-full tabular-nums min-w-[20px] text-center"
                      style={{
                        background: active ? "rgba(var(--club-primary-rgb),0.2)" : "rgba(239,68,68,0.85)",
                        color: active ? "var(--club-primary)" : "#fff",
                      }}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
            {onSyncData && (
              <button
                onClick={() => { void handleSync(); setShowMobileMore(false); }}
                disabled={isSyncing}
                className="w-full flex items-center justify-between px-5 py-3.5"
                style={{ borderTop: "1px solid rgba(255,255,255,0.06)", color: isSyncing ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.6)" }}
              >
                <span className="font-medium flex items-center gap-2 text-sm">
                  {isSyncing
                    ? <span className="inline-block w-3.5 h-3.5 border border-white/30 border-t-white/60 rounded-full animate-spin" />
                    : <span>🔄</span>
                  }
                  {lang === "de" ? "Daten aktualisieren" : lang === "en" ? "Sync data" : lang === "es" ? "Sincronizar datos" : "Sincronizar dados"}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
