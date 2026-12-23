import type { MatchRecord } from "@/types/match";
import type { NewsPost } from "@/types/noticias";
import type { CustomPortal } from "@/lib/customPortalStorage";
import { fetchPortalPhotos, PORTAL_DEFAULT_PHOTOS, type PortalPhotos } from "@/lib/portalPhotosStorage";
import { resolveOpponentLogo } from "@/lib/clubLogoResolver";
import { getAiHeaders } from "@/lib/apiStorage";
import { getEffectiveToken } from "@/lib/authToken";
import { getPosts, updatePost } from "@/lib/noticiaStorage";

/**
 * The full-time art that goes with a match's news post.
 *
 * Drawn on a canvas from the match record: a photo the user took, with the
 * score, crests, competition and scorers laid over it. No image model is
 * involved, so it costs nothing, and a name, a score or a crest can never come
 * out different from what the match says.
 *
 * It never guesses a crest. When the opponent's is unknown the post keeps a
 * note of whose crest is missing, and the art is made once it is available.
 */

export const ART_SIZE = 1080;

export interface ArtCrop { x: number; y: number; width: number; height: number }

export interface ArtPortal {
  source: NewsPost["source"];
  name: string;
  photo?: string;
  accent: string;
}

/**
 * The user's own players: one or two names stay whole ("Alan Patrick"), and a
 * full civil name ("Raykkonen Pereira Soares") goes by the first.
 */
function playerLabel(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 2 ? parts[0] : parts.join(" ");
}

/**
 * Opponents go by first name and surname: "Garcia" or "Silva" alone could be
 * anybody. "Carlos Silva Júnior" is "Carlos Silva", and a particle never ends
 * the name ("João de Deus").
 */
function opponentLabel(name: string): string {
  const parts = name.trim().split(/\s+/);
  const end = /^(de|da|do|dos|das|di|del|della|la|van|von|der|den|el|al)$/i;
  let n = 2;
  while (n < parts.length && end.test(parts[n - 1])) n++;
  return parts.slice(0, n).join(" ");
}

interface ArtTeam { name: string; crest: string; score: number; goals: string[] }

export interface ArtData {
  title: string;
  competition: string;
  home: ArtTeam;
  away: ArtTeam;
  /** "Pênaltis 4-3", home side first. */
  penalties?: string;
  portal: ArtPortal;
  clubColor: string;
  clubCrest: string;
}

export interface ArtClub { name: string; crest: string | null; color?: string }

const TITLES: Record<string, { end: string; pens: string; own: string }> = {
  pt: { end: "FIM DE JOGO", pens: "PÊNALTIS", own: "GC" },
  en: { end: "FULL TIME", pens: "PENS", own: "OG" },
  de: { end: "ABPFIFF", pens: "ELFM.", own: "ET" },
  es: { end: "FINAL", pens: "PENALES", own: "PP" },
};

const TNT_MAGENTA = "#ea1fe6";
const ESPN_RED = "#f0202d";
const SERIF = "Gloock, Georgia, serif";
const SANS = "'Barlow Semi Condensed', 'Arial Narrow', sans-serif";

// ── Data ─────────────────────────────────────────────────────────────────────

/** One line per scorer, first goal first: "Garcia 16', 71'". */
function scorerLines(goals: { name: string; minute: number; own?: boolean; pen?: boolean }[], own: string): string[] {
  const byName = new Map<string, { m: number; pen?: boolean }[]>();
  for (const g of [...goals].sort((a, b) => a.minute - b.minute)) {
    const key = [g.name, g.own ? `(${own})` : ""].filter(Boolean).join(" ");
    byName.set(key, [...(byName.get(key) ?? []), { m: g.minute, pen: g.pen }]);
  }
  return [...byName].map(([name, mins]) => {
    const times = mins.filter((g) => g.m > 0).map((g) => `${g.m}'${g.pen ? " (P)" : ""}`).join(", ");
    // Without any minute the count still has to show.
    return [name, times || (mins.length > 1 ? `x${mins.length}` : "")].filter(Boolean).join(" ");
  }).filter(Boolean);
}

/** The opponent's crest, or undefined when it is not known. */
export function opponentCrest(match: MatchRecord): string | undefined {
  return resolveOpponentLogo(match.opponent, match.opponentLogoUrl);
}

export function buildArtData(
  match: MatchRecord,
  club: ArtClub,
  portal: ArtPortal,
  playerName: (id: number) => string | undefined,
  lang = "pt",
): ArtData {
  const words = TITLES[lang] ?? TITLES.pt;
  const mine: { name: string; minute: number; own?: boolean; pen?: boolean }[] = [];
  const theirs: { name: string; minute: number; own?: boolean; pen?: boolean }[] = [];

  // The name on the shirt in the game ("Raykkonen") before the registered one
  // ("Raykkonen Pereira Soares"), which would be cut to the wrong half.
  const lineups = match.pesLineups;
  const side = lineups?.mySide ? lineups[lineups.mySide] : null;
  const shown = new Map([...(side?.starters ?? []), ...(side?.bench ?? [])].map((p) => [p.playerId, p.name]));

  for (const [id, st] of Object.entries(match.playerStats ?? {})) {
    const name = playerLabel(shown.get(Number(id)) || match.playerSnapshot?.[Number(id)]?.name || playerName(Number(id)) || "");
    for (const g of st.goals ?? []) mine.push({ name, minute: g.minute ?? 0, pen: g.goalType === "penalti" });
    if (st.ownGoal) theirs.push({ name, minute: st.ownGoalMinute ?? 0, own: true });
  }
  for (const g of match.opponentGoals ?? []) theirs.push({ name: opponentLabel(g.playerName ?? ""), minute: g.minute ?? 0 });

  const us: ArtTeam = { name: club.name, crest: club.crest ?? "", score: match.myScore, goals: scorerLines(mine, words.own) };
  const them: ArtTeam = {
    name: match.opponent,
    crest: opponentCrest(match) ?? "",
    score: match.opponentScore,
    goals: scorerLines(theirs, words.own),
  };
  const away = match.location === "fora";
  const p = match.penaltyShootout;

  return {
    title: words.end,
    competition: match.tournament ?? "",
    home: away ? them : us,
    away: away ? us : them,
    penalties: p
      ? `${words.pens} ${away ? `${p.opponentScore}-${p.myScore}` : `${p.myScore}-${p.opponentScore}`}`
      : undefined,
    portal,
    clubColor: club.color || "#8b1e2d",
    clubCrest: club.crest ?? "",
  };
}

export function portalForPost(
  post: Pick<NewsPost, "source" | "sourceName" | "customPortalId" | "sourcePhotoUrl">,
  club: ArtClub,
  photos?: PortalPhotos | null,
  customPortals?: CustomPortal[],
): ArtPortal {
  const color = readable(club.color);
  if (post.source === "tnt") return { source: "tnt", name: post.sourceName, accent: TNT_MAGENTA };
  if (post.source === "espn") {
    return { source: "espn", name: post.sourceName, accent: ESPN_RED, photo: photos?.espn || PORTAL_DEFAULT_PHOTOS.espn };
  }
  if (post.source === "fanpage") {
    return { source: "fanpage", name: post.sourceName, accent: color, photo: photos?.fanpage || club.crest || undefined };
  }
  const own = customPortals?.find((c) => c.id === post.customPortalId);
  return { source: "custom", name: own?.name || post.sourceName, accent: color, photo: post.sourcePhotoUrl || own?.photo };
}

/** The club's colour, lifted until it can be read over a dark photo. */
function readable(hex?: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return "#ffffff";
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  for (let i = 0; i < 12 && 0.299 * r + 0.587 * g + 0.114 * b < 95; i++) {
    [r, g, b] = [r, g, b].map((v) => Math.round(v + (255 - v) * 0.14));
  }
  return `rgb(${r},${g},${b})`;
}

// ── Images ───────────────────────────────────────────────────────────────────

/** Remote images go through our proxy: the bucket sends no CORS headers, and
 *  one such image would make the whole canvas unreadable. */
export function artImageUrl(url: string): string {
  if (/^(data|blob):/.test(url)) return url;
  try {
    const u = new URL(url, window.location.origin);
    if (u.origin === window.location.origin) return u.href;
    return `/api/proxy/image?url=${encodeURIComponent(u.href)}`;
  } catch {
    return url;
  }
}

function loadImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 20_000);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = artImageUrl(url);
  });
}

let fontsReady: Promise<void> | null = null;
function loadFonts(): Promise<void> {
  fontsReady ??= (async () => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Gloock&family=Barlow+Semi+Condensed:wght@500;700;900&family=Montserrat:wght@700&display=swap";
    const css = new Promise<void>((r) => { link.onload = () => r(); link.onerror = () => r(); });
    document.head.appendChild(link);
    const wanted = css.then(() => Promise.all([
      `66px ${SERIF}`, `500 23px ${SANS}`, `700 23px ${SANS}`, `900 32px ${SANS}`, "700 30px Montserrat",
    ].map((f) => document.fonts.load(f, "AÇ0'").catch(() => []))));
    // A blocked font host must not hold the art back.
    await Promise.race([wanted, new Promise((r) => setTimeout(r, 8000))]);
  })();
  return fontsReady;
}

export interface ArtImages {
  photo: HTMLImageElement | null;
  home: HTMLImageElement | null;
  away: HTMLImageElement | null;
  portal: HTMLImageElement | null;
  club: HTMLImageElement | null;
}

export async function loadArtImages(data: ArtData, photoUrl?: string): Promise<ArtImages> {
  const [photo, home, away, portal, club] = await Promise.all([
    loadImage(photoUrl), loadImage(data.home.crest), loadImage(data.away.crest),
    loadImage(data.portal.photo), loadImage(data.clubCrest), loadFonts(),
  ]);
  return { photo, home, away, portal, club };
}

// ── Drawing ──────────────────────────────────────────────────────────────────

/** The largest square in the middle of a photo. */
export function centerCrop(w: number, h: number): ArtCrop {
  const side = Math.min(w, h);
  return { x: (w - side) / 2, y: (h - side) / 2, width: side, height: side };
}

type Ctx = CanvasRenderingContext2D;

function text(
  c: Ctx, value: string, x: number, y: number, size: number,
  opts: { family: string; weight?: number; color?: string; align?: CanvasTextAlign; max?: number; bold?: number; spacing?: number },
): void {
  const { family, weight = 400, color = "#fff", align = "center", max = 0, bold = 0, spacing = 0 } = opts;
  c.letterSpacing = `${spacing}px`;
  // The typeface pulls "IM" together until the letters touch once thickened.
  c.fontKerning = spacing ? "none" : "auto";
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  let px = size;
  do { c.font = `${weight} ${px}px ${family}`; px--; } while (max && px > 11 && c.measureText(value).width > max);
  c.fillText(value, x, y);
  // The typeface has one weight; an outline in the same colour makes the heavier one.
  if (bold) { c.strokeStyle = color; c.lineJoin = "miter"; c.miterLimit = 3; c.lineWidth = bold; c.strokeText(value, x, y); }
}

function drawContained(c: Ctx, img: HTMLImageElement, cx: number, cy: number, size: number): void {
  const k = size / Math.max(img.naturalWidth, img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  c.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

function drawBackground(c: Ctx, data: ArtData, images: ArtImages, crop?: ArtCrop | null): void {
  const { photo, club } = images;
  c.fillStyle = "#0b0b0d";
  c.fillRect(0, 0, ART_SIZE, ART_SIZE);
  if (photo) {
    const area = crop ?? centerCrop(photo.naturalWidth, photo.naturalHeight);
    c.drawImage(photo, area.x, area.y, area.width, area.height, 0, 0, ART_SIZE, ART_SIZE);
    return;
  }
  // No photo: the club's colour with its crest, so the post still has its art.
  c.fillStyle = data.clubColor;
  c.fillRect(0, 0, ART_SIZE, ART_SIZE);
  const glow = c.createRadialGradient(540, 340, 60, 540, 400, 820);
  glow.addColorStop(0, "rgba(255,255,255,0.20)");
  glow.addColorStop(0.45, "rgba(0,0,0,0.12)");
  glow.addColorStop(1, "rgba(0,0,0,0.72)");
  c.fillStyle = glow;
  c.fillRect(0, 0, ART_SIZE, ART_SIZE);
  if (club) drawContained(c, club, 540, 365, 440);
}

/** A name whose minutes do not fit beside it gets them on the next row. */
function scorerRows(c: Ctx, lines: string[], maxWidth: number): string[] {
  c.letterSpacing = "0px";
  c.font = `700 23px ${SANS}`;
  return lines.flatMap((raw) => {
    const line = raw.toUpperCase();
    const at = line.search(/\s\d/);
    if (at < 0 || c.measureText(line).width <= maxWidth * 1.25) return [line];
    return [line.slice(0, at), line.slice(at + 1)];
  });
}

const SCORER_WIDTH = 198;
const SCORER_ROWS = 5;

function drawScorers(c: Ctx, all: string[], x: number, align: CanvasTextAlign): void {
  const rows = all.length > SCORER_ROWS ? [...all.slice(0, SCORER_ROWS - 1), "…"] : all;
  const step = rows.length > 4 ? 22 : 25;
  rows.forEach((row, i) => text(c, row, x, 969 + i * step, 23, { family: SANS, weight: 700, align, max: SCORER_WIDTH }));
}

function drawPortal(c: Ctx, portal: ArtPortal, photo: HTMLImageElement | null): void {
  if (portal.source === "tnt") {
    c.letterSpacing = "0px";
    c.fillStyle = "#ff1bff";
    c.beginPath(); c.arc(901, 50, 30, 0, Math.PI * 2); c.fill();
    text(c, "TNT", 901, 61, 32, { family: SANS, weight: 900, color: "#3a0f1c", max: 58 });
    text(c, "SPORTS", 939, 61, 30, { family: "Montserrat, sans-serif", weight: 700, align: "left", max: 121 });
    return;
  }
  const name = portal.name.toUpperCase();
  c.letterSpacing = "0px";
  c.font = `900 30px ${SANS}`;
  const width = Math.min(c.measureText(name).width, 420);
  c.shadowColor = "rgba(0,0,0,0.65)";
  c.shadowBlur = 10;
  text(c, name, 1052, 61, 30, { family: SANS, weight: 900, align: "right", max: 420 });
  c.shadowBlur = 0;
  c.shadowColor = "transparent";
  if (!photo) return;
  const cx = 1052 - width - 46;
  c.save();
  c.beginPath(); c.arc(cx, 50, 30, 0, Math.PI * 2); c.clip();
  const side = Math.min(photo.naturalWidth, photo.naturalHeight);
  c.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, cx - 30, 20, 60, 60);
  c.restore();
}

/** Every position was measured on the art the user makes by hand. */
export function drawMatchArt(canvas: HTMLCanvasElement, data: ArtData, images: ArtImages, crop?: ArtCrop | null): void {
  canvas.width = ART_SIZE;
  canvas.height = ART_SIZE;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("canvas indisponível");
  const accent = data.portal.accent;

  drawBackground(c, data, images, crop);

  const shade = c.createLinearGradient(0, 560, 0, ART_SIZE);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.35, "rgba(4,6,3,0.45)");
  shade.addColorStop(1, "rgba(4,7,2,0.82)");
  c.fillStyle = shade;
  c.fillRect(0, 560, ART_SIZE, ART_SIZE - 560);

  // Plus signs in the corners, fading towards the middle and the top.
  c.strokeStyle = accent;
  c.lineWidth = 1.6;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      c.globalAlpha = Math.max(0, 0.75 - col * 0.13) * (0.45 + row * 0.13);
      for (const x of [21 + col * 47.3, 1059 - col * 47.3]) {
        const y = 885 + row * 44.6;
        c.beginPath();
        c.moveTo(x - 5, y); c.lineTo(x + 5, y);
        c.moveTo(x, y - 5); c.lineTo(x, y + 5);
        c.stroke();
      }
    }
  }
  c.globalAlpha = 1;

  c.fillStyle = data.portal.source === "tnt" ? "#ff1bff" : accent;
  c.fillRect(35, 851, 23, 22); c.fillRect(57, 829, 22, 66);
  c.fillRect(1001, 829, 22, 66); c.fillRect(1022, 851, 23, 22);

  text(c, data.title, 541, 732, 57, { family: SERIF, max: 470, bold: 1.6, spacing: 3 });
  text(c, data.competition.toUpperCase(), 540, 771, 31, { family: SANS, weight: 500, color: accent, max: 420 });

  text(c, String(data.home.score), 431, 926, 164, { family: SERIF, max: 138, bold: 6 });
  text(c, String(data.away.score), 651, 926, 164, { family: SERIF, max: 138, bold: 6 });
  c.fillStyle = "#fff";
  c.fillRect(515, 871, 50, 12);
  if (data.penalties) text(c, data.penalties.toUpperCase(), 540, 916, 20, { family: SANS, weight: 700, color: accent, max: 110 });

  if (images.home) drawContained(c, images.home, 208, 858, 152);
  if (images.away) drawContained(c, images.away, 872, 858, 152);
  text(c, data.home.name.toUpperCase(), 208, 972, 23, { family: SANS, weight: 500, max: 188 });
  text(c, data.away.name.toUpperCase(), 872, 972, 23, { family: SANS, weight: 500, max: 188 });

  const homeRows = scorerRows(c, data.home.goals, SCORER_WIDTH);
  const awayRows = scorerRows(c, data.away.goals, SCORER_WIDTH);
  const rows = Math.min(SCORER_ROWS, Math.max(homeRows.length, awayRows.length));
  if (rows > 0) {
    c.fillStyle = accent;
    c.fillRect(538.5, 948, 3, Math.max(57, rows * 25 + 4));
  }
  drawScorers(c, homeRows, 510, "right");
  drawScorers(c, awayRows, 569, "left");

  drawPortal(c, data.portal, images.portal);
}

// ── Saving ───────────────────────────────────────────────────────────────────

export async function uploadArt(canvas: HTMLCanvasElement): Promise<{ url: string; key: string | null }> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob vazio"))), "image/jpeg", 0.92);
  });
  return uploadNewsImage(new File([blob], "fim-de-jogo.jpg", { type: "image/jpeg" }));
}

export async function uploadNewsImage(file: File): Promise<{ url: string; key: string | null }> {
  const form = new FormData();
  form.append("file", file);
  const token = getEffectiveToken();
  const res = await fetch("/api/storage/uploads/file?folder=noticias", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
  const { url, key } = (await res.json()) as { url?: string; key?: string };
  if (!url) throw new Error("upload sem url");
  return { url, key: key ?? null };
}

/** The screenshots taken during the match, oldest first. */
export async function fetchMatchPhotos(seasonId: string, matchId: string): Promise<string[]> {
  try {
    const res = await fetch(
      `/api/matches/${encodeURIComponent(seasonId)}/${encodeURIComponent(matchId)}/media`,
      { headers: getAiHeaders() },
    );
    if (!res.ok) return [];
    const { media } = (await res.json()) as { media?: { url: string }[] };
    return (media ?? []).map((m) => m.url).filter(Boolean);
  } catch {
    return [];
  }
}

export interface AutoArtInput {
  seasonId: string;
  careerId: string;
  postId: string;
  match: MatchRecord;
  club: ArtClub;
  customPortals?: CustomPortal[];
  playerName: (id: number) => string | undefined;
}

const running = new Set<string>();

/**
 * Makes the art and puts it on the post, unless the post already has an image.
 * Failing leaves the post as it was: news without a picture is still news.
 */
export async function attachAutoArt(input: AutoArtInput): Promise<void> {
  const { seasonId, careerId, postId, match, club } = input;
  if (running.has(postId)) return;
  running.add(postId);
  const current = () => getPosts(seasonId).find((p) => p.id === postId);
  try {
    const post = current();
    if (!post || post.imageUrl || post.videoUrl) return;

    if (!opponentCrest(match)) {
      if (post.art?.missingCrest !== match.opponent) {
        updatePost(seasonId, postId, { art: { ...post.art, missingCrest: match.opponent } });
      }
      return;
    }

    // The capture app attaches its screenshots right after filing the match, so
    // the first look can come a moment too early.
    let photos = await fetchMatchPhotos(seasonId, match.id);
    if (photos.length === 0 && Date.now() - (match.createdAt ?? 0) < 10 * 60_000) {
      await new Promise((r) => setTimeout(r, 15_000));
      photos = await fetchMatchPhotos(seasonId, match.id);
    }

    const portalPhotos = await fetchPortalPhotos(careerId).catch(() => null);
    const portal = portalForPost(post, club, portalPhotos, input.customPortals);
    const lang = localStorage.getItem("fc_lang") ?? "pt";
    const data = buildArtData(match, club, portal, input.playerName, lang);
    const images = await loadArtImages(data, photos[0]);
    if (!images.home || !images.away) {
      console.warn("[matchArt] escudo não carregou; arte não criada");
      return;
    }

    const canvas = document.createElement("canvas");
    drawMatchArt(canvas, data, images);
    const { url, key } = await uploadArt(canvas);

    // The user may have added a picture of their own while this ran.
    const latest = current();
    if (!latest || latest.imageUrl || latest.videoUrl) return;
    updatePost(seasonId, postId, {
      imageUrl: url,
      imageKey: key ?? undefined,
      art: { matchId: match.id, ...(images.photo ? { photoUrl: photos[0] } : {}) },
    });
  } catch (err) {
    console.error("[matchArt]", err instanceof Error ? err.message : err);
  } finally {
    running.delete(postId);
  }
}
