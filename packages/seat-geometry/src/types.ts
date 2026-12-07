/**
 * Coordinate system (metres, right-handed, Y up):
 *  - The screen sits at z = 0 facing +Z; the audience sits at positive z.
 *  - x runs left (-) to right (+) as seen by the audience facing the screen.
 *  - Row index 0 is the row nearest the screen.
 */

export type SeatType = 'standard' | 'premium' | 'recliner' | 'couple' | 'wheelchair' | 'companion';

export interface SeatTypeSpec {
  /** Width in grid columns the seat occupies. */
  span: number;
  /** Front-to-back depth of the row needed for this seat type (m). */
  depthM: number;
  /** Seated eye height above the row floor (m). */
  eyeHeightM: number;
}

export const SEAT_TYPE_SPECS: Record<SeatType, SeatTypeSpec> = {
  standard: { span: 1, depthM: 1.05, eyeHeightM: 1.15 },
  premium: { span: 1, depthM: 1.15, eyeHeightM: 1.15 },
  recliner: { span: 1, depthM: 1.6, eyeHeightM: 1.05 },
  couple: { span: 2, depthM: 1.2, eyeHeightM: 1.12 },
  wheelchair: { span: 1, depthM: 1.4, eyeHeightM: 1.25 },
  companion: { span: 1, depthM: 1.05, eyeHeightM: 1.15 },
};

export interface LayoutSeat {
  /** Stable seat id, unique within the layout (e.g. "A-12"). */
  id: string;
  /** Display number shown to the customer. */
  number: string;
  /** Grid column of the seat's left edge. Columns are aligned across rows so aisles line up. */
  col: number;
  type: SeatType;
}

export interface LayoutRow {
  /** Row label shown to customers, e.g. "A". */
  label: string;
  seats: LayoutSeat[];
  /** Extra walkway space in front of this row (m), e.g. a cross aisle. */
  gapBeforeM?: number;
}

export interface ScreenSpec {
  /** Visible image width (m). */
  widthM: number;
  /** Aspect ratio, e.g. 2.39 (scope) or 1.85 (flat). */
  aspect: number;
  /** Height of the screen's bottom edge above the front floor (m). */
  bottomM: number;
  /** Radius of screen curvature (m). Omit for a flat screen. */
  curveRadiusM?: number;
}

export interface TheaterLayout {
  /** Monotonic version; geometry caches key on it. */
  version: number;
  /** Width of one grid column (m). */
  gridUnitM: number;
  /** Distance from the screen plane to the front edge of row 0 (m). */
  firstRowDistanceM: number;
  /** Floor rise per row (m). 0 = flat floor. */
  rakeStepM: number;
  /** Number of front rows that stay flat before the rake begins. */
  flatRows?: number;
  /** Radius of row curvature measured at row 0 (m). Omit for straight rows. */
  rowCurveRadiusM?: number;
  screen: ScreenSpec;
  /** Ordered front (nearest screen) to back. */
  rows: LayoutRow[];
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SeatScoreBreakdown {
  /** Horizontal field of view the screen fills (degrees). */
  horizontalFovDeg: number;
  /** Elevation angle from eye to screen centre (degrees, + = looking up). */
  verticalAngleDeg: number;
  /** Horizontal angle off the screen's centre axis (degrees). */
  offAxisDeg: number;
  /** 0..1 position from front to back of the seating area. */
  depthRatio: number;
  /** Component scores, each 0..1. */
  components: { fov: number; vertical: number; offAxis: number; acoustic: number };
}

export interface PlacedSeat {
  id: string;
  number: string;
  rowIndex: number;
  rowLabel: string;
  type: SeatType;
  col: number;
  span: number;
  /** Seat base centre on the floor (m). */
  position: Vec3;
  /** Rotation around Y so the seat faces the screen centre (radians). */
  rotationY: number;
  /** Seated eye position — the camera position for the seat POV view. */
  eye: Vec3;
  /** 0..100 overall view quality. */
  score: number;
  breakdown: SeatScoreBreakdown;
}

export interface PlacedScreen {
  center: Vec3;
  widthM: number;
  heightM: number;
  curveRadiusM?: number;
}

export interface Hall {
  version: number;
  seats: PlacedSeat[];
  screen: PlacedScreen;
  /** Axis-aligned bounds of the seating area plus walkway margin. */
  bounds: { min: Vec3; max: Vec3 };
  /** Floor height of each row, front to back. */
  rowFloors: { label: string; y: number; zFront: number; zBack: number }[];
}
