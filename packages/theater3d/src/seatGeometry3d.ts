import { BoxGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let cached: BufferGeometry | null = null;

/**
 * One low-poly cinema seat (~0.5 m wide, ~1 m deep), facing -Z (toward the screen).
 * Built from boxes and merged into a single geometry so all seats draw in one call.
 */
export function getSeatGeometry(): BufferGeometry {
  if (cached) return cached;
  const part = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  };
  cached = mergeGeometries([
    part(0.46, 0.12, 0.5, 0, 0.42, -0.05), // cushion
    part(0.46, 0.55, 0.1, 0, 0.7, 0.24), // backrest
    part(0.06, 0.2, 0.46, -0.25, 0.54, -0.03), // left arm
    part(0.06, 0.2, 0.46, 0.25, 0.54, -0.03), // right arm
    part(0.4, 0.38, 0.3, 0, 0.19, 0.05), // pedestal
  ])!;
  cached.computeBoundingSphere();
  return cached;
}

/** Height/depth scale per seat type relative to the base model; width comes from the seat's grid span. */
export const SEAT_SCALE = {
  standard: { h: 1, d: 1 },
  premium: { h: 1.04, d: 1.05 },
  recliner: { h: 1.08, d: 1.35 },
  couple: { h: 1, d: 1.1 },
  /** Wheelchair bays are open floor space, drawn as a flat pad rather than a chair. */
  wheelchair: { h: 0.1, d: 1.6 },
  companion: { h: 1, d: 1 },
} as const;
