import type { LayoutRow, LayoutSeat, SeatType, TheaterLayout } from './types';

/**
 * A realistic ~200-seat multiplex screen used for seeding, demos and tests:
 * standard rows A–H split by two aisles, wheelchair bays in row A,
 * premium rows J–K behind a cross aisle, and a back row of recliners.
 */
export function createSampleLayout(): TheaterLayout {
  const rows: LayoutRow[] = [];
  const blocks: [number, number][] = [
    [0, 4],
    [5, 14],
    [15, 19],
  ]; // [startCol, endCol) — columns 4 and 14 are aisles

  const makeRow = (label: string, type: SeatType, overrides: Record<number, SeatType> = {}): LayoutRow => {
    const seats: LayoutSeat[] = [];
    let n = 1;
    for (const [from, to] of blocks) {
      for (let col = from; col < to; col++) {
        const seatType = overrides[col] ?? type;
        seats.push({ id: `${label}-${n}`, number: String(n), col, type: seatType });
        n++;
      }
    }
    return { label, seats };
  };

  rows.push(makeRow('A', 'standard', { 0: 'wheelchair', 1: 'companion', 18: 'wheelchair', 17: 'companion' }));
  for (const label of ['B', 'C', 'D', 'E', 'F', 'G', 'H']) rows.push(makeRow(label, 'standard'));
  const premiumJ = makeRow('J', 'premium');
  premiumJ.gapBeforeM = 1.2;
  rows.push(premiumJ, makeRow('K', 'premium'));

  // Back row: two symmetric blocks of four recliners either side of a wide centre aisle.
  const recliners: LayoutSeat[] = [];
  let n = 1;
  for (const col of [2, 3, 4, 5, 13, 14, 15, 16]) {
    recliners.push({ id: `L-${n}`, number: String(n), col, type: 'recliner' });
    n++;
  }
  rows.push({ label: 'L', seats: recliners, gapBeforeM: 0.3 });

  return {
    version: 1,
    gridUnitM: 0.56,
    firstRowDistanceM: 4.5,
    rakeStepM: 0.38,
    flatRows: 2,
    rowCurveRadiusM: 22,
    screen: { widthM: 12, aspect: 2.39, bottomM: 1.1, curveRadiusM: 30 },
    rows,
  };
}
