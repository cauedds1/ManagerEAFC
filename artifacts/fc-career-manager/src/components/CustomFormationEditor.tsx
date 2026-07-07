import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import type { SquadPlayer, PositionPtBr } from "@/lib/squadCache";
import {
  type FormationKey,
  getFormationPositions,
  getFormationGroups,
} from "@/lib/formations";
import { saveCustomFormation, customFormationKey, type CustomFormation } from "@/lib/customFormations";
import { useLang } from "@/hooks/useLang";
import type { Lang } from "@/lib/i18n";

const W = 320;
const H = 440;
const R = 18;

const POS_COLOR: Record<PositionPtBr, { fill: string; stroke: string; text: string }> = {
  GOL: { fill: "#f59e0b", stroke: "#fbbf24", text: "#1c1000" },
  DEF: { fill: "#3b82f6", stroke: "#60a5fa", text: "#e0eeff" },
  MID: { fill: "#10b981", stroke: "#34d399", text: "#003322" },
  ATA: { fill: "#ef4444", stroke: "#f87171", text: "#ffe0e0" },
};

const STR: Record<Lang, {
  title: string; sub: string; name: string; namePlaceholder: string;
  save: string; cancel: string; reset: string; hint: string; nameRequired: string;
}> = {
  pt: {
    title: "Editor de formação",
    sub: "Arraste as bolinhas para montar sua formação",
    name: "Nome da formação",
    namePlaceholder: "Ex: Meu 4-3-3",
    save: "Salvar formação",
    cancel: "Cancelar",
    reset: "Restaurar",
    hint: "Arraste cada jogador para a posição desejada",
    nameRequired: "Dê um nome à formação",
  },
  en: {
    title: "Formation editor",
    sub: "Drag the markers to build your formation",
    name: "Formation name",
    namePlaceholder: "E.g. My 4-3-3",
    save: "Save formation",
    cancel: "Cancel",
    reset: "Reset",
    hint: "Drag each player to the desired spot",
    nameRequired: "Give the formation a name",
  },
  de: {
    title: "Formations-Editor",
    sub: "Ziehe die Marker, um deine Formation zu erstellen",
    name: "Name der Formation",
    namePlaceholder: "Z. B. Mein 4-3-3",
    save: "Formation speichern",
    cancel: "Abbrechen",
    reset: "Zurücksetzen",
    hint: "Ziehe jeden Spieler an die gewünschte Stelle",
    nameRequired: "Gib der Formation einen Namen",
  },
  es: {
    title: "Editor de formación",
    sub: "Arrastra los marcadores para crear tu formación",
    name: "Nombre de la formación",
    namePlaceholder: "Ej: Mi 4-3-3",
    save: "Guardar formación",
    cancel: "Cancelar",
    reset: "Restaurar",
    hint: "Arrastra cada jugador a la posición deseada",
    nameRequired: "Dale un nombre a la formación",
  },
};

function sectorForSlot(i: number, def: number, mid: number): PositionPtBr {
  if (i === 0) return "GOL";
  if (i <= def) return "DEF";
  if (i <= def + mid) return "MID";
  return "ATA";
}

function lastName(name: string): string {
  const parts = name.trim().split(" ");
  return parts.length > 1 ? parts[parts.length - 1] : name;
}
function initials(name: string): string {
  const parts = name.trim().split(" ");
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface Props {
  careerId: string;
  baseFormation: FormationKey;
  players: SquadPlayer[];
  starterIds: number[];
  editing?: CustomFormation | null;
  onClose: () => void;
  onSaved: (key: FormationKey) => void;
}

export function CustomFormationEditor({
  careerId,
  baseFormation,
  players,
  starterIds,
  editing,
  onClose,
  onSaved,
}: Props) {
  const [lang] = useLang();
  const t = STR[lang] ?? STR.pt;

  const basePositions = useMemo<[number, number][]>(() => {
    if (editing) return editing.positions.map((p) => [...p] as [number, number]);
    return getFormationPositions(baseFormation).map((p) => [...p] as [number, number]);
  }, [baseFormation, editing]);

  const groups = useMemo(
    () => (editing ? editing.groups : getFormationGroups(baseFormation)),
    [baseFormation, editing],
  );

  const [positions, setPositions] = useState<[number, number][]>(basePositions);
  const [name, setName] = useState(editing?.name ?? "");
  const [error, setError] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  // Map slot index -> displayed player (slot order follows the base formation).
  const slotPlayers = useMemo<(SquadPlayer | null)[]>(() => {
    return positions.map((_, i) => {
      const id = starterIds[i];
      return id && id !== 0 ? byId.get(id) ?? null : null;
    });
  }, [positions, starterIds, byId]);

  const clientToViewBox = useCallback((clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    const y = ((clientY - rect.top) / rect.height) * H;
    return [
      Math.max(R, Math.min(W - R, x)),
      Math.max(R, Math.min(H - R, y)),
    ];
  }, []);

  useEffect(() => {
    if (draggingIndex === null) return;
    const move = (e: PointerEvent) => {
      e.preventDefault();
      const [x, y] = clientToViewBox(e.clientX, e.clientY);
      setPositions((prev) => {
        const next = prev.map((p) => [...p] as [number, number]);
        next[draggingIndex] = [x, y];
        return next;
      });
    };
    const up = () => setDraggingIndex(null);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [draggingIndex, clientToViewBox]);

  const handleReset = useCallback(() => {
    setPositions(getFormationPositions(baseFormation).map((p) => [...p] as [number, number]));
  }, [baseFormation]);

  const handleSave = useCallback(() => {
    if (!name.trim()) { setError(true); return; }
    const cf = saveCustomFormation(careerId, {
      id: editing?.id,
      name: name.trim(),
      positions,
      base: editing?.base ?? baseFormation,
    });
    onSaved(customFormationKey(cf.id));
  }, [name, positions, careerId, baseFormation, editing, onSaved]);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)", paddingTop: "max(16px, env(safe-area-inset-top))" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl overflow-hidden flex flex-col"
        style={{ background: "#0e0e1a", border: "1px solid rgba(255,255,255,0.1)", maxHeight: "92vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-white font-black text-base leading-tight">{t.title}</h3>
            <p className="text-white/40 text-xs mt-0.5">{t.sub}</p>
          </div>
          <button
            onClick={onClose}
            className="text-white/40 hover:text-white/80 transition-colors flex-shrink-0 -mt-1"
            aria-label={t.cancel}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Pitch */}
        <div className="px-4 overflow-y-auto">
          <div className="rounded-2xl overflow-hidden" style={{ background: "#0d2218", touchAction: "none" }}>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              width="100%"
              preserveAspectRatio="none"
              style={{ display: "block", aspectRatio: `${W} / ${H}`, touchAction: "none" }}
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="cfeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#143520" />
                  <stop offset="50%" stopColor="#1a4228" />
                  <stop offset="100%" stopColor="#143520" />
                </linearGradient>
              </defs>
              <rect width={W} height={H} fill="url(#cfeGrad)" />
              <g fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={1.2} strokeLinecap="round">
                <rect x={12} y={12} width={W - 24} height={H - 24} />
                <line x1={12} y1={H / 2} x2={W - 12} y2={H / 2} />
                <circle cx={W / 2} cy={H / 2} r={42} />
                <rect x={82} y={12} width={W - 164} height={72} />
                <rect x={82} y={H - 84} width={W - 164} height={72} />
              </g>

              {positions.map((pos, i) => {
                const [x, y] = pos;
                const player = slotPlayers[i];
                const sector = sectorForSlot(i, groups.def, groups.mid);
                const colors = POS_COLOR[sector];
                const label = player
                  ? (player.number != null ? String(player.number) : initials(player.name))
                  : String(i + 1);
                const isDragging = draggingIndex === i;
                return (
                  <g
                    key={i}
                    style={{ cursor: "grab", touchAction: "none" }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setDraggingIndex(i);
                    }}
                  >
                    <circle cx={x} cy={y} r={R + 5} fill={colors.fill} opacity={isDragging ? 0.4 : 0.18} />
                    <circle
                      cx={x} cy={y} r={R}
                      fill={colors.fill}
                      stroke={isDragging ? "white" : colors.stroke}
                      strokeWidth={isDragging ? 2.5 : 1.5}
                    />
                    <text
                      x={x} y={y + 1} textAnchor="middle" dominantBaseline="middle"
                      fill={colors.text}
                      fontSize={label.length > 2 ? 9 : 11}
                      fontWeight="800" fontFamily="Inter, sans-serif"
                      style={{ pointerEvents: "none" }}
                    >
                      {label}
                    </text>
                    <text
                      x={x} y={y + R + 10} textAnchor="middle" dominantBaseline="middle"
                      fill="white" opacity={0.85}
                      fontSize={8} fontWeight="500" fontFamily="Inter, sans-serif"
                      style={{ pointerEvents: "none" }}
                    >
                      {player ? (lastName(player.name).length > 11 ? lastName(player.name).slice(0, 10) + "." : lastName(player.name)) : ""}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="text-white/30 text-[11px] text-center mt-2">{t.hint}</p>
        </div>

        {/* Name + actions */}
        <div className="px-4 pt-3 pb-4 space-y-3">
          <div>
            <label className="text-white/45 text-[11px] font-semibold uppercase tracking-wider">{t.name}</label>
            <input
              value={name}
              onChange={(e) => { setName(e.target.value); if (error) setError(false); }}
              placeholder={t.namePlaceholder}
              maxLength={28}
              className="w-full mt-1 px-3 py-2 rounded-xl text-white text-sm focus:outline-none"
              style={{
                background: "rgba(255,255,255,0.05)",
                border: `1px solid ${error ? "rgba(239,68,68,0.6)" : "rgba(255,255,255,0.1)"}`,
              }}
            />
            {error && <p className="text-red-300 text-[11px] mt-1">{t.nameRequired}</p>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReset}
              className="px-3 py-2 rounded-xl text-xs font-semibold transition-colors"
              style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.55)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              {t.reset}
            </button>
            <button
              onClick={onClose}
              className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold transition-colors"
              style={{ background: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.6)", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              {t.cancel}
            </button>
            <button
              onClick={handleSave}
              className="flex-1 px-3 py-2 rounded-xl text-xs font-bold transition-colors"
              style={{ background: "rgba(var(--club-primary-rgb),0.9)", color: "#06120c", border: "1px solid rgba(var(--club-primary-rgb),0.5)" }}
            >
              {t.save}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
