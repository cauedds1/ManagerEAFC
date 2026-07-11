import { useState, useMemo, useRef, useEffect } from "react";
import type { PlayerCareer } from "@/types/player";
import type { ClubEntry } from "@/types/club";
import type { Lang } from "@/lib/i18n";
import { playerApiFetch } from "@/lib/playerApi";
import { COUNTRIES, countryName } from "@/lib/countryList";
import { proxyImageUrl } from "@/lib/proxyImage";
import { getLeagueLogoUrl } from "@/lib/footballApiMap";
import { PERSONALITIES, type PersonalityId } from "@/lib/playerPersonalities";
import { PersonalityLogo } from "@/components/PersonalityLogo";
import { getEffectiveToken } from "@/lib/authToken";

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
    nationality: "Nacionalidade", club: "Primeiro clube", personality: "Personalidade", recFor: "Recomendado para",
    pickCountry: "Selecionar país", pickClub: "Selecionar clube",
    searchCountry: "Buscar país…", searchLeague: "Buscar liga ou time…", searchClub: "Buscar time…", teams: "times", leaguesHdr: "Ligas", teamsHdr: "Times",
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
    nationality: "Nationality", club: "First club", personality: "Personality", recFor: "Recommended for",
    pickCountry: "Select country", pickClub: "Select club",
    searchCountry: "Search country…", searchLeague: "Search league or team…", searchClub: "Search team…", teams: "teams", leaguesHdr: "Leagues", teamsHdr: "Teams",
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
    nationality: "Nationalität", club: "Erster Verein", personality: "Persönlichkeit", recFor: "Empfohlen für",
    pickCountry: "Land wählen", pickClub: "Verein wählen",
    searchCountry: "Land suchen…", searchLeague: "Liga oder Team suchen…", searchClub: "Team suchen…", teams: "Teams", leaguesHdr: "Ligen", teamsHdr: "Teams",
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
    nationality: "Nacionalidad", club: "Primer club", personality: "Personalidad", recFor: "Recomendado para",
    pickCountry: "Seleccionar país", pickClub: "Seleccionar club",
    searchCountry: "Buscar país…", searchLeague: "Buscar liga o equipo…", searchClub: "Buscar equipo…", teams: "equipos", leaguesHdr: "Ligas", teamsHdr: "Equipos",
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

// Flag emojis don't render on Windows (they show the 2-letter code), so we
// render real flag images instead. The ISO 3166-1 alpha-2 code is derived
// from the emoji's regional-indicator codepoints; subdivision flags
// (England/Scotland/Wales use tag sequences) need explicit codes.
const FLAG_CODE_OVERRIDE: Record<string, string> = {
  "Inglaterra": "gb-eng",
  "Escócia": "gb-sct",
  "País de Gales": "gb-wls",
};

function flagCode(country: { name: string; flag: string }): string | null {
  const override = FLAG_CODE_OVERRIDE[country.name];
  if (override) return override;
  const letters = Array.from(country.flag)
    .map((ch) => ch.codePointAt(0) ?? 0)
    .filter((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff)
    .map((cp) => String.fromCharCode(cp - 0x1f1e6 + 97)); // lowercase a–z
  return letters.length === 2 ? letters.join("") : null;
}

function LeagueLogo({ leagueId, size = 30 }: { leagueId: number; size?: number }) {
  const [err, setErr] = useState(false);
  if (leagueId > 0 && !err) {
    return (
      <div style={{ width: size, height: size, flexShrink: 0, borderRadius: 8, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <img src={getLeagueLogoUrl(leagueId)} alt="" style={{ maxWidth: size - 8, maxHeight: size - 8, objectFit: "contain" }} onError={() => setErr(true)} />
      </div>
    );
  }
  return (
    <div style={{ width: size, height: size, flexShrink: 0, borderRadius: 8, background: `rgba(${G_RGB},0.1)`, border: `1px solid rgba(${G_RGB},0.2)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={size * 0.5} height={size * 0.5} fill="none" viewBox="0 0 24 24" stroke={G} strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 3h14M5 3a2 2 0 00-2 2v3a7 7 0 0014 0V5a2 2 0 00-2-2M9 21h6m-3-6v6M12 15a5 5 0 010-10" /></svg>
    </div>
  );
}

export function FlagIcon({ country, size = 24 }: { country: { name: string; flag: string }; size?: number }) {
  const [err, setErr] = useState(false);
  const code = flagCode(country);
  if (code && !err) {
    return (
      <img
        src={`https://flagcdn.com/w40/${code}.png`}
        srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
        alt={country.name}
        width={size}
        style={{ height: "auto", borderRadius: 3, flexShrink: 0, boxShadow: "0 0 0 1px rgba(255,255,255,0.1)", display: "block" }}
        loading="lazy"
        onError={() => setErr(true)}
      />
    );
  }
  return <span style={{ fontSize: size * 0.85, flexShrink: 0 }}>{country.flag}</span>;
}

export async function uploadPhoto(file: File): Promise<string> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/storage/uploads/file?folder=player-photos", { method: "POST", headers: { ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) }, body: form });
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
  const [personality, setPersonality] = useState<PersonalityId | "">("");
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
          clubId: club?.id ?? 0,
          personality,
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
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", backdropFilter: "blur(14px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, paddingTop: "max(16px, env(safe-area-inset-top))" }}>
      <div style={{ width: "100%", maxWidth: 640, maxHeight: "92vh", overflowY: "auto", borderRadius: 22, background: "rgba(12,10,22,0.99)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 24px 70px rgba(0,0,0,0.6)", scrollbarWidth: "none" as const }}>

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

          {/* ── Fields (left) + Personality (right) — 2 columns on wide screens ── */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(252px, 1fr))", gap: 18, alignItems: "start" }}>
          <div>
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
                  <FlagIcon country={{ name: nationality, flag: nationFlag }} size={22} />
                  <span style={{ flex: 1 }}>{countryName({ name: nationality, flag: nationFlag }, lang)}</span>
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

          </div>{/* end left column */}

          {/* ── Personality (right column) ── */}
          <div>
            <label style={labelStyle}>{t.personality}</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {PERSONALITIES.map((p) => {
                const sel = personality === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPersonality(sel ? "" : p.id)}
                    style={{
                      textAlign: "left", padding: "11px 13px", borderRadius: 12, cursor: "pointer", width: "100%",
                      background: sel ? `rgba(${p.rgb},0.12)` : "rgba(255,255,255,0.03)",
                      border: sel ? `1.5px solid rgba(${p.rgb},0.55)` : "1px solid rgba(255,255,255,0.08)",
                      transition: "background 0.15s, border-color 0.15s",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <PersonalityLogo id={p.id} size={22} />
                      <span style={{ flex: 1, color: "white", fontWeight: 700, fontSize: 13 }}>{p.name[lang] ?? p.name.pt}</span>
                      {sel && <span style={{ color: p.color, fontWeight: 900, fontSize: 13 }}>✓</span>}
                    </div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginTop: 7 }}>
                      <span style={{ fontSize: 8.5, color: "rgba(255,255,255,0.3)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>{t.recFor}:</span>
                      {p.recommended.map((r) => (
                        <span key={r} style={{ fontSize: 8.5, fontWeight: 800, color: p.color, background: `rgba(${p.rgb},0.14)`, padding: "2px 6px", borderRadius: 5 }}>{r}</span>
                      ))}
                    </div>
                    {sel && <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, lineHeight: 1.55, marginTop: 8 }}>{p.desc[lang] ?? p.desc.pt}</p>}
                  </button>
                );
              })}
            </div>
          </div>
          </div>{/* end 2-column grid */}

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
          lang={lang}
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
export function CountryPicker({ t, lang, onPick, onClose }: { t: Record<string, string>; lang: Lang; onPick: (c: { name: string; flag: string }) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return COUNTRIES;
    // Match the canonical PT name AND the localized display name.
    return COUNTRIES.filter((c) => c.name.toLowerCase().includes(s) || countryName(c, lang).toLowerCase().includes(s));
  }, [q, lang]);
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
            <FlagIcon country={c} size={26} />
            <span style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{countryName(c, lang)}</span>
          </button>
        ))}
      </div>
    </PickerShell>
  );
}

/* ─────────────── Club picker (league → team) ─────────────── */
function ClubPicker({ t, clubs, onPick, onClear, onClose }: { t: Record<string, string>; clubs: ClubEntry[]; onPick: (c: ClubEntry) => void; onClear: () => void; onClose: () => void }) {
  const [league, setLeague] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const leagues = useMemo(() => {
    const map = new Map<string, { name: string; country?: string; leagueId: number; count: number }>();
    for (const c of clubs) {
      if (!c.league) continue;
      const e = map.get(c.league) ?? { name: c.league, country: c.country, leagueId: c.leagueId, count: 0 };
      e.count++;
      map.set(c.league, e);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [clubs]);

  const filteredLeagues = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? leagues.filter((l) => l.name.toLowerCase().includes(s) || (l.country ?? "").toLowerCase().includes(s)) : leagues;
  }, [q, leagues]);

  const leagueClubs = useMemo(() => {
    if (!league) return [];
    const s = q.trim().toLowerCase();
    const base = clubs.filter((c) => c.league === league);
    return (s ? base.filter((c) => c.name.toLowerCase().includes(s)) : base).sort((a, b) => a.name.localeCompare(b.name));
  }, [league, q, clubs]);

  // On the league step, a search also surfaces teams across every league,
  // so typing "manchester united" finds the club without picking a league first.
  const matchedClubs = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return clubs.filter((c) => c.name.toLowerCase().includes(s)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60);
  }, [q, clubs]);

  const searching = q.trim().length > 0;
  const rowStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", borderRadius: 11, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", color: "white", cursor: "pointer", textAlign: "left", width: "100%" };

  const sectionLabel = (txt: string) => (
    <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.28)", margin: "8px 2px 2px" }}>{txt}</p>
  );

  const renderClub = (c: ClubEntry, withLeague: boolean) => (
    <button key={`${c.id}-${c.name}`} onClick={() => onPick(c)} style={rowStyle}
      onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
      onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.03)")}>
      <div style={{ width: 30, height: 30, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <img src={proxyImageUrl(c.logo)} alt="" style={{ maxWidth: 28, maxHeight: 28, objectFit: "contain" }} onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</p>
        {withLeague && <p style={{ fontSize: 10, color: "rgba(255,255,255,0.32)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.league}</p>}
      </div>
    </button>
  );

  return (
    <PickerShell
      title={league ?? t.club}
      onBack={league ? () => { setLeague(null); setQ(""); } : undefined}
      onClose={onClose}
    >
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={league ? t.searchClub : t.searchLeague} autoFocus style={{ ...inputStyle, marginBottom: 12 }} />

      {!league && (
        <button onClick={onClear} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px", borderRadius: 10, background: "rgba(255,255,255,0.02)", border: "1px dashed rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.5)", cursor: "pointer", marginBottom: 8, width: "100%", textAlign: "left", fontSize: 12, fontWeight: 600 }}>
          🏳️ {t.noClub}
        </button>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6, overflowY: "auto", flex: 1, scrollbarWidth: "none" as const, paddingBottom: 4 }}>
        {!league ? (
          <>
            {searching && filteredLeagues.length > 0 && matchedClubs.length > 0 && sectionLabel(t.leaguesHdr)}
            {filteredLeagues.map((l) => (
              <button key={l.name} onClick={() => { setLeague(l.name); setQ(""); }} style={rowStyle}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.03)")}>
                <LeagueLogo leagueId={l.leagueId} size={30} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</p>
                  <p style={{ fontSize: 10, color: "rgba(255,255,255,0.32)" }}>{l.count} {t.teams}{l.country ? ` · ${l.country}` : ""}</p>
                </div>
                <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="rgba(255,255,255,0.25)" strokeWidth={2} style={{ flexShrink: 0 }}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
            ))}
            {searching && matchedClubs.length > 0 && (
              <>
                {filteredLeagues.length > 0 && sectionLabel(t.teamsHdr)}
                {matchedClubs.map((c) => renderClub(c, true))}
              </>
            )}
            {filteredLeagues.length === 0 && matchedClubs.length === 0 && <p style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", fontSize: 12, padding: "20px 0" }}>{t.noResults}</p>}
          </>
        ) : (
          <>
            {leagueClubs.length === 0 && <p style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", fontSize: 12, padding: "20px 0" }}>{t.noResults}</p>}
            {leagueClubs.map((c) => renderClub(c, false))}
          </>
        )}
      </div>
    </PickerShell>
  );
}

/* ─────────────── Shared picker shell ─────────────── */
function PickerShell({ title, onBack, onClose, children }: { title: string; onBack?: () => void; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (onBack) onBack(); else onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack, onClose]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 110, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, height: "78vh", display: "flex", flexDirection: "column", borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "18px 18px 16px", boxShadow: "0 24px 70px rgba(0,0,0,0.6)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {onBack && (
              <button onClick={onBack} style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>←</button>
            )}
            <h3 style={{ color: "white", fontWeight: 800, fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</h3>
          </div>
          <button onClick={onClose} style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 14 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
