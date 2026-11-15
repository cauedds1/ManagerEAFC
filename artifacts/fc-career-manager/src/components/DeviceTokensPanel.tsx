import { useState, useEffect, useCallback } from "react";
import { useLang } from "@/hooks/useLang";
import { getAiHeaders } from "@/lib/apiStorage";

/**
 * Where the desktop capture client gets its credentials.
 *
 * The client runs outside the browser, so it cannot borrow the session. It
 * needs a key of its own, and this is the only screen that can hand one over.
 *
 * ── The token is shown once ──
 *
 * The server keeps only a hash, so there is nothing to show a second time. That
 * is deliberate and the copy says so plainly: a user who closes the box without
 * copying has to revoke the device and make another, which costs them a minute
 * and costs the account nothing. The alternative — storing the plaintext so it
 * can be shown again — would mean a database dump handed out working keys.
 */

interface Device {
  id: string;
  label: string;
  hint: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

const COPY = {
  pt: {
    title: "Programa de captura (PC)",
    subtitle: "Gere uma chave para o programa que captura as partidas direto do jogo. Cada PC usa a sua.",
    label: "Nome deste PC",
    labelPlaceholder: "Ex.: PC da sala",
    create: "Gerar chave",
    creating: "Gerando…",
    once: "Copie agora — esta chave não será mostrada de novo.",
    copy: "Copiar",
    copied: "Copiada",
    done: "Já copiei",
    none: "Nenhum PC conectado ainda.",
    revoke: "Revogar",
    revoking: "Revogando…",
    revoked: "Revogado",
    never: "nunca usado",
    lastUsed: (s: string) => `último uso ${s}`,
    created: (s: string) => `criado ${s}`,
    confirmRevoke: "Revogar este PC? O programa vai parar de registrar partidas até você gerar outra chave.",
    limit: "Você já tem 5 PCs ativos. Revogue um para gerar outra chave.",
    failed: "Não deu para completar. Tente de novo.",
    scope: "A chave registra partidas e abre o site dentro do jogo, já logado, na sua carreira. Ela não consegue mudar sua senha, seu plano, gerenciar chaves nem publicar na comunidade — e revogá-la encerra tudo na hora.",
  },
  en: {
    title: "Capture client (PC)",
    subtitle: "Create a key for the app that records matches straight from the game. One per PC.",
    label: "Name for this PC",
    labelPlaceholder: "e.g. Living room PC",
    create: "Create key",
    creating: "Creating…",
    once: "Copy it now — this key will not be shown again.",
    copy: "Copy",
    copied: "Copied",
    done: "I've copied it",
    none: "No PC connected yet.",
    revoke: "Revoke",
    revoking: "Revoking…",
    revoked: "Revoked",
    never: "never used",
    lastUsed: (s: string) => `last used ${s}`,
    created: (s: string) => `created ${s}`,
    confirmRevoke: "Revoke this PC? The app will stop recording matches until you create another key.",
    limit: "You already have 5 active PCs. Revoke one to create another key.",
    failed: "That did not go through. Try again.",
    scope: "The key records matches and opens the site inside the game, already signed in, on your career. It cannot change your password or your plan, manage keys or post to the community — and revoking it ends everything at once.",
  },
  es: {
    title: "Programa de captura (PC)",
    subtitle: "Crea una clave para el programa que registra los partidos desde el juego. Una por PC.",
    label: "Nombre de este PC",
    labelPlaceholder: "Ej.: PC del salón",
    create: "Crear clave",
    creating: "Creando…",
    once: "Cópiala ahora — esta clave no se mostrará otra vez.",
    copy: "Copiar",
    copied: "Copiada",
    done: "Ya la copié",
    none: "Ningún PC conectado todavía.",
    revoke: "Revocar",
    revoking: "Revocando…",
    revoked: "Revocado",
    never: "nunca usado",
    lastUsed: (s: string) => `último uso ${s}`,
    created: (s: string) => `creado ${s}`,
    confirmRevoke: "¿Revocar este PC? El programa dejará de registrar partidos hasta que crees otra clave.",
    limit: "Ya tienes 5 PCs activos. Revoca uno para crear otra clave.",
    failed: "No se pudo completar. Inténtalo de nuevo.",
    scope: "La clave registra partidos y abre el sitio dentro del juego, ya con sesión iniciada, en tu carrera. No puede cambiar tu contraseña ni tu plan, gestionar claves ni publicar en la comunidad — y revocarla lo termina todo al instante.",
  },
  de: {
    title: "Aufnahmeprogramm (PC)",
    subtitle: "Erstelle einen Schlüssel für das Programm, das Spiele direkt aus dem Spiel aufnimmt. Einen pro PC.",
    label: "Name für diesen PC",
    labelPlaceholder: "z. B. Wohnzimmer-PC",
    create: "Schlüssel erstellen",
    creating: "Wird erstellt…",
    once: "Jetzt kopieren — dieser Schlüssel wird nicht erneut angezeigt.",
    copy: "Kopieren",
    copied: "Kopiert",
    done: "Habe ihn kopiert",
    none: "Noch kein PC verbunden.",
    revoke: "Widerrufen",
    revoking: "Wird widerrufen…",
    revoked: "Widerrufen",
    never: "nie benutzt",
    lastUsed: (s: string) => `zuletzt benutzt ${s}`,
    created: (s: string) => `erstellt ${s}`,
    confirmRevoke: "Diesen PC widerrufen? Das Programm nimmt keine Spiele mehr auf, bis du einen neuen Schlüssel erstellst.",
    limit: "Du hast schon 5 aktive PCs. Widerrufe einen, um einen neuen Schlüssel zu erstellen.",
    failed: "Das hat nicht funktioniert. Versuch es noch einmal.",
    scope: "Der Schlüssel nimmt Spiele auf und öffnet die Seite im Spiel, bereits angemeldet, in deiner Karriere. Er kann weder dein Passwort noch deinen Tarif ändern, Schlüssel verwalten oder in der Community posten — und das Widerrufen beendet alles sofort.",
  },
} as const;

export function DeviceTokensPanel() {
  const [lang] = useLang();
  const c = COPY[lang as keyof typeof COPY] ?? COPY.pt;

  const [devices, setDevices] = useState<Device[]>([]);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/device-tokens", { headers: getAiHeaders() });
      if (!res.ok) return;
      const data = await res.json() as { devices?: Device[] };
      setDevices(data.devices ?? []);
    } catch { /* the list is not worth an error banner */ }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/device-tokens", {
        method: "POST",
        headers: getAiHeaders(),
        body: JSON.stringify({ label: label.trim() || undefined }),
      });
      if (res.status === 409) { setError(c.limit); return; }
      if (!res.ok) throw new Error("create_failed");

      const data = await res.json() as { token: string };
      setFresh(data.token);
      setCopied(false);
      setLabel("");
      await load();
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh);
      setCopied(true);
    } catch {
      // Clipboard access is refused in some browsers and over plain http.
      // The token is on screen and selectable, so this is not a dead end.
      setCopied(false);
    }
  };

  const revoke = async (id: string) => {
    if (!window.confirm(c.confirmRevoke)) return;
    setRevoking(id);
    setError("");
    try {
      const res = await fetch(`/api/device-tokens/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: getAiHeaders(),
      });
      if (!res.ok) throw new Error("revoke_failed");
      await load();
    } catch {
      setError(c.failed);
    } finally {
      setRevoking(null);
    }
  };

  const when = (ms: number) => new Date(ms).toLocaleDateString(lang === "pt" ? "pt-BR" : lang);

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
      <div className="px-6 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <h3 className="text-white font-bold text-sm">{c.title}</h3>
        <p className="text-white/35 text-xs mt-0.5 leading-relaxed">{c.subtitle}</p>
      </div>

      <div className="px-6 py-5 space-y-4">
        {/* The one and only sighting of the plaintext. */}
        {fresh && (
          <div
            className="rounded-xl p-4 space-y-3"
            style={{ background: "rgba(var(--club-primary-rgb),0.08)", border: "1px solid rgba(var(--club-primary-rgb),0.3)" }}
          >
            <p className="text-xs font-semibold" style={{ color: "var(--club-primary)" }}>{c.once}</p>
            <code
              className="block text-white text-xs break-all select-all rounded-lg px-3 py-2.5"
              style={{ background: "rgba(0,0,0,0.35)", fontFamily: "ui-monospace, monospace" }}
            >
              {fresh}
            </code>
            <div className="flex gap-2">
              <button
                onClick={() => void copy()}
                className="flex-1 py-2 rounded-lg text-xs font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]"
                style={{ background: "var(--club-gradient)" }}
              >
                {copied ? `✓ ${c.copied}` : c.copy}
              </button>
              <button
                onClick={() => { setFresh(null); setCopied(false); }}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white/60 hover:text-white transition-colors"
                style={{ background: "rgba(255,255,255,0.06)" }}
              >
                {c.done}
              </button>
            </div>
          </div>
        )}

        {!fresh && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
              placeholder={c.labelPlaceholder}
              maxLength={40}
              aria-label={c.label}
              disabled={busy}
              className="flex-1 px-3 py-2.5 rounded-xl text-white text-sm placeholder-white/20 focus:outline-none disabled:opacity-50"
              style={{ border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.05)" }}
            />
            <button
              onClick={() => void create()}
              disabled={busy}
              className="px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-30"
              style={{ background: "var(--club-gradient)" }}
            >
              {busy ? c.creating : c.create}
            </button>
          </div>
        )}

        {error && <p className="text-red-300/80 text-xs">{error}</p>}

        <div className="space-y-2">
          {devices.length === 0 ? (
            <p className="text-white/30 text-xs">{c.none}</p>
          ) : (
            devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
              >
                <div className="min-w-0">
                  <p className={`text-sm font-semibold truncate ${d.revokedAt ? "text-white/35 line-through" : "text-white"}`}>
                    {d.label}
                  </p>
                  <p className="text-white/35 text-[11px] truncate">
                    {d.hint} · {d.lastUsedAt ? c.lastUsed(when(d.lastUsedAt)) : c.never} · {c.created(when(d.createdAt))}
                  </p>
                </div>
                {d.revokedAt ? (
                  <span className="text-white/30 text-[11px] flex-shrink-0">{c.revoked}</span>
                ) : (
                  <button
                    onClick={() => void revoke(d.id)}
                    disabled={revoking === d.id}
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg flex-shrink-0 transition-colors disabled:opacity-40"
                    style={{ background: "rgba(239,68,68,0.12)", color: "rgba(252,165,165,0.9)", border: "1px solid rgba(239,68,68,0.25)" }}
                  >
                    {revoking === d.id ? c.revoking : c.revoke}
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <p className="text-white/30 text-[11px] leading-relaxed">{c.scope}</p>
      </div>
    </div>
  );
}

export default DeviceTokensPanel;
