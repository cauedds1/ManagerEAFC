import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import type { PlayerMatchStats, MatchStats } from "@/types/match";
import { buildMatchStatsPatch, countMatchStats, type ScannedMatchStats } from "@/lib/matchStatsPatch";
import { getTabsForLang, type TabConfig } from "@/lib/statScannerConfig";
import { useLang } from "@/hooks/useLang";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BatchPlayer {
  id: number;
  name: string;
  isGK: boolean;
}

interface Props {
  players: BatchPlayer[];
  /** Home/away decides which column of the team stats screen is ours. */
  isHome: boolean;
  onApply: (
    patches: Record<number, Partial<PlayerMatchStats>>,
    teamStats: Partial<MatchStats> | null,
  ) => void;
  onClose: () => void;
}

type ItemStatus = "queued" | "reading" | "done" | "team" | "unmatched" | "skipped" | "error";

interface BatchItem {
  id: number;
  fileName: string;
  thumb: string;
  base64: string;
  mimeType: string;
  status: ItemStatus;
  /** Name as read by the AI (may not match any roster player). */
  aiPlayerName?: string;
  /** Matched (or manually assigned) roster player id. */
  playerId?: number;
  /** Match rating ("Nota") read off the screen header, 0–10. */
  rating?: number;
  detectedTab?: string;
  fields: { key: string; value: number }[];
  /** Set when the image was the post-match TEAM statistics screen. */
  teamStats?: Partial<MatchStats>;
  error?: string;
}

// ─── i18n ─────────────────────────────────────────────────────────────────────

const I18N = {
  pt: {
    title: "Desempenho dos jogadores",
    subtitle: "Envie as capturas de todas as abas de todos os jogadores de uma vez — a IA identifica cada jogador e cada aba sozinha. Pode incluir junto a tela de estatísticas da partida, que ela preenche também.",
    attach: "🖼️ Anexar capturas",
    attachMore: "🖼️ Anexar mais",
    hint: (n: number) => `Ex.: 5 abas × ${n} jogadores, mais a tela de estatísticas da partida.`,
    reading: (done: number, total: number) => `Lendo ${done}/${total} capturas…`,
    doneReading: (total: number) => `${total} capturas lidas`,
    statusQueued: "Na fila",
    statusReading: "Lendo…",
    statusSkipped: "Não é uma tela de desempenho",
    statusUnmatched: "Jogador não reconhecido",
    statusError: "Erro",
    retry: "Tentar de novo",
    assignTo: "Atribuir a…",
    tabNames: { resumo: "Resumo", posse: "Posse", finalizacoes: "Finalizações", passes: "Passes", defesa: "Defesa", gl: "Goleiro" } as Record<string, string>,
    playersSummary: "Resultado por jogador",
    tabsRead: (n: number) => `${n} aba${n !== 1  ? "s" : ""}`,
    fieldsRead: (n: number) => `${n} campo${n !== 1 ? "s" : ""}`,
    apply: (n: number) => `✓ Registrar em ${n} jogador${n !== 1 ? "es" : ""}`,
    applyNone: "Nada para registrar",
    cancel: "Cancelar",
    confirmClose: "Descartar as capturas lidas?",
    duplicateNote: "aba repetida — a última leitura vale",
    teamStatsLabel: "Estatísticas da partida",
    teamStatsNote: "preenche o placar de estatísticas",
    teamStatsValues: (n: number) => `${n} valores`,
    duplicateTeamNote: "estatísticas da partida já enviada — a última leitura vale",
  },
  en: {
    title: "Player performance",
    subtitle: "Upload the screenshots of every tab for every player at once — the AI identifies each player and each tab by itself. You can include the match statistics screen too and it fills that in as well.",
    attach: "🖼️ Attach screenshots",
    attachMore: "🖼️ Attach more",
    hint: (n: number) => `E.g. 5 tabs × ${n} players, plus the match statistics screen.`,
    reading: (done: number, total: number) => `Reading ${done}/${total} screenshots…`,
    doneReading: (total: number) => `${total} screenshots read`,
    statusQueued: "Queued",
    statusReading: "Reading…",
    statusSkipped: "Not a performance screen",
    statusUnmatched: "Player not recognized",
    statusError: "Error",
    retry: "Retry",
    assignTo: "Assign to…",
    tabNames: { resumo: "Summary", posse: "Possession", finalizacoes: "Shooting", passes: "Passing", defesa: "Defending", gl: "Goalkeeper" } as Record<string, string>,
    playersSummary: "Result per player",
    tabsRead: (n: number) => `${n} tab${n !== 1 ? "s" : ""}`,
    fieldsRead: (n: number) => `${n} field${n !== 1 ? "s" : ""}`,
    apply: (n: number) => `✓ Register for ${n} player${n !== 1 ? "s" : ""}`,
    applyNone: "Nothing to register",
    cancel: "Cancel",
    confirmClose: "Discard the screenshots already read?",
    duplicateNote: "duplicate tab — the last read wins",
    teamStatsLabel: "Match statistics",
    teamStatsNote: "fills in the team stat sheet",
    teamStatsValues: (n: number) => `${n} values`,
    duplicateTeamNote: "match statistics already uploaded — the last read wins",
  },
  es: {
    title: "Rendimiento de los jugadores",
    subtitle: "Sube las capturas de todas las pestañas de todos los jugadores de una vez — la IA identifica cada jugador y cada pestaña sola. Puedes incluir también la pantalla de estadísticas del partido y la rellena.",
    attach: "🖼️ Adjuntar capturas",
    attachMore: "🖼️ Adjuntar más",
    hint: (n: number) => `Ej.: 5 pestañas × ${n} jugadores, más la pantalla de estadísticas del partido.`,
    reading: (done: number, total: number) => `Leyendo ${done}/${total} capturas…`,
    doneReading: (total: number) => `${total} capturas leídas`,
    statusQueued: "En cola",
    statusReading: "Leyendo…",
    statusSkipped: "No es una pantalla de rendimiento",
    statusUnmatched: "Jugador no reconocido",
    statusError: "Error",
    retry: "Reintentar",
    assignTo: "Asignar a…",
    tabNames: { resumo: "Resumen", posse: "Posesión", finalizacoes: "Remates", passes: "Pases", defesa: "Defensa", gl: "Portero" } as Record<string, string>,
    playersSummary: "Resultado por jugador",
    tabsRead: (n: number) => `${n} pestaña${n !== 1 ? "s" : ""}`,
    fieldsRead: (n: number) => `${n} campo${n !== 1 ? "s" : ""}`,
    apply: (n: number) => `✓ Registrar en ${n} jugador${n !== 1 ? "es" : ""}`,
    applyNone: "Nada para registrar",
    cancel: "Cancelar",
    confirmClose: "¿Descartar las capturas leídas?",
    duplicateNote: "pestaña repetida — vale la última lectura",
    teamStatsLabel: "Estadísticas del partido",
    teamStatsNote: "rellena las estadísticas del equipo",
    teamStatsValues: (n: number) => `${n} valores`,
    duplicateTeamNote: "estadísticas del partido ya enviadas — vale la última lectura",
  },
  de: {
    title: "Spielerleistung",
    subtitle: "Lade die Screenshots aller Tabs aller Spieler auf einmal hoch — die KI erkennt jeden Spieler und jeden Tab selbst. Du kannst auch den Spielstatistik-Bildschirm mitschicken, er wird ebenfalls ausgefüllt.",
    attach: "🖼️ Screenshots anhängen",
    attachMore: "🖼️ Mehr anhängen",
    hint: (n: number) => `Z. B. 5 Tabs × ${n} Spieler, plus der Spielstatistik-Bildschirm.`,
    reading: (done: number, total: number) => `Lese ${done}/${total} Screenshots…`,
    doneReading: (total: number) => `${total} Screenshots gelesen`,
    statusQueued: "In der Warteschlange",
    statusReading: "Lese…",
    statusSkipped: "Kein Leistungsbildschirm",
    statusUnmatched: "Spieler nicht erkannt",
    statusError: "Fehler",
    retry: "Erneut versuchen",
    assignTo: "Zuweisen an…",
    tabNames: { resumo: "Zusammenfassung", posse: "Ballbesitz", finalizacoes: "Torschüsse", passes: "Pässe", defesa: "Verteidigung", gl: "Torwart" } as Record<string, string>,
    playersSummary: "Ergebnis pro Spieler",
    tabsRead: (n: number) => `${n} Tab${n !== 1 ? "s" : ""}`,
    fieldsRead: (n: number) => `${n} Feld${n !== 1 ? "er" : ""}`,
    apply: (n: number) => `✓ Für ${n} Spieler übernehmen`,
    applyNone: "Nichts zu übernehmen",
    cancel: "Abbrechen",
    confirmClose: "Bereits gelesene Screenshots verwerfen?",
    duplicateNote: "doppelter Tab — die letzte Lesung zählt",
    teamStatsLabel: "Spielstatistik",
    teamStatsNote: "füllt die Teamstatistik aus",
    teamStatsValues: (n: number) => `${n} Werte`,
    duplicateTeamNote: "Spielstatistik bereits hochgeladen — die letzte Lesung zählt",
  },
} as const;

// ─── Name matching ────────────────────────────────────────────────────────────

function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.'`´]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fuzzy-match an AI-read name against the roster. Handles full names,
 * "A. Rodriguez"-style abbreviations and partial reads. Returns null when
 * nothing is confident enough.
 */
export function matchPlayerByName(aiName: string, players: BatchPlayer[]): BatchPlayer | null {
  const target = normName(aiName);
  if (!target) return null;

  // 1. Exact
  for (const p of players) if (normName(p.name) === target) return p;

  // 2. One contains the other (e.g. "vitinho" vs "vitinho junior")
  for (const p of players) {
    const pn = normName(p.name);
    if (pn.length >= 4 && target.length >= 4 && (pn.includes(target) || target.includes(pn))) return p;
  }

  // 3. Last token equal + first-initial compatible ("a rodriguez" ↔ "alan rodriguez")
  const tTokens = target.split(" ");
  const tLast = tTokens[tTokens.length - 1];
  const tFirstInitial = tTokens[0]?.[0];
  const initialCandidates = players.filter((p) => {
    const pTokens = normName(p.name).split(" ");
    const pLast = pTokens[pTokens.length - 1];
    if (pLast !== tLast) return false;
    if (tTokens.length < 2 || pTokens.length < 2) return true;
    return pTokens[0][0] === tFirstInitial;
  });
  if (initialCandidates.length === 1) return initialCandidates[0];

  // 4. Best token overlap (≥50% of the AI-read tokens, unique winner)
  const meaningful = tTokens.filter((w) => w.length >= 3);
  if (meaningful.length > 0) {
    let best: BatchPlayer | null = null;
    let bestScore = 0;
    let tied = false;
    for (const p of players) {
      const pTokens = new Set(normName(p.name).split(" "));
      const score = meaningful.filter((w) => pTokens.has(w)).length;
      if (score > bestScore) { bestScore = score; best = p; tied = false; }
      else if (score === bestScore && score > 0) tied = true;
    }
    if (best && !tied && bestScore / meaningful.length >= 0.5) return best;
  }

  return null;
}

// ─── Image prep ───────────────────────────────────────────────────────────────

const MAX_DIM = 1600;

async function fileToScanImage(file: File): Promise<{ base64: string; mimeType: string; thumb: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("decode failed"));
    el.src = dataUrl;
  });

  const scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
  const jpeg = canvas.toDataURL("image/jpeg", 0.85);

  // Tiny thumbnail for the list UI
  const tScale = 96 / Math.max(w, h);
  const tw = Math.max(1, Math.round(w * tScale));
  const th = Math.max(1, Math.round(h * tScale));
  const tCanvas = document.createElement("canvas");
  tCanvas.width = tw;
  tCanvas.height = th;
  tCanvas.getContext("2d")?.drawImage(canvas, 0, 0, tw, th);

  return {
    base64: jpeg.split(",")[1],
    mimeType: "image/jpeg",
    thumb: tCanvas.toDataURL("image/jpeg", 0.7),
  };
}

// ─── Main component ───────────────────────────────────────────────────────────

const CONCURRENCY = 4;

export function BatchStatScanner({ players, isHome, onApply, onClose }: Props) {
  const [lang] = useLang();
  const t = I18N[lang as keyof typeof I18N] ?? I18N.pt;

  const [items, setItems] = useState<BatchItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextIdRef = useRef(1);
  const itemsRef = useRef<BatchItem[]>([]);
  itemsRef.current = items;
  const activeWorkersRef = useRef(0);
  const unmountedRef = useRef(false);
  useEffect(() => () => { unmountedRef.current = true; }, []);

  // Tab catalogs (outfield + GK) sent with every request so the server can
  // classify whichever screen shows up.
  const tabCatalog = useMemo(() => {
    const outfield = getTabsForLang(false, lang);
    const gk = getTabsForLang(true, lang);
    const seen = new Set<string>();
    const all: TabConfig[] = [];
    for (const tab of [...outfield, ...gk]) {
      if (seen.has(tab.id)) continue;
      seen.add(tab.id);
      all.push(tab);
    }
    return all.map((tab) => ({ id: tab.id, label: tab.label, fields: tab.fields }));
  }, [lang]);

  const playerNames = useMemo(() => players.map((p) => p.name), [players]);

  const patchItem = useCallback((id: number, patch: Partial<BatchItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);
  const inFlightRef = useRef<Set<number>>(new Set());

  // ── Worker pump: keeps up to CONCURRENCY identify calls in flight ──────────
  const pumpQueue = useCallback(() => {
    if (unmountedRef.current) return;
    while (activeWorkersRef.current < CONCURRENCY) {
      const next = itemsRef.current.find(
        (it) => it.status === "queued" && !inFlightRef.current.has(it.id),
      );
      if (!next) return;
      inFlightRef.current.add(next.id);
      activeWorkersRef.current++;
      patchItem(next.id, { status: "reading" });

      void (async () => {
        try {
          const response = await fetch("/api/scan-stats/identify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image: next.base64,
              mimeType: next.mimeType,
              tabs: tabCatalog,
              playerNames,
            }),
          });
          if (!response.ok) {
            const err = await response.json().catch(() => ({ error: `Error ${response.status}` }));
            throw new Error((err as { error?: string }).error ?? `Error ${response.status}`);
          }
          const data = await response.json() as {
            playerName: string;
            rating: number | null;
            detectedTab: string;
            fields: { key: string; value: number }[];
          };

          if (data.detectedTab === "team") {
            // The classifier only recognises this screen; /scan-match-stats is
            // the endpoint already tuned to read its two columns.
            const teamRes = await fetch("/api/scan-match-stats", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ image: next.base64, mimeType: next.mimeType }),
            });
            if (!teamRes.ok) throw new Error(`Error ${teamRes.status}`);
            const teamData = await teamRes.json() as { stats: ScannedMatchStats };
            const patch = buildMatchStatsPatch(teamData.stats ?? {}, isHome);
            patchItem(next.id, {
              status: countMatchStats(patch) > 0 ? "team" : "skipped",
              detectedTab: "team",
              teamStats: patch,
            });
          } else if (data.detectedTab === "outro" && data.fields.length === 0) {
            patchItem(next.id, { status: "skipped", aiPlayerName: data.playerName });
          } else {
            const matched = matchPlayerByName(data.playerName, players);
            patchItem(next.id, {
              status: matched ? "done" : "unmatched",
              aiPlayerName: data.playerName,
              playerId: matched?.id,
              rating: data.rating ?? undefined,
              detectedTab: data.detectedTab,
              fields: data.fields,
            });
          }
        } catch (err) {
          patchItem(next.id, {
            status: "error",
            error: err instanceof Error ? err.message : "Error",
          });
        } finally {
          inFlightRef.current.delete(next.id);
          activeWorkersRef.current--;
          pumpQueue();
        }
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patchItem, tabCatalog, playerNames, players, isHome]);

  // Re-pump whenever new queued items appear
  useEffect(() => {
    if (items.some((it) => it.status === "queued")) pumpQueue();
  }, [items, pumpQueue]);

  const handleFiles = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const file of files) {
      try {
        const prepared = await fileToScanImage(file);
        const item: BatchItem = {
          id: nextIdRef.current++,
          fileName: file.name,
          thumb: prepared.thumb,
          base64: prepared.base64,
          mimeType: prepared.mimeType,
          status: "queued",
          fields: [],
        };
        setItems((prev) => [...prev, item]);
      } catch {
        setItems((prev) => [...prev, {
          id: nextIdRef.current++,
          fileName: file.name,
          thumb: "",
          base64: "",
          mimeType: "",
          status: "error",
          fields: [],
          error: "read failed",
        }]);
      }
    }
  }, []);

  const retryItem = useCallback((id: number) => {
    patchItem(id, { status: "queued", error: undefined });
  }, [patchItem]);

  const assignItem = useCallback((id: number, playerId: number) => {
    patchItem(id, { playerId, status: "done" });
  }, [patchItem]);

  const removeItem = useCallback((id: number) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  // ── Aggregation: per-player merged patches, in item order ──────────────────
  const { patches, perPlayer, duplicates, teamStats, teamDuplicates } = useMemo(() => {
    const patches: Record<number, Partial<PlayerMatchStats>> = {};
    const perPlayer = new Map<number, { tabs: Set<string>; fieldCount: number; rating?: number }>();
    const seenTab = new Set<string>();
    const duplicates = new Set<number>();
    const teamDuplicates = new Set<number>();
    let teamStats: Partial<MatchStats> | null = null;
    for (const it of items) {
      if (it.status === "team" && it.teamStats) {
        if (teamStats) teamDuplicates.add(it.id);
        teamStats = it.teamStats; // last one wins, same rule as duplicate tabs
        continue;
      }
      if (it.status !== "done" || it.playerId == null || !it.detectedTab) continue;
      const key = `${it.playerId}:${it.detectedTab}`;
      if (seenTab.has(key)) duplicates.add(it.id);
      seenTab.add(key);
      const patch = patches[it.playerId] ?? (patches[it.playerId] = {});
      for (const f of it.fields) (patch as Record<string, unknown>)[f.key] = f.value;
      if (it.rating != null) patch.rating = it.rating;
      const agg = perPlayer.get(it.playerId) ?? { tabs: new Set<string>(), fieldCount: 0, rating: undefined as number | undefined };
      agg.tabs.add(it.detectedTab);
      agg.fieldCount += it.fields.length;
      if (it.rating != null) agg.rating = it.rating;
      perPlayer.set(it.playerId, agg);
    }
    return { patches, perPlayer, duplicates, teamStats, teamDuplicates };
  }, [items]);

  const readingCount = items.filter((it) => it.status === "queued" || it.status === "reading").length;
  const doneCount = items.length - readingCount;
  const playerCount = Object.keys(patches).length;
  const applyCount = playerCount + (teamStats ? 1 : 0);

  const handleApply = useCallback(() => {
    if (applyCount === 0) return;
    onApply(patches, teamStats);
  }, [applyCount, patches, teamStats, onApply]);

  const handleClose = useCallback(() => {
    if (items.some((it) => it.status === "done" || it.status === "team") && !window.confirm(t.confirmClose)) return;
    onClose();
  }, [items, onClose, t]);

  const playerById = useCallback(
    (id: number) => players.find((p) => p.id === id),
    [players],
  );

  const statusBadge = (it: BatchItem) => {
    switch (it.status) {
      case "queued":
        return <span className="text-white/30 text-[11px]">{t.statusQueued}</span>;
      case "reading":
        return (
          <span className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--club-primary)" }}>
            <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
            {t.statusReading}
          </span>
        );
      case "done": {
        const p = it.playerId != null ? playerById(it.playerId) : undefined;
        return (
          <span className="text-[11px] text-emerald-400 font-semibold">
            ✓ {p?.name ?? it.aiPlayerName} · {t.tabNames[it.detectedTab ?? ""] ?? it.detectedTab}
            {duplicates.has(it.id) && <span className="text-amber-400 font-normal"> · {t.duplicateNote}</span>}
          </span>
        );
      }
      case "team":
        return (
          <span className="text-[11px] font-semibold" style={{ color: "var(--club-primary)" }}>
            ✓ {t.teamStatsLabel} · {t.teamStatsValues(countMatchStats(it.teamStats ?? {}))}
            {teamDuplicates.has(it.id) && <span className="text-amber-400 font-normal"> · {t.duplicateTeamNote}</span>}
          </span>
        );
      case "skipped":
        return <span className="text-white/30 text-[11px]">⤫ {t.statusSkipped}</span>;
      case "unmatched":
        return (
          <span className="text-amber-400 text-[11px] font-semibold">
            ⚠ {t.statusUnmatched}{it.aiPlayerName ? ` ("${it.aiPlayerName}")` : ""}
          </span>
        );
      case "error":
        return <span className="text-red-400 text-[11px]">✕ {t.statusError}{it.error ? `: ${it.error}` : ""}</span>;
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[350] flex flex-col"
      style={{ background: "rgba(5,5,12,0.97)", height: "100dvh", paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFiles}
      />

      {/* Header */}
      <div className="flex items-start justify-between px-4 pt-4 pb-3 flex-shrink-0">
        <div className="min-w-0 pr-3">
          <p className="text-white font-bold text-base">🖼️ {t.title}</p>
          <p className="text-white/40 text-xs mt-0.5 leading-relaxed">{t.subtitle}</p>
        </div>
        <button
          onClick={handleClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white transition-colors text-xl leading-none flex-shrink-0"
        >
          ×
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4">
        {/* Attach zone */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex flex-col items-center justify-center gap-1 py-5 rounded-2xl text-sm font-semibold transition-all"
          style={{
            background: "rgba(var(--club-primary-rgb),0.08)",
            border: "1.5px dashed rgba(var(--club-primary-rgb),0.4)",
            color: "var(--club-primary)",
          }}
        >
          <span>{items.length === 0 ? t.attach : t.attachMore}</span>
          <span className="text-[11px] font-normal text-white/35">{t.hint(players.length)}</span>
        </button>

        {/* Progress */}
        {items.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-white/50 text-xs font-semibold">
              {readingCount > 0 ? t.reading(doneCount, items.length) : t.doneReading(items.length)}
            </p>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${items.length ? (doneCount / items.length) * 100 : 0}%`,
                  background: "var(--club-primary)",
                }}
              />
            </div>
          </div>
        )}

        {/* Match statistics chip */}
        {teamStats && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-semibold"
            style={{
              background: "rgba(var(--club-primary-rgb),0.1)",
              border: "1px solid rgba(var(--club-primary-rgb),0.28)",
              color: "var(--club-primary)",
            }}
          >
            <span>📋 {t.teamStatsLabel}</span>
            <span className="font-normal text-white/40">
              {t.teamStatsValues(countMatchStats(teamStats))} · {t.teamStatsNote}
            </span>
          </div>
        )}

        {/* Per-player summary */}
        {perPlayer.size > 0 && (
          <div className="space-y-2">
            <p className="text-white/40 text-xs font-medium uppercase tracking-wider">{t.playersSummary}</p>
            <div className="flex flex-wrap gap-1.5">
              {[...perPlayer.entries()].map(([pid, agg]) => {
                const p = playerById(pid);
                if (!p) return null;
                return (
                  <span
                    key={pid}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                    style={{
                      background: "rgba(16,185,129,0.12)",
                      border: "1px solid rgba(16,185,129,0.3)",
                      color: "#34d399",
                    }}
                  >
                    {p.name} · {t.tabsRead(agg.tabs.size)} · {t.fieldsRead(agg.fieldCount)}{agg.rating != null ? ` · ⭐ ${agg.rating.toFixed(1)}` : ""}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Items list */}
        {items.length > 0 && (
          <div className="space-y-1.5">
            {items.map((it) => (
              <div
                key={it.id}
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl"
                style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}
              >
                {it.thumb ? (
                  <img src={it.thumb} alt="" className="w-12 h-8 object-cover rounded-md flex-shrink-0" />
                ) : (
                  <div className="w-12 h-8 rounded-md flex-shrink-0" style={{ background: "rgba(255,255,255,0.06)" }} />
                )}
                <div className="flex-1 min-w-0">
                  <div className="truncate">{statusBadge(it)}</div>
                  {it.status === "unmatched" && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const pid = Number(e.target.value);
                        if (pid) assignItem(it.id, pid);
                      }}
                      className="mt-1 w-full max-w-[220px] px-2 py-1 rounded-lg text-xs text-white focus:outline-none"
                      style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", colorScheme: "dark" }}
                    >
                      <option value="" disabled style={{ background: "#0c0c14" }}>{t.assignTo}</option>
                      {players.map((p) => (
                        <option key={p.id} value={p.id} style={{ background: "#0c0c14" }}>{p.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                {it.status === "error" && (
                  <button
                    type="button"
                    onClick={() => retryItem(it.id)}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold flex-shrink-0"
                    style={{ background: "rgba(var(--club-primary-rgb),0.15)", color: "var(--club-primary)" }}
                  >
                    {t.retry}
                  </button>
                )}
                {(it.status === "skipped" || it.status === "unmatched" || it.status === "error" || it.status === "done" || it.status === "team") && (
                  <button
                    type="button"
                    onClick={() => removeItem(it.id)}
                    className="w-6 h-6 rounded-md flex items-center justify-center text-white/25 hover:text-white/60 transition-colors text-sm flex-shrink-0"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        className="flex items-center gap-2 px-4 py-3 flex-shrink-0"
        style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)" }}
      >
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white/50"
          style={{ background: "rgba(255,255,255,0.06)" }}
        >
          {t.cancel}
        </button>
        <button
          type="button"
          onClick={handleApply}
          disabled={applyCount === 0 || readingCount > 0}
          className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-all disabled:opacity-35"
          style={{ background: applyCount > 0 && readingCount === 0 ? "var(--club-primary)" : "rgba(255,255,255,0.1)" }}
        >
          {applyCount === 0
            ? t.applyNone
            : playerCount > 0
              ? `${t.apply(playerCount)}${teamStats ? ` + ${t.teamStatsLabel.toLowerCase()}` : ""}`
              : `✓ ${t.teamStatsLabel}`}
        </button>
      </div>
    </div>,
    document.body,
  );
}
