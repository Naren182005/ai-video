import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SeatType } from '@cinekart/seat-geometry';

/** A rounded box at (x, y, z), optionally tipped back by rx radians. All dimensions are metres. */
function rb(w: number, h: number, d: number, x: number, y: number, z: number, r = 0.04, rx = 0): BufferGeometry {
  const radius = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const g = new RoundedBoxGeometry(w, h, d, 2, radius);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

export interface SeatParts {
  /** Upholstery: takes the tier / state colour. */
  body: BufferGeometry;
  /** Frame, arms, base: a fixed dark finish. */
  frame: BufferGeometry;
}

const merge = (list: BufferGeometry[]): BufferGeometry => {
  const g = mergeGeometries(list, false);
  if (!g) throw new Error('seat geometry could not be merged');
  g.computeBoundingSphere();
  return g;
};

/** Seats face -Z (toward the screen). Widths stay inside one 0.56 m grid cell per column. */
function build(type: SeatType): SeatParts {
  switch (type) {
    case 'premium':
      return {
        body: merge([
          rb(0.43, 0.14, 0.5, 0, 0.45, -0.04, 0.05),
          rb(0.43, 0.62, 0.12, 0, 0.8, 0.21, 0.06, -0.14),
          rb(0.3, 0.16, 0.1, 0, 1.16, 0.27, 0.05, -0.2),
        ]),
        frame: merge([
          rb(0.06, 0.07, 0.46, -0.245, 0.63, -0.02, 0.03),
          rb(0.06, 0.07, 0.46, 0.245, 0.63, -0.02, 0.03),
          rb(0.045, 0.3, 0.1, -0.245, 0.47, 0.1, 0.02),
          rb(0.045, 0.3, 0.1, 0.245, 0.47, 0.1, 0.02),
          rb(0.12, 0.34, 0.14, 0, 0.17, 0.1, 0.03),
          rb(0.36, 0.025, 0.36, 0, 0.0125, 0.1, 0.01),
        ]),
      };
    case 'recliner':
      return {
        body: merge([
          rb(0.38, 0.17, 0.56, 0, 0.47, -0.05, 0.07),
          rb(0.38, 0.72, 0.16, 0, 0.86, 0.26, 0.08, -0.28),
          rb(0.28, 0.2, 0.12, 0, 1.27, 0.38, 0.06, -0.34),
          rb(0.34, 0.08, 0.4, 0, 0.3, -0.58, 0.04, 0.22),
        ]),
        frame: merge([
          rb(0.08, 0.5, 0.95, -0.235, 0.3, -0.05, 0.03),
          rb(0.08, 0.5, 0.95, 0.235, 0.3, -0.05, 0.03),
          rb(0.06, 0.02, 0.06, -0.235, 0.56, -0.28, 0.01),
          rb(0.06, 0.02, 0.06, 0.235, 0.56, -0.28, 0.01),
          rb(0.4, 0.08, 0.9, 0, 0.04, -0.05, 0.02),
        ]),
      };
    case 'couple':
      return {
        body: merge([
          rb(0.46, 0.14, 0.5, -0.27, 0.45, -0.04, 0.05),
          rb(0.46, 0.14, 0.5, 0.27, 0.45, -0.04, 0.05),
          rb(0.46, 0.58, 0.12, -0.27, 0.78, 0.22, 0.06, -0.13),
          rb(0.46, 0.58, 0.12, 0.27, 0.78, 0.22, 0.06, -0.13),
        ]),
        frame: merge([
          rb(0.06, 0.07, 0.46, -0.545, 0.62, -0.02, 0.03),
          rb(0.06, 0.07, 0.46, 0.545, 0.62, -0.02, 0.03),
          rb(0.08, 0.1, 0.46, 0, 0.62, -0.02, 0.035),
          rb(0.05, 0.28, 0.1, -0.545, 0.46, 0.1, 0.02),
          rb(0.05, 0.28, 0.1, 0.545, 0.46, 0.1, 0.02),
          rb(0.14, 0.34, 0.14, -0.27, 0.17, 0.1, 0.03),
          rb(0.14, 0.34, 0.14, 0.27, 0.17, 0.1, 0.03),
          rb(0.9, 0.025, 0.36, 0, 0.0125, 0.1, 0.01),
        ]),
      };
    case 'wheelchair':
      // An open bay: a flat glowing pad with a rear stop bar.
      return {
        body: merge([rb(0.5, 0.02, 0.95, 0, 0.011, -0.15, 0.01)]),
        frame: merge([rb(0.5, 0.05, 0.04, 0, 0.03, 0.3, 0.015), rb(0.04, 0.05, 0.6, -0.27, 0.03, 0, 0.015), rb(0.04, 0.05, 0.6, 0.27, 0.03, 0, 0.015)]),
      };
    default: // standard, companion
      return {
        body: merge([rb(0.42, 0.12, 0.46, 0, 0.43, -0.03, 0.05), rb(0.42, 0.56, 0.11, 0, 0.76, 0.2, 0.06, -0.12)]),
        frame: merge([
          rb(0.055, 0.06, 0.4, -0.24, 0.61, -0.02, 0.025),
          rb(0.055, 0.06, 0.4, 0.24, 0.61, -0.02, 0.025),
          rb(0.04, 0.28, 0.09, -0.24, 0.47, 0.08, 0.02),
          rb(0.04, 0.28, 0.09, 0.24, 0.47, 0.08, 0.02),
          rb(0.12, 0.34, 0.14, 0, 0.17, 0.1, 0.03),
          rb(0.34, 0.025, 0.34, 0, 0.0125, 0.1, 0.01),
        ]),
      };
  }
}

const cache = new Map<SeatType, SeatParts>();
export function getSeatParts(type: SeatType): SeatParts {
  let p = cache.get(type);
  if (!p) cache.set(type, (p = build(type)));
  return p;
}
