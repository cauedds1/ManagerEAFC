import React, { useState, useEffect, useMemo, useRef, memo } from "react";
import { createPortal } from "react-dom";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import { migratePositionOverride } from "@/lib/squadCache";
import type { PlayerOverride } from "@/types/playerStats";
import { setPlayerOverride, deletePlayerOverrideField, getAllPlayerOverrides, addMarketValueEntry, getPlayerStats, setPlayerStats, aggregatePlayerStats, defaultStats } from "@/lib/playerStatsStorage";
import { getMatches } from "@/lib/matchStorage";
import { syncSeasonFromDb } from "@/lib/dbSync";
import { getSeasons } from "@/lib/seasonStorage";
import { computePlayerTrophies, type PlayerTrophyEntry } from "@/lib/playerTrophies";
import { useLang } from "@/hooks/useLang";
import { PlayerHeatmap, averageHeatmap } from "./PlayerHeatmap";
import { useIsPes } from "@/hooks/useCareerGame";
import { PES_FIELDS, PES_GROUPS, PES_GROUP_LABEL, aggregatePes, formatPes, pesLabel } from "@/lib/pesStats";
import { useCurrency } from "@/hooks/useCurrency";
import { currencySymbol } from "@/lib/currency";
import { isCria, getCriaRecord } from "@/lib/criaStorage";
import { PLAYER_PROFILE, POSITION_DISPLAY, BASE as BASE_I18N } from "@/lib/i18n";
import { MatchDetailPage } from "./MatchDetailPage";
import { GoalBreakdownModal } from "./GoalBreakdownModal";
import type { GoalEntry } from "@/types/match";

// ── Flag emoji ────────────────────────────────────────────────────────────────
const NAT_CODE: Record<string, string> = {
  "Afghanistan":"AF","Albania":"AL","Algeria":"DZ","Angola":"AO","Argentina":"AR",
  "Armenia":"AM","Australia":"AU","Austria":"AT","Azerbaijan":"AZ","Bahrain":"BH",
  "Bangladesh":"BD","Belarus":"BY","Belgium":"BE","Bolivia":"BO","Bosnia":"BA",
  "Brazil":"BR","Bulgaria":"BG","Cameroon":"CM","Canada":"CA","Chile":"CL",
  "China":"CN","Colombia":"CO","Congo":"CD","Costa Rica":"CR","Croatia":"HR",
  "Cuba":"CU","Czech Republic":"CZ","Denmark":"DK","Dominican Republic":"DO",
  "Ecuador":"EC","Egypt":"EG","El Salvador":"SV","Ethiopia":"ET","Finland":"FI",
  "France":"FR","Gambia":"GM","Georgia":"GE","Germany":"DE","Ghana":"GH",
  "Greece":"GR","Guatemala":"GT","Guinea":"GN","Honduras":"HN","Hungary":"HU",
  "Iceland":"IS","India":"IN","Indonesia":"ID","Iran":"IR","Iraq":"IQ",
  "Ireland":"IE","Israel":"IL","Italy":"IT","Ivory Coast":"CI","Jamaica":"JM",
  "Japan":"JP","Jordan":"JO","Kazakhstan":"KZ","Kenya":"KE","Kuwait":"KW",
  "Lebanon":"LB","Liberia":"LR","Libya":"LY","Mali":"ML","Mexico":"MX",
  "Moldova":"MD","Montenegro":"ME","Morocco":"MA","Mozambique":"MZ",
  "Netherlands":"NL","New Zealand":"NZ","Nicaragua":"NI","Nigeria":"NG",
  "North Korea":"KP","North Macedonia":"MK","Norway":"NO","Oman":"OM",
  "Pakistan":"PK","Palestine":"PS","Panama":"PA","Paraguay":"PY","Peru":"PE",
  "Poland":"PL","Portugal":"PT","Qatar":"QA","Romania":"RO","Russia":"RU",
  "Saudi Arabia":"SA","Senegal":"SN","Serbia":"RS","Sierra Leone":"SL",
  "Slovakia":"SK","Slovenia":"SI","Somalia":"SO","South Africa":"ZA",
  "South Korea":"KR","Spain":"ES","Sudan":"SD","Sweden":"SE","Switzerland":"CH",
  "Syria":"SY","Tanzania":"TZ","Thailand":"TH","Togo":"TG",
  "Trinidad and Tobago":"TT","Tunisia":"TN","Turkey":"TR","Uganda":"UG",
  "Ukraine":"UA","United Arab Emirates":"AE","United States":"US","Uruguay":"UY",
  "Uzbekistan":"UZ","Venezuela":"VE","Vietnam":"VN","Zambia":"ZM","Zimbabwe":"ZW",
};

const FLAG_CDN_SPECIAL: Record<string, string> = {
  "England":        "gb-eng",
  "Scotland":       "gb-sct",
  "Wales":          "gb-wls",
  "Northern Ireland":"gb",
  "Kosovo":         "xk",
};

function getFlagCode(nat: string): string | null {
  if (!nat) return null;
  if (FLAG_CDN_SPECIAL[nat]) return FLAG_CDN_SPECIAL[nat];
  const code = NAT_CODE[nat];
  return code ? code.toLowerCase() : null;
}

function overallColor(ov: number): { bg: string; color: string } {
  if (ov >= 85) return { bg: "rgba(52,211,153,0.18)", color: "#34d399" };
  if (ov >= 75) return { bg: "rgba(251,191,36,0.18)", color: "#fbbf24" };
  if (ov >= 65) return { bg: "rgba(249,115,22,0.15)", color: "#fb923c" };
  return { bg: "rgba(148,163,184,0.12)", color: "#94a3b8" };
}

export function FlagImg({ nat, size = 20 }: { nat: string; size?: number }) {
  const [broken, setBroken] = React.useState(false);
  const code = getFlagCode(nat);
  if (!code || broken) {
    // Fallback: two-letter country code badge
    const letters = (NAT_CODE[nat] ?? FLAG_CDN_SPECIAL[nat]?.toUpperCase() ?? nat.slice(0, 2)).toUpperCase();
    return (
      <span
        title={nat}
        className="inline-flex items-center justify-center rounded-[2px] font-bold"
        style={{
          width: size,
          height: Math.round(size * 0.75),
          fontSize: size * 0.38,
          background: "rgba(255,255,255,0.12)",
          color: "rgba(255,255,255,0.6)",
          verticalAlign: "middle",
          letterSpacing: "-0.5px",
        }}
      >
        {letters.slice(0, 2)}
      </span>
    );
  }
  return (
    <img
      src={`https://flagcdn.com/w${size}/${code}.png`}
      srcSet={`https://flagcdn.com/w${size * 2}/${code}.png 2x`}
      width={size}
      height={Math.round(size * 0.75)}
      alt={nat}
      title={nat}
      className="inline-block rounded-[2px] object-cover"
      style={{ verticalAlign: "middle" }}
      onError={() => setBroken(true)}
    />
  );
}

// ── OvrSparkline — full-bleed overall chart ───────────────────────────────────
function OvrSparkline({ data }: { data: Array<{ value: number; date: number }> }) {
  const gradIdRef = useRef(`ovr${Math.floor(Math.random() * 1e6)}`);
  const id = gradIdRef.current;

  if (data.length < 2) return null;

  const W = 320; const H = 104;
  const PT = 26; const PB = 6; const PL = 4; const PR = 4;
  const iW = W - PL - PR; const iH = H - PT - PB;

  const vals = data.map(d => d.value);
  const mn = Math.min(...vals); const mx = Math.max(...vals);
  const sp = mx - mn; const pad = sp < 3 ? 3 : sp * 0.32;
  const lo = mn - pad; const hi = mx + pad; const rng = hi - lo;

  const toX = (i: number) => PL + (i / (data.length - 1)) * iW;
  const toY = (v: number) => PT + ((hi - v) / rng) * iH;
  const pts = data.map((d, i) => ({ x: toX(i), y: toY(d.value), v: d.value, date: d.date }));

  let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1]; const c = pts[i];
    const cx = (p.x + c.x) / 2;
    line += ` C ${cx.toFixed(1)} ${p.y.toFixed(1)}, ${cx.toFixed(1)} ${c.y.toFixed(1)}, ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
  }
  const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`;

  // show at most ~14 labels evenly distributed
  const step = data.length <= 14 ? 1 : Math.ceil(data.length / 14);
  const showLabel = (i: number) => i === 0 || i === pts.length - 1 || i % step === 0;

  const fmtDate = (ts: number) =>
    new Date(ts).toLocaleDateString(undefined, { month: "short", year: "2-digit" });

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }}>
        <defs>
          <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%"  stopColor="var(--club-primary,#8b5cf6)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--club-primary,#8b5cf6)" stopOpacity="0.01" />
          </linearGradient>
          <filter id={`${id}g`} x="-20%" y="-60%" width="140%" height="220%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        {/* grid lines */}
        {[0.3, 0.6].map((t, i) => (
          <line key={i} x1={PL} y1={PT + t * iH} x2={W - PR} y2={PT + t * iH}
            stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
        ))}
        {/* area fill */}
        <path d={area} fill={`url(#${id}a)`} />
        {/* glow line */}
        <path d={line} stroke="var(--club-primary,#8b5cf6)" strokeWidth="5" fill="none"
          strokeLinecap="round" opacity="0.22" filter={`url(#${id}g)`} />
        {/* main line */}
        <path d={line} stroke="var(--club-primary,#8b5cf6)" strokeWidth="2.2" fill="none"
          strokeLinecap="round" strokeLinejoin="round" />
        {/* dots + labels */}
        {pts.map((p, i) => {
          const isLast = i === pts.length - 1;
          const isFirst = i === 0;
          const anchor = isFirst ? "start" : isLast ? "end" : "middle";
          return (
            <g key={i}>
              {isLast && <>
                <circle cx={p.x} cy={p.y} r={14} fill="var(--club-primary,#8b5cf6)" opacity="0.08" />
                <circle cx={p.x} cy={p.y} r={8}  fill="var(--club-primary,#8b5cf6)" opacity="0.14" />
              </>}
              <circle cx={p.x} cy={p.y}
                r={isLast ? 4.5 : 2.5}
                fill={isLast ? "#fff" : "rgba(9,9,18,0.9)"}
                stroke="var(--club-primary,#8b5cf6)"
                strokeWidth={isLast ? 2.5 : 1.5}
              />
              {showLabel(i) && (
                <text x={p.x} y={p.y - (isLast ? 15 : 9)} textAnchor={anchor}
                  fontSize={isLast ? "11.5" : "9"} fontWeight={isLast ? "900" : "700"}
                  fill={isLast ? "#fff" : "var(--club-primary,#8b5cf6)"}
                  fontFamily="system-ui,monospace"
                  opacity={isLast ? 1 : 0.8}
                >{p.v}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between px-3 pb-2.5" style={{ marginTop: -2 }}>
        <span className="text-[9px] text-white/20">{fmtDate(data[0].date)}</span>
        <span className="text-[9px] text-white/20">{fmtDate(data[data.length - 1].date)}</span>
      </div>
    </div>
  );
}

// ── Sparkline ─────────────────────────────────────────────────────────────────
function Sparkline({ data, color = "#34d399", showValues = false }: {
  data: Array<{ value: number; date: number }>;
  color?: string;
  showValues?: boolean;
}) {
  const gradIdRef = useRef(`sg${Math.floor(Math.random() * 1e6)}`);
  const gradId = gradIdRef.current;

  if (data.length < 2) return null;

  const W = 280;
  const H = showValues ? 80 : 56;
  const PAD_T = showValues ? 22 : 10;
  const PAD_B = 6;
  const PAD_L = 6;
  const PAD_R = 6;
  const iW = W - PAD_L - PAD_R;
  const iH = H - PAD_T - PAD_B;

  const values = data.map(d => d.value);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const span = dataMax - dataMin;
  const pad = span < 3 ? 2.5 : span * 0.28;
  const lo = dataMin - pad;
  const hi = dataMax + pad;
  const rng = hi - lo;

  const toX = (i: number) => PAD_L + (i / (data.length - 1)) * iW;
  const toY = (v: number) => PAD_T + ((hi - v) / rng) * iH;
  const pts = data.map((d, i) => ({ x: toX(i), y: toY(d.value), v: d.value }));

  let pathD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpX = (prev.x + curr.x) / 2;
    pathD += ` C ${cpX.toFixed(1)} ${prev.y.toFixed(1)}, ${cpX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path d={pathD} stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => {
        const isLast = i === pts.length - 1;
        return (
          <g key={i}>
            {isLast && <circle cx={p.x} cy={p.y} r="8" fill={color} opacity="0.15" />}
            <circle
              cx={p.x} cy={p.y}
              r={isLast ? 4 : 2.5}
              fill={isLast ? "#fff" : "rgba(10,10,20,0.85)"}
              stroke={color}
              strokeWidth={isLast ? 2.5 : 1.5}
            />
            {showValues && (
              <text
                x={p.x}
                y={p.y - (isLast ? 12 : 8)}
                textAnchor={i === 0 ? "start" : isLast ? "end" : "middle"}
                fontSize="9.5"
                fontWeight="700"
                fill={isLast ? "#ffffff" : color}
                fontFamily="system-ui, monospace"
              >
                {p.v}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ── Monthly bar chart ─────────────────────────────────────────────────────────
const MONTH_LABELS: Record<string, string[]> = {
  pt: ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"],
  en: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],
  de: ["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"],
  es: ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"],
};

function MonthlyBarChart({ data }: { data: Array<{ month: number; avg: number; count: number }> }) {
  const [lang] = useLang();
  const labels = MONTH_LABELS[lang] ?? MONTH_LABELS.pt;
  const maxAvg = Math.max(...data.map(d => d.avg), 0.1);
  const H = 52;
  return (
    <div className="flex items-end gap-1" style={{ height: H + 36 }}>
      {data.map((d, i) => {
        const hasData = d.count > 0;
        const barH = hasData ? Math.max(4, (d.avg / maxAvg) * H) : 3;
        const color = !hasData ? "rgba(255,255,255,0.07)"
          : d.avg >= 8 ? "#34d399"
          : d.avg >= 7 ? "#a3e635"
          : d.avg >= 6 ? "#fbbf24"
          : "#f87171";
        return (
          <div key={i} className="flex flex-col items-center flex-1 gap-0.5">
            <span className="text-[9px] font-semibold" style={{ color: hasData ? color : "transparent" }}>
              {hasData ? d.avg.toFixed(1) : "·"}
            </span>
            <div
              className="w-full rounded-t"
              style={{ height: barH, background: color, opacity: hasData ? 0.8 : 1 }}
            />
            <span className="text-[9px]" style={{ color: hasData ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.15)" }}>
              {labels[i]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Position badge colors ─────────────────────────────────────────────────────
const POS_STYLE: Record<string, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)",  color: "#f87171" },
};

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

// ── Types ─────────────────────────────────────────────────────────────────────
type ProfileTab = "details" | "season" | "matches" | "career";
type MatchItem = ReturnType<typeof getMatches>[number];

interface PlayerProfileModalProps {
  player: SquadPlayer;
  careerId: string;
  seasonId?: string;
  override?: PlayerOverride;
  onClose: () => void;
  onUpdated: () => void;
  // Optional props to enable match detail navigation
  allPlayers?: SquadPlayer[];
  clubName?: string;
  clubLogoUrl?: string | null;
  competitions?: string[];
  isReadOnly?: boolean;
  onMatchUpdated?: (match: MatchItem) => void;
}

// ── Main component ────────────────────────────────────────────────────────────
export const PlayerProfileModal = memo(function PlayerProfileModal({
  player,
  careerId,
  seasonId,
  override,
  onClose,
  onUpdated,
  allPlayers,
  clubName,
  clubLogoUrl,
  competitions,
  isReadOnly,
  onMatchUpdated,
}: PlayerProfileModalProps) {
  const [lang] = useLang();
  const t = PLAYER_PROFILE[lang];
  const currency = useCurrency();

  const [tab, setTab] = useState<ProfileTab>("details");
  const [allSeasons, setAllSeasons] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState(seasonId ?? "");
  const syncedRef = useRef(new Set<string>(seasonId ? [seasonId] : []));
  const [isSyncing, setIsSyncing] = useState(false);
  const [seasonMatches, setSeasonMatches] = useState<MatchItem[]>([]);
  const [syncVersion, setSyncVersion] = useState(0);
  const [selectedMatchDetail, setSelectedMatchDetail] = useState<MatchItem | null>(null);

  const [showGoalBreakdown, setShowGoalBreakdown] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editFoot, setEditFoot] = useState(override?.preferredFoot ?? "");
  const [editContractStart, setEditContractStart] = useState(override?.contractStart ?? "");
  const [editContractEnd, setEditContractEnd] = useState(override?.contractEnd ?? "");
  const [editMv, setEditMv] = useState(override?.marketValue != null ? String(override.marketValue) : "");
  const editMvDateRef = useRef(new Date().toISOString().slice(0, 10));
  const [editNationality, setEditNationality] = useState(override?.nationality ?? "");
  const [editHeight, setEditHeight] = useState(override?.height ?? "");
  const [editWeight, setEditWeight] = useState(override?.weight ?? "");
  const [natSearch, setNatSearch] = useState("");
  const [natOpen, setNatOpen] = useState(false);

  const [careerData, setCareerData] = useState<Array<{
    seasonId: string;
    label: string;
    goals: number;
    assists: number;
    matches: number;
    minutes: number;
    avgRating: number;
    motm: number;
  }>>([]);
  const [careerLoaded, setCareerLoaded] = useState(false);
  const [playerTrophies, setPlayerTrophies] = useState<PlayerTrophyEntry[]>([]);

  type SofifaData = { sofifaId: number; overall: number; potential: number; preferredFoot: string; nationality: string; heightCm: number | null; weightKg: number | null; valueEur: number | null; positions: string; sofifaUrl: string };
  const [sofifaData, setSofifaData] = useState<SofifaData | null>(null);
  const [sofifaLoading, setSofifaLoading] = useState(false);
  const sofifaFetchedRef = useRef(false);

  const displayName  = override?.nameOverride ?? player.name;
  const isCriaPlayer = useMemo(() => isCria(careerId, player.id), [careerId, player.id]);
  const criaRecord = useMemo(() => getCriaRecord(careerId, player.id), [careerId, player.id]);
  const displayOvr   = override?.overall;
  const displayPos   = (migratePositionOverride(override?.positionOverride) ?? player.positionPtBr) as PositionPtBr;
  const displayPhoto = override?.photoOverride ?? player.photo;
  const posStyle     = POS_STYLE[displayPos] ?? POS_STYLE.MID;

  // Reset cached career data when the modal switches to a different player
  // or career so the dropdown filter and career table refetch correctly.
  useEffect(() => {
    setCareerLoaded(false);
    setCareerData([]);
    setAllSeasons([]);
    setPlayerTrophies([]);
    sofifaFetchedRef.current = false;
    setSofifaData(null);
    setSofifaLoading(false);
  }, [careerId, player.id]);

  // Fetch SoFIFA data on first open and auto-populate base OVR/potential
  useEffect(() => {
    if (sofifaFetchedRef.current || player.id <= 0) return;
    sofifaFetchedRef.current = true;
    const CACHE_KEY = `sofifa_cache_${player.id}`;
    const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const { data, ts } = JSON.parse(raw) as { data: SofifaData; ts: number };
        if (Date.now() - ts < CACHE_TTL) {
          setSofifaData(data);
          return;
        }
      }
    } catch { /* ignore */ }
    setSofifaLoading(true);
    const playerName  = encodeURIComponent(player.name);
    const clubEncoded = encodeURIComponent(clubName ?? "");
    const ovrParam    = override?.overall ? `&ovr=${override.overall}` : "";
    const posParam    = player.positionPtBr ? `&pos=${encodeURIComponent(player.positionPtBr)}` : "";
    fetch(`/api/sofifa/player/${player.id}?name=${playerName}&club=${clubEncoded}${ovrParam}${posParam}`)
      .then((r) => r.ok ? r.json() as Promise<SofifaData> : null)
      .then((data) => {
        if (data) {
          setSofifaData(data);
          try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data, ts: Date.now() })); } catch { /* ignore */ }
        }
      })
      .catch(() => { /* silently skip */ })
      .finally(() => setSofifaLoading(false));
  }, [player.id, player.name]);

  // Eagerly load career-wide season stats on mount so the season dropdown can
  // be filtered to only seasons where this player actually played for the club.
  // For seasons whose stats are not yet in session storage we sync them once
  // (the same logic the Career tab used to do lazily) and reuse the result.
  // Auto-populate fields whenever sofifaData arrives — covers both cache hit and network paths
  useEffect(() => {
    if (!sofifaData) return;
    const cur = getAllPlayerOverrides(careerId)[player.id];
    const patch: Partial<Omit<PlayerOverride, "playerId">> = {};
    if (cur?.baseOvr == null)   patch.baseOvr     = sofifaData.overall;
    if (cur?.potential == null) patch.potential   = sofifaData.potential;
    if (cur?.overall == null)   patch.overall     = sofifaData.overall;
    if (cur?.sofifaId == null)  patch.sofifaId    = sofifaData.sofifaId;
    if (!cur?.nationality && sofifaData.nationality) patch.nationality = sofifaData.nationality;
    if (!cur?.height && sofifaData.heightCm)         patch.height     = `${sofifaData.heightCm} cm`;
    if (!cur?.weight && sofifaData.weightKg)         patch.weight     = `${sofifaData.weightKg} kg`;
    if (!cur?.preferredFoot && (sofifaData.preferredFoot === "right" || sofifaData.preferredFoot === "left" || sofifaData.preferredFoot === "both"))
      patch.preferredFoot = sofifaData.preferredFoot as "right" | "left" | "both";
    if (!cur?.marketValue && sofifaData.valueEur && sofifaData.valueEur > 0)
      patch.marketValue = sofifaData.valueEur;
    if (Object.keys(patch).length > 0) {
      setPlayerOverride(careerId, player.id, patch);
      onUpdated?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sofifaData]);

  useEffect(() => {
    if (careerLoaded) return;
    let cancelled = false;
    getSeasons(careerId).then(async seasons => {
      if (cancelled) return;
      const rows = await Promise.all(seasons.map(async s => {
        let st = getPlayerStats(s.id, player.id);
        let motm: number;
        if (st.motmCount !== undefined) {
          motm = st.motmCount;
        } else {
          // motmCount not persisted — sync this season from DB so we can
          // derive both player stats and MOTM accurately.
          try { await syncSeasonFromDb(s.id); } catch { /* best-effort */ }
          st = getPlayerStats(s.id, player.id);
          const derived = getMatches(s.id).filter(m => m.motmPlayerId === player.id).length;
          if (derived > 0) {
            setPlayerStats(s.id, player.id, { ...st, motmCount: derived }, false);
          }
          motm = derived;
        }
        const ratings = st.recentRatings ?? [];
        const avgRating = ratings.length
          ? ratings.reduce((a: number, b: number) => a + b, 0) / ratings.length
          : 0;
        return {
          seasonId: s.id,
          label: s.label,
          goals: st.goals,
          assists: st.assists,
          matches: st.matchesAsStarter + st.matchesAsSubstitute,
          minutes: st.totalMinutes,
          avgRating,
          motm,
        };
      }));
      if (cancelled) return;
      const playedRows = rows
        .filter(r => r.matches > 0)
        .sort((a, b) => b.label.localeCompare(a.label));
      const allSeasonsList = seasons.map(s => ({ id: s.id, label: s.label }));
      setCareerData(playedRows);
      setAllSeasons(playedRows.map(r => ({ id: r.seasonId, label: r.label })));
      setPlayerTrophies(computePlayerTrophies(player.id, careerId, allSeasonsList));
      setCareerLoaded(true);
      // If the initially-selected season is one the player never played for
      // this club, fall back to the most recent played season so the user
      // does not see an empty "Sem dados" view by default. `playedRows`
      // preserves the order of `seasons`, which the server returns sorted by
      // `createdAt` ASC (see GET /careers/:id/seasons), so the tail is the
      // most recently created season the player has matches in.
      if (playedRows.length > 0 && !playedRows.some(r => r.seasonId === selectedSeasonId)) {
        setSelectedSeasonId(playedRows[playedRows.length - 1].seasonId);
      }
    });
    return () => { cancelled = true; };
  // selectedSeasonId is read for the auto-select fallback but we deliberately
  // don't re-run when it changes — this effect should only fire once per
  // (career, player).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerLoaded, careerId, player.id]);

  useEffect(() => {
    if (tab !== "season" && tab !== "matches") return;
    if (!selectedSeasonId) {
      setSeasonMatches([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      // Sync from DB every time a season is first visited in this session.
      // syncedRef is only updated after a successful sync so a failed fetch
      // does not permanently suppress future sync attempts.
      if (!syncedRef.current.has(selectedSeasonId)) {
        setIsSyncing(true);
        try {
          await syncSeasonFromDb(selectedSeasonId);
          syncedRef.current.add(selectedSeasonId);
          // Bump version so seasonStatsData useMemo re-reads from session storage.
          if (!cancelled) setSyncVersion(v => v + 1);
        } catch { /* leave syncedRef unset → retries on next visit */ }
      }
      if (!cancelled) {
        setIsSyncing(false);
        setSeasonMatches(getMatches(selectedSeasonId));
      }
    };
    load();
    return () => { cancelled = true; };
  }, [selectedSeasonId, tab]);

  const allSeasonsPlayerMatches = useMemo<MatchItem[]>(() => {
    if (!careerLoaded || allSeasons.length === 0) return [];
    const all: MatchItem[] = [];
    for (const s of allSeasons) {
      for (const m of getMatches(s.id)) {
        const starters = (m.starterIds ?? []).filter((id) => id !== 0);
        if (starters.includes(player.id) || (m.subIds ?? []).includes(player.id)) {
          all.push(m);
        }
      }
    }
    return all.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  }, [careerLoaded, allSeasons, player.id]);

  const playerMatches = useMemo<MatchItem[]>(() => {
    if (selectedSeasonId === "") return allSeasonsPlayerMatches;
    return seasonMatches
      .filter(m => (m.starterIds ?? []).filter(id => id !== 0).includes(player.id) || (m.subIds ?? []).includes(player.id))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  }, [selectedSeasonId, seasonMatches, player.id, allSeasonsPlayerMatches]);

  // PES mode shows only what PES records; these are its season totals.
  const isPes = useIsPes();
  const pesTotals = useMemo(
    () => (isPes ? aggregatePes(playerMatches.map((m) => m.playerStats?.[player.id])) : {}),
    [isPes, playerMatches, player.id],
  );

  // The season's heat map: the average of every match in the selected season
  // that carries one for this player.
  const seasonHeatmap = useMemo(
    () => averageHeatmap(playerMatches.map((m) => m.playerStats?.[player.id]?.heatmap)),
    [playerMatches, player.id],
  );

  const monthlyData = useMemo(() => {
    // Fixed 12 slots indexed 0–11 (Jan–Dec)
    const slots = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, sum: 0, count: 0 }));
    for (const m of playerMatches) {
      const ps = m.playerStats?.[player.id];
      const rating = ps?.rating ?? 0;
      if (rating > 0 && m.date && m.date.length >= 7) {
        const monthIdx = parseInt(m.date.slice(5, 7), 10) - 1; // 0-based
        if (monthIdx >= 0 && monthIdx < 12) {
          slots[monthIdx].sum += rating;
          slots[monthIdx].count++;
        }
      }
    }
    return slots.map(({ month, sum, count }) => ({
      month,
      avg: count > 0 ? sum / count : 0,
      count,
    }));
  }, [playerMatches, player.id]);

  const seasonStatsData = useMemo(() => {
    if (selectedSeasonId === "") {
      if (!careerLoaded || allSeasons.length === 0) return defaultStats(player.id);
      const agg = aggregatePlayerStats(allSeasons.map(s => s.id));
      return agg[player.id] ?? defaultStats(player.id);
    }
    return getPlayerStats(selectedSeasonId, player.id);
  // syncVersion ensures a re-read after syncSeasonFromDb populates session storage.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSeasonId, player.id, syncVersion, careerLoaded, allSeasons]);

  const motmInSeason = useMemo(() => {
    if (selectedSeasonId === "") return careerData.reduce((sum, r) => sum + r.motm, 0);
    return seasonMatches.filter(m => m.motmPlayerId === player.id).length;
  }, [selectedSeasonId, seasonMatches, player.id, careerData]);

  const matchAggregates = useMemo(() => {
    let goals = 0, penGoals = 0, hatTricks = 0;
    let assists = 0;
    let passes = 0, passAccSum = 0, passAccWeightCount = 0;
    let keyPasses = 0, dribs = 0;
    let ballRec = 0, ballLoss = 0;
    let yellows = 0, reds = 0, ownGoals = 0, missedPen = 0;
    const allGoalEntries: GoalEntry[] = [];
    for (const m of playerMatches) {
      const ps = m.playerStats?.[player.id];
      if (!ps) continue;
      const goalEntries = ps.goals ?? [];
      const mg = goalEntries.length;
      allGoalEntries.push(...goalEntries);
      goals += mg;
      penGoals += goalEntries.filter((g: { goalType?: string }) => g.goalType === "penalti").length;
      if (mg >= 3) hatTricks++;
      const ma = Object.values(m.playerStats ?? {}).reduce(
        (acc, pms) => acc + (pms.goals ?? []).filter((g: { assistPlayerId?: number }) => g.assistPlayerId === player.id).length, 0
      );
      assists += ma;
      if (ps.passes != null) {
        passes += ps.passes;
        if (ps.passAccuracy != null) {
          passAccSum += ps.passAccuracy * ps.passes;
          passAccWeightCount += ps.passes;
        }
      }
      if (ps.keyPasses != null) keyPasses += ps.keyPasses;
      if (ps.dribblesCompleted != null) dribs += ps.dribblesCompleted;
      if (ps.ballRecoveries != null) ballRec += ps.ballRecoveries;
      if (ps.ballLosses != null) ballLoss += ps.ballLosses;
      if (ps.yellowCard) yellows++;
      if (ps.yellowCard2) yellows++;
      if (ps.redCard) reds++;
      if (ps.ownGoal) ownGoals++;
      if (ps.missedPenalty) missedPen++;
    }
    const totalMin = seasonStatsData.totalMinutes;
    const totalGames = playerMatches.length;
    const avgPass = passAccWeightCount > 0 ? passAccSum / passAccWeightCount : null;
    const goalsPerGame = totalGames > 0 ? (goals / totalGames).toFixed(2) : "—";
    const assistsPerGame = totalGames > 0 ? (assists / totalGames).toFixed(2) : "—";
    const minPerGoal = goals > 0 ? Math.round(totalMin / goals) : null;
    const minPerAssist = assists > 0 ? Math.round(totalMin / assists) : null;
    return { goals, penGoals, hatTricks, assists, passes, avgPass, keyPasses, dribs,
             ballRec, ballLoss, yellows, reds, ownGoals, missedPen,
             goalsPerGame, assistsPerGame, minPerGoal, minPerAssist,
             allGoalEntries };
  }, [playerMatches, player.id, seasonStatsData.totalMinutes]);

  const saveEdit = () => {
    setPlayerOverride(careerId, player.id, {
      ...(editFoot ? { preferredFoot: editFoot as "right" | "left" | "both" } : {}),
      contractStart: editContractStart.trim() || undefined,
      contractEnd: editContractEnd.trim() || undefined,
      nationality: editNationality.trim() || undefined,
      height: editHeight.trim() || undefined,
      weight: editWeight.trim() || undefined,
    });
    if (!editFoot) deletePlayerOverrideField(careerId, player.id, "preferredFoot");
    const mvNum = parseFloat(editMv.replace(/[^0-9.]/g, ""));
    const currentMv = override?.marketValue ?? 0;
    if (!isNaN(mvNum) && mvNum > 0 && mvNum !== currentMv) {
      addMarketValueEntry(
        careerId,
        player.id,
        mvNum,
        new Date(editMvDateRef.current + "T12:00:00").getTime(),
      );
    }
    setNatOpen(false);
    setNatSearch("");
    setEditMode(false);
    onUpdated();
  };

  const ALL_NATIONS = [
    ...Object.keys(NAT_CODE),
    ...Object.keys(FLAG_CDN_SPECIAL),
  ].sort((a, b) => a.localeCompare(b));

  const filteredNations = natSearch.trim()
    ? ALL_NATIONS.filter(n => n.toLowerCase().includes(natSearch.toLowerCase()))
    : ALL_NATIONS;

  const TABS: { key: ProfileTab; label: string }[] = [
    { key: "details", label: t.tabDetails },
    { key: "season",  label: t.tabSeason  },
    { key: "matches", label: t.tabMatches },
    { key: "career",  label: t.tabCareer  },
  ];

  const seasonSelector = allSeasons.length > 0 && (
    <select
      value={selectedSeasonId}
      onChange={e => setSelectedSeasonId(e.target.value)}
      className="px-3 py-1.5 rounded-xl text-white/80 text-xs font-semibold focus:outline-none"
      style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
    >
      <option value="">—</option>
      {allSeasons.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );

  const bioItems: { label: string; value: React.ReactNode }[] = [
    { label: t.nationality,   value: override?.nationality
        ? <span className="flex items-center gap-1.5"><FlagImg nat={override.nationality} size={16} />{override.nationality}</span>
        : "—" },
    { label: t.age,           value: player.age > 0 ? `${player.age} ${lang === "pt" ? "anos" : "y.o."}` : "—" },
    { label: t.position,      value: displayPos || "—" },
    { label: t.height,        value: override?.height || "—" },
    { label: t.weight,        value: override?.weight || "—" },
    { label: t.preferredFoot, value: override?.preferredFoot
      ? (override.preferredFoot === "right" ? t.footRight : override.preferredFoot === "left" ? t.footLeft : t.footBoth)
      : "—" },
    { label: t.salary,        value: override?.salary && override.salary > 0 ? `${currencySymbol(currency)}${fmt(override.salary)}/sem` : "—" },
    { label: t.marketValue,   value: override?.marketValue && override.marketValue > 0 ? `${currencySymbol(currency)}${fmt(override.marketValue)}` : "—" },
    { label: t.shirtNumber,   value: override?.shirtNumber != null ? `#${override.shirtNumber}` : (player as { number?: number }).number != null ? `#${(player as { number?: number }).number}` : "—" },
  ];

  return (
    <>
    <div
      className="fixed inset-0 z-[60] overflow-y-auto"
      style={{ backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", background: "rgba(0,0,0,0.72)" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex min-h-full items-start justify-center p-4 py-6" style={{ paddingTop: "max(24px, env(safe-area-inset-top))" }}>
        <div
          className="w-full flex flex-col rounded-2xl animate-slide-up overflow-hidden"
          style={{
            maxWidth: 660,
            background: "var(--app-bg-lighter, #141024)",
            border: "1px solid var(--surface-border)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.75)",
          }}
          onClick={e => e.stopPropagation()}
        >
          {/* ── Header ── */}
          <div
            className="flex items-start justify-between px-6 pt-5 pb-4 flex-shrink-0 gap-4"
            style={{ borderBottom: "1px solid var(--surface-border)" }}
          >
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <div
                className="w-16 h-16 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center"
                style={{ background: "rgba(var(--club-primary-rgb),0.08)" }}
              >
                {displayPhoto ? (
                  <img
                    src={displayPhoto}
                    alt={displayName}
                    className="w-16 h-16 object-cover"
                    onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
                  />
                ) : (
                  <svg viewBox="0 0 40 40" className="w-8 h-8 text-white/15" fill="currentColor">
                    <circle cx="20" cy="14" r="7" />
                    <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
                  </svg>
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-white text-lg font-black leading-tight truncate flex items-center gap-1.5">
                  <span className="truncate">{displayName}</span>
                  {isCriaPlayer && (
                    <span
                      title={criaRecord?.promotedSeasonLabel
                        ? BASE_I18N[lang].criaBadgeTooltip.replace("{season}", criaRecord.promotedSeasonLabel)
                        : BASE_I18N[lang].criaBadge}
                      aria-label={BASE_I18N[lang].criaBadge}
                      className="text-base leading-none"
                      style={{ color: "#86efac" }}
                    >🌱</span>
                  )}
                </h2>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span
                    className="text-xs font-bold px-2.5 py-0.5 rounded-lg"
                    style={{ background: posStyle.bg, color: posStyle.color }}
                  >
                    {POSITION_DISPLAY[lang][displayPos] ?? displayPos}
                  </span>
                  {displayOvr != null && (
                    <span
                      className="text-xs font-black px-2.5 py-0.5 rounded-lg"
                      style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)" }}
                    >
                      {displayOvr} OVR
                    </span>
                  )}
                  {override?.nationality && (
                    <FlagImg nat={override.nationality} size={20} />
                  )}
                  {override?.shirtNumber != null && (
                    <span className="text-xs text-white/30 font-mono">#{override.shirtNumber}</span>
                  )}
                  {playerTrophies.length > 0 && (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg"
                      style={{ background: "rgba(251,191,36,0.15)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.25)" }}
                      title={`${playerTrophies.length} título${playerTrophies.length > 1 ? "s" : ""} pelo clube`}
                    >
                      🏆 {playerTrophies.length}x
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 flex-shrink-0 rounded-xl flex items-center justify-center text-white/40 hover:text-white/80 hover:bg-white/10 transition-all"
              style={{ border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* ── Tabs ── */}
          <div className="flex gap-1 px-6 pt-4 pb-0 flex-shrink-0">
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className="flex-1 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap"
                style={tab === key
                  ? { background: "var(--club-gradient)", color: "#fff", boxShadow: "0 2px 12px rgba(var(--club-primary-rgb),0.3)" }
                  : { background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.35)", border: "1px solid rgba(255,255,255,0.07)" }
                }
              >
                {label}
              </button>
            ))}
          </div>

          {/* ── Scrollable body ── */}
          <div
            className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4"
            style={{ maxHeight: "66vh" }}
          >

            {/* ════ DETALHES ════ */}
            {tab === "details" && (
              <>
                {/* ── OVR Base / Atual / Potencial ── */}
                {player.id > 0 && (sofifaLoading || override?.baseOvr != null || override?.potential != null) && (
                  <div className="rounded-xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    {sofifaLoading && override?.baseOvr == null ? (
                      <div className="px-3 py-3 flex items-center gap-2">
                        <span className="text-white/30 text-[10px] font-bold uppercase tracking-widest shrink-0">EA FC 26</span>
                        <span className="text-white/25 text-xs">
                          {lang === "pt" ? "Buscando dados..." : lang === "de" ? "Daten werden geladen..." : lang === "es" ? "Buscando datos..." : "Loading data..."}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3">
                          {([
                            { label: t.ovrBase,      value: override?.baseOvr,   type: "base" as const },
                            { label: t.ovrAtual,     value: override?.overall,   type: "atual" as const },
                            { label: t.ovrPotencial, value: override?.potential, type: "pot" as const },
                          ]).map(({ label, value, type }, i) => {
                            const delta = type === "atual" && override?.baseOvr != null && value != null ? value - override.baseOvr : null;
                            const chipStyle = value != null
                              ? type === "pot" ? { background: "rgba(96,165,250,0.12)", color: "#60a5fa" } : overallColor(value)
                              : {};
                            return (
                              <div key={label} className="flex flex-col items-center gap-1.5 py-3 px-2" style={i < 2 ? { borderRight: "1px solid rgba(255,255,255,0.06)" } : {}}>
                                {value != null ? (
                                  <div className="flex items-center gap-1">
                                    <span className="text-base font-black tabular-nums leading-none px-2 py-0.5 rounded-lg" style={chipStyle}>{value}</span>
                                    {delta != null && delta !== 0 && (
                                      <span className="text-[10px] font-bold" style={{ color: delta > 0 ? "#34d399" : "#f87171" }}>
                                        {delta > 0 ? `+${delta}` : delta}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-white/20 text-base font-black leading-none">—</span>
                                )}
                                <span className="text-white/30 text-[10px] font-semibold uppercase tracking-wide text-center leading-tight break-words w-full">{label}</span>
                              </div>
                            );
                          })}
                        </div>
                        {sofifaData && (
                          <div className="px-3 py-2 flex items-center gap-3 flex-wrap" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                            <span className="text-white/20 text-[10px] font-bold uppercase tracking-widest shrink-0">EA FC 26</span>
                            {sofifaData.preferredFoot && (
                              <span className="text-[10px] font-semibold text-white/30">
                                {sofifaData.preferredFoot === "right" ? (lang === "pt" ? "Pé direito" : lang === "de" ? "Rechts" : "Right foot")
                                  : sofifaData.preferredFoot === "left" ? (lang === "pt" ? "Pé esquerdo" : lang === "de" ? "Links" : "Left foot")
                                  : (lang === "pt" ? "Ambos os pés" : lang === "de" ? "Beide Füße" : "Both feet")}
                              </span>
                            )}
                            <a href={sofifaData.sofifaUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] font-semibold ml-auto transition-opacity hover:opacity-80" style={{ color: "#4ade80" }}>SoFIFA ↗</a>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {bioItems.map(({ label, value }) => (
                    <div
                      key={label}
                      className="flex flex-col gap-0.5 p-3 rounded-xl"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                    >
                      <span className="text-white/30 text-[10px] font-semibold uppercase tracking-wider">{label}</span>
                      <span className="text-white/80 text-xs font-semibold">{value}</span>
                    </div>
                  ))}
                </div>

                {/* ── Contract block ── */}
                <div
                  className="p-3 rounded-xl"
                  style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                >
                  <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-2.5">{t.contractSection}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-white/30 text-[10px] font-medium">{t.contractStart}</span>
                      <span className="text-white/75 text-xs font-semibold">{override?.contractStart || "—"}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-white/30 text-[10px] font-medium">{t.contractEnd}</span>
                      <span className="text-white/75 text-xs font-semibold">{override?.contractEnd || "—"}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-white/30 text-[10px] font-medium">{t.salary} {t.weekly}</span>
                      <span className="text-white/75 text-xs font-semibold">
                        {override?.salary && override.salary > 0 ? `${currencySymbol(currency)}${fmt(override.salary)}` : "—"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-white/30 text-[10px] font-medium">{t.salary} {t.annual}</span>
                      <span className="text-white/75 text-xs font-semibold">
                        {override?.salary && override.salary > 0 ? `${currencySymbol(currency)}${fmt(override.salary * 52)}` : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {(override?.ovrHistory?.length ?? 0) > 1 && (() => {
                  const hist = override!.ovrHistory!;
                  const base = hist.map(e => ({ value: e.ovr, date: e.date }));
                  const lastHistOvr = hist[hist.length - 1].ovr;
                  const currentOvr = displayOvr;
                  const ovrData = currentOvr != null && currentOvr !== lastHistOvr
                    ? [...base, { value: currentOvr, date: Date.now() }]
                    : base;
                  const firstOvr = ovrData[0].value;
                  const lastOvr  = ovrData[ovrData.length - 1].value;
                  const delta = lastOvr - firstOvr;
                  const isUp = delta > 0;
                  return (
                    <div
                      className="rounded-2xl overflow-hidden"
                      style={{
                        background: "rgba(var(--club-primary-rgb,139,92,246),0.04)",
                        border: "1px solid rgba(var(--club-primary-rgb,139,92,246),0.12)",
                        boxShadow: "0 2px 24px rgba(var(--club-primary-rgb,139,92,246),0.06)",
                      }}
                    >
                      {/* header */}
                      <div className="flex items-center justify-between px-4 pt-3.5 pb-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[10px] font-bold uppercase tracking-widest"
                            style={{ color: "rgba(var(--club-primary-rgb,139,92,246),0.55)" }}
                          >
                            {t.ovrSection}
                          </span>
                          <span
                            className="text-sm font-black tabular-nums"
                            style={{ color: "var(--club-primary,#8b5cf6)" }}
                          >
                            {lastOvr}
                          </span>
                        </div>
                        {delta !== 0 && (
                          <span
                            className="text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums"
                            style={{
                              color: isUp ? "#34d399" : "#f87171",
                              background: isUp ? "rgba(52,211,153,0.12)" : "rgba(248,113,113,0.12)",
                              border: `1px solid ${isUp ? "rgba(52,211,153,0.2)" : "rgba(248,113,113,0.2)"}`,
                            }}
                          >
                            {isUp ? "+" : ""}{delta}
                          </span>
                        )}
                      </div>
                      {/* full-bleed chart */}
                      <OvrSparkline data={ovrData} />
                    </div>
                  );
                })()}

                {(override?.marketValueHistory?.length ?? 0) > 1 && (
                  <div
                    className="p-3 rounded-xl"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                  >
                    <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-3">{t.marketValueSection}</p>
                    <Sparkline
                      data={override!.marketValueHistory!.map(e => ({ value: e.value, date: e.date }))}
                      color="#34d399"
                    />
                  </div>
                )}

                {(override?.salaryHistory?.length ?? 0) > 1 && (
                  <div
                    className="p-3 rounded-xl"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                  >
                    <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-3">{t.salarySection}</p>
                    <Sparkline
                      data={override!.salaryHistory!.map(e => ({ value: e.value, date: e.date }))}
                      color="#60a5fa"
                    />
                  </div>
                )}

                {!editMode ? (
                  <button
                    onClick={() => {
                      setEditNationality(override?.nationality ?? "");
                      setEditHeight(override?.height ?? "");
                      setEditWeight(override?.weight ?? "");
                      setEditFoot(override?.preferredFoot ?? "");
                      setEditContractStart(override?.contractStart ?? "");
                      setEditContractEnd(override?.contractEnd ?? "");
                      setEditMv(override?.marketValue != null ? String(override.marketValue) : "");
                      setNatOpen(false);
                      setNatSearch("");
                      setEditMode(true);
                    }}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold text-white/40 hover:text-white/70 transition-all"
                    style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
                  >
                    ✏️ {t.editSection}
                  </button>
                ) : (
                  <div
                    className="flex flex-col gap-3 p-4 rounded-xl"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}
                  >
                    <p className="text-white/50 text-xs font-bold uppercase tracking-wider">{t.editSection}</p>

                    {/* Nationality picker */}
                    <div>
                      <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.nationality}</label>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => { setNatOpen(o => !o); setNatSearch(""); }}
                          className="w-full px-3 py-2 rounded-xl text-white/80 text-xs text-left flex items-center gap-2 focus:outline-none"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                        >
                          {editNationality ? (
                            <>
                              <FlagImg nat={editNationality} size={14} />
                              <span>{editNationality}</span>
                            </>
                          ) : (
                            <span className="text-white/30">—</span>
                          )}
                          <span className="ml-auto text-white/25">▾</span>
                        </button>
                        {natOpen && (
                          <div
                            className="absolute z-10 left-0 right-0 mt-1 rounded-xl overflow-hidden flex flex-col"
                            style={{ background: "#1a1730", border: "1px solid rgba(255,255,255,0.12)", maxHeight: 220, boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}
                          >
                            <div className="p-2 border-b" style={{ borderColor: "rgba(255,255,255,0.07)" }}>
                              <input
                                autoFocus
                                type="text"
                                placeholder="Buscar / Search..."
                                value={natSearch}
                                onChange={e => setNatSearch(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg text-white/80 text-xs focus:outline-none"
                                style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)" }}
                              />
                            </div>
                            <div className="overflow-y-auto" style={{ maxHeight: 170 }}>
                              <button
                                type="button"
                                className="w-full px-3 py-1.5 text-left text-xs text-white/30 hover:bg-white/5 transition-colors"
                                onClick={() => { setEditNationality(""); setNatOpen(false); }}
                              >
                                — {lang === "pt" ? "Sem nacionalidade" : "No nationality"}
                              </button>
                              {filteredNations.map(nat => (
                                <button
                                  key={nat}
                                  type="button"
                                  className="w-full px-3 py-1.5 text-left text-xs text-white/80 hover:bg-white/5 transition-colors flex items-center gap-2"
                                  onClick={() => { setEditNationality(nat); setNatOpen(false); setNatSearch(""); }}
                                >
                                  <FlagImg nat={nat} size={14} />
                                  {nat}
                                </button>
                              ))}
                              {filteredNations.length === 0 && (
                                <p className="text-white/20 text-xs text-center py-3">—</p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Height & Weight */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.height}</label>
                        <input
                          type="text"
                          placeholder="185 cm"
                          value={editHeight}
                          onChange={e => setEditHeight(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                        />
                      </div>
                      <div>
                        <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.weight}</label>
                        <input
                          type="text"
                          placeholder="78 kg"
                          value={editWeight}
                          onChange={e => setEditWeight(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                        />
                      </div>
                    </div>

                    {/* Preferred foot */}
                    <div>
                      <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.preferredFoot}</label>
                      <select
                        value={editFoot}
                        onChange={e => setEditFoot(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                        style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                      >
                        <option value="">—</option>
                        <option value="right">{t.footRight}</option>
                        <option value="left">{t.footLeft}</option>
                        <option value="both">{t.footBoth}</option>
                      </select>
                    </div>

                    {/* Contract */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.contractStart}</label>
                        <input
                          type="text"
                          placeholder="01/07/2023"
                          value={editContractStart}
                          onChange={e => setEditContractStart(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                        />
                      </div>
                      <div>
                        <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.contractEnd}</label>
                        <input
                          type="text"
                          placeholder="30/06/2026"
                          value={editContractEnd}
                          onChange={e => setEditContractEnd(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                        />
                      </div>
                    </div>

                    {/* Market value */}
                    <div>
                      <label className="text-white/35 text-[11px] font-medium mb-1 block">{t.newMarketValue} ({currencySymbol(currency)})</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="5000000"
                        value={editMv}
                        onChange={e => setEditMv(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-white/80 text-xs focus:outline-none"
                        style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={saveEdit}
                        className="flex-1 py-2 rounded-xl text-xs font-bold text-white transition-all"
                        style={{ background: "var(--club-gradient)" }}
                      >
                        {t.saveBtn}
                      </button>
                      <button
                        onClick={() => { setEditMode(false); setNatOpen(false); setNatSearch(""); }}
                        className="flex-1 py-2 rounded-xl text-xs font-semibold text-white/40 hover:text-white/70 transition-all"
                        style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.09)" }}
                      >
                        {t.cancelBtn}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ════ TEMPORADA ════ */}
            {tab === "season" && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-white/40 text-xs font-semibold uppercase tracking-wider">{t.seasonSection}</p>
                  {seasonSelector}
                </div>

                {isSyncing && (
                  <p className="text-white/30 text-xs text-center py-4">{t.loading}</p>
                )}

                {!isSyncing && !selectedSeasonId && !careerLoaded && (
                  <p className="text-white/30 text-xs text-center py-4">{t.loading}</p>
                )}

                {!isSyncing && (!selectedSeasonId ? careerLoaded : true) && (
                  <>
                    {(() => {
                      const avgRating = (() => {
                        const r = seasonStatsData.recentRatings ?? [];
                        return r.length ? r.reduce((a: number, b: number) => a + b, 0) / r.length : null;
                      })();
                      const totalGames = seasonStatsData.matchesAsStarter + seasonStatsData.matchesAsSubstitute;
                      const statBlock = (title: string, items: { label: string; value: string | number | null; color?: string; onClick?: () => void }[]) => (
                        <div
                          key={title}
                          className="p-3 rounded-xl"
                          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                        >
                          <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-2.5">{title}</p>
                          <div className="grid grid-cols-3 gap-2">
                            {items.map(({ label, value, color, onClick }) => (
                              <div
                                key={label}
                                className={`flex flex-col gap-0.5 ${onClick ? "cursor-pointer rounded-lg p-1 -m-1 hover:bg-white/5 transition-colors" : ""}`}
                                onClick={onClick}
                              >
                                <span
                                  className={`text-sm font-black tabular-nums ${onClick ? "underline decoration-dotted underline-offset-2" : ""}`}
                                  style={{ color: color ?? "rgba(255,255,255,0.75)" }}
                                >
                                  {value ?? "—"}
                                </span>
                                <span className="text-white/30 text-[10px] font-medium leading-tight">{label}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                      return (
                        <>
                          {statBlock(t.matchesBlock, [
                            { label: t.totalGames, value: totalGames },
                            { label: t.starters,   value: seasonStatsData.matchesAsStarter },
                            { label: t.minutesCol, value: seasonStatsData.totalMinutes },
                            { label: t.motm,       value: motmInSeason > 0 ? `⭐${motmInSeason}` : "—", color: "#fbbf24" },
                            { label: t.avgRating,  value: avgRating ? avgRating.toFixed(1) : "—", color: "#a78bfa" },
                          ])}
                          {statBlock(t.attackBlock, [
                            { label: t.goals,          value: matchAggregates.goals,          color: matchAggregates.goals > 0 ? "#34d399" : undefined, onClick: matchAggregates.goals > 0 ? () => setShowGoalBreakdown(true) : undefined },
                            { label: t.penGoals,       value: matchAggregates.penGoals > 0 ? matchAggregates.penGoals : "—" },
                            { label: t.goalsPerGame,   value: matchAggregates.goalsPerGame },
                            { label: t.hatTricks,      value: matchAggregates.hatTricks > 0 ? matchAggregates.hatTricks : "—", color: matchAggregates.hatTricks > 0 ? "#fbbf24" : undefined },
                            { label: t.minPerGoal,     value: matchAggregates.minPerGoal ?? "—" },
                            { label: t.assists,        value: matchAggregates.assists,         color: matchAggregates.assists > 0 ? "#60a5fa" : undefined },
                            { label: t.assistsPerGame, value: matchAggregates.assistsPerGame },
                            { label: t.minPerAssist,   value: matchAggregates.minPerAssist ?? "—" },
                          ])}
                          {isPes ? (
                            // PES: the game's own stat line, grouped. Goals and
                            // assists are already above, counted from the events.
                            PES_GROUPS
                              .filter((g) => g !== "keeper" || displayPos === "GOL")
                              .map((g) => {
                                const fields = PES_FIELDS.filter((f) => f.group === g
                                  && f.key !== "goalsTotal" && f.key !== "assists" && f.key !== "penaltyGoalsScored");
                                if (fields.length === 0) return null;
                                return (
                                  <React.Fragment key={g}>
                                    {statBlock(PES_GROUP_LABEL[g][lang] ?? PES_GROUP_LABEL[g].pt,
                                      fields.map((f) => ({ label: pesLabel(f, lang), value: formatPes(f, pesTotals[f.key]) })))}
                                  </React.Fragment>
                                );
                              })
                          ) : (
                            <>
                              {statBlock(t.passesBlock, [
                                { label: t.passes,         value: matchAggregates.passes > 0 ? matchAggregates.passes : "—" },
                                { label: t.passAccuracy,   value: matchAggregates.avgPass != null ? `${Math.round(matchAggregates.avgPass)}%` : "—" },
                                { label: t.keyPasses,      value: matchAggregates.keyPasses > 0 ? matchAggregates.keyPasses : "—" },
                                { label: t.dribbles,       value: matchAggregates.dribs > 0 ? matchAggregates.dribs : "—" },
                              ])}
                              {statBlock(t.defenseBlock, [
                                { label: t.ballRecoveries, value: matchAggregates.ballRec > 0 ? matchAggregates.ballRec : "—" },
                                { label: t.ballLosses,     value: matchAggregates.ballLoss > 0 ? matchAggregates.ballLoss : "—" },
                              ])}
                            </>
                          )}
                          {statBlock(t.otherBlock, [
                            { label: t.yellowCards,      value: matchAggregates.yellows > 0 ? matchAggregates.yellows : "—",  color: matchAggregates.yellows > 0 ? "#fbbf24" : undefined },
                            { label: t.redCards,         value: matchAggregates.reds > 0 ? matchAggregates.reds : "—",        color: matchAggregates.reds > 0 ? "#f87171" : undefined },
                            { label: t.ownGoals,         value: matchAggregates.ownGoals > 0 ? matchAggregates.ownGoals : "—" },
                            { label: t.missedPenalties,  value: matchAggregates.missedPen > 0 ? matchAggregates.missedPen : "—" },
                          ])}
                        </>
                      );
                    })()}

                    <div
                      className="p-4 rounded-xl"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                    >
                      <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-4">{t.monthlyRating}</p>
                      <MonthlyBarChart data={monthlyData} />
                    </div>

                    {/* PES only: EA FC has no heat map screen to read it from. */}
                    {isPes && <div
                      className="p-4 rounded-xl"
                      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
                    >
                      <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider mb-1">{t.heatmapTitle}</p>
                      {seasonHeatmap ? (
                        <>
                          <p className="text-white/25 text-[10px] mb-3">{t.heatmapMatches.replace("{n}", String(seasonHeatmap.count))}</p>
                          <PlayerHeatmap cells={seasonHeatmap.cells} attackLabel={t.heatmapAttack} ownGoalLabel={t.heatmapOwnGoal} />
                        </>
                      ) : (
                        <p className="text-white/30 text-xs py-3">{t.heatmapEmpty}</p>
                      )}
                    </div>}
                  </>
                )}
              </>
            )}

            {/* ════ PARTIDAS ════ */}
            {tab === "matches" && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-white/40 text-xs font-semibold uppercase tracking-wider">{t.tabMatches}</p>
                  {seasonSelector}
                </div>

                {isSyncing && (
                  <p className="text-white/30 text-xs text-center py-4">{t.loading}</p>
                )}

                {!isSyncing && playerMatches.length === 0 && (
                  <p className="text-white/25 text-xs text-center py-8">{t.noData}</p>
                )}

                {!isSyncing && playerMatches.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {playerMatches.map((match, i) => {
                      const ps = match.playerStats?.[player.id];
                      const isStarter = match.starterIds.includes(player.id);
                      const isMotm   = match.motmPlayerId === player.id;
                      const rating   = ps?.rating;
                      const goalCount = (ps?.goals ?? []).length;
                      const assistCount = Object.values(match.playerStats ?? {}).reduce(
                        (acc, pms) => acc + (pms.goals ?? []).filter(g => g.assistPlayerId === player.id).length,
                        0,
                      );
                      const won  = match.myScore > match.opponentScore;
                      const drew = match.myScore === match.opponentScore;
                      const resultColor = won ? "#34d399" : drew ? "#fbbf24" : "#f87171";
                      return (
                        <div
                          key={i}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors"
                          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)", cursor: "pointer" }}
                          onClick={() => setSelectedMatchDetail(match)}
                          onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "rgba(255,255,255,0.06)"; }}
                          onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "rgba(255,255,255,0.03)"; }}
                        >
                          <div className="flex-1 min-w-0">
                            {/* Fixture line: both teams + score */}
                            {(() => {
                              const isHome = match.location !== "fora";
                              const myLabel  = clubName ?? t.myClub;
                              const oppLabel = match.opponent ?? "—";
                              const [leftTeam, leftScore, rightScore, rightTeam] = isHome
                                ? [myLabel,  match.myScore, match.opponentScore, oppLabel]
                                : [oppLabel, match.opponentScore, match.myScore, myLabel];
                              return (
                                <div className="flex items-center gap-1 text-xs font-semibold">
                                  <span className="text-white/70 truncate max-w-[5rem]">{leftTeam}</span>
                                  <span className="font-black tabular-nums" style={{ color: resultColor }}>
                                    {leftScore}–{rightScore}
                                  </span>
                                  <span className="text-white/70 truncate max-w-[5rem]">{rightTeam}</span>
                                  {isMotm && <span className="text-[10px] ml-0.5">⭐</span>}
                                </div>
                              );
                            })()}
                            {/* Metadata row: date · competition · round */}
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span className="text-white/25 text-[10px]">{match.date ?? ""}</span>
                              {match.tournament && (
                                <span className="text-white/20 text-[10px] truncate">{match.tournament}</span>
                              )}
                              {match.stage && (
                                <span className="text-white/20 text-[10px] truncate">{match.stage}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {goalCount > 0 && (
                              <span className="text-[10px] font-bold" style={{ color: "#34d399" }}>⚽{goalCount}</span>
                            )}
                            {assistCount > 0 && (
                              <span className="text-[10px] font-bold" style={{ color: "#60a5fa" }}>🅰️{assistCount}</span>
                            )}
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md"
                              style={{
                                background: "rgba(255,255,255,0.07)",
                                color: isStarter ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.3)",
                              }}
                            >
                              {isStarter ? t.starter : t.sub}
                            </span>
                            {rating != null && (
                              <span
                                className="text-xs font-black tabular-nums"
                                style={{
                                  color: rating >= 8 ? "#34d399" : rating >= 7 ? "#a3e635" : rating >= 6 ? "#fbbf24" : "#f87171",
                                  minWidth: "2rem",
                                  textAlign: "center",
                                }}
                              >
                                {rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ════ CARREIRA ════ */}
            {tab === "career" && (
              <>
                <p className="text-white/40 text-xs font-semibold uppercase tracking-wider">{t.careerSection}</p>

                {!careerLoaded && (
                  <p className="text-white/30 text-xs text-center py-4">{t.loading}</p>
                )}

                {careerLoaded && careerData.length === 0 && (
                  <p className="text-white/25 text-xs text-center py-8">{t.noData}</p>
                )}

                {careerLoaded && careerData.length > 0 && (
                  <div className="overflow-x-auto -mx-1">
                    <table className="w-full border-collapse text-xs min-w-[420px]">
                      <thead>
                        <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                          {[t.seasonCol, t.gamesCol, t.goalsCol, t.assistsCol, t.minutesCol, t.ratingCol, t.motmCol].map((col, ci) => (
                            <th
                              key={col}
                              className="px-2 py-2 text-white/30 font-semibold uppercase tracking-wider text-[10px]"
                              style={{ textAlign: ci === 0 ? "left" : "center" }}
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {careerData.map((row, i) => (
                          <tr
                            key={row.seasonId}
                            style={{
                              background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)",
                              borderBottom: "1px solid rgba(255,255,255,0.03)",
                            }}
                          >
                            <td className="px-2 py-2.5 text-white/60 font-semibold text-left">{row.label}</td>
                            <td className="px-2 py-2.5 text-white/70 text-center tabular-nums">{row.matches}</td>
                            <td className="px-2 py-2.5 text-center tabular-nums">
                              {row.goals > 0
                                ? <span style={{ color: "#34d399" }} className="font-bold">{row.goals}</span>
                                : <span className="text-white/20">—</span>}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums">
                              {row.assists > 0
                                ? <span style={{ color: "#60a5fa" }} className="font-bold">{row.assists}</span>
                                : <span className="text-white/20">—</span>}
                            </td>
                            <td className="px-2 py-2.5 text-white/50 text-center tabular-nums">
                              {row.minutes > 0 ? row.minutes : "—"}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums">
                              {row.avgRating > 0 ? (
                                <span
                                  className="font-bold"
                                  style={{ color: row.avgRating >= 8 ? "#34d399" : row.avgRating >= 7 ? "#a3e635" : row.avgRating >= 6 ? "#fbbf24" : "#f87171" }}
                                >
                                  {row.avgRating.toFixed(1)}
                                </span>
                              ) : <span className="text-white/20">—</span>}
                            </td>
                            <td className="px-2 py-2.5 text-center tabular-nums">
                              {row.motm > 0
                                ? <span style={{ color: "#fbbf24" }} className="font-bold">⭐{row.motm}</span>
                                : <span className="text-white/20">—</span>}
                            </td>
                          </tr>
                        ))}

                        {careerData.length > 1 && (() => {
                          const tot = careerData.reduce(
                            (acc, r) => ({
                              matches:        acc.matches        + r.matches,
                              goals:          acc.goals          + r.goals,
                              assists:        acc.assists        + r.assists,
                              minutes:        acc.minutes        + r.minutes,
                              motm:           acc.motm           + r.motm,
                              ratingWeighted: acc.ratingWeighted + (r.avgRating > 0 ? r.avgRating * r.matches : 0),
                              ratingMatches:  acc.ratingMatches  + (r.avgRating > 0 ? r.matches : 0),
                            }),
                            { matches: 0, goals: 0, assists: 0, minutes: 0, motm: 0, ratingWeighted: 0, ratingMatches: 0 },
                          );
                          const aggRating = tot.ratingMatches > 0
                            ? (tot.ratingWeighted / tot.ratingMatches).toFixed(1)
                            : null;
                          return (
                            <tr style={{ borderTop: "1px solid rgba(255,255,255,0.08)", background: "rgba(var(--club-primary-rgb),0.04)" }}>
                              <td className="px-2 py-2.5 text-white/40 font-bold text-[10px] uppercase tracking-wider">{t.totals}</td>
                              <td className="px-2 py-2.5 text-white/70 text-center tabular-nums font-bold">{tot.matches}</td>
                              <td className="px-2 py-2.5 text-center tabular-nums font-bold" style={{ color: "#34d399" }}>{tot.goals || "—"}</td>
                              <td className="px-2 py-2.5 text-center tabular-nums font-bold" style={{ color: "#60a5fa" }}>{tot.assists || "—"}</td>
                              <td className="px-2 py-2.5 text-white/50 text-center tabular-nums font-bold">{tot.minutes || "—"}</td>
                              <td className="px-2 py-2.5 text-center tabular-nums font-bold"
                                style={{ color: aggRating ? (Number(aggRating) >= 8 ? "#34d399" : Number(aggRating) >= 7 ? "#a3e635" : Number(aggRating) >= 6 ? "#fbbf24" : "#f87171") : undefined }}>
                                {aggRating ?? "—"}
                              </td>
                              <td className="px-2 py-2.5 text-center tabular-nums font-bold" style={{ color: "#fbbf24" }}>
                                {tot.motm > 0 ? `⭐${tot.motm}` : "—"}
                              </td>
                            </tr>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* ── Títulos ── */}
                {careerLoaded && (
                  <div className="mt-6">
                    <p className="text-white/40 text-xs font-semibold uppercase tracking-wider mb-3">Títulos</p>
                    {playerTrophies.length === 0 ? (
                      <p className="text-white/25 text-xs text-center py-4">O jogador ainda não possui título pelo clube</p>
                    ) : (
                      (() => {
                        const bySeason: Record<string, PlayerTrophyEntry[]> = {};
                        for (const trophy of playerTrophies) {
                          if (!bySeason[trophy.seasonLabel]) bySeason[trophy.seasonLabel] = [];
                          bySeason[trophy.seasonLabel].push(trophy);
                        }
                        return (
                          <div className="space-y-3">
                            {Object.entries(bySeason).map(([seasonLabel, entries]) => (
                              <div key={seasonLabel}>
                                <p className="text-[10px] font-bold text-white/30 uppercase tracking-wider mb-1.5">{seasonLabel}</p>
                                <div className="space-y-1">
                                  {entries.map((entry) => (
                                    <div
                                      key={entry.trophyId}
                                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl"
                                      style={{ background: "rgba(251,191,36,0.07)", border: "1px solid rgba(251,191,36,0.15)" }}
                                    >
                                      <span className="text-base leading-none">🏆</span>
                                      <span className="text-white/80 text-xs font-semibold">{entry.competitionName}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>

    {showGoalBreakdown && (
      <GoalBreakdownModal
        goals={matchAggregates.allGoalEntries}
        playerName={player.name}
        onClose={() => setShowGoalBreakdown(false)}
      />
    )}

    {selectedMatchDetail && createPortal(
      <div
        className="fixed inset-0 z-[70] overflow-y-auto"
        style={{ backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", background: "rgba(0,0,0,0.82)" }}
        onClick={(e) => { if (e.target === e.currentTarget) setSelectedMatchDetail(null); }}
      >
        <div className="min-h-full px-4 sm:px-6 py-6 max-w-5xl mx-auto" style={{ paddingTop: "max(24px, env(safe-area-inset-top))" }}>
          <MatchDetailPage
            match={selectedMatchDetail as import("@/types/match").MatchRecord}
            clubName={clubName ?? ""}
            clubLogoUrl={clubLogoUrl}
            allPlayers={allPlayers ?? []}
            onBack={() => setSelectedMatchDetail(null)}
            careerId={careerId}
            seasonId={selectedSeasonId || seasonId}
            competitions={competitions}
            isReadOnly={isReadOnly}
            onMatchUpdated={(updated) => {
              setSelectedMatchDetail(updated as MatchItem);
              onMatchUpdated?.(updated as MatchItem);
            }}
          />
        </div>
      </div>,
      document.body
    )}
    </>
  );
});
