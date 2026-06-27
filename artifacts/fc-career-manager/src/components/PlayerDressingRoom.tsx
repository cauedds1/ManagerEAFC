import { useState, useEffect, useCallback } from "react";
import type { ClubSave, SquadMember, SquadGroup, SquadMemberRelation } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";

const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang }

const LABELS: Record<Lang, {
  title: string; noSaves: string; newSave: string; save: string; cancel: string; delete: string; edit: string;
  clubName: string; preset: string; base: string; empty: string; members: string; groups: string;
  addMember: string; addGroup: string; playerName: string; position: string; overall: string;
  nationality: string; age: string; groupName: string; groupType: string; color: string;
  relation: string; addRelation: string; ally: string; rival: string; mentor: string; protector: string;
  search: string; searching: string; noResults: string; seedFromCache: string; back: string;
}> = {
  pt: { title: "Vestiário", noSaves: "Nenhum vestiário criado", newSave: "Novo Vestiário", save: "Salvar", cancel: "Cancelar", delete: "Excluir", edit: "Editar", clubName: "Nome do Clube", preset: "Tipo de Elenco", base: "Elenco Base", empty: "Elenco Zerado", members: "Jogadores", groups: "Grupos", addMember: "Adicionar Jogador", addGroup: "Criar Grupo", playerName: "Nome", position: "Posição", overall: "Overall", nationality: "Nacionalidade", age: "Idade", groupName: "Nome do Grupo", groupType: "Tipo", color: "Cor", relation: "Relação", addRelation: "Adicionar Relação", ally: "Aliado", rival: "Rival", mentor: "Mentor", protector: "Protetor", search: "Buscar jogador...", searching: "Buscando...", noResults: "Nenhum resultado", seedFromCache: "Carregar do Cache", back: "← Vestiários" },
  en: { title: "Dressing Room", noSaves: "No dressing rooms created", newSave: "New Dressing Room", save: "Save", cancel: "Cancel", delete: "Delete", edit: "Edit", clubName: "Club Name", preset: "Squad Type", base: "Full Squad", empty: "Empty Squad", members: "Players", groups: "Groups", addMember: "Add Player", addGroup: "Create Group", playerName: "Name", position: "Position", overall: "Overall", nationality: "Nationality", age: "Age", groupName: "Group Name", groupType: "Type", color: "Color", relation: "Relation", addRelation: "Add Relation", ally: "Ally", rival: "Rival", mentor: "Mentor", protector: "Protector", search: "Search player...", searching: "Searching...", noResults: "No results", seedFromCache: "Load from Cache", back: "← Dressing Rooms" },
  de: { title: "Kabine", noSaves: "Keine Kabinen erstellt", newSave: "Neue Kabine", save: "Speichern", cancel: "Abbrechen", delete: "Löschen", edit: "Bearbeiten", clubName: "Vereinsname", preset: "Kadertyp", base: "Voller Kader", empty: "Leerer Kader", members: "Spieler", groups: "Gruppen", addMember: "Spieler hinzufügen", addGroup: "Gruppe erstellen", playerName: "Name", position: "Position", overall: "Gesamt", nationality: "Nationalität", age: "Alter", groupName: "Gruppenname", groupType: "Typ", color: "Farbe", relation: "Beziehung", addRelation: "Beziehung hinzufügen", ally: "Verbündeter", rival: "Rivale", mentor: "Mentor", protector: "Beschützer", search: "Spieler suchen...", searching: "Suche...", noResults: "Keine Ergebnisse", seedFromCache: "Aus Cache laden", back: "← Kabinen" },
  es: { title: "Vestuario", noSaves: "Sin vestuarios creados", newSave: "Nuevo Vestuario", save: "Guardar", cancel: "Cancelar", delete: "Eliminar", edit: "Editar", clubName: "Nombre del Club", preset: "Tipo de Plantilla", base: "Plantilla Completa", empty: "Plantilla Vacía", members: "Jugadores", groups: "Grupos", addMember: "Añadir Jugador", addGroup: "Crear Grupo", playerName: "Nombre", position: "Posición", overall: "Overall", nationality: "Nacionalidad", age: "Edad", groupName: "Nombre del Grupo", groupType: "Tipo", color: "Color", relation: "Relación", addRelation: "Añadir Relación", ally: "Aliado", rival: "Rival", mentor: "Mentor", protector: "Protector", search: "Buscar jugador...", searching: "Buscando...", noResults: "Sin resultados", seedFromCache: "Cargar del Caché", back: "← Vestuarios" },
};

const RELATION_COLORS: Record<string, string> = { aliado: "#00e676", rival: "#f87171", mentor: "#60a5fa", protetor: "#fbbf24" };

interface CachedPlayer { id: number; name: string; position: string; overall: number; nationality: string; age: number; photo: string }

const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

type Screen = "list" | "view";

export function PlayerDressingRoom({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [screen, setScreen] = useState<Screen>("list");
  const [saves, setSaves] = useState<ClubSave[]>([]);
  const [activeSave, setActiveSave] = useState<ClubSave | null>(null);
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [groups, setGroups] = useState<SquadGroup[]>([]);
  const [relations, setRelations] = useState<SquadMemberRelation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewSave, setShowNewSave] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [newSaveForm, setNewSaveForm] = useState({ clubName: "", preset: "base" as "base" | "empty" });
  const [memberForm, setMemberForm] = useState({ playerName: "", position: "", overall: "", nationality: "", age: "" });
  const [groupForm, setGroupForm] = useState({ groupName: "", groupType: "liderança", color: "#00e676" });
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CachedPlayer[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [teamId, setTeamId] = useState<string>("");

  const fetchSaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/squad/saves`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { saves: ClubSave[] };
        setSaves(data.saves);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchSaves(); }, [fetchSaves]);

  const loadSave = async (save: ClubSave) => {
    setActiveSave(save);
    try {
      const [mRes, gRes, rRes] = await Promise.all([
        fetch(`/api/player/${careerId}/squad/saves/${save.id}/members`, { headers: authHeader() }),
        fetch(`/api/player/${careerId}/squad/saves/${save.id}/groups`, { headers: authHeader() }),
        fetch(`/api/player/${careerId}/squad/saves/${save.id}/relations`, { headers: authHeader() }),
      ]);
      if (mRes.ok) setMembers((await mRes.json() as { members: SquadMember[] }).members);
      if (gRes.ok) setGroups((await gRes.json() as { groups: SquadGroup[] }).groups);
      if (rRes.ok) setRelations((await rRes.json() as { relations: SquadMemberRelation[] }).relations);
    } catch { /* ignore */ }
    setScreen("view");
  };

  const handleCreateSave = async () => {
    if (!newSaveForm.clubName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/player/${careerId}/squad/saves`, {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(newSaveForm),
      });
      if (res.ok) {
        const data = await res.json() as { save: ClubSave };
        setSaves(p => [...p, data.save]);
        setShowNewSave(false);
        setNewSaveForm({ clubName: "", preset: "base" });
        void loadSave(data.save);
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDeleteSave = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete dressing room?" : lang === "de" ? "Kabine löschen?" : lang === "es" ? "¿Eliminar vestuario?" : "Excluir vestiário?")) return;
    try {
      await fetch(`/api/player/${careerId}/squad/saves/${id}`, { method: "DELETE", headers: authHeader() });
      setSaves(p => p.filter(s => s.id !== id));
    } catch { /* ignore */ }
  };

  const handleAddMember = async () => {
    if (!memberForm.playerName.trim() || !activeSave) return;
    setSaving(true);
    try {
      const body = { ...memberForm, overall: parseInt(memberForm.overall) || 70, age: parseInt(memberForm.age) || 25, photo: "" };
      const res = await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/members`, {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json() as { member: SquadMember };
        setMembers(p => [...p, data.member]);
        setShowAddMember(false);
        setMemberForm({ playerName: "", position: "", overall: "", nationality: "", age: "" });
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDeleteMember = async (id: number) => {
    if (!activeSave) return;
    try {
      await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/members/${id}`, { method: "DELETE", headers: authHeader() });
      setMembers(p => p.filter(m => m.id !== id));
    } catch { /* ignore */ }
  };

  const handleAddGroup = async () => {
    if (!groupForm.groupName.trim() || !activeSave) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/groups`, {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(groupForm),
      });
      if (res.ok) {
        const data = await res.json() as { group: SquadGroup };
        setGroups(p => [...p, data.group]);
        setShowAddGroup(false);
        setGroupForm({ groupName: "", groupType: "liderança", color: "#00e676" });
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleSeedFromCache = async () => {
    if (!activeSave || !teamId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/player/squad-seed/${teamId}`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { players: CachedPlayer[] };
        for (const p of data.players.slice(0, 30)) {
          await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/members`, {
            method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" },
            body: JSON.stringify({ playerName: p.name, position: p.position, overall: p.overall, nationality: p.nationality, age: p.age, photo: p.photo }),
          });
        }
        const mRes = await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/members`, { headers: authHeader() });
        if (mRes.ok) setMembers((await mRes.json() as { members: SquadMember[] }).members);
      }
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/player/squad-search?q=${encodeURIComponent(searchQuery)}`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { players: CachedPlayer[] };
        setSearchResults(data.players);
      }
    } catch { /* ignore */ }
    finally { setSearching(false); }
  };

  const addFromSearch = async (p: CachedPlayer) => {
    if (!activeSave) return;
    try {
      const res = await fetch(`/api/player/${careerId}/squad/saves/${activeSave.id}/members`, {
        method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ playerName: p.name, position: p.position, overall: p.overall, nationality: p.nationality, age: p.age, photo: p.photo }),
      });
      if (res.ok) {
        const data = await res.json() as { member: SquadMember };
        setMembers(prev => [...prev, data.member]);
        setSearchResults([]);
        setSearchQuery("");
      }
    } catch { /* ignore */ }
  };

  // ── Render ──────────────────────────────────────────────────────────

  if (screen === "view" && activeSave) {
    return (
      <div style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <button onClick={() => setScreen("list")} style={{ padding: "6px 12px", borderRadius: 8, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.5)", fontSize: 12 }}>{t.back}</button>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 16, flex: 1 }}>🏟️ {activeSave.clubName}</h2>
          <span style={{ padding: "3px 8px", borderRadius: 6, background: activeSave.preset === "base" ? `rgba(${G_RGB},0.1)` : "rgba(255,255,255,0.05)", color: activeSave.preset === "base" ? G : "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700 }}>{activeSave.preset === "base" ? t.base : t.empty}</span>
        </div>

        {/* Seed from cache (for base preset) */}
        {activeSave.preset === "base" && members.length === 0 && (
          <div style={{ padding: "12px 14px", borderRadius: 12, background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.12)`, marginBottom: 14 }}>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, marginBottom: 8 }}>{lang === "en" ? "Load squad from cache by Team ID:" : lang === "de" ? "Kader aus Cache laden per Team-ID:" : lang === "es" ? "Cargar plantilla del caché por Team ID:" : "Carregar elenco do cache por Team ID:"}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <input value={teamId} onChange={e => setTeamId(e.target.value)} placeholder="Team ID (ex: 50)" style={{ ...inputStyle, flex: 1 }} />
              <button onClick={() => void handleSeedFromCache()} disabled={saving || !teamId} style={{ padding: "9px 14px", borderRadius: 9, background: G, color: "#09090f", fontSize: 12, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !teamId ? 0.6 : 1 }}>
                {saving ? "…" : t.seedFromCache}
              </button>
            </div>
          </div>
        )}

        {/* Search & add from cache */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void handleSearch(); }} placeholder={t.search} style={{ ...inputStyle, flex: 1 }} />
            <button onClick={() => void handleSearch()} disabled={searching} style={{ padding: "9px 14px", borderRadius: 9, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 12, cursor: "pointer", opacity: searching ? 0.6 : 1 }}>
              {searching ? t.searching : "🔍"}
            </button>
            <button onClick={() => setShowAddMember(true)} style={{ padding: "9px 14px", borderRadius: 9, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+ {t.addMember}</button>
          </div>
          {searchResults.length > 0 && (
            <div style={{ borderRadius: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", overflow: "hidden" }}>
              {searchResults.slice(0, 8).map(p => (
                <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid rgba(255,255,255,0.05)", cursor: "pointer" }} onClick={() => void addFromSearch(p)}>
                  {p.photo && <img src={p.photo} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                  <div style={{ flex: 1 }}>
                    <span style={{ color: "white", fontSize: 12, fontWeight: 600 }}>{p.name}</span>
                    <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, marginLeft: 6 }}>{p.position}</span>
                  </div>
                  <span style={{ color: G, fontSize: 12, fontWeight: 700 }}>{p.overall}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Members grid */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.members} ({members.length})</p>
          </div>
          {members.length === 0 ? (
            <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12 }}>—</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {members.map(m => (
                <div key={m.id} style={{ padding: "10px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", display: "flex", alignItems: "center", gap: 8 }}>
                  {m.photo ? (
                    <img src={m.photo} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                  ) : (
                    <div style={{ width: 32, height: 32, borderRadius: "50%", background: "rgba(255,255,255,0.06)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>👤</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontSize: 11, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{m.playerName}</p>
                    <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 9 }}>{m.position}</p>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <p style={{ color: G, fontSize: 12, fontWeight: 700 }}>{m.overall}</p>
                    <button onClick={() => void handleDeleteMember(m.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 10 }}>×</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Groups */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.groups} ({groups.length})</p>
            <button onClick={() => setShowAddGroup(true)} style={{ padding: "5px 10px", borderRadius: 7, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", color: "rgba(255,255,255,0.5)", fontSize: 10, cursor: "pointer" }}>+ {t.addGroup}</button>
          </div>
          {groups.length === 0 ? <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 12 }}>—</p> : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {groups.map(g => (
                <div key={g.id} style={{ padding: "6px 12px", borderRadius: 8, background: `${g.color}15`, border: `1px solid ${g.color}30`, color: g.color, fontSize: 11, fontWeight: 600 }}>
                  {g.groupName}
                  <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 9, marginLeft: 4 }}>· {g.groupType}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add member modal */}
        {showAddMember && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ width: "100%", maxWidth: 380, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px" }}>
              <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 14 }}>👤 {t.addMember}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.playerName} *</label><input value={memberForm.playerName} onChange={e => setMemberForm(f => ({ ...f, playerName: e.target.value }))} style={inputStyle} /></div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.position}</label><input value={memberForm.position} onChange={e => setMemberForm(f => ({ ...f, position: e.target.value }))} placeholder="ST" style={inputStyle} /></div>
                  <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.overall}</label><input type="number" min={1} max={99} value={memberForm.overall} onChange={e => setMemberForm(f => ({ ...f, overall: e.target.value }))} placeholder="80" style={inputStyle} /></div>
                  <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 9, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.age}</label><input type="number" min={15} max={45} value={memberForm.age} onChange={e => setMemberForm(f => ({ ...f, age: e.target.value }))} placeholder="25" style={inputStyle} /></div>
                </div>
                <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.nationality}</label><input value={memberForm.nationality} onChange={e => setMemberForm(f => ({ ...f, nationality: e.target.value }))} placeholder="Brasil" style={inputStyle} /></div>
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
                <button onClick={() => setShowAddMember(false)} style={{ flex: 1, padding: 10, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, cursor: "pointer" }}>{t.cancel}</button>
                <button onClick={() => void handleAddMember()} disabled={saving || !memberForm.playerName.trim()} style={{ flex: 2, padding: 10, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !memberForm.playerName.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
              </div>
            </div>
          </div>
        )}

        {/* Add group modal */}
        {showAddGroup && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ width: "100%", maxWidth: 360, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px" }}>
              <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 14 }}>👥 {t.addGroup}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.groupName} *</label><input value={groupForm.groupName} onChange={e => setGroupForm(f => ({ ...f, groupName: e.target.value }))} placeholder="Líderes" style={inputStyle} /></div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.groupType}</label><input value={groupForm.groupType} onChange={e => setGroupForm(f => ({ ...f, groupType: e.target.value }))} placeholder="liderança" style={inputStyle} /></div>
                  <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 4 }}>{t.color}</label><input type="color" value={groupForm.color} onChange={e => setGroupForm(f => ({ ...f, color: e.target.value }))} style={{ ...inputStyle, padding: 4, height: 38 }} /></div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
                <button onClick={() => setShowAddGroup(false)} style={{ flex: 1, padding: 10, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, cursor: "pointer" }}>{t.cancel}</button>
                <button onClick={() => void handleAddGroup()} disabled={saving || !groupForm.groupName.trim()} style={{ flex: 2, padding: 10, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !groupForm.groupName.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── List screen ──────────────────────────────────────────────────────

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
        <button onClick={() => setShowNewSave(true)} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+ {t.newSave}</button>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : saves.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>👕</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noSaves}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {saves.map(s => (
            <div key={s.id} style={{ padding: "14px 16px", borderRadius: 14, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }} onClick={() => void loadSave(s)}>
              <div style={{ width: 42, height: 42, borderRadius: 11, background: `rgba(${G_RGB},0.08)`, border: `1px solid rgba(${G_RGB},0.15)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>🏟️</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ color: "white", fontWeight: 700, fontSize: 14 }}>{s.clubName}</p>
                <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 11, marginTop: 2 }}>
                  {s.preset === "base" ? t.base : t.empty} · {new Date(s.savedAt).toLocaleDateString()}
                </p>
              </div>
              <button onClick={e => { e.stopPropagation(); void handleDeleteSave(s.id); }} style={{ width: 28, height: 28, borderRadius: 7, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.15)", color: "rgba(239,68,68,0.6)", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>×</button>
            </div>
          ))}
        </div>
      )}

      {showNewSave && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 380, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 14 }}>👕 {t.newSave}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.clubName} *</label><input value={newSaveForm.clubName} onChange={e => setNewSaveForm(f => ({ ...f, clubName: e.target.value }))} placeholder="Manchester City" style={inputStyle} /></div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.preset}</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {(["base", "empty"] as const).map(p => (
                    <button key={p} onClick={() => setNewSaveForm(f => ({ ...f, preset: p }))} style={{ padding: "12px", borderRadius: 10, background: newSaveForm.preset === p ? `rgba(${G_RGB},0.12)` : "rgba(255,255,255,0.04)", border: `1px solid ${newSaveForm.preset === p ? `rgba(${G_RGB},0.3)` : "rgba(255,255,255,0.09)"}`, color: newSaveForm.preset === p ? G : "rgba(255,255,255,0.5)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      {p === "base" ? `🏟️ ${t.base}` : `📋 ${t.empty}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => setShowNewSave(false)} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void handleCreateSave()} disabled={saving || !newSaveForm.clubName.trim()} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !newSaveForm.clubName.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
