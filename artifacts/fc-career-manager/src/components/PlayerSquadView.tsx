import { useState, useEffect, useMemo } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { getSquad, type SquadPlayer, type SquadResult, type PositionPtBr, type PositionGroup } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { FootballPitch } from "@/components/FootballPitch";
import { FORMATION_GROUPS, DEFAULT_FORMATION, type FormationKey } from "@/lib/formations";

const G = "#00e676";
const G_RGB = "0,230,118";
const GOLD = "#ffd24a";
const GOLD_RGB = "255,210,74";
const MY_ID = -1;

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

const SECTORS: PositionPtBr[] = ["GOL", "DEF", "MID", "ATA"];

// Career position (GK/CB/…/ST) → squad sector.
const POS_MAP: Record<string, { group: PositionGroup; pt: PositionPtBr }> = {
  GK: { group: "Goalkeeper", pt: "GOL" },
  CB: { group: "Defender", pt: "DEF" }, LB: { group: "Defender", pt: "DEF" }, RB: { group: "Defender", pt: "DEF" },
  CDM: { group: "Midfielder", pt: "MID" }, CM: { group: "Midfielder", pt: "MID" }, CAM: { group: "Midfielder", pt: "MID" },
  LW: { group: "Attacker", pt: "ATA" }, RW: { group: "Attacker", pt: "ATA" }, CF: { group: "Attacker", pt: "ATA" }, ST: { group: "Attacker", pt: "ATA" },
};

const T = {
  pt: { heading: "Elenco", players: "jogadores", years: "anos", noClub: "Selecione um clube ao criar a carreira para ver o elenco", empty: "Nenhum jogador encontrado para este clube", loadErr: "Não foi possível carregar o elenco", you: "Você", pitch: "Campinho", list: "Lista", formation: "Formação", GOL: "Goleiros", DEF: "Defensores", MID: "Meio-campistas", ATA: "Atacantes" },
  en: { heading: "Squad", players: "players", years: "y.o.", noClub: "Pick a club when creating the career to see the squad", empty: "No players found for this club", loadErr: "Couldn't load the squad", you: "You", pitch: "Pitch", list: "List", formation: "Formation", GOL: "Goalkeepers", DEF: "Defenders", MID: "Midfielders", ATA: "Forwards" },
  de: { heading: "Kader", players: "Spieler", years: "J.", noClub: "Wähle bei der Karriereerstellung einen Verein, um den Kader zu sehen", empty: "Keine Spieler für diesen Verein gefunden", loadErr: "Kader konnte nicht geladen werden", you: "Du", pitch: "Spielfeld", list: "Liste", formation: "Formation", GOL: "Torhüter", DEF: "Abwehr", MID: "Mittelfeld", ATA: "Angriff" },
  es: { heading: "Plantilla", players: "jugadores", years: "años", noClub: "Elige un club al crear la carrera para ver la plantilla", empty: "No se encontraron jugadores para este club", loadErr: "No se pudo cargar la plantilla", you: "Tú", pitch: "Campo", list: "Lista", formation: "Formación", GOL: "Porteros", DEF: "Defensas", MID: "Centrocampistas", ATA: "Delanteros" },
};

function PlayerPhoto({ src, name, size = 38, ring }: { src: string; name: string; size?: number; ring?: string }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(!src);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!error ? (
        <img src={src} alt={name} style={{ width: size, height: size, objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity 0.2s" }} onLoad={() => setLoaded(true)} onError={() => setError(true)} />
      ) : (
        <svg viewBox="0 0 40 40" style={{ width: size * 0.62, height: size * 0.62, color: "rgba(255,255,255,0.15)" }} fill="currentColor">
          <circle cx="20" cy="14" r="7" />
          <path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" />
        </svg>
      )}
    </div>
  );
}

function PlayerRow({ player, years, me, youLabel }: { player: SquadPlayer; years: string; me?: boolean; youLabel: string }) {
  const pos = POS_STYLE[player.positionPtBr] ?? POS_STYLE.MID;
  if (me) {
    return (
      <div style={{
        gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 13, padding: "13px 16px", borderRadius: 16,
        background: `linear-gradient(135deg, rgba(${GOLD_RGB},0.2), rgba(${GOLD_RGB},0.05))`,
        border: `2px solid rgba(${GOLD_RGB},0.6)`, boxShadow: `0 0 26px rgba(${GOLD_RGB},0.2)`,
      }}>
        <PlayerPhoto src={player.photo} name={player.name} size={50} ring={GOLD} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "white", fontSize: 16, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</span>
            <span style={{ fontSize: 9.5, fontWeight: 900, color: "#1a1206", background: GOLD, padding: "2px 8px", borderRadius: 6, flexShrink: 0, textTransform: "uppercase", letterSpacing: "0.06em", boxShadow: `0 0 12px rgba(${GOLD_RGB},0.5)` }}>★ {youLabel}</span>
          </div>
          {player.age > 0 && <p style={{ color: `rgba(${GOLD_RGB},0.75)`, fontSize: 12, marginTop: 3, fontWeight: 600 }}>{player.age} {years}</p>}
        </div>
        <span style={{ fontSize: 13, fontWeight: 800, padding: "4px 11px", borderRadius: 8, background: `rgba(${GOLD_RGB},0.18)`, color: GOLD, flexShrink: 0, border: `1px solid rgba(${GOLD_RGB},0.4)` }}>{player.positionPtBr}</span>
      </div>
    );
  }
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
  const [view, setView] = useState<"pitch" | "list">("pitch");
  const [formation, setFormation] = useState<FormationKey>(DEFAULT_FORMATION);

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

  // The user's own player joins their club's squad automatically.
  const myPlayer = useMemo<SquadPlayer | null>(() => {
    if (!career?.playerName) return null;
    const m = POS_MAP[career.position ?? ""] ?? { group: "Midfielder" as PositionGroup, pt: "MID" as PositionPtBr };
    const age = career.birthYear ? new Date().getFullYear() - career.birthYear : 0;
    return { id: MY_ID, name: career.playerName, age, position: m.group, positionPtBr: m.pt, photo: career.photo ?? "" };
  }, [career?.playerName, career?.position, career?.birthYear, career?.photo]);

  const allPlayers = useMemo<SquadPlayer[]>(() => {
    const base = squad?.players ?? [];
    return myPlayer ? [myPlayer, ...base.filter((p) => p.id !== MY_ID)] : base;
  }, [squad, myPlayer]);

  const grouped = useMemo(() => {
    const map: Record<PositionPtBr, SquadPlayer[]> = { GOL: [], DEF: [], MID: [], ATA: [] };
    for (const p of allPlayers) (map[p.positionPtBr] ?? map.MID).push(p);
    return map;
  }, [allPlayers]);

  const total = allPlayers.length;
  const hasClub = clubId > 0;

  return (
    <div style={{ padding: "20px 16px 32px" }}>
      {/* Club header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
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
        {/* View toggle */}
        <div style={{ display: "flex", borderRadius: 10, overflow: "hidden", border: "1px solid rgba(255,255,255,0.08)", flexShrink: 0 }}>
          {(["pitch", "list"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} style={{ padding: "6px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer", border: "none", background: view === v ? G : "transparent", color: view === v ? "#09090f" : "rgba(255,255,255,0.4)" }}>
              {v === "pitch" ? t.pitch : t.list}
            </button>
          ))}
        </div>
      </div>

      {!hasClub && !myPlayer ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(255,255,255,0.3)", fontSize: 13 }}>{t.noClub}</div>
      ) : loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <div style={{ width: 26, height: 26, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : error ? (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "rgba(248,113,113,0.7)", fontSize: 13 }}>{t.loadErr}</div>
      ) : view === "pitch" ? (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, flexShrink: 0 }}>{t.formation}</span>
            <select value={formation} onChange={(e) => setFormation(e.target.value as FormationKey)} style={{ flex: 1, padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 13, outline: "none", colorScheme: "dark" }}>
              {FORMATION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label} style={{ background: "#0c0c14" }}>
                  {group.formations.map((f) => <option key={f.key} value={f.key} style={{ background: "#0c0c14" }}>{f.label}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div style={{ height: "min(56vh, 440px)", display: "flex", justifyContent: "center" }}>
            <FootballPitch players={allPlayers} formation={formation} highlightedPlayerId={MY_ID} className="h-full w-auto" />
          </div>
        </div>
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
                  {list.map((p) => <PlayerRow key={p.id} player={p} years={t.years} me={p.id === MY_ID} youLabel={t.you} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
