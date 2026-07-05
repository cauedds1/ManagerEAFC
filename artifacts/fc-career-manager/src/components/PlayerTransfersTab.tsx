import { useState, useEffect, useMemo, useCallback } from "react";
import type { PlayerCareer, PlayerClubEntry } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import type { Lang } from "@/lib/i18n";
import { getSquad, getAllCachedPlayers, type SquadPlayer, type PositionPtBr } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { playerApiFetch } from "@/lib/playerApi";
import { PlayerClubTransferModal } from "@/components/PlayerClubTransferModal";
import { ClubBadge } from "@/components/PlayerMatchPickers";
import {
  fetchSquadDeltas, signTeammate, releaseTeammate, deleteSquadMember,
  type SquadDeltas, type SquadMember,
} from "@/lib/playerSquadApi";

const G = "#00e676";
const G_RGB = "0,230,118";
const MY_ID = -1;

const POS_STYLE: Record<PositionPtBr, { bg: string; color: string }> = {
  GOL: { bg: "rgba(245,158,11,0.18)", color: "#f59e0b" },
  DEF: { bg: "rgba(59,130,246,0.18)", color: "#60a5fa" },
  MID: { bg: "rgba(16,185,129,0.18)", color: "#34d399" },
  ATA: { bg: "rgba(239,68,68,0.18)", color: "#f87171" },
};

const T = {
  pt: {
    tabSelf: "Minha transferência", tabMates: "Companheiros",
    currentClub: "Clube atual", noClub: "Sem clube definido", season: "Temporada",
    selfIntro: "Confirme uma transferência sua. O elenco, as competições e as próximas partidas passam ao novo clube — mas suas partidas e estatísticas ficam preservadas no histórico.",
    changeClub: "Mudar de clube", history: "Histórico de clubes", noHistory: "Nenhuma transferência registrada",
    matesIntro: "Contrate ou venda companheiros durante a temporada. As mudanças atualizam o elenco e permanecem na próxima temporada.",
    sign: "Contratar companheiro", squad: "Elenco atual", log: "Movimentações", noLog: "Nenhuma movimentação ainda",
    createCustom: "Criar jogador manualmente", customHint: "Promovido da base ou jogador que não existe no jogo", customName: "Nome do jogador", customAge: "Idade", customPos: "Posição", customUse: "Usar este jogador",
    searchPh: "Buscar jogador para contratar…", noResults: "Nenhum jogador encontrado", searching: "Buscando…",
    origin: "De onde veio", destination: "Para onde foi", clubPh: "Ex: Real Madrid",
    type: "Tipo", fee: "Valor", feePh: "Ex: € 30M", permanent: "Definitiva", loan: "Empréstimo", free: "Livre",
    confirmSign: "Confirmar contratação", confirmRelease: "Confirmar saída", cancel: "Cancelar",
    sellOut: "Negociar saída", arrived: "Chegou", left: "Saiu", you: "Você", years: "anos", undo: "Desfazer",
    releaseTitle: "Negociar saída de", players: "jogadores", loadErr: "Não foi possível carregar o elenco",
  },
  en: {
    tabSelf: "My transfer", tabMates: "Teammates",
    currentClub: "Current club", noClub: "No club set", season: "Season",
    selfIntro: "Confirm your own transfer. The squad, competitions and upcoming matches move to the new club — but your matches and stats stay preserved in your history.",
    changeClub: "Change club", history: "Club history", noHistory: "No transfers recorded",
    matesIntro: "Sign or sell teammates during the season. Changes update the squad and carry into the next season.",
    sign: "Sign teammate", squad: "Current squad", log: "Movements", noLog: "No movements yet",
    createCustom: "Create player manually", customHint: "Academy promotion or a player that doesn't exist in the game", customName: "Player name", customAge: "Age", customPos: "Position", customUse: "Use this player",
    searchPh: "Search a player to sign…", noResults: "No players found", searching: "Searching…",
    origin: "Came from", destination: "Went to", clubPh: "e.g. Real Madrid",
    type: "Type", fee: "Fee", feePh: "e.g. €30M", permanent: "Permanent", loan: "Loan", free: "Free",
    confirmSign: "Confirm signing", confirmRelease: "Confirm departure", cancel: "Cancel",
    sellOut: "Negotiate exit", arrived: "Arrived", left: "Left", you: "You", years: "y.o.", undo: "Undo",
    releaseTitle: "Negotiate exit of", players: "players", loadErr: "Couldn't load the squad",
  },
  de: {
    tabSelf: "Mein Transfer", tabMates: "Mitspieler",
    currentClub: "Aktueller Verein", noClub: "Kein Verein", season: "Saison",
    selfIntro: "Bestätige deinen Transfer. Kader, Wettbewerbe und kommende Spiele wechseln zum neuen Verein — deine Spiele und Statistiken bleiben erhalten.",
    changeClub: "Verein wechseln", history: "Vereinshistorie", noHistory: "Keine Transfers erfasst",
    matesIntro: "Verpflichte oder verkaufe Mitspieler während der Saison. Änderungen bleiben in der nächsten Saison erhalten.",
    sign: "Mitspieler verpflichten", squad: "Aktueller Kader", log: "Bewegungen", noLog: "Noch keine Bewegungen",
    createCustom: "Spieler manuell erstellen", customHint: "Jugendspieler oder Spieler, den es im Spiel nicht gibt", customName: "Spielername", customAge: "Alter", customPos: "Position", customUse: "Diesen Spieler nutzen",
    searchPh: "Spieler zum Verpflichten suchen…", noResults: "Keine Spieler gefunden", searching: "Suche…",
    origin: "Kam von", destination: "Ging zu", clubPh: "z.B. Real Madrid",
    type: "Art", fee: "Ablöse", feePh: "z.B. 30 Mio. €", permanent: "Fest", loan: "Leihe", free: "Ablösefrei",
    confirmSign: "Verpflichtung bestätigen", confirmRelease: "Abgang bestätigen", cancel: "Abbrechen",
    sellOut: "Abgang aushandeln", arrived: "Kam", left: "Ging", you: "Du", years: "J.", undo: "Rückgängig",
    releaseTitle: "Abgang aushandeln von", players: "Spieler", loadErr: "Kader konnte nicht geladen werden",
  },
  es: {
    tabSelf: "Mi transferencia", tabMates: "Compañeros",
    currentClub: "Club actual", noClub: "Sin club", season: "Temporada",
    selfIntro: "Confirma tu transferencia. La plantilla, las competiciones y los próximos partidos pasan al nuevo club — pero tus partidos y estadísticas se conservan en tu historial.",
    changeClub: "Cambiar de club", history: "Historial de clubes", noHistory: "Sin transferencias registradas",
    matesIntro: "Ficha o vende compañeros durante la temporada. Los cambios actualizan la plantilla y continúan la próxima temporada.",
    sign: "Fichar compañero", squad: "Plantilla actual", log: "Movimientos", noLog: "Sin movimientos aún",
    createCustom: "Crear jugador manualmente", customHint: "Promovido de la cantera o jugador que no existe en el juego", customName: "Nombre del jugador", customAge: "Edad", customPos: "Posición", customUse: "Usar este jugador",
    searchPh: "Busca un jugador para fichar…", noResults: "No se encontraron jugadores", searching: "Buscando…",
    origin: "Vino de", destination: "Se fue a", clubPh: "Ej: Real Madrid",
    type: "Tipo", fee: "Valor", feePh: "Ej: € 30M", permanent: "Definitiva", loan: "Cesión", free: "Libre",
    confirmSign: "Confirmar fichaje", confirmRelease: "Confirmar salida", cancel: "Cancelar",
    sellOut: "Negociar salida", arrived: "Llegó", left: "Salió", you: "Tú", years: "años", undo: "Deshacer",
    releaseTitle: "Negociar salida de", players: "jugadores", loadErr: "No se pudo cargar la plantilla",
  },
};

interface Props {
  career: PlayerCareer | null;
  allClubs: ClubEntry[];
  lang: Lang;
  onCareerUpdated?: () => void;
}

function Photo({ src, name, size = 34, ring }: { src: string; name: string; size?: number; ring?: string }) {
  const [err, setErr] = useState(!src);
  useEffect(() => { setErr(!src); }, [src]);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", background: `rgba(${G_RGB},0.06)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {!err ? <img src={src} alt={name} style={{ width: size, height: size, objectFit: "cover" }} onError={() => setErr(true)} />
        : <svg viewBox="0 0 40 40" style={{ width: size * 0.6, color: "rgba(255,255,255,0.15)" }} fill="currentColor"><circle cx="20" cy="14" r="7" /><path d="M6 36c0-7.732 6.268-14 14-14s14 6.268 14 14H6z" /></svg>}
    </div>
  );
}

const inputSt = { width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

export function PlayerTransfersTab({ career, allClubs, lang, onCareerUpdated }: Props) {
  const t = T[lang] ?? T.pt;
  const [sub, setSub] = useState<"self" | "mates">("self");

  return (
    <div style={{ padding: 16 }}>
      {/* Sub-tab switch */}
      <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
        {(["self", "mates"] as const).map((s) => (
          <button key={s} onClick={() => setSub(s)}
            style={{ flex: 1, padding: "10px 12px", borderRadius: 12, cursor: "pointer", fontSize: 13, fontWeight: 800,
              background: sub === s ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)",
              border: sub === s ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)",
              color: sub === s ? G : "rgba(255,255,255,0.55)" }}>
            {s === "self" ? `🔁 ${t.tabSelf}` : `🤝 ${t.tabMates}`}
          </button>
        ))}
      </div>

      {sub === "self"
        ? <SelfTransfer career={career} allClubs={allClubs} lang={lang} t={t} onCareerUpdated={onCareerUpdated} />
        : <MatesTransfer career={career} allClubs={allClubs} t={t} />}
    </div>
  );
}

// ─────────────────────────── Sub-tab 1: my transfer ───────────────────────────

function SelfTransfer({ career, allClubs, lang, t, onCareerUpdated }: {
  career: PlayerCareer | null; allClubs: ClubEntry[]; lang: Lang; t: typeof T["pt"]; onCareerUpdated?: () => void;
}) {
  const [showModal, setShowModal] = useState(false);
  const [history, setHistory] = useState<PlayerClubEntry[]>([]);
  const careerId = career?.id ?? 0;

  const loadHistory = useCallback(async () => {
    if (!careerId) return;
    try {
      const { clubs } = await playerApiFetch<{ clubs: PlayerClubEntry[] }>(`/player/${careerId}/clubs`);
      setHistory([...clubs].reverse());
    } catch { /* ignore */ }
  }, [careerId]);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Current club card */}
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", borderRadius: 16, background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.16)` }}>
        {career?.clubLogo
          ? <img src={proxyImageUrl(career.clubLogo)} alt="" style={{ width: 48, height: 48, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
          : <div style={{ width: 48, height: 48, borderRadius: 12, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>⚽</div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: "0.15em", textTransform: "uppercase", color: G, marginBottom: 4 }}>{t.currentClub}</p>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>{career?.clubName || t.noClub}</h3>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 4 }}>
            {career?.clubLeague ? `${career.clubLeague} · ` : ""}{t.season} {career?.currentSeason ?? "—"}
          </p>
        </div>
      </div>

      <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 12.5, lineHeight: 1.55 }}>{t.selfIntro}</p>

      <button onClick={() => setShowModal(true)} disabled={!career}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "13px", borderRadius: 13, cursor: career ? "pointer" : "default", fontSize: 14, fontWeight: 800, background: G, color: "#09090f", border: "none", boxShadow: `0 4px 16px rgba(${G_RGB},0.3)`, opacity: career ? 1 : 0.5 }}>
        <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>
        {t.changeClub}
      </button>

      {/* Transfer history timeline */}
      <div>
        <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 10 }}>{t.history}</p>
        {history.length === 0 ? (
          <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 13, padding: "16px 0", textAlign: "center" }}>{t.noHistory}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {history.map((h) => (
              <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                {h.clubLogo
                  ? <img src={proxyImageUrl(h.clubLogo)} alt="" style={{ width: 32, height: 32, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
                  : <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(255,255,255,0.05)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>⚽</div>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ color: "white", fontWeight: 700, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.clubName}</p>
                  <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 2 }}>
                    {h.startSeason}{h.endSeason ? ` — ${h.endSeason}` : " — •"}{h.leagueName ? ` · ${h.leagueName}` : ""}
                  </p>
                </div>
                {(h.transferType || h.transferFee) && (
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    {h.transferType && <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600 }}>{h.transferType}</p>}
                    {h.transferFee && <p style={{ color: G, fontSize: 12, fontWeight: 800 }}>{h.transferFee}</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && career && (
        <PlayerClubTransferModal
          career={career}
          allClubs={allClubs}
          lang={lang}
          onClose={() => setShowModal(false)}
          onTransferred={() => { setShowModal(false); onCareerUpdated?.(); void loadHistory(); }}
        />
      )}
    </div>
  );
}

// ─────────────────────────── Sub-tab 2: teammates ───────────────────────────

type ReleaseTarget = { player: SquadPlayer } | null;

function MatesTransfer({ career, allClubs, t }: {
  career: PlayerCareer | null; allClubs: ClubEntry[]; t: typeof T["pt"];
}) {
  const careerId = career?.id ?? 0;
  const clubId = career?.clubId ?? 0;
  const clubName = career?.clubName ?? "";
  const hasClub = clubId > 0 || clubName.trim().length > 0;
  const season = career?.currentSeason;

  const [base, setBase] = useState<SquadPlayer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [deltas, setDeltas] = useState<SquadDeltas>({ added: [], removedIds: [], members: [] });

  const [signing, setSigning] = useState(false);
  const [release, setRelease] = useState<ReleaseTarget>(null);

  const refetchDeltas = useCallback(async () => {
    if (!careerId || !hasClub) { setDeltas({ added: [], removedIds: [], members: [] }); return; }
    setDeltas(await fetchSquadDeltas(careerId, clubId, clubName));
  }, [careerId, clubId, clubName, hasClub]);

  useEffect(() => {
    if (!clubId || clubId <= 0) { setBase([]); return; }
    let cancelled = false;
    setLoading(true); setError(false);
    getSquad(clubId, clubName)
      .then((r) => { if (!cancelled) setBase(r.players.filter((p) => p.id !== MY_ID)); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [clubId, clubName]);

  useEffect(() => { void refetchDeltas(); }, [refetchDeltas]);

  const removedSet = useMemo(() => new Set(deltas.removedIds), [deltas.removedIds]);
  const squad = useMemo(() => {
    const baseIds = new Set(base.map((p) => p.id));
    const liveBase = base.filter((p) => !removedSet.has(p.id));
    const extras = deltas.added.filter((p) => !baseIds.has(p.id));
    return [...liveBase, ...extras].sort((a, b) => a.name.localeCompare(b.name));
  }, [base, deltas.added, removedSet]);

  const onSigned = useCallback(() => { setSigning(false); void refetchDeltas(); }, [refetchDeltas]);
  const onReleased = useCallback(() => { setRelease(null); void refetchDeltas(); }, [refetchDeltas]);

  const undo = useCallback(async (m: SquadMember) => {
    await deleteSquadMember(careerId, m.id);
    void refetchDeltas();
  }, [careerId, refetchDeltas]);

  if (!hasClub) {
    return <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, textAlign: "center", padding: "40px 0" }}>{t.noClub}</p>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 12.5, lineHeight: 1.55 }}>{t.matesIntro}</p>

      <button onClick={() => setSigning(true)}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px", borderRadius: 12, cursor: "pointer", fontSize: 13.5, fontWeight: 800, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G }}>
        <span style={{ fontSize: 16, lineHeight: 1 }}>+</span> {t.sign}
      </button>

      {/* Movements log */}
      <div>
        <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 10 }}>{t.log} ({deltas.members.length})</p>
        {deltas.members.length === 0 ? (
          <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 13, padding: "10px 0", textAlign: "center" }}>{t.noLog}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {[...deltas.members].sort((a, b) => b.createdAt - a.createdAt).map((m) => {
              const inbound = m.kind === "added";
              const place = inbound ? m.origin : m.destination;
              return (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 11, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <span style={{ fontSize: 13, flexShrink: 0 }}>{inbound ? "🟢" : "🔴"}</span>
                  <Photo src={proxyImageUrl(m.photo)} name={m.name} size={28} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</p>
                    <p style={{ color: inbound ? G : "#f87171", fontSize: 10.5, marginTop: 1 }}>
                      {inbound ? t.arrived : t.left}{place ? ` · ${inbound ? "←" : "→"} ${place}` : ""}{m.transferFee ? ` · ${m.transferFee}` : ""}
                    </p>
                  </div>
                  <button onClick={() => void undo(m)} title={t.undo} style={{ flexShrink: 0, padding: "4px 9px", borderRadius: 7, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>↺</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Current squad → click to negotiate an exit */}
      <div>
        <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.4)", marginBottom: 10 }}>{t.squad} ({squad.length})</p>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 28 }}><div style={{ width: 22, height: 22, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" /></div>
        ) : error ? (
          <p style={{ color: "rgba(248,113,113,0.7)", fontSize: 13, textAlign: "center", padding: "16px 0" }}>{t.loadErr}</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
            {squad.map((p) => {
              const pos = POS_STYLE[p.positionPtBr] ?? POS_STYLE.MID;
              return (
                <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "7px 10px", borderRadius: 11, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <Photo src={proxyImageUrl(p.photo)} name={p.name} size={32} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                    {p.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5 }}>{p.age} {t.years}</p>}
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: pos.bg, color: pos.color, flexShrink: 0 }}>{p.positionPtBr}</span>
                  <button onClick={() => setRelease({ player: p })} title={t.sellOut} style={{ flexShrink: 0, width: 24, height: 24, borderRadius: 7, background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", cursor: "pointer", fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center" }}>→</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {signing && (
        <SignModal careerId={careerId} clubId={clubId} clubName={clubName} season={season} rosterIds={new Set(squad.map((p) => p.id))} clubs={allClubs} t={t} onClose={() => setSigning(false)} onSigned={onSigned} />
      )}
      {release && (
        <ReleaseModal careerId={careerId} clubId={clubId} clubName={clubName} season={season} player={release.player} clubs={allClubs} t={t} onClose={() => setRelease(null)} onReleased={onReleased} />
      )}
    </div>
  );
}

// ─────────────────────────── Sign modal (search + origin) ───────────────────────────

function SignModal({ careerId, clubId, clubName, season, rosterIds, clubs, t, onClose, onSigned }: {
  careerId: number; clubId: number; clubName: string; season?: string; rosterIds: Set<number>; clubs: ClubEntry[]; t: typeof T["pt"];
  onClose: () => void; onSigned: () => void;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SquadPlayer[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<SquadPlayer | null>(null);
  // Manual creation — academy promotions / players missing from the game DB.
  const [showCreate, setShowCreate] = useState(false);
  const [cName, setCName] = useState("");
  const [cAge, setCAge] = useState("");
  const [cPos, setCPos] = useState<PositionPtBr>("MID");
  const useCustomPlayer = () => {
    const name = (cName || search).trim();
    if (!name) return;
    const group = cPos === "GOL" ? "Goalkeeper" : cPos === "DEF" ? "Defender" : cPos === "ATA" ? "Attacker" : "Midfielder";
    // Unique NEGATIVE external id so custom players never collide with real
    // API player ids (and -1 is reserved for the user's own athlete).
    const id = -(1000 + (Date.now() % 1_000_000_000));
    setPicked({ id, name, age: parseInt(cAge, 10) || 0, position: group, positionPtBr: cPos, photo: "" });
    setShowCreate(false);
  };
  const [origin, setOrigin] = useState("");
  const [type, setType] = useState<"permanent" | "loan" | "free">("permanent");
  const [fee, setFee] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = search.trim();
    if (picked || q.length < 2) { setResults([]); setBusy(false); return; }
    let cancelled = false;
    setBusy(true);
    const lower = q.toLowerCase();
    const local = getAllCachedPlayers().filter((p) => p.name.toLowerCase().includes(lower)).slice(0, 25);
    setResults(local.filter((p) => !rosterIds.has(p.id)).slice(0, 12));
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/players/search?q=${encodeURIComponent(q)}`);
          if (!res.ok || cancelled) return;
          const data = (await res.json()) as { players?: SquadPlayer[] };
          const remote = (data.players ?? []).map((p) => ({ ...p, photo: p.photo || (p.id > 0 ? `https://media.api-sports.io/football/players/${p.id}.png` : "") }));
          const merged = new Map<number, SquadPlayer>();
          for (const p of [...local, ...remote]) if (!rosterIds.has(p.id)) merged.set(p.id, p);
          if (!cancelled) setResults(Array.from(merged.values()).slice(0, 12));
        } catch { /* ignore */ }
        finally { if (!cancelled) setBusy(false); }
      })();
    }, 280);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [search, picked, rosterIds]);

  const confirm = async () => {
    if (!picked) return;
    setSaving(true);
    await signTeammate(careerId, clubId, clubName, { ...picked, photo: proxyImageUrl(picked.photo) }, {
      origin: origin.trim(), transferType: type === "permanent" ? t.permanent : type === "loan" ? t.loan : t.free,
      transferFee: type === "free" ? "" : fee.trim(), season,
    });
    setSaving(false);
    onSigned();
  };

  return (
    <Modal title={`+ ${t.sign}`} onClose={onClose}>
      {!picked ? (
        <>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t.searchPh} autoFocus style={inputSt} />

          {/* Manual creation — for academy promotions / players not in the game DB */}
          {!showCreate ? (
            <button onClick={() => { setShowCreate(true); setCName(search.trim()); }}
              style={{ width: "100%", marginTop: 8, padding: "9px 12px", borderRadius: 10, textAlign: "left", cursor: "pointer", background: "rgba(255,255,255,0.03)", border: "1px dashed rgba(255,255,255,0.18)", color: "rgba(255,255,255,0.5)", fontSize: 12 }}>
              ＋ <span style={{ fontWeight: 700 }}>{t.createCustom}</span>
              <span style={{ display: "block", fontSize: 10.5, color: "rgba(255,255,255,0.3)", marginTop: 2 }}>{t.customHint}</span>
            </button>
          ) : (
            <div style={{ marginTop: 8, padding: "12px", borderRadius: 12, background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", flexDirection: "column", gap: 9 }}>
              <div>
                <label style={labelSt}>{t.customName}</label>
                <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Ex: João Silva" style={inputSt} autoFocus />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <label style={labelSt}>{t.customPos}</label>
                  <div style={{ display: "flex", gap: 5 }}>
                    {(["GOL", "DEF", "MID", "ATA"] as PositionPtBr[]).map((pp) => (
                      <button key={pp} onClick={() => setCPos(pp)} style={{ flex: 1, padding: "8px 4px", borderRadius: 8, cursor: "pointer", fontSize: 11, fontWeight: 700, background: cPos === pp ? POS_STYLE[pp].bg : "rgba(255,255,255,0.04)", border: cPos === pp ? `1.5px solid ${POS_STYLE[pp].color}66` : "1px solid rgba(255,255,255,0.08)", color: cPos === pp ? POS_STYLE[pp].color : "rgba(255,255,255,0.4)" }}>{pp}</button>
                    ))}
                  </div>
                </div>
                <div style={{ width: 72 }}>
                  <label style={labelSt}>{t.customAge}</label>
                  <input value={cAge} onChange={(e) => setCAge(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="18" inputMode="numeric" className="no-number-spin" style={inputSt} />
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setShowCreate(false)} style={{ flex: 1, padding: "9px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
                <button onClick={useCustomPlayer} disabled={!(cName || search).trim()} style={{ flex: 2, padding: "9px", borderRadius: 9, background: G, color: "#09090f", fontSize: 12, fontWeight: 800, border: "none", cursor: "pointer", opacity: (cName || search).trim() ? 1 : 0.5 }}>{t.customUse}</button>
              </div>
            </div>
          )}

          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 5, maxHeight: 320, overflowY: "auto" }}>
            {search.trim().length >= 2 && results.length === 0 ? (
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, padding: "8px 4px" }}>{busy ? t.searching : t.noResults}</p>
            ) : results.map((p) => {
              const pos = POS_STYLE[p.positionPtBr] ?? POS_STYLE.MID;
              return (
                <button key={p.id} onClick={() => setPicked(p)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer", textAlign: "left", width: "100%" }}>
                  <Photo src={proxyImageUrl(p.photo)} name={p.name} size={32} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</p>
                    {p.age > 0 && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10.5 }}>{p.age} {t.years}</p>}
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: pos.bg, color: pos.color, flexShrink: 0 }}>{p.positionPtBr}</span>
                  <span style={{ color: G, fontSize: 18, fontWeight: 700, flexShrink: 0, lineHeight: 1 }}>+</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Photo src={proxyImageUrl(picked.photo)} name={picked.name} size={40} ring={G} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ color: "white", fontWeight: 800, fontSize: 15 }}>{picked.name}</p>
              <button onClick={() => setPicked(null)} style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, background: "none", border: "none", cursor: "pointer", padding: 0 }}>← {t.cancel}</button>
            </div>
          </div>
          <div>
            <label style={labelSt}>{t.origin}</label>
            <ClubAutocomplete value={origin} onChange={setOrigin} clubs={clubs} placeholder={t.clubPh} />
          </div>
          <TypeFee type={type} setType={setType} fee={fee} setFee={setFee} t={t} />
          <button onClick={() => void confirm()} disabled={saving} style={primaryBtn(saving)}>{saving ? "…" : t.confirmSign}</button>
        </div>
      )}
    </Modal>
  );
}

// ─────────────────────────── Release modal (destination) ───────────────────────────

function ReleaseModal({ careerId, clubId, clubName, season, player, clubs, t, onClose, onReleased }: {
  careerId: number; clubId: number; clubName: string; season?: string; player: SquadPlayer; clubs: ClubEntry[]; t: typeof T["pt"];
  onClose: () => void; onReleased: () => void;
}) {
  const [dest, setDest] = useState("");
  const [type, setType] = useState<"permanent" | "loan" | "free">("permanent");
  const [fee, setFee] = useState("");
  const [saving, setSaving] = useState(false);

  const confirm = async () => {
    setSaving(true);
    await releaseTeammate(careerId, clubId, clubName, { ...player, photo: proxyImageUrl(player.photo) }, {
      destination: dest.trim(), transferType: type === "permanent" ? t.permanent : type === "loan" ? t.loan : t.free,
      transferFee: type === "free" ? "" : fee.trim(), season,
    });
    setSaving(false);
    onReleased();
  };

  return (
    <Modal title={`${t.releaseTitle} ${player.name}`} onClose={onClose}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Photo src={proxyImageUrl(player.photo)} name={player.name} size={40} />
          <p style={{ color: "white", fontWeight: 800, fontSize: 15 }}>{player.name}</p>
        </div>
        <div>
          <label style={labelSt}>{t.destination}</label>
          <ClubAutocomplete value={dest} onChange={setDest} clubs={clubs} placeholder={t.clubPh} />
        </div>
        <TypeFee type={type} setType={setType} fee={fee} setFee={setFee} t={t} />
        <button onClick={() => void confirm()} disabled={saving} style={{ ...primaryBtn(saving), background: "#f87171", color: "#1a0606", boxShadow: "0 4px 16px rgba(248,113,113,0.3)" }}>{saving ? "…" : t.confirmRelease}</button>
      </div>
    </Modal>
  );
}

// ─────────────────────────── shared bits ───────────────────────────

const labelSt = { color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" as const, display: "block", marginBottom: 6 };

// Funnel club picker — narrows the team list as you type, exactly like the
// manager's transfer flow (name + league match, badge + name + league rows).
function ClubAutocomplete({ value, onChange, clubs, placeholder }: {
  value: string; onChange: (v: string) => void; clubs: ClubEntry[]; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const suggestions = useMemo(() => {
    if (!open) return [];
    const q = value.toLowerCase().trim();
    const list = q
      ? clubs.filter((c) => c.name.toLowerCase().includes(q) || (c.league ?? "").toLowerCase().includes(q))
      : clubs;
    return list.slice(0, 8);
  }, [value, open, clubs]);

  return (
    <div style={{ position: "relative" }}>
      <input
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder={placeholder}
        style={inputSt}
      />
      {open && suggestions.length > 0 && (
        <div style={{ position: "absolute", zIndex: 50, left: 0, right: 0, marginTop: 4, borderRadius: 14, overflow: "hidden", maxHeight: 260, overflowY: "auto", background: "rgba(12,12,18,0.98)", border: "1px solid rgba(255,255,255,0.1)", backdropFilter: "blur(20px)", boxShadow: "0 18px 50px rgba(0,0,0,0.55)" }}>
          {suggestions.map((club) => (
            <button
              key={club.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChange(club.name); setOpen(false); }}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 11, padding: "9px 13px", background: "transparent", border: "none", cursor: "pointer", textAlign: "left" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.05)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <ClubBadge src={club.logo || null} name={club.name} size={24} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ color: "white", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{club.name}</p>
                {club.league && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{club.league}</p>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function primaryBtn(saving: boolean): React.CSSProperties {
  return { width: "100%", padding: 12, borderRadius: 12, background: G, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: saving ? "default" : "pointer", border: "none", opacity: saving ? 0.6 : 1, boxShadow: `0 4px 16px rgba(${G_RGB},0.3)` };
}

function TypeFee({ type, setType, fee, setFee, t }: {
  type: "permanent" | "loan" | "free"; setType: (v: "permanent" | "loan" | "free") => void; fee: string; setFee: (v: string) => void; t: typeof T["pt"];
}) {
  const label = (id: "permanent" | "loan" | "free") => id === "permanent" ? t.permanent : id === "loan" ? t.loan : t.free;
  return (
    <>
      <div>
        <label style={labelSt}>{t.type}</label>
        <div style={{ display: "flex", gap: 8 }}>
          {(["permanent", "loan", "free"] as const).map((id) => {
            const sel = type === id;
            return (
              <button key={id} onClick={() => setType(id)} style={{ flex: 1, padding: "9px 6px", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, background: sel ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: sel ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: sel ? G : "rgba(255,255,255,0.55)" }}>{label(id)}</button>
            );
          })}
        </div>
      </div>
      {type !== "free" && (
        <div>
          <label style={labelSt}>{t.fee}</label>
          <input value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t.feePh} style={inputSt} />
        </div>
      )}
    </>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.78)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "22px 20px", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 16 }}>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h3>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
