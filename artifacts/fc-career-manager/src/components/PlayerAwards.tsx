import React, { useState, useEffect, useCallback } from "react";
import type { PlayerAward } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";
import {
  TROPHY_REGISTRY,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
} from "./PlayerTrophySVGs";

const G = "#00e676";
const G_RGB = "0,230,118";
const BG_CARD = "rgba(255,255,255,0.03)";
const BORDER = "rgba(255,255,255,0.07)";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface Props { careerId: number; lang: Lang }

const LABELS: Record<Lang, {
  title: string; add: string; noData: string; noDataSub: string;
  save: string; cancel: string; edit: string; del: string;
  name: string; type: string; season: string; competition: string; details: string;
  confirmDel: string;
}> = {
  pt: { title: "Vitrine de Troféus", add: "Adicionar Prêmio", noData: "Vitrine vazia", noDataSub: "Adicione seus prêmios para construir sua lenda", save: "Salvar", cancel: "Cancelar", edit: "Editar", del: "Excluir", name: "Nome do Prêmio", type: "Tipo de Prêmio", season: "Temporada", competition: "Competição", details: "Detalhes / Notas", confirmDel: "Excluir este prêmio?" },
  en: { title: "Trophy Cabinet", add: "Add Award", noData: "Cabinet empty", noDataSub: "Add your awards to build your legacy", save: "Save", cancel: "Cancel", edit: "Edit", del: "Delete", name: "Award Name", type: "Award Type", season: "Season", competition: "Competition", details: "Details / Notes", confirmDel: "Delete this award?" },
  de: { title: "Trophäenschrank", add: "Auszeichnung hinzufügen", noData: "Schrank leer", noDataSub: "Füge deine Auszeichnungen hinzu, um dein Vermächtnis aufzubauen", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", del: "Löschen", name: "Name der Auszeichnung", type: "Typ", season: "Saison", competition: "Wettbewerb", details: "Details / Notizen", confirmDel: "Diese Auszeichnung löschen?" },
  es: { title: "Vitrina de Trofeos", add: "Añadir Premio", noData: "Vitrina vacía", noDataSub: "Añade tus premios para construir tu legado", save: "Guardar", cancel: "Cancelar", edit: "Editar", del: "Eliminar", name: "Nombre del Premio", type: "Tipo", season: "Temporada", competition: "Competición", details: "Detalles / Notas", confirmDel: "¿Eliminar este premio?" },
};

const EMPTY_FORM = { awardName: "", awardType: "ballon-dor", season: "", competition: "", details: "" };

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "9px 12px", borderRadius: 9,
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  color: "white", fontSize: 14, outline: "none", boxSizing: "border-box",
};

// ── Ghost slots shown in empty cabinet ──────────────────────────────────────
const GHOST_SLOTS = ["ballon-dor", "ucl-trophy", "wc-golden-ball", "pichichi", "potm", "toty"];

export function PlayerAwards({ careerId, lang }: Props) {
  const t = LABELS[lang] ?? LABELS.pt;
  const [awards, setAwards] = useState<PlayerAward[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlayerAward | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const fetchAwards = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/awards`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json() as { awards: PlayerAward[] };
        setAwards(data.awards);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchAwards(); }, [fetchAwards]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (a: PlayerAward) => {
    setEditing(a);
    setForm({ awardName: a.awardName, awardType: a.awardType ?? "custom", season: a.season ?? "", competition: a.competition ?? "", details: a.details ?? "" });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.awardName.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/awards/${editing.id}`, {
          method: "PATCH",
          headers: { ...authHeader(), "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        if (res.ok) {
          const d = await res.json() as { award: PlayerAward };
          setAwards(p => p.map(a => a.id === editing.id ? d.award : a));
        }
      } else {
        const res = await fetch(`/api/player/${careerId}/awards`, {
          method: "POST",
          headers: { ...authHeader(), "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        if (res.ok) {
          const d = await res.json() as { award: PlayerAward };
          setAwards(p => [...p, d.award]);
        }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(t.confirmDel)) return;
    try {
      await fetch(`/api/player/${careerId}/awards/${id}`, { method: "DELETE", headers: authHeader() });
      setAwards(p => p.filter(a => a.id !== id));
    } catch { /* ignore */ }
  };

  // Group awards by category in defined order
  const grouped = React.useMemo(() => {
    const byCategory: Record<string, PlayerAward[]> = {};
    for (const award of awards) {
      const entry = TROPHY_REGISTRY[award.awardType ?? "custom"];
      const cat = entry?.category ?? "outro";
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(award);
    }
    return byCategory;
  }, [awards]);

  const selectedEntry = TROPHY_REGISTRY[form.awardType] ?? TROPHY_REGISTRY["custom"];

  return (
    <div style={{ padding: "20px 24px", minHeight: "100%" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 22, margin: 0 }}>{t.title}</h2>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, margin: "4px 0 0" }}>
            {awards.length} {awards.length === 1 ? (lang === "en" ? "trophy" : lang === "de" ? "Trophäe" : lang === "es" ? "trofeo" : "troféu") : (lang === "en" ? "trophies" : lang === "de" ? "Trophäen" : lang === "es" ? "trofeos" : "troféus")}
          </p>
        </div>
        <button
          onClick={openCreate}
          style={{ padding: "10px 20px", borderRadius: 12, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
        >
          <span style={{ fontSize: 16 }}>+</span> {t.add}
        </button>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
          <div style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
        </div>
      ) : awards.length === 0 ? (
        <EmptyState lang={lang} t={t} onAdd={openCreate} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          {CATEGORY_ORDER.filter(cat => grouped[cat]?.length).map(cat => (
            <CategorySection
              key={cat}
              category={cat}
              awards={grouped[cat]}
              lang={lang}
              t={t}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onEdit={openEdit}
              onDelete={id => void handleDelete(id)}
            />
          ))}
          {/* Awards with unknown categories */}
          {grouped["outro"]?.length ? (
            <CategorySection
              category="outro"
              awards={grouped["outro"]}
              lang={lang}
              t={t}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onEdit={openEdit}
              onDelete={id => void handleDelete(id)}
            />
          ) : null}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <AwardModal
          t={t}
          lang={lang}
          form={form}
          editing={editing}
          saving={saving}
          selectedEntry={selectedEntry}
          onChangeForm={setForm}
          onSave={() => void handleSave()}
          onClose={() => { setShowForm(false); setEditing(null); }}
        />
      )}
    </div>
  );
}

// ── Empty state with ghost trophies ────────────────────────────────────────
function EmptyState({ lang, t, onAdd }: { lang: Lang; t: { noData: string; noDataSub: string; add: string }; onAdd: () => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 24 }}>
      <p style={{ color: "rgba(255,255,255,0.5)", fontWeight: 700, fontSize: 16, marginBottom: 6 }}>{t.noData}</p>
      <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 13, marginBottom: 32 }}>{t.noDataSub}</p>
      {/* Ghost slots */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 120px)", gap: 14, marginBottom: 36, justifyContent: "center" }}>
        {GHOST_SLOTS.map(type => {
          const entry = TROPHY_REGISTRY[type];
          const SvgComp = entry?.svg;
          return (
            <div key={type} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, opacity: 0.18, filter: "grayscale(1)" }}>
              <div style={{ width: 96, height: 96, borderRadius: 18, background: "rgba(255,255,255,0.04)", border: "1px dashed rgba(255,255,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {SvgComp && <SvgComp size={56} color="#ffffff" />}
              </div>
              <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 9, textAlign: "center", lineHeight: 1.2 }}>
                {entry?.label[lang] ?? type}
              </span>
            </div>
          );
        })}
      </div>
      <button onClick={onAdd} style={{ padding: "12px 28px", borderRadius: 14, background: `rgba(0,230,118,0.12)`, border: `1px solid rgba(0,230,118,0.3)`, color: "#00e676", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
        + {t.add}
      </button>
    </div>
  );
}

// ── Category section ────────────────────────────────────────────────────────
type TF = { edit: string; del: string };

function CategorySection({
  category, awards, lang, t, hoveredId, onHover, onEdit, onDelete,
}: {
  category: string; awards: PlayerAward[]; lang: Lang; t: TF;
  hoveredId: number | null; onHover: (id: number | null) => void;
  onEdit: (a: PlayerAward) => void; onDelete: (id: number) => void;
}) {
  const catLabel = CATEGORY_LABELS[category]?.[lang] ?? category;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <span style={{ color: "rgba(255,255,255,0.25)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>{catLabel}</span>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.06)" }} />
        <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 11 }}>{awards.length}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 14 }}>
        {awards.map(award => (
          <TrophyCard
            key={award.id}
            award={award}
            lang={lang}
            t={t}
            isHovered={hoveredId === award.id}
            onHover={onHover}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>
    </div>
  );
}

// ── Individual trophy card ─────────────────────────────────────────────────
function TrophyCard({
  award, lang, t, isHovered, onHover, onEdit, onDelete,
}: {
  award: PlayerAward; lang: Lang; t: TF;
  isHovered: boolean; onHover: (id: number | null) => void;
  onEdit: (a: PlayerAward) => void; onDelete: (id: number) => void;
}) {
  const entry = TROPHY_REGISTRY[award.awardType ?? "custom"] ?? TROPHY_REGISTRY["custom"];
  const SvgComp = entry.svg;
  const color = entry.color;

  return (
    <div
      onMouseEnter={() => onHover(award.id)}
      onMouseLeave={() => onHover(null)}
      style={{
        position: "relative", borderRadius: 18, padding: "18px 14px 14px",
        background: isHovered
          ? `linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)`
          : BG_CARD,
        border: `1px solid ${isHovered ? `${color}44` : BORDER}`,
        boxShadow: isHovered ? `0 0 24px ${color}22, 0 8px 32px rgba(0,0,0,0.4)` : "none",
        transition: "all 0.2s ease",
        cursor: "default",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
        textAlign: "center",
      }}
    >
      {/* Glow behind trophy */}
      {isHovered && (
        <div style={{ position: "absolute", top: "30%", left: "50%", transform: "translate(-50%, -50%)", width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${color}30 0%, transparent 70%)`, pointerEvents: "none" }} />
      )}

      {/* SVG Trophy */}
      <div style={{ position: "relative", zIndex: 1, filter: isHovered ? `drop-shadow(0 0 8px ${color}88)` : "none", transition: "filter 0.2s" }}>
        <SvgComp size={64} color={color} />
      </div>

      {/* Name */}
      <p style={{ color: "white", fontWeight: 700, fontSize: 12, lineHeight: 1.3, margin: 0 }}>
        {award.awardName}
      </p>

      {/* Meta */}
      <div style={{ display: "flex", flexDirection: "column", gap: 2, width: "100%" }}>
        {award.competition && (
          <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 10, margin: 0 }}>{award.competition}</p>
        )}
        {award.season && (
          <p style={{ color, fontSize: 11, fontWeight: 700, margin: 0 }}>{award.season}</p>
        )}
        {award.details && (
          <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, margin: "4px 0 0", lineHeight: 1.4 }}>{award.details}</p>
        )}
      </div>

      {/* Action buttons on hover */}
      <div style={{
        position: "absolute", top: 8, right: 8,
        display: "flex", gap: 4,
        opacity: isHovered ? 1 : 0,
        transition: "opacity 0.15s",
      }}>
        <button
          onClick={() => onEdit(award)}
          title={t.edit}
          style={{ width: 24, height: 24, borderRadius: 6, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", cursor: "pointer", color: "rgba(255,255,255,0.6)", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}
        >✏</button>
        <button
          onClick={() => onDelete(award.id)}
          title={t.del}
          style={{ width: 24, height: 24, borderRadius: 6, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.18)", cursor: "pointer", color: "rgba(239,68,68,0.7)", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}
        >×</button>
      </div>
    </div>
  );
}

// ── Create / Edit Modal ────────────────────────────────────────────────────
type FormState = { awardName: string; awardType: string; season: string; competition: string; details: string };

function AwardModal({
  t, lang, form, editing, saving, selectedEntry, onChangeForm, onSave, onClose,
}: {
  t: { name: string; type: string; season: string; competition: string; details: string; save: string; cancel: string; edit: string; add: string };
  lang: Lang;
  form: FormState;
  editing: PlayerAward | null;
  saving: boolean;
  selectedEntry: typeof TROPHY_REGISTRY[string];
  onChangeForm: React.Dispatch<React.SetStateAction<FormState>>;
  onSave: () => void;
  onClose: () => void;
}) {
  const SvgComp = selectedEntry?.svg ?? TROPHY_REGISTRY["custom"].svg;
  const color = selectedEntry?.color ?? "#00e676";

  // Group types by category for the dropdown
  const typesByCategory = React.useMemo(() => {
    const grouped: Record<string, string[]> = {};
    for (const [type, entry] of Object.entries(TROPHY_REGISTRY)) {
      const cat = entry.category;
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(type);
    }
    return grouped;
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(16px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ width: "100%", maxWidth: 500, borderRadius: 24, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "28px 24px", boxShadow: "0 24px 80px rgba(0,0,0,0.6)" }}>

        {/* Modal header */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 22 }}>
          {/* Live trophy preview */}
          <div style={{ width: 56, height: 56, borderRadius: 14, background: `rgba(${hexToRgb(color)}, 0.1)`, border: `1px solid ${color}44`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, filter: `drop-shadow(0 0 8px ${color}55)` }}>
            <SvgComp size={36} color={color} />
          </div>
          <div>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 17, margin: 0 }}>
              {editing ? t.edit : t.add}
            </h3>
            <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 12, margin: "3px 0 0" }}>
              {selectedEntry?.label[lang] ?? ""}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

          {/* Trophy type with category grouping */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.type}</label>
            <select
              value={form.awardType}
              onChange={e => onChangeForm(f => ({ ...f, awardType: e.target.value }))}
              style={{ ...inputStyle }}
            >
              {CATEGORY_ORDER.map(cat => (
                typesByCategory[cat]?.length ? (
                  <optgroup key={cat} label={CATEGORY_LABELS[cat]?.[lang] ?? cat} style={{ background: "#09090f" }}>
                    {typesByCategory[cat].map(type => (
                      <option key={type} value={type} style={{ background: "#09090f" }}>
                        {TROPHY_REGISTRY[type]?.label[lang] ?? type}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              ))}
              {/* Outro */}
              {typesByCategory["outro"]?.length ? (
                <optgroup label={CATEGORY_LABELS["outro"]?.[lang] ?? "Outro"} style={{ background: "#09090f" }}>
                  {typesByCategory["outro"].map(type => (
                    <option key={type} value={type} style={{ background: "#09090f" }}>
                      {TROPHY_REGISTRY[type]?.label[lang] ?? type}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>

          {/* Award name */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.name} *</label>
            <input
              value={form.awardName}
              onChange={e => onChangeForm(f => ({ ...f, awardName: e.target.value }))}
              placeholder={selectedEntry?.label[lang] ?? "Nome do prêmio"}
              style={inputStyle}
              autoFocus
            />
          </div>

          {/* Season + Competition row */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.season}</label>
              <input
                value={form.season}
                onChange={e => onChangeForm(f => ({ ...f, season: e.target.value }))}
                placeholder="2024/25"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.competition}</label>
              <input
                value={form.competition}
                onChange={e => onChangeForm(f => ({ ...f, competition: e.target.value }))}
                placeholder="Champions League"
                style={inputStyle}
              />
            </div>
          </div>

          {/* Details */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 5 }}>{t.details}</label>
            <textarea
              value={form.details}
              onChange={e => onChangeForm(f => ({ ...f, details: e.target.value }))}
              placeholder="..."
              rows={2}
              style={{ ...inputStyle, resize: "none" }}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >{t.cancel}</button>
          <button
            onClick={onSave}
            disabled={saving || !form.awardName.trim()}
            style={{ flex: 2, padding: 12, borderRadius: 12, background: color, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: saving || !form.awardName.trim() ? "not-allowed" : "pointer", border: "none", opacity: saving || !form.awardName.trim() ? 0.5 : 1, transition: "opacity 0.15s" }}
          >{saving ? "…" : t.save}</button>
        </div>
      </div>
    </div>
  );
}

// Helper: convert hex to "R,G,B" string for rgba()
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return G_RGB;
  return `${r},${g},${b}`;
}
