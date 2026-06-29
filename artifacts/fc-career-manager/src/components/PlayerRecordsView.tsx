import { useState, useEffect, useCallback } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";

const G = "#00e676";
const G_RGB = "0,230,118";

type StatType = "goals" | "assists" | "appearances" | "cleanSheets";
type Scope = "season" | "career";
interface ClubRecord {
  key: string; statType: StatType; scope: Scope; holder: string; value: number; season?: string;
  mine: number; broken: boolean; progress: number;
}
interface RecordsResponse { records: ClubRecord[]; group: string; clubName?: string; needsClub?: boolean }

const T: Record<Lang, Record<string, string>> = {
  pt: { title: "Recordes do clube", sub: "Marcas reais que você pode perseguir e bater", loading: "Gerando os recordes do clube…", noClub: "Escolha um clube para ver os recordes", empty: "Nenhum recorde disponível ainda", record: "Recorde", you: "Você", broken: "BATIDO!", toGo: "faltam", retry: "Tentar de novo", err: "Não foi possível carregar os recordes" },
  en: { title: "Club records", sub: "Real marks you can chase and break", loading: "Generating the club records…", noClub: "Pick a club to see its records", empty: "No records available yet", record: "Record", you: "You", broken: "BROKEN!", toGo: "to go", retry: "Try again", err: "Couldn't load the records" },
  de: { title: "Vereinsrekorde", sub: "Echte Bestmarken, die du jagen und brechen kannst", loading: "Vereinsrekorde werden erstellt…", noClub: "Wähle einen Verein, um die Rekorde zu sehen", empty: "Noch keine Rekorde verfügbar", record: "Rekord", you: "Du", broken: "GEBROCHEN!", toGo: "fehlen", retry: "Erneut versuchen", err: "Rekorde konnten nicht geladen werden" },
  es: { title: "Récords del club", sub: "Marcas reales que puedes perseguir y batir", loading: "Generando los récords del club…", noClub: "Elige un club para ver los récords", empty: "Aún no hay récords disponibles", record: "Récord", you: "Tú", broken: "¡BATIDO!", toGo: "faltan", retry: "Reintentar", err: "No se pudieron cargar los récords" },
};

// Localized record titles, built from the structured statType + scope (the
// stored record carries no language — labels render in the current language).
const TITLES: Record<Lang, Record<string, string>> = {
  pt: { goals_career: "Artilheiro histórico", goals_season: "Artilheiro em uma temporada", assists_career: "Mais assistências (histórico)", assists_season: "Mais assistências numa temporada", appearances_career: "Mais jogos pelo clube", appearances_season: "Mais jogos numa temporada", cleanSheets_career: "Mais jogos sem sofrer gols", cleanSheets_season: "Mais jogos sem sofrer gols numa temporada" },
  en: { goals_career: "All-time top scorer", goals_season: "Most goals in a season", assists_career: "Most assists (all-time)", assists_season: "Most assists in a season", appearances_career: "Most appearances", appearances_season: "Most appearances in a season", cleanSheets_career: "Most clean sheets", cleanSheets_season: "Most clean sheets in a season" },
  de: { goals_career: "Rekordtorschütze", goals_season: "Meiste Tore in einer Saison", assists_career: "Meiste Vorlagen (gesamt)", assists_season: "Meiste Vorlagen in einer Saison", appearances_career: "Meiste Einsätze", appearances_season: "Meiste Einsätze in einer Saison", cleanSheets_career: "Meiste Zu-null-Spiele", cleanSheets_season: "Meiste Zu-null-Spiele in einer Saison" },
  es: { goals_career: "Máximo goleador histórico", goals_season: "Más goles en una temporada", assists_career: "Más asistencias (histórico)", assists_season: "Más asistencias en una temporada", appearances_career: "Más partidos", appearances_season: "Más partidos en una temporada", cleanSheets_career: "Más porterías a cero", cleanSheets_season: "Más porterías a cero en una temporada" },
};

const UNIT: Record<Lang, Record<StatType, string>> = {
  pt: { goals: "gols", assists: "assist.", appearances: "jogos", cleanSheets: "jogos s/ sofrer" },
  en: { goals: "goals", assists: "assists", appearances: "apps", cleanSheets: "clean sheets" },
  de: { goals: "Tore", assists: "Vorlagen", appearances: "Spiele", cleanSheets: "Zu-null" },
  es: { goals: "goles", assists: "asist.", appearances: "partidos", cleanSheets: "porterías a 0" },
};

const STAT_ICON: Record<StatType, string> = { goals: "⚽", assists: "🅰️", appearances: "👕", cleanSheets: "🧤" };

function PlayerRecordCard({ r, lang }: { r: ClubRecord; lang: Lang }) {
  const t = T[lang] ?? T.pt;
  const title = (TITLES[lang] ?? TITLES.pt)[`${r.statType}_${r.scope}`] ?? r.statType;
  const unit = (UNIT[lang] ?? UNIT.pt)[r.statType];
  const remaining = Math.max(0, r.value - r.mine);
  const pct = Math.round(r.progress * 100);
  const accent = r.broken ? G : pct >= 60 ? "#84cc16" : pct >= 30 ? "#eab308" : "#f97316";

  return (
    <div style={{ padding: "14px 16px", borderRadius: 16, background: r.broken ? `rgba(${G_RGB},0.07)` : "rgba(255,255,255,0.03)", border: r.broken ? `1px solid rgba(${G_RGB},0.35)` : "1px solid rgba(255,255,255,0.07)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.16)` }}>{STAT_ICON[r.statType]}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ color: "white", fontWeight: 800, fontSize: 14 }}>{title}</span>
            {r.broken && <span style={{ fontSize: 9.5, fontWeight: 900, color: "#06210f", background: G, padding: "2px 7px", borderRadius: 6, letterSpacing: "0.04em" }}>★ {t.broken}</span>}
          </div>
          <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11.5, marginTop: 3 }}>
            {t.record}: <span style={{ color: "rgba(255,255,255,0.7)", fontWeight: 700 }}>{r.holder}</span> · {r.value} {unit}{r.season ? ` · ${r.season}` : ""}
          </p>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ color: accent, fontWeight: 900, fontSize: 20, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{r.mine}</div>
          <div style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginTop: 2 }}>{t.you}</div>
        </div>
      </div>
      {/* progress */}
      <div style={{ marginTop: 11 }}>
        <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.max(2, pct)}%`, borderRadius: 3, background: r.broken ? G : `linear-gradient(90deg, #f97316, ${accent})`, transition: "width 0.5s" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 5 }}>
          <span style={{ color: accent, fontSize: 10, fontWeight: 700 }}>{pct}%</span>
          {!r.broken && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>{t.toGo} {remaining} {unit}</span>}
        </div>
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
    } catch { setError(true); }
    finally { setLoading(false); }
  }, [careerId]);

  // Reload whenever the club changes (a transfer pulls the new club's records,
  // generating them if needed). Watch clubName too so custom clubs — which all
  // share clubId 0 — still trigger a refresh on transfer.
  useEffect(() => { void load(); }, [load, career?.clubId, career?.clubName]);

  return (
    <div style={{ padding: "20px 16px 32px", maxWidth: 760, margin: "0 auto" }}>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>🏆 {t.title}</h2>
        <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, marginTop: 4 }}>
          {data?.clubName ? `${data.clubName} · ` : ""}{t.sub}
        </p>
      </div>

      {loading ? (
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
      ) : !data || data.records.length === 0 ? (
        <div style={{ textAlign: "center", padding: "44px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.empty}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {data.records.map((r) => <PlayerRecordCard key={r.key} r={r} lang={lang} />)}
        </div>
      )}
    </div>
  );
}
