import React, { useState, useEffect, useCallback, useRef } from "react";
import type { PlayerAward } from "@/types/player";
import { getEffectiveToken } from "@/lib/careerStorage";
import type { Lang } from "@/lib/i18n";
import {
  TROPHY_REGISTRY,
  CATEGORY_META,
  CATEGORY_ORDER,
  type Category,
} from "./PlayerTrophySVGs";

/* ── constants ──────────────────────────────────────────────────────────── */
const G = "#00e676";
const G_RGB = "0,230,118";

function authHeader(): Record<string, string> {
  const token = getEffectiveToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* ── i18n ───────────────────────────────────────────────────────────────── */
interface UI {
  title: string; total: string; add: string; all: string;
  noData: string; noDataSub: string;
  name: string; type: string; season: string; competition: string; details: string;
  save: string; cancel: string; edit: string; del: string; confirmDel: string;
  trophies: string;
}
const L: Record<Lang, UI> = {
  pt: { title: "Vitrine de Troféus", total: "troféus", add: "Adicionar Troféu", all: "Todos", noData: "Vitrine vazia", noDataSub: "Adicione seus troféus e prêmios para construir sua lenda", name: "Nome do Prêmio *", type: "Tipo de Prêmio", season: "Temporada", competition: "Competição / Liga", details: "Detalhes", save: "Salvar", cancel: "Cancelar", edit: "Editar", del: "Excluir", confirmDel: "Excluir este troféu?", trophies: "troféus" },
  en: { title: "Trophy Cabinet", total: "trophies", add: "Add Trophy", all: "All", noData: "Cabinet empty", noDataSub: "Add your trophies and awards to build your legacy", name: "Award Name *", type: "Award Type", season: "Season", competition: "Competition / League", details: "Details", save: "Save", cancel: "Cancel", edit: "Edit", del: "Delete", confirmDel: "Delete this trophy?", trophies: "trophies" },
  de: { title: "Trophäenschrank", total: "Trophäen", add: "Auszeichnung hinzufügen", all: "Alle", noData: "Schrank leer", noDataSub: "Füge Trophäen hinzu, um dein Vermächtnis aufzubauen", name: "Name *", type: "Typ", season: "Saison", competition: "Wettbewerb / Liga", details: "Details", save: "Speichern", cancel: "Abbrechen", edit: "Bearbeiten", del: "Löschen", confirmDel: "Trophäe löschen?", trophies: "Trophäen" },
  es: { title: "Vitrina de Trofeos", total: "trofeos", add: "Añadir Trofeo", all: "Todos", noData: "Vitrina vacía", noDataSub: "Añade tus trofeos y premios para construir tu legado", name: "Nombre del Premio *", type: "Tipo", season: "Temporada", competition: "Competición / Liga", details: "Detalles", save: "Guardar", cancel: "Cancelar", edit: "Editar", del: "Eliminar", confirmDel: "¿Eliminar este trofeo?", trophies: "trofeos" },
};

/* ── types ──────────────────────────────────────────────────────────────── */
interface Props { careerId: number; lang: Lang }
type FormState = { awardName: string; awardType: string; season: string; competition: string; details: string };
const EMPTY_FORM: FormState = { awardName: "", awardType: "ballon-dor", season: "", competition: "", details: "" };

/* ── input base style ───────────────────────────────────────────────────── */
const inp: React.CSSProperties = {
  width: "100%", padding: "10px 13px", borderRadius: 10,
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  color: "white", fontSize: 14, outline: "none", boxSizing: "border-box",
};

/* ══════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════════════════════════ */
export function PlayerAwards({ careerId, lang }: Props) {
  const t = L[lang] ?? L.pt;
  const [awards, setAwards]   = useState<PlayerAward[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm]   = useState(false);
  const [editing, setEditing]     = useState<PlayerAward | null>(null);
  const [form, setForm]           = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving]       = useState(false);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  /* fetch */
  const fetchAwards = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/player/${careerId}/awards`, { headers: authHeader() });
      if (res.ok) setAwards((await res.json() as { awards: PlayerAward[] }).awards);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [careerId]);

  useEffect(() => { void fetchAwards(); }, [fetchAwards]);

  /* open modal */
  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit   = (a: PlayerAward) => {
    setEditing(a);
    setForm({ awardName: a.awardName, awardType: a.awardType ?? "custom", season: a.season ?? "", competition: a.competition ?? "", details: a.details ?? "" });
    setShowForm(true);
  };

  /* save */
  const handleSave = async () => {
    if (!form.awardName.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        const res = await fetch(`/api/player/${careerId}/awards/${editing.id}`, { method: "PATCH", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { award: PlayerAward }; setAwards(p => p.map(a => a.id === editing.id ? d.award : a)); }
      } else {
        const res = await fetch(`/api/player/${careerId}/awards`, { method: "POST", headers: { ...authHeader(), "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (res.ok) { const d = await res.json() as { award: PlayerAward }; setAwards(p => [...p, d.award]); }
      }
      setShowForm(false); setEditing(null);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  /* delete */
  const handleDelete = async (id: number) => {
    if (!confirm(t.confirmDel)) return;
    try {
      await fetch(`/api/player/${careerId}/awards/${id}`, { method: "DELETE", headers: authHeader() });
      setAwards(p => p.filter(a => a.id !== id));
    } catch { /* ignore */ }
  };

  /* group by category */
  const grouped = React.useMemo(() => {
    const m: Record<string, PlayerAward[]> = {};
    for (const a of awards) {
      const cat = TROPHY_REGISTRY[a.awardType ?? "custom"]?.category ?? "outro";
      (m[cat] ??= []).push(a);
    }
    return m;
  }, [awards]);

  /* categories that actually have awards (for filter pills) */
  const activeCats = CATEGORY_ORDER.filter(c => grouped[c]?.length);

  /* scroll to section on filter click */
  const scrollTo = (cat: string) => {
    setActiveFilter(cat);
    if (cat === "all") { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    sectionRefs.current[cat]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* filtered display: "all" shows everything in order, otherwise only that cat */
  const displayOrder: Category[] = activeFilter === "all"
    ? activeCats
    : activeCats.filter(c => c === activeFilter);

  return (
    <div style={{ padding: "20px 24px 48px", minHeight: "100%" }}>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ color: "white", fontWeight: 900, fontSize: 22, margin: 0, letterSpacing: "-0.02em" }}>{t.title}</h2>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, margin: "4px 0 0" }}>
            {awards.length} {t.total}
          </p>
        </div>
        <button
          onClick={openCreate}
          style={{ padding: "10px 20px", borderRadius: 12, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}
        >
          <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> {t.add}
        </button>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 80 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
        </div>
      ) : awards.length === 0 ? (
        <EmptyState lang={lang} t={t} onAdd={openCreate} />
      ) : (
        <>
          {/* ── Category filter pills ──────────────────────────────────── */}
          <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 24, scrollbarWidth: "none" }}>
            {/* "All" pill */}
            <FilterPill
              active={activeFilter === "all"}
              color={G}
              onClick={() => scrollTo("all")}
              count={awards.length}
              label={t.all}
              flag=""
            />
            {activeCats.map(cat => {
              const meta = CATEGORY_META[cat];
              return (
                <FilterPill
                  key={cat}
                  active={activeFilter === cat}
                  color={meta.color}
                  onClick={() => scrollTo(cat)}
                  count={grouped[cat].length}
                  label={meta.label[lang]}
                  flag={meta.flag}
                />
              );
            })}
          </div>

          {/* ── Trophy sections ─────────────────────────────────────────── */}
          <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
            {displayOrder.map(cat => (
              <LeagueSection
                key={cat}
                category={cat}
                awards={grouped[cat]}
                lang={lang}
                sectionRef={el => { sectionRefs.current[cat] = el; }}
                onEdit={openEdit}
                onDelete={id => void handleDelete(id)}
              />
            ))}
          </div>
        </>
      )}

      {/* ── Modal ────────────────────────────────────────────────────────── */}
      {showForm && (
        <AwardModal
          t={t}
          lang={lang}
          form={form}
          editing={editing}
          saving={saving}
          onChange={setForm}
          onSave={() => void handleSave()}
          onClose={() => { setShowForm(false); setEditing(null); }}
        />
      )}
    </div>
  );
}

/* ── Filter pill ────────────────────────────────────────────────────────── */
function FilterPill({ active, color, onClick, count, label, flag }: {
  active: boolean; color: string; onClick: () => void; count: number; label: string; flag: string;
}) {
  const rgb = hexToRgb(color);
  return (
    <button
      onClick={onClick}
      style={{
        flexShrink: 0, display: "flex", alignItems: "center", gap: 6,
        padding: "7px 14px", borderRadius: 20, cursor: "pointer", fontSize: 12, fontWeight: 600,
        background: active ? `rgba(${rgb},0.18)` : "rgba(255,255,255,0.04)",
        border: `1px solid ${active ? color + "66" : "rgba(255,255,255,0.08)"}`,
        color: active ? color : "rgba(255,255,255,0.5)",
        transition: "all 0.15s",
        whiteSpace: "nowrap",
      }}
    >
      {flag && <span>{flag}</span>}
      <span>{label}</span>
      <span style={{ background: active ? `rgba(${rgb},0.25)` : "rgba(255,255,255,0.08)", borderRadius: 10, padding: "1px 6px", fontSize: 10, fontWeight: 700 }}>
        {count}
      </span>
    </button>
  );
}

/* ── League section ─────────────────────────────────────────────────────── */
function LeagueSection({ category, awards, lang, sectionRef, onEdit, onDelete }: {
  category: Category; awards: PlayerAward[]; lang: Lang;
  sectionRef: (el: HTMLDivElement | null) => void;
  onEdit: (a: PlayerAward) => void; onDelete: (id: number) => void;
}) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META["outro"];
  const rgb = hexToRgb(meta.color);

  return (
    <div ref={sectionRef}>
      {/* Section header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        {/* Colored left accent bar */}
        <div style={{ width: 3, height: 32, borderRadius: 2, background: `linear-gradient(180deg, ${meta.color} 0%, ${meta.color}44 100%)`, flexShrink: 0 }} />
        {/* Flag + name */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 18 }}>{meta.flag}</span>
          <span style={{ color: "white", fontWeight: 800, fontSize: 15, letterSpacing: "-0.01em" }}>{meta.label[lang]}</span>
        </div>
        {/* Count badge */}
        <div style={{ padding: "2px 9px", borderRadius: 12, background: `rgba(${rgb},0.15)`, border: `1px solid rgba(${rgb},0.25)`, color: meta.color, fontSize: 11, fontWeight: 700 }}>
          {awards.length}
        </div>
        {/* Divider */}
        <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, rgba(${rgb},0.2) 0%, transparent 100%)` }} />
      </div>

      {/* Trophy grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(168px, 1fr))", gap: 14 }}>
        {awards.map(a => (
          <TrophyCard key={a.id} award={a} lang={lang} leagueColor={meta.color} onEdit={onEdit} onDelete={onDelete} />
        ))}
      </div>
    </div>
  );
}

/* ── Trophy card ────────────────────────────────────────────────────────── */
function TrophyCard({ award, lang, leagueColor, onEdit, onDelete }: {
  award: PlayerAward; lang: Lang; leagueColor: string;
  onEdit: (a: PlayerAward) => void; onDelete: (id: number) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const entry = TROPHY_REGISTRY[award.awardType ?? "custom"] ?? TROPHY_REGISTRY["custom"];
  const SvgComp = entry.svg;
  const tColor  = entry.color;
  const rgb     = hexToRgb(tColor);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "relative", borderRadius: 20, padding: "22px 14px 16px",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 11,
        textAlign: "center", cursor: "default",
        background: hovered
          ? `linear-gradient(160deg, rgba(${rgb},0.12) 0%, rgba(255,255,255,0.03) 100%)`
          : "rgba(255,255,255,0.03)",
        border: `1px solid ${hovered ? tColor + "55" : "rgba(255,255,255,0.07)"}`,
        boxShadow: hovered ? `0 0 28px rgba(${rgb},0.18), 0 8px 32px rgba(0,0,0,0.5)` : "none",
        transition: "all 0.2s ease",
      }}
    >
      {/* Glow orb */}
      {hovered && (
        <div style={{ position: "absolute", top: "38%", left: "50%", transform: "translate(-50%,-50%)", width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, rgba(${rgb},0.28) 0%, transparent 70%)`, pointerEvents: "none" }} />
      )}

      {/* League color stripe at top */}
      <div style={{ position: "absolute", top: 0, left: 16, right: 16, height: 2, borderRadius: "0 0 4px 4px", background: `linear-gradient(90deg, transparent, ${leagueColor}88, transparent)` }} />

      {/* SVG trophy */}
      <div style={{ position: "relative", zIndex: 1, filter: hovered ? `drop-shadow(0 0 10px rgba(${rgb},0.7))` : `drop-shadow(0 2px 4px rgba(0,0,0,0.4))`, transition: "filter 0.2s", transform: hovered ? "scale(1.06)" : "scale(1)", transitionProperty: "filter, transform" }}>
        <SvgComp size={68} color={tColor} />
      </div>

      {/* Trophy name */}
      <p style={{ color: "white", fontWeight: 700, fontSize: 12, lineHeight: 1.35, margin: 0, maxWidth: "100%" }}>
        {award.awardName}
      </p>

      {/* Meta */}
      <div style={{ display: "flex", flexDirection: "column", gap: 3, width: "100%", alignItems: "center" }}>
        {award.competition && (
          <span style={{ color: "rgba(255,255,255,0.35)", fontSize: 10 }}>{award.competition}</span>
        )}
        {award.season && (
          <span style={{ color: tColor, fontSize: 11, fontWeight: 800, letterSpacing: "0.04em" }}>{award.season}</span>
        )}
        {award.details && (
          <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, lineHeight: 1.4, marginTop: 2 }}>{award.details}</span>
        )}
      </div>

      {/* Hover actions */}
      <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4, opacity: hovered ? 1 : 0, transition: "opacity 0.15s" }}>
        <ActionBtn onClick={() => onEdit(award)} title="Edit" icon="✏" accent="rgba(255,255,255,0.1)" />
        <ActionBtn onClick={() => onDelete(award.id)} title="Delete" icon="×" accent="rgba(239,68,68,0.15)" red />
      </div>
    </div>
  );
}

function ActionBtn({ onClick, title, icon, accent, red }: {
  onClick: () => void; title: string; icon: string; accent: string; red?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{ width: 26, height: 26, borderRadius: 7, background: accent, border: `1px solid ${red ? "rgba(239,68,68,0.25)" : "rgba(255,255,255,0.12)"}`, cursor: "pointer", color: red ? "rgba(239,68,68,0.8)" : "rgba(255,255,255,0.65)", fontSize: red ? 16 : 12, display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      {icon}
    </button>
  );
}

/* ── Empty state ────────────────────────────────────────────────────────── */
const GHOST_TYPES = ["ballon-dor", "ucl-trophy", "wc-golden-ball", "golden-boot-pl", "pichichi", "toty", "potm", "capocannoniere"];

function EmptyState({ lang, t, onAdd }: { lang: Lang; t: UI; onAdd: () => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 0" }}>
      <p style={{ color: "rgba(255,255,255,0.55)", fontWeight: 800, fontSize: 18, marginBottom: 8 }}>{t.noData}</p>
      <p style={{ color: "rgba(255,255,255,0.22)", fontSize: 13, marginBottom: 40 }}>{t.noDataSub}</p>

      {/* Ghost trophies grid */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center", maxWidth: 700, marginBottom: 40 }}>
        {GHOST_TYPES.map(type => {
          const entry = TROPHY_REGISTRY[type];
          const SvgComp = entry?.svg;
          return (
            <div key={type} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, opacity: 0.15, filter: "grayscale(1)", transition: "opacity 0.2s" }}>
              <div style={{ width: 100, height: 110, borderRadius: 18, background: "rgba(255,255,255,0.03)", border: "1px dashed rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {SvgComp && <SvgComp size={60} color="#ffffff" />}
              </div>
              <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 9, textAlign: "center" }}>
                {entry?.label[lang]}
              </span>
            </div>
          );
        })}
      </div>

      <button
        onClick={onAdd}
        style={{ padding: "12px 32px", borderRadius: 14, background: `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 14, fontWeight: 700, cursor: "pointer" }}
      >
        + {t.add}
      </button>
    </div>
  );
}

/* ── Award Modal ────────────────────────────────────────────────────────── */
function AwardModal({ t, lang, form, editing, saving, onChange, onSave, onClose }: {
  t: UI; lang: Lang; form: FormState; editing: PlayerAward | null;
  saving: boolean; onChange: React.Dispatch<React.SetStateAction<FormState>>;
  onSave: () => void; onClose: () => void;
}) {
  const entry    = TROPHY_REGISTRY[form.awardType] ?? TROPHY_REGISTRY["custom"];
  const SvgComp  = entry.svg;
  const color    = entry.color;
  const catMeta  = CATEGORY_META[entry.category] ?? CATEGORY_META["outro"];
  const rgb      = hexToRgb(color);

  // Group types by category for optgroup
  const byCategory = React.useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const [type, e] of Object.entries(TROPHY_REGISTRY)) {
      (m[e.category] ??= []).push(type);
    }
    return m;
  }, []);

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(18px)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
    >
      <div style={{ width: "100%", maxWidth: 520, borderRadius: 24, background: "rgba(14,12,24,0.98)", border: "1px solid rgba(255,255,255,0.1)", padding: "28px 24px", boxShadow: "0 32px 96px rgba(0,0,0,0.7)", maxHeight: "90vh", overflowY: "auto" }}>

        {/* Modal header: live trophy preview */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
          <div style={{ width: 68, height: 68, borderRadius: 18, background: `rgba(${rgb},0.1)`, border: `1px solid rgba(${rgb},0.3)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, filter: `drop-shadow(0 0 10px rgba(${rgb},0.4))` }}>
            <SvgComp size={44} color={color} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 18, margin: "0 0 4px", letterSpacing: "-0.02em" }}>
              {editing ? t.edit : t.add}
            </h3>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 14 }}>{catMeta.flag}</span>
              <span style={{ color: color, fontSize: 12, fontWeight: 700 }}>{catMeta.label[lang]}</span>
              <span style={{ color: "rgba(255,255,255,0.2)", fontSize: 11 }}>·</span>
              <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11 }}>{entry.label[lang]}</span>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Type selector with optgroups */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>{t.type}</label>
            <select
              value={form.awardType}
              onChange={e => onChange(f => ({ ...f, awardType: e.target.value }))}
              style={{ ...inp }}
            >
              {CATEGORY_ORDER.map(cat => {
                const types = byCategory[cat];
                if (!types?.length) return null;
                const cMeta = CATEGORY_META[cat] ?? CATEGORY_META["outro"];
                return (
                  <optgroup key={cat} label={`${cMeta.flag} ${cMeta.label[lang]}`} style={{ background: "#09090f" }}>
                    {types.map(type => (
                      <option key={type} value={type} style={{ background: "#09090f" }}>
                        {TROPHY_REGISTRY[type]?.label[lang] ?? type}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {/* Award name */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>{t.name}</label>
            <input
              value={form.awardName}
              onChange={e => onChange(f => ({ ...f, awardName: e.target.value }))}
              placeholder={entry.label[lang]}
              style={inp}
              autoFocus
            />
          </div>

          {/* Season + Competition */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>{t.season}</label>
              <input value={form.season} onChange={e => onChange(f => ({ ...f, season: e.target.value }))} placeholder="2024/25" style={inp} />
            </div>
            <div>
              <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>{t.competition}</label>
              <input value={form.competition} onChange={e => onChange(f => ({ ...f, competition: e.target.value }))} placeholder="Champions League" style={inp} />
            </div>
          </div>

          {/* Details */}
          <div>
            <label style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, fontWeight: 600, display: "block", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>{t.details}</label>
            <textarea value={form.details} onChange={e => onChange(f => ({ ...f, details: e.target.value }))} placeholder="..." rows={2} style={{ ...inp, resize: "none" }} />
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 13, borderRadius: 12, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            {t.cancel}
          </button>
          <button
            onClick={onSave}
            disabled={saving || !form.awardName.trim()}
            style={{ flex: 2, padding: 13, borderRadius: 12, background: color, color: "#09090f", fontSize: 14, fontWeight: 800, cursor: saving || !form.awardName.trim() ? "not-allowed" : "pointer", border: "none", opacity: saving || !form.awardName.trim() ? 0.45 : 1, transition: "opacity 0.15s" }}
          >
            {saving ? "…" : t.save}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── util ───────────────────────────────────────────────────────────────── */
function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return isNaN(r) ? G_RGB : `${r},${g},${b}`;
}
