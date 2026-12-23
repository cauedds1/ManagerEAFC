import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import type { MatchRecord } from "@/types/match";
import type { NewsPost } from "@/types/noticias";
import type { CustomPortal } from "@/lib/customPortalStorage";
import type { PortalPhotos } from "@/lib/portalPhotosStorage";
import type { Lang } from "@/lib/i18n";
import {
  artImageUrl, buildArtData, drawMatchArt, fetchMatchPhotos, loadArtImages, opponentCrest,
  portalForPost, uploadArt, uploadNewsImage, type ArtClub, type ArtImages,
} from "@/lib/matchArt";

const COPY = {
  pt: {
    title: "Arte de fim de jogo", match: "Partida", photo: "Foto", none: "Sem foto", add: "Enviar foto",
    hint: "Arraste e dê zoom para enquadrar. O terço de baixo fica atrás do placar.", preview: "Prévia",
    save: "Usar esta arte", saving: "Salvando…", cancel: "Cancelar", failed: "Não consegui salvar a arte. Tente de novo.",
    missing: (n: string) => `Falta o escudo do ${n}. Abra a partida e clique no escudo para enviar.`,
    crestFailed: "Um dos escudos não carregou. Tente de novo em instantes.",
  },
  en: {
    title: "Full-time art", match: "Match", photo: "Photo", none: "No photo", add: "Upload photo",
    hint: "Drag and zoom to frame it. The bottom third sits behind the score.", preview: "Preview",
    save: "Use this art", saving: "Saving…", cancel: "Cancel", failed: "Could not save the art. Try again.",
    missing: (n: string) => `The crest of ${n} is missing. Open the match and click the crest to upload it.`,
    crestFailed: "One of the crests did not load. Try again in a moment.",
  },
  de: {
    title: "Abpfiff-Grafik", match: "Spiel", photo: "Foto", none: "Kein Foto", add: "Foto hochladen",
    hint: "Ziehen und zoomen zum Ausrichten. Das untere Drittel liegt hinter dem Ergebnis.", preview: "Vorschau",
    save: "Grafik verwenden", saving: "Speichern…", cancel: "Abbrechen", failed: "Grafik konnte nicht gespeichert werden.",
    missing: (n: string) => `Das Wappen von ${n} fehlt. Öffne das Spiel und klicke auf das Wappen.`,
    crestFailed: "Ein Wappen wurde nicht geladen. Versuche es gleich noch einmal.",
  },
  es: {
    title: "Arte de final de partido", match: "Partido", photo: "Foto", none: "Sin foto", add: "Subir foto",
    hint: "Arrastra y haz zoom para encuadrar. El tercio inferior queda detrás del marcador.", preview: "Vista previa",
    save: "Usar este arte", saving: "Guardando…", cancel: "Cancelar", failed: "No se pudo guardar el arte. Inténtalo de nuevo.",
    missing: (n: string) => `Falta el escudo de ${n}. Abre el partido y haz clic en el escudo para subirlo.`,
    crestFailed: "Uno de los escudos no cargó. Inténtalo en un momento.",
  },
};

interface MatchArtModalProps {
  post: NewsPost;
  seasonId: string;
  matches: MatchRecord[];
  club: ArtClub;
  portalPhotos?: PortalPhotos;
  customPortals?: CustomPortal[];
  playerName: (id: number) => string | undefined;
  lang: Lang;
  onSave: (image: { url: string; key: string | null }, art: NonNullable<NewsPost["art"]>) => void;
  onClose: () => void;
}

export function MatchArtModal({
  post, seasonId, matches, club, portalPhotos, customPortals, playerName, lang, onSave, onClose,
}: MatchArtModalProps) {
  const c = COPY[lang as keyof typeof COPY] ?? COPY.pt;
  const recent = useMemo(
    () => matches.filter((m) => !m.isDraft).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    [matches],
  );
  const [matchId, setMatchId] = useState<string>(
    () => post.matchId ?? post.art?.matchId
      ?? recent.find((m) => (m.createdAt ?? 0) <= post.createdAt)?.id ?? recent[0]?.id ?? "",
  );
  const match = recent.find((m) => m.id === matchId);

  const [photos, setPhotos] = useState<string[]>(post.art?.photoUrl ? [post.art.photoUrl] : []);
  const [photo, setPhoto] = useState<string | null>(post.art?.photoUrl ?? null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(post.art?.crop ?? null);
  const [images, setImages] = useState<ArtImages | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const crestMissing = !!match && !opponentCrest(match);
  const data = useMemo(
    () => match
      ? buildArtData(match, club, portalForPost(post, club, portalPhotos, customPortals), playerName, lang)
      : null,
    // playerName is a fresh closure on every render of the feed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match, club.name, club.crest, club.color, post, portalPhotos, customPortals, lang],
  );

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    void fetchMatchPhotos(seasonId, matchId).then((urls) => {
      if (cancelled) return;
      setPhotos((prev) => [...new Set([...prev, ...urls])]);
      setPhoto((prev) => prev ?? urls[0] ?? null);
    });
    return () => { cancelled = true; };
  }, [seasonId, matchId]);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    setImages(null);
    void loadArtImages(data, photo ?? undefined).then((loaded) => { if (!cancelled) setImages(loaded); });
    return () => { cancelled = true; };
  }, [data, photo]);

  useEffect(() => {
    if (!data || !images || !canvasRef.current) return;
    try { drawMatchArt(canvasRef.current, data, images, images.photo ? area : null); } catch { setError(c.failed); }
  }, [data, images, area, c.failed]);

  const onCropComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), []);

  const choose = (url: string | null) => {
    setPhoto(url);
    setArea(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const addFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const { url } = await uploadNewsImage(file);
      setPhotos((prev) => [...prev, url]);
      choose(url);
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  };

  const crestsLoaded = !!images?.home && !!images?.away;
  const save = async () => {
    if (!canvasRef.current || !match || !crestsLoaded) return;
    setBusy(true);
    setError("");
    try {
      const image = await uploadArt(canvasRef.current);
      onSave(image, {
        matchId: match.id,
        ...(photo && images?.photo ? { photoUrl: photo, ...(area ? { crop: area } : {}) } : {}),
      });
    } catch {
      setError(c.failed);
      setBusy(false);
    }
  };

  const notice = crestMissing && match
    ? c.missing(match.opponent)
    : images && !crestsLoaded ? c.crestFailed : error;

  return createPortal(
    <div className="fixed inset-0 z-[200] overflow-y-auto" style={{ background: "rgba(0,0,0,0.95)" }}>
      <div className="max-w-4xl mx-auto p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <button onClick={onClose} className="text-sm font-semibold text-white/50 hover:text-white/80">{c.cancel}</button>
          <p className="text-white/70 text-xs font-bold uppercase tracking-widest">{c.title}</p>
          <button
            onClick={() => void save()}
            disabled={busy || !crestsLoaded}
            className="px-4 py-1.5 rounded-xl text-sm font-bold text-white disabled:opacity-40"
            style={{ background: "var(--club-gradient)" }}
          >
            {busy ? c.saving : c.save}
          </button>
        </div>

        {notice && (
          <p className="text-sm rounded-xl px-4 py-2.5" style={{ background: "rgba(251,191,36,0.12)", color: "#fbbf24" }}>
            {notice}
          </p>
        )}

        {!post.matchId && recent.length > 0 && (
          <label className="flex items-center gap-3 text-sm text-white/60">
            {c.match}
            <select
              value={matchId}
              onChange={(e) => { setMatchId(e.target.value); setPhotos([]); choose(null); }}
              className="flex-1 rounded-xl px-3 py-2 text-white"
              style={{ background: "#16161a", border: "1px solid rgba(255,255,255,0.12)" }}
            >
              {recent.map((m) => (
                <option key={m.id} value={m.id}>
                  {`${club.name} ${m.myScore}-${m.opponentScore} ${m.opponent} · ${m.tournament}`}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-3">
            <p className="text-white/40 text-xs font-semibold">{c.photo}</p>
            <div className="relative w-full rounded-xl overflow-hidden" style={{ aspectRatio: "1", background: "#000" }}>
              {photo && (
                <Cropper
                  key={photo}
                  image={artImageUrl(photo)}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                  initialCroppedAreaPixels={photo === post.art?.photoUrl ? post.art?.crop : undefined}
                />
              )}
            </div>
            {photo && <p className="text-white/35 text-xs">{c.hint}</p>}
            <div className="flex flex-wrap gap-2">
              {photos.map((url) => (
                <button
                  key={url}
                  onClick={() => choose(url)}
                  className="w-20 h-12 rounded-lg overflow-hidden"
                  style={{ border: `2px solid ${photo === url ? "var(--club-primary)" : "rgba(255,255,255,0.12)"}` }}
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
              <button
                onClick={() => choose(null)}
                className="h-12 px-3 rounded-lg text-xs font-semibold text-white/60"
                style={{ border: `2px solid ${photo === null ? "var(--club-primary)" : "rgba(255,255,255,0.12)"}` }}
              >
                {c.none}
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="h-12 px-3 rounded-lg text-xs font-semibold text-white/80 disabled:opacity-40"
                style={{ border: "2px dashed rgba(255,255,255,0.25)" }}
              >
                {c.add}
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void addFile(e)} />
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-white/40 text-xs font-semibold">{c.preview}</p>
            <canvas
              ref={canvasRef}
              width={1080}
              height={1080}
              className="w-full rounded-xl"
              style={{ aspectRatio: "1", background: "#111", opacity: images ? 1 : 0.4 }}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
