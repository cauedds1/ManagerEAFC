import { useEffect, useState } from "react";
import { useLang } from "@/hooks/useLang";
import { createShareLink, getShareToken, revokeShareLink, shareUrlFor } from "@/lib/shareCareer";

/**
 * Owner-side control for the public read-only career link.
 *
 * The link is deliberately all-or-nothing: it exposes the whole career, every
 * season included, because that is what makes it worth sharing. The copy says
 * so plainly, and revoking is one click away.
 */

const I18N = {
  pt: {
    title: "Compartilhar carreira",
    subtitle: "Deixe qualquer pessoa acompanhar a sua carreira por um link",
    idle: "Gere um link para que qualquer pessoa veja a sua carreira — todas as temporadas, partidas e notícias — em modo somente leitura. Ninguém consegue alterar nada.",
    create: "Gerar link",
    creating: "Gerando…",
    copy: "Copiar",
    copied: "Copiado!",
    revoke: "Desativar link",
    revoking: "Desativando…",
    active: "Link ativo. Quem tiver esse endereço vê a sua carreira sem precisar de conta.",
    error: "Não foi possível concluir. Tente de novo.",
  },
  en: {
    title: "Share career",
    subtitle: "Let anyone follow your career through a link",
    idle: "Create a link so anyone can view your career — every season, match and news post — read-only. Nobody can change anything.",
    create: "Create link",
    creating: "Creating…",
    copy: "Copy",
    copied: "Copied!",
    revoke: "Turn link off",
    revoking: "Turning off…",
    active: "Link is live. Anyone with this address can see your career without an account.",
    error: "Something went wrong. Please try again.",
  },
  es: {
    title: "Compartir carrera",
    subtitle: "Deja que cualquiera siga tu carrera con un enlace",
    idle: "Genera un enlace para que cualquiera vea tu carrera — todas las temporadas, partidos y noticias — en solo lectura. Nadie puede modificar nada.",
    create: "Generar enlace",
    creating: "Generando…",
    copy: "Copiar",
    copied: "¡Copiado!",
    revoke: "Desactivar enlace",
    revoking: "Desactivando…",
    active: "Enlace activo. Quien tenga esta dirección verá tu carrera sin necesidad de cuenta.",
    error: "No se pudo completar. Inténtalo de nuevo.",
  },
  de: {
    title: "Karriere teilen",
    subtitle: "Lass andere deine Karriere über einen Link verfolgen",
    idle: "Erstelle einen Link, mit dem jeder deine Karriere sehen kann — alle Saisons, Spiele und News — nur lesend. Niemand kann etwas ändern.",
    create: "Link erstellen",
    creating: "Wird erstellt…",
    copy: "Kopieren",
    copied: "Kopiert!",
    revoke: "Link deaktivieren",
    revoking: "Wird deaktiviert…",
    active: "Link ist aktiv. Wer die Adresse hat, sieht deine Karriere ohne Konto.",
    error: "Hat nicht geklappt. Bitte erneut versuchen.",
  },
} as const;

type Busy = "idle" | "creating" | "revoking";

export function ShareCareerCard({ careerId }: { careerId: string }) {
  const [lang] = useLang();
  const t = I18N[lang as keyof typeof I18N] ?? I18N.pt;

  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>("idle");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  // Show the existing link rather than minting a second one on every visit.
  useEffect(() => {
    let active = true;
    void getShareToken(careerId).then((t) => { if (active) setToken(t); });
    return () => { active = false; };
  }, [careerId]);

  const handleCreate = async () => {
    setBusy("creating"); setFailed(false);
    const created = await createShareLink(careerId);
    setBusy("idle");
    if (created) setToken(created); else setFailed(true);
  };

  const handleRevoke = async () => {
    setBusy("revoking"); setFailed(false);
    const ok = await revokeShareLink(careerId);
    setBusy("idle");
    if (ok) setToken(null); else setFailed(true);
  };

  const handleCopy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(shareUrlFor(token));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setFailed(true); }
  };

  return (
    <div className="space-y-3">
      <p className="text-white/35 text-xs leading-relaxed">{token ? t.active : t.idle}</p>

      {token ? (
        <>
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.1)" }}
          >
            <span className="text-white/70 text-xs truncate flex-1 min-w-0 font-mono">{shareUrlFor(token)}</span>
            <button
              onClick={handleCopy}
              className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all active:scale-95"
              style={{ background: "var(--club-primary)", color: "#fff" }}
            >
              {copied ? t.copied : t.copy}
            </button>
          </div>
          <button
            onClick={handleRevoke}
            disabled={busy !== "idle"}
            className="text-xs font-semibold transition-colors disabled:opacity-50"
            style={{ color: "#f87171" }}
          >
            {busy === "revoking" ? t.revoking : t.revoke}
          </button>
        </>
      ) : (
        <button
          onClick={handleCreate}
          disabled={busy !== "idle"}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
          style={{ background: "rgba(var(--club-primary-rgb),0.14)", color: "var(--club-primary)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}
        >
          🔗 {busy === "creating" ? t.creating : t.create}
        </button>
      )}

      {failed && <p className="text-xs" style={{ color: "#f87171" }}>{t.error}</p>}
    </div>
  );
}

export function shareCardStrings(lang: string) {
  const t = I18N[lang as keyof typeof I18N] ?? I18N.pt;
  return { title: t.title, subtitle: t.subtitle };
}
