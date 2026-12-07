export * from './types';
export { buildHall, validateLayout, LayoutValidationError } from './hall';
export { scoreSeat, scoreLabel, VIEWING_TARGETS, SCORE_WEIGHTS } from './scoring';
export {
  areAdjacent,
  blockAround,
  findBestBlock,
  findOrphanedSeats,
  neighborSeat,
  type BestBlockOptions,
  type Direction,
} from './selection';
export { createSampleLayout } from './sample';
