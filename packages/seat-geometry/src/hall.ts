import { scoreSeat } from './scoring';
import {
  SEAT_TYPE_SPECS,
  type Hall,
  type PlacedScreen,
  type PlacedSeat,
  type TheaterLayout,
  type Vec3,
} from './types';

const SIDE_MARGIN_M = 1.5;
const BACK_MARGIN_M = 2;

/** Converts a 2D editor layout into a 3D hall with every seat placed, oriented and scored. */
export function buildHall(layout: TheaterLayout): Hall {
  validateLayout(layout);

  const { screen: s } = layout;
  const heightM = s.widthM / s.aspect;
  const screen: PlacedScreen = {
    center: { x: 0, y: s.bottomM + heightM / 2, z: 0 },
    widthM: s.widthM,
    heightM,
    ...(s.curveRadiusM ? { curveRadiusM: s.curveRadiusM } : {}),
  };

  // Columns are centred across the whole layout so aisles stay aligned row to row.
  let minCol = Infinity;
  let maxCol = -Infinity;
  for (const row of layout.rows) {
    for (const seat of row.seats) {
      minCol = Math.min(minCol, seat.col);
      maxCol = Math.max(maxCol, seat.col + SEAT_TYPE_SPECS[seat.type].span);
    }
  }
  const centerCol = (minCol + maxCol) / 2;

  const flatRows = layout.flatRows ?? 0;
  const firstRowZ = layout.firstRowDistanceM;
  const curveR = layout.rowCurveRadiusM;

  const rowFloors: Hall['rowFloors'] = [];
  const unscored: Omit<PlacedSeat, 'score' | 'breakdown'>[] = [];
  let zCursor = firstRowZ;

  layout.rows.forEach((row, rowIndex) => {
    zCursor += row.gapBeforeM ?? 0;
    const depth = Math.max(...row.seats.map((seat) => SEAT_TYPE_SPECS[seat.type].depthM));
    // Rows [0, flatRows) sit on the flat front floor; each later row steps up by rakeStepM.
    const floorY = Math.max(0, rowIndex - Math.max(flatRows, 1) + 1) * layout.rakeStepM;
    const zFront = zCursor;
    const zBack = zCursor + depth;
    // Seat base sits slightly behind the row's front edge (about 45% of row depth).
    const seatZ = zFront + depth * 0.45;
    rowFloors.push({ label: row.label, y: floorY, zFront, zBack });

    for (const seat of row.seats) {
      const spec = SEAT_TYPE_SPECS[seat.type];
      const lateral = (seat.col + spec.span / 2 - centerCol) * layout.gridUnitM;

      let x = lateral;
      let z = seatZ;
      let rotationY = 0;
      if (curveR && curveR > 0) {
        // Concentric arcs centred in front of the screen; arc length preserves seat spacing.
        const centreZ = firstRowZ - curveR;
        const radius = seatZ - centreZ;
        const theta = lateral / radius;
        x = radius * Math.sin(theta);
        z = centreZ + radius * Math.cos(theta);
        rotationY = -theta;
      } else {
        // Straight rows: angle each seat slightly toward the screen centre.
        rotationY = -Math.atan2(x, z) * 0.35;
      }

      const position: Vec3 = { x, y: floorY, z };
      unscored.push({
        id: seat.id,
        number: seat.number,
        rowIndex,
        rowLabel: row.label,
        type: seat.type,
        col: seat.col,
        span: spec.span,
        position,
        rotationY,
        eye: { x, y: floorY + spec.eyeHeightM, z: z - 0.1 },
      });
    }

    zCursor = zBack;
  });

  const seatingDepth = { front: firstRowZ, back: zCursor };
  const seats: PlacedSeat[] = unscored.map((seat) => {
    const { score, breakdown } = scoreSeat(seat.eye, screen, seatingDepth);
    return { ...seat, score, breakdown };
  });

  const xs = seats.map((seat) => seat.position.x);
  const topY = Math.max(screen.center.y + heightM / 2, ...rowFloors.map((r) => r.y + 3));
  return {
    version: layout.version,
    seats,
    screen,
    rowFloors,
    bounds: {
      min: { x: Math.min(-s.widthM / 2, ...xs) - SIDE_MARGIN_M, y: 0, z: 0 },
      max: { x: Math.max(s.widthM / 2, ...xs) + SIDE_MARGIN_M, y: topY + 1.5, z: zCursor + BACK_MARGIN_M },
    },
  };
}

export class LayoutValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid theater layout: ${issues.join('; ')}`);
    this.name = 'LayoutValidationError';
  }
}

/** Throws LayoutValidationError when the layout cannot be built into a usable hall. */
export function validateLayout(layout: TheaterLayout): void {
  const issues: string[] = [];
  if (layout.gridUnitM <= 0) issues.push('gridUnitM must be positive');
  if (layout.firstRowDistanceM <= 0) issues.push('firstRowDistanceM must be positive');
  if (layout.rakeStepM < 0) issues.push('rakeStepM cannot be negative');
  if (layout.screen.widthM <= 0 || layout.screen.aspect <= 0) issues.push('screen size must be positive');
  if (layout.rows.length === 0) issues.push('layout has no rows');

  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const row of layout.rows) {
    if (labels.has(row.label)) issues.push(`duplicate row label ${row.label}`);
    labels.add(row.label);
    if (row.seats.length === 0) issues.push(`row ${row.label} has no seats`);

    const occupied: [number, number, string][] = [];
    for (const seat of row.seats) {
      if (ids.has(seat.id)) issues.push(`duplicate seat id ${seat.id}`);
      ids.add(seat.id);
      const span = SEAT_TYPE_SPECS[seat.type]?.span;
      if (span === undefined) {
        issues.push(`seat ${seat.id} has unknown type ${String(seat.type)}`);
        continue;
      }
      for (const [start, end, other] of occupied) {
        if (seat.col < end && seat.col + span > start) issues.push(`seats ${other} and ${seat.id} overlap`);
      }
      occupied.push([seat.col, seat.col + span, seat.id]);
    }
  }
  if (issues.length) throw new LayoutValidationError(issues);
}
