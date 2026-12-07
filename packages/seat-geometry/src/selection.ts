import type { Hall, PlacedSeat, SeatType } from './types';

/** Seat types never auto-suggested; they are booked deliberately. */
const NON_SUGGESTED: ReadonlySet<SeatType> = new Set(['wheelchair', 'companion']);

/** Seats grouped by row and sorted left to right. Cached per hall object. */
const rowCache = new WeakMap<Hall, PlacedSeat[][]>();
function rowsOf(hall: Hall): PlacedSeat[][] {
  let rows = rowCache.get(hall);
  if (!rows) {
    rows = [];
    for (const seat of hall.seats) (rows[seat.rowIndex] ??= []).push(seat);
    for (const row of rows) row?.sort((a, b) => a.col - b.col);
    rows = rows.map((r) => r ?? []);
    rowCache.set(hall, rows);
  }
  return rows;
}

/** True when b sits physically next to a in the same row with no aisle or gap between. */
export function areAdjacent(a: PlacedSeat, b: PlacedSeat): boolean {
  return a.rowIndex === b.rowIndex && (a.col + a.span === b.col || b.col + b.span === a.col);
}

/** Splits a sorted row into runs of physically adjacent seats (aisles break runs). */
function segments(row: PlacedSeat[]): PlacedSeat[][] {
  const out: PlacedSeat[][] = [];
  for (const seat of row) {
    const current = out[out.length - 1];
    const prev = current?.[current.length - 1];
    if (current && prev && areAdjacent(prev, seat)) current.push(seat);
    else out.push([seat]);
  }
  return out;
}

/** Seats a run of free seats of length 1 would strand, given a proposed selection. */
export function findOrphanedSeats(
  hall: Hall,
  available: ReadonlySet<string>,
  selected: ReadonlySet<string>,
): string[] {
  const orphans: string[] = [];
  const touchedRows = new Set(hall.seats.filter((s) => selected.has(s.id)).map((s) => s.rowIndex));

  for (const rowIndex of touchedRows) {
    for (const segment of segments(rowsOf(hall)[rowIndex] ?? [])) {
      const freeBefore = segment.map((s) => available.has(s.id));
      const freeAfter = segment.map((s) => available.has(s.id) && !selected.has(s.id));
      for (let i = 0; i < segment.length; i++) {
        const isSingleRun = (free: boolean[]) =>
          free[i] === true && free[i - 1] !== true && free[i + 1] !== true;
        const touchesSelection =
          selected.has(segment[i - 1]?.id ?? '') || selected.has(segment[i + 1]?.id ?? '');
        if (isSingleRun(freeAfter) && !isSingleRun(freeBefore) && touchesSelection) {
          orphans.push(segment[i]!.id);
        }
      }
    }
  }
  return orphans;
}

export interface BestBlockOptions {
  /** Restrict to these seat types (e.g. the category the user picked). */
  types?: SeatType[];
  /** Skip blocks that would strand a single seat. Default true. */
  avoidOrphans?: boolean;
}

/**
 * Finds the best contiguous block of `count` available seats in one row.
 * Ranks by mean view score, then by closeness to the centre line.
 * Returns seat ids left to right, or null when no block fits.
 */
export function findBestBlock(
  hall: Hall,
  available: ReadonlySet<string>,
  count: number,
  options: BestBlockOptions = {},
): string[] | null {
  if (count < 1) return null;
  const allowed = options.types ? new Set(options.types) : null;
  const avoidOrphans = options.avoidOrphans ?? true;

  let best: { ids: string[]; score: number; offCentre: number } | null = null;
  for (const row of rowsOf(hall)) {
    for (const segment of segments(row)) {
      for (let start = 0; start + count <= segment.length; start++) {
        const block = segment.slice(start, start + count);
        const usable = block.every(
          (s) => available.has(s.id) && !NON_SUGGESTED.has(s.type) && (!allowed || allowed.has(s.type)),
        );
        if (!usable) continue;

        const ids = block.map((s) => s.id);
        if (avoidOrphans && findOrphanedSeats(hall, available, new Set(ids)).length > 0) continue;

        const score = block.reduce((sum, s) => sum + s.score, 0) / count;
        const offCentre = Math.abs(block.reduce((sum, s) => sum + s.position.x, 0) / count);
        if (
          !best ||
          score > best.score + 1e-9 ||
          (Math.abs(score - best.score) <= 1e-9 && offCentre < best.offCentre)
        ) {
          best = { ids, score, offCentre };
        }
      }
    }
  }
  return best?.ids ?? null;
}

export type Direction = 'left' | 'right' | 'front' | 'back';

/**
 * The seat to hop to from `seatId` in a direction (used for POV seat-hopping).
 * Left/right stays in the row; front/back picks the nearest seat by x in the adjacent row.
 */
export function neighborSeat(hall: Hall, seatId: string, direction: Direction): PlacedSeat | null {
  const current = hall.seats.find((s) => s.id === seatId);
  if (!current) return null;
  const rows = rowsOf(hall);

  if (direction === 'left' || direction === 'right') {
    const row = rows[current.rowIndex] ?? [];
    const i = row.findIndex((s) => s.id === seatId);
    return row[direction === 'left' ? i - 1 : i + 1] ?? null;
  }

  const step = direction === 'front' ? -1 : 1;
  for (let r = current.rowIndex + step; r >= 0 && r < rows.length; r += step) {
    const row = rows[r];
    if (!row?.length) continue;
    return row.reduce((nearest, s) =>
      Math.abs(s.position.x - current.position.x) < Math.abs(nearest.position.x - current.position.x)
        ? s
        : nearest,
    );
  }
  return null;
}

/**
 * The seats one click should book when the customer wants `count` tickets: a run of free, physically adjacent
 * seats of the clicked seat's type in its row, always including the clicked seat. It prefers extending to the
 * right (how people read a row), shifts left when the row ends, and avoids stranding a single seat when it can.
 * Wheelchair bays and companion seats are booked one at a time. Returns fewer than `count` ids when the run is
 * shorter, and an empty array when the clicked seat is not free.
 */
export function blockAround(hall: Hall, available: ReadonlySet<string>, seatId: string, count: number): string[] {
  const seat = hall.seats.find((s) => s.id === seatId);
  if (!seat || !available.has(seat.id) || count < 1) return [];
  if (NON_SUGGESTED.has(seat.type) || count === 1) return [seat.id];

  const row = rowsOf(hall)[seat.rowIndex] ?? [];
  const run = segments(row.filter((s) => available.has(s.id) && s.type === seat.type)).find((seg) => seg.some((s) => s.id === seat.id)) ?? [seat];
  const i = run.findIndex((s) => s.id === seat.id);
  const n = Math.min(count, run.length);

  const starts: number[] = [];
  for (let start = Math.max(0, i - n + 1); start <= Math.min(i, run.length - n); start++) starts.push(start);
  starts.sort((a, b) => Math.abs(a - i) - Math.abs(b - i) || b - a);

  const windowAt = (start: number) => run.slice(start, start + n).map((s) => s.id);
  const clean = starts.find((start) => findOrphanedSeats(hall, available, new Set(windowAt(start))).length === 0);
  return windowAt(clean ?? starts[0] ?? i);
}
