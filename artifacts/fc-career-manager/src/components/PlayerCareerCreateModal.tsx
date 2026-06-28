import { useState, useMemo, useRef, useEffect } from "react";
import type { PlayerCareer } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";
import { COUNTRIES } from "@/lib/countryList";
import { proxyImageUrl } from "@/lib/proxyImage";

const BG = "#09090f";
const G = "#00e676";
const G_RGB = "0,230,118";

const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "CF", "ST"];

const POS_COLOR: Record<string, string> = {
  GK: "#f59e0b", CB: "#3b82f6", LB: "#3b82f6", RB: "#3b82f6",
  CDM: "#8b5cf6", CM: "#8b5cf6", CAM: "#8b5cf6",
  LW: "#00e676", RW: "#00e676", CF: "#00e676", ST: "#00e676",
};

const I18N: Record<Lang, Record<string, string>> = {
  pt: {
    eyebrow: "Modo Jogador", title: "Nova Carreira",
    photoTitle: "Foto do jogador",
    photoHint: "Para uma foto de alta qualidade, mande uma foto do seu jogador no ChatGPT com o prompt abaixo.",
    copyPrompt: "Copiar prompt", copied: "Copiado!", ownPrompt: "ou use um prompt de sua preferência",
    add: "Adicionar foto", change: "Trocar", remove: "Remover", uploading: "Enviando…",
    name: "Nome do jogador", namePh: "Lionel Messi",
    position: "Posição", birth: "Nascimento", birthPh: "2000",
    nationality: "Nacionalidade", club: "Primeiro clube",
    pickCountry: "Selecionar país", pickClub: "Selecionar clube",
    searchCountry: "Buscar país…", searchClub: "Buscar clube ou liga…",
    noClub: "Agente livre", freeAgent: "Sem clube",
    cancel: "Cancelar", create: "Criar carreira", creating: "Criando…",
    err: "Erro ao criar carreira", noResults: "Nenhum resultado",
  },
  en: {
    eyebrow: "Player Mode", title: "New Career",
    photoTitle: "Player photo",
    photoHint: "For a high-quality photo, send a picture of your player to ChatGPT with the prompt below.",
    copyPrompt: "Copy prompt", copied: "Copied!", ownPrompt: "or use a prompt of your choice",
    add: "Add photo", change: "Change", remove: "Remove", uploading: "Uploading…",
    name: "Player name", namePh: "Lionel Messi",
    position: "Position", birth: "Birth year", birthPh: "2000",
    nationality: "Nationality", club: "First club",
    pickCountry: "Select country", pickClub: "Select club",
    searchCountry: "Search country…", searchClub: "Search club or league…",
    noClub: "Free agent", freeAgent: "No club",
    cancel: "Cancel", create: "Create career", creating: "Creating…",
    err: "Failed to create career", noResults: "No results",
  },
  de: {
    eyebrow: "Spieler-Modus", title: "Neue Karriere",
    photoTitle: "Spielerfoto",
    photoHint: "Für ein hochwertiges Foto: Schicke ein Bild deines Spielers mit dem Prompt unten an ChatGPT.",
    copyPrompt: "Prompt kopieren", copied: "Kopiert!", ownPrompt: "oder nutze einen eigenen Prompt",
    add: "Foto hinzufügen", change: "Ändern", remove: "Entfernen", uploading: "Lädt…",
    name: "Spielername", namePh: "Lionel Messi",
    position: "Position", birth: "Geburtsjahr", birthPh: "2000",
    nationality: "Nationalität", club: "Erster Verein",
    pickCountry: "Land wählen", pickClub: "Verein wählen",
    searchCountry: "Land suchen…", searchClub: "Verein oder Liga suchen…",
    noClub: "Vereinslos", freeAgent: "Kein Verein",
    cancel: "Abbrechen", create: "Karriere erstellen", creating: "Erstelle…",
    err: "Fehler beim Erstellen", noResults: "Keine Ergebnisse",
  },
  es: {
    eyebrow: "Modo Jugador", title: "Nueva Carrera",
    photoTitle: "Foto del jugador",
    photoHint: "Para una foto de alta calidad, envía una foto de tu jugador a ChatGPT con el prompt de abajo.",
    copyPrompt: "Copiar prompt", copied: "¡Copiado!", ownPrompt: "o usa un prompt de tu preferencia",
    add: "Agregar foto", change: "Cambiar", remove: "Quitar", uploading: "Subiendo…",
    name: "Nombre del jugador", namePh: "Lionel Messi",
    position: "Posición", birth: "Año de nacimiento", birthPh: "2000",
    nationality: "Nacionalidad", club: "Primer club",
    pickCountry: "Seleccionar país", pickClub: "Seleccionar club",
    searchCountry: "Buscar país…", searchClub: "Buscar club o liga…",
    noClub: "Agente libre", freeAgent: "Sin club",
    cancel: "Cancelar", create: "Crear carrera", creating: "Creando…",
    err: "Error al crear la carrera", noResults: "Sin resultados",
  },
};

const PROMPT: Record<Lang, string> = {
  pt: "Transforme a foto que enviei em uma foto de perfil profissional de jogador de futebol. Mantenha fielmente o rosto, os traços e o tom de pele da pessoa. Gere um retrato realista e nítido, enquadrado do peito para cima, com o jogador vestindo um uniforme de futebol moderno e neutro. Fundo de estádio levemente desfocado, com iluminação cinematográfica de jogo noturno. Expressão confiante, olhando para a câmera. Estilo de foto oficial de elenco / card de jogador, altíssima qualidade e proporção 1:1 (quadrada). Não adicione textos, logos nem marcas d'água.",
  en: "Turn the photo I sent into a professional football player profile picture. Faithfully keep the person's face, features and skin tone. Generate a sharp, realistic chest-up portrait of the player wearing a modern, neutral football kit. Slightly blurred stadium background with cinematic night-match lighting. Confident expression looking at the camera. Official squad photo / player card style, very high quality, 1:1 (square) ratio. Do not add any text, logos or watermarks.",
  de: "Verwandle das gesendete Foto in ein professionelles Profilbild eines Fußballspielers. Behalte Gesicht, Züge und Hautton der Person originalgetreu bei. Erzeuge ein scharfes, realistisches Porträt ab Brusthöhe, der Spieler trägt ein modernes, neutrales Fußballtrikot. Leicht unscharfer Stadionhintergrund mit cineastischem Flutlicht. Selbstbewusster Blick in die Kamera. Stil eines offiziellen Kaderfotos / einer Spielerkarte, sehr hohe Qualität, Format 1:1 (quadratisch). Keine Texte, Logos oder Wasserzeichen hinzufügen.",
  es: "Convierte la foto que envié en una foto de perfil profesional de jugador de fútbol. Mantén fielmente el rostro, los rasgos y el tono de piel de la persona. Genera un retrato realista y nítido, encuadrado del pecho hacia arriba, con el jugador vistiendo una camiseta de fútbol moderna y neutra. Fondo de estadio ligeramente desenfocado, con iluminación cinematográfica de partido nocturno. Expresión segura mirando a la cámara. Estilo de foto oficial de plantilla / carta de jugador, altísima calidad y proporción 1:1 (cuadrada). No añadas textos, logos ni marcas de agua.",
};

function posColor(pos: string) { return POS_COLOR[pos] ?? G; }

async function uploadPhoto(file: File): Promise<string> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/storage/uploads/file?folder=player-photos", { method: "POST", body: form });
    if (res.ok) {
      const { url } = (await res.json()) as { url?: string };
      if (url) return url;
    }
  } catch { /* fall through to base64 */ }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

interface Props {
  allClubs: ClubEntry[];
  lang: Lang;
  onClose: () => void;
  onCreated: (career: PlayerCareer) => void;
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 10,
  background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  color: "white", fontSize: 14, outline: "none", boxSizing: "border-box",
};
const labelStyle: React.CSSProperties = {
  color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700,
  letterSpacing: "0.1em", textTransform: "uppercase", display: "block", marginBottom: 7,
};

export function PlayerCareerCreateModal({ allClubs, lang, onClose, onCreated }: Props) {
  const t = I18N[lang] ?? I18N.pt;

  const [playerName, setPlayerName] = useState("");
  const [position, setPosition] = useState("ST");
  const [birthYear, setBirthYear] = useState("");
  const [nationality, setNationality] = useState("");
  const [nationFlag, setNationFlag] = useState("");
  const [club, setClub] = useState<ClubEntry | null>(null);
  const [photo, setPhoto] = useState("");
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const [showCountry, setShowCountry] = useState(false);
  const [showClub, setShowClub] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadPhoto(file);
      setPhoto(url);
    } finally {
      setUploading(false);
    }
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(PROMPT[lang] ?? PROMPT.pt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };

  const handleCreate = async () => {
    if (!playerName.trim()) return;
    setCreating(true);
    setError("");
    try {
      const data = await playerApiFetch<{ career: PlayerCareer }>("/player/careers", {
        method: "POST",
        body: JSON.stringify({
          playerName: playerName.trim(),
          position,
          nationality,
          birthYear: birthYear ? parseInt(birthYear, 10) : undefined,
          photo,
          clubName: club?.name ?? "",
          clubLogo: club?.logo ?? "",
          clubLeague: club?.league ?? "",
        }),
      });
      onCreated(data.career);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "100%", maxWidth: 440, maxHeight: "92vh", overflowY: "auto", borderRadius: 22, background: "rgba(12,10,22,0.99)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 24px 70px rgba(0,0,0,0.6)", scrollbarWidth: "none" as const }}>

        {/* Header with glow */}
        <div style={{ position: "relative", overflow: "hidden", padding: "26px 24px 20px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ position: "absolute", inset: 0, opacity: 0.14, pointerEvents: "none", backgroundImage: `radial-gradient(circle at 50% 0%, ${G} 0%, transparent 60%)` }} />
          <div style={{ position: "relative" }}>
            <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: G, marginBottom: 8 }}>🎮 {t.eyebrow}</p>
            <h2 style={{ color: "white", fontWeight: 900, fontSize: 22, lineHeight: 1 }}>{t.title}</h2>
          </div>
        </div>

        <div style={{ padding: "22px 24px 26px" }}>

          {/* ── Photo + ChatGPT tip ── */}
          <div style={{ display: "flex", gap: 16, marginBottom: 22 }}>
            {/* Avatar dropzone */}
            <div style={{ flexShrink: 0 }}>
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                style={{
                  width: 92, height: 92, borderRadius: "50%", cursor: uploading ? "default" : "pointer",
                  border: photo ? `2px solid rgba(${G_RGB},0.5)` : "2px dashed rgba(255,255,255,0.18)",
                  background: photo ? `url(${photo.startsWith("http") || photo.startsWith("data:") || photo.startsWith("blob:") ? photo : `/api/storage${photo}`}) center/cover` : "rgba(255,255,255,0.03)",
                  display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden",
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
              <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
                onChange={(e) => void handlePhoto(e.target.files?.[0])} />
              <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 8 }}>
                <button onClick={() => fileRef.current?.click()} style={{ background: "none", border: "none", color: G, fontSize: 10, fontWeight: 700, cursor: "pointer", padding: 0 }}>
                  {photo ? t.change : t.add}
                </button>
                {photo && (
                  <button onClick={() => setPhoto("")} style={{ background: "none", border: "none", color: "rgba(248,113,113,0.7)", fontSize: 10, fontWeight: 700, cursor: "pointer", padding: 0 }}>
                    {t.remove}
                  </button>
                )}
              </div>
            </div>

            {/* Tip */}
            <div style={{ flex: 1, minWidth: 0, borderRadius: 14, padding: "12px 13px", background: `rgba(${G_RGB},0.05)`, border: `1px solid rgba(${G_RGB},0.13)` }}>
              <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, lineHeight: 1.5, marginBottom: 9 }}>
                💡 {t.photoHint}
              </p>
              <button
                onClick={() => void copyPrompt()}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, background: copied ? `rgba(${G_RGB},0.2)` : `rgba(${G_RGB},0.12)`, border: `1px solid rgba(${G_RGB},0.3)`, color: G, fontSize: 11, fontWeight: 700, cursor: "pointer", transition: "background 0.2s" }}
              >
                {copied ? (
                  <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                ) : (
                  <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                )}
                {copied ? t.copied : t.copyPrompt}
              </button>
              <p style={{ color: "rgba(255,255,255,0.28)", fontSize: 10, marginTop: 8, fontStyle: "italic" }}>{t.ownPrompt}</p>
            </div>
          </div>

          {/* ── Name ── */}
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>{t.name} *</label>
            <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder={t.namePh} autoFocus style={inputStyle}
              onKeyDown={(e) => { if (e.key === "Enter" && playerName.trim() && !showClub && !showCountry) void handleCreate(); }} />
          </div>

          {/* ── Position + Birth ── */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
            <div>
              <label style={labelStyle}>{t.position}</label>
              <select value={position} onChange={(e) => setPosition(e.target.value)} style={inputStyle}>
                {POSITIONS.map((p) => <option key={p} value={p} style={{ background: BG }}>{p}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>{t.birth}</label>
              <input value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder={t.birthPh} type="number" min={1950} max={2015} style={inputStyle} />
            </div>
          </div>

          {/* ── Nationality selector ── */}
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>{t.nationality}</label>
            <button onClick={() => setShowCountry(true)} style={{ ...inputStyle, display: "flex", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
              {nationality ? (
                <>
                  <span style={{ fontSize: 18 }}>{nationFlag}</span>
                  <span style={{ flex: 1 }}>{nationality}</span>
                </>
              ) : (
                <span style={{ flex: 1, color: "rgba(255,255,255,0.35)" }}>{t.pickCountry}</span>
              )}
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.3)" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
          </div>

          {/* ── Club selector ── */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>{t.club}</label>
            <button onClick={() => setShowClub(true)} style={{ ...inputStyle, display: "flex", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
              {club ? (
                <>
                  <img src={proxyImageUrl(club.logo)} alt="" style={{ width: 22, height: 22, objectFit: "contain", flexShrink: 0 }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{club.name}</span>
                  <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 11 }}>{club.league}</span>
                </>
              ) : (
                <span style={{ flex: 1, color: "rgba(255,255,255,0.35)" }}>{t.pickClub}</span>
              )}
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.3)" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
            </button>
          </div>

          {error && (
            <div style={{ marginBottom: 14, padding: "9px 13px", borderRadius: 9, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.22)", color: "#f87171", fontSize: 12 }}>
              ⚠️ {error}
            </div>
          )}

          {/* ── Actions ── */}
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={{ flex: 1, padding: "12px", borderRadius: 11, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              {t.cancel}
            </button>
            <button onClick={() => void handleCreate()} disabled={creating || !playerName.trim()}
              style={{ flex: 2, padding: "12px", borderRadius: 11, background: G, color: BG, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", opacity: creating || !playerName.trim() ? 0.6 : 1, boxShadow: !creating && playerName.trim() ? `0 4px 16px rgba(${G_RGB},0.3)` : "none" }}>
              {creating ? t.creating : t.create}
            </button>
          </div>
        </div>
      </div>

      {showCountry && (
        <CountryPicker
          t={t}
          onPick={(c) => { setNationality(c.name); setNationFlag(c.flag); setShowCountry(false); }}
          onClose={() => setShowCountry(false)}
        />
      )}
      {showClub && (
        <ClubPicker
          t={t}
          clubs={allClubs}
          onPick={(c) => { setClub(c); setShowClub(false); }}
          onClear={() => { setClub(null); setShowClub(false); }}
          onClose={() => setShowClub(false)}
        />
      )}
    </div>
  );
}

/* ─────────────── Country picker ─────────────── */
function CountryPicker({ t, onPick, onClose }: { t: Record<string, string>; onPick: (c: { name: string; flag: string }) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(s)) : COUNTRIES;
  }, [q]);
  return (
    <PickerShell title={t.nationality} onClose={onClose}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchCountry} autoFocus style={{ ...inputStyle, marginBottom: 12 }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, overflowY: "auto", flex: 1, scrollbarWidth: "none" as const, paddingBottom: 4 }}>
        {filtered.length === 0 && <p style={{ gridColumn: "1 / -1", textAlign: "center", color: "rgba(255,255,255,0.3)", fontSize: 12, padding: "20px 0" }}>{t.noResults}</p>}
        {filtered.map((c) => (
          <button key={c.name} onClick={() => onPick(c)}
            style={{ display: "flex", alignItems: "center", gap: 9, padding: "10px 11px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", color: "white", cursor: "pointer", textAlign: "left" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.03)")}>
            <span style={{ fontSize: 20, flexShrink: 0 }}>{c.flag}</span>
            <span style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
          </button>
        ))}
      </div>
    </PickerShell>
  );
}

/* ─────────────── Club picker ─────────────── */
function ClubPicker({ t, clubs, onPick, onClear, onClose }: { t: Record<string, string>; clubs: ClubEntry[]; onPick: (c: ClubEntry) => void; onClear: () => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = s ? clubs.filter((c) => c.name.toLowerCase().includes(s) || c.league.toLowerCase().includes(s)) : clubs;
    return base.slice(0, 300);
  }, [q, clubs]);
  return (
    <PickerShell title={t.club} onClose={onClose}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchClub} autoFocus style={{ ...inputStyle, marginBottom: 12 }} />
      <button onClick={onClear} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px", borderRadius: 10, background: "rgba(255,255,255,0.02)", border: "1px dashed rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.5)", cursor: "pointer", marginBottom: 8, width: "100%", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
        🏳️ {t.noClub}
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, overflowY: "auto", flex: 1, scrollbarWidth: "none" as const, paddingBottom: 4 }}>
        {filtered.length === 0 && <p style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", fontSize: 12, padding: "20px 0" }}>{t.noResults}</p>}
        {filtered.map((c) => (
          <button key={`${c.id}-${c.name}`} onClick={() => onPick(c)}
            style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", borderRadius: 11, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", color: "white", cursor: "pointer", textAlign: "left", width: "100%" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.03)")}>
            <div style={{ width: 30, height: 30, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src={proxyImageUrl(c.logo)} alt="" style={{ maxWidth: 28, maxHeight: 28, objectFit: "contain" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</p>
              <p style={{ fontSize: 10, color: "rgba(255,255,255,0.32)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.league}</p>
            </div>
          </button>
        ))}
      </div>
    </PickerShell>
  );
}

/* ─────────────── Shared picker shell ─────────────── */
function PickerShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 110, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, height: "78vh", display: "flex", flexDirection: "column", borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "18px 18px 16px", boxShadow: "0 24px 70px rgba(0,0,0,0.6)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <h3 style={{ color: "white", fontWeight: 800, fontSize: 16 }}>{title}</h3>
          <button onClick={onClose} style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 14 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
