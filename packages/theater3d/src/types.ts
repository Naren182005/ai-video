import type { PlacedSeat } from '@cinekart/seat-geometry';

export type SeatVisualState = 'available' | 'held' | 'sold' | 'blocked';
export type ViewMode = 'overview' | 'pov';
/** Inside the hall: back (high at the back), front (by the screen, facing the seats), side (aisle). `plan` is the
 * outside cut-away view used by the partner layout editor. */
export type CameraPreset = 'back' | 'front' | 'side' | 'plan';
/** Held movement from on-screen controls, each -1..1. */
export interface WalkInput { forward: number; strafe: number; turn: number; lift: number }
/** Where the walking camera is, for a "you are here" map. */
export interface ViewerPose { x: number; z: number; yaw: number }
export interface ViewerStore { get: () => ViewerPose | null; set: (p: ViewerPose) => void; subscribe: (fn: () => void) => () => void }
export function createViewerStore(): ViewerStore {
  let pose: ViewerPose | null = null;
  const subs = new Set<() => void>();
  return { get: () => pose, set: (p) => { pose = p; subs.forEach((f) => f()); }, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); } };
}
/** A one-shot camera command from on-screen buttons or the keyboard. `id` changes so repeats re-fire. */
export interface NavCommand {
  kind: 'in' | 'out' | 'left' | 'right' | 'reset';
  id: number;
}
export type QualityTier = 'high' | 'medium' | 'low';

export interface SeatInteraction {
  onSeatHover?: (seat: PlacedSeat | null) => void;
  /** Called when a seat is clicked (overview) — the host decides whether to select / fly in. */
  onSeatClick?: (seat: PlacedSeat) => void;
}
