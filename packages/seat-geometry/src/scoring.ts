import type { PlacedScreen, SeatScoreBreakdown, Vec3 } from './types';

const DEG = 180 / Math.PI;

/** Viewing guidance (THX/SMPTE-informed): ~36–40° horizontal FOV is ideal for cinema. */
export const VIEWING_TARGETS = {
  fovIdealMinDeg: 33,
  fovIdealMaxDeg: 45,
  /** Comfortable elevation band for the eye-to-screen-centre angle. */
  verticalIdealMinDeg: -5,
  verticalIdealMaxDeg: 12,
  /** Beyond this off-axis angle the image noticeably distorts (keystone effect). */
  offAxisComfortDeg: 6,
  /** Acoustic sweet spot: about two-thirds of the way back. */
  acousticSweetSpot: 0.66,
} as const;

export const SCORE_WEIGHTS = { fov: 0.35, vertical: 0.25, offAxis: 0.25, acoustic: 0.15 } as const;

/** 1 inside [lo, hi], gaussian falloff outside with the given softness (same units). */
function band(value: number, lo: number, hi: number, softness: number): number {
  if (value >= lo && value <= hi) return 1;
  const d = value < lo ? lo - value : value - hi;
  return Math.exp(-(d * d) / (2 * softness * softness));
}

export function scoreSeat(
  eye: Vec3,
  screen: PlacedScreen,
  seatingDepth: { front: number; back: number },
): { score: number; breakdown: SeatScoreBreakdown } {
  const half = screen.widthM / 2;
  const { center } = screen;

  // Horizontal FOV from the seat's perpendicular depth, so lateral position never improves it.
  // Off-axis seats see a foreshortened screen; that distortion is penalised by offAxis instead.
  const depth = Math.max(eye.z - center.z, 1e-6);
  const horizontalFovDeg = 2 * Math.atan(half / depth) * DEG;
  const horizontalDist = Math.hypot(eye.x - center.x, depth);
  const verticalAngleDeg = Math.atan2(center.y - eye.y, horizontalDist) * DEG;
  const offAxisDeg = Math.abs(Math.atan2(eye.x - center.x, eye.z - center.z)) * DEG;

  const span = Math.max(seatingDepth.back - seatingDepth.front, 1e-6);
  const depthRatio = Math.min(1, Math.max(0, (eye.z - seatingDepth.front) / span));

  const t = VIEWING_TARGETS;
  const components = {
    fov: band(horizontalFovDeg, t.fovIdealMinDeg, t.fovIdealMaxDeg, 12),
    vertical: band(verticalAngleDeg, t.verticalIdealMinDeg, t.verticalIdealMaxDeg, 8),
    offAxis: band(offAxisDeg, 0, t.offAxisComfortDeg, 14),
    acoustic: band(depthRatio, t.acousticSweetSpot - 0.12, t.acousticSweetSpot + 0.12, 0.25),
  };

  const w = SCORE_WEIGHTS;
  const raw =
    components.fov * w.fov +
    components.vertical * w.vertical +
    components.offAxis * w.offAxis +
    components.acoustic * w.acoustic;

  return {
    score: Math.round(raw * 1000) / 10,
    breakdown: { horizontalFovDeg, verticalAngleDeg, offAxisDeg, depthRatio, components },
  };
}

/** Human-readable label for a 0..100 score, used in tooltips and the heatmap legend. */
export function scoreLabel(score: number): 'Excellent' | 'Great' | 'Good' | 'Fair' | 'Limited' {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Great';
  if (score >= 55) return 'Good';
  if (score >= 40) return 'Fair';
  return 'Limited';
}
