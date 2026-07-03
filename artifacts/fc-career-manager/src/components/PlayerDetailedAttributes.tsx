import { useState, useMemo, useRef, useEffect } from "react";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";
import { ATTR_CATEGORIES, STAR_ATTRS, ALL_ATTR_KEYS, parseAttributes, attrColor, type AttrValues, type AttrDef, type AttrCategory } from "@/lib/playerAttributesSchema";

const G = "#00e676";
const G_RGB = "0,230,118";
const BASE = 50;

const UI = {
  pt: { title: "Atributos", edit: "Editar", save: "Salvar", saving: "…", overall: "Geral", other: "Outras", improvement: "Custo da próxima melhoria", tapToEdit: "Toque em editar para ajustar os atributos", aiFill: "Preencher com IA", scanning: "Lendo imagem…", scanned: "atributos preenchidos — revise e salve", scanFail: "Não consegui ler a imagem. Tente uma foto mais nítida." },
  en: { title: "Attributes", edit: "Edit", save: "Save", saving: "…", overall: "Overall", other: "Other", improvement: "Next upgrade cost", tapToEdit: "Tap edit to adjust the attributes", aiFill: "Fill with AI", scanning: "Reading image…", scanned: "attributes filled — review and save", scanFail: "Couldn't read the image. Try a sharper photo." },
  de: { title: "Attribute", edit: "Bearbeiten", save: "Speichern", saving: "…", overall: "Gesamt", other: "Andere", improvement: "Kosten nächste Verbesserung", tapToEdit: "Auf Bearbeiten tippen zum Anpassen", aiFill: "Mit KI ausfüllen", scanning: "Bild wird gelesen…", scanned: "Attribute ausgefüllt — prüfen und speichern", scanFail: "Bild konnte nicht gelesen werden. Schärferes Foto versuchen." },
  es: { title: "Atributos", edit: "Editar", save: "Guardar", saving: "…", overall: "General", other: "Otras", improvement: "Coste de la próxima mejora", tapToEdit: "Toca editar para ajustar", aiFill: "Rellenar con IA", scanning: "Leyendo imagen…", scanned: "atributos rellenados — revisa y guarda", scanFail: "No pude leer la imagen. Prueba una foto más nítida." },
};

// Overall tier → color + label.
function overallColor(v: number): string {
  if (v >= 85) return "#22c55e";
  if (v >= 75) return "#84cc16";
  if (v >= 65) return "#eab308";
  if (v >= 50) return "#f97316";
  return "#ef4444";
}
const TIER: Record<Lang, string[]> = {
  pt: ["Em formação", "Mediano", "Bom", "Muito bom", "Craque"],
  en: ["Developing", "Average", "Good", "Very good", "Elite"],
  de: ["In Entwicklung", "Mittelmaß", "Gut", "Sehr gut", "Weltklasse"],
  es: ["En formación", "Medio", "Bueno", "Muy bueno", "Crack"],
};
function tierLabel(lang: Lang, v: number): string {
  const arr = TIER[lang] ?? TIER.pt;
  return v >= 85 ? arr[4] : v >= 75 ? arr[3] : v >= 65 ? arr[2] : v >= 50 ? arr[1] : arr[0];
}

// Circular overall gauge: ONLY the ring stroke is coloured — never the inside.
// The arc fills proportionally to the overall (a progress ring), sweeping a
// red→green gradient, so the higher the overall the more the circle closes.
function OverallGauge({ value, label, tier, size = 132 }: { value: number; label: string; tier: string; size?: number }) {
  // Ease the fill from 0 to the value on mount / change.
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0; const start = performance.now(); const from = 0; const dur = 850;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(from + (value - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const pct = Math.max(0, Math.min(1, shown / 99));
  const color = overallColor(value);
  const thickness = Math.max(6, size * 0.085);
  const r = (size - thickness) / 2;
  const cx = size / 2;
  const circ = 2 * Math.PI * r;
  const gradId = `ovr-grad-${size}`;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ display: "block", transform: "rotate(-90deg)" }}>
        <defs>
          {/* red → orange → yellow → green along the arc's bounding box */}
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="38%" stopColor="#f97316" />
            <stop offset="64%" stopColor="#eab308" />
            <stop offset="100%" stopColor="#22c55e" />
          </linearGradient>
        </defs>
        {/* faint full track — neutral, NOT coloured */}
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={thickness} />
        {/* progress arc — the only coloured element, grows with the overall */}
        <circle
          cx={cx} cy={cx} r={r} fill="none"
          stroke={`url(#${gradId})`} strokeWidth={thickness} strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)}
          style={{ filter: `drop-shadow(0 0 ${size * 0.04}px ${color}aa)` }}
        />
      </svg>
      {/* center — transparent interior, just the number */}
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, pointerEvents: "none" }}>
        <span style={{ color: "rgba(255,255,255,0.35)", fontSize: size * 0.085, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.12em" }}>{label}</span>
        <span style={{ color, fontSize: size * 0.34, fontWeight: 900, lineHeight: 1, textShadow: `0 0 18px ${color}66` }}>{Math.round(shown)}</span>
        <span style={{ color, fontSize: size * 0.085, fontWeight: 700 }}>{tier}</span>
      </div>
    </div>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,0.08)", overflow: "hidden", marginTop: 4 }}>
      <div style={{ height: "100%", width: `${Math.min(99, Math.max(1, value))}%`, background: `linear-gradient(90deg, #f97316, ${color})`, borderRadius: 2 }} />
    </div>
  );
}

function AttrRow({ attr, value, lang, editing, selected, onSelect, onChange }: {
  attr: AttrDef; value: number; lang: Lang; editing: boolean; selected: boolean; onSelect: () => void; onChange: (v: number) => void;
}) {
  const color = attrColor(value);
  return (
    <button onClick={onSelect} style={{ display: "block", width: "100%", textAlign: "left", padding: "5px 7px", borderRadius: 8, cursor: "pointer", background: selected ? `rgba(${G_RGB},0.1)` : "transparent", border: selected ? `1px solid rgba(${G_RGB},0.4)` : "1px solid transparent" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{attr.label[lang] ?? attr.label.pt}</span>
        {editing ? (
          <input type="number" min={1} max={99} value={value} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 0)))}
            className="no-number-spin"
            style={{ width: 42, padding: "2px 4px", borderRadius: 6, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.15)", color: "white", fontSize: 12, textAlign: "center", outline: "none" }} />
        ) : (
          <span style={{ color, fontSize: 13, fontWeight: 800, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{value}</span>
        )}
      </div>
      <Bar value={value} color={color} />
    </button>
  );
}

function Stars({ count, editing, onChange }: { count: number; editing: boolean; onChange: (v: number) => void }) {
  return (
    <div style={{ display: "flex", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} onClick={editing ? (e) => { e.stopPropagation(); onChange(i); } : undefined}
          style={{ color: i <= count ? "#fbbf24" : "rgba(255,255,255,0.18)", fontSize: 13, cursor: editing ? "pointer" : "default" }}>★</span>
      ))}
    </div>
  );
}

interface Props { career: PlayerCareer | null; lang: Lang; onSaved?: () => void; }

export function PlayerDetailedAttributes({ career, lang, onSaved }: Props) {
  const t = UI[lang] ?? UI.pt;
  const [values, setValues] = useState<AttrValues>(() => parseAttributes(career?.attributesDetail));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string>("agility");
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAiFile = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true); setScanMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const base64 = dataUrl.split(",")[1] ?? "";
      const data = await playerApiFetch<{ attributes: Record<string, number>; count: number }>("/player/attributes/scan", {
        method: "POST",
        body: JSON.stringify({ image: base64, mimeType: file.type || "image/jpeg" }),
      });
      if (data.attributes && Object.keys(data.attributes).length > 0) {
        setValues((p) => ({ ...p, ...data.attributes }));
        setEditing(true);
        setScanMsg({ ok: true, text: `${data.count} ${t.scanned}` });
      } else {
        setScanMsg({ ok: false, text: t.scanFail });
      }
    } catch {
      setScanMsg({ ok: false, text: t.scanFail });
    } finally {
      setScanning(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const val = (k: string) => values[k] ?? BASE;
  const setVal = (k: string, v: number) => setValues((p) => ({ ...p, [k]: v }));

  const overall = useMemo(() => {
    const nums = ALL_ATTR_KEYS.map((k) => values[k] ?? BASE);
    return Math.round(nums.reduce((s, n) => s + n, 0) / nums.length);
  }, [values]);

  const selDef: AttrDef | undefined = useMemo(() => ATTR_CATEGORIES.flatMap((c) => c.attrs).find((a) => a.key === selected), [selected]);
  const selCat: AttrCategory | undefined = useMemo(() => ATTR_CATEGORIES.find((c) => c.attrs.some((a) => a.key === selected)), [selected]);

  const save = async () => {
    if (!career) return;
    setSaving(true);
    try {
      await playerApiFetch(`/player/careers/${career.id}`, { method: "PATCH", body: JSON.stringify({ attributesDetail: JSON.stringify(values) }) });
      setEditing(false);
      onSaved?.();
    } catch { /* ignore */ }
    finally { setSaving(false); }
  };

  const selVal = selDef ? val(selDef.key) : 0;
  const selColor = attrColor(selVal);

  return (
    <div style={{ marginBottom: 18 }}>
      {/* Hero: overall gauge + title + actions */}
      <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 16, flexWrap: "wrap", padding: "16px 20px", borderRadius: 20, background: `linear-gradient(135deg, ${overallColor(overall)}14, rgba(255,255,255,0.02))`, border: "1px solid rgba(255,255,255,0.08)" }}>
        <OverallGauge value={overall} label={t.overall} tier={tierLabel(lang, overall)} />
        <div style={{ flex: 1, minWidth: 140 }}>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 19 }}>{t.title}</h3>
          <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 3, maxWidth: 280, lineHeight: 1.45 }}>{t.tapToEdit}</p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 }}>
          <button onClick={() => fileRef.current?.click()} disabled={scanning}
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 16px", borderRadius: 10, background: `rgba(${G_RGB},0.12)`, color: G, border: `1px solid rgba(${G_RGB},0.3)`, fontSize: 12, fontWeight: 700, cursor: scanning ? "default" : "pointer", opacity: scanning ? 0.7 : 1, whiteSpace: "nowrap" }}>
            {scanning ? (
              <div style={{ width: 13, height: 13, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
            ) : "✨"}
            {scanning ? t.scanning : t.aiFill}
          </button>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => void handleAiFile(e.target.files?.[0])} />
          <button onClick={() => (editing ? void save() : setEditing(true))} disabled={saving}
            style={{ padding: "8px 16px", borderRadius: 10, background: editing ? G : "rgba(255,255,255,0.05)", color: editing ? "#09090f" : "rgba(255,255,255,0.6)", border: editing ? "none" : "1px solid rgba(255,255,255,0.1)", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
            {saving ? t.saving : editing ? t.save : `✎ ${t.edit}`}
          </button>
        </div>
      </div>
      {scanMsg && (
        <div style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 9, fontSize: 12, background: scanMsg.ok ? `rgba(${G_RGB},0.1)` : "rgba(248,113,113,0.1)", border: scanMsg.ok ? `1px solid rgba(${G_RGB},0.25)` : "1px solid rgba(248,113,113,0.25)", color: scanMsg.ok ? G : "#f87171" }}>
          {scanMsg.ok ? "✅ " : "⚠️ "}{scanMsg.text}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
        {/* Categories grid */}
        <div style={{ flex: 1, minWidth: 280, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 14 }}>
          {ATTR_CATEGORIES.map((cat) => (
            <div key={cat.id}>
              <p style={{ color: cat.color, fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{cat.label[lang] ?? cat.label.pt}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {cat.attrs.map((a) => (
                  <AttrRow key={a.key} attr={a} value={val(a.key)} lang={lang} editing={editing} selected={selected === a.key} onSelect={() => setSelected(a.key)} onChange={(v) => setVal(a.key, v)} />
                ))}
              </div>
            </div>
          ))}
          {/* Other: star ratings */}
          <div>
            <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{t.other}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "2px 7px" }}>
              {STAR_ATTRS.map((s) => (
                <div key={s.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ color: "rgba(255,255,255,0.7)", fontSize: 12 }}>{s.label[lang] ?? s.label.pt}</span>
                  <Stars count={values[s.key] ?? 3} editing={editing} onChange={(v) => setVal(s.key, v)} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Detail panel */}
        {selDef && selCat && (
          <div style={{ width: 250, maxWidth: "100%", flexShrink: 0, borderRadius: 16, padding: "18px 20px", background: "rgba(255,255,255,0.025)", border: `1px solid rgba(${selCat.rgb},0.25)` }}>
            <p style={{ color: selCat.color, fontSize: 13, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em" }}>{(selDef.label[lang] ?? selDef.label.pt)} ({selDef.abbr})</p>
            <p style={{ color: selColor, fontSize: 44, fontWeight: 900, lineHeight: 1, margin: "10px 0 6px" }}>{selVal}</p>
            <Bar value={selVal} color={selColor} />
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 1.5, marginTop: 14 }}>{selDef.desc[lang] ?? selDef.desc.pt}</p>
            <p style={{ color: "rgba(255,255,255,0.25)", fontSize: 10, marginTop: 14 }}>{selCat.label[lang] ?? selCat.label.pt}</p>
            {!editing && <p style={{ color: "rgba(255,255,255,0.2)", fontSize: 10, marginTop: 12, fontStyle: "italic" }}>{t.tapToEdit}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
