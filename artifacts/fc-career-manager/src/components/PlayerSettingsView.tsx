import { useState, useEffect, useRef, useCallback } from "react";
import { useLang } from "@/hooks/useLang";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { getEffectiveToken } from "@/lib/authToken";
import { SETTINGS } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { PORTAL_TONES, type PortalTone } from "@/lib/customPortalStorage";
import { isSoundEnabled, setSoundEnabled, playNotificationSound } from "@/lib/notificationSound";
import { getCurrencyPref, setCurrencyPref, CURRENCY_EVENT, type AppCurrency } from "@/lib/currency";
import { getUserPlan, getPlanLimits, getPlanLabel, getPlanColor } from "@/lib/userPlan";
import { ManageSubscriptionModal } from "@/components/ManageSubscriptionModal";
import { playerApiFetch, playerRawFetch } from "@/lib/playerApi";
import { fetchPlayerPlan, playerPlanLabel, type PlayerPlanInfo } from "@/lib/playerPlanApi";
import {
  fetchPlayerPortals, createPlayerPortal, updatePlayerPortal, deletePlayerPortal,
  fetchPlayerPortalPhotos, savePlayerPortalPhoto, PLAYER_PORTALS_EVENT,
  type PlayerPortal, type PlayerPortalPhotos, type PlayerPortalSource,
} from "@/lib/playerPortalApi";
import type { PlayerCareer } from "@/types/player";

const G = "#00e676";
const G_RGB = "0,230,118";

type Section = "geral" | "portais" | "plano" | "idioma" | "suporte" | "convites" | "app";

const PORTAL_META: { source: PlayerPortalSource; label: string; color: string; bg: string; defaultPhoto?: string }[] = [
  { source: "tnt",     label: "TNT Sports", color: "#E8002D", bg: "rgba(232,0,45,0.15)",   defaultPhoto: "/portals/tnt-sports.jpg" },
  { source: "espn",    label: "ESPN",        color: "#E67E22", bg: "rgba(230,126,34,0.15)", defaultPhoto: "/portals/espn.jpg" },
  { source: "fanpage", label: "FanPage",     color: G,          bg: `rgba(${G_RGB},0.15)` },
];

const T = {
  pt: {
    navGeral: "Geral", navPortais: "Portais", navPlano: "Plano & IA", navIdioma: "Idioma", navSuporte: "Suporte", navConvites: "Convites", navApp: "Instalar App",
    fixedPortaisTitle: "Fotos dos Portais", fixedPortaisSubtitle: "Personalize a foto dos portais fixos que publicam notícias sobre você",
    fanpageNote: "A FanPage é a página de torcedores do seu clube atual.",
    customTitle: "Portais Personalizados", customSubtitle: "Crie portais com nome, personalidade e tom próprios — eles publicam notícias sobre a sua carreira",
    newPortal: "Novo portal", editPortal: "Editar portal", nameLabel: "Nome do portal", namePh: "Ex: Central do Craque",
    descLabel: "Descrição / personalidade", descPh: "Ex: Página focada na sua carreira, cobre cada jogo com paixão",
    toneLabel: "Tom das publicações", photoLabel: "Foto (opcional)", uploadBtn: "Enviar foto", removePhoto: "Remover",
    saveBtn: "Salvar", cancelBtn: "Cancelar", deleteBtn: "Excluir", portalLimit: "Limite de portais do seu plano atingido",
    portalsBlocked: "Portais personalizados estão disponíveis nos planos Jogador Pro e Ultra.",
    exportDesc: "Baixe um arquivo JSON com todos os dados desta carreira: partidas, temporadas, atributos, prêmios, contratos, notícias e mais.",
    deleteDesc: "Exclui esta carreira de jogador e todos os dados dela. Essa ação não pode ser desfeita.",
    faq1q: "O que é o Modo Jogador?", faq1a: "Um modo para acompanhar a carreira do seu atleta no EA FC: partidas, evolução, contratos, notícias e redes sociais gerados por IA.",
    faq2q: "Meus dados ficam salvos?", faq2a: "Sim. Tudo fica salvo na nuvem, vinculado à sua conta — você pode acessar de qualquer dispositivo.",
    faq3q: "As notícias usam meus portais?", faq3a: "Sim. Ao gerar uma notícia você escolhe a fonte: TNT, ESPN, FanPage ou um dos seus portais personalizados.",
    planPortalRow: "Portais personalizados", planModelRow: "Modelo de IA", planAiRow: "Gerações de IA",
    planAiSoon: "Cotas por plano em breve",
  },
  en: {
    navGeral: "General", navPortais: "Portals", navPlano: "Plan & AI", navIdioma: "Language", navSuporte: "Support", navConvites: "Referrals", navApp: "Install App",
    fixedPortaisTitle: "Portal Photos", fixedPortaisSubtitle: "Customize the photo of the fixed portals that post news about you",
    fanpageNote: "The FanPage is your current club's fan page.",
    customTitle: "Custom Portals", customSubtitle: "Create portals with their own name, personality and tone — they post news about your career",
    newPortal: "New portal", editPortal: "Edit portal", nameLabel: "Portal name", namePh: "e.g. Star Central",
    descLabel: "Description / personality", descPh: "e.g. A page focused on your career, covers every match with passion",
    toneLabel: "Publishing tone", photoLabel: "Photo (optional)", uploadBtn: "Upload photo", removePhoto: "Remove",
    saveBtn: "Save", cancelBtn: "Cancel", deleteBtn: "Delete", portalLimit: "Your plan's portal limit was reached",
    portalsBlocked: "Custom portals are available on the Player Pro and Ultra plans.",
    exportDesc: "Download a JSON file with everything in this career: matches, seasons, attributes, awards, contracts, news and more.",
    deleteDesc: "Deletes this player career and all of its data. This cannot be undone.",
    faq1q: "What is Player Mode?", faq1a: "A mode to track your athlete's EA FC career: matches, growth, contracts, AI-generated news and social media.",
    faq2q: "Is my data saved?", faq2a: "Yes. Everything is stored in the cloud, tied to your account — accessible from any device.",
    faq3q: "Do news posts use my portals?", faq3a: "Yes. When generating news you pick the source: TNT, ESPN, FanPage or one of your custom portals.",
    planPortalRow: "Custom portals", planModelRow: "AI model", planAiRow: "AI generations",
    planAiSoon: "Per-plan quotas coming soon",
  },
  de: {
    navGeral: "Allgemein", navPortais: "Portale", navPlano: "Plan & KI", navIdioma: "Sprache", navSuporte: "Support", navConvites: "Einladungen", navApp: "App installieren",
    fixedPortaisTitle: "Portal-Fotos", fixedPortaisSubtitle: "Passe die Fotos der festen Portale an, die über dich berichten",
    fanpageNote: "Die FanPage ist die Fanseite deines aktuellen Vereins.",
    customTitle: "Eigene Portale", customSubtitle: "Erstelle Portale mit eigenem Namen, Persönlichkeit und Ton — sie posten News über deine Karriere",
    newPortal: "Neues Portal", editPortal: "Portal bearbeiten", nameLabel: "Portalname", namePh: "z.B. Star Zentrale",
    descLabel: "Beschreibung / Persönlichkeit", descPh: "z.B. Seite über deine Karriere, berichtet leidenschaftlich über jedes Spiel",
    toneLabel: "Ton der Beiträge", photoLabel: "Foto (optional)", uploadBtn: "Foto hochladen", removePhoto: "Entfernen",
    saveBtn: "Speichern", cancelBtn: "Abbrechen", deleteBtn: "Löschen", portalLimit: "Portal-Limit deines Plans erreicht",
    portalsBlocked: "Eigene Portale sind in den Spieler-Pro- und Ultra-Plänen verfügbar.",
    exportDesc: "Lade eine JSON-Datei mit allen Daten dieser Karriere herunter: Spiele, Saisons, Attribute, Auszeichnungen, Verträge, News und mehr.",
    deleteDesc: "Löscht diese Spielerkarriere und alle Daten. Das kann nicht rückgängig gemacht werden.",
    faq1q: "Was ist der Spieler-Modus?", faq1a: "Ein Modus zum Verfolgen deiner EA-FC-Karriere: Spiele, Entwicklung, Verträge, KI-News und Social Media.",
    faq2q: "Werden meine Daten gespeichert?", faq2a: "Ja. Alles liegt in der Cloud, mit deinem Konto verknüpft — von jedem Gerät erreichbar.",
    faq3q: "Nutzen News meine Portale?", faq3a: "Ja. Beim Generieren wählst du die Quelle: TNT, ESPN, FanPage oder eines deiner Portale.",
    planPortalRow: "Eigene Portale", planModelRow: "KI-Modell", planAiRow: "KI-Generierungen",
    planAiSoon: "Plan-Kontingente demnächst",
  },
  es: {
    navGeral: "General", navPortais: "Portales", navPlano: "Plan e IA", navIdioma: "Idioma", navSuporte: "Soporte", navConvites: "Invitaciones", navApp: "Instalar App",
    fixedPortaisTitle: "Fotos de los Portales", fixedPortaisSubtitle: "Personaliza la foto de los portales fijos que publican noticias sobre ti",
    fanpageNote: "La FanPage es la página de aficionados de tu club actual.",
    customTitle: "Portales Personalizados", customSubtitle: "Crea portales con nombre, personalidad y tono propios — publican noticias sobre tu carrera",
    newPortal: "Nuevo portal", editPortal: "Editar portal", nameLabel: "Nombre del portal", namePh: "Ej: Central del Crack",
    descLabel: "Descripción / personalidad", descPh: "Ej: Página centrada en tu carrera, cubre cada partido con pasión",
    toneLabel: "Tono de las publicaciones", photoLabel: "Foto (opcional)", uploadBtn: "Subir foto", removePhoto: "Quitar",
    saveBtn: "Guardar", cancelBtn: "Cancelar", deleteBtn: "Eliminar", portalLimit: "Límite de portales de tu plan alcanzado",
    portalsBlocked: "Los portales personalizados están disponibles en los planes Jugador Pro y Ultra.",
    exportDesc: "Descarga un JSON con todo lo de esta carrera: partidos, temporadas, atributos, premios, contratos, noticias y más.",
    deleteDesc: "Elimina esta carrera de jugador y todos sus datos. No se puede deshacer.",
    faq1q: "¿Qué es el Modo Jugador?", faq1a: "Un modo para seguir la carrera de tu atleta en EA FC: partidos, evolución, contratos, noticias y redes generadas por IA.",
    faq2q: "¿Se guardan mis datos?", faq2a: "Sí. Todo se guarda en la nube, vinculado a tu cuenta — accesible desde cualquier dispositivo.",
    faq3q: "¿Las noticias usan mis portales?", faq3a: "Sí. Al generar una noticia eliges la fuente: TNT, ESPN, FanPage o uno de tus portales.",
    planPortalRow: "Portales personalizados", planModelRow: "Modelo de IA", planAiRow: "Generaciones de IA",
    planAiSoon: "Cuotas por plan próximamente",
  },
};

function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="px-6 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {subtitle && <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{subtitle}</p>}
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

async function uploadToR2(file: File, folder: string): Promise<string | null> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`/api/storage/uploads/file?folder=${folder}`, { method: "POST", headers: { ...(getEffectiveToken() ? { Authorization: `Bearer ${getEffectiveToken()}` } : {}) }, body: form });
    if (!res.ok) return null;
    const { url } = (await res.json()) as { url: string };
    return url ?? null;
  } catch { return null; }
}

/* ── Custom portal create/edit modal ── */
function PortalModal({ initial, lang, tp, onSave, onClose }: {
  initial: PlayerPortal | null; lang: Lang; tp: typeof T["pt"];
  onSave: (data: { name: string; description: string; tone: PortalTone; photo?: string }) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [tone, setTone] = useState<PortalTone>(initial?.tone ?? "jornalistico");
  const [photo, setPhoto] = useState<string | undefined>(initial?.photo);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const valid = name.trim().length > 0 && description.trim().length > 0 && !uploading;

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    setPhoto(localUrl); setUploading(true);
    const url = await uploadToR2(file, "portals");
    if (url) { URL.revokeObjectURL(localUrl); setPhoto(url); }
    setUploading(false);
  };

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true); setError(null);
    const err = await onSave({ name: name.trim(), description: description.trim(), tone, photo });
    setSaving(false);
    if (err) setError(err); else onClose();
  };

  const inputSt: React.CSSProperties = { width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", boxSizing: "border-box" };
  const lbl: React.CSSProperties = { color: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 210, background: "rgba(0,0,0,0.78)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, maxHeight: "90vh", overflowY: "auto", borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "22px 20px", paddingBottom: "max(22px, env(safe-area-inset-bottom, 0px))" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <h3 style={{ color: "white", fontWeight: 900, fontSize: 16 }}>{initial ? tp.editPortal : `+ ${tp.newPortal}`}</h3>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 9, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}>×</button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Photo + name */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handlePhoto(e)} />
            <div
              onClick={() => fileRef.current?.click()}
              title={tp.uploadBtn}
              style={{ width: 56, height: 56, borderRadius: 16, flexShrink: 0, overflow: "hidden", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 20, color: G, background: photo ? "transparent" : `rgba(${G_RGB},0.12)`, border: `2px solid rgba(${G_RGB},0.4)`, opacity: uploading ? 0.5 : 1 }}
            >
              {photo ? <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (name.trim() ? name.trim().charAt(0).toUpperCase() : "?")}
            </div>
            <div style={{ flex: 1 }}>
              <label style={lbl}>{tp.nameLabel}</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tp.namePh} style={inputSt} autoFocus />
            </div>
          </div>
          {photo && (
            <button onClick={() => setPhoto(undefined)} style={{ alignSelf: "flex-start", padding: "4px 10px", borderRadius: 8, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", color: "#f87171", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
              {tp.removePhoto}
            </button>
          )}
          <div>
            <label style={lbl}>{tp.descLabel}</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tp.descPh} rows={3} style={{ ...inputSt, resize: "vertical" }} />
          </div>
          <div>
            <label style={lbl}>{tp.toneLabel}</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              {PORTAL_TONES.map((tn) => {
                const sel = tone === tn.id;
                return (
                  <button key={tn.id} onClick={() => setTone(tn.id)} title={tn.description}
                    style={{ display: "flex", alignItems: "center", gap: 7, padding: "9px 10px", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, textAlign: "left", background: sel ? `rgba(${G_RGB},0.14)` : "rgba(255,255,255,0.04)", border: sel ? `1.5px solid rgba(${G_RGB},0.5)` : "1px solid rgba(255,255,255,0.08)", color: sel ? G : "rgba(255,255,255,0.55)" }}>
                    <span>{tn.emoji}</span> {tn.label}
                  </button>
                );
              })}
            </div>
          </div>
          {error && <p style={{ color: "#f87171", fontSize: 12 }}>⚠️ {error}</p>}
          <button onClick={() => void submit()} disabled={!valid || saving}
            style={{ width: "100%", padding: 12, borderRadius: 12, background: G, color: "#09090f", fontSize: 14, fontWeight: 800, border: "none", cursor: valid && !saving ? "pointer" : "default", opacity: valid && !saving ? 1 : 0.5, boxShadow: `0 4px 16px rgba(${G_RGB},0.3)` }}>
            {saving ? "…" : tp.saveBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props {
  careerId: number;
  career: PlayerCareer | null;
  lang: Lang;
  onDeleted?: () => void;
}

export function PlayerSettingsView({ careerId, career, lang: langProp, onDeleted }: Props) {
  const [lang, setLang] = useLang();
  void langProp;
  const t = SETTINGS[lang];
  const tp = T[lang] ?? T.pt;
  const resolvedPlan = getUserPlan();
  const pwa = usePWAInstall();

  const [section, setSection] = useState<Section>("geral");
  const [planInfo, setPlanInfo] = useState<PlayerPlanInfo | null>(null);
  useEffect(() => { void fetchPlayerPlan().then(setPlanInfo); }, []);
  // Portal cap comes from the EFFECTIVE player plan (server). While the fetch
  // is pending (or failed), fall back to the local manager-plan entitlement so
  // the gate never fail-closes on a network hiccup nor flashes "locked".
  const portalCap = planInfo ? planInfo.maxCustomPortals : getPlanLimits(resolvedPlan).maxCustomPortals;
  const [soundEnabled, setSoundEnabledState] = useState(() => isSoundEnabled());
  const [currencyPref, setCurrencyPrefState] = useState<AppCurrency>(getCurrencyPref);
  useEffect(() => {
    const h = () => setCurrencyPrefState(getCurrencyPref());
    window.addEventListener(CURRENCY_EVENT, h);
    return () => window.removeEventListener(CURRENCY_EVENT, h);
  }, []);

  const NAV: { id: Section; label: string; icon: string }[] = [
    { id: "geral",    label: tp.navGeral,    icon: "🗓️" },
    { id: "portais",  label: tp.navPortais,  icon: "📰" },
    { id: "plano",    label: tp.navPlano,    icon: "✨" },
    { id: "idioma",   label: tp.navIdioma,   icon: "🌐" },
    { id: "suporte",  label: tp.navSuporte,  icon: "🛟" },
    { id: "convites", label: tp.navConvites, icon: "🤝" },
    { id: "app",      label: tp.navApp,      icon: "📱" },
  ];

  /* ── Export ── */
  const [exportState, setExportState] = useState<"idle" | "loading">("idle");
  const handleExport = useCallback(async () => {
    setExportState("loading");
    try {
      const res = await playerRawFetch(`/player/careers/${careerId}/export`);
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const match = (res.headers.get("Content-Disposition") ?? "").match(/filename="([^"]+)"/);
      a.download = match?.[1] ?? "player-career-export.json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { /* ignore */ }
    finally { setExportState("idle"); }
  }, [careerId]);

  /* ── Delete career ── */
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const handleDelete = async () => {
    setDeleting(true);
    try {
      await playerApiFetch(`/player/careers/${careerId}`, { method: "DELETE" });
      onDeleted?.();
    } catch { setDeleting(false); }
  };

  /* ── Portals ── */
  const [portals, setPortals] = useState<PlayerPortal[]>([]);
  const [portalPhotos, setPortalPhotos] = useState<PlayerPortalPhotos>({});
  const [showPortalModal, setShowPortalModal] = useState(false);
  const [editingPortal, setEditingPortal] = useState<PlayerPortal | null>(null);
  const [photoUploading, setPhotoUploading] = useState<PlayerPortalSource | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const pendingSourceRef = useRef<PlayerPortalSource | null>(null);

  useEffect(() => {
    if (!careerId) return;
    fetchPlayerPortals(careerId).then(setPortals);
    fetchPlayerPortalPhotos(careerId).then(setPortalPhotos);
  }, [careerId]);

  const refreshPortals = async () => {
    setPortals(await fetchPlayerPortals(careerId));
    window.dispatchEvent(new CustomEvent(PLAYER_PORTALS_EVENT));
  };

  const handleSavePortal = async (data: { name: string; description: string; tone: PortalTone; photo?: string }): Promise<string | null> => {
    if (editingPortal) {
      const ok = await updatePlayerPortal(careerId, editingPortal.id, data);
      if (!ok) return t.errorFallback ?? "Erro";
    } else {
      const { error } = await createPlayerPortal(careerId, data);
      if (error) return error;
    }
    await refreshPortals();
    return null;
  };

  const handleDeletePortal = async (id: string) => {
    await deletePlayerPortal(careerId, id);
    await refreshPortals();
  };

  const handlePortalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const src = pendingSourceRef.current;
    e.target.value = ""; pendingSourceRef.current = null;
    if (!file || !src) return;
    const localUrl = URL.createObjectURL(file);
    setPortalPhotos((p) => ({ ...p, [src]: localUrl }));
    setPhotoUploading(src);
    const url = await uploadToR2(file, "portal-photos");
    if (url) {
      URL.revokeObjectURL(localUrl);
      await savePlayerPortalPhoto(careerId, src, url);
      setPortalPhotos((p) => ({ ...p, [src]: url }));
      window.dispatchEvent(new CustomEvent(PLAYER_PORTALS_EVENT));
    }
    setPhotoUploading(null);
  };

  const handleClearPhoto = async (src: PlayerPortalSource) => {
    setPortalPhotos((p) => { const n = { ...p }; delete n[src]; return n; });
    await savePlayerPortalPhoto(careerId, src, null);
    window.dispatchEvent(new CustomEvent(PLAYER_PORTALS_EVENT));
  };

  /* ── Subscription ── */
  const [showManageModal, setShowManageModal] = useState(false);
  const [subscription, setSubscription] = useState<{ status: string; current_period_end: string | null; cancel_at_period_end: boolean; product_name: string | null } | null>(null);
  useEffect(() => {
    const token = getEffectiveToken();
    if (!token || resolvedPlan === "free") return;
    fetch(`/api/stripe/subscription`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d: { subscription?: typeof subscription }) => setSubscription(d.subscription ?? null))
      .catch(() => {});
  }, [resolvedPlan]);

  /* ── Referral ── */
  const [referralLink, setReferralLink] = useState<{ code: string; url: string } | null>(null);
  const [referralLoading, setReferralLoading] = useState(false);
  const [referralCopied, setReferralCopied] = useState(false);
  const fetchReferral = useCallback(async () => {
    setReferralLoading(true);
    try {
      const token = getEffectiveToken();
      const res = await fetch("/api/referrals/my-link", { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
      if (res.ok) setReferralLink(await res.json() as { code: string; url: string });
    } catch { /* ignore */ }
    finally { setReferralLoading(false); }
  }, []);
  useEffect(() => { if (section === "convites" && !referralLink) void fetchReferral(); }, [section, referralLink, fetchReferral]);

  /* ── Bug report ── */
  const [showBugModal, setShowBugModal] = useState(false);
  const [bugDesc, setBugDesc] = useState("");
  const [bugState, setBugState] = useState<"idle" | "sending">("idle");
  const [bugToast, setBugToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const sendBug = async () => {
    if (!bugDesc.trim()) return;
    setBugState("sending");
    try {
      const token = getEffectiveToken();
      const res = await fetch("/api/bug-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ description: `[Modo Jogador] ${bugDesc.trim()}`, page: window.location.href }),
      });
      if (res.ok) {
        setBugDesc(""); setShowBugModal(false);
        setBugToast({ msg: lang === "pt" ? "Enviado! Obrigado." : "Sent! Thank you.", ok: true });
      } else {
        setBugToast({ msg: t.bugSendError, ok: false });
      }
    } catch { setBugToast({ msg: t.bugConnectionError, ok: false }); }
    finally { setBugState("idle"); setTimeout(() => setBugToast(null), 4000); }
  };

  const rowSt: React.CSSProperties = { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 animate-fade-up">
      <div className="mb-6">
        <h2 className="text-xl font-black text-white">{t.pageTitle}</h2>
        <p className="text-white/35 text-sm mt-0.5">{t.pageSubtitle}</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Nav */}
        <nav className="w-full lg:w-52 flex-shrink-0 lg:sticky lg:top-20">
          <div className="flex lg:flex-col gap-1 p-1 rounded-2xl lg:p-0 lg:gap-1.5 overflow-x-auto lg:overflow-x-visible" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", scrollbarWidth: "none" }}>
            {NAV.map((item) => {
              const active = section === item.id;
              return (
                <button key={item.id} onClick={() => setSection(item.id)}
                  className="flex items-center gap-2 lg:gap-3 px-3 lg:px-4 py-3 rounded-xl text-xs lg:text-sm font-semibold text-left flex-shrink-0 lg:flex-shrink lg:w-full transition-all duration-150 whitespace-nowrap"
                  style={{ background: active ? `rgba(${G_RGB},0.12)` : "transparent", color: active ? G : "rgba(255,255,255,0.45)", border: active ? `1px solid rgba(${G_RGB},0.2)` : "1px solid transparent" }}>
                  <span>{item.icon}</span> {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Content */}
        <div className="flex-1 min-w-0 w-full">
          {/* ── GERAL ── */}
          {section === "geral" && (
            <div className="space-y-5">
              <SectionCard title={t.sNotificacoesTitle} subtitle={t.sNotificacoesSubtitle}>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-white/80 text-sm font-semibold">{t.soundLabel}</p>
                    <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{t.soundDesc}</p>
                  </div>
                  <button type="button" role="switch" aria-checked={soundEnabled}
                    onClick={() => { const next = !soundEnabled; setSoundEnabledState(next); setSoundEnabled(next); if (next) playNotificationSound("noticias"); }}
                    className="relative flex-shrink-0 w-11 h-6 rounded-full transition-colors duration-200"
                    style={{ background: soundEnabled ? G : "rgba(255,255,255,0.12)" }}>
                    <span className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200" style={{ transform: soundEnabled ? "translateX(20px)" : "translateX(0)" }} />
                  </button>
                </div>
              </SectionCard>

              <SectionCard title={t.exportCareerTitle} subtitle={tp.exportDesc}>
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-white/70 text-sm font-semibold">{t.exportCareerLabel}</p>
                    <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{career?.playerName ?? ""}</p>
                  </div>
                  <button onClick={() => void handleExport()} disabled={exportState === "loading"}
                    className="flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-90 active:scale-95 disabled:opacity-50"
                    style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.12)" }}>
                    {exportState === "loading" ? t.exportingBtn : `⬇️ ${t.exportBtn}`}
                  </button>
                </div>
              </SectionCard>

              <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(239,68,68,0.04)", border: "1px solid rgba(239,68,68,0.15)" }}>
                <div className="px-6 py-4" style={{ borderBottom: "1px solid rgba(239,68,68,0.1)" }}>
                  <h3 className="text-sm font-bold" style={{ color: "#f87171" }}>{t.dangerZoneTitle}</h3>
                  <p className="text-white/35 text-xs mt-0.5">{tp.deleteDesc}</p>
                </div>
                <div className="px-6 py-5">
                  {!deleteConfirm ? (
                    <div className="flex items-start gap-4">
                      <div className="flex-1 min-w-0">
                        <p className="text-white/70 text-sm font-semibold">{t.deleteCareerLabel}</p>
                        <p className="text-white/35 text-xs mt-0.5">{career?.playerName ?? ""}</p>
                      </div>
                      <button onClick={() => setDeleteConfirm(true)}
                        className="flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-90 active:scale-95"
                        style={{ background: "rgba(239,68,68,0.12)", color: "#f87171", border: "1px solid rgba(239,68,68,0.25)" }}>
                        🗑️ {t.deleteBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-start gap-3 rounded-xl px-4 py-3" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)" }}>
                        <p className="text-xs leading-relaxed" style={{ color: "#f87171" }}>⚠️ {t.deleteConfirmMsg}</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => setDeleteConfirm(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold hover:opacity-80"
                          style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.08)" }}>
                          {t.cancelBtn}
                        </button>
                        <button onClick={() => void handleDelete()} disabled={deleting} className="flex-1 py-2.5 rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-50"
                          style={{ background: "rgba(239,68,68,0.85)", color: "white" }}>
                          {deleting ? "…" : t.deleteConfirmBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── PORTAIS ── */}
          {section === "portais" && (
            <div className="space-y-5">
              <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handlePortalFile(e)} />

              {/* Custom portals */}
              <SectionCard title={tp.customTitle} subtitle={tp.customSubtitle}>
                {portalCap === 0 ? (
                  <p className="text-white/40 text-sm">🔒 {tp.portalsBlocked}</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {portals.map((portal) => {
                      const toneInfo = PORTAL_TONES.find((tn) => tn.id === portal.tone);
                      return (
                        <div key={portal.id} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={rowSt}>
                          <div className="flex-shrink-0 rounded-xl overflow-hidden flex items-center justify-center font-black"
                            style={{ width: 48, height: 48, background: portal.photo ? "transparent" : `rgba(${G_RGB},0.15)`, border: `2px solid rgba(${G_RGB},0.4)`, color: G, fontSize: 18 }}>
                            {portal.photo ? <img src={portal.photo} alt={portal.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : portal.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-sm font-bold truncate">{portal.name}</p>
                            <p className="text-white/35 text-xs truncate">{toneInfo ? `${toneInfo.emoji} ${toneInfo.label}` : portal.tone} · {portal.description}</p>
                          </div>
                          <button onClick={() => { setEditingPortal(portal); setShowPortalModal(true); }} title={tp.editPortal}
                            className="flex-shrink-0 w-8 h-8 rounded-lg text-xs" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.55)", cursor: "pointer" }}>✏️</button>
                          <button onClick={() => void handleDeletePortal(portal.id)} title={tp.deleteBtn}
                            className="flex-shrink-0 w-8 h-8 rounded-lg text-xs" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", color: "#f87171", cursor: "pointer" }}>🗑️</button>
                        </div>
                      );
                    })}
                    {portals.length < portalCap ? (
                      <button onClick={() => { setEditingPortal(null); setShowPortalModal(true); }}
                        className="w-full py-3 rounded-xl text-sm font-bold transition-all hover:opacity-90"
                        style={{ background: `rgba(${G_RGB},0.1)`, border: `1px dashed rgba(${G_RGB},0.35)`, color: G, cursor: "pointer" }}>
                        ＋ {tp.newPortal}
                      </button>
                    ) : (
                      <p className="text-white/30 text-xs text-center">{tp.portalLimit} ({portals.length}/{portalCap})</p>
                    )}
                  </div>
                )}
              </SectionCard>

              {/* Fixed portal photos */}
              <SectionCard title={tp.fixedPortaisTitle} subtitle={tp.fixedPortaisSubtitle}>
                <div className="flex flex-col gap-4">
                  {PORTAL_META.map(({ source, label, color, bg, defaultPhoto }) => {
                    const photo = portalPhotos[source] ?? defaultPhoto;
                    const isUploading = photoUploading === source;
                    return (
                      <div key={source} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={rowSt}>
                        <div className="flex-shrink-0 rounded-xl overflow-hidden flex items-center justify-center font-black"
                          style={{ width: 48, height: 48, background: photo ? "transparent" : bg, border: `2px solid ${color}55`, color, fontSize: 16, opacity: isUploading ? 0.5 : 1 }}>
                          {photo ? <img src={photo} alt={label} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : label.charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-sm font-bold">{source === "fanpage" ? `${label} ${career?.clubName ? `· ${career.clubName}` : ""}` : label}</p>
                          {source === "fanpage" && <p className="text-white/30 text-xs">{tp.fanpageNote}</p>}
                        </div>
                        <button onClick={() => { pendingSourceRef.current = source; photoInputRef.current?.click(); }}
                          className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.6)", cursor: "pointer" }}>
                          📷 {tp.uploadBtn}
                        </button>
                        {portalPhotos[source] && (
                          <button onClick={() => void handleClearPhoto(source)} className="flex-shrink-0 w-8 h-8 rounded-lg text-xs"
                            style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", color: "#f87171", cursor: "pointer" }}>×</button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </SectionCard>

              <SectionCard title={t.tipTitle}>
                <p className="text-white/40 text-sm leading-relaxed">{tp.faq3a}</p>
              </SectionCard>
            </div>
          )}

          {/* ── PLANO & IA ── */}
          {section === "plano" && (
            <div className="flex flex-col gap-5">
              <SectionCard title={t.planTitle} subtitle={t.planSubtitle}>
                <div className="flex flex-col gap-4">
                  {(() => {
                    const isUltra = planInfo?.aiModel === "gpt-4.1";
                    const planColor = isUltra ? "#c084fc" : (planInfo && (planInfo.playerPlan !== "free" || planInfo.managerPlan !== "free")) ? "#60a5fa" : "#94a3b8";
                    const label = planInfo ? playerPlanLabel(planInfo, lang) : "…";
                    const careersVal = !planInfo ? "…" : planInfo.maxPlayerCareers == null ? `${planInfo.careerCount} · ∞` : `${planInfo.careerCount} / ${planInfo.maxPlayerCareers}`;
                    const aiVal = !planInfo ? "…" : planInfo.aiGenerationsPerDay == null ? `${planInfo.aiUsageToday} · ∞` : `${planInfo.aiUsageToday} / ${planInfo.aiGenerationsPerDay}`;
                    return (
                      <>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `color-mix(in srgb, ${planColor} 12%, transparent)` }}>
                            <span style={{ color: planColor, fontSize: 18 }}>{isUltra ? "💎" : "✨"}</span>
                          </div>
                          <div>
                            <p className="text-white font-bold text-sm">{label}</p>
                            <p className="text-white/35 text-xs mt-0.5">{t.activePlan}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {[
                            { label: lang === "pt" ? "Carreiras de jogador" : lang === "es" ? "Carreras de jugador" : lang === "de" ? "Spielerkarrieren" : "Player careers", value: careersVal },
                            { label: lang === "pt" ? "Gerações de IA (hoje)" : lang === "es" ? "Generaciones de IA (hoy)" : lang === "de" ? "KI-Generierungen (heute)" : "AI generations (today)", value: aiVal },
                            { label: tp.planModelRow, value: isUltra ? "GPT-4.1" : "Gemini Flash" },
                          ].map(({ label: rl, value }) => (
                            <div key={rl} className="flex items-center justify-between gap-3 rounded-xl px-4 py-2.5" style={rowSt}>
                              <span className="text-white/45 text-xs">{rl}</span>
                              <span className="text-white/80 text-xs font-semibold tabular-nums">{value}</span>
                            </div>
                          ))}
                        </div>
                        {planInfo && planInfo.playerPlan === "free" && planInfo.managerPlan !== "free" && (
                          <p className="text-white/35 text-xs leading-relaxed">
                            {lang === "pt"
                              ? "Você tem acesso de cortesia ao Modo Jogador pela sua assinatura do Modo Treinador. Assine um plano Jogador ou Total para mais carreiras e IA."
                              : "You have courtesy access to Player Mode from your Manager subscription. Get a Player or Total plan for more careers and AI."}
                          </p>
                        )}
                      </>
                    );
                  })()}

                  {subscription && (
                    <div className="rounded-xl px-4 py-3 flex flex-col gap-1" style={rowSt}>
                      {subscription.product_name && (
                        <div className="flex items-center justify-between">
                          <span className="text-white/40 text-xs">{t.activePlanLabel}</span>
                          <span className="text-white/80 text-xs font-semibold">{subscription.product_name}</span>
                        </div>
                      )}
                      {subscription.current_period_end && (
                        <div className="flex items-center justify-between">
                          <span className="text-white/40 text-xs">{subscription.cancel_at_period_end ? t.cancelAt : t.renewAt}</span>
                          <span className={`text-xs font-semibold ${subscription.cancel_at_period_end ? "text-amber-400" : "text-white/80"}`}>
                            {new Date(subscription.current_period_end).toLocaleDateString(lang === "pt" ? "pt-BR" : lang === "de" ? "de-DE" : lang === "es" ? "es-ES" : "en-US")}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {(() => {
                    const paidPlayer = planInfo?.playerPlan === "pro" || planInfo?.playerPlan === "ultra";
                    return (
                      <button onClick={() => setShowManageModal(true)}
                        className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-semibold transition-all hover:opacity-80 active:scale-[0.98]"
                        style={!paidPlayer
                          ? { background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.25)", color: "#f59e0b" }
                          : { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.7)" }}>
                        {!paidPlayer ? (lang === "pt" ? "✨ Ver planos disponíveis" : "✨ View available plans") : `💳 ${t.manageSubBtn}`}
                      </button>
                    );
                  })()}
                </div>
              </SectionCard>
            </div>
          )}

          {/* ── IDIOMA ── */}
          {section === "idioma" && (
            <div className="flex flex-col gap-6">
              <SectionCard title={t.idiomaSectionTitle} subtitle={t.idiomaSectionSubtitle}>
                <div className="flex gap-3 flex-wrap">
                  {([
                    { code: "pt" as const, flag: "🇧🇷", label: "PT" },
                    { code: "en" as const, flag: "🇺🇸", label: "EN" },
                    { code: "de" as const, flag: "🇩🇪", label: "DE" },
                    { code: "es" as const, flag: "🇪🇸", label: "ES" },
                  ]).map(({ code, flag, label }) => (
                    <button key={code} onClick={() => setLang(code)}
                      className="flex-1 py-3 rounded-xl text-sm font-bold transition-all duration-200 active:scale-95"
                      style={{ background: lang === code ? G : "rgba(255,255,255,0.06)", color: lang === code ? "#09090f" : "rgba(255,255,255,0.45)", border: lang === code ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
                      {flag} {label}
                    </button>
                  ))}
                </div>
              </SectionCard>

              <SectionCard
                title={lang === "pt" ? "Moeda" : lang === "de" ? "Währung" : lang === "es" ? "Moneda" : "Currency"}
                subtitle={lang === "pt" ? "Escolha como os valores são exibidos no app" : lang === "de" ? "Wählen Sie, wie Werte im App angezeigt werden" : lang === "es" ? "Elige cómo se muestran los valores" : "Choose how monetary values are displayed"}>
                <div className="flex gap-3 flex-wrap">
                  {([
                    { code: "eur" as const, flag: "🇪🇺", label: "EUR (€)" },
                    { code: "usd" as const, flag: "🇺🇸", label: "USD ($)" },
                    { code: "gbp" as const, flag: "🇬🇧", label: "GBP (£)" },
                  ]).map(({ code, flag, label }) => (
                    <button key={code} onClick={() => setCurrencyPref(code)}
                      className="flex-1 py-3 rounded-xl text-sm font-bold transition-all duration-200 active:scale-95"
                      style={{ background: currencyPref === code ? G : "rgba(255,255,255,0.06)", color: currencyPref === code ? "#09090f" : "rgba(255,255,255,0.45)", border: currencyPref === code ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
                      {flag} {label}
                    </button>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* ── SUPORTE ── */}
          {section === "suporte" && (
            <div className="flex flex-col gap-6">
              <SectionCard
                title={lang === "pt" ? "Reportar Bug / Feedback" : "Report a Bug / Feedback"}
                subtitle={lang === "pt" ? "Encontrou um problema ou tem uma sugestão? Envie direto para a equipe." : "Found an issue or have a suggestion? Send it straight to the team."}>
                <button onClick={() => setShowBugModal(true)}
                  className="w-full py-3 rounded-xl text-sm font-bold transition-all duration-200 active:scale-95"
                  style={{ background: G, color: "#09090f", boxShadow: `0 4px 12px rgba(${G_RGB},0.25)` }}>
                  🐛 {lang === "pt" ? "Reportar Bug / Feedback" : "Report a Bug / Feedback"}
                </button>
              </SectionCard>

              <SectionCard title={lang === "pt" ? "Perguntas Frequentes" : "FAQ"}>
                <div className="flex flex-col gap-4">
                  {[{ q: tp.faq1q, a: tp.faq1a }, { q: tp.faq2q, a: tp.faq2a }, { q: tp.faq3q, a: tp.faq3a }].map(({ q, a }) => (
                    <div key={q} className="flex flex-col gap-1.5">
                      <p className="text-white text-sm font-semibold leading-snug">{q}</p>
                      <p className="text-white/45 text-xs leading-relaxed">{a}</p>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* ── CONVITES ── */}
          {section === "convites" && (
            <div className="flex flex-col gap-5">
              <SectionCard
                title={lang === "pt" ? "Seu Link de Convite" : "Your Referral Link"}
                subtitle={lang === "pt" ? "Compartilhe esse link. Quando um amigo assinar um plano pago, você ganha recompensas." : "Share this link. When a friend subscribes to a paid plan, you earn rewards."}>
                {referralLoading ? (
                  <div className="flex items-center gap-2 text-white/40 text-sm">
                    <div className="w-4 h-4 border-2 border-white/20 border-t-white/40 rounded-full animate-spin" />
                    {t.referralLoading}
                  </div>
                ) : referralLink ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2 px-4 py-3 rounded-xl overflow-hidden" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)" }}>
                      <p className="flex-1 text-white/70 text-xs font-mono truncate">{referralLink.url}</p>
                      <button
                        onClick={async () => { try { await navigator.clipboard.writeText(referralLink.url); setReferralCopied(true); setTimeout(() => setReferralCopied(false), 2500); } catch { /* ignore */ } }}
                        className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all active:scale-95"
                        style={{ background: referralCopied ? `rgba(${G_RGB},0.15)` : "rgba(255,255,255,0.08)", color: referralCopied ? G : "rgba(255,255,255,0.7)", border: referralCopied ? `1px solid rgba(${G_RGB},0.3)` : "1px solid rgba(255,255,255,0.12)" }}>
                        {referralCopied ? (lang === "pt" ? "✓ Copiado!" : "✓ Copied!") : (lang === "pt" ? "Copiar" : "Copy")}
                      </button>
                    </div>
                    <p className="text-white/30 text-xs">{lang === "pt" ? `Código: ${referralLink.code}` : `Code: ${referralLink.code}`}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <p className="text-white/35 text-sm">{t.referralNoLink}</p>
                    <button onClick={() => void fetchReferral()} className="self-start px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-80"
                      style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.6)", border: "1px solid rgba(255,255,255,0.1)" }}>
                      {t.referralRetry}
                    </button>
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* ── APP ── */}
          {section === "app" && (
            <div className="flex flex-col gap-5">
              <SectionCard
                title={lang === "pt" ? "Instalar como App (PWA)" : "Install as App (PWA)"}
                subtitle={lang === "pt" ? "Adicione o FC Career Hub à sua tela inicial para uma experiência de app completa." : "Add FC Career Hub to your home screen for a full app experience."}>
                {pwa.status === "standalone" ? (
                  <p className="text-sm" style={{ color: G }}>✓ {lang === "pt" ? "App já instalado" : "App already installed"}</p>
                ) : pwa.canInstall ? (
                  <button onClick={() => void pwa.install()} disabled={pwa.installing}
                    className="w-full py-3 rounded-xl text-sm font-bold transition-all active:scale-95 disabled:opacity-60"
                    style={{ background: G, color: "#09090f", boxShadow: `0 4px 12px rgba(${G_RGB},0.25)` }}>
                    📱 {pwa.installing ? "…" : (lang === "pt" ? "Instalar agora" : "Install now")}
                  </button>
                ) : (
                  <p className="text-white/40 text-sm leading-relaxed">
                    {lang === "pt"
                      ? "No iPhone: Safari → Compartilhar → \"Adicionar à Tela de Início\". No Android: menu do navegador → \"Instalar app\"."
                      : "iPhone: Safari → Share → \"Add to Home Screen\". Android: browser menu → \"Install app\"."}
                  </p>
                )}
              </SectionCard>
            </div>
          )}
        </div>
      </div>

      {/* Modals & toasts */}
      {showPortalModal && (
        <PortalModal initial={editingPortal} lang={lang} tp={tp} onSave={handleSavePortal} onClose={() => { setShowPortalModal(false); setEditingPortal(null); }} />
      )}
      {showManageModal && <ManageSubscriptionModal currentPlan={resolvedPlan} initialScope="player" onClose={() => setShowManageModal(false)} />}
      {showBugModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 210, background: "rgba(0,0,0,0.78)", backdropFilter: "blur(12px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }} onClick={() => setShowBugModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, borderRadius: 20, background: "rgba(14,12,24,0.99)", border: "1px solid rgba(255,255,255,0.1)", padding: "22px 20px" }}>
            <h3 style={{ color: "white", fontWeight: 900, fontSize: 16, marginBottom: 12 }}>🐛 {lang === "pt" ? "Reportar Bug / Feedback" : "Report a Bug / Feedback"}</h3>
            <textarea value={bugDesc} onChange={(e) => setBugDesc(e.target.value)} rows={5} autoFocus
              placeholder={lang === "pt" ? "Descreva o problema ou a sugestão…" : "Describe the issue or suggestion…"}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "white", fontSize: 14, outline: "none", resize: "vertical", boxSizing: "border-box" }} />
            <div className="flex gap-2 mt-3">
              <button onClick={() => setShowBugModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.5)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}>
                {t.cancelBtn}
              </button>
              <button onClick={() => void sendBug()} disabled={!bugDesc.trim() || bugState === "sending"} className="flex-1 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50"
                style={{ background: G, color: "#09090f", border: "none", cursor: "pointer" }}>
                {bugState === "sending" ? "…" : (lang === "pt" ? "Enviar" : "Send")}
              </button>
            </div>
          </div>
        </div>
      )}
      {bugToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl text-sm font-bold"
          style={{ background: bugToast.ok ? `rgba(${G_RGB},0.15)` : "rgba(239,68,68,0.15)", border: bugToast.ok ? `1px solid rgba(${G_RGB},0.4)` : "1px solid rgba(239,68,68,0.4)", color: bugToast.ok ? G : "#f87171", backdropFilter: "blur(8px)" }}>
          {bugToast.msg}
        </div>
      )}
    </div>
  );
}
