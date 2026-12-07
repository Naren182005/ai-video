import { Color } from 'three';
import type { SeatType } from '@cinekart/seat-geometry';
import type { SeatVisualState } from './types';

import { TIER_COLORS } from './tiers';
export { TIER_COLORS };

export const STATE_COLORS = {
  selected: '#34d399',
  held: '#a67c2e',
  sold: '#4a4d59',
  blocked: '#3a3c46',
} as const;

/** Tints for models that keep their own textures: white leaves them untouched. */
const NATURAL = { selected: '#7ef0c0', held: '#b98a46', sold: '#3a3b40', blocked: '#2b2c30' } as const;

const tmp = new Color();
const WHITE = new Color('#ffffff');

export function seatColor(opts: {
  type: SeatType;
  /** Model seats keep their own texture colours instead of a per-category tint. */
  natural?: boolean;
  state: SeatVisualState;
  selected: boolean;
  hovered: boolean;
  /** 0..100 when the heatmap overlay is on. */
  heatScore: number | null;
  /** Fade this seat back (another tier is being highlighted). */
  dim?: boolean;
}): Color {
  const { type, natural, state, selected, hovered, heatScore, dim } = opts;
  const palette = natural ? NATURAL : STATE_COLORS;
  if (selected) return tmp.set(palette.selected);
  if (state !== 'available') return tmp.set(palette[state]);
  if (heatScore !== null) return heat(heatScore);
  if (natural) return hovered ? tmp.setRGB(1.35, 1.3, 1.2) : tmp.setRGB(1, 1, 1);
  tmp.set(TIER_COLORS[type]);
  if (dim) return tmp.multiplyScalar(0.3);
  // Hover / preview: lifted toward white so the seats a click would book read clearly even from the top view.
  return hovered ? tmp.lerp(WHITE, 0.55) : tmp;
}

/** Red, amber, green view-quality ramp. */
export function heat(score: number): Color {
  const t = Math.min(1, Math.max(0, score / 100));
  return tmp.setHSL(0.02 + t * 0.34, 0.8, 0.5);
}

export const SEAT_LEGEND: { label: string; color: string }[] = [
  { label: 'Available', color: TIER_COLORS.standard },
  { label: 'Selected', color: STATE_COLORS.selected },
  { label: 'Held', color: STATE_COLORS.held },
  { label: 'Sold', color: STATE_COLORS.sold },
];
