import { describe, expect, it } from 'vitest';
import {
  blockAround,
  buildHall,
  createSampleLayout,
  findBestBlock,
  findOrphanedSeats,
  LayoutValidationError,
  neighborSeat,
  scoreLabel,
  type TheaterLayout,
} from './index';

const seat = (hall: ReturnType<typeof buildHall>, id: string) => {
  const s = hall.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
};

const tinyLayout = (overrides: Partial<TheaterLayout> = {}): TheaterLayout => ({
  version: 1,
  gridUnitM: 0.5,
  firstRowDistanceM: 4,
  rakeStepM: 0.3,
  screen: { widthM: 10, aspect: 2, bottomM: 1 },
  rows: ['A', 'B', 'C'].map((label) => ({
    label,
    seats: [0, 1, 2, 3, 4, 5].map((col) => ({
      id: `${label}-${col + 1}`,
      number: String(col + 1),
      col,
      type: 'standard' as const,
    })),
  })),
  ...overrides,
});

describe('buildHall', () => {
  it('places every seat from the sample layout', () => {
    const layout = createSampleLayout();
    const total = layout.rows.reduce((n, r) => n + r.seats.length, 0);
    const hall = buildHall(layout);
    expect(hall.seats).toHaveLength(total);
    expect(hall.version).toBe(layout.version);
  });

  it('centres seats symmetrically around x = 0 on a straight layout', () => {
    const hall = buildHall(tinyLayout());
    expect(seat(hall, 'A-1').position.x).toBeCloseTo(-seat(hall, 'A-6').position.x);
    expect(seat(hall, 'A-1').position.x).toBeCloseTo(-1.25);
  });

  it('keeps flat rows level then rakes each later row', () => {
    const hall = buildHall(tinyLayout({ flatRows: 2 }));
    const [a, b, c] = hall.rowFloors;
    expect(a!.y).toBe(0);
    expect(b!.y).toBe(0);
    expect(c!.y).toBeCloseTo(0.3);
  });

  it('rakes from row B when flatRows is unset', () => {
    const hall = buildHall(tinyLayout());
    expect(hall.rowFloors.map((r) => r.y)).toEqual([0, 0.3, 0.6].map((v) => expect.closeTo(v)));
  });

  it('moves rows further from the screen and adds cross-aisle gaps', () => {
    const layout = tinyLayout();
    layout.rows[2]!.gapBeforeM = 1;
    const hall = buildHall(layout);
    const [a, b, c] = hall.rowFloors;
    expect(b!.zFront).toBeCloseTo(a!.zBack);
    expect(c!.zFront).toBeCloseTo(b!.zBack + 1);
  });

  it('bends curved rows toward the screen and turns end seats inward', () => {
    const hall = buildHall(tinyLayout({ rowCurveRadiusM: 10 }));
    const centre = seat(hall, 'A-3');
    const edge = seat(hall, 'A-1');
    expect(edge.position.z).toBeLessThan(centre.position.z);
    expect(edge.rotationY).toBeGreaterThan(0); // left-side seat rotates right, toward the centre
    expect(seat(hall, 'A-6').rotationY).toBeLessThan(0);
  });

  it('puts the eye above the seat floor', () => {
    const hall = buildHall(tinyLayout());
    const s = seat(hall, 'C-3');
    expect(s.eye.y).toBeCloseTo(s.position.y + 1.15);
  });

  it('rejects invalid layouts with every issue listed', () => {
    const layout = tinyLayout();
    layout.rows[0]!.seats.push({ id: 'A-1', number: 'x', col: 0, type: 'couple' });
    try {
      buildHall(layout);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(LayoutValidationError);
      const issues = (e as LayoutValidationError).issues.join(' ');
      expect(issues).toContain('duplicate seat id A-1');
      expect(issues).toContain('overlap');
    }
  });
});

describe('seat scoring', () => {
  const hall = buildHall(createSampleLayout());

  it('scores every seat between 0 and 100', () => {
    for (const s of hall.seats) {
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
    }
  });

  it('prefers centre seats over far-side seats in the same row', () => {
    expect(seat(hall, 'F-10').score).toBeGreaterThan(seat(hall, 'F-1').score);
  });

  it('prefers the middle of the hall over the front row', () => {
    expect(seat(hall, 'F-10').score).toBeGreaterThan(seat(hall, 'B-10').score);
  });

  it('reports a steep upward neck angle in the front row', () => {
    expect(seat(hall, 'A-9').breakdown.verticalAngleDeg).toBeGreaterThan(
      seat(hall, 'H-9').breakdown.verticalAngleDeg,
    );
  });

  it('maps scores to labels', () => {
    expect(scoreLabel(90)).toBe('Excellent');
    expect(scoreLabel(10)).toBe('Limited');
  });
});

describe('selection', () => {
  const hall = buildHall(tinyLayout());
  const all = () => new Set(hall.seats.map((s) => s.id));

  it('finds a centred contiguous block', () => {
    const block = findBestBlock(hall, all(), 2);
    expect(block).not.toBeNull();
    const seats = block!.map((id) => seat(hall, id));
    expect(seats[0]!.rowIndex).toBe(seats[1]!.rowIndex);
    expect(seats.map((s) => s.number)).toEqual(['3', '4']);
  });

  it('never suggests a block that crosses an aisle', () => {
    const sample = buildHall(createSampleLayout());
    const avail = new Set(sample.seats.map((s) => s.id));
    // Middle block of each standard row is 10 seats wide; 11 must not fit there.
    const block = findBestBlock(sample, avail, 11);
    expect(block).toBeNull();
  });

  it('skips wheelchair spaces and honours seat-type filters', () => {
    const sample = buildHall(createSampleLayout());
    const avail = new Set(sample.seats.map((s) => s.id));
    const block = findBestBlock(sample, avail, 2, { types: ['recliner'] });
    expect(block!.every((id) => id.startsWith('L-'))).toBe(true);
    const anyBlock = findBestBlock(sample, avail, 4)!;
    expect(anyBlock.some((id) => seat(sample, id).type === 'wheelchair')).toBe(false);
  });

  it('picks a block around the clicked seat, extending right, then left at the row end', () => {
    // The clicked seat is always included; a window that strands no single seat is preferred when one exists.
    expect(blockAround(hall, all(), 'A-1', 2)).toEqual(['A-1', 'A-2']);
    expect(blockAround(hall, all(), 'A-6', 3)).toEqual(['A-4', 'A-5', 'A-6']);
    expect(blockAround(hall, all(), 'A-2', 4)).toEqual(['A-1', 'A-2', 'A-3', 'A-4']);
    for (const ids of [blockAround(hall, all(), 'A-3', 3), blockAround(hall, all(), 'B-4', 2)]) {
      expect(ids.length).toBeGreaterThan(0);
    }
  });

  it('returns what fits when the free run is shorter than the ticket count, and nothing for a taken seat', () => {
    const avail = all();
    avail.delete('A-3');
    expect(blockAround(hall, avail, 'A-1', 4)).toEqual(['A-1', 'A-2']);
    expect(blockAround(hall, avail, 'A-3', 2)).toEqual([]);
  });

  it('books wheelchair bays one at a time', () => {
    const sample = buildHall(createSampleLayout());
    const avail = new Set(sample.seats.map((s) => s.id));
    const bay = sample.seats.find((s) => s.type === 'wheelchair')!;
    expect(blockAround(sample, avail, bay.id, 3)).toEqual([bay.id]);
  });

  it('detects when a selection strands a single seat', () => {
    const avail = all();
    // Selecting A-2..A-3 leaves A-1 alone at the row end.
    expect(findOrphanedSeats(hall, avail, new Set(['A-2', 'A-3']))).toEqual(['A-1']);
    expect(findOrphanedSeats(hall, avail, new Set(['A-1', 'A-2']))).toEqual([]);
  });

  it('does not blame a selection for a gap that already existed', () => {
    const avail = all();
    avail.delete('A-2'); // A-1 is already a lone free seat
    expect(findOrphanedSeats(hall, avail, new Set(['A-3', 'A-4']))).toEqual([]);
  });

  it('avoids orphan-creating blocks when suggesting', () => {
    const avail = all();
    for (const id of ['A-1', 'A-2', 'A-5', 'A-6', 'B-1', 'B-6', 'C-1', 'C-6']) avail.delete(id);
    // Rows B and C have 4 free seats (2..5); a 3-block there would orphan one. Row A has exactly 2 free.
    const block = findBestBlock(hall, avail, 3);
    expect(block).toBeNull();
    expect(findBestBlock(hall, avail, 3, { avoidOrphans: false })).not.toBeNull();
  });

  it('hops between neighbouring seats', () => {
    expect(neighborSeat(hall, 'B-3', 'left')?.id).toBe('B-2');
    expect(neighborSeat(hall, 'B-3', 'right')?.id).toBe('B-4');
    expect(neighborSeat(hall, 'B-3', 'front')?.id).toBe('A-3');
    expect(neighborSeat(hall, 'B-3', 'back')?.id).toBe('C-3');
    expect(neighborSeat(hall, 'A-1', 'left')).toBeNull();
    expect(neighborSeat(hall, 'A-3', 'front')).toBeNull();
  });
});
