import { useState, useEffect, useCallback } from "react";
import { useLang } from "@/hooks/useLang";
import { getAiHeaders } from "@/lib/apiStorage";

/**
 * The pictures kept during a match.
 *
 * They arrive from the capture client — Alt+S during the game — and until now
 * they went into the database and nowhere else: uploaded, attached, and never
 * shown. A gallery nobody can look at is a gallery that does not exist.
 *
 * Nothing is rendered when a match has none, which is most of them. A heading
 * over an empty box on every match page would be clutter paid for by everyone
 * to serve the few matches that have pictures.
 */

interface Media {
  id: string;
  url: string;
  caption: string;
  takenAt: number | null;
  createdAt: number;
}

const COPY = {
  pt: {
    title: "Momentos da partida",
    subtitle: (n: number, limit: number) => `${n} de ${limit}`,
    remove: "Apagar",
    confirmRemove: "Apagar este print?",
    failed: "Não deu para carregar os momentos.",
    close: "Fechar",
  },
  en: {
    title: "Match moments",
    subtitle: (n: number, limit: number) => `${n} of ${limit}`,
    remove: "Delete",
    confirmRemove: "Delete this screenshot?",
    failed: "Could not load the moments.",
    close: "Close",
  },
  es: {
    title: "Momentos del partido",
    subtitle: (n: number, limit: number) => `${n} de ${limit}`,
    remove: "Borrar",
    confirmRemove: "¿Borrar esta captura?",
    failed: "No se pudieron cargar los momentos.",
    close: "Cerrar",
  },
  de: {
    title: "Spielmomente",
    subtitle: (n: number, limit: number) => `${n} von ${limit}`,
    remove: "Löschen",
    confirmRemove: "Diesen Screenshot löschen?",
    failed: "Die Momente konnten nicht geladen werden.",
    close: "Schließen",
  },
} as const;

export interface MatchGalleryProps {
  seasonId: string;
  matchId: string;
}

export function MatchGallery({ seasonId, matchId }: MatchGalleryProps) {
  const [lang] = useLang();
  const c = COPY[lang as keyof typeof COPY] ?? COPY.pt;

  const [media, setMedia] = useState<Media[]>([]);
  const [limit, setLimit] = useState(7);
  const [open, setOpen] = useState<Media | null>(null);
  const [error, setError] = useState("");

  const base = `/api/matches/${encodeURIComponent(seasonId)}/${encodeURIComponent(matchId)}/media`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(base, { headers: getAiHeaders() });
      if (!res.ok) return;
      const data = await res.json() as { media?: Media[]; limit?: number };
      setMedia(data.media ?? []);
      if (typeof data.limit === "number") setLimit(data.limit);
    } catch {
      setError(c.failed);
    }
  }, [base, c.failed]);

  useEffect(() => { void load(); }, [load]);

  // Escape closes the viewer, since it covers the page.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const remove = async (id: string) => {
    if (!window.confirm(c.confirmRemove)) return;
    try {
      const res = await fetch(`${base}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: getAiHeaders(),
      });
      if (!res.ok) return;
      setOpen(null);
      await load();
    } catch { /* the list reloads next time */ }
  };

  // Most matches have none, and an empty heading on every one of them is
  // clutter everybody pays for.
  if (media.length === 0) return null;

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}
    >
      <div className="px-5 py-3 flex items-baseline justify-between gap-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <h3 className="text-white font-bold text-sm">{c.title}</h3>
        <span className="text-white/35 text-xs">{c.subtitle(media.length, limit)}</span>
      </div>

      <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {media.map((m) => (
          <button
            key={m.id}
            onClick={() => setOpen(m)}
            className="relative rounded-xl overflow-hidden transition-transform hover:scale-[1.02] active:scale-[0.99]"
            style={{ border: "1px solid rgba(255,255,255,0.08)", aspectRatio: "16 / 9" }}
          >
            <img
              src={m.url}
              alt={m.caption || c.title}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </button>
        ))}
      </div>

      {error && <p className="px-5 pb-4 text-red-300/80 text-xs">{error}</p>}

      {open && (
        <div
          className="fixed inset-0 z-[500] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.88)" }}
          onClick={() => setOpen(null)}
        >
          <div className="max-w-5xl w-full" onClick={(e) => e.stopPropagation()}>
            <img src={open.url} alt={open.caption || c.title} className="w-full rounded-xl" />
            <div className="flex items-center justify-between gap-3 mt-3">
              <button
                onClick={() => void remove(open.id)}
                className="text-xs font-semibold px-3 py-2 rounded-lg"
                style={{ background: "rgba(239,68,68,0.14)", color: "rgba(252,165,165,0.95)", border: "1px solid rgba(239,68,68,0.28)" }}
              >
                {c.remove}
              </button>
              <button
                onClick={() => setOpen(null)}
                className="text-xs font-semibold px-4 py-2 rounded-lg text-white/70 hover:text-white"
                style={{ background: "rgba(255,255,255,0.08)" }}
              >
                {c.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MatchGallery;
