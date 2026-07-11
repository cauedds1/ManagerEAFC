import { useState, useEffect, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";

const G = "#00e676";
const G_RGB = "0,230,118";

type StatType = "goals" | "assists" | "appearances" | "cleanSheets";
type Scope = "season" | "career";
type Tier = "club" | "league" | "continent" | "world";
type Continent = "europe" | "south_america" | "north_america" | "asia" | "africa" | "oceania";

interface TierRow {
  tier: Tier; entity: string; holder: string; value: number; season?: string;
  mine: number; broken: boolean; progress: number;
}
interface RecordCard { statType: StatType; scope: Scope; key: string; tiers: TierRow[] }
interface RecordsResponse { cards: RecordCard[]; group: string; clubName?: string; league?: string; continent?: Continent; needsClub?: boolean; retryLater?: boolean }

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Recordes", sub: "Do clube ao mundo — persiga cada nível", loading: "Gerando os recordes…", noClub: "Escolha um clube para ver os recordes", empty: "Nenhum recorde disponível ainda", you: "Você", record: "Recorde", broken: "SUPERADO", toGo: "faltam", retry: "Tentar de novo", err: "Não foi possível carregar os recordes", chasing: "Perseguindo" },
  en: { title: "Records", sub: "From club to world — chase every level", loading: "Generating the records…", noClub: "Pick a club to see the records", empty: "No records available yet", you: "You", record: "Record", broken: "BEATEN", toGo: "to go", retry: "Try again", err: "Couldn't load the records", chasing: "Chasing" },
  de: { title: "Rekorde", sub: "Vom Verein bis zur Welt — jage jede Stufe", loading: "Rekorde werden erstellt…", noClub: "Wähle einen Verein, um die Rekorde zu sehen", empty: "Noch keine Rekorde verfügbar", you: "Du", record: "Rekord", broken: "GEBROCHEN", toGo: "fehlen", retry: "Erneut versuchen", err: "Rekorde konnten nicht geladen werden", chasing: "Im Visier" },
  es: { title: "Récords", sub: "Del club al mundo — persigue cada nivel", loading: "Generando los récords…", noClub: "Elige un club para ver los récords", empty: "Aún no hay récords disponibles", you: "Tú", record: "Récord", broken: "BATIDO", toGo: "faltan", retry: "Reintentar", err: "No se pudieron cargar los récords", chasing: "Persiguiendo" },
};

const TITLES: Record<Lang, Record<string, string>> = {
  pt: { goals_career: "Artilheiro histórico", goals_season: "Mais gols numa temporada", assists_career: "Mais assistências", assists_season: "Mais assistências numa temporada", appearances_career: "Mais jogos", appearances_season: "Mais jogos numa temporada", cleanSheets_career: "Mais jogos sem sofrer gols", cleanSheets_season: "Mais jogos sem sofrer numa temporada" },
  en: { goals_career: "All-time top scorer", goals_season: "Most goals in a season", assists_career: "Most assists", assists_season: "Most assists in a season", appearances_career: "Most appearances", appearances_season: "Most appearances in a season", cleanSheets_career: "Most clean sheets", cleanSheets_season: "Most clean sheets in a season" },
  de: { goals_career: "Rekordtorschütze", goals_season: "Meiste Tore in einer Saison", assists_career: "Meiste Vorlagen", assists_season: "Meiste Vorlagen in einer Saison", appearances_career: "Meiste Einsätze", appearances_season: "Meiste Einsätze in einer Saison", cleanSheets_career: "Meiste Zu-null-Spiele", cleanSheets_season: "Meiste Zu-null in einer Saison" },
  es: { goals_career: "Máximo goleador histórico", goals_season: "Más goles en una temporada", assists_career: "Más asistencias", assists_season: "Más asistencias en una temporada", appearances_career: "Más partidos", appearances_season: "Más partidos en una temporada", cleanSheets_career: "Más porterías a cero", cleanSheets_season: "Más porterías a cero en una temporada" },
};

const UNIT: Record<Lang, Record<StatType, string>> = {
  pt: { goals: "gols", assists: "assist.", appearances: "jogos", cleanSheets: "s/ sofrer" },
  en: { goals: "goals", assists: "assists", appearances: "apps", cleanSheets: "clean sheets" },
  de: { goals: "Tore", assists: "Vorlagen", appearances: "Spiele", cleanSheets: "Zu-null" },
  es: { goals: "goles", assists: "asist.", appearances: "partidos", cleanSheets: "port. a 0" },
};

const TIER_LABEL: Record<Lang, Record<Tier, string>> = {
  pt: { club: "Clube", league: "Liga", continent: "Continente", world: "Mundo" },
  en: { club: "Club", league: "League", continent: "Continent", world: "World" },
  de: { club: "Verein", league: "Liga", continent: "Kontinent", world: "Welt" },
  es: { club: "Club", league: "Liga", continent: "Continente", world: "Mundo" },
};

const CONTINENT_LABEL: Record<Lang, Record<Continent, string>> = {
  pt: { europe: "Europa", south_america: "América do Sul", north_america: "América do Norte", asia: "Ásia", africa: "África", oceania: "Oceania" },
  en: { europe: "Europe", south_america: "South America", north_america: "North America", asia: "Asia", africa: "Africa", oceania: "Oceania" },
  de: { europe: "Europa", south_america: "Südamerika", north_america: "Nordamerika", asia: "Asien", africa: "Afrika", oceania: "Ozeanien" },
  es: { europe: "Europa", south_america: "Sudamérica", north_america: "Norteamérica", asia: "Asia", africa: "África", oceania: "Oceanía" },
};

const STAT_ICON: Record<StatType, string> = { goals: "⚽", assists: "🅰️", appearances: "👕", cleanSheets: "🧤" };
const TIER_META: Record<Tier, { icon: string; color: string }> = {
  club: { icon: "🏟️", color: "#00e676" },
  league: { icon: "🏆", color: "#38bdf8" },
  continent: { icon: "🌍", color: "#c084fc" },
  world: { icon: "🌐", color: "#ffd24a" },
};

function entityLabel(row: TierRow, lang: Lang): string {
  if (row.tier === "continent") return CONTINENT_LABEL[lang][row.entity as Continent] ?? row.entity;
  if (row.tier === "world") return TIER_LABEL[lang].world;
  return row.entity;
}

function TierBar({ row, unit, chasing, t, lang }: { row: TierRow; unit: string; chasing: boolean; t: Record<string, string>; lang: Lang }) {
  const meta = TIER_META[row.tier];
  const pct = Math.round(row.progress * 100);
  const remaining = Math.max(0, row.value - row.mine);
  const label = entityLabel(row, lang);
  const tierName = TIER_LABEL[lang][row.tier];

  return (
    <div style={{ padding: "9px 12px", borderRadius: 12, background: chasing ? `${meta.color}0f` : "transparent", border: chasing ? `1px solid ${meta.color}33` : "1px solid transparent" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
        <span style={{ fontSize: 15, flexShrink: 0, width: 20, textAlign: "center" }}>{meta.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: meta.color, fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", flexShrink: 0 }}>{tierName}</span>
            {row.tier !== "world" && <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>· {label}</span>}
            {chasing && !row.broken && <span style={{ marginLeft: "auto", color: meta.color, fontSize: 8.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", flexShrink: 0 }}>◎ {t.chasing}</span>}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0, minWidth: 62 }}>
          {row.broken ? (
            <span style={{ fontSize: 9, fontWeight: 900, color: "#06210f", background: meta.color, padding: "2px 7px", borderRadius: 6, letterSpacing: "0.03em", whiteSpace: "nowrap" }}>✓ {t.broken}</span>
          ) : (
            <span style={{ color: "rgba(255,255,255,0.75)", fontSize: 12.5, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
              {row.mine}<span style={{ color: "rgba(255,255,255,0.3)" }}> / {row.value}</span>
            </span>
          )}
        </div>
      </div>
      {/* progress */}
      <div style={{ marginTop: 6, marginLeft: 29 }}>
        <div style={{ height: 5, borderRadius: 3, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.max(2, pct)}%`, borderRadius: 3, background: row.broken ? meta.color : `linear-gradient(90deg, ${meta.color}66, ${meta.color})`, transition: "width 0.6s" }} />
        </div>
        {!row.broken && (
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
            <span style={{ color: meta.color, fontSize: 9.5, fontWeight: 700 }}>{pct}%</span>
            <span style={{ color: "rgba(255,255,255,0.28)", fontSize: 9.5 }}>{t.toGo} {remaining} {unit}{row.holder ? ` · ${row.holder}` : ""}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function RecordCardView({ card, lang }: { card: RecordCard; lang: Lang }) {
  const t = T[lang] ?? T.pt;
  const title = (TITLES[lang] ?? TITLES.pt)[card.key] ?? card.statType;
  const unit = (UNIT[lang] ?? UNIT.pt)[card.statType];
  // The tier currently being chased = the first (lowest) not-yet-broken tier.
  const chasingIdx = card.tiers.findIndex((x) => !x.broken);

  return (
    <div style={{ borderRadius: 18, overflow: "hidden", background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.08)" }}>
      {/* Card header */}
      <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "13px 15px 11px", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.16)` }}>{STAT_ICON[card.statType]}</div>
        <span style={{ color: "white", fontWeight: 800, fontSize: 14.5, flex: 1 }}>{title}</span>
        {/* mini ladder: filled dot per broken tier */}
        <div style={{ display: "flex", gap: 3, flexShrink: 0 }}>
          {card.tiers.map((x) => (
            <div key={x.tier} title={TIER_LABEL[lang][x.tier]} style={{ width: 7, height: 7, borderRadius: "50%", background: x.broken ? TIER_META[x.tier].color : "rgba(255,255,255,0.12)" }} />
          ))}
        </div>
      </div>
      {/* Tier ladder */}
      <div style={{ padding: "6px 6px 8px", display: "flex", flexDirection: "column", gap: 2 }}>
        {card.tiers.map((row, i) => (
          <TierBar key={row.tier} row={row} unit={unit} chasing={i === chasingIdx} t={t} lang={lang} />
        ))}
      </div>
    </div>
  );
}

interface Props { careerId: number; career: PlayerCareer | null; lang: Lang }

export function PlayerRecordsView({ careerId, career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await playerApiFetch<RecordsResponse>(`/player/${careerId}/records`);
      setData(res);
      // Higher tiers may still be generating on the server — poll once shortly.
      if (res.retryLater) setTimeout(() => { void load(); }, 4000);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, [careerId]);

  // Reload when the club changes (transfer → new club/league records).
  useEffect(() => { void load(); }, [load, career?.clubId, career?.clubName]);

  const subtitle = data?.clubName
    ? `${data.clubName}${data.league ? ` · ${data.league}` : ""}`
    : t.sub;

  return (
    <div className="w-full" style={{ padding: "20px clamp(16px, 3vw, 32px) 56px" }}>
      <div style={{ marginBottom: 18, maxWidth: 760 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 20, display: "flex", alignItems: "center", gap: 8 }}>🏆 {t.title}</h2>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 2 }}>{subtitle}</p>
      </div>

      {loading && !data ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "44px 0" }}>
          <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12.5 }}>{t.loading}</p>
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <p style={{ color: "rgba(248,113,113,0.7)", fontSize: 13, marginBottom: 12 }}>{t.err}</p>
          <button onClick={() => void load()} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{t.retry}</button>
        </div>
      ) : data?.needsClub ? (
        <div style={{ textAlign: "center", padding: "44px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.noClub}</div>
      ) : !data || data.cards.length === 0 ? (
        <div style={{ textAlign: "center", padding: "44px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{data?.retryLater ? t.loading : t.empty}</div>
      ) : (
        <div style={{ display: "grid", gap: 12, maxWidth: 760, gridTemplateColumns: "1fr" }}>
          {data.cards.map((c) => <RecordCardView key={c.key} card={c} lang={lang} />)}
        </div>
      )}
    </div>
  );
}
