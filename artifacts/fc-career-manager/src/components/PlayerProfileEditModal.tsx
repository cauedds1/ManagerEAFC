import { useState, useRef } from "react";
import { countryNameFromStored, findCountryByName } from "@/lib/countryList";
import type { PlayerCareer } from "@/types/player";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";
import { uploadPhoto, FlagIcon, CountryPicker } from "@/components/PlayerCareerCreateModal";

const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "CF", "ST"];

const I18N: Record<Lang, Record<string, string>> = {
  pt: { title: "Editar Perfil", name: "Nome do jogador", namePh: "Lionel Messi", position: "Posição", birth: "Nascimento", birthPh: "2000", nationality: "Nacionalidade", pickCountry: "Selecionar país", photo: "Foto", add: "Adicionar foto", change: "Trocar", remove: "Remover", cancel: "Cancelar", save: "Salvar", saving: "Salvando…", err: "Erro ao salvar. Tente novamente.", searchCountry: "Buscar país…", noResults: "Nenhum resultado" },
  en: { title: "Edit Profile", name: "Player name", namePh: "Lionel Messi", position: "Position", birth: "Birth year", birthPh: "2000", nationality: "Nationality", pickCountry: "Select country", photo: "Photo", add: "Add photo", change: "Change", remove: "Remove", cancel: "Cancel", save: "Save", saving: "Saving…", err: "Couldn't save. Try again.", searchCountry: "Search country…", noResults: "No results" },
  de: { title: "Profil bearbeiten", name: "Spielername", namePh: "Lionel Messi", position: "Position", birth: "Geburtsjahr", birthPh: "2000", nationality: "Nationalität", pickCountry: "Land wählen", photo: "Foto", add: "Foto hinzufügen", change: "Ändern", remove: "Entfernen", cancel: "Abbrechen", save: "Speichern", saving: "Speichert…", err: "Speichern fehlgeschlagen. Erneut versuchen.", searchCountry: "Land suchen…", noResults: "Keine Ergebnisse" },
  es: { title: "Editar Perfil", name: "Nombre del jugador", namePh: "Lionel Messi", position: "Posición", birth: "Año de nacimiento", birthPh: "2000", nationality: "Nacionalidad", pickCountry: "Seleccionar país", photo: "Foto", add: "Agregar foto", change: "Cambiar", remove: "Quitar", cancel: "Cancelar", save: "Guardar", saving: "Guardando…", err: "No se pudo guardar. Inténtalo de nuevo.", searchCountry: "Buscar país…", noResults: "Sin resultados" },
};

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 10,
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  color: "white", fontSize: 14, outline: "none", boxSizing: "border-box",
};
const labelStyle: React.CSSProperties = {
  color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700,
  letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7,
};

function photoSrc(p: string): string {
  return p.startsWith("http") || p.startsWith("data:") || p.startsWith("blob:") ? p : `/api/storage${p}`;
}

interface Props {
  career: PlayerCareer;
  lang: Lang;
  onClose: () => void;
  onSaved: () => void;
}

export function PlayerProfileEditModal({ career, lang, onClose, onSaved }: Props) {
  const t = I18N[lang] ?? I18N.pt;
  const [playerName, setPlayerName] = useState(career.playerName ?? "");
  const [position, setPosition] = useState(career.position || "ST");
  const [birthYear, setBirthYear] = useState(career.birthYear ? String(career.birthYear) : "");
  const [nationality, setNationality] = useState(career.nationality ?? "");
  const [photo, setPhoto] = useState(career.photo ?? "");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [showCountry, setShowCountry] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try { setPhoto(await uploadPhoto(file)); }
    finally { setUploading(false); }
  };

  const handleSave = async () => {
    if (!playerName.trim()) return;
    setSaving(true);
    setError(false);
    try {
      await playerApiFetch(`/player/careers/${career.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          playerName: playerName.trim(),
          position,
          nationality,
          birthYear: birthYear ? parseInt(birthYear, 10) : undefined,
          photo,
        }),
      });
      onSaved();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, maxHeight: "92vh", overflowY: "auto", borderRadius: 22, background: "rgba(12,10,22,0.99)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 24px 70px rgba(0,0,0,0.6)", scrollbarWidth: "none" as const }}>

        {/* Header */}
        <div style={{ position: "relative", overflow: "hidden", padding: "22px 24px 18px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ position: "absolute", inset: 0, opacity: 0.12, pointerEvents: "none", backgroundImage: `radial-gradient(circle at 50% 0%, ${G} 0%, transparent 60%)` }} />
          <h2 style={{ position: "relative", color: "white", fontWeight: 900, fontSize: 20, lineHeight: 1 }}>✏️ {t.title}</h2>
        </div>

        <div style={{ padding: "20px 24px 24px" }}>
          {/* Photo */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              style={{
                width: 96, height: 96, borderRadius: "50%", cursor: uploading ? "default" : "pointer",
                border: photo ? `2px solid rgba(${G_RGB},0.5)` : "2px dashed rgba(255,255,255,0.18)",
                background: photo ? `url(${photoSrc(photo)}) center/cover` : "rgba(255,255,255,0.03)",
                display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                boxShadow: photo ? `0 0 24px rgba(${G_RGB},0.18)` : "none",
              }}
            >
              {uploading ? (
                <div style={{ width: 22, height: 22, borderRadius: "50%", border: `2px solid ${G}`, borderTopColor: "transparent" }} className="animate-spin" />
              ) : !photo ? (
                <svg width="26" height="26" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.4)" strokeWidth={1.6}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
              ) : null}
            </button>
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => void handlePhoto(e.target.files?.[0])} />
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => fileRef.current?.click()} style={{ background: "none", border: "none", color: G, fontSize: 11, fontWeight: 700, cursor: "pointer", padding: 0 }}>{photo ? t.change : t.add}</button>
              {photo && <button onClick={() => setPhoto("")} style={{ background: "none", border: "none", color: "rgba(248,113,113,0.7)", fontSize: 11, fontWeight: 700, cursor: "pointer", padding: 0 }}>{t.remove}</button>}
            </div>
          </div>

          {/* Name */}
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>{t.name} *</label>
            <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder={t.namePh} autoFocus style={inputStyle}
              onKeyDown={(e) => { if (e.key === "Enter" && playerName.trim() && !showCountry) void handleSave(); }} />
          </div>

          {/* Position + Birth */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
            <div>
              <label style={labelStyle}>{t.position}</label>
              <select value={position} onChange={(e) => setPosition(e.target.value)} style={{ ...inputStyle, colorScheme: "dark" }}>
                {POSITIONS.map((p) => <option key={p} value={p} style={{ background: BG }}>{p}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>{t.birth}</label>
              <input value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder={t.birthPh} type="number" min={1950} max={2015} style={inputStyle} />
            </div>
          </div>

          {/* Nationality */}
          <div style={{ marginBottom: 18 }}>
            <label style={labelStyle}>{t.nationality}</label>
            <button onClick={() => setShowCountry(true)} style={{ ...inputStyle, display: "flex", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
              {nationality ? (
                <>
                  <FlagIcon country={findCountryByName(nationality) ?? { name: nationality, flag: "" }} size={22} />
                  <span style={{ flex: 1 }}>{countryNameFromStored(nationality, lang)}</span>
                </>
              ) : (
                <span style={{ flex: 1, color: "rgba(255,255,255,0.35)" }}>{t.pickCountry}</span>
              )}
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.3)" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
          </div>

          {error && (
            <div style={{ marginBottom: 14, padding: "9px 13px", borderRadius: 9, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.22)", color: "#f87171", fontSize: 12 }}>⚠️ {t.err}</div>
          )}

          {/* Actions */}
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={{ flex: 1, padding: "12px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{t.cancel}</button>
            <button onClick={() => void handleSave()} disabled={saving || uploading || !playerName.trim()}
              style={{ flex: 2, padding: "12px", borderRadius: 11, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: saving || uploading || !playerName.trim() ? 0.6 : 1, boxShadow: !saving && playerName.trim() ? `0 4px 16px rgba(${G_RGB},0.3)` : "none" }}>
              {saving ? t.saving : t.save}
            </button>
          </div>
        </div>
      </div>

      {showCountry && (
        <CountryPicker
          t={{ nationality: t.nationality, searchCountry: t.searchCountry, noResults: t.noResults }}
          lang={lang}
          onPick={(c) => { setNationality(c.name); setShowCountry(false); }}
          onClose={() => setShowCountry(false)}
        />
      )}
    </div>
  );
}
