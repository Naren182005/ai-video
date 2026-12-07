import type { SeatType } from '@cinekart/seat-geometry';

/** One colour per seat tier. Plain data (no three.js) so the page UI can share it with the 3D scene. */
export const TIER_COLORS: Record<SeatType, string> = {
  standard: '#ff6a4d',
  premium: '#a78bfa',
  recliner: '#fbbf24',
  couple: '#f472b6',
  wheelchair: '#38bdf8',
  companion: '#38bdf8',
};

export const SELECTED_COLOR = '#34d399';
