'use client';

import { motion } from 'motion/react';
import { useMemo, useSyncExternalStore } from 'react';
import type { ViewerStore } from '@cinekart/theater3d';
import type { Hall, PlacedSeat, SeatType } from '@cinekart/seat-geometry';
import { TIER_COLORS } from '@cinekart/theater3d/tiers';

export const TIER_LABEL: Record<SeatType, string> = {
  standard: 'Standard',
  premium: 'Premium',
  recliner: 'Recliner',
  couple: 'Couple sofa',
  wheelchair: 'Wheelchair bay',
  companion: 'Companion',
};

export const tierColor = (t: SeatType): string => TIER_COLORS[t];

/** Quality word and colour for a 0..100 view score. */
export function scoreTone(score: number): { word: string; color: string } {
  if (score >= 85) return { word: 'Prime view', color: '#34d399' };
  if (score >= 70) return { word: 'Great view', color: '#a3e635' };
  if (score >= 50) return { word: 'Good view', color: '#fbbf24' };
  return { word: 'Fair view', color: '#fb923c' };
}

/** Circular gauge for the seat's view score. */
export function ScoreRing({ score, size = 64 }: { score: number; size?: number }) {
  const { color } = scoreTone(score);
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`View score ${Math.round(score)} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="4" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - score / 100), stroke: color }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-lg font-bold tabular-nums">{Math.round(score)}</span>
    </div>
  );
}

/** A thin labelled bar used for the view breakdown. */
export function Meter({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div>
      <div className="mono flex justify-between text-[10px] uppercase tracking-[0.1em] text-white/55"><span>{label}</span><span className="text-white/80">{hint}</span></div>
      <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-white/10"><motion.div className="keep-white h-full rounded-full bg-white" initial={false} animate={{ width: `${Math.round(value * 100)}%` }} transition={{ type: 'spring', stiffness: 140, damping: 22 }} /></div>
    </div>
  );
}

/**
 * Top-down plan of the hall. The seat you are sitting in shows its line of sight to both edges of the screen,
 * which makes angle and distance obvious at a glance. Click any free seat to move there.
 */
export function MiniMap({ hall, current, selected, unavailable, onPick, viewer }: {
  hall: Hall;
  current: PlacedSeat | null;
  selected: ReadonlySet<string>;
  unavailable: Readonly<Record<string, string>>;
  onPick: (seat: PlacedSeat) => void;
  /** When walking around: shows where you stand and which way you face. */
  viewer?: ViewerStore;
}) {
  const { min, max } = hall.bounds;
  const pad = viewer ? 0.3 : 0.6;
  const trim = viewer ? 0 : 1;
  const x0 = min.x + trim - pad;
  const w = max.x - min.x - trim * 2 + pad * 2;
  const z0 = -1.1;
  const h = max.z - trim + (viewer ? 0.3 : 0) - z0;
  const sw = hall.screen.widthM;
  const fov = useMemo(() => {
    if (!current) return null;
    const { x, z } = current.eye;
    return `M ${x} ${z} L ${-sw / 2} 0 L ${sw / 2} 0 Z`;
  }, [current, sw]);
  return (
    <svg viewBox={`${x0} ${z0} ${w} ${h}`} className="block h-full w-full" role="group" aria-label="Hall plan">
      <rect x={-sw / 2} y={-0.55} width={sw} height={0.28} rx={0.14} fill="rgba(255,255,255,0.85)" />
      {fov && <path d={fov} fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.35)" strokeWidth="0.04" strokeDasharray="0.2 0.14" />}
      {hall.seats.map((s) => {
        const taken = !!unavailable[s.id];
        const isCurrent = current?.id === s.id;
        const isSel = selected.has(s.id);
        const wd = s.span * 0.46;
        const fill = isSel ? '#34d399' : taken ? 'rgba(255,255,255,0.1)' : tierColor(s.type);
        return (
          <rect
            key={s.id}
            x={s.position.x - wd / 2}
            y={s.position.z - 0.28}
            width={wd}
            height={0.44}
            rx={0.1}
            fill={fill}
            opacity={taken && !isSel ? 1 : isCurrent ? 1 : 0.78}
            stroke={isCurrent ? '#fff' : 'none'}
            strokeWidth="0.12"
            style={{ cursor: taken ? 'not-allowed' : 'pointer' }}
            onClick={() => !taken && onPick(s)}
          >
            <title>{`Row ${s.rowLabel}, seat ${s.number}`}</title>
          </rect>
        );
      })}
      {current && <circle cx={current.eye.x} cy={current.eye.z} r={0.2} fill="#fff"><animate attributeName="r" values="0.18;0.34;0.18" dur="1.8s" repeatCount="indefinite" /></circle>}
      {viewer && !current && <YouAreHere store={viewer} />}
      {viewer && <rect x={min.x} y={z0 + 0.3} width={max.x - min.x} height={max.z - z0 - 0.3} rx={0.3} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.06" />}
    </svg>
  );
}

/** The walking camera on the plan: a dot with a soft cone toward where you are looking. */
function YouAreHere({ store }: { store: ViewerStore }) {
  const pose = useSyncExternalStore(store.subscribe, store.get, () => null);
  if (!pose) return null;
  const { x, z, yaw } = pose;
  const reach = 4.2;
  const half = 0.5;
  const a = { x: x - Math.sin(yaw - half) * reach, z: z - Math.cos(yaw - half) * reach };
  const b = { x: x - Math.sin(yaw + half) * reach, z: z - Math.cos(yaw + half) * reach };
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="you-cone" gradientUnits="userSpaceOnUse" cx={x} cy={z} r={reach}><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <path d={`M ${x} ${z} L ${a.x} ${a.z} A ${reach} ${reach} 0 0 1 ${b.x} ${b.z} Z`} fill="url(#you-cone)" />
      <circle cx={x} cy={z} r={0.42} fill="#e2503a" stroke="#fff" strokeWidth="0.14" />
    </g>
  );
}
