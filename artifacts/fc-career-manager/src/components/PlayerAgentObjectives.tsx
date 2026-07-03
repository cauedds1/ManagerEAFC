import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { playerRawFetch } from "@/lib/playerApi";
import type { PlayerAgentObjective, PlayerCareer } from "@/types/player";
import { evaluateObjectives } from "@/lib/playerObjectivesApi";
import type { Lang } from "@/lib/i18n";

const PlayerAgentIntroModal = lazy(() => import("./PlayerAgentIntroModal").then(m => ({ default: m.PlayerAgentIntroModal })));

const G = "#00e676";
const G_RGB = "0,230,118";


interface Props { careerId: number; lang: Lang; career?: PlayerCareer | null }

const LABELS: Record<Lang, {
  title: string; add: string; noData: string; save: string; cancel: string; edit: string; delete: string;
  objTitle: string; description: string; deadline: string; targetClub: string; targetLeague: string;
  status: string; pending: string; achieved: string; failed: string;
}> = {
  pt: { title: "Objetivos do Agente", add: "Novo Objetivo", noData: "Nenhum objetivo registrado", save: "Salvar", cancel: "Cancelar", edit: "Editar", delete: "Excluir", objTitle: "Título", description: "Descrição", deadline: "Prazo", targetClub: "Clube Alvo", targetLeague: "Liga Alvo", status: "Status", pending: "Pendente", achieved: "Alcançado", failed: "Falhou" },
  en: { title: "Agent Objectives", add: "New Objective", noData: "No objectives set", save: "Save", cancel: "Cancel", edit: "Edit", delete: "Delete", objTitle: "Title", description: "Description", deadline: "Deadline", targetClub: "Target Club", targetLeague: "Target League", status: "Status", pending: "Pending", achieved: "Achieved", failed: "Failed" },
  de: { title: "Agenten-Ziele", add: "Neues Ziel", noData: "Keine Ziele festgelegt", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", delete: "Löschen", objTitle: "Titel", description: "Beschreibung", deadline: "Frist", targetClub: "Zielverein", targetLeague: "Zielliga", status: "Status", pending: "Ausstehend", achieved: "Erreicht", failed: "Gescheitert" },
  es: { title: "Objetivos del Agente", add: "Nuevo Objetivo", noData: "Sin objetivos definidos", save: "Guardar", cancel: "Cancelar", edit: "Editar", delete: "Eliminar", objTitle: "Título", description: "Descripción", deadline: "Fecha límite", targetClub: "Club Objetivo", targetLeague: "Liga Objetivo", status: "Estado", pending: "Pendiente", achieved: "Logrado", failed: "Fallado" },
};

const STATUS_CONFIG: Record<string, { color: string; bg: string; label: Record<Lang, string> }> = {
  pending: { color: "#fbbf24", bg: "rgba(251,191,36,0.1)", label: { pt: "Pendente", en: "Pending", de: "Ausstehend", es: "Pendiente" } },
  achieved: { color: "#00e676", bg: "rgba(0,230,118,0.1)", label: { pt: "Alcançado", en: "Achieved", de: "Erreicht", es: "Logrado" } },
  failed: { color: "#f87171", bg: "rgba(248,113,113,0.1)", label: { pt: "Falhou", en: "Failed", de: "Gescheitert", es: "Fallado" } },
};

const EMPTY_FORM = { title: "", description: "", deadline: "", targetClub: "", targetLeague: "", status: "pending" as "pending" | "achieved" | "failed" };

const inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" as const };

export function PlayerAgentObjectives({ careerId, lang, career }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [objectives, setObjectives] = useState<PlayerAgentObjective[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerAgentObjective | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showAgent, setShowAgent] = useState(false);
  const [checking, setChecking] = useState(false);
  const askLabel = lang === "en" ? "Ask the agent" : lang === "es" ? "Pedir al agente" : lang === "de" ? "Berater fragen" : "Pedir ao agente";
  const checkingLabel = lang === "en" ? "Checking objectives…" : lang === "es" ? "Verificando objetivos…" : lang === "de" ? "Ziele werden geprüft…" : "Verificando objetivos…";

  const fetchObjectives = useCallback(async () => {
    setLoading(true);
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/objectives`);
      if (res.ok) {
        const data = await res.json() as { objectives: PlayerAgentObjective[] };
        setObjectives(data.objectives);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchObjectives(); }, [fetchObjectives]);

  // Auto-detect achieved/failed objectives from the player's real season stats.
  // Throttled to once per 30min per career+season (sessionStorage) — every tab
  // visit re-firing an AI evaluation would be wasteful.
  const evaluatedRef = useRef(false);
  useEffect(() => {
    if (evaluatedRef.current || loading || !career || objectives.length === 0) return;
    evaluatedRef.current = true;
    if (!objectives.some((o) => o.status === "pending")) return;
    const throttleKey = `obj-eval-${careerId}-${career.currentSeason ?? ""}`;
    try {
      const last = parseInt(sessionStorage.getItem(throttleKey) ?? "0", 10);
      if (Date.now() - last < 30 * 60 * 1000) return;
      sessionStorage.setItem(throttleKey, String(Date.now()));
    } catch { /* storage unavailable — evaluate anyway */ }
    setChecking(true);
    evaluateObjectives(careerId, career.currentSeason, lang)
      .then(setObjectives)
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [loading, objectives, career, careerId, lang]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (o: PlayerAgentObjective) => {
    setEditing(o);
    setForm({ title: o.title, description: o.description ?? "", deadline: o.deadline ?? "", targetClub: o.targetClub ?? "", targetLeague: o.targetLeague ?? "", status: o.status });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const res = await playerRawFetch(`/api/player/${careerId}/objectives/${editing.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { objective: PlayerAgentObjective }; setObjectives(p => p.map(o => o.id === editing.id ? d.objective : o)); }
      } else {
        const res = await playerRawFetch(`/api/player/${careerId}/objectives`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { objective: PlayerAgentObjective }; setObjectives(p => [d.objective, ...p]); }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(lang === "en" ? "Delete objective?" : lang === "de" ? "Ziel löschen?" : lang === "es" ? "¿Eliminar objetivo?" : "Excluir objetivo?")) return;
    try {
      await playerRawFetch(`/api/player/${careerId}/objectives/${id}`, { method: "DELETE" });
      setObjectives(p => p.filter(o => o.id !== id));
    } catch { /* ignore */ }
  };

  const toggleStatus = async (o: PlayerAgentObjective) => {
    const next: "pending" | "achieved" | "failed" = o.status === "pending" ? "achieved" : o.status === "achieved" ? "failed" : "pending";
    try {
      const res = await playerRawFetch(`/api/player/${careerId}/objectives/${o.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next }) });
      if (res.ok) { const d = await res.json() as { objective: PlayerAgentObjective }; setObjectives(p => p.map(x => x.id === o.id ? d.objective : x)); }
    } catch { /* ignore */ }
  };

  const pending = objectives.filter(o => o.status === "pending");
  const achieved = objectives.filter(o => o.status === "achieved");
  const failed = objectives.filter(o => o.status === "failed");

  const Section = ({ title, list }: { title: string; list: PlayerAgentObjective[] }) => (
    list.length > 0 ? (
      <div style={{ marginBottom: 16 }}>
        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>{title}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {list.map(o => {
            const cfg = STATUS_CONFIG[o.status] ?? STATUS_CONFIG.pending;
            return (
              <div key={o.id} style={{ padding: "12px 14px", borderRadius: 12, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <button onClick={() => void toggleStatus(o)} style={{ marginTop: 2, width: 16, height: 16, borderRadius: 4, background: cfg.bg, border: `1.5px solid ${cfg.color}`, cursor: "pointer", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ color: "white", fontWeight: 700, fontSize: 13 }}>{o.title}</p>
                    {o.description && <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginTop: 3, lineHeight: 1.4 }}>{o.description}</p>}
                    <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                      {o.targetClub && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>🏟️ {o.targetClub}</span>}
                      {o.targetLeague && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>🌍 {o.targetLeague}</span>}
                      {o.deadline && <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 10 }}>📅 {o.deadline}</span>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button onClick={() => openEdit(o)} style={{ width: 24, height: 24, borderRadius: 5, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", cursor: "pointer", color: "rgba(255,255,255,0.4)", fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>✏️</button>
                    <button onClick={() => void handleDelete(o.id)} style={{ width: 24, height: 24, borderRadius: 5, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.12)", cursor: "pointer", color: "rgba(239,68,68,0.5)", fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ) : null
  );

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 18 }}>{t.title}</h2>
          {checking && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: G, fontSize: 11, fontWeight: 600 }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
              {checkingLabel}
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {career && (
            <button onClick={() => setShowAgent(true)} style={{ padding: "8px 14px", borderRadius: 10, background: G, border: "none", color: "#09090f", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>🧑‍💼 {askLabel}</button>
          )}
          <button onClick={openCreate} style={{ padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.25)`, color: G, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>+ {t.add}</button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : objectives.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>🤝</div>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 14 }}>{t.noData}</p>
        </div>
      ) : (
        <>
          <Section title={t.pending} list={pending} />
          <Section title={t.achieved} list={achieved} />
          <Section title={t.failed} list={failed} />
        </>
      )}

      {showForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(12px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ width: "100%", maxWidth: 400, borderRadius: 20, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "24px 20px" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 16 }}>🤝 {editing ? t.edit : t.add}</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.objTitle} *</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Assinar com Top 5" style={{ ...inputStyle }} />
              </div>
              <div>
                <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.description}</label>
                <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} style={{ ...inputStyle, resize: "none" }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.targetClub}</label>
                  <input value={form.targetClub} onChange={e => setForm(f => ({ ...f, targetClub: e.target.value }))} placeholder="Real Madrid" style={inputStyle} />
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.targetLeague}</label>
                  <input value={form.targetLeague} onChange={e => setForm(f => ({ ...f, targetLeague: e.target.value }))} placeholder="La Liga" style={inputStyle} />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.deadline}</label>
                  <input type="date" value={form.deadline} onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))} style={inputStyle} />
                </div>
                <div>
                  <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.status}</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as "pending" | "achieved" | "failed" }))} style={{ ...inputStyle }}>
                    <option value="pending" style={{ background: "#09090f" }}>{t.pending}</option>
                    <option value="achieved" style={{ background: "#09090f" }}>{t.achieved}</option>
                    <option value="failed" style={{ background: "#09090f" }}>{t.failed}</option>
                  </select>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={() => { setShowForm(false); setEditing(null); }} style={{ flex: 1, padding: 11, borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
              <button onClick={() => void handleSave()} disabled={saving || !form.title.trim()} style={{ flex: 2, padding: 11, borderRadius: 11, background: G, color: "#09090f", fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || !form.title.trim() ? 0.6 : 1 }}>{saving ? "…" : t.save}</button>
            </div>
          </div>
        </div>
      )}

      {showAgent && career && (
        <Suspense fallback={null}>
          <PlayerAgentIntroModal
            career={career}
            lang={lang}
            mode="season"
            onClose={() => setShowAgent(false)}
            onGenerated={() => void fetchObjectives()}
          />
        </Suspense>
      )}
    </div>
  );
}
