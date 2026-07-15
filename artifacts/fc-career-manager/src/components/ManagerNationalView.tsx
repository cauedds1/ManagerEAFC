import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import type { Career } from "@/types/career";
import type { MatchRecord } from "@/types/match";
import type { Lang } from "@/lib/i18n";
import { getSquad, getAllCachedPlayers, type SquadPlayer, type PositionPtBr } from "@/lib/squadCache";
import { proxyImageUrl } from "@/lib/proxyImage";
import { FootballPitch, pickBestEleven } from "@/components/FootballPitch";
import { DEFAULT_FORMATION, getFormationGroupsByLang, getFormationLabel, type FormationKey } from "@/lib/formations";
import { getNationalMatches, addNationalMatch, updateNationalMatch, deleteNationalMatch, generateMatchId } from "@/lib/matchStorage";
import { putCareerData, loadCareerData } from "@/lib/apiStorage";
import { RegistrarPartidaModal } from "@/components/RegistrarPartidaModal";
import { setAppPath, subscribePath } from "@/lib/routeSync";

const SKY = "#38bdf8";
const SKY_RGB = "56,189,248";

// ─── Persistence: call-ups + lineup, per career (local + server mirror) ──────
interface NatSquadData {
  added: SquadPlayer[];
  removedIds: number[];
  lineup?: { formation: FormationKey; starterIds: (number | null)[] };
}
const EMPTY: NatSquadData = { added: [], removedIds: [] };
const natKey = (careerId: string) => `fc-career-manager-natsquad-${careerId}`;

function loadLocalNatSquad(careerId: string): NatSquadData | null {
  try { const raw = localStorage.getItem(natKey(careerId)); return raw ? (JSON.parse(raw) as NatSquadData) : null; } catch { return null; }
}
function saveNatSquad(careerId: string, data: NatSquadData): void {
  try { localStorage.setItem(natKey(careerId), JSON.stringify(data)); } catch { /* quota */ }
  void putCareerData(careerId, "national_squad", data);
}

const L: Record<Lang, Record<string, string>> = {
  pt: { elenco: "Elenco", partidas: "Partidas", callUp: "Convocar jogadores", createPlayer: "Criar jogador", searchPh: "Buscar jogador… (ex: Vini Jr)", noResults: "Nenhum jogador encontrado.", players: "convocados", register: "Registrar partida", noMatches: "Nenhuma partida da seleção ainda", noMatchesSub: "Registre a primeira partida no comando da seleção", deleteConfirm: "Excluir esta partida?", formation: "Formação", manage: "Gerenciar seleção", name: "Nome", position: "Posição", age: "Idade", overall: "Overall (opcional)", photo: "URL da foto (opcional)", create: "Criar", cancel: "Cancelar", remove: "Remover", done: "Concluir", edit: "Editar elenco", starters: "TITULARES (11)", bench: "Reservas", emptySquad: "Nenhum convocado ainda — use Convocar jogadores ou Criar jogador.", loading: "Carregando elenco…" },
  en: { elenco: "Squad", partidas: "Matches", callUp: "Call up players", createPlayer: "Create player", searchPh: "Search player… (e.g. Vini Jr)", noResults: "No players found.", players: "called up", register: "Register match", noMatches: "No national-team matches yet", noMatchesSub: "Register your first match in charge", deleteConfirm: "Delete this match?", formation: "Formation", manage: "Manage team", name: "Name", position: "Position", age: "Age", overall: "Overall (optional)", photo: "Photo URL (optional)", create: "Create", cancel: "Cancel", remove: "Remove", done: "Done", edit: "Edit squad", starters: "STARTERS (11)", bench: "Bench", emptySquad: "No call-ups yet — use Call up players or Create player.", loading: "Loading squad…" },
  de: { elenco: "Kader", partidas: "Spiele", callUp: "Spieler nominieren", createPlayer: "Spieler erstellen", searchPh: "Spieler suchen…", noResults: "Keine Spieler gefunden.", players: "nominiert", register: "Spiel erfassen", noMatches: "Noch keine Länderspiele", noMatchesSub: "Erfasse dein erstes Spiel als Nationaltrainer", deleteConfirm: "Dieses Spiel löschen?", formation: "Formation", manage: "Team verwalten", name: "Name", position: "Position", age: "Alter", overall: "Overall (optional)", photo: "Foto-URL (optional)", create: "Erstellen", cancel: "Abbrechen", remove: "Entfernen", done: "Fertig", edit: "Kader bearbeiten", starters: "STARTELF (11)", bench: "Bank", emptySquad: "Noch keine Nominierungen — nutze Spieler nominieren oder Spieler erstellen.", loading: "Lade Kader…" },
  es: { elenco: "Plantilla", partidas: "Partidos", callUp: "Convocar jugadores", createPlayer: "Crear jugador", searchPh: "Buscar jugador…", noResults: "No se encontraron jugadores.", players: "convocados", register: "Registrar partido", noMatches: "Aún no hay partidos de la selección", noMatchesSub: "Registra tu primer partido al mando", deleteConfirm: "¿Eliminar este partido?", formation: "Formación", manage: "Gestionar selección", name: "Nombre", position: "Posición", age: "Edad", overall: "Overall (opcional)", photo: "URL de foto (opcional)", create: "Crear", cancel: "Cancelar", remove: "Quitar", done: "Listo", edit: "Editar plantilla", starters: "TITULARES (11)", bench: "Suplentes", emptySquad: "Sin convocados aún — usa Convocar jugadores o Crear jugador.", loading: "Cargando plantilla…" },
};

const NAT_COMPETITIONS: Record<Lang, string[]> = {
  pt: ["Amistoso", "Eliminatórias", "Copa do Mundo", "Copa América", "Eurocopa", "Copa Africana", "Copa Asiática", "Nations League", "Copa Ouro"],
  en: ["Friendly", "Qualifiers", "World Cup", "Copa América", "Euro", "Africa Cup", "Asian Cup", "Nations League", "Gold Cup"],
  de: ["Freundschaftsspiel", "Qualifikation", "Weltmeisterschaft", "Copa América", "Europameisterschaft", "Afrika-Cup", "Asien-Cup", "Nations League", "Gold Cup"],
  es: ["Amistoso", "Eliminatorias", "Copa del Mundo", "Copa América", "Eurocopa", "Copa Africana", "Copa Asiática", "Nations League", "Copa Oro"],
};

interface Props {
  career: Career;
  seasonId: string;
  seasonLabel: string;
  lang: Lang;
  /** Past/finalized season or demo account: registration and squad edits lock. */
  isReadOnly?: boolean;
  onManageTeam: () => void;
}

export function ManagerNationalView({ career, seasonId, seasonLabel, lang, isReadOnly = false, onManageTeam }: Props) {
  const t = L[lang] ?? L.pt;
  const careerId = career.id;
  const natId = career.nationalTeamId ?? 0;
  const natName = career.nationalTeamName ?? "";
  const natLogo = proxyImageUrl(career.nationalTeamLogo || "") || null;

  const [tab, setTab] = useState<"elenco" | "partidas">("elenco");
  useEffect(() => { setAppPath(`/manager/selecao/${tab}`); }, [tab]);
  useEffect(() => subscribePath((segs) => {
    if (segs[0] !== "manager" || (segs[1] !== "selecao" && segs[1] !== "national")) return;
    const sub = segs[2] === "partidas" || segs[2] === "matches" ? "partidas" : "elenco";
    setTab(sub);
  }), []);

  // ── Roster state ──
  const [base, setBase] = useState<SquadPlayer[]>([]);
  const [baseLoading, setBaseLoading] = useState(false);
  const [baseError, setBaseError] = useState(false);
  const [baseReloadKey, setBaseReloadKey] = useState(0);
  const [data, setData] = useState<NatSquadData>(EMPTY);
  const dataLoadedRef = useRef(false);
  const mutatedRef = useRef(false); // user touched the squad before hydration finished

  // Local first; fall back to the server mirror so call-ups survive devices.
  useEffect(() => {
    let cancelled = false;
    const local = loadLocalNatSquad(careerId);
    if (local) { setData(local); dataLoadedRef.current = true; return; }
    void loadCareerData(careerId).then((all) => {
      if (cancelled || mutatedRef.current) return; // a local edit beat the fetch — local wins
      const remote = all["national_squad"] as NatSquadData | undefined;
      if (remote && Array.isArray(remote.added)) {
        setData({ added: remote.added, removedIds: remote.removedIds ?? [], lineup: remote.lineup });
        try { localStorage.setItem(natKey(careerId), JSON.stringify(remote)); } catch { /* quota */ }
      }
      dataLoadedRef.current = true;
    }).catch(() => { dataLoadedRef.current = true; });
    return () => { cancelled = true; };
  }, [careerId]);

  // Real current roster from api-football when the selection has an id.
  useEffect(() => {
    if (natId <= 0) { setBase([]); return; }
    let cancelled = false;
    setBaseLoading(true);
    setBaseError(false);
    getSquad(natId, natName)
      .then((res) => { if (!cancelled) setBase(res.players); })
      .catch(() => { if (!cancelled) setBaseError(true); }) // distinguish from a genuinely empty squad
      .finally(() => { if (!cancelled) setBaseLoading(false); });
    return () => { cancelled = true; };
  }, [natId, natName, baseReloadKey]);

  const removedSet = useMemo(() => new Set(data.removedIds), [data.removedIds]);
  const roster = useMemo<SquadPlayer[]>(() => {
    const baseKept = base.filter((p) => !removedSet.has(p.id));
    const baseIds = new Set(baseKept.map((p) => p.id));
    return [...baseKept, ...data.added.filter((p) => !baseIds.has(p.id) && !removedSet.has(p.id))];
  }, [base, data.added, removedSet]);

  const persist = useCallback((next: NatSquadData) => {
    mutatedRef.current = true;
    setData(next);
    saveNatSquad(careerId, next);
  }, [careerId]);

  // ── Lineup (formation + tap-to-swap) ──
  const [formation, setFormation] = useState<FormationKey>(data.lineup?.formation ?? DEFAULT_FORMATION);
  const [starterIds, setStarterIds] = useState<(number | null)[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const dirtyRef = useRef(false);

  // Seed/refresh XI as the roster materializes; saved lineup wins when valid.
  useEffect(() => {
    if (roster.length === 0) { setStarterIds([]); return; }
    if (dirtyRef.current) return;
    const saved = data.lineup;
    if (saved && saved.starterIds.length === 11) {
      const ids = new Set(roster.map((p) => p.id));
      // Tolerate holes: drop only the ids that left the roster instead of
      // discarding the whole arrangement.
      const kept = saved.starterIds.map((id) => (id != null && ids.has(id) ? id : null));
      if (kept.some((id) => id != null)) {
        setFormation(saved.formation ?? DEFAULT_FORMATION);
        setStarterIds(kept);
        return;
      }
    }
    setStarterIds(pickBestEleven(roster, formation));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, data.lineup]);

  const persistLineup = useCallback((f: FormationKey, ids: (number | null)[]) => {
    persist({ ...data, lineup: { formation: f, starterIds: ids } });
  }, [persist, data]);

  const handleSelect = (id: number) => {
    if (selectedId == null) { setSelectedId(id); return; }
    if (selectedId === id) { setSelectedId(null); return; }
    dirtyRef.current = true;
    const a = selectedId, b = id;
    const next = [...starterIds];
    const ai = next.indexOf(a), bi = next.indexOf(b);
    if (ai >= 0 && bi >= 0) { const tmp = next[ai]; next[ai] = next[bi]; next[bi] = tmp; }
    else if (ai >= 0) next[ai] = b;
    else if (bi >= 0) next[bi] = a;
    setStarterIds(next);
    persistLineup(formation, next);
    setSelectedId(null);
  };

  const handleFormation = (f: FormationKey) => {
    dirtyRef.current = true;
    setFormation(f);
    const ids = starterIds.length === 11 ? starterIds : pickBestEleven(roster, f);
    setStarterIds(ids);
    if (!baseLoading) persistLineup(f, ids);
  };

  const bench = useMemo(() => {
    const st = new Set(starterIds.filter((x): x is number => x != null));
    return roster.filter((p) => !st.has(p.id));
  }, [roster, starterIds]);

  // ── Call-up search ──
  const [showCallUp, setShowCallUp] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SquadPlayer[]>([]);
  const [busy, setBusy] = useState(false);
  const rosterIds = useMemo(() => new Set(roster.map((p) => p.id)), [roster]);

  useEffect(() => {
    if (!showCallUp) return;
    const query = q.trim();
    if (query.length < 2) { setResults([]); setBusy(false); return; }
    let cancelled = false;
    setBusy(true);
    const lower = query.toLowerCase();
    const local = getAllCachedPlayers().filter((p) => p.name.toLowerCase().includes(lower)).slice(0, 25);
    setResults(local.filter((p) => !rosterIds.has(p.id)).slice(0, 12));
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/players/search?q=${encodeURIComponent(query)}`);
          if (!res.ok || cancelled) return;
          const d = (await res.json()) as { players?: SquadPlayer[] };
          const remote = (d.players ?? []).map((p) => ({ ...p, photo: p.photo || (p.id > 0 ? `https://media.api-sports.io/football/players/${p.id}.png` : "") }));
          const merged = new Map<number, SquadPlayer>();
          for (const p of [...local, ...remote]) { if (!rosterIds.has(p.id)) merged.set(p.id, p); }
          if (!cancelled) setResults(Array.from(merged.values()).slice(0, 12));
        } catch { /* ignore */ }
        finally { if (!cancelled) setBusy(false); }
      })();
    }, 280);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [q, showCallUp, rosterIds]);

  const callUp = (p: SquadPlayer) => {
    persist({ ...data, added: [...data.added, { ...p, photo: proxyImageUrl(p.photo) }], removedIds: data.removedIds.filter((id) => id !== p.id) });
    setQ(""); setResults([]);
  };

  const removePlayer = (id: number) => {
    const isAdded = data.added.some((p) => p.id === id);
    persist({
      ...data,
      added: isAdded ? data.added.filter((p) => p.id !== id) : data.added,
      removedIds: isAdded ? data.removedIds : [...data.removedIds, id],
    });
  };

  // ── Create player (same spirit as the club squad's manual add) ──
  const [showCreate, setShowCreate] = useState(false);
  const [editList, setEditList] = useState(false);
  const [cName, setCName] = useState("");
  const [cPos, setCPos] = useState<PositionPtBr>("ATA");
  const [cAge, setCAge] = useState("");
  const [cPhoto, setCPhoto] = useState("");

  const createPlayer = () => {
    const name = cName.trim();
    const age = parseInt(cAge, 10);
    if (name.length < 2 || !age || age <= 0) return;
    const POS_GROUP: Record<PositionPtBr, SquadPlayer["position"]> = { GOL: "Goalkeeper", DEF: "Defender", MID: "Midfielder", ATA: "Attacker" };
    const player: SquadPlayer = {
      id: -(Date.now() % 2_000_000_000),
      name, age,
      position: POS_GROUP[cPos], positionPtBr: cPos,
      photo: cPhoto.trim(),
    };
    persist({ ...data, added: [...data.added, player] });
    setCName(""); setCAge(""); setCPhoto(""); setShowCreate(false);
  };

  // ── Matches ──
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [showRegister, setShowRegister] = useState(false);
  const [editMatch, setEditMatch] = useState<MatchRecord | null>(null);
  useEffect(() => { setMatches(getNationalMatches(seasonId)); }, [seasonId]);

  const card: React.CSSProperties = { borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" };
  const btn = (active = false): React.CSSProperties => ({ padding: "9px 16px", borderRadius: 11, fontSize: 13, fontWeight: 800, cursor: "pointer", background: active ? `rgba(${SKY_RGB},0.15)` : "rgba(255,255,255,0.05)", border: active ? `1px solid rgba(${SKY_RGB},0.45)` : "1px solid rgba(255,255,255,0.1)", color: active ? SKY : "rgba(255,255,255,0.6)", minHeight: 40 });

  const inp: React.CSSProperties = { width: "100%", padding: "10px 13px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6 pb-6">
      {/* Sub-nav: Elenco | Partidas + manage */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        <button onClick={() => setTab("elenco")} style={btn(tab === "elenco")}>👥 {t.elenco}</button>
        <button onClick={() => setTab("partidas")} style={btn(tab === "partidas")}>⚽ {t.partidas} {matches.length > 0 ? `(${matches.length})` : ""}</button>
        <button onClick={onManageTeam} style={{ ...btn(false), marginLeft: "auto" }}>🌍 {t.manage}</button>
      </div>

      {tab === "elenco" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Header + actions */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {natLogo ? <img src={natLogo} alt="" style={{ width: 44, height: 44, objectFit: "contain" }} /> : <span style={{ fontSize: 32 }}>🏳️</span>}
            <div style={{ flex: 1, minWidth: 120 }}>
              <h2 style={{ color: "white", fontWeight: 900, fontSize: 19, margin: 0 }}>{natName}</h2>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12, margin: "2px 0 0" }}>{roster.length} {t.players}</p>
            </div>
            {!isReadOnly && <button onClick={() => { setShowCallUp((v) => !v); setShowCreate(false); }} style={{ ...btn(showCallUp), background: showCallUp ? `rgba(${SKY_RGB},0.15)` : `rgba(${SKY_RGB},0.1)`, border: `1px solid rgba(${SKY_RGB},0.35)`, color: SKY }}>📣 {t.callUp}</button>}
            {!isReadOnly && <button onClick={() => { setShowCreate((v) => !v); setShowCallUp(false); }} style={btn(showCreate)}>➕ {t.createPlayer}</button>}
            {!isReadOnly && <button onClick={() => setEditList((v) => !v)} style={btn(editList)}>{editList ? `✓ ${t.done}` : `✎ ${t.edit}`}</button>}
          </div>

          {/* Call-up search panel */}
          {showCallUp && (
            <div style={{ ...card, padding: 14 }}>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} style={inp} autoFocus />
              {busy && <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, margin: "8px 0 0" }}>…</p>}
              {!busy && q.trim().length >= 2 && results.length === 0 && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 12.5, margin: "10px 0 0" }}>{t.noResults}</p>}
              {results.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, maxHeight: 300, overflowY: "auto" }}>
                  {results.map((p) => (
                    <button key={p.id} onClick={() => callUp(p)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", cursor: "pointer", textAlign: "left", width: "100%", minHeight: 44 }}>
                      {p.photo ? <img src={proxyImageUrl(p.photo)} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} /> : <span style={{ width: 30, textAlign: "center" }}>👤</span>}
                      <span style={{ color: "white", fontWeight: 700, fontSize: 13.5, flex: 1, minWidth: 0 }}>{p.name}</span>
                      <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 11 }}>{p.positionPtBr} · {p.age || "?"}</span>
                      <span style={{ color: SKY, fontWeight: 900 }}>+</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Create player panel */}
          {showCreate && (
            <div style={{ ...card, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder={t.name} style={{ ...inp, gridColumn: "1 / -1" }} autoFocus />
                <select value={cPos} onChange={(e) => setCPos(e.target.value as PositionPtBr)} style={{ ...inp, colorScheme: "dark" }}>
                  <option style={{ background: "#0c0c14" }} value="GOL">GOL</option><option style={{ background: "#0c0c14" }} value="DEF">DEF</option><option style={{ background: "#0c0c14" }} value="MID">MID</option><option style={{ background: "#0c0c14" }} value="ATA">ATA</option>
                </select>
                <input value={cAge} onChange={(e) => setCAge(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder={t.age} inputMode="numeric" style={inp} />
                <input value={cPhoto} onChange={(e) => setCPhoto(e.target.value)} placeholder={t.photo} style={inp} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={createPlayer} disabled={cName.trim().length < 2 || !parseInt(cAge, 10)} style={{ ...btn(true), opacity: cName.trim().length < 2 || !parseInt(cAge, 10) ? 0.5 : 1 }}>✓ {t.create}</button>
                <button onClick={() => setShowCreate(false)} style={btn(false)}>{t.cancel}</button>
              </div>
            </div>
          )}

          {baseError && !baseLoading && (
            <div style={{ ...card, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 8, border: "1px solid rgba(56,189,248,0.25)" }}>
              <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 12.5, lineHeight: 1.5 }}>
                {lang === "en" ? "Couldn't load the roster — connection or data-source issue." : lang === "de" ? "Kader konnte nicht geladen werden — Verbindungs-/Datenquellenproblem." : lang === "es" ? "No se pudo cargar la plantilla — problema de conexión o de la fuente de datos." : "Não foi possível carregar o elenco — problema de conexão ou da fonte de dados."}
              </span>
              <button onClick={() => setBaseReloadKey((k) => k + 1)} style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 9, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.35)", color: SKY, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                {lang === "en" ? "Retry" : lang === "de" ? "Erneut versuchen" : lang === "es" ? "Reintentar" : "Tentar novamente"}
              </button>
            </div>
          )}
          {roster.length === 0 && !baseLoading && !baseError && (
            <div style={{ ...card, padding: "18px 16px", color: "rgba(255,255,255,0.45)", fontSize: 13, lineHeight: 1.55 }}>{t.emptySquad}</div>
          )}
          {baseLoading && roster.length === 0 && (
            <div style={{ ...card, padding: "18px 16px", color: "rgba(255,255,255,0.35)", fontSize: 13 }}>{t.loading}</div>
          )}

          {roster.length > 0 && (
            <>
              {/* Formation + pitch */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 700 }}>{t.formation}</span>
                <select value={formation} onChange={(e) => handleFormation(e.target.value as FormationKey)} style={{ ...inp, width: "auto", padding: "8px 12px", colorScheme: "dark" }}>
                  {getFormationGroupsByLang(lang).map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.formations.map((f) => <option key={f.key} value={f.key} style={{ background: "#0c0c14" }}>{getFormationLabel(f.key, lang)}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div style={{ maxWidth: 560 }}>
                <FootballPitch players={roster} starterIds={starterIds} formation={formation} onPlayerClick={(p) => handleSelect(p.id)} highlightedPlayerId={selectedId ?? undefined} highlightColor={SKY} pulseHighlight />
              </div>

              {/* Bench */}
              {bench.length > 0 && (
                <div>
                  <h3 style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 8px" }}>{t.bench} ({bench.length})</h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {bench.map((p) => (
                      <div key={p.id} onClick={() => !editList && handleSelect(p.id)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 12, background: selectedId === p.id ? `rgba(${SKY_RGB},0.12)` : "rgba(255,255,255,0.02)", border: selectedId === p.id ? `1px solid rgba(${SKY_RGB},0.4)` : "1px solid rgba(255,255,255,0.06)", cursor: editList ? "default" : "pointer", minHeight: 44 }}>
                        {p.photo ? <img src={proxyImageUrl(p.photo)} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} /> : <span style={{ width: 30, textAlign: "center" }}>👤</span>}
                        <span style={{ color: "white", fontWeight: 700, fontSize: 13.5, flex: 1, minWidth: 0 }}>{p.name}</span>
                        <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 11 }}>{p.positionPtBr}{p.age ? ` · ${p.age}` : ""}</span>
                        {editList && (
                          <button onClick={(e) => { e.stopPropagation(); removePlayer(p.id); }} style={{ padding: "6px 10px", borderRadius: 8, background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.25)", color: "#f87171", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{t.remove}</button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "partidas" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {!isReadOnly && <button onClick={() => { setEditMatch(null); setShowRegister(true); }} style={{ ...btn(true), alignSelf: "flex-start", padding: "11px 20px" }}>➕ {t.register}</button>}

          {matches.length === 0 ? (
            <div style={{ ...card, padding: "28px 16px", textAlign: "center" }}>
              <div style={{ fontSize: 34, marginBottom: 8 }}>🌍</div>
              <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 14, fontWeight: 700, margin: 0 }}>{t.noMatches}</p>
              <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 12, margin: "4px 0 0" }}>{t.noMatchesSub}</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[...matches].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((m) => {
                const win = m.myScore > m.opponentScore, loss = m.myScore < m.opponentScore;
                const color = win ? "#4ade80" : loss ? "#f87171" : "#fbbf24";
                return (
                  <div key={m.id} onClick={() => { if (isReadOnly) return; setEditMatch(m); setShowRegister(true); }} style={{ ...card, borderLeft: `3px solid ${color}`, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, cursor: isReadOnly ? "default" : "pointer" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: "white", fontWeight: 800, fontSize: 14.5 }}>
                        {natName} <span style={{ color }}>{m.myScore}–{m.opponentScore}</span> {m.opponent}
                        {m.penaltyShootout && <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginLeft: 6 }}>(pen)</span>}
                      </div>
                      <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 11.5, marginTop: 2 }}>
                        {m.tournament || "—"}{m.stage ? ` · ${m.stage}` : ""} · {m.date}
                      </div>
                    </div>
                    {!isReadOnly && <button onClick={(e) => { e.stopPropagation(); if (confirm(t.deleteConfirm)) { deleteNationalMatch(seasonId, m.id); setMatches(getNationalMatches(seasonId)); } }} style={{ width: 34, height: 34, borderRadius: 9, background: "transparent", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.3)", cursor: "pointer", fontSize: 15, flexShrink: 0 }}>×</button>}
                  </div>
                );
              })}
            </div>
          )}

          {showRegister && (
            <RegistrarPartidaModal
              careerId={careerId}
              seasonId={seasonId}
              season={seasonLabel}
              clubName={natName}
              clubLogoUrl={natLogo}
              allPlayers={roster}
              competitions={NAT_COMPETITIONS[lang] ?? NAT_COMPETITIONS.pt}
              draftScope=":nat"
              editMatch={editMatch ?? undefined}
              onMatchAdded={(match) => {
                addNationalMatch(seasonId, { ...match, id: match.id || generateMatchId() });
                setMatches(getNationalMatches(seasonId));
                setShowRegister(false);
              }}
              onMatchUpdated={(match) => {
                updateNationalMatch(seasonId, match);
                setMatches(getNationalMatches(seasonId));
                setShowRegister(false); setEditMatch(null);
              }}
              onClose={() => { setShowRegister(false); setEditMatch(null); }}
            />
          )}
        </div>
      )}
    </div>
  );
}
