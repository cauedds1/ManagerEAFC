import { useState, useEffect, memo, useCallback, useMemo, useId } from "react";
import { SquadPlayer, PositionPtBr, FormationGroup, FORMATION_GROUP } from "@/lib/squadCache";
import { FormationKey, getFormationPositions, DEFAULT_FORMATION, getFormationGroups } from "@/lib/formations";
import { useLang } from "@/hooks/useLang";
import { POSITION_DISPLAY } from "@/lib/i18n";
import { ratingTier } from "@/lib/ratingScale";

interface PitchPlayerData {
  id: number;
  name: string;
  positionPtBr: PositionPtBr;
  number?: number;
  photo?: string;
  rating?: number;
  /** A small tag over the circle, e.g. the PES position and overall ("CA 77"). */
  badge?: { text: string; color: string };
  captain?: boolean;
  /** The name under the circle, when the surname alone would not do. */
  label?: string;
  /** No picture: draw a person's outline (as a chat app does) instead of the number. */
  silhouette?: boolean;
}

function ratingFill(r: number): string {
  r = ratingTier(r);
  if (r > 8.5) return "#60a5fa";
  if (r >= 7.6) return "#34d399";
  if (r >= 6.5) return "#fbbf24";
  return "#f87171";
}
function ratingText(r: number): string {
  r = ratingTier(r);
  if (r > 8.5) return "#001c40";
  if (r >= 7.6) return "#002216";
  if (r >= 6.5) return "#1c1000";
  return "#1c0000";
}

const POS_COLOR: Record<PositionPtBr, { fill: string; stroke: string; text: string }> = {
  GOL: { fill: "#f59e0b", stroke: "#fbbf24", text: "#1c1000" },
  DEF: { fill: "#3b82f6", stroke: "#60a5fa", text: "#e0eeff" },
  MID: { fill: "#10b981", stroke: "#34d399", text: "#003322" },
  ATA: { fill: "#ef4444", stroke: "#f87171", text: "#ffe0e0" },
};

export { DEFAULT_FORMATION };

export const FORMATION_POSITIONS: [number, number][] = getFormationPositions(DEFAULT_FORMATION);

function getInitials(name: string): string {
  const parts = name.trim().split(" ");
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function pickBestEleven(
  players: { id: number; positionPtBr: PositionPtBr }[],
  formation: FormationKey = DEFAULT_FORMATION,
): number[] {
  const { def, mid, ata } = getFormationGroups(formation);
  const slots: (PitchPlayerData | null)[] = Array(11).fill(null);
  const used = new Set<number>();

  const byGroup: Record<FormationGroup, PitchPlayerData[]> = {
    GOL: [], DEF: [], MID: [], ATA: [],
  };
  for (const p of players) {
    const fg = FORMATION_GROUP[p.positionPtBr] ?? "MID";
    byGroup[fg].push(p as PitchPlayerData);
  }

  const gks = byGroup["GOL"].filter((p) => !used.has(p.id));
  if (gks[0]) { slots[0] = gks[0]; used.add(gks[0].id); }

  const defs = byGroup["DEF"].filter((p) => !used.has(p.id));
  for (let i = 0; i < def; i++) {
    const d = defs.find((p) => !used.has(p.id));
    if (d) { slots[1 + i] = d; used.add(d.id); }
  }

  const mids = byGroup["MID"].filter((p) => !used.has(p.id));
  for (let i = 0; i < mid; i++) {
    const m = mids.find((p) => !used.has(p.id));
    if (m) { slots[1 + def + i] = m; used.add(m.id); }
  }

  const atks = byGroup["ATA"].filter((p) => !used.has(p.id));
  for (let i = 0; i < ata; i++) {
    const a = atks.find((p) => !used.has(p.id));
    if (a) { slots[1 + def + mid + i] = a; used.add(a.id); }
  }

  const overflow = players.filter((p) => !used.has(p.id));
  let oi = 0;
  for (let i = 0; i < 11; i++) {
    if (!slots[i] && oi < overflow.length) {
      slots[i] = overflow[oi++] as PitchPlayerData;
    }
  }

  return slots.filter((s): s is PitchPlayerData => s !== null).map((s) => s.id);
}

export function pickBestElevenIds(players: { id: number; positionPtBr: PositionPtBr }[]): Set<number> {
  return new Set(pickBestEleven(players));
}

const PlayerCircle = memo(function PlayerCircle({
  x, y, player, onClick, highlighted, highlightColor, pulse, dimmed, injured, injuryTooltip, isCria, criaTooltip,
}: {
  x: number;
  y: number;
  player: PitchPlayerData;
  onClick?: (player: PitchPlayerData) => void;
  highlighted?: boolean;
  highlightColor?: string;
  pulse?: boolean;
  dimmed?: boolean;
  injured?: boolean;
  injuryTooltip?: string;
  isCria?: boolean;
  criaTooltip?: string;
}) {
  const [lang] = useLang();
  const badgeW = player.badge ? player.badge.text.length * 4.6 + 6 : 0;
  const rating = player.rating ?? 0;
  const [photoErr, setPhotoErr] = useState(false);
  useEffect(() => {
    setPhotoErr(false);
  }, [player.photo]);
  const colors = POS_COLOR[player.positionPtBr] ?? POS_COLOR.MID;
  const radius = 20;
  // Unique per drawing, not per player: the same player on two pitches of one
  // page (the match's own and the PES line-ups) shared an id, and the second
  // picture was clipped by the first one's circle — drawn as a white disc.
  const clipUid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clipId = `clip-p-${player.id}-${clipUid}`;
  const label = player.number != null ? String(player.number) : getInitials(player.name);
  const showPhoto = Boolean(player.photo) && !photoErr;

  const displayName = player.label ?? (() => {
    const parts = player.name.trim().split(" ");
    return parts.length > 1 ? parts[parts.length - 1] : player.name;
  })();

  return (
    <g
      onClick={onClick ? () => onClick(player) : undefined}
      style={{
        cursor: onClick ? "pointer" : "default",
        opacity: dimmed ? 0.38 : injured ? 0.55 : 1,
        filter: dimmed ? "grayscale(0.6)" : injured ? "grayscale(0.4)" : undefined,
      }}
    >
      {injuryTooltip && <title>{injuryTooltip}</title>}
      <defs>
        <clipPath id={clipId}>
          <circle cx={x} cy={y} r={radius - 1} />
        </clipPath>
      </defs>

      {highlighted && (
        <circle cx={x} cy={y} r={radius + 9} fill="none" stroke={highlightColor ?? colors.stroke} strokeWidth={highlightColor ? 2.5 : 2} strokeDasharray="5 3" opacity={0.95}>
          {pulse && <animate attributeName="opacity" values="0.95;0.25;0.95" dur="1.5s" repeatCount="indefinite" />}
          {pulse && <animate attributeName="r" values={`${radius + 7};${radius + 12};${radius + 7}`} dur="1.5s" repeatCount="indefinite" />}
        </circle>
      )}

      <circle cx={x} cy={y} r={radius + 4} fill={highlighted && highlightColor ? highlightColor : colors.fill} opacity={highlighted ? 0.35 : 0.2} />
      <circle cx={x} cy={y} r={radius} fill={showPhoto ? "white" : player.silhouette ? "#cfd8dc" : colors.fill} stroke={highlighted ? (highlightColor ?? "white") : colors.stroke} strokeWidth={highlighted ? 2.5 : 1.5} />

      {showPhoto ? (
        <>
          <foreignObject
            x={x - radius}
            y={y - radius}
            width={radius * 2}
            height={radius * 2}
            clipPath={`url(#${clipId})`}
          >
            <img
              src={player.photo}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              onError={() => setPhotoErr(true)}
            />
          </foreignObject>
          <circle cx={x} cy={y} r={radius} fill="none" stroke={highlighted ? "white" : colors.stroke} strokeWidth={highlighted ? 2.5 : 1.5} />
          <rect
            x={x - 11} y={y + radius - 9} width={22} height={11} rx={4}
            fill={rating > 0 ? ratingFill(rating) : colors.fill}
            stroke={rating > 0 ? ratingFill(rating) : colors.stroke}
            strokeWidth={0.8} opacity={0.95}
          />
          <text x={x} y={y + radius - 2} textAnchor="middle" dominantBaseline="middle"
            fill={rating > 0 ? ratingText(rating) : colors.text}
            fontSize={7} fontWeight="900" fontFamily="Inter, sans-serif">
            {rating > 0 ? rating.toFixed(1) : (POSITION_DISPLAY[lang][player.positionPtBr] ?? player.positionPtBr)}
          </text>
        </>
      ) : (
        <>
          {player.silhouette ? (
            <g clipPath={`url(#${clipId})`} style={{ pointerEvents: "none" }}>
              <circle cx={x} cy={y - radius * 0.2} r={radius * 0.36} fill="white" />
              <ellipse cx={x} cy={y + radius * 0.82} rx={radius * 0.66} ry={radius * 0.56} fill="white" />
            </g>
          ) : (
            <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="middle" fill={colors.text} fontSize={label.length > 2 ? 9 : 11} fontWeight="800" fontFamily="Inter, sans-serif">
              {label}
            </text>
          )}
          {rating > 0 && (
            <>
              <rect x={x - 11} y={y + radius - 9} width={22} height={11} rx={4} fill={ratingFill(rating)} opacity={0.95} />
              <text x={x} y={y + radius - 2} textAnchor="middle" dominantBaseline="middle" fill={ratingText(rating)} fontSize={7} fontWeight="900" fontFamily="Inter, sans-serif">
                {rating.toFixed(1)}
              </text>
            </>
          )}
        </>
      )}

      <text x={x} y={y + radius + 11} textAnchor="middle" dominantBaseline="middle" fill="white" opacity={0.85} fontSize={8} fontWeight="500" fontFamily="Inter, sans-serif">
        {displayName.length > 11 ? displayName.slice(0, 10) + "." : displayName}
      </text>
      {player.badge && (
        <g style={{ pointerEvents: "none" }}>
          <rect x={x - badgeW / 2} y={y - radius - 12} width={badgeW} height={10} rx={2.5} fill="rgba(0,0,0,0.72)" />
          <text x={x} y={y - radius - 6.6} textAnchor="middle" dominantBaseline="middle" fill={player.badge.color} fontSize={7.5} fontWeight="900" fontFamily="Inter, sans-serif">
            {player.badge.text}
          </text>
        </g>
      )}
      {player.captain && (
        <g style={{ pointerEvents: "none" }}>
          <rect x={x + radius - 9} y={y + radius - 9} width={10} height={10} rx={2} fill="white" />
          <text x={x + radius - 4} y={y + radius - 3.6} textAnchor="middle" dominantBaseline="middle" fill="black" fontSize={7.5} fontWeight="900" fontFamily="Inter, sans-serif">C</text>
        </g>
      )}
      {injured && (
        <g style={{ pointerEvents: "none" }}>
          <circle cx={x + radius - 3} cy={y - radius + 3} r={6.5} fill="#ef4444" stroke="white" strokeWidth={1.2} />
          <rect x={x + radius - 4.5} y={y - radius + 1.7} width={3} height={2.6} fill="white" />
          <rect x={x + radius - 4.5} y={y - radius + 1.7} width={3} height={2.6} fill="white" transform={`rotate(90 ${x + radius - 3} ${y - radius + 3})`} />
        </g>
      )}
      {isCria && (
        <g style={{ pointerEvents: "none" }}>
          {criaTooltip && <title>{criaTooltip}</title>}
          <text x={x - radius + 2} y={y - radius + 6} fontSize={10}>🌱</text>
        </g>
      )}
    </g>
  );
});

function PitchSkeleton() {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-3">
      {Array.from({ length: 4 }).map((_, row) => (
        <div key={row} className="flex gap-4">
          {Array.from({ length: row === 0 || row === 3 ? 1 : row === 2 ? 3 : 4 }).map((_, i) => (
            <div key={i} className="w-10 h-10 rounded-full animate-pulse" style={{ background: "rgba(255,255,255,0.1)" }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function EmptySlotCircle({
  x, y, onClick, pending,
}: {
  x: number;
  y: number;
  onClick?: () => void;
  pending?: boolean;
}) {
  const radius = 20;
  return (
    <g onClick={onClick} style={{ cursor: onClick ? "pointer" : "default" }}>
      <circle cx={x} cy={y} r={radius + 6} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={1} strokeDasharray="4 3" />
      {pending && (
        <circle cx={x} cy={y} r={radius + 12} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={1.5} strokeDasharray="5 3" />
      )}
      <circle
        cx={x} cy={y} r={radius}
        fill={pending ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.04)"}
        stroke={pending ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.18)"}
        strokeWidth={pending ? 2 : 1.2}
        strokeDasharray={pending ? undefined : "5 3"}
      />
      <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="middle"
        fill={pending ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.35)"}
        fontSize={pending ? 22 : 20} fontWeight="300" fontFamily="Inter, sans-serif">
        +
      </text>
    </g>
  );
}

interface FootballPitchProps {
  players: SquadPlayer[];
  starterIds?: (number | null)[];
  loading?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onPlayerClick?: (player: SquadPlayer) => void;
  highlightedPlayerId?: number;
  highlightColor?: string;
  pulseHighlight?: boolean;
  formation?: FormationKey;
  ratings?: Record<number, number>;
  dimmedPlayerIds?: Set<number>;
  injuredPlayerIds?: Set<number>;
  injuryTooltips?: Map<number, string>;
  onEmptySlotClick?: (slotIndex: number) => void;
  pendingSlotIndex?: number | null;
  criaIds?: Set<number>;
  criaTooltips?: Map<number, string>;
  /**
   * Where each starter stands, in the pitch's own units (320 × 440), instead
   * of the formation's slots — for a line-up read off the game as it was.
   */
  slotPositions?: [number, number][];
  /** Per player: a tag over the circle and the captain's armband. */
  extras?: Record<number, { badge?: { text: string; color: string }; captain?: boolean; label?: string }>;
  /** Players without a picture get a person's outline instead of their number. */
  silhouettes?: boolean;
}

export const FootballPitch = memo(function FootballPitch({
  players,
  starterIds: externalStarters,
  loading,
  className,
  style,
  onPlayerClick,
  highlightedPlayerId,
  highlightColor,
  pulseHighlight,
  formation = DEFAULT_FORMATION,
  ratings,
  dimmedPlayerIds,
  injuredPlayerIds,
  injuryTooltips,
  onEmptySlotClick,
  pendingSlotIndex,
  criaIds,
  criaTooltips,
  slotPositions,
  extras,
  silhouettes,
}: FootballPitchProps) {
  const positions = useMemo(() => slotPositions ?? getFormationPositions(formation), [formation, slotPositions]);

  const pitchData = useMemo<(PitchPlayerData | null)[]>(() => {
    const orderedIds = externalStarters ?? (players.length > 0 ? pickBestEleven(players) : []);
    const byId = new Map(players.map((p) => [p.id, p]));
    return positions.map((_, i) => {
      const id = orderedIds[i];
      if (id == null || id === 0) return null;
      const p = byId.get(id);
      if (!p) return null;
      return {
        id: p.id,
        name: p.name,
        positionPtBr: p.positionPtBr,
        number: p.number ?? undefined,
        photo: p.photo || undefined,
        rating: ratings?.[p.id] ?? undefined,
        badge: extras?.[p.id]?.badge,
        captain: extras?.[p.id]?.captain,
        label: extras?.[p.id]?.label,
        silhouette: silhouettes || undefined,
      };
    });
  }, [positions, externalStarters, players, ratings, extras, silhouettes]);

  const W = 320;
  const H = 440;

  const handlePlayerClick = useCallback((pitchPlayer: PitchPlayerData) => {
    if (!onPlayerClick) return;
    const original = players.find((p) => p.id === pitchPlayer.id);
    if (original) onPlayerClick(original);
  }, [onPlayerClick, players]);

  return (
    <div className={`relative rounded-2xl overflow-hidden ${className ?? ""}`} style={{ ...style, background: "#0d2218", aspectRatio: `${W} / ${H}` }}>
      {loading ? (
        <div className="flex items-center justify-center h-full">
          <PitchSkeleton />
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          style={{ display: "block" }}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pitchGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#143520" />
              <stop offset="50%" stopColor="#1a4228" />
              <stop offset="100%" stopColor="#143520" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill="url(#pitchGrad)" />

          {Array.from({ length: 8 }).map((_, i) => (
            <rect key={i} x={0} y={i * 55} width={W} height={27.5} fill="rgba(255,255,255,0.015)" />
          ))}

          <g fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={1.2} strokeLinecap="round">
            <rect x={12} y={12} width={W - 24} height={H - 24} />
            <line x1={12} y1={H / 2} x2={W - 12} y2={H / 2} />
            <circle cx={W / 2} cy={H / 2} r={42} />
            <circle cx={W / 2} cy={H / 2} r={2} fill="rgba(255,255,255,0.4)" stroke="none" />
            <rect x={82} y={12} width={W - 164} height={72} />
            <rect x={120} y={12} width={W - 240} height={34} />
            <rect x={133} y={2} width={W - 266} height={14} strokeWidth={2} />
            <rect x={82} y={H - 84} width={W - 164} height={72} />
            <rect x={120} y={H - 46} width={W - 240} height={34} />
            <rect x={133} y={H - 16} width={W - 266} height={14} strokeWidth={2} />
            <path d="M 12 22 A 10 10 0 0 1 22 12" />
            <path d="M 298 22 A 10 10 0 0 0 308 12" />
            <path d="M 12 418 A 10 10 0 0 0 22 428" />
            <path d="M 298 418 A 10 10 0 0 1 308 428" />
          </g>

          {pitchData.map((player, i) => {
            const [x, y] = positions[i];
            if (!player) {
              if (!onEmptySlotClick) return null;
              return (
                <EmptySlotCircle
                  key={`empty-${i}`}
                  x={x}
                  y={y}
                  onClick={() => onEmptySlotClick(i)}
                  pending={pendingSlotIndex === i}
                />
              );
            }
            return (
              <PlayerCircle
                key={`${player.id}-${i}`}
                x={x}
                y={y}
                player={player}
                onClick={handlePlayerClick}
                highlighted={highlightedPlayerId === player.id}
                highlightColor={highlightedPlayerId === player.id ? highlightColor : undefined}
                pulse={highlightedPlayerId === player.id && pulseHighlight}
                dimmed={dimmedPlayerIds?.has(player.id)}
                injured={injuredPlayerIds?.has(player.id)}
                injuryTooltip={injuryTooltips?.get(player.id)}
                isCria={criaIds?.has(player.id)}
                criaTooltip={criaTooltips?.get(player.id)}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
});
