import React, { useState, useEffect, useCallback, useRef, useContext } from "react";
import { ScanLab } from "./ScanLab";
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// ─── i18n ────────────────────────────────────────────────────────────────────
type AdminLang = "pt" | "en";

const TR = {
  pt: {
    loading: "Carregando...", cancel: "Cancelar", confirm: "Confirmar", noData: "Sem dados",
    overview: "Visão Geral", overviewSub: "Dados em tempo real do banco de produção.",
    onlineNow: "Online agora", noOnlineUsers: "Nenhum usuário ativo nos últimos 15 minutos",
    recentLogins: "Últimos acessos", userGrowth: "Crescimento de Usuários",
    userGrowthSub: "Novos cadastros nos últimos 30 dias", topTeams: "Top Times",
    topTeamsSub: "Times mais selecionados nas carreiras", planDistribution: "Distribuição de Planos",
    planDistributionSub: "Percentual por tipo de plano", genToday: "Gerações Hoje",
    genTodayReset: "reset diário", noRegistrations: "Sem cadastros nos últimos 30 dias",
    users: "usuários", totalUsers: "Total Usuários", active7d: "Ativos (7d)",
    active7dSub: "último login", totalCareers: "Total Carreiras", totalPlayerCareers: "Carreiras Jogador", totalMatches: "Total Partidas",
    aiGens: "Gerações de IA", aiGensSub: "acumulado", openBugs: "Bugs em Aberto",
    activityActive: "Ativo", activityRecent: "Recente", activityInactive: "Inativo", activityNever: "Nunca",
    filterAll: "Todos", filterActive: "Ativos (7d)", filterRecent: "Recentes (30d)", filterInactive: "Inativos",
    usersTitle: "Usuários", usersSearch: "Buscar por nome ou email...",
    colName: "Nome", colActivity: "Atividade", colPlan: "Plano", colClubs: "Clube(s)",
    colMatches: "Partidas", colAI: "IA", colSeasons: "Temp.", colLastLogin: "Último Login",
    colRegistration: "Cadastro", colAction: "Ação", noUsersFound: "Nenhum usuário encontrado",
    prevPage: "← Anterior", nextPage: "Próxima →", viewAsUser: "Visualizar como usuário",
    opening: "Abrindo...", changePlan: "Alterar Plano", planChanged: "Plano alterado para",
    planChangedSuffix: "com sucesso.", careers: "Carreiras", noCareers: "Sem carreiras",
    playerCareers: "Modo Jogador", noPlayerCareers: "Sem carreiras no modo jogador",
    colPlayerMode: "Mod. Jogador", sortPlayerCareers: "modo jogador", goalsLbl: "gols", assistsLbl: "assist.",
    bugsReported: "Bugs Reportados", userDetail: "Detalhe do Usuário", aiGensUser: "Gerações IA",
    registration: "Cadastro", lastLogin: "Último Login", seasons: "temp.", matches: "partidas",
    open: "Aberto", resolved: "Resolvido", pageLbl: "Página:",
    usersRegistered: "usuários cadastrados", usersOf: "de",
    sortedBy: "· ordenados por", sortActivity: "atividade", sortRegistration: "cadastro",
    sortMatches: "partidas", sortAI: "uso de IA", sortSeasons: "temporadas", sortClubs: "clubes",
    sortName: "nome", sortPlan: "plano",
    bugReports: "Bug Reports", noBugReports: "Nenhum bug report ainda.",
    bugResolve: "Resolver", bugReopen: "Reabrir",
    careerRecovery: "Recuperação de Carreira",
    careerRecoverySub: "Recupera uma carreira órfã (sem user_id) associando-a a um usuário existente.",
    clubName: "Nome do Clube", league: "Liga", coachSection: "Técnico",
    coachName: "Nome", coachNationality: "Nacionalidade", coachFlag: "Bandeira (emoji)", coachAge: "Idade",
    recovering: "Recuperando...", recoverCareer: "Recuperar Carreira", detailedResult: "Resultado detalhado",
    careerCreated: "Career criada", seasonsRecovered: "Temporadas recuperadas",
    activeSeason: "Temporada ativa", careerDataKeys: "Chaves career_data",
    competitionsInferred: "Competições inferidas", warnings: "Avisos", howToUse: "Como usar",
    howToStep1: "Consulte o banco para encontrar o career_id da carreira órfã (sem user_id).",
    howToStep2: "Informe o career_id e o user_id do usuário que deve ser o dono.",
    howToStep3: "Preencha nome do clube e liga se quiser sobrescrever os valores inferidos.",
    howToStep4: "O sistema verifica os dados, reconstrói a carreira e ativa a temporada mais recente.",
    howToStep5: "A carreira aparecerá automaticamente na tela do usuário após o próximo login.",
    dbIdHint: "ID da carreira no banco de dados.", ownerHint: "Dono da carreira a restaurar.",
    clubLogoHint: "Se informado, a logo é gerada automaticamente.", yes: "Sim",
    noAlreadyExisted: "Não (já existia)", optional: "opcional",
    notifications: "Notificações", notifSub: "Envie pop-ups para usuários ao entrarem no app.",
    notifTitle: "Título *", notifBody: "Corpo *", imageUrlOptional: "Imagem (opcional)",
    attachImage: "Anexar imagem", uploadingImage: "Enviando imagem…", removeImage: "Remover", orImageUrl: "ou cole uma URL", imgUploadErr: "Falha ao enviar a imagem. Tente novamente.",
    requestResponse: "Solicitar resposta do usuário", requestResponseSub: "Exibe uma caixinha de texto no pop-up",
    sendAll: "Enviar para todos", sendAllSub: "Todos os usuários verão essa notificação",
    selectUsers: "Selecionar usuários", selected: "selecionados",
    searchUsers: "Buscar por email ou nome...", noUsersFound2: "Nenhum usuário encontrado.",
    sending: "Enviando...", sendNotification: "Enviar Notificação", sent: "Enviadas",
    noNotifSent: "Nenhuma notificação enviada ainda.", deleteNotif: "Excluir esta notificação?",
    all: "Todos", asksResponse: "Pede resposta", read: "leram",
    publishUpdate: "Publicar nova atualização (What's New)",
    publishUpdateSub: "A IA organiza, complementa e traduz para PT/EN/DE/ES. O pop-up aparece automaticamente para todos os usuários.",
    version: "Versão", rawNotes: "Notas brutas (qualquer idioma)",
    generating: "Gerando...", generateWithAI: "Gerar com IA ✨", publishBtn: "Publicar ✓",
    publishing: "Publicando...", published: "✓ Publicado!",
    forceBanner: "Pop-up de atualização",
    forceBannerSub: "Exibe um banner no app de todos os usuários ativos pedindo para recarregar. O pop-up aparece no idioma de cada usuário (PT, EN, DE) em até 60 segundos.",
    firePopup: "Gerar pop-up de atualização", firePopupSending: "Enviando...", firePopupDone: "✓ Pop-up disparado!",
    newNotification: "Nova Notificação",
    referrals: "Convites (Referrals)",
    referralsSub: "Convites registrados — marque como recompensado após aplicar o benefício manualmente.",
    noReferrals: "Nenhum convite registrado ainda.", rewarded: "Recompensado", pending: "Pendente",
    from: "De:", to: "Para:", note: "Nota:", confirmReward: "Confirmar recompensa",
    saving: "Salvando...", markRewarded: "Marcar como recompensado",
    sofifaTitle: "Atualizar Elencos",
    sofifaSub: "Busca os dados mais recentes da API Football e sobrescreve todos os elencos cacheados. Esta é a única forma de atualizar os elencos — eles ficam permanentes até este botão ser acionado novamente.",
    cachedTeams: "Times cacheados", updating: "Atualizando elencos…", squadsUpdated: "elencos atualizados",
    completedIn: "Concluído em", failures: "falha(s) — continuando…",
    confirmUpdateAll: "⚠️ Confirmar atualização de todos os elencos?",
    confirmUpdateAllBody: "Isso vai chamar a API Football para cada um dos {n} times cacheados. O processo roda em background a ~2,5 req/s — pode levar alguns minutos. Os elencos serão permanentemente substituídos pelos dados do dia de hoje.",
    confirmUpdate: "Confirmar — Atualizar agora", refreshing: "⏳ Atualizando…", updateSquads: "⚽ Atualizar Elencos",
    updateLeague: "Atualizar Liga",
    updateLeagueSub: "Atualiza apenas os elencos dos times de uma liga específica. Os times de outras ligas já cacheados não são tocados.",
    selectLeague: "Selecionar liga", noLeagues: "Nenhuma liga com elencos cacheados encontrada.",
    searchLeague: "Buscar liga...", noLeaguesFound: "Nenhuma liga encontrada.",
    chooseLeague: "— escolha uma liga —", teamSingular: "time", teamPlural: "times",
    confirmUpdateLeague: "⚠️ Confirmar atualização de",
    confirmUpdateLeagueBody: "Vai chamar a API Football para os {n} times desta liga. Outras ligas não são afetadas.",
    confirmUpdateLeagueBtn: "Confirmar — Atualizar liga",
    sofifaData: "SoFIFA / EA FC 26 — Dados de Jogadores",
    sofifaDataSub: "Importe o CSV do Kaggle EA FC 26 para popular OVR, POT e pé preferido automaticamente nos cards de jogadores.",
    importedPlayers: "Jogadores importados", activeMappings: "Mapeamentos ativos",
    importCSV: "Importar CSV", selectCsvFile: "Selecionar arquivo CSV", file: "Arquivo:",
    importing: "Importando...", importedSuccess: "jogadores importados com sucesso.",
    dangerZone: "Zona de Perigo", clearMappings: "Limpar Mapeamentos",
    deleteAllSofifa: "Apagar Todos os Dados SoFIFA",
    confirmClearMaps: "Limpar todos os mapeamentos (jogadores serão re-mapeados automaticamente)?",
    confirmDeleteAll: "Apagar TODOS os dados SoFIFA? Isso requer nova importação.",
    financial: "Financeiro", financialSub: "Dados de assinatura via Stripe",
    mrr: "Receita Mensal Recorrente", loadingFinancial: "Carregando dados financeiros...",
    subscribers: "Assinantes", activeSubscribers: "Ativos", canceledSubscribers: "Cancelados",
    loadingSubscribers: "Carregando assinantes...", noSubscribers: "Nenhum assinante encontrado",
    moreSubscribers: "Há mais assinantes não exibidos", perMonth: "/mês",
    created: "Criado:", cancels: "Cancela:", renews: "Renova:",
    loginTitle: "Admin Panel", loginSub: "FC Career Manager — acesso restrito.",
    adminPassword: "Senha de Admin", enterBtn: "Entrar", enteringBtn: "Entrando...",
    logout: "Sair",
    tabOverview: "Visão Geral", tabUsers: "Usuários", tabBugReports: "Bug Reports",
    tabCareerRecovery: "Recuperar Carreira", tabNotifications: "Notificações",
    tabCommunity: "Comunidade", tabReferrals: "Convites", tabSofifa: "SoFIFA", tabFinancial: "Financeiro", tabScanLab: "Scan Lab",
    communityTitle: "Comunidade — Denúncias", nothingHere: "Nada aqui.", hide: "Ocultar", reject: "Rejeitar",
    reason: "Motivo:",
  },
  en: {
    loading: "Loading...", cancel: "Cancel", confirm: "Confirm", noData: "No data",
    overview: "Overview", overviewSub: "Real-time data from the production database.",
    onlineNow: "Online now", noOnlineUsers: "No active users in the last 15 minutes",
    recentLogins: "Recent logins", userGrowth: "User Growth",
    userGrowthSub: "New registrations in the last 30 days", topTeams: "Top Teams",
    topTeamsSub: "Most selected teams in careers", planDistribution: "Plan Distribution",
    planDistributionSub: "Percentage by plan type", genToday: "Generations Today",
    genTodayReset: "daily reset", noRegistrations: "No registrations in the last 30 days",
    users: "users", totalUsers: "Total Users", active7d: "Active (7d)",
    active7dSub: "last login", totalCareers: "Total Careers", totalPlayerCareers: "Player Careers", totalMatches: "Total Matches",
    aiGens: "AI Generations", aiGensSub: "all-time", openBugs: "Open Bugs",
    activityActive: "Active", activityRecent: "Recent", activityInactive: "Inactive", activityNever: "Never",
    filterAll: "All", filterActive: "Active (7d)", filterRecent: "Recent (30d)", filterInactive: "Inactive",
    usersTitle: "Users", usersSearch: "Search by name or email...",
    colName: "Name", colActivity: "Activity", colPlan: "Plan", colClubs: "Club(s)",
    colMatches: "Matches", colAI: "AI", colSeasons: "Seas.", colLastLogin: "Last Login",
    colRegistration: "Registered", colAction: "Action", noUsersFound: "No users found",
    prevPage: "← Previous", nextPage: "Next →", viewAsUser: "View as user",
    opening: "Opening...", changePlan: "Change Plan", planChanged: "Plan changed to",
    planChangedSuffix: "successfully.", careers: "Careers", noCareers: "No careers",
    playerCareers: "Player Mode", noPlayerCareers: "No player-mode careers",
    colPlayerMode: "Player Mode", sortPlayerCareers: "player mode", goalsLbl: "goals", assistsLbl: "assists",
    bugsReported: "Bugs Reported", userDetail: "User Detail", aiGensUser: "AI Generations",
    registration: "Registered", lastLogin: "Last Login", seasons: "seas.", matches: "matches",
    open: "Open", resolved: "Resolved", pageLbl: "Page:",
    usersRegistered: "registered users", usersOf: "of",
    sortedBy: "· sorted by", sortActivity: "activity", sortRegistration: "registered",
    sortMatches: "matches", sortAI: "AI usage", sortSeasons: "seasons", sortClubs: "clubs",
    sortName: "name", sortPlan: "plan",
    bugReports: "Bug Reports", noBugReports: "No bug reports yet.",
    bugResolve: "Resolve", bugReopen: "Reopen",
    careerRecovery: "Career Recovery",
    careerRecoverySub: "Recovers an orphan career (without user_id) by associating it with an existing user.",
    clubName: "Club Name", league: "League", coachSection: "Coach",
    coachName: "Name", coachNationality: "Nationality", coachFlag: "Flag (emoji)", coachAge: "Age",
    recovering: "Recovering...", recoverCareer: "Recover Career", detailedResult: "Detailed result",
    careerCreated: "Career created", seasonsRecovered: "Seasons recovered",
    activeSeason: "Active season", careerDataKeys: "career_data keys",
    competitionsInferred: "Competitions inferred", warnings: "Warnings", howToUse: "How to use",
    howToStep1: "Query the database to find the career_id of the orphan career (without user_id).",
    howToStep2: "Enter the career_id and the user_id of the user who should be the owner.",
    howToStep3: "Fill in the club name and league to override the inferred values.",
    howToStep4: "The system verifies the data, rebuilds the career and activates the most recent season.",
    howToStep5: "The career will automatically appear in the user's screen after the next login.",
    dbIdHint: "Career ID in the database.", ownerHint: "Owner of the career to restore.",
    clubLogoHint: "If provided, the logo is generated automatically.", yes: "Yes",
    noAlreadyExisted: "No (already existed)", optional: "optional",
    notifications: "Notifications", notifSub: "Send pop-ups to users when they enter the app.",
    notifTitle: "Title *", notifBody: "Body *", imageUrlOptional: "Image (optional)",
    attachImage: "Attach image", uploadingImage: "Uploading image…", removeImage: "Remove", orImageUrl: "or paste a URL", imgUploadErr: "Image upload failed. Try again.",
    requestResponse: "Request user response", requestResponseSub: "Shows a text box in the pop-up",
    sendAll: "Send to everyone", sendAllSub: "All users will see this notification",
    selectUsers: "Select users", selected: "selected",
    searchUsers: "Search by email or name...", noUsersFound2: "No users found.",
    sending: "Sending...", sendNotification: "Send Notification", sent: "Sent",
    noNotifSent: "No notifications sent yet.", deleteNotif: "Delete this notification?",
    all: "All", asksResponse: "Asks response", read: "read",
    publishUpdate: "Publish new update (What's New)",
    publishUpdateSub: "AI organizes, completes and translates to PT/EN/DE/ES. The pop-up appears automatically for all users.",
    version: "Version", rawNotes: "Raw notes (any language)",
    generating: "Generating...", generateWithAI: "Generate with AI ✨", publishBtn: "Publish ✓",
    publishing: "Publishing...", published: "✓ Published!",
    forceBanner: "Update pop-up",
    forceBannerSub: "Shows a banner in the app of all active users asking to reload. The pop-up appears in each user's language (PT, EN, DE) within 60 seconds.",
    firePopup: "Fire update pop-up", firePopupSending: "Sending...", firePopupDone: "✓ Pop-up fired!",
    newNotification: "New Notification",
    referrals: "Referrals",
    referralsSub: "Registered referrals — mark as rewarded after manually applying the benefit.",
    noReferrals: "No referrals registered yet.", rewarded: "Rewarded", pending: "Pending",
    from: "From:", to: "To:", note: "Note:", confirmReward: "Confirm reward",
    saving: "Saving...", markRewarded: "Mark as rewarded",
    sofifaTitle: "Update Squads",
    sofifaSub: "Fetches the latest data from Football API and overwrites all cached squads. This is the only way to update squads — they remain permanent until this button is pressed again.",
    cachedTeams: "Cached teams", updating: "Updating squads…", squadsUpdated: "squads updated",
    completedIn: "Completed in", failures: "failure(s) — continuing…",
    confirmUpdateAll: "⚠️ Confirm update of all squads?",
    confirmUpdateAllBody: "This will call the Football API for each of the {n} cached teams. The process runs in background at ~2.5 req/s — may take a few minutes. Squads will be permanently replaced with today's data.",
    confirmUpdate: "Confirm — Update now", refreshing: "⏳ Updating…", updateSquads: "⚽ Update Squads",
    updateLeague: "Update League",
    updateLeagueSub: "Updates only the squads of teams in a specific league. Teams from other already-cached leagues are not affected.",
    selectLeague: "Select league", noLeagues: "No leagues with cached squads found.",
    searchLeague: "Search league...", noLeaguesFound: "No leagues found.",
    chooseLeague: "— choose a league —", teamSingular: "team", teamPlural: "teams",
    confirmUpdateLeague: "⚠️ Confirm update of",
    confirmUpdateLeagueBody: "Will call the Football API for the {n} teams in this league. Other leagues are not affected.",
    confirmUpdateLeagueBtn: "Confirm — Update league",
    sofifaData: "SoFIFA / EA FC 26 — Player Data",
    sofifaDataSub: "Import the Kaggle EA FC 26 CSV to populate OVR, POT and preferred foot automatically in player cards.",
    importedPlayers: "Imported players", activeMappings: "Active mappings",
    importCSV: "Import CSV", selectCsvFile: "Select CSV file", file: "File:",
    importing: "Importing...", importedSuccess: "players imported successfully.",
    dangerZone: "Danger Zone", clearMappings: "Clear Mappings",
    deleteAllSofifa: "Delete All SoFIFA Data",
    confirmClearMaps: "Clear all mappings (players will be re-mapped automatically)?",
    confirmDeleteAll: "Delete ALL SoFIFA data? This requires a new import.",
    financial: "Financial", financialSub: "Subscription data via Stripe",
    mrr: "Monthly Recurring Revenue", loadingFinancial: "Loading financial data...",
    subscribers: "Subscribers", activeSubscribers: "Active", canceledSubscribers: "Canceled",
    loadingSubscribers: "Loading subscribers...", noSubscribers: "No subscribers found",
    moreSubscribers: "There are more subscribers not shown", perMonth: "/mo",
    created: "Created:", cancels: "Cancels:", renews: "Renews:",
    loginTitle: "Admin Panel", loginSub: "FC Career Manager — restricted access.",
    adminPassword: "Admin Password", enterBtn: "Sign in", enteringBtn: "Signing in...",
    logout: "Sign out",
    tabOverview: "Overview", tabUsers: "Users", tabBugReports: "Bug Reports",
    tabCareerRecovery: "Career Recovery", tabNotifications: "Notifications",
    tabCommunity: "Community", tabReferrals: "Referrals", tabSofifa: "SoFIFA", tabFinancial: "Financial", tabScanLab: "Scan Lab",
    communityTitle: "Community — Reports", nothingHere: "Nothing here.", hide: "Hide", reject: "Reject",
    reason: "Reason:",
  },
} as const;

type TKeys = keyof typeof TR.pt;
const LangContext = React.createContext<{ lang: AdminLang; setLang: (l: AdminLang) => void }>({ lang: "pt", setLang: () => {} });
function useT(): typeof TR.pt { const { lang } = useContext(LangContext); return TR[lang] as typeof TR.pt; }

function formatRelativeTime(ts: number, lang: AdminLang = "pt"): string {
  const now = Date.now();
  const diffMs = now - ts;
  const diffMin = Math.floor(diffMs / 60000);
  const diffH = Math.floor(diffMs / 3600000);
  const diffD = Math.floor(diffMs / 86400000);
  const diffM = Math.floor(diffD / 30);
  const diffY = Math.floor(diffD / 365);
  if (lang === "en") {
    if (diffMin < 2) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffH < 24) return `${diffH}h ago`;
    if (diffD === 1) return "yesterday";
    if (diffD < 30) return `${diffD}d ago`;
    if (diffM === 1) return "1 month ago";
    if (diffM < 12) return `${diffM} months ago`;
    if (diffY === 1) return "1 year ago";
    return `${diffY} years ago`;
  }
  if (diffMin < 2) return "agora mesmo";
  if (diffMin < 60) return `há ${diffMin} min`;
  if (diffH < 24) return `há ${diffH}h`;
  if (diffD === 1) return "ontem";
  if (diffD < 30) return `há ${diffD} dias`;
  if (diffM === 1) return "há 1 mês";
  if (diffM < 12) return `há ${diffM} meses`;
  if (diffY === 1) return "há 1 ano";
  return `há ${diffY} anos`;
}
// ─────────────────────────────────────────────────────────────────────────────

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

const TOKEN_KEY = "admin_token";

function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}
function setToken(t: string) {
  sessionStorage.setItem(TOKEN_KEY, t);
}
function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

type Tab = "overview" | "users" | "bug-reports" | "career-recovery" | "notifications" | "referrals" | "community-reports" | "sofifa" | "financeiro" | "scan-lab";

interface CommunityReport {
  id: number;
  targetType: "post" | "comment" | "profile";
  targetId: string;
  reporterId: number;
  reporterUsername: string | null;
  reporterEmail: string | null;
  reason: string;
  notes: string | null;
  status: string;
  createdAt: number;
  preview: { type: string; content?: unknown; isHidden?: boolean; userId?: number; careerId?: string; bio?: string | null } | null;
}

function CommunityReportsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const { data, isLoading, error } = useQuery<CommunityReport[]>({
    queryKey: ["community-reports", status],
    queryFn: () => apiFetch(`/admin-panel/community/reports?status=${status}`),
  });
  const actionMut = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "approve" | "reject" }) =>
      apiFetch<{ ok: true }>(`/admin-panel/community/reports/${id}/action`, { method: "POST", body: JSON.stringify({ action }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["community-reports"] }),
  });
  const t = useT();
  if (isLoading) return <div className="text-white/40 text-sm py-8 text-center">{t.loading}</div>;
  if (error) return <div className="text-red-400 text-sm py-8 text-center">{String((error as Error).message)}</div>;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-white font-bold text-base">{t.communityTitle}</h2>
          <p className="text-white/40 text-xs mt-0.5">{data?.length ?? 0} {status}</p>
        </div>
        <div className="flex gap-1">
          {(["pending", "approved", "rejected"] as const).map((s) => (
            <button key={s} onClick={() => setStatus(s)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ background: status === s ? "rgba(74,222,128,0.15)" : "rgba(255,255,255,0.04)", color: status === s ? "#4ade80" : "rgba(255,255,255,0.55)" }}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {(data ?? []).length === 0 && <div className="text-white/30 text-sm py-8 text-center">{t.nothingHere}</div>}
        {(data ?? []).map((r) => {
          const previewText = r.preview && typeof r.preview === "object"
            ? ("content" in r.preview && r.preview.content
                ? (typeof r.preview.content === "string" ? r.preview.content : JSON.stringify(r.preview.content).slice(0, 240))
                : "bio" in r.preview ? (r.preview.bio ?? "—") : "—")
            : "—";
          return (
            <div key={r.id} className="rounded-xl p-4 flex flex-col gap-2"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded font-bold" style={{ background: "rgba(99,102,241,0.15)", color: "#a5b4fc" }}>{r.targetType}</span>
                  <span className="text-white/55">por @{r.reporterUsername ?? r.reporterEmail ?? r.reporterId}</span>
                  <span className="text-white/30">· {new Date(r.createdAt).toLocaleString("pt-BR")}</span>
                </div>
                {status === "pending" && (
                  <div className="flex gap-2">
                    <button onClick={() => actionMut.mutate({ id: r.id, action: "approve" })}
                      className="px-3 py-1 rounded-lg text-xs font-bold text-white"
                      style={{ background: "#dc2626" }}>{t.hide}</button>
                    <button onClick={() => actionMut.mutate({ id: r.id, action: "reject" })}
                      className="px-3 py-1 rounded-lg text-xs font-bold text-white/80"
                      style={{ background: "rgba(255,255,255,0.06)" }}>{t.reject}</button>
                  </div>
                )}
              </div>
              <div className="text-white/85 text-sm">
                <b>{t.reason}</b> {r.reason}{r.notes ? ` — ${r.notes}` : ""}
              </div>
              <div className="text-white/55 text-xs italic break-words" style={{ background: "rgba(0,0,0,0.2)", padding: 8, borderRadius: 6 }}>
                {String(previewText).slice(0, 300)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface Stats {
  users: { total: number; free: number; pro: number; ultra: number };
  careers: { total: number };
  playerCareers?: { total: number };
  seasons: { total: number };
  aiUsage: { allTime: number; today: number };
  bugReports: { total: number; open: number };
}

interface Analytics {
  userGrowth: Array<{ date: string; count: number }>;
  topClubs: Array<{ clubName: string; count: number }>;
  planDistribution: { free: number; pro: number; ultra: number };
  totalMatches: number;
  activeUsersLast7Days: number;
  activeUsersLast30Days: number;
}

interface User {
  id: number;
  email: string;
  name: string;
  plan: string;
  aiUsageCount: number;
  lastLoginAt: number | null;
  createdAt: number;
  careerCount: number;
  seasonCount: number;
  matchCount: number;
  clubs: string[];
  playerCareerCount: number;
  playerMatchCount: number;
  playerNames: string[];
}

interface UserDetailCareer {
  id: string;
  clubName: string;
  clubId: number;
  season: string;
  createdAt: number;
  seasonCount: number;
  matchCount: number;
  activeSeasonLabel: string | null;
}

interface UserDetailBug {
  id: number;
  description: string;
  page: string;
  status: string;
  createdAt: number;
}

interface UserDetailPlayerCareer {
  id: number;
  playerName: string;
  position: string;
  nationality: string;
  clubName: string;
  currentSeason: string;
  createdAt: number;
  matchCount: number;
  goals: number;
  assists: number;
}

interface UserDetail {
  user: {
    id: number; email: string; name: string; plan: string;
    aiUsageCount: number; lastLoginAt: number | null; createdAt: number;
  };
  careers: UserDetailCareer[];
  playerCareers?: UserDetailPlayerCareer[];
  bugReports: UserDetailBug[];
}

interface BugReport {
  id: number;
  userId: number | null;
  userEmail: string | null;
  description: string;
  page: string;
  status: string;
  createdAt: number;
}

interface Referral {
  id: number;
  referrerId: number;
  referrerEmail: string | null;
  referrerName: string | null;
  referredId: number | null;
  referredEmail: string | null;
  referredName: string | null;
  referredPlan: string | null;
  status: string;
  notes: string | null;
  createdAt: number;
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

type ActivityLevel = "active" | "recent" | "inactive" | "never";

function getActivityLevel(lastLoginAt: number | null): ActivityLevel {
  if (!lastLoginAt) return "never";
  const diffD = Math.floor((Date.now() - lastLoginAt) / 86400000);
  if (diffD <= 7) return "active";
  if (diffD <= 30) return "recent";
  return "inactive";
}

const ACTIVITY_CONFIG: Record<ActivityLevel, { labelKey: TKeys; color: string; bg: string; border: string }> = {
  active:   { labelKey: "activityActive",   color: "#4ade80", bg: "rgba(74,222,128,0.15)",  border: "rgba(74,222,128,0.3)" },
  recent:   { labelKey: "activityRecent",   color: "#fbbf24", bg: "rgba(251,191,36,0.15)",  border: "rgba(251,191,36,0.3)" },
  inactive: { labelKey: "activityInactive", color: "#94a3b8", bg: "rgba(148,163,184,0.1)",  border: "rgba(148,163,184,0.2)" },
  never:    { labelKey: "activityNever",    color: "#64748b", bg: "rgba(100,116,139,0.1)",   border: "rgba(100,116,139,0.15)" },
};

function ActivityBadge({ lastLoginAt }: { lastLoginAt: number | null }) {
  const level = getActivityLevel(lastLoginAt);
  const cfg = ACTIVITY_CONFIG[level];
  const t = useT();
  return (
    <span
      className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide whitespace-nowrap"
      style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}` }}
    >
      {t[cfg.labelKey]}
    </span>
  );
}

function PlanBadge({ plan }: { plan: string }) {
  const colors: Record<string, string> = {
    free:  "rgba(148,163,184,0.15)",
    pro:   "rgba(59,130,246,0.2)",
    ultra: "rgba(168,85,247,0.2)",
  };
  const text: Record<string, string> = {
    free:  "#94a3b8",
    pro:   "#60a5fa",
    ultra: "#c084fc",
  };
  return (
    <span
      className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wide"
      style={{ background: colors[plan] ?? colors.free, color: text[plan] ?? text.free }}
    >
      {plan}
    </span>
  );
}

function StatCard({ label, value, sub, color }: { label: string; value: number | string; sub?: string; color?: string }) {
  return (
    <div className="rounded-2xl p-5 flex flex-col gap-1" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
      <span className="text-xs text-white/40 font-medium uppercase tracking-wider">{label}</span>
      <span className="text-3xl font-bold" style={{ color: color ?? "white" }}>{value}</span>
      {sub && <span className="text-xs text-white/35">{sub}</span>}
    </div>
  );
}

function GrowthChart({ data }: { data: Array<{ date: string; count: number }> }) {
  const tg = useT();
  if (!data.length) return <div className="text-white/20 text-xs text-center py-6">{tg.noRegistrations}</div>;
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div className="flex items-end gap-1 h-24 w-full">
      {data.map((d) => {
        const h = Math.max(4, Math.round((d.count / max) * 96));
        const label = d.date.slice(5);
        return (
          <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative" title={`${d.date}: ${d.count}`}>
            <div
              style={{ height: `${h}px`, background: "rgba(74,222,128,0.6)", borderRadius: "3px 3px 0 0" }}
              className="w-full transition-all group-hover:opacity-80"
            />
            {data.length <= 15 && (
              <span className="text-white/20 text-[9px] rotate-45 origin-left">{label}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OverviewTab() {
  const { data: stats, isLoading: statsLoading, error: statsError } = useQuery<Stats>({
    queryKey: ["stats"],
    queryFn: () => apiFetch<Stats>("/admin-panel/stats"),
  });
  const { data: analytics, isLoading: analyticsLoading, error: analyticsError } = useQuery<Analytics>({
    queryKey: ["analytics"],
    queryFn: () => apiFetch<Analytics>("/admin-panel/analytics"),
  });

  // Live users — auto-refreshes every 30 seconds
  const { data: liveData } = useQuery<{
    onlineNow: Array<{ id: number; email: string; name: string; lastLoginAt: number; plan: string }>;
    recentLogins: Array<{ id: number; email: string; name: string; lastLoginAt: number; plan: string }>;
  }>({
    queryKey: ["live-users"],
    queryFn: () => apiFetch("/admin-panel/live-users"),
    refetchInterval: 30_000,
  });

  const isLoading = statsLoading || analyticsLoading;
  const error = statsError || analyticsError;

  const t = useT();
  const { lang } = useContext(LangContext);
  if (isLoading) return <div className="text-white/40 text-sm py-8 text-center">{t.loading}</div>;
  if (error) return <div className="text-red-400 text-sm py-8 text-center">{String((error as Error).message)}</div>;
  if (!stats || !analytics) return null;

  const totalPlans = analytics.planDistribution.free + analytics.planDistribution.pro + analytics.planDistribution.ultra || 1;
  const planPct = {
    free: Math.round((analytics.planDistribution.free / totalPlans) * 100),
    pro: Math.round((analytics.planDistribution.pro / totalPlans) * 100),
    ultra: Math.round((analytics.planDistribution.ultra / totalPlans) * 100),
  };
  const topMax = analytics.topClubs[0]?.count ?? 1;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-white font-bold text-base mb-1">{t.overview}</h2>
        <p className="text-white/40 text-xs">{t.overviewSub}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <StatCard label={t.totalUsers} value={stats.users.total} color="#4ade80" />
        <StatCard label={t.active7d} value={analytics.activeUsersLast7Days} color="#34d399" sub={t.active7dSub} />
        <StatCard label={t.totalCareers} value={stats.careers.total} />
        <StatCard label={t.totalPlayerCareers} value={stats.playerCareers?.total ?? 0} color="#facc15" />
        <StatCard label={t.totalMatches} value={analytics.totalMatches} color="#60a5fa" />
        <StatCard label={t.aiGens} value={stats.aiUsage.allTime} color="#fb923c" sub={t.aiGensSub} />
        <StatCard label={t.openBugs} value={stats.bugReports.open} color={stats.bugReports.open > 0 ? "#f87171" : "white"} sub={`${stats.bugReports.total} total`} />
      </div>

      {/* Live users section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Online agora */}
        <div className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ background: "#4ade80" }} />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5" style={{ background: "#4ade80" }} />
            </span>
            <h3 className="text-white font-semibold text-sm">{t.onlineNow}</h3>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: "rgba(74,222,128,0.15)", color: "#4ade80" }}>
              {liveData?.onlineNow.length ?? 0}
            </span>
          </div>
          {liveData?.onlineNow.length === 0 || !liveData ? (
            <p className="text-white/30 text-xs py-2">{t.noOnlineUsers}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {liveData.onlineNow.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-white/85 text-xs font-semibold truncate">{u.email}</span>
                    <span className="text-white/40 text-[10px] truncate">{u.name}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <PlanBadge plan={u.plan} />
                    <span className="text-white/30 text-[10px]">{u.lastLoginAt ? formatRelativeTime(u.lastLoginAt, lang) : "—"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Últimos acessos */}
        <div className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <h3 className="text-white font-semibold text-sm">{t.recentLogins}</h3>
          {!liveData ? (
            <p className="text-white/30 text-xs py-2">{t.loading}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {liveData.recentLogins.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-white/85 text-xs font-semibold truncate">{u.email}</span>
                    <span className="text-white/40 text-[10px] truncate">{u.name}</span>
                    {u.lastLoginAt && (
                      <span className="text-white/30 text-[10px]">{formatRelativeTime(u.lastLoginAt, lang)}</span>
                    )}
                  </div>
                  <PlanBadge plan={u.plan} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl p-5 flex flex-col gap-4" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
        <div>
          <h3 className="text-white font-semibold text-sm">{t.userGrowth}</h3>
          <p className="text-white/30 text-xs">{t.userGrowthSub}</p>
        </div>
        <GrowthChart data={analytics.userGrowth} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div>
            <h3 className="text-white font-semibold text-sm">{t.topTeams}</h3>
            <p className="text-white/30 text-xs">{t.topTeamsSub}</p>
          </div>
          <div className="flex flex-col gap-2">
            {analytics.topClubs.length === 0 && <div className="text-white/20 text-xs text-center py-4">{t.noData}</div>}
            {analytics.topClubs.map((c, i) => (
              <div key={c.clubName} className="flex items-center gap-3">
                <span className="text-white/25 text-xs font-mono w-4 text-right flex-shrink-0">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-white/80 text-xs truncate">{c.clubName}</span>
                    <span className="text-white/40 text-xs flex-shrink-0 ml-2">{c.count}</span>
                  </div>
                  <div className="w-full rounded-full overflow-hidden" style={{ height: "3px", background: "rgba(255,255,255,0.06)" }}>
                    <div
                      style={{ width: `${Math.round((c.count / topMax) * 100)}%`, height: "100%", background: "rgba(74,222,128,0.5)", borderRadius: "9999px" }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl p-5 flex flex-col gap-4" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div>
            <h3 className="text-white font-semibold text-sm">{t.planDistribution}</h3>
            <p className="text-white/30 text-xs">{t.planDistributionSub}</p>
          </div>
          <div className="flex flex-col gap-3">
            {[
              { key: "free" as const, label: "Free", color: "#94a3b8", pct: planPct.free, val: analytics.planDistribution.free },
              { key: "pro" as const, label: "Pro", color: "#60a5fa", pct: planPct.pro, val: analytics.planDistribution.pro },
              { key: "ultra" as const, label: "Ultra", color: "#c084fc", pct: planPct.ultra, val: analytics.planDistribution.ultra },
            ].map((p) => (
              <div key={p.key} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color }} />
                    <span className="text-white/70 text-xs font-medium">{p.label}</span>
                  </div>
                  <span className="text-white/40 text-xs">{p.val} {t.users} · {p.pct}%</span>
                </div>
                <div className="w-full rounded-full overflow-hidden" style={{ height: "6px", background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ width: `${p.pct}%`, height: "100%", background: p.color, borderRadius: "9999px", opacity: 0.7 }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2">
            <StatCard label={t.genToday} value={stats.aiUsage.today} color="#fb923c" sub={t.genTodayReset} />
          </div>
        </div>
      </div>
    </div>
  );
}

async function impersonateUser(userId: number): Promise<void> {
  const data = await apiFetch<{ token: string; user: { name: string } }>(`/admin-panel/impersonate/${userId}`, { method: "POST" });
  const url = `${window.location.protocol}//${window.location.host}/?impersonation_token=${encodeURIComponent(data.token)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function ImpersonateButton({ userId, userName }: { userId: number; userName: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLoading(true);
    setError(null);
    try {
      await impersonateUser(userId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error starting view");
    } finally {
      setLoading(false);
    }
  };

  const t = useT();
  return (
    <div className="flex flex-col gap-1">
      <button
        onClick={handleClick}
        disabled={loading}
        title={`${t.viewAsUser} ${userName}`}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-80 disabled:opacity-50"
        style={{ background: "rgba(234,179,8,0.15)", color: "#fbbf24", border: "1px solid rgba(234,179,8,0.3)" }}
      >
        <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        {loading ? t.opening : t.viewAsUser}
      </button>
      {error && <span className="text-red-400 text-xs">{error}</span>}
    </div>
  );
}

function ChangePlanSection({ userId, currentPlan }: { userId: number; currentPlan: string }) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const qc = useQueryClient();

  const changePlan = async (plan: string) => {
    if (plan === currentPlan || loading) return;
    setLoading(plan);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/admin-panel/users/${userId}/plan`, {
        method: "PATCH",
        body: JSON.stringify({ plan }),
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["user-detail", userId] }),
        qc.invalidateQueries({ queryKey: ["users"] }),
        qc.invalidateQueries({ queryKey: ["stats"] }),
        qc.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
      setSuccess(plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error changing plan");
    } finally {
      setLoading(null);
    }
  };

  const plans = [
    { key: "free",  label: "Free",  color: "#94a3b8", bg: "rgba(148,163,184,0.15)", border: "rgba(148,163,184,0.35)" },
    { key: "pro",   label: "Pro",   color: "#60a5fa", bg: "rgba(59,130,246,0.15)",  border: "rgba(59,130,246,0.4)" },
    { key: "ultra", label: "Ultra", color: "#c084fc", bg: "rgba(168,85,247,0.15)",  border: "rgba(168,85,247,0.4)" },
  ];

  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      <span className="text-white/50 text-xs font-semibold uppercase tracking-wider">{t.changePlan}</span>
      <div className="flex gap-2">
        {plans.map((p) => {
          const isActive = currentPlan === p.key;
          const isLoading = loading === p.key;
          return (
            <button
              key={p.key}
              onClick={() => changePlan(p.key)}
              disabled={!!loading || isActive}
              className="flex-1 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-80"
              style={{
                background: isActive ? p.bg : "rgba(255,255,255,0.04)",
                color: isActive ? p.color : "rgba(255,255,255,0.35)",
                border: `1px solid ${isActive ? p.border : "rgba(255,255,255,0.08)"}`,
                cursor: isActive ? "default" : loading ? "not-allowed" : "pointer",
                transform: isActive ? "scale(1.03)" : "scale(1)",
              }}
            >
              {isLoading ? "..." : p.label}
              {isActive && <span className="ml-1 opacity-60">✓</span>}
            </button>
          );
        })}
      </div>
      {error && <span className="text-red-400 text-xs">{error}</span>}
      {success && <span className="text-xs" style={{ color: "#34d399" }}>{t.planChanged} <strong>{success}</strong> {t.planChangedSuffix}</span>}
    </div>
  );
}

function UserDetailModal({ userId, onClose }: { userId: number; onClose: () => void }) {
  const t = useT();
  const { lang } = useContext(LangContext);
  const { data, isLoading, error } = useQuery<UserDetail>({
    queryKey: ["user-detail", userId],
    queryFn: () => apiFetch(`/admin-panel/users/${userId}`),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end"
      style={{ background: "rgba(0,0,0,0.65)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="h-full w-full max-w-lg overflow-y-auto flex flex-col"
        style={{ background: "hsl(222 22% 10%)", borderLeft: "1px solid rgba(255,255,255,0.1)" }}
      >
        <div className="flex items-center justify-between px-6 py-4 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <h2 className="text-white font-bold text-sm">{t.userDetail}</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"
            style={{ background: "rgba(255,255,255,0.05)" }}
          >
            ✕
          </button>
        </div>

        <div className="flex-1 p-6 flex flex-col gap-5">
          {isLoading && <div className="text-white/40 text-sm text-center py-8">{t.loading}</div>}
          {error && <div className="text-red-400 text-sm text-center py-8">{(error as Error).message}</div>}
          {data && (
            <>
              <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-white font-bold text-base truncate">{data.user.name}</span>
                    <span className="text-white/50 text-xs truncate">{data.user.email}</span>
                  </div>
                  <PlanBadge plan={data.user.plan} />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { label: "ID", value: `#${data.user.id}` },
                    { label: t.aiGensUser, value: String(data.user.aiUsageCount) },
                    { label: t.registration, value: formatDate(data.user.createdAt) },
                    { label: t.lastLogin, value: data.user.lastLoginAt ? formatDate(data.user.lastLoginAt) : "—" },
                  ].map((item) => (
                    <div key={item.label} className="flex flex-col gap-0.5">
                      <span className="text-white/30 text-[10px] uppercase tracking-wider">{item.label}</span>
                      <span className="text-white/80 text-xs font-mono">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <ImpersonateButton userId={data.user.id} userName={data.user.name} />

              <ChangePlanSection userId={data.user.id} currentPlan={data.user.plan} />

              <div className="flex flex-col gap-3">
                <h3 className="text-white/50 text-xs font-semibold uppercase tracking-wider">
                  {t.careers} ({data.careers.length})
                </h3>
                {data.careers.length === 0 && <div className="text-white/20 text-xs text-center py-4">{t.noCareers}</div>}
                {data.careers.map((c) => (
                  <div key={c.id} className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/85 text-sm font-semibold truncate">{c.clubName}</span>
                      {c.activeSeasonLabel && (
                        <span className="text-xs px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: "rgba(74,222,128,0.15)", color: "#4ade80" }}>
                          {c.activeSeasonLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-4">
                      <span className="text-white/35 text-xs">{c.seasonCount} {t.seasons}</span>
                      <span className="text-white/35 text-xs">{c.matchCount} {t.matches}</span>
                      <span className="text-white/25 text-xs">{new Date(c.createdAt).toLocaleDateString(lang === "en" ? "en-GB" : "pt-BR")}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="text-white/50 text-xs font-semibold uppercase tracking-wider">
                  ⭐ {t.playerCareers} ({data.playerCareers?.length ?? 0})
                </h3>
                {(data.playerCareers?.length ?? 0) === 0 && <div className="text-white/20 text-xs text-center py-4">{t.noPlayerCareers}</div>}
                {(data.playerCareers ?? []).map((c) => (
                  <div key={c.id} className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "rgba(250,204,21,0.04)", border: "1px solid rgba(250,204,21,0.15)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/85 text-sm font-semibold truncate">
                        {c.playerName}
                        {c.position && <span className="text-white/35 font-normal"> · {c.position}</span>}
                      </span>
                      {c.currentSeason && (
                        <span className="text-xs px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: "rgba(250,204,21,0.15)", color: "#facc15" }}>
                          {c.currentSeason}
                        </span>
                      )}
                    </div>
                    {c.clubName && <span className="text-white/45 text-xs">{c.clubName}</span>}
                    <div className="flex gap-4">
                      <span className="text-white/35 text-xs">{c.matchCount} {t.matches}</span>
                      <span className="text-white/35 text-xs">{c.goals} {t.goalsLbl}</span>
                      <span className="text-white/35 text-xs">{c.assists} {t.assistsLbl}</span>
                      <span className="text-white/25 text-xs">{new Date(c.createdAt).toLocaleDateString(lang === "en" ? "en-GB" : "pt-BR")}</span>
                    </div>
                  </div>
                ))}
              </div>

              {data.bugReports.length > 0 && (
                <div className="flex flex-col gap-3">
                  <h3 className="text-white/50 text-xs font-semibold uppercase tracking-wider">
                    {t.bugsReported} ({data.bugReports.length})
                  </h3>
                  {data.bugReports.map((b) => (
                    <div key={b.id} className="rounded-xl p-3 flex flex-col gap-1.5" style={{
                      background: b.status === "open" ? "rgba(239,68,68,0.07)" : "rgba(255,255,255,0.03)",
                      border: `1px solid ${b.status === "open" ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.06)"}`,
                    }}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-white/25 text-xs font-mono">#{b.id}</span>
                        <span className="text-xs px-1.5 py-0.5 rounded-full" style={{
                          background: b.status === "open" ? "rgba(239,68,68,0.2)" : "rgba(16,185,129,0.15)",
                          color: b.status === "open" ? "#f87171" : "#34d399",
                        }}>{b.status === "open" ? t.open : t.resolved}</span>
                        {b.page && <span className="text-white/30 text-xs truncate">{b.page}</span>}
                      </div>
                      <p className="text-white/65 text-xs leading-relaxed">{b.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type ActivityFilter = "all" | "active" | "recent" | "inactive";

const ACTIVITY_FILTERS: { key: ActivityFilter; labelKey: TKeys; color: string; bg: string; activeBg: string }[] = [
  { key: "all",      labelKey: "filterAll",      color: "rgba(255,255,255,0.6)", bg: "rgba(255,255,255,0.04)", activeBg: "rgba(255,255,255,0.12)" },
  { key: "active",   labelKey: "filterActive",   color: "#4ade80",               bg: "rgba(74,222,128,0.07)",  activeBg: "rgba(74,222,128,0.2)" },
  { key: "recent",   labelKey: "filterRecent",   color: "#fbbf24",               bg: "rgba(251,191,36,0.07)",  activeBg: "rgba(251,191,36,0.2)" },
  { key: "inactive", labelKey: "filterInactive", color: "#94a3b8",               bg: "rgba(148,163,184,0.05)", activeBg: "rgba(148,163,184,0.15)" },
];

function UsersTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  type SortCol = "name" | "lastLoginAt" | "createdAt" | "matchCount" | "aiUsageCount" | "seasonCount" | "careerCount" | "playerCareerCount" | "plan";
  const [sortCol, setSortCol] = useState<SortCol>("lastLoginAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => d === "desc" ? "asc" : "desc");
    else { setSortCol(col); setSortDir("desc"); }
  };

  // When any search or activity filter is active, fetch ALL users so sorting
  // and filtering apply across all pages, not just the current page.
  const isFiltering = search.trim() !== "" || activityFilter !== "all" || sortCol !== "lastLoginAt" || sortDir !== "desc";

  const limit = 50;
  const pagedQuery = useQuery<{ users: User[]; total: number; page: number; limit: number }>({
    queryKey: ["users", page],
    queryFn: () => apiFetch(`/admin-panel/users?page=${page}&limit=${limit}`),
    enabled: !isFiltering,
  });

  const allQuery = useQuery<{ users: User[]; total: number; page: number; limit: number }>({
    queryKey: ["users-all"],
    queryFn: () => apiFetch(`/admin-panel/users?page=1&limit=5000`),
    enabled: isFiltering,
  });

  const activeQuery = isFiltering ? allQuery : pagedQuery;
  const { data, isLoading, error } = activeQuery;

  const t = useT();
  const { lang } = useContext(LangContext);
  if (isLoading) return <div className="text-white/40 text-sm py-8 text-center">{t.loading}</div>;
  if (error) return <div className="text-red-400 text-sm py-8 text-center">{String((error as Error).message)}</div>;
  if (!data) return null;

  const sortUsers = (users: User[]) => [...users].sort((a, b) => {
    let va: number | string = 0, vb: number | string = 0;
    if (sortCol === "name" || sortCol === "plan") {
      va = (a[sortCol] ?? "").toLowerCase();
      vb = (b[sortCol] ?? "").toLowerCase();
      return sortDir === "asc" ? (va < vb ? -1 : va > vb ? 1 : 0) : (va > vb ? -1 : va < vb ? 1 : 0);
    }
    if (sortCol === "lastLoginAt") { va = a.lastLoginAt ?? 0; vb = b.lastLoginAt ?? 0; }
    else if (sortCol === "createdAt") { va = a.createdAt; vb = b.createdAt; }
    else if (sortCol === "matchCount") { va = a.matchCount; vb = b.matchCount; }
    else if (sortCol === "aiUsageCount") { va = a.aiUsageCount; vb = b.aiUsageCount; }
    else if (sortCol === "seasonCount") { va = a.seasonCount; vb = b.seasonCount; }
    else if (sortCol === "careerCount") { va = a.careerCount; vb = b.careerCount; }
    else if (sortCol === "playerCareerCount") { va = a.playerCareerCount ?? 0; vb = b.playerCareerCount ?? 0; }
    return sortDir === "desc" ? (vb as number) - (va as number) : (va as number) - (vb as number);
  });

  const sorted = sortUsers(data.users);

  const filtered = sorted.filter((u) => {
    const matchesSearch = search.trim()
      ? u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase())
      : true;
    const level = getActivityLevel(u.lastLoginAt);
    const matchesActivity = activityFilter === "all"
      ? true
      : activityFilter === "inactive"
        ? level === "inactive" || level === "never"
        : level === activityFilter;
    return matchesSearch && matchesActivity;
  });

  const activityCounts: Record<ActivityFilter, number> = {
    all: data.total,
    active: data.users.filter((u) => getActivityLevel(u.lastLoginAt) === "active").length,
    recent: data.users.filter((u) => getActivityLevel(u.lastLoginAt) === "recent").length,
    inactive: data.users.filter((u) => getActivityLevel(u.lastLoginAt) === "inactive" || getActivityLevel(u.lastLoginAt) === "never").length,
  };

  const totalPages = Math.ceil(data.total / limit);

  return (
    <>
      {selectedUserId !== null && (
        <UserDetailModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
      )}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-white font-bold text-base">{t.usersTitle}</h2>
            <p className="text-white/40 text-xs mt-0.5">
              {isFiltering && filtered.length < data.total
                ? `${filtered.length} ${t.usersOf} ${data.total} ${t.users}`
                : `${data.total} ${t.usersRegistered}`
              } {t.sortedBy} {sortCol === "lastLoginAt" ? t.sortActivity : sortCol === "createdAt" ? t.sortRegistration : sortCol === "matchCount" ? t.sortMatches : sortCol === "aiUsageCount" ? t.sortAI : sortCol === "seasonCount" ? t.sortSeasons : sortCol === "careerCount" ? t.sortClubs : sortCol === "playerCareerCount" ? t.sortPlayerCareers : sortCol === "name" ? t.sortName : sortCol === "plan" ? t.sortPlan : sortCol} {sortDir === "desc" ? "↓" : "↑"}
            </p>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.usersSearch}
            className="px-3 py-2 rounded-xl text-white text-xs focus:outline-none placeholder:text-white/20 w-60"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {ACTIVITY_FILTERS.map((f) => {
            const isActive = activityFilter === f.key;
            return (
              <button
                key={f.key}
                onClick={() => setActivityFilter(f.key)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
                style={{
                  background: isActive ? f.activeBg : f.bg,
                  color: isActive ? f.color : "rgba(255,255,255,0.4)",
                  border: `1px solid ${isActive ? f.color + "44" : "rgba(255,255,255,0.08)"}`,
                }}
              >
                {t[f.labelKey]}
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                  style={{ background: isActive ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.06)", color: isActive ? f.color : "rgba(255,255,255,0.3)" }}
                >
                  {activityCounts[f.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  {(
                    [
                      { label: t.colName, col: "name" as SortCol, sortable: true },
                      { label: t.colActivity, col: null, sortable: false },
                      { label: t.colPlan, col: "plan" as SortCol, sortable: true },
                      { label: t.colClubs, col: "careerCount" as SortCol, sortable: true },
                      { label: t.colPlayerMode, col: "playerCareerCount" as SortCol, sortable: true },
                      { label: t.colMatches, col: "matchCount" as SortCol, sortable: true },
                      { label: t.colAI, col: "aiUsageCount" as SortCol, sortable: true },
                      { label: t.colSeasons, col: "seasonCount" as SortCol, sortable: true },
                      { label: t.colLastLogin, col: "lastLoginAt" as SortCol, sortable: true },
                      { label: t.colRegistration, col: "createdAt" as SortCol, sortable: true },
                    ]
                  ).map(({ label, col, sortable }) => {
                    const isActive = sortable && col !== null && sortCol === col;
                    return (
                      <th
                        key={label}
                        onClick={() => sortable && col !== null && handleSort(col)}
                        className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide whitespace-nowrap select-none transition-colors"
                        style={{
                          color: isActive ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.4)",
                          cursor: sortable ? "pointer" : "default",
                        }}
                      >
                        <span className="flex items-center gap-1">
                          {label}
                          {sortable && (
                            <span className="text-[10px] opacity-60">
                              {isActive ? (sortDir === "desc" ? "↓" : "↑") : "↕"}
                            </span>
                          )}
                        </span>
                      </th>
                    );
                  })}
                  <th className="text-left px-4 py-3 text-white/40 text-xs font-semibold uppercase tracking-wide whitespace-nowrap">{t.colAction}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-white/25 text-xs">{t.noUsersFound}</td>
                  </tr>
                )}
                {filtered.map((u, i) => (
                  <tr
                    key={u.id}
                    onClick={() => setSelectedUserId(u.id)}
                    style={{
                      background: i % 2 === 0 ? "rgba(255,255,255,0.01)" : "transparent",
                      borderBottom: "1px solid rgba(255,255,255,0.04)",
                      cursor: "pointer",
                    }}
                    className="hover:bg-white/5 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-white font-medium text-xs">{u.name}</span>
                        <span className="text-white/35 text-[10px]">{u.email}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3"><ActivityBadge lastLoginAt={u.lastLoginAt} /></td>
                    <td className="px-4 py-3"><PlanBadge plan={u.plan} /></td>
                    <td className="px-4 py-3 text-white/55 text-xs max-w-[120px]">
                      <span className="truncate block">{u.clubs.length > 0 ? u.clubs.slice(0, 2).join(", ") + (u.clubs.length > 2 ? ` +${u.clubs.length - 2}` : "") : "—"}</span>
                    </td>
                    <td className="px-4 py-3 text-xs max-w-[130px]">
                      {(u.playerCareerCount ?? 0) > 0 ? (
                        <span className="truncate block" style={{ color: "#facc15" }}>
                          ⭐ {(u.playerNames ?? []).slice(0, 2).join(", ") || u.playerCareerCount}{(u.playerNames?.length ?? 0) > 2 ? ` +${u.playerNames.length - 2}` : ""}
                        </span>
                      ) : (
                        <span className="text-white/20">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-white/60 text-xs">{u.matchCount}</td>
                    <td className="px-4 py-3 text-white/60 text-xs">{u.aiUsageCount}</td>
                    <td className="px-4 py-3 text-white/60 text-xs">{u.seasonCount}</td>
                    <td className="px-4 py-3 text-white/40 text-xs whitespace-nowrap">
                      {u.lastLoginAt
                        ? <span title={formatDate(u.lastLoginAt)}>{formatRelativeTime(u.lastLoginAt, lang)}</span>
                        : <span className="text-white/20">—</span>
                      }
                    </td>
                    <td className="px-4 py-3 text-white/40 text-xs whitespace-nowrap">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      <ImpersonateButton userId={u.id} userName={u.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {!isFiltering && totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={{
                background: page === 1 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.08)",
                color: page === 1 ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.08)",
                cursor: page === 1 ? "not-allowed" : "pointer",
              }}
            >
              {t.prevPage}
            </button>
            <span className="text-white/40 text-xs">{page} / {totalPages}</span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={{
                background: page === totalPages ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.08)",
                color: page === totalPages ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.7)",
                border: "1px solid rgba(255,255,255,0.08)",
                cursor: page === totalPages ? "not-allowed" : "pointer",
              }}
            >
              {t.nextPage}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function BugReportsTab() {
  const [page, setPage] = useState(1);
  const limit = 20;
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery<{ reports: BugReport[]; total: number }>({
    queryKey: ["bug-reports", page],
    queryFn: () => apiFetch(`/admin-panel/bug-reports?page=${page}&limit=${limit}`),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ id: number; status: string }>(`/admin-panel/bug-reports/${id}`, { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bug-reports"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  const t = useT();
  if (isLoading) return <div className="text-white/40 text-sm py-8 text-center">{t.loading}</div>;
  if (error) return <div className="text-red-400 text-sm py-8 text-center">{String((error as Error).message)}</div>;
  if (!data) return null;

  const totalPages = Math.ceil(data.total / limit);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-white font-bold text-base">{t.bugReports}</h2>
        <p className="text-white/40 text-xs mt-0.5">{data.total} reports no total</p>
      </div>
      <div className="flex flex-col gap-3">
        {data.reports.length === 0 && (
          <div className="text-white/30 text-sm py-8 text-center">{t.noBugReports}</div>
        )}
        {data.reports.map((r) => (
          <div
            key={r.id}
            className="rounded-2xl p-4 flex flex-col gap-3"
            style={{
              background: r.status === "open" ? "rgba(239,68,68,0.07)" : "rgba(255,255,255,0.03)",
              border: `1px solid ${r.status === "open" ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.07)"}`,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-white/30 text-xs font-mono">#{r.id}</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-bold uppercase"
                    style={{
                      background: r.status === "open" ? "rgba(239,68,68,0.2)" : "rgba(16,185,129,0.15)",
                      color: r.status === "open" ? "#f87171" : "#34d399",
                    }}
                  >
                    {r.status === "open" ? t.open : t.resolved}
                  </span>
                  {r.userEmail && (
                    <span className="text-white/40 text-xs truncate">{r.userEmail}</span>
                  )}
                </div>
                {r.page && (
                  <span className="text-white/30 text-xs">Página: {r.page}</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-white/30 text-xs whitespace-nowrap">{formatDate(r.createdAt)}</span>
                <button
                  onClick={() => toggleMutation.mutate(r.id)}
                  disabled={toggleMutation.isPending}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-80"
                  style={{
                    background: r.status === "open" ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.12)",
                    color: r.status === "open" ? "#34d399" : "#f87171",
                    border: `1px solid ${r.status === "open" ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.2)"}`,
                  }}
                >
                  {r.status === "open" ? t.bugResolve : t.bugReopen}
                </button>
              </div>
            </div>
            <p className="text-white/75 text-sm leading-relaxed">{r.description}</p>
          </div>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={{
              background: page === 1 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.08)",
              color: page === 1 ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.7)",
              border: "1px solid rgba(255,255,255,0.08)",
              cursor: page === 1 ? "not-allowed" : "pointer",
            }}
          >
            {t.prevPage}
          </button>
          <span className="text-white/40 text-xs">{page} / {totalPages}</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={{
              background: page === totalPages ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.08)",
              color: page === totalPages ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.7)",
              border: "1px solid rgba(255,255,255,0.08)",
              cursor: page === totalPages ? "not-allowed" : "pointer",
            }}
          >
            {t.nextPage}
          </button>
        </div>
      )}
    </div>
  );
}

interface RecoveryResult {
  ok?: boolean;
  career_id?: string;
  career_created?: boolean;
  seasons_recovered?: number;
  active_season_id?: string | null;
  career_data_keys?: string[];
  metadata_inferred_from_career_data?: Record<string, unknown>;
  competitions_inferred?: string[];
  warnings?: string[];
  message?: string;
  error?: string;
}

function CareerRecoveryTab() {
  const [careerId, setCareerId] = useState("");
  const [userId, setUserId] = useState("");
  const [clubName, setClubName] = useState("");
  const [clubLeague, setClubLeague] = useState("");
  const [clubLogo, setClubLogo] = useState("");
  const [clubId, setClubId] = useState("");
  const [coachName, setCoachName] = useState("");
  const [coachNationality, setCoachNationality] = useState("");
  const [coachFlag, setCoachFlag] = useState("");
  const [coachAge, setCoachAge] = useState("");
  const [result, setResult] = useState<{ success: boolean; data: RecoveryResult } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careerId.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const body: Record<string, unknown> = { career_id: careerId.trim() };
      if (userId.trim()) body.user_id = Number(userId.trim());
      if (clubName.trim()) body.club_name = clubName.trim();
      if (clubLeague.trim()) body.club_league = clubLeague.trim();
      if (clubLogo.trim()) body.club_logo = clubLogo.trim();
      if (clubId.trim()) body.club_id = Number(clubId.trim());
      if (coachName.trim() || coachNationality.trim()) {
        body.coach = {
          name: coachName.trim() || "Técnico",
          nationality: coachNationality.trim() || "Brasil",
          nationalityFlag: coachFlag.trim() || "🇧🇷",
          age: coachAge.trim() ? Number(coachAge.trim()) : 40,
        };
      }

      const data = await apiFetch<RecoveryResult>("/admin-panel/recover-career", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setResult({ success: true, data });
    } catch (err) {
      setResult({ success: false, data: { error: err instanceof Error ? err.message : "Connection error" } });
    } finally {
      setLoading(false);
    }
  }, [careerId, userId, clubName, clubLeague, clubLogo, clubId, coachName, coachNationality, coachFlag, coachAge]);

  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-white font-bold text-base">{t.careerRecovery}</h2>
        <p className="text-white/40 text-xs mt-0.5">{t.careerRecoverySub}</p>
      </div>
      <div className="rounded-2xl p-6 flex flex-col gap-5" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                Career ID <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={careerId}
                onChange={(e) => setCareerId(e.target.value)}
                placeholder="Ex: mnvq8wxifkh6c"
                required
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
              <p className="text-white/30 text-xs">{t.dbIdHint}</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                User ID <span className="text-white/30 font-normal normal-case">({t.optional})</span>
              </label>
              <input
                type="number"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Ex: 1"
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
              <p className="text-white/30 text-xs">{t.ownerHint}</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                {t.clubName} <span className="text-white/30 font-normal normal-case">({t.optional})</span>
              </label>
              <input
                type="text"
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="Ex: Watford FC"
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                {t.league} <span className="text-white/30 font-normal normal-case">({t.optional})</span>
              </label>
              <input
                type="text"
                value={clubLeague}
                onChange={(e) => setClubLeague(e.target.value)}
                placeholder="Ex: Championship"
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                Club ID <span className="text-white/30 font-normal normal-case">(opcional — API Sports)</span>
              </label>
              <input
                type="number"
                value={clubId}
                onChange={(e) => setClubId(e.target.value)}
                placeholder="Ex: 50 (Watford)"
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
              <p className="text-white/30 text-xs">{t.clubLogoHint}</p>
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">
                URL da Logo <span className="text-white/30 font-normal normal-case">(opcional — sobrepõe o Club ID)</span>
              </label>
              <input
                type="url"
                value={clubLogo}
                onChange={(e) => setClubLogo(e.target.value)}
                placeholder="https://media.api-sports.io/football/teams/50.png"
                className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)" }}
              />
            </div>
          </div>

          <div className="pt-1">
            <p className="text-white/30 text-xs font-semibold uppercase tracking-wider mb-3">{t.coachSection} <span className="font-normal normal-case text-white/20">({t.optional})</span></p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-white/40">{t.coachName}</label>
                <input
                  type="text"
                  value={coachName}
                  onChange={(e) => setCoachName(e.target.value)}
                  placeholder="Ex: Eusebio Di Francesco"
                  className="w-full px-3 py-2.5 rounded-xl text-white text-xs focus:outline-none placeholder:text-white/15"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-white/40">{t.coachNationality}</label>
                <input
                  type="text"
                  value={coachNationality}
                  onChange={(e) => setCoachNationality(e.target.value)}
                  placeholder="Ex: Itália"
                  className="w-full px-3 py-2.5 rounded-xl text-white text-xs focus:outline-none placeholder:text-white/15"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-white/40">{t.coachFlag}</label>
                <input
                  type="text"
                  value={coachFlag}
                  onChange={(e) => setCoachFlag(e.target.value)}
                  placeholder="🇮🇹"
                  className="w-full px-3 py-2.5 rounded-xl text-white text-xs focus:outline-none placeholder:text-white/15"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-white/40">{t.coachAge}</label>
                <input
                  type="number"
                  value={coachAge}
                  onChange={(e) => setCoachAge(e.target.value)}
                  placeholder="55"
                  className="w-full px-3 py-2.5 rounded-xl text-white text-xs focus:outline-none placeholder:text-white/15"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={loading || !careerId.trim()}
            className="w-full py-3 rounded-xl text-sm font-bold transition-all duration-200 hover:opacity-90 active:scale-[0.98]"
            style={{
              background: loading || !careerId.trim() ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #22c55e, #16a34a)",
              color: loading || !careerId.trim() ? "rgba(255,255,255,0.2)" : "white",
              cursor: loading || !careerId.trim() ? "not-allowed" : "pointer",
              boxShadow: loading || !careerId.trim() ? "none" : "0 4px 16px rgba(34,197,94,0.3)",
            }}
          >
            {loading ? t.recovering : t.recoverCareer}
          </button>
        </form>

        {result && (
          <div className="flex flex-col gap-3">
            <div
              className="rounded-xl px-4 py-3 text-sm font-semibold"
              style={{
                background: result.success ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)",
                border: `1px solid ${result.success ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)"}`,
                color: result.success ? "#34d399" : "#f87171",
              }}
            >
              {result.data.message ?? result.data.error}
            </div>

            {result.success && result.data.warnings && result.data.warnings.length > 0 && (
              <div className="rounded-xl px-4 py-3 flex flex-col gap-2" style={{ background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.2)" }}>
                <span className="text-amber-400 text-xs font-bold uppercase tracking-wide">{t.warnings}</span>
                {result.data.warnings.map((w, i) => (
                  <p key={i} className="text-amber-200/70 text-xs leading-relaxed">{w}</p>
                ))}
              </div>
            )}

            {result.success && (
              <div className="rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
                <div className="px-4 py-2 text-white/40 text-xs font-semibold uppercase tracking-wide" style={{ background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  {t.detailedResult}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-px" style={{ background: "rgba(255,255,255,0.06)" }}>
                  {[
                    { label: t.careerCreated, value: result.data.career_created ? t.yes : t.noAlreadyExisted },
                    { label: t.seasonsRecovered, value: String(result.data.seasons_recovered ?? 0) },
                    { label: t.activeSeason, value: result.data.active_season_id ?? "—" },
                    { label: t.careerDataKeys, value: String(result.data.career_data_keys?.length ?? 0) },
                    { label: t.competitionsInferred, value: String(result.data.competitions_inferred?.length ?? 0) },
                  ].map((item) => (
                    <div key={item.label} className="px-4 py-3 flex flex-col gap-0.5" style={{ background: "rgba(255,255,255,0.02)" }}>
                      <span className="text-white/35 text-xs">{item.label}</span>
                      <span className="text-white text-sm font-semibold font-mono">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl p-5 flex flex-col gap-3" style={{ background: "rgba(255,159,28,0.06)", border: "1px solid rgba(255,159,28,0.15)" }}>
        <h3 className="text-amber-400 text-sm font-bold">{t.howToUse}</h3>
        <ul className="flex flex-col gap-2">
          {[
            t.howToStep1, t.howToStep2, t.howToStep3, t.howToStep4, t.howToStep5,
          ].map((item, i) => (
            <li key={i} className="flex gap-2 text-amber-200/60 text-xs leading-relaxed">
              <span className="flex-shrink-0 w-4 h-4 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: "rgba(255,159,28,0.2)", color: "#fbbf24" }}>{i + 1}</span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface AdminNotification {
  id: number;
  title: string;
  body: string;
  imageUrl: string | null;
  requiresResponse: boolean;
  targetAll: boolean;
  createdAt: number;
  readCount: number;
  targetCount: number;
}

interface AdminUserSimple {
  id: number;
  email: string;
  name: string;
}

function NotificationsTab() {
  const qc = useQueryClient();
  const [page] = useState(1);
  const limit = 20;

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [requiresResponse, setRequiresResponse] = useState(false);
  const [targetAll, setTargetAll] = useState(true);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Attach a file: uploads to R2 via the existing storage route and drops the
  // public URL into imageUrl — same field the user-facing popup renders.
  // The server only accepts jpeg/png/webp/gif up to 10MB, but phones hand us
  // HEIC and huge camera shots — re-encode those to JPEG via canvas first.
  const UPLOADABLE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

  async function toJpeg(file: File): Promise<Blob> {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("decode"));
        img.src = url;
      });
      const MAX = 1600;
      const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (!blob) throw new Error("encode");
      return blob;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    setUploadingImg(true);
    setFormError("");
    try {
      // GIFs keep animation; other accepted small files go as-is. Everything
      // else (HEIC, oversized photos) is re-encoded to JPEG.
      let payload: Blob = file;
      let filename = file.name || "image";
      const fits = UPLOADABLE_TYPES.has(file.type) && file.size <= 9 * 1024 * 1024;
      if (!fits || (file.type !== "image/gif" && file.size > 2 * 1024 * 1024)) {
        payload = await toJpeg(file);
        filename = filename.replace(/\.\w+$/, "") + ".jpg";
      }
      const form = new FormData();
      form.append("file", payload, filename);
      const res = await fetch(`/api/storage/uploads/file?folder=uploads`, { method: "POST", headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) }, body: form });
      const d = await res.json().catch(() => ({})) as { url?: string; error?: string };
      if (!res.ok || !d.url) throw new Error(d.error || "upload");
      setImageUrl(d.url);
    } catch (err) {
      const detail = err instanceof Error && err.message && !["decode", "encode", "upload"].includes(err.message) ? ` (${err.message})` : "";
      // Ask the server WHY storage is failing so the admin sees the real
      // cause (bad R2 credentials, missing bucket, …) instead of a mystery.
      let diag = "";
      try {
        const h = await apiFetch<{ ok: boolean; configured: boolean; detail?: string }>(`/admin-panel/storage-health`);
        if (!h.ok && h.detail) diag = ` — Storage: ${h.detail}`;
      } catch { /* ignore */ }
      setFormError(t.imgUploadErr + detail + diag);
    } finally {
      setUploadingImg(false);
    }
  }

  const { data: notifData, isLoading } = useQuery<{ notifications: AdminNotification[]; total: number }>({
    queryKey: ["admin-notifications", page],
    queryFn: () => apiFetch(`/admin-panel/notifications?page=${page}&limit=${limit}`),
  });

  const { data: usersData } = useQuery<{ users: AdminUserSimple[] }>({
    queryKey: ["users-simple"],
    queryFn: () => apiFetch(`/admin-panel/users?page=1&limit=200`),
    enabled: !targetAll,
  });

  const filteredUsers = (usersData?.users ?? []).filter(
    (u) =>
      userSearch.trim() === "" ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.name.toLowerCase().includes(userSearch.toLowerCase())
  );

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/admin-panel/notifications/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!title.trim()) { setFormError("Title required."); return; }
    if (!body.trim()) { setFormError("Body required."); return; }
    if (!targetAll && selectedUserIds.length === 0) { setFormError("Select at least one user."); return; }
    setSubmitting(true);
    try {
      await apiFetch("/admin-panel/notifications", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          imageUrl: imageUrl.trim() || undefined,
          requiresResponse,
          targetAll,
          targetUserIds: targetAll ? undefined : selectedUserIds,
        }),
      });
      setTitle("");
      setBody("");
      setImageUrl("");
      setRequiresResponse(false);
      setTargetAll(true);
      setSelectedUserIds([]);
      setUserSearch("");
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
    } catch (err) {
      setFormError(String((err as Error).message));
    } finally {
      setSubmitting(false);
    }
  }

  function toggleUser(userId: number) {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  const cardStyle = {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.08)",
  };

  const [forceUpdating, setForceUpdating] = useState(false);
  const [forceUpdateDone, setForceUpdateDone] = useState(false);

  // ── What's New publisher ──────────────────────────────────────────────────
  const [wnVersion, setWnVersion] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [wnRawNotes, setWnRawNotes] = useState("");
  const [wnContent, setWnContent] = useState<Record<string, Array<{ text: string; badge?: string | null }>> | null>(null);
  const [wnPreviewLang, setWnPreviewLang] = useState<"pt" | "en" | "de" | "es">("pt");
  const [wnGenerating, setWnGenerating] = useState(false);
  const [wnPublishing, setWnPublishing] = useState(false);
  const [wnPublished, setWnPublished] = useState(false);
  const [wnError, setWnError] = useState("");

  async function handleWnGenerate() {
    if (!wnRawNotes.trim()) { setWnError("Write the raw notes first."); return; }
    setWnError("");
    setWnGenerating(true);
    setWnContent(null);
    try {
      const res = await apiFetch<{ content: Record<string, Array<{ text: string; badge?: string | null }>> }>(
        "/admin-panel/app-update/generate",
        { method: "POST", body: JSON.stringify({ rawNotes: wnRawNotes, version: wnVersion }) }
      );
      setWnContent(res.content);
    } catch (err) {
      setWnError("Error generating: " + String((err as Error).message));
    } finally {
      setWnGenerating(false);
    }
  }

  async function handleWnPublish() {
    if (!wnContent) return;
    setWnPublishing(true);
    setWnError("");
    try {
      await apiFetch("/admin-panel/app-update/publish", {
        method: "POST",
        body: JSON.stringify({ version: wnVersion, rawNotes: wnRawNotes, content: wnContent }),
      });
      setWnPublished(true);
      setTimeout(() => setWnPublished(false), 5000);
    } catch (err) {
      setWnError("Error publishing: " + String((err as Error).message));
    } finally {
      setWnPublishing(false);
    }
  }

  async function handleForceUpdate() {
    setForceUpdating(true);
    setForceUpdateDone(false);
    try {
      await apiFetch("/admin-panel/force-update", { method: "POST" });
      setForceUpdateDone(true);
      setTimeout(() => setForceUpdateDone(false), 4000);
    } catch (err) {
      alert("Erro: " + String((err as Error).message));
    } finally {
      setForceUpdating(false);
    }
  }

  const t = useT();
  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h2 className="text-white font-bold text-base">{t.notifications}</h2>
        <p className="text-white/40 text-xs mt-0.5">{t.notifSub}</p>
      </div>

      {/* What's New publisher */}
      <div
        className="rounded-2xl p-5 flex flex-col gap-4"
        style={{ background: "rgba(0,230,118,0.04)", border: "1px solid rgba(0,230,118,0.15)" }}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
            style={{ background: "rgba(0,230,118,0.12)", border: "1px solid rgba(0,230,118,0.2)" }}>
            🚀
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm">{t.publishUpdate}</p>
            <p className="text-white/50 text-xs mt-0.5 leading-relaxed">{t.publishUpdateSub}</p>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-white/50 text-xs font-medium">{t.version}</label>
          <input
            value={wnVersion}
            onChange={(e) => setWnVersion(e.target.value)}
            placeholder="2026-06"
            className="w-full px-3 py-2 rounded-xl text-white text-sm outline-none"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-white/50 text-xs font-medium">{t.rawNotes}</label>
          <textarea
            value={wnRawNotes}
            onChange={(e) => setWnRawNotes(e.target.value)}
            rows={5}
            placeholder={"- Scanner de estatísticas via câmera\n- Diretoria mais inteligente\n- Idioma espanhol\n- Correção de bugs"}
            className="w-full px-3 py-2 rounded-xl text-white text-sm outline-none resize-y"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
          />
        </div>

        {wnError && <p className="text-red-400 text-xs">{wnError}</p>}

        <button
          onClick={handleWnGenerate}
          disabled={wnGenerating || !wnRawNotes.trim()}
          className="self-start px-4 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-[0.98] disabled:opacity-40"
          style={{ background: "rgba(0,230,118,0.15)", color: "#00e676", border: "1px solid rgba(0,230,118,0.3)" }}
        >
          {wnGenerating ? t.generating : t.generateWithAI}
        </button>

        {wnContent && (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              {(["pt", "en", "de", "es"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setWnPreviewLang(l)}
                  className="px-3 py-1 rounded-lg text-xs font-bold transition-all"
                  style={{
                    background: wnPreviewLang === l ? "rgba(0,230,118,0.2)" : "rgba(255,255,255,0.06)",
                    color: wnPreviewLang === l ? "#00e676" : "rgba(255,255,255,0.5)",
                    border: `1px solid ${wnPreviewLang === l ? "rgba(0,230,118,0.35)" : "rgba(255,255,255,0.08)"}`,
                  }}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
            <ul className="flex flex-col gap-2">
              {(wnContent[wnPreviewLang] ?? []).map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-white/75 text-xs leading-relaxed flex-1">{item.text}</span>
                  {item.badge && (
                    <span className="flex-shrink-0 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full"
                      style={{ background: "linear-gradient(135deg,#a78bfa,#7c3aed)" }}>
                      {item.badge}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <button
              onClick={handleWnPublish}
              disabled={wnPublishing}
              className="self-start px-5 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-[0.98] disabled:opacity-40"
              style={{
                background: wnPublished ? "rgba(34,197,94,0.2)" : "rgba(0,230,118,0.2)",
                color: wnPublished ? "#4ade80" : "#00e676",
                border: `1px solid ${wnPublished ? "rgba(34,197,94,0.35)" : "rgba(0,230,118,0.35)"}`,
              }}
            >
              {wnPublished ? t.published : wnPublishing ? t.publishing : t.publishBtn}
            </button>
          </div>
        )}
      </div>

      {/* Force update banner */}
      <div
        className="rounded-2xl p-5 flex flex-col gap-3"
        style={{ background: "rgba(139,92,246,0.07)", border: "1px solid rgba(139,92,246,0.2)" }}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
            style={{ background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.25)" }}>
            ✨
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm">{t.forceBanner}</p>
            <p className="text-white/50 text-xs mt-0.5 leading-relaxed">{t.forceBannerSub}</p>
          </div>
        </div>
        <button
          onClick={handleForceUpdate}
          disabled={forceUpdating}
          className="self-start px-4 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-[0.98] disabled:opacity-50"
          style={{
            background: forceUpdateDone ? "rgba(34,197,94,0.2)" : "rgba(139,92,246,0.25)",
            color: forceUpdateDone ? "#4ade80" : "#a78bfa",
            border: `1px solid ${forceUpdateDone ? "rgba(34,197,94,0.35)" : "rgba(139,92,246,0.35)"}`,
          }}
        >
          {forceUpdateDone ? t.firePopupDone : forceUpdating ? t.firePopupSending : t.firePopup}
        </button>
      </div>

      {/* Create form */}
      <form onSubmit={handleSubmit} className="rounded-2xl p-5 flex flex-col gap-4" style={cardStyle}>
        <h3 className="text-white/80 font-semibold text-sm">{t.newNotification}</h3>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-white/40 uppercase tracking-wider">{t.notifTitle}</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Nova funcionalidade disponível!"
            className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-white/40 uppercase tracking-wider">{t.notifBody}</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Descreva o aviso, novidade ou pedido de feedback..."
            rows={4}
            className="w-full px-3 py-2.5 rounded-xl text-white text-sm resize-none focus:outline-none placeholder:text-white/20"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-white/40 uppercase tracking-wider">{t.imageUrlOptional}</label>

          {imageUrl.trim() ? (
            <div className="relative rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.1)" }}>
              <img src={imageUrl} alt="" className="w-full" style={{ maxHeight: 180, objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
              <button
                type="button"
                onClick={() => setImageUrl("")}
                className="absolute top-2 right-2 px-2.5 py-1 rounded-lg text-xs font-semibold"
                style={{ background: "rgba(0,0,0,0.7)", color: "#f87171", border: "1px solid rgba(248,113,113,0.4)" }}
              >
                ✕ {t.removeImage}
              </button>
            </div>
          ) : (
            <>
              <label
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors"
                style={{ background: "rgba(139,92,246,0.12)", border: "1px dashed rgba(139,92,246,0.45)", color: "#a78bfa", opacity: uploadingImg ? 0.6 : 1 }}
              >
                <input type="file" accept="image/*" className="hidden" disabled={uploadingImg} onChange={(e) => void handleImageFile(e)} />
                {uploadingImg ? <>⏳ {t.uploadingImage}</> : <>📎 {t.attachImage}</>}
              </label>
              <div className="flex items-center gap-2">
                <span className="text-white/25 text-[10px] uppercase tracking-wider flex-shrink-0">{t.orImageUrl}</span>
                <input
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
                />
              </div>
            </>
          )}
        </div>

        {/* Toggles */}
        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-white/70 text-sm font-medium">{t.requestResponse}</p>
              <p className="text-white/30 text-xs">{t.requestResponseSub}</p>
            </div>
            <div
              className="w-11 h-6 rounded-full relative transition-colors duration-200 flex-shrink-0"
              style={{ background: requiresResponse ? "#8b5cf6" : "rgba(255,255,255,0.1)" }}
              onClick={() => setRequiresResponse((v) => !v)}
            >
              <div
                className="absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200"
                style={{ left: requiresResponse ? "calc(100% - 20px)" : "4px" }}
              />
            </div>
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-white/70 text-sm font-medium">{t.sendAll}</p>
              <p className="text-white/30 text-xs">{t.sendAllSub}</p>
            </div>
            <div
              className="w-11 h-6 rounded-full relative transition-colors duration-200 flex-shrink-0"
              style={{ background: targetAll ? "#4ade80" : "rgba(255,255,255,0.1)" }}
              onClick={() => { setTargetAll((v) => !v); setSelectedUserIds([]); }}
            >
              <div
                className="absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200"
                style={{ left: targetAll ? "calc(100% - 20px)" : "4px" }}
              />
            </div>
          </label>
        </div>

        {/* User selector (when targetAll is off) */}
        {!targetAll && (
          <div className="flex flex-col gap-2 p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <p className="text-white/50 text-xs font-semibold uppercase tracking-wider">
              {t.selectUsers} ({selectedUserIds.length} {t.selected})
            </p>
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={t.searchUsers}
              className="w-full px-3 py-2 rounded-lg text-white text-xs focus:outline-none placeholder:text-white/20"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
            />
            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
              {filteredUsers.length === 0 && (
                <p className="text-white/30 text-xs text-center py-2">{t.noUsersFound2}</p>
              )}
              {filteredUsers.map((u) => {
                const checked = selectedUserIds.includes(u.id);
                return (
                  <label key={u.id} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg cursor-pointer hover:bg-white/5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleUser(u.id)}
                      className="accent-purple-500"
                    />
                    <div className="min-w-0">
                      <p className="text-white/70 text-xs font-medium truncate">{u.name}</p>
                      <p className="text-white/30 text-xs truncate">{u.email}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {formError && (
          <div className="text-red-400 text-xs px-3 py-2 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || uploadingImg}
          className="py-2.5 rounded-xl text-sm font-bold transition-all"
          style={{
            background: submitting || uploadingImg ? "rgba(139,92,246,0.2)" : "linear-gradient(135deg, #8b5cf6, #6d28d9)",
            color: submitting || uploadingImg ? "rgba(255,255,255,0.3)" : "white",
            cursor: submitting || uploadingImg ? "not-allowed" : "pointer",
            boxShadow: submitting || uploadingImg ? "none" : "0 4px 16px rgba(139,92,246,0.3)",
          }}
        >
          {submitting ? t.sending : t.sendNotification}
        </button>
      </form>

      {/* Notifications list */}
      <div className="flex flex-col gap-3">
        <h3 className="text-white/60 text-xs font-semibold uppercase tracking-wider">{t.sent}</h3>
        {isLoading && <div className="text-white/30 text-sm text-center py-4">{t.loading}</div>}
        {!isLoading && notifData?.notifications.length === 0 && (
          <div className="text-white/30 text-sm text-center py-6">{t.noNotifSent}</div>
        )}
        {(notifData?.notifications ?? []).map((n) => (
          <div key={n.id} className="rounded-2xl p-4 flex flex-col gap-2" style={cardStyle}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <p className="text-white font-semibold text-sm truncate">{n.title}</p>
                <p className="text-white/50 text-xs line-clamp-2">{n.body}</p>
              </div>
              <button
                onClick={() => { if (confirm(t.deleteNotif)) deleteMutation.mutate(n.id); }}
                className="flex-shrink-0 p-1.5 rounded-lg hover:bg-red-500/15 transition-colors"
                style={{ color: "rgba(248,113,113,0.6)" }}
                title="Excluir"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-white/30 text-xs">
                {new Date(n.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold"
                style={n.targetAll
                  ? { background: "rgba(74,222,128,0.12)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.2)" }
                  : { background: "rgba(139,92,246,0.12)", color: "#a78bfa", border: "1px solid rgba(139,92,246,0.2)" }}
              >
                {n.targetAll ? t.all : `${n.targetCount} ${t.users}`}
              </span>
              {n.requiresResponse && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ background: "rgba(251,191,36,0.12)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.2)" }}>
                  {t.asksResponse}
                </span>
              )}
              <span className="text-white/30 text-xs ml-auto">
                {n.readCount}/{n.targetAll ? t.all.toLowerCase() : n.targetCount} {t.read}
              </span>
            </div>

            {n.imageUrl && (
              <p className="text-white/30 text-xs truncate">🖼 {n.imageUrl}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ReferralsTab() {
  const qc = useQueryClient();
  const [page] = useState(1);
  const limit = 30;

  const { data, isLoading } = useQuery<{ referrals: Referral[]; total: number }>({
    queryKey: ["admin-referrals", page],
    queryFn: () => apiFetch(`/admin-panel/referrals?page=${page}&limit=${limit}`),
  });

  const rewardMutation = useMutation({
    mutationFn: ({ id, notes }: { id: number; notes: string }) =>
      apiFetch(`/admin-panel/referrals/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "rewarded", notes }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-referrals"] }),
  });

  const t = useT();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editNotes, setEditNotes] = useState("");

  const statusBadge = (status: string) => {
    if (status === "rewarded") {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase" style={{ background: "rgba(74,222,128,0.15)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.3)" }}>
          {t.rewarded}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase" style={{ background: "rgba(251,191,36,0.12)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.25)" }}>
        {t.pending}
      </span>
    );
  };

  const referrals = data?.referrals ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">{t.referrals}</h2>
        <p className="text-white/40 text-sm mt-0.5">{t.referralsSub}</p>
      </div>

      {isLoading ? (
        <div className="text-white/40 text-sm">{t.loading}</div>
      ) : referrals.length === 0 ? (
        <div className="rounded-xl px-6 py-8 text-center" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}>
          <p className="text-white/30 text-sm">{t.noReferrals}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {referrals.map((r) => (
            <div
              key={r.id}
              className="rounded-xl px-5 py-4 flex flex-col gap-3"
              style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex flex-col gap-0.5">
                  <p className="text-white text-sm font-semibold">
                    <span className="text-white/40 font-normal">{t.from} </span>
                    {r.referrerEmail ?? `ID ${r.referrerId}`}
                    {r.referrerName ? <span className="text-white/50 font-normal ml-1">({r.referrerName})</span> : null}
                  </p>
                  <p className="text-white/60 text-xs">
                    <span className="text-white/30">{t.to} </span>
                    {r.referredEmail ?? (r.referredId ? `ID ${r.referredId}` : "—")}
                    {r.referredName ? <span className="text-white/35 ml-1">({r.referredName})</span> : null}
                    {r.referredPlan ? <span className="ml-2 font-semibold text-white/50">[{r.referredPlan.toUpperCase()}]</span> : null}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {statusBadge(r.status)}
                  <span className="text-white/25 text-xs">{formatDate(r.createdAt)}</span>
                </div>
              </div>

              {r.notes && (
                <p className="text-white/40 text-xs italic">{t.note} {r.notes}</p>
              )}

              {r.status === "pending" && (
                editingId === r.id ? (
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      placeholder="Nota (ex: 20 dias Ultra adicionados)"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-white text-xs focus:outline-none placeholder:text-white/20"
                      style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          rewardMutation.mutate({ id: r.id, notes: editNotes.trim() });
                          setEditingId(null);
                          setEditNotes("");
                        }}
                        disabled={rewardMutation.isPending}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all active:scale-95"
                        style={{ background: "rgba(74,222,128,0.2)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.3)" }}
                      >
                        {rewardMutation.isPending ? t.saving : t.confirmReward}
                      </button>
                      <button
                        onClick={() => { setEditingId(null); setEditNotes(""); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
                        style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.4)" }}
                      >
                        {t.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => { setEditingId(r.id); setEditNotes(r.notes ?? ""); }}
                    className="self-start px-3 py-1.5 rounded-lg text-xs font-bold transition-all active:scale-95"
                    style={{ background: "rgba(74,222,128,0.1)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.2)" }}
                  >
                    {t.markRewarded}
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── SoFIFA Tab ───────────────────────────────────────────────────────────────
interface SquadRefreshJob {
  running: boolean;
  total: number;
  done: number;
  failed: number;
  startedAt: number;
  finishedAt: number | null;
  leagueId?: number;
  leagueName?: string;
}

interface LeagueOption {
  leagueId: number;
  league: string;
  teamCount: number;
}

function SofifaTab() {
  const qc = useQueryClient();
  const token = getToken();
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ ok?: boolean; inserted?: number; error?: string } | null>(null);
  const [fileRef, setFileRef] = useState<File | null>(null);
  const [clearConfirm, setClearConfirm] = useState<null | "maps" | "all">(null);
  const [refreshConfirm, setRefreshConfirm] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | null>(null);
  const [leagueRefreshConfirm, setLeagueRefreshConfirm] = useState(false);
  const [leagueRefreshError, setLeagueRefreshError] = useState<string | null>(null);
  const [leagueDropdownOpen, setLeagueDropdownOpen] = useState(false);
  const [leagueSearch, setLeagueSearch] = useState("");
  const leagueDropdownRef = useRef<HTMLDivElement>(null);

  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useQuery<{
    totalPlayers: number;
    totalMappings: number;
  }>({
    queryKey: ["sofifa-stats"],
    queryFn: () => apiFetch("/admin-panel/sofifa/stats"),
  });

  // Squad refresh status — polls every 3s while any job is running
  const { data: refreshStatus, refetch: refetchRefreshStatus } = useQuery<{
    job: SquadRefreshJob | null;
    leagueJob: SquadRefreshJob | null;
    cachedTeams: number;
  }>({
    queryKey: ["squad-refresh-status"],
    queryFn: () => apiFetch("/admin-panel/squad/refresh-status"),
    refetchInterval: (query) => {
      const d = query.state.data as { job: SquadRefreshJob | null; leagueJob: SquadRefreshJob | null } | undefined;
      return (d?.job?.running || d?.leagueJob?.running) ? 3000 : false;
    },
  });

  const refreshJob = refreshStatus?.job ?? null;
  const isRefreshing = refreshJob?.running ?? false;
  const leagueJob = refreshStatus?.leagueJob ?? null;
  const isLeagueRefreshing = leagueJob?.running ?? false;

  const { data: leaguesData } = useQuery<{ leagues: LeagueOption[] }>({
    queryKey: ["squad-leagues"],
    queryFn: () => apiFetch("/admin-panel/squad/leagues"),
  });

  const handleStartRefresh = async () => {
    setRefreshConfirm(false);
    setRefreshError(null);
    try {
      const res = await fetch("/api/admin-panel/squad/refresh-all", {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}` },
      });
      const body = await res.json() as { error?: string; job?: SquadRefreshJob };
      if (!res.ok) {
        setRefreshError(body.error ?? "Error starting update");
        return;
      }
      refetchRefreshStatus();
    } catch (e) {
      setRefreshError(String(e));
    }
  };

  useEffect(() => {
    if (!leagueDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (leagueDropdownRef.current && !leagueDropdownRef.current.contains(e.target as Node)) {
        setLeagueDropdownOpen(false);
        setLeagueSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [leagueDropdownOpen]);

  // When a league refresh finishes, clear the main app's club list cache from localStorage
  // so the next load fetches fresh club data (logos + IDs) from the DB instead of stale cache.
  const prevLeagueFinishedAt = useRef<number | null>(null);
  useEffect(() => {
    const finishedAt = leagueJob?.finishedAt ?? null;
    if (finishedAt && finishedAt !== prevLeagueFinishedAt.current) {
      prevLeagueFinishedAt.current = finishedAt;
      try { localStorage.removeItem("fc-career-manager-clubs-v5"); } catch {}
    }
  }, [leagueJob?.finishedAt]);

  const handleStartLeagueRefresh = async () => {
    if (!selectedLeagueId) return;
    setLeagueRefreshConfirm(false);
    setLeagueRefreshError(null);
    try {
      const res = await fetch("/api/admin-panel/squad/refresh-league", {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ leagueId: selectedLeagueId }),
      });
      const body = await res.json() as { error?: string; job?: SquadRefreshJob };
      if (!res.ok) {
        setLeagueRefreshError(body.error ?? "Error starting update");
        return;
      }
      refetchRefreshStatus();
    } catch (e) {
      setLeagueRefreshError(String(e));
    }
  };

  const handleUpload = async () => {
    if (!fileRef) return;
    setUploading(true);
    setUploadResult(null);
    try {
      const form = new FormData();
      form.append("csv", fileRef);
      const res = await fetch("/api/admin-panel/sofifa/import", {
        method: "POST",
        headers: { Authorization: `Bearer ${token ?? ""}` },
        body: form,
      });
      const body = await res.json() as { ok?: boolean; inserted?: number; error?: string };
      setUploadResult(body);
      if (body.ok) {
        setFileRef(null);
        refetchStats();
        qc.invalidateQueries({ queryKey: ["sofifa-stats"] });
      }
    } catch (e) {
      setUploadResult({ error: String(e) });
    } finally {
      setUploading(false);
    }
  };

  const handleClear = async (type: "maps" | "all") => {
    const path = type === "maps" ? "/admin-panel/sofifa/clear-maps" : "/admin-panel/sofifa/clear-all";
    await apiFetch(path, { method: "DELETE" });
    setClearConfirm(null);
    refetchStats();
    qc.invalidateQueries({ queryKey: ["sofifa-stats"] });
  };

  const pct = refreshJob && refreshJob.total > 0
    ? Math.round(((refreshJob.done + refreshJob.failed) / refreshJob.total) * 100)
    : 0;

  const refreshDuration = refreshJob?.finishedAt && refreshJob?.startedAt
    ? Math.round((refreshJob.finishedAt - refreshJob.startedAt) / 1000)
    : null;

  const leaguePct = leagueJob && leagueJob.total > 0
    ? Math.round(((leagueJob.done + leagueJob.failed) / leagueJob.total) * 100)
    : 0;

  const leagueDuration = leagueJob?.finishedAt && leagueJob?.startedAt
    ? Math.round((leagueJob.finishedAt - leagueJob.startedAt) / 1000)
    : null;

  const leagues = leaguesData?.leagues ?? [];
  const selectedLeague = leagues.find((l) => l.leagueId === selectedLeagueId) ?? null;

  const t = useT();
  return (
    <div className="flex flex-col gap-6 max-w-2xl">

      {/* ── ATUALIZAR ELENCOS ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 p-5 rounded-xl" style={{ background: "rgba(0,230,118,0.04)", border: "1px solid rgba(0,230,118,0.18)" }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-white font-bold text-base flex items-center gap-2">
              <span>⚽</span> {t.sofifaTitle}
            </h2>
            <p className="text-white/40 text-xs mt-1 leading-relaxed max-w-md">{t.sofifaSub}</p>
          </div>
          <div className="flex-shrink-0 text-right">
            <p className="text-white/25 text-xs">{t.cachedTeams}</p>
            <p className="text-white font-black text-2xl tabular-nums">{refreshStatus?.cachedTeams ?? "—"}</p>
          </div>
        </div>

        {/* Progress bar when running */}
        {isRefreshing && refreshJob && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/60 font-semibold animate-pulse">{t.updating}</span>
              <span className="text-white/40 tabular-nums">{refreshJob.done + refreshJob.failed} / {refreshJob.total} ({pct}%)</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, background: "linear-gradient(90deg, #00e676, #00c853)" }}
              />
            </div>
            {refreshJob.failed > 0 && (
              <p className="text-amber-400 text-xs">{refreshJob.failed} {t.failures}</p>
            )}
          </div>
        )}

        {/* Finished state */}
        {!isRefreshing && refreshJob?.finishedAt && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm" style={{ background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.2)" }}>
            <span className="text-green-400 text-lg">✓</span>
            <div>
              <p className="text-green-400 font-semibold">
                {refreshJob.done} {t.squadsUpdated}
                {refreshJob.failed > 0 && <span className="text-amber-400"> · {refreshJob.failed} {t.failures}</span>}
              </p>
              <p className="text-white/35 text-xs">
                {t.completedIn} {refreshDuration}s · {new Date(refreshJob.finishedAt).toLocaleString("pt-BR")}
              </p>
            </div>
          </div>
        )}

        {/* Error */}
        {refreshError && (
          <p className="text-red-400 text-sm px-3 py-2 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
            {refreshError}
          </p>
        )}

        {/* Confirm dialog */}
        {refreshConfirm ? (
          <div className="flex flex-col gap-3 p-4 rounded-xl" style={{ background: "rgba(255,200,0,0.06)", border: "1px solid rgba(255,200,0,0.2)" }}>
            <p className="text-amber-300 text-sm font-semibold">{t.confirmUpdateAll}</p>
            <p className="text-white/40 text-xs leading-relaxed">
              {t.confirmUpdateAllBody.replace("{n}", String(refreshStatus?.cachedTeams ?? "?"))}
            </p>
            <div className="flex gap-2">
              <button
                onClick={handleStartRefresh}
                className="flex-1 py-2 rounded-xl text-sm font-bold transition-all hover:opacity-90"
                style={{ background: "#00e676", color: "#0b0d0b" }}
              >
                {t.confirmUpdate}
              </button>
              <button
                onClick={() => setRefreshConfirm(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-white/50 hover:text-white/80 transition-colors"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
              >
                {t.cancel}
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setRefreshConfirm(true)}
            disabled={isRefreshing}
            className="self-start px-5 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: "#00e676", color: "#0b0d0b" }}
          >
            {isRefreshing ? t.refreshing : t.updateSquads}
          </button>
        )}
      </div>

      {/* ── ATUALIZAR LIGA ────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 p-5 rounded-xl" style={{ background: "rgba(0,180,255,0.04)", border: "1px solid rgba(0,180,255,0.18)" }}>
        <div>
          <h2 className="text-white font-bold text-base flex items-center gap-2">
            <span>🏆</span> {t.updateLeague}
          </h2>
          <p className="text-white/40 text-xs mt-1 leading-relaxed max-w-md">{t.updateLeagueSub}</p>
        </div>

        {/* League selector */}
        {leagues.length === 0 ? (
          <p className="text-white/30 text-xs">{t.noLeagues}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="text-white/40 text-xs font-semibold">{t.selectLeague}</label>
            <div ref={leagueDropdownRef} className="relative">
              {/* Trigger */}
              <button
                type="button"
                onClick={() => { setLeagueDropdownOpen((v) => !v); setLeagueSearch(""); }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm text-left transition-colors"
                style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", color: selectedLeague ? "#fff" : "rgba(255,255,255,0.35)" }}
              >
                <span>{selectedLeague ? `${selectedLeague.league} (${selectedLeague.teamCount} ${selectedLeague.teamCount !== 1 ? t.teamPlural : t.teamSingular})` : t.chooseLeague}</span>
                <span className="text-white/30 ml-2">{leagueDropdownOpen ? "▲" : "▼"}</span>
              </button>

              {/* Dropdown panel */}
              {leagueDropdownOpen && (
                <div
                  className="absolute z-50 mt-1 w-full rounded-xl overflow-hidden flex flex-col"
                  style={{ background: "#1a1d1a", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}
                >
                  {/* Search */}
                  <div className="px-3 py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                    <input
                      autoFocus
                      type="text"
                      placeholder={t.searchLeague}
                      value={leagueSearch}
                      onChange={(e) => setLeagueSearch(e.target.value)}
                      className="w-full bg-transparent text-white text-sm outline-none placeholder:text-white/30"
                    />
                  </div>
                  {/* Options */}
                  <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
                    {leagues
                      .filter((l) => l.league.toLowerCase().includes(leagueSearch.toLowerCase()))
                      .map((l) => (
                        <button
                          key={l.leagueId}
                          type="button"
                          onClick={() => {
                            setSelectedLeagueId(l.leagueId);
                            setLeagueDropdownOpen(false);
                            setLeagueSearch("");
                            setLeagueRefreshConfirm(false);
                            setLeagueRefreshError(null);
                          }}
                          className="w-full text-left px-3 py-2 text-sm transition-colors"
                          style={{
                            color: l.leagueId === selectedLeagueId ? "#00b4ff" : "rgba(255,255,255,0.8)",
                            background: l.leagueId === selectedLeagueId ? "rgba(0,180,255,0.1)" : "transparent",
                          }}
                          onMouseEnter={(e) => { if (l.leagueId !== selectedLeagueId) (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.06)"; }}
                          onMouseLeave={(e) => { if (l.leagueId !== selectedLeagueId) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                        >
                          {l.league}
                          <span className="text-white/30 text-xs ml-1">({l.teamCount} {l.teamCount !== 1 ? t.teamPlural : t.teamSingular})</span>
                        </button>
                      ))}
                    {leagues.filter((l) => l.league.toLowerCase().includes(leagueSearch.toLowerCase())).length === 0 && (
                      <p className="px-3 py-3 text-sm text-white/30">{t.noLeaguesFound}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Progress bar when running */}
        {isLeagueRefreshing && leagueJob && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-sky-400/80 font-semibold animate-pulse">{t.updating.replace("elencos", leagueJob.leagueName ?? "")}</span>
              <span className="text-white/40 tabular-nums">{leagueJob.done + leagueJob.failed} / {leagueJob.total} ({leaguePct}%)</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${leaguePct}%`, background: "linear-gradient(90deg, #00b4ff, #0077cc)" }}
              />
            </div>
            {leagueJob.failed > 0 && (
              <p className="text-amber-400 text-xs">{leagueJob.failed} {t.failures}</p>
            )}
          </div>
        )}

        {/* Finished state */}
        {!isLeagueRefreshing && leagueJob?.finishedAt && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm" style={{ background: "rgba(0,180,255,0.07)", border: "1px solid rgba(0,180,255,0.2)" }}>
            <span className="text-sky-400 text-lg">✓</span>
            <div>
              <p className="text-sky-400 font-semibold">
                {leagueJob.done} {t.squadsUpdated} — <strong>{leagueJob.leagueName}</strong>
                {leagueJob.failed > 0 && <span className="text-amber-400"> · {leagueJob.failed} {t.failures}</span>}
              </p>
              <p className="text-white/35 text-xs">
                {t.completedIn} {leagueDuration}s · {new Date(leagueJob.finishedAt).toLocaleString("pt-BR")}
              </p>
            </div>
          </div>
        )}

        {/* Error */}
        {leagueRefreshError && (
          <p className="text-red-400 text-sm px-3 py-2 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
            {leagueRefreshError}
          </p>
        )}

        {/* Confirm / button */}
        {selectedLeagueId && (
          leagueRefreshConfirm ? (
            <div className="flex flex-col gap-3 p-4 rounded-xl" style={{ background: "rgba(255,200,0,0.06)", border: "1px solid rgba(255,200,0,0.2)" }}>
              <p className="text-amber-300 text-sm font-semibold">{t.confirmUpdateLeague} {selectedLeague?.league}?</p>
              <p className="text-white/40 text-xs leading-relaxed">
                {t.confirmUpdateLeagueBody.replace("{n}", String(selectedLeague?.teamCount ?? "?"))}
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleStartLeagueRefresh}
                  disabled={isLeagueRefreshing || isRefreshing}
                  className="flex-1 py-2 rounded-xl text-sm font-bold transition-all hover:opacity-90 disabled:opacity-40"
                  style={{ background: "#00b4ff", color: "#0b0d0b" }}
                >
                  {t.confirmUpdateLeagueBtn}
                </button>
                <button
                  onClick={() => setLeagueRefreshConfirm(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-white/50 hover:text-white/80 transition-colors"
                  style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }}
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setLeagueRefreshConfirm(true)}
              disabled={isLeagueRefreshing || isRefreshing}
              className="self-start px-5 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ background: "#00b4ff", color: "#0b0d0b" }}
            >
              {isLeagueRefreshing ? t.refreshing : `🏆 ${t.updateLeague}`}
            </button>
          )
        )}
      </div>

      <div>
        <h2 className="text-white font-bold text-base">{t.sofifaData}</h2>
        <p className="text-white/40 text-xs mt-0.5">{t.sofifaDataSub}</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: t.importedPlayers, value: statsLoading ? "..." : (stats?.totalPlayers ?? 0).toLocaleString("pt-BR") },
          { label: t.activeMappings, value: statsLoading ? "..." : (stats?.totalMappings ?? 0).toLocaleString("pt-BR") },
        ].map(({ label, value }) => (
          <div
            key={label}
            className="p-4 rounded-xl flex flex-col gap-1"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <span className="text-white font-black text-2xl tabular-nums">{value}</span>
            <span className="text-white/40 text-xs">{label}</span>
          </div>
        ))}
      </div>

      {/* CSV import */}
      <div
        className="flex flex-col gap-4 p-5 rounded-xl"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div>
          <p className="text-white/80 text-sm font-semibold">Importar CSV</p>
          <p className="text-white/35 text-xs mt-0.5">
            Dataset: <a href="https://www.kaggle.com/datasets/stefanoleone992/ea-sports-fc-24-complete-player-dataset" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">EA FC no Kaggle</a>.
            O CSV deve ter as colunas: <code className="text-white/60">player_id (ou sofifa_id), short_name, overall, potential, preferred_foot, nationality_name</code>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-white/40 text-xs font-semibold">Selecionar arquivo CSV</label>
          <input
            type="file"
            accept=".csv"
            className="text-white/70 text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:text-white file:cursor-pointer"
            style={{ background: "rgba(255,255,255,0.06)", borderRadius: 10, padding: "8px 12px" }}
            onChange={(e) => { setFileRef(e.target.files?.[0] ?? null); setUploadResult(null); }}
          />
          {fileRef && (
            <p className="text-white/40 text-xs">
              Arquivo: <span className="text-white/60">{fileRef.name}</span> ({(fileRef.size / 1024 / 1024).toFixed(1)} MB)
            </p>
          )}
        </div>

        <button
          onClick={handleUpload}
          disabled={!fileRef || uploading}
          className="px-4 py-2 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: "rgba(74,222,128,0.2)", border: "1px solid rgba(74,222,128,0.3)", color: "#4ade80" }}
        >
          {uploading ? "Importando..." : "Importar CSV"}
        </button>

        {uploadResult && (
          <div
            className="px-4 py-3 rounded-xl text-sm font-semibold"
            style={{
              background: uploadResult.ok ? "rgba(74,222,128,0.1)" : "rgba(239,68,68,0.1)",
              color: uploadResult.ok ? "#4ade80" : "#f87171",
              border: `1px solid ${uploadResult.ok ? "rgba(74,222,128,0.2)" : "rgba(239,68,68,0.2)"}`,
            }}
          >
            {uploadResult.ok
              ? `✓ ${(uploadResult.inserted ?? 0).toLocaleString()} ${t.importedSuccess}`
              : `Erro: ${uploadResult.error}`}
          </div>
        )}
      </div>

      {/* Danger zone */}
      <div
        className="flex flex-col gap-3 p-5 rounded-xl"
        style={{ background: "rgba(239,68,68,0.04)", border: "1px solid rgba(239,68,68,0.15)" }}
      >
        <p className="text-red-400/70 text-xs font-semibold uppercase tracking-wider">{t.dangerZone}</p>
        <div className="flex gap-3 flex-wrap">
          {clearConfirm === null ? (
            <>
              <button
                onClick={() => setClearConfirm("maps")}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-orange-400 hover:opacity-80 transition-opacity"
                style={{ background: "rgba(251,146,60,0.12)", border: "1px solid rgba(251,146,60,0.25)" }}
              >
                {t.clearMappings}
              </button>
              <button
                onClick={() => setClearConfirm("all")}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-red-400 hover:opacity-80 transition-opacity"
                style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.25)" }}
              >
                {t.deleteAllSofifa}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-white/60 text-xs">
                {clearConfirm === "maps" ? t.confirmClearMaps : t.confirmDeleteAll}
              </span>
              <button
                onClick={() => handleClear(clearConfirm)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-red-400 hover:opacity-80"
                style={{ background: "rgba(239,68,68,0.18)", border: "1px solid rgba(239,68,68,0.3)" }}
              >
                {t.confirm}
              </button>
              <button
                onClick={() => setClearConfirm(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white/50 hover:text-white/80"
                style={{ background: "rgba(255,255,255,0.06)" }}
              >
                {t.cancel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FinanceiroTab() {
  const t = useT();
  const [subTab, setSubTab] = useState<"active" | "canceled">("active");

  const { data: financial, isLoading: finLoading } = useQuery<{
    mrr: number;
    activeSubscribers: number;
    proCount: number;
    ultraCount: number;
  }>({
    queryKey: ["financial"],
    queryFn: () => apiFetch("/admin-panel/financial"),
    refetchInterval: 60_000,
  });

  const { data: subsData, isLoading: subsLoading } = useQuery<{
    subscriptions: Array<{
      id: string;
      customerEmail: string;
      customerName: string;
      plan: string;
      amount: number;
      currency: string;
      status: string;
      createdAt: number;
      cancelAt: number | null;
      currentPeriodEnd: number;
    }>;
    hasMore: boolean;
    error?: string;
  }>({
    queryKey: ["subscribers", subTab],
    queryFn: () => apiFetch(`/admin-panel/subscribers?status=${subTab}`),
  });

  const mrrFormatted = financial
    ? financial.mrr.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "—";

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h2 className="text-white font-bold text-base mb-1">{t.financial}</h2>
        <p className="text-white/40 text-xs">{t.financialSub}</p>
      </div>

      {/* MRR card */}
      <div className="rounded-2xl p-5 flex flex-col gap-2" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
        {finLoading ? (
          <div className="text-white/30 text-sm py-4 text-center">{t.loadingFinancial}</div>
        ) : (
          <>
            <span className="text-xs text-white/40 font-medium uppercase tracking-wider">{t.mrr}</span>
            <span className="text-4xl font-bold" style={{ color: "#4ade80" }}>€{mrrFormatted}</span>
            <span className="text-xs text-white/35">
              Pro: {financial?.proCount ?? 0} {t.subscribers.toLowerCase()} · Ultra: {financial?.ultraCount ?? 0} {t.subscribers.toLowerCase()} · Total {t.activeSubscribers.toLowerCase()}: {financial?.activeSubscribers ?? 0}
            </span>
          </>
        )}
      </div>

      {/* Subscribers section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-white font-semibold text-sm">{t.subscribers}</h3>
          <div className="flex gap-1">
            {(["active", "canceled"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSubTab(s)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{
                  background: subTab === s ? "rgba(74,222,128,0.15)" : "rgba(255,255,255,0.04)",
                  color: subTab === s ? "#4ade80" : "rgba(255,255,255,0.55)",
                }}
              >
                {s === "active" ? t.activeSubscribers : t.canceledSubscribers}
              </button>
            ))}
          </div>
        </div>

        {subsLoading && (
          <div className="text-white/30 text-sm py-8 text-center">{t.loadingSubscribers}</div>
        )}

        {subsData?.error && (
          <div className="text-yellow-400 text-xs py-4 text-center rounded-xl" style={{ background: "rgba(251,191,36,0.08)" }}>
            {subsData.error}
          </div>
        )}

        {!subsLoading && subsData && !subsData.error && (
          <div className="flex flex-col gap-2">
            {subsData.subscriptions.length === 0 && (
              <div className="text-white/20 text-xs text-center py-8">{t.noSubscribers}</div>
            )}
            {subsData.subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl p-4 flex flex-col gap-2"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-white/90 text-sm font-semibold truncate">{sub.customerEmail ?? "—"}</span>
                    <span className="text-white/40 text-xs truncate">{sub.customerName ?? "—"}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <PlanBadge plan={sub.plan} />
                    <span className="text-white/70 text-xs font-bold">€{sub.amount.toFixed(2)}<span className="text-white/30 font-normal">{t.perMonth}</span></span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-white/30">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: sub.status === "active" ? "#4ade80" : "#f87171" }} />
                    {sub.status}
                  </span>
                  <span>{t.created} {formatDate(sub.createdAt)}</span>
                  {sub.cancelAt && <span className="text-red-400">{t.cancels} {formatDate(sub.cancelAt)}</span>}
                  <span>{t.renews} {formatDate(sub.currentPeriodEnd)}</span>
                </div>
              </div>
            ))}
            {subsData.hasMore && (
              <p className="text-white/25 text-xs text-center py-2">{t.moreSubscribers}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const TABS: { id: Tab; labelKey: TKeys; icon: React.ReactNode }[] = [
  {
    id: "scan-lab",
    labelKey: "tabScanLab",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: "overview",
    labelKey: "tabOverview",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: "users",
    labelKey: "tabUsers",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: "bug-reports",
    labelKey: "tabBugReports",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
  {
    id: "career-recovery",
    labelKey: "tabCareerRecovery",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    ),
  },
  {
    id: "notifications",
    labelKey: "tabNotifications",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
      </svg>
    ),
  },
  {
    id: "community-reports",
    labelKey: "tabCommunity",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
  },
  {
    id: "referrals",
    labelKey: "tabReferrals",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    id: "sofifa",
    labelKey: "tabSofifa",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
  {
    id: "financeiro",
    labelKey: "tabFinancial",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
];

function LoginPage({ onLogin }: { onLogin: () => void }) {
  const t = useT();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin-panel/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret }),
      });
      const body = await res.json() as { token?: string; error?: string };
      if (!res.ok || !body.token) {
        setError(body.error ?? "Senha incorreta.");
        return;
      }
      setToken(body.token);
      onLogin();
    } catch {
      setError("Erro de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: "hsl(222 20% 8%)" }}>
      <div
        className="w-full max-w-sm rounded-3xl p-8 flex flex-col gap-6"
        style={{ background: "hsl(222 20% 12%)", border: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div className="flex flex-col gap-1">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center mb-2" style={{ background: "rgba(74,222,128,0.15)" }}>
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="text-white font-bold text-xl">{t.loginTitle}</h1>
          <p className="text-white/40 text-sm">{t.loginSub}</p>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-white/50 uppercase tracking-wider">{t.adminPassword}</label>
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="••••••••"
              autoFocus
              required
              className="w-full px-4 py-3 rounded-xl text-white text-sm focus:outline-none placeholder:text-white/20"
              style={{
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.12)",
              }}
            />
          </div>
          {error && (
            <div className="text-red-400 text-xs px-3 py-2 rounded-lg" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading || !secret}
            className="w-full py-3 rounded-xl text-sm font-bold transition-all duration-200"
            style={{
              background: loading || !secret ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #22c55e, #16a34a)",
              color: loading || !secret ? "rgba(255,255,255,0.2)" : "white",
              cursor: loading || !secret ? "not-allowed" : "pointer",
              boxShadow: loading || !secret ? "none" : "0 4px 16px rgba(34,197,94,0.3)",
            }}
          >
            {loading ? t.enteringBtn : t.enterBtn}
          </button>
        </form>
      </div>
    </div>
  );
}

function AdminApp() {
  const [authed, setAuthed] = useState(() => !!getToken());
  const [tab, setTab] = useState<Tab>("overview");
  const [lang, setLang] = useState<AdminLang>("pt");

  const handleLogout = () => {
    clearToken();
    setAuthed(false);
    queryClient.clear();
  };

  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <AdminAppContent
        authed={authed}
        tab={tab}
        lang={lang}
        setLang={setLang}
        setTab={setTab}
        onLogin={() => setAuthed(true)}
        onLogout={handleLogout}
      />
    </LangContext.Provider>
  );
}

function AdminAppContent({
  authed, tab, lang, setLang, setTab, onLogin, onLogout,
}: {
  authed: boolean;
  tab: Tab;
  lang: AdminLang;
  setLang: (l: AdminLang) => void;
  setTab: (t: Tab) => void;
  onLogin: () => void;
  onLogout: () => void;
}) {
  const t = useT();

  if (!authed) {
    return <LoginPage onLogin={onLogin} />;
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "hsl(222 20% 8%)" }}>
      {/* Header */}
      <header
        className="flex items-center justify-between px-6 py-4 flex-shrink-0"
        style={{ background: "hsl(222 22% 10%)", borderBottom: "1px solid rgba(255,255,255,0.07)" }}
      >
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ background: "rgba(74,222,128,0.15)" }}>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <div>
            <span className="text-white font-bold text-sm">Admin Panel</span>
            <span className="text-white/30 text-xs ml-2">FC Career Manager</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(["pt", "en"] as AdminLang[]).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className="px-2 py-1 rounded-lg text-xs font-bold transition-all"
              style={{
                background: lang === l ? "rgba(74,222,128,0.15)" : "rgba(255,255,255,0.04)",
                color: lang === l ? "#4ade80" : "rgba(255,255,255,0.4)",
                border: `1px solid ${lang === l ? "rgba(74,222,128,0.3)" : "rgba(255,255,255,0.08)"}`,
              }}
            >
              {l.toUpperCase()}
            </button>
          ))}
          <button
            onClick={onLogout}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-80 ml-1"
            style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            {t.logout}
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar */}
        <aside
          className="w-56 flex-shrink-0 flex flex-col gap-1 p-3 hidden md:flex"
          style={{ background: "hsl(222 22% 9%)", borderRight: "1px solid rgba(255,255,255,0.06)" }}
        >
          {TABS.map((tabItem) => {
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                onClick={() => setTab(tabItem.id)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left transition-all duration-150"
                style={{
                  background: active ? "rgba(74,222,128,0.12)" : "transparent",
                  color: active ? "#4ade80" : "rgba(255,255,255,0.45)",
                  border: active ? "1px solid rgba(74,222,128,0.2)" : "1px solid transparent",
                }}
              >
                {tabItem.icon}
                {t[tabItem.labelKey]}
              </button>
            );
          })}
        </aside>

        {/* Mobile tab bar */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex" style={{ background: "hsl(222 22% 10%)", borderTop: "1px solid rgba(255,255,255,0.07)" }}>
          {TABS.map((tabItem) => {
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                onClick={() => setTab(tabItem.id)}
                className="flex-1 flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition-colors"
                style={{ color: active ? "#4ade80" : "rgba(255,255,255,0.35)" }}
              >
                {tabItem.icon}
                <span className="text-[10px] leading-none">{t[tabItem.labelKey].split(" ")[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto p-6 pb-24 md:pb-6">
          {tab === "scan-lab" && <ScanLab />}
          {tab === "overview" && <OverviewTab />}
          {tab === "users" && <UsersTab />}
          {tab === "bug-reports" && <BugReportsTab />}
          {tab === "career-recovery" && <CareerRecoveryTab />}
          {tab === "notifications" && <NotificationsTab />}
          {tab === "referrals" && <ReferralsTab />}
          {tab === "community-reports" && <CommunityReportsTab />}
          {tab === "sofifa" && <SofifaTab />}
          {tab === "financeiro" && <FinanceiroTab />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AdminApp />
    </QueryClientProvider>
  );
}
