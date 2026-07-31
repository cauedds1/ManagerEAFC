import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { countryNameFromStored } from "@/lib/countryList";
import type { PlayerCareer, PlayerSeason, PlayerMatch, PlayerSeasonLeague, PlayerSeasonSummary } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import { playerApiFetch, playerRawFetch } from "@/lib/playerApi";
import { findNationalTeamByNationality, crestUrl, nationalTeamAfId, nationalTeamName } from "@/lib/nationalTeams";
import { proxyImageUrl } from "@/lib/proxyImage";
import { setAppPath, subscribePath, PLAYER_TAB_SLUG, PLAYER_SLUG_TO_TAB } from "@/lib/routeSync";
import { nextSeasonLabel, FIRST_SEASON } from "@/lib/playerSeason";
import { listSeasons, createSeason, renameSeason, finalizeSeason, activateSeason } from "@/lib/playerSeasonsApi";
import { evaluateObjectives } from "@/lib/playerObjectivesApi";
import type { Lang } from "@/lib/i18n";
import { LangToggle } from "@/components/LangToggle";
import { NotificationPopup, fetchPendingNotification } from "@/components/NotificationPopup";

const PlayerSeasonSelectModal = lazy(() => import("./PlayerSeasonSelectModal").then(m => ({ default: m.PlayerSeasonSelectModal })));
const PlayerFinalizeSeasonModal = lazy(() => import("./PlayerFinalizeSeasonModal").then(m => ({ default: m.PlayerFinalizeSeasonModal })));
const PlayerSeasonSummaryView = lazy(() => import("./PlayerSeasonSummaryView").then(m => ({ default: m.PlayerSeasonSummaryView })));
const PlayerNewSeasonModal = lazy(() => import("./PlayerNewSeasonModal").then(m => ({ default: m.PlayerNewSeasonModal })));
const PlayerAgentIntroModal = lazy(() => import("./PlayerAgentIntroModal").then(m => ({ default: m.PlayerAgentIntroModal })));
const PlayerAwardsCeremonyModal = lazy(() => import("./PlayerAwardsCeremonyModal").then(m => ({ default: m.PlayerAwardsCeremonyModal })));
const PlayerNationalTeamModal = lazy(() => import("./PlayerNationalTeamModal").then(m => ({ default: m.PlayerNationalTeamModal })));
const PlayerContextSwitchOverlay = lazy(() => import("./PlayerContextSwitchOverlay").then(m => ({ default: m.PlayerContextSwitchOverlay })));

const PlayerCareerProfile = lazy(() => import("./PlayerCareerProfile").then(m => ({ default: m.PlayerCareerProfile })));
const PlayerMatchLog = lazy(() => import("./PlayerMatchLog").then(m => ({ default: m.PlayerMatchLog })));
const PlayerStarHub = lazy(() => import("./PlayerStarHub").then(m => ({ default: m.PlayerStarHub })));
const PlayerClubTimeline = lazy(() => import("./PlayerClubTimeline").then(m => ({ default: m.PlayerClubTimeline })));
const PlayerCompetitionsView = lazy(() => import("./PlayerCompetitionsView").then(m => ({ default: m.PlayerCompetitionsView })));
const PlayerTransfersTab = lazy(() => import("./PlayerTransfersTab").then(m => ({ default: m.PlayerTransfersTab })));
const PlayerNewsView = lazy(() => import("./PlayerNewsView").then(m => ({ default: m.PlayerNewsView })));
const PlayerTwitterFeed = lazy(() => import("./PlayerTwitterFeed").then(m => ({ default: m.PlayerTwitterFeed })));
const PlayerChatView = lazy(() => import("./PlayerChatView").then(m => ({ default: m.PlayerChatView })));
const PlayerDressingRoom = lazy(() => import("./PlayerDressingRoom").then(m => ({ default: m.PlayerDressingRoom })));
const PlayerSquadView = lazy(() => import("./PlayerSquadView").then(m => ({ default: m.PlayerSquadView })));
const PlayerRecordsView = lazy(() => import("./PlayerRecordsView").then(m => ({ default: m.PlayerRecordsView })));
const PlayerSponsorsView = lazy(() => import("./PlayerSponsorsView").then(m => ({ default: m.PlayerSponsorsView })));
const PlayerTimelineView = lazy(() => import("./PlayerTimelineView").then(m => ({ default: m.PlayerTimelineView })));
const PlayerSettingsView = lazy(() => import("./PlayerSettingsView").then(m => ({ default: m.PlayerSettingsView })));

const G = "#00e676";
const G_RGB = "0,230,118";

type TabId = "overview" | "matches" | "craque" | "timeline" | "records" | "elenco" | "clubs" | "competitions" | "transfers" | "sponsors" | "news" | "social" | "chat" | "dressing" | "config";

interface Props {
  careerId: number;
  onBack: () => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  allClubs: ClubEntry[];
  /** Deep-link boot tab (from the URL); falls back to the profile tab. */
  initialTab?: string;
}

function TabLoader() {
  return (
    <div className="flex justify-center p-10">
      <div
        className="animate-spin"
        style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }}
      />
    </div>
  );
}

const TABS: Array<{
  id: TabId;
  icon: React.ReactNode;
  label: Record<Lang, string>;
}> = [
  {
    id: "overview",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
    label: { pt: "Perfil", en: "Profile", de: "Profil", es: "Perfil" },
  },
  {
    id: "matches",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c0 0 2.5 4 2.5 9s-2.5 9-2.5 9M12 3c0 0-2.5 4-2.5 9s2.5 9 2.5 9M3 12h18" />
      </svg>
    ),
    label: { pt: "Partidas", en: "Matches", de: "Spiele", es: "Partidos" },
  },
  {
    id: "craque",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>
    ),
    label: { pt: "Craque", en: "Star", de: "Star", es: "Crack" },
  },
  {
    id: "timeline",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    label: { pt: "Trajetória", en: "Journey", de: "Werdegang", es: "Trayectoria" },
  },
  {
    id: "records",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4zM5 4H4a2 2 0 00-2 2 3 3 0 003 3M19 4h1a2 2 0 012 2 3 3 0 01-3 3" />
      </svg>
    ),
    label: { pt: "Recordes", en: "Records", de: "Rekorde", es: "Récords" },
  },
  {
    id: "elenco",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
    label: { pt: "Elenco", en: "Squad", de: "Kader", es: "Plantilla" },
  },
  {
    id: "clubs",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
        <polyline strokeLinecap="round" strokeLinejoin="round" points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
    label: { pt: "Clubes", en: "Clubs", de: "Vereine", es: "Clubes" },
  },
  {
    id: "competitions",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 21h8M12 17v4M6 4h12v4a6 6 0 01-12 0V4zM6 8H4a2 2 0 01-2-2V5a1 1 0 011-1h2m12 4h2a2 2 0 002-2V5a1 1 0 00-1-1h-2" />
      </svg>
    ),
    label: { pt: "Competições", en: "Competitions", de: "Wettbewerbe", es: "Competiciones" },
  },
  {
    id: "transfers",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
      </svg>
    ),
    label: { pt: "Transf.", en: "Transfers", de: "Transfers", es: "Transf." },
  },
  {
    id: "sponsors",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
    label: { pt: "Patroc.", en: "Sponsors", de: "Sponsoren", es: "Patroc." },
  },
  {
    id: "news",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 12h6m-6-4h2" />
      </svg>
    ),
    label: { pt: "Notícias", en: "News", de: "Nachrichten", es: "Noticias" },
  },
  {
    id: "social",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    ),
    label: { pt: "Social", en: "Social", de: "Social", es: "Social" },
  },
  {
    id: "chat",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    label: { pt: "Diretoria", en: "Staff", de: "Kader", es: "Cuerpo T." },
  },
  {
    id: "dressing",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    label: { pt: "Vestiário", en: "Dressing", de: "Kabine", es: "Vestuario" },
  },
  {
    id: "config",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    label: { pt: "Config", en: "Settings", de: "Optionen", es: "Config" },
  },
];

// Tabs temporarily hidden from the nav (still routable/rendered if reached).
// "dressing" (Vestiário) is hidden for all plans for now.
const HIDDEN_TABS: ReadonlySet<TabId> = new Set(["dressing"]);

// The national-team side has its own (currently reduced) menu; more tabs land
// here as the national squad/board/competitions ship.
const NATIONAL_TABS: ReadonlySet<TabId> = new Set(["overview", "matches", "elenco"]);
const VISIBLE_TABS = TABS.filter((t) => !HIDDEN_TABS.has(t.id));

// Portuguese abbreviations only. Everywhere else the incoming EA code (CB, LB,
// CDM, ST…) is already the international standard, so it is shown as-is —
// "ZAG"/"VOL"/"MEI" were leaking to EN/DE/ES users.
const POSITION_INITIALS_PT: Record<string, string> = {
  GK: "GOL", CB: "ZAG", LB: "LE", RB: "LD", CDM: "VOL", CM: "MC",
  CAM: "MEI", LW: "PE", RW: "PD", CF: "SA", ST: "CA",
};

export function PlayerDashboard({ careerId, onBack, lang, setLang, allClubs , initialTab }: Props) {
  const [career, setCareer] = useState<PlayerCareer | null>(null);
  // Admin popup (fetches once; fetchPendingNotification no-ops without a token).
  const [pendingNotification, setPendingNotification] = useState<{ id: number; title: string; body: string; imageUrl: string | null; requiresResponse: boolean } | null>(null);
  useEffect(() => {
    fetchPendingNotification().then((notif) => { if (notif) setPendingNotification(notif); });
  }, []);
  const [activeTab, setActiveTab] = useState<TabId>(() => (initialTab && TABS.some((tb) => tb.id === initialTab) ? initialTab as TabId : "overview"));
  // Club ⇄ National context (they coexist; the toggle only switches the view).
  const [teamContext, setTeamContext] = useState<"club" | "national">("club");
  const [showNationalModal, setShowNationalModal] = useState(false);
  const [switchAnim, setSwitchAnim] = useState<{ fromLogo?: string; toLogo?: string; toLabel: string } | null>(null);

  // Season management
  const [seasons, setSeasons] = useState<PlayerSeason[]>([]);
  const [seasonMatches, setSeasonMatches] = useState<PlayerMatch[]>([]);
  const [showSeasons, setShowSeasons] = useState(false);
  const [finalizeTarget, setFinalizeTarget] = useState<PlayerSeason | null>(null);
  const [summaryTarget, setSummaryTarget] = useState<PlayerSeason | null>(null);
  const [ceremonySeason, setCeremonySeason] = useState<string | null>(null);
  const [ceremonySuggestions, setCeremonySuggestions] = useState<unknown[] | null>(null);
  const [pendingSummary, setPendingSummary] = useState<PlayerSeason | null>(null);
  const [showNewSeason, setShowNewSeason] = useState(false);
  const [seasonBusy, setSeasonBusy] = useState(false);

  const fetchFailsRef = useRef(0);
  const fetchCareer = useCallback(async () => {
    try {
      const data = await playerApiFetch<{ career: PlayerCareer }>(`/player/careers/${careerId}`);
      fetchFailsRef.current = 0;
      setCareer(data.career);
    } catch {
      // A restored career id that no longer exists (deleted on another device)
      // would strand the user on a permanent skeleton — bail back to the list.
      fetchFailsRef.current += 1;
      if (fetchFailsRef.current >= 2) onBack();
    }
  }, [careerId, onBack]);

  useEffect(() => { void fetchCareer(); }, [fetchCareer]);

  // Pre-define the national team from the player's nationality (once), so the
  // Club⇄Seleção toggle already points at e.g. Brazil for a Brazilian player.
  const natPreselectRef = useRef(false);
  useEffect(() => {
    if (natPreselectRef.current || !career) return;
    // nationalTeamId === -1 is the "user explicitly ended the national team"
    // sentinel — never re-derive it from nationality after that.
    if ((career.nationalTeamId ?? 0) === -1) { natPreselectRef.current = true; return; }

    if (!career.nationalTeamName) {
      // Never set → pre-define from the player's nationality.
      if (!career.nationality) return;
      const entry = findNationalTeamByNationality(career.nationality);
      if (!entry) { natPreselectRef.current = true; return; }
      natPreselectRef.current = true;
      const body = { nationalTeamName: nationalTeamName(entry, lang), nationalTeamLogo: crestUrl(entry.code), nationalTeamId: nationalTeamAfId(entry.code) };
      void playerRawFetch(`/api/player/careers/${careerId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(() => fetchCareer()).catch(() => {});
      return;
    }

    // Already set but with no api-football id (legacy flag-only saves): upgrade
    // to the real crest + id ONLY when the saved name matches the entry — a
    // deliberately chosen different selection (e.g. called up by Peru while
    // Brazilian) must never be clobbered by the nationality-derived one.
    const entry = findNationalTeamByNationality(career.nationalTeamName);
    natPreselectRef.current = true;
    if (!entry) return;
    const afId = nationalTeamAfId(entry.code);
    if (afId > 0 && (career.nationalTeamId ?? 0) === 0) {
      void playerRawFetch(`/api/player/careers/${careerId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nationalTeamLogo: crestUrl(entry.code), nationalTeamId: afId }) })
        .then(() => fetchCareer()).catch(() => {});
    }
  }, [career, careerId, lang, fetchCareer]);

  // Agent intro: on a brand-new career (no objectives yet, not shown before),
  // the agent comes in to propose the season's objectives.
  const [showAgentIntro, setShowAgentIntro] = useState(false);
  const [agentIntroMode, setAgentIntroMode] = useState<"welcome" | "season">("welcome");
  const introCheckedRef = useRef(false);
  useEffect(() => {
    if (!career || introCheckedRef.current) return;
    introCheckedRef.current = true;
    const flagKey = `fc_player_obj_intro_${career.id}`;
    try { if (localStorage.getItem(flagKey)) return; } catch { /* ignore */ }
    void playerApiFetch<{ objectives: unknown[] }>(`/player/${career.id}/objectives`)
      .then((d) => {
        if ((d.objectives?.length ?? 0) === 0) {
          try { localStorage.setItem(flagKey, "1"); } catch { /* ignore */ }
          setShowAgentIntro(true);
        }
      })
      .catch(() => {});
  }, [career]);

  // Load seasons + all matches (for per-season W-D-L and summaries).
  const loadSeasonData = useCallback(async () => {
    try {
      const [ss, mres] = await Promise.all([
        listSeasons(careerId),
        playerApiFetch<{ matches: PlayerMatch[] }>(`/player/${careerId}/matches`).catch(() => ({ matches: [] as PlayerMatch[] })),
      ]);
      setSeasons(ss);
      // Club-context only: finalize/summary W-D-L must not include national games.
      setSeasonMatches((mres.matches ?? []).filter((m) => (m.teamContext ?? "club") === "club"));
    } catch { /* ignore */ }
  }, [careerId]);

  const openSeasons = async () => { await loadSeasonData(); setShowSeasons(true); };

  const handleNewSeason = async (label: string) => {
    setSeasonBusy(true);
    try {
      await createSeason(careerId, label);
      await Promise.all([fetchCareer(), loadSeasonData()]);
      setShowNewSeason(false);
      setShowSeasons(false);
      // New season started → the agent returns with goals based on last season.
      setAgentIntroMode("season");
      setShowAgentIntro(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro ao criar temporada");
    } finally { setSeasonBusy(false); }
  };

  const handleRename = async (seasonId: number, label: string) => {
    try { await renameSeason(seasonId, label); await Promise.all([fetchCareer(), loadSeasonData()]); }
    catch (err) { alert(err instanceof Error ? err.message : "Erro ao renomear temporada"); }
  };

  const handleActivate = async (season: PlayerSeason) => {
    // Activating a past season redirects NEW matches to that season's label —
    // make sure the user understands before switching back.
    const warn = lang === "en" ? `Activate "${season.label}"? New matches will be registered under this season.`
      : lang === "de" ? `"${season.label}" aktivieren? Neue Spiele werden dieser Saison zugeordnet.`
      : lang === "es" ? `¿Activar "${season.label}"? Los nuevos partidos se registrarán en esta temporada.`
      : `Ativar "${season.label}"? As novas partidas serão registradas nesta temporada.`;
    if (!confirm(warn)) return;
    try { await activateSeason(season.id); await Promise.all([fetchCareer(), loadSeasonData()]); setShowSeasons(false); } catch { /* ignore */ }
  };

  const handleFinalizeConfirm = async (league: PlayerSeasonLeague, titles: string[]) => {
    if (!finalizeTarget) return;
    setSeasonBusy(true);
    try {
      const summary: PlayerSeasonSummary = { league, titles, finalizedAt: Date.now() };
      await finalizeSeason(finalizeTarget.id, summary);
      // Season is now closed → settle objectives (unmet ones become "failed").
      await evaluateObjectives(careerId, finalizeTarget.label, lang).catch(() => []);
      await loadSeasonData();
      const done = finalizeTarget;
      setFinalizeTarget(null);
      const summaryTgt = { ...done, finalized: true, summaryJson: JSON.stringify(summary) };
      // Award ceremony first (suggests individual honours from the season's own
      // numbers). Empty list → straight to the summary; a FAILED pre-check
      // opens the ceremony anyway (it refetches) — the ceremony is the only
      // chance to confirm this season's awards, never skip it on a hiccup.
      let suggestions: unknown[] | null = null;
      try {
        const d = await playerApiFetch<{ suggestions?: unknown[] }>(`/player/${careerId}/awards/suggestions?season=${encodeURIComponent(done.label)}`);
        suggestions = Array.isArray(d.suggestions) ? d.suggestions : [];
      } catch { suggestions = null; /* unknown → let the ceremony retry */ }
      if (suggestions === null || suggestions.length > 0) {
        setCeremonySuggestions(suggestions);
        setPendingSummary(summaryTgt);
        setCeremonySeason(done.label);
      } else {
        setSummaryTarget(summaryTgt);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro ao finalizar temporada");
    }
    finally { setSeasonBusy(false); }
  };

  const renderTab = () => {
    const commonProps = { careerId, lang };
    switch (activeTab) {
      case "overview":    return <PlayerCareerProfile careerId={careerId} career={career} lang={lang} teamContext={teamContext} onCareerUpdated={fetchCareer} onManageNationalTeam={() => setShowNationalModal(true)} />;
      case "matches":     return <PlayerMatchLog {...commonProps} career={career} currentSeason={career?.currentSeason} teamContext={teamContext} />;
      case "craque":      return <PlayerStarHub careerId={careerId} career={career} lang={lang} onCareerUpdated={fetchCareer} />;
      case "timeline":    return <PlayerTimelineView careerId={careerId} career={career} lang={lang} />;
      case "records":     return <PlayerRecordsView careerId={careerId} career={career} lang={lang} />;
      case "elenco":      return <PlayerSquadView career={career} lang={lang} allClubs={allClubs} onCareerUpdated={fetchCareer} teamContext={teamContext} />;
      case "clubs":       return <PlayerClubTimeline {...commonProps} />;
      case "competitions": return <PlayerCompetitionsView careerId={careerId} career={career} lang={lang} />;
      case "transfers":   return <PlayerTransfersTab career={career} allClubs={allClubs} lang={lang} onCareerUpdated={fetchCareer} />;
      case "sponsors":    return <PlayerSponsorsView careerId={careerId} career={career} lang={lang} />;
      case "news":        return <PlayerNewsView careerId={careerId} career={career} lang={lang} />;
      case "social":      return <PlayerTwitterFeed careerId={careerId} career={career} lang={lang} />;
      case "chat":        return <PlayerChatView careerId={careerId} career={career} lang={lang} />;
      case "dressing":    return <PlayerDressingRoom {...commonProps} />;
      case "config":      return <PlayerSettingsView careerId={careerId} career={career} lang={lang} onDeleted={onBack} />;
      default:            return null;
    }
  };

  // ── Club ⇄ National toggle ──
  const resolveLogo = (raw?: string) => raw ? (/^(https?:|data:|blob:)/.test(raw) ? raw : `/api/storage${raw}`) : undefined;
  const clubLogoSrc = resolveLogo(career?.clubLogo);
  // Careers saved before the proxy fix hold the raw api-sports URL, which the
  // CDN refuses to serve to browsers — always route through the image proxy.
  const natLogoSrc = proxyImageUrl(career?.nationalTeamLogo) || undefined;
  const handleToggleContext = () => {
    if (teamContext === "club") {
      if (!career?.nationalTeamName) { setShowNationalModal(true); return; } // not called up yet
      setSwitchAnim({ fromLogo: clubLogoSrc, toLogo: natLogoSrc, toLabel: career.nationalTeamName });
    } else {
      setSwitchAnim({ fromLogo: natLogoSrc, toLogo: clubLogoSrc, toLabel: career?.clubName || (lang === "pt" ? "Clube" : "Club") });
    }
  };
  const finishSwitch = useCallback(() => {
    setSwitchAnim(null);
    setTeamContext((prev) => {
      const next = prev === "club" ? "national" : "club";
      try { localStorage.setItem(`fc_player_ctx_${careerId}`, next); } catch { /* ignore */ }
      if (next === "national") setActiveTab((tab) => (NATIONAL_TABS.has(tab) ? tab : "overview"));
      return next;
    });
  }, [careerId]);
  // Safety net: if the lazy overlay chunk fails to load (offline PWA / stale
  // cache), the switch must still happen — don't leave the toggle dead.
  useEffect(() => {
    if (!switchAnim) return;
    const id = setTimeout(() => finishSwitch(), 2800);
    return () => clearTimeout(id);
  }, [switchAnim, finishSwitch]);
  // Restore the last-used context for this career (World Cup runs survive reloads).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`fc_player_ctx_${careerId}`);
      if (saved === "national") {
        setTeamContext("national");
        setActiveTab((tab) => (NATIONAL_TABS.has(tab) ? tab : "overview"));
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerId]);
  // URL mirror: /jogador/{aba} (or /jogador/selecao/{aba} in national context)
  // — gives analytics a per-tab breakdown and makes every tab shareable.
  useEffect(() => {
    const slug = PLAYER_TAB_SLUG[activeTab] ?? activeTab;
    setAppPath(teamContext === "national" ? `/jogador/selecao/${slug}` : `/jogador/${slug}`);
  }, [activeTab, teamContext]);
  // Browser/PWA back: walk to the popped tab. Context boundaries are ignored
  // (back never silently flips club ⇄ national — the toggle owns that).
  const popHandlerRef = useRef<(segs: string[]) => void>(() => {});
  popHandlerRef.current = (segs) => {
    if (segs[0] !== "jogador" && segs[0] !== "player") return;
    const natSeg = segs[1] === "selecao" || segs[1] === "national";
    if (natSeg !== (teamContext === "national")) return;
    const slug = natSeg ? (segs[2] ?? "") : (segs[1] ?? "");
    const target = PLAYER_SLUG_TO_TAB[slug] as TabId | undefined;
    if (!target || target === activeTab) return;
    if (teamContext === "national" && !NATIONAL_TABS.has(target)) return;
    setActiveTab(target);
  };
  useEffect(() => subscribePath((segs) => popHandlerRef.current(segs)), []);
  const visibleTabs = teamContext === "national" ? VISIBLE_TABS.filter((tb) => NATIONAL_TABS.has(tb.id)) : VISIBLE_TABS;
  // National side runs on the sky-blue accent so the whole nav reads "Seleção".
  const ctxAccent = teamContext === "national" ? "#38bdf8" : G;

  const posLabel = career?.position
    ? (lang === "pt" ? (POSITION_INITIALS_PT[career.position] ?? career.position) : career.position)
    : null;
  const tabLabel = lang === "pt" ? "Carreiras" : lang === "es" ? "Carreras" : lang === "de" ? "Karrieren" : "Careers";

  // Header avatar: use the player's photo when set (falls back to initials on
  // load error). Reset the error flag whenever the photo changes.
  const [avatarErr, setAvatarErr] = useState(false);
  const rawPhoto = career?.photo ?? "";
  useEffect(() => { setAvatarErr(false); }, [rawPhoto]);
  const avatarSrc = !avatarErr && rawPhoto
    ? (/^(https?:|data:|blob:)/.test(rawPhoto) ? rawPhoto : `/api/storage${rawPhoto}`)
    : null;

  return (
    <div className="relative h-full flex flex-col" style={{ background: "#09090f" }}>

      {/* ── Scrollable area (header + nav + content) ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)", WebkitOverflowScrolling: "touch" }}>

        {/* ── HEADER ── */}
        <header
          className="relative w-full overflow-hidden"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.07)", paddingTop: "env(safe-area-inset-top, 0px)" }}
        >
          {/* Gradient glow — green, same opacity as Manager */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage: `radial-gradient(circle at 15% 50%, ${G} 0%, transparent 55%), radial-gradient(circle at 85% 50%, rgba(${G_RGB},0.4) 0%, transparent 55%)`,
            }}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-5">

            {/* Top row: breadcrumb ← Carreiras */}
            <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
              <button
                onClick={onBack}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/80 text-xs font-medium transition-colors duration-200 flex-shrink-0"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
                {tabLabel}
              </button>
            </div>

            {/* Bottom row: player avatar + info */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 sm:gap-4">
                {/* Avatar — player photo when set, otherwise position initials. */}
                <div
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center flex-shrink-0 overflow-hidden"
                  style={{
                    background: `rgba(${G_RGB},0.1)`,
                    border: `1px solid rgba(${G_RGB},0.2)`,
                    boxShadow: `0 0 30px rgba(${G_RGB},0.1)`,
                  }}
                >
                  {avatarSrc ? (
                    <img src={avatarSrc} alt={career?.playerName ?? ""} className="w-full h-full object-cover" onError={() => setAvatarErr(true)} />
                  ) : (
                    <span className="text-base sm:text-xl font-black" style={{ color: G }}>
                      {posLabel ?? "⚽"}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight truncate">
                    {career?.playerName ?? "…"}
                  </h1>
                  <p className="text-white/50 text-xs sm:text-sm">
                    {[posLabel, countryNameFromStored(career?.nationality, lang)].filter(Boolean).join(" · ")}
                  </p>
                  {career?.birthYear && (
                    <p className="text-white/20 text-xs mt-0.5 hidden sm:block">
                      {lang === "pt" ? "Nascido em" : lang === "es" ? "Nacido en" : lang === "de" ? "Geb." : "Born"} {career.birthYear}
                    </p>
                  )}
                </div>
              </div>

              {/* Right: context toggle + season + language toggle + "Player Mode" badge */}
              <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0 flex-wrap justify-end">
                {/* Club ⇄ National toggle */}
                <button
                  onClick={handleToggleContext}
                  disabled={!career}
                  className="flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-lg transition-all hover:opacity-90 active:scale-95"
                  style={{
                    background: teamContext === "national" ? "rgba(56,189,248,0.1)" : `rgba(${G_RGB},0.08)`,
                    border: teamContext === "national" ? "1px solid rgba(56,189,248,0.3)" : `1px solid rgba(${G_RGB},0.2)`,
                    cursor: career ? "pointer" : "default",
                  }}
                  title={teamContext === "club"
                    ? (career?.nationalTeamName
                        ? `${lang === "pt" ? "Ir para" : lang === "de" ? "Wechseln zu" : lang === "es" ? "Ir a" : "Go to"} ${career.nationalTeamName}`
                        : (lang === "pt" ? "Definir seleção" : lang === "de" ? "Nationalteam festlegen" : lang === "es" ? "Definir selección" : "Set national team"))
                    : (career?.clubName || (lang === "pt" ? "Voltar ao clube" : lang === "de" ? "Zurück zum Verein" : lang === "es" ? "Volver al club" : "Back to club"))}
                >
                  {teamContext === "national"
                    ? (natLogoSrc ? <img src={natLogoSrc} alt="" className="w-5 h-5 object-contain" /> : <span style={{ fontSize: 13 }}>🏳️</span>)
                    : (clubLogoSrc ? <img src={clubLogoSrc} alt="" className="w-5 h-5 object-contain rounded" /> : <span style={{ fontSize: 13 }}>🛡️</span>)}
                  <span className="text-xs font-black truncate max-w-[120px]" style={{ color: teamContext === "national" ? "#38bdf8" : G }}>
                    {teamContext === "national" ? (career?.nationalTeamName || (lang === "pt" ? "Seleção" : lang === "de" ? "Nationalteam" : lang === "es" ? "Selección" : "National team")) : (lang === "pt" ? "Clube" : lang === "es" ? "Club" : lang === "de" ? "Verein" : "Club")}
                  </span>
                  <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke={teamContext === "national" ? "#38bdf8" : G} strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4" /></svg>
                </button>
                {/* Season control — opens the Seasons panel */}
                <button
                  onClick={() => void openSeasons()}
                  disabled={!career}
                  className="flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 rounded-lg transition-all hover:opacity-90 active:scale-95"
                  style={{ background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.2)`, cursor: career ? "pointer" : "default" }}
                  title={lang === "pt" ? "Temporadas" : lang === "es" ? "Temporadas" : lang === "de" ? "Saisons" : "Seasons"}
                >
                  <span style={{ fontSize: 11 }}>📅</span>
                  <span className="text-xs font-black tabular-nums" style={{ color: G }}>{career?.currentSeason ?? FIRST_SEASON}</span>
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke={G} strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                </button>
                <div
                  className="px-1.5 py-1 rounded-lg"
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}
                >
                  <LangToggle lang={lang} setLang={setLang} />
                </div>
                <div
                  className="px-3 py-1.5 rounded-lg text-xs font-bold hidden sm:block"
                  style={{
                    background: `rgba(${G_RGB},0.1)`,
                    border: `1px solid rgba(${G_RGB},0.25)`,
                    color: G,
                  }}
                >
                  🎮 Player Mode
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* ── TAB NAV (sticky) ── */}
        <div
          className="sticky z-30"
          style={{
            // Stick below the iOS notch/status bar in standalone PWA
            // (viewport-fit=cover makes the inset non-zero there; 0 elsewhere).
            top: "env(safe-area-inset-top, 0px)",
            background: `rgba(${G_RGB},0.04)`,
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            borderBottom: "1px solid rgba(255,255,255,0.07)",
          }}
        >
          <div className="w-full px-2 sm:px-4">
            <div
              className="flex overflow-x-auto snap-x w-full justify-start lg:justify-evenly"
              style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" } as React.CSSProperties}
            >
              {visibleTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className="relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 snap-start"
                    style={{ color: active ? ctxAccent : "rgba(255,255,255,0.35)" }}
                  >
                    <span style={{ color: active ? ctxAccent : "rgba(255,255,255,0.3)" }}>
                      {tab.icon}
                    </span>
                    {tab.label[lang] ?? tab.label.pt}
                    {active && (
                      <span
                        className="absolute bottom-0 left-0 right-0 rounded-full"
                        style={{ height: 2, background: ctxAccent }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── TAB CONTENT ── */}
        <Suspense fallback={<TabLoader />}>
          {career !== null || activeTab === "overview" ? renderTab() : <TabLoader />}
        </Suspense>

      </div>

      {/* ── Season management overlays ── */}
      <Suspense fallback={null}>
        {showSeasons && (
          <PlayerSeasonSelectModal
            seasons={seasons}
            matches={seasonMatches}
            activeLabel={career?.currentSeason ?? FIRST_SEASON}
            lang={lang}
            busy={seasonBusy}
            onClose={() => setShowSeasons(false)}
            onNewSeason={() => setShowNewSeason(true)}
            onRename={(id, label) => void handleRename(id, label)}
            onFinalize={(s) => { setShowSeasons(false); setFinalizeTarget(s); }}
            onViewSummary={(s) => { setShowSeasons(false); setSummaryTarget(s); }}
            onActivate={(s) => void handleActivate(s)}
          />
        )}
        {showNewSeason && (
          <PlayerNewSeasonModal
            defaultLabel={nextSeasonLabel(career?.currentSeason)}
            lang={lang}
            saving={seasonBusy}
            onCancel={() => setShowNewSeason(false)}
            onConfirm={(label) => void handleNewSeason(label)}
          />
        )}
        {finalizeTarget && (
          <PlayerFinalizeSeasonModal
            season={finalizeTarget}
            matches={seasonMatches}
            lang={lang}
            saving={seasonBusy}
            onCancel={() => setFinalizeTarget(null)}
            onConfirm={(league, titles) => void handleFinalizeConfirm(league, titles)}
          />
        )}
        {ceremonySeason && (
          <PlayerAwardsCeremonyModal
            careerId={careerId}
            season={ceremonySeason}
            lang={lang}
            initialSuggestions={ceremonySuggestions as never}
            onConfirmed={() => { void loadSeasonData(); }}
            onClose={() => {
              setCeremonySeason(null);
              setCeremonySuggestions(null);
              if (pendingSummary) { setSummaryTarget(pendingSummary); setPendingSummary(null); }
            }}
          />
        )}
        {summaryTarget && (
          <PlayerSeasonSummaryView
            season={summaryTarget}
            matches={seasonMatches}
            career={career}
            lang={lang}
            onClose={() => {
              // If the season just finalized is still the active one, nudge the
              // user into starting the next season so new matches don't keep
              // landing in the closed season.
              const wasActive = summaryTarget.label === career?.currentSeason;
              setSummaryTarget(null);
              if (wasActive) setShowNewSeason(true);
            }}
          />
        )}
        {showAgentIntro && career && (
          <PlayerAgentIntroModal
            career={career}
            lang={lang}
            mode={agentIntroMode}
            onClose={() => setShowAgentIntro(false)}
            onGenerated={() => setActiveTab(teamContext === "national" ? "overview" : "craque")}
          />
        )}
        {showNationalModal && (
          <PlayerNationalTeamModal
            careerId={careerId}
            career={career}
            lang={lang}
            onClose={() => setShowNationalModal(false)}
            onSaved={() => { setShowNationalModal(false); void fetchCareer(); }}
          />
        )}
        {switchAnim && (
          <PlayerContextSwitchOverlay
            fromLogo={switchAnim.fromLogo}
            toLogo={switchAnim.toLogo}
            toLabel={switchAnim.toLabel}
            accent={teamContext === "club" ? "#38bdf8" : G}
            onDone={finishSwitch}
          />
        )}
      </Suspense>

      {/* Admin notification popup — same read-once-per-user mechanism as the
          manager dashboard, so a notification seen in either mode never
          reappears in the other. */}
      {pendingNotification && (
        <NotificationPopup
          notification={pendingNotification}
          onDismiss={() => setPendingNotification(null)}
        />
      )}
    </div>
  );
}
