import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type SquadResult, type PositionPtBr } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";

const G = "#00e676";
const G_RGB = "0,230,118";

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

const SECTORS: PositionPtBr[] = ["GOL", "DEF", "MID", "ATA"];

const T = {
  pt: { heading: "Elenco", players: "jogadores", years: "anos", noClub: "Selecione um clube ao criar a carreira para ver o elenco", empty: "Nenhum jogador encontrado para este clube", loadErr: "Não foi possível carregar o elenco", GOL: "Goleiros", DEF: "Defensores", MID: "Meio-campistas", ATA: "Atacantes" },
  en: { heading: "Squad", players: "players", years: "y.o.", noClub: "Pick a club when creating the career to see the squad", empty: "No players found for this club", loadErr: "Couldn't load the squad", GOL: "Goalkeepers", DEF: "Defenders", MID: "Midfielders", ATA: "Forwards" },
  de: { heading: "Kader", players: "Spieler", years: "J.", noClub: "Wähle bei der Karriereerstellung einen Verein, um den Kader zu sehen", empty: "Keine Spieler für diesen Verein gefunden", loadErr: "Kader konnte nicht geladen werden", GOL: "Torhüter", DEF: "Abwehr", MID: "Mittelfeld", ATA: "Angriff" },
  es: { heading: "Plantilla", players: "jugadores", years: "años", noClub: "Elige un club al crear la carrera para ver la plantilla", empty: "No se encontraron jugadores para este club", loadErr: "No se pudo cargar la plantilla", GOL: "Porteros", DEF: "Defensas", MID: "Centrocampistas", ATA: "Delanteros" },
};

function PlayerPhoto({ src, name }: { src: string; name: string }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(!src);
  return (
    <div style={{ width: 38, height: 38, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)` }}>
      {!error ? (
        <img src={src} alt={name} style={{ width: 38, height: 38, objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity 0.2s" }} onLoad={() => setLoaded(true)} onError={() => setError(true)} />
      ) : (
        <svg viewBox="0 0 40 40" style={{ width: 24, height: 24, color: "rgba(255,255,255,0.15)" }} fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
        </svg>
      )}
    </div>
  );
}

function PlayerRow({ player, years }: { player: SquadPlayer; years: string }) {
  const pos = POS_STYLE[player.positionPtBr] ?? POS_STYLE.MID;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <PlayerPhoto src={player.photo} name={player.name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ color: "white", fontSize: 13, fontWeight: 600, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</p>
        {player.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 11, marginTop: 2 }}>{player.age} {years}</p>}
      </div>
      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: pos.bg, color: pos.color, flexShrink: 0 }}>{player.positionPtBr}</span>
      {player.number != null && <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 11, fontFamily: "monospace", width: 22, textAlign: "right", flexShrink: 0 }}>#{player.number}</span>}
    </div>
  );
}

interface Props { career: PlayerCareer | null; lang: Lang; }

export function PlayerSquadView({ career, lang }: Props) {
  const t = T[lang] ?? T.pt;
  const [squad, setSquad] = useState<SquadResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const clubId = career?.clubId ?? 0;
  const clubName = career?.clubName ?? "";

  useEffect(() => {
    if (!clubId || clubId <= 0) { setSquad(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(false);
    getSquad(clubId, clubName)
      .then((res) => { if (!cancelled) setSquad(res); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [clubId, clubName]);

  const grouped = useMemo(() => {
    const map: Record<PositionPtBr, SquadPlayer[]> = { GOL: [], DEF: [], MID: [], ATA: [] };
    for (const p of squad?.players ?? []) (map[p.positionPtBr] ?? map.MID).push(p);
    return map;
  }, [squad]);

  const total = squad?.players.length ?? 0;

  return (
    <div style={{ padding: "20px 16px 32px" }}>
      {/* Club header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
        {career?.clubLogo ? (
          <img src={proxyImageUrl(career.clubLogo)} alt="" style={{ width: 40, height: 40, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
        ) : (
          <div style={{ width: 40, height: 40, borderRadius: 10, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>⚽</div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>{clubName || t.heading}</h2>
          <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 4 }}>
            {career?.clubLeague ? `${career.clubLeague} · ` : ""}{total > 0 ? `${total} ${t.players}` : t.heading}
          </p>
        </div>
      </div>

      {!clubId || clubId <= 0 ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.noClub}</div>
      ) : loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(248,113,113,0.7)", fontSize: 13 }}>{t.loadErr}</div>
      ) : total === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.empty}</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {SECTORS.map((sector) => {
            const list = grouped[sector];
            if (list.length === 0) return null;
            const ps = POS_STYLE[sector];
            return (
              <div key={sector}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: ps.color }}>{t[sector]}</span>
                  <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)" }}>({list.length})</span>
                  <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.05)" }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
                  {list.map((p) => <PlayerRow key={p.id} player={p} years={t.years} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
