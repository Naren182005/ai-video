import { SEAT_TYPE_SPECS, type LayoutRow, type LayoutSeat, type SeatType, type TheaterLayout } from '@cinekart/seat-geometry';

export const spanOf = (t: SeatType): number => SEAT_TYPE_SPECS[t].span;

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: easy to confuse with 1 and 0
export const rowLabel = (i: number): string => (i < ALPHA.length ? ALPHA[i]! : `${ALPHA[Math.floor(i / ALPHA.length) - 1]}${ALPHA[i % ALPHA.length]}`);

/** Seats are numbered left to right and ids follow the row label, so any edit renumbers its row. */
export function renumberRow(row: LayoutRow): LayoutRow {
  const seats = [...row.seats].sort((a, b) => a.col - b.col).map((s, i): LayoutSeat => ({ ...s, number: String(i + 1), id: `${row.label}-${i + 1}` }));
  return { ...row, seats };
}

export const withRows = (layout: TheaterLayout, rows: LayoutRow[]): TheaterLayout => ({ ...layout, rows });

/** Columns the grid needs to show: the widest row plus a spare so seats can be added at the edge. */
export const gridCols = (layout: TheaterLayout): number => Math.max(20, ...layout.rows.map((r) => Math.max(0, ...r.seats.map((s) => s.col + spanOf(s.type)))) ) + 2;

export function seatAt(row: LayoutRow, col: number): LayoutSeat | undefined {
  return row.seats.find((s) => col >= s.col && col < s.col + spanOf(s.type));
}

/** Paint one cell: place a seat of `type`, or remove what is there when `type` is null. Couple seats take two cells. */
export function paintCell(layout: TheaterLayout, rowIdx: number, col: number, type: SeatType | null): TheaterLayout {
  const row = layout.rows[rowIdx];
  if (!row) return layout;
  let seats = [...row.seats];
  const hit = seatAt(row, col);
  if (type === null) {
    if (!hit) return layout;
    seats = seats.filter((s) => s !== hit);
  } else {
    const span = spanOf(type);
    // Keep the grid aligned: painting over any part of a seat replaces that whole seat.
    const covered = (s: LayoutSeat) => s.col < col + span && s.col + spanOf(s.type) > col;
    if (hit && hit.col === col && hit.type === type) return layout;
    seats = seats.filter((s) => !covered(s));
    seats.push({ id: '', number: '', col, type });
  }
  const rows = layout.rows.map((r, i) => (i === rowIdx ? renumberRow({ ...r, seats }) : r));
  return withRows(layout, rows);
}

/** Fill a whole row with one seat type between two columns (used by the row tools). */
export function fillRow(layout: TheaterLayout, rowIdx: number, type: SeatType): TheaterLayout {
  const row = layout.rows[rowIdx];
  if (!row) return layout;
  const seats = row.seats.map((s) => ({ ...s, type }));
  // Couples are wider than singles, so re-pack when the width changes.
  let col = row.seats[0]?.col ?? 0;
  const gaps = row.seats.map((s, i) => (i === 0 ? 0 : s.col - (row.seats[i - 1]!.col + spanOf(row.seats[i - 1]!.type))));
  const packed = seats.map((s, i) => { col += gaps[i]!; const out = { ...s, col }; col += spanOf(type); return out; });
  return withRows(layout, layout.rows.map((r, i) => (i === rowIdx ? renumberRow({ ...r, seats: packed }) : r)));
}

export function addRow(layout: TheaterLayout, at: 'front' | 'back'): TheaterLayout {
  const template = layout.rows[at === 'back' ? layout.rows.length - 1 : 0];
  const seats = template ? template.seats.filter((s) => s.type !== 'wheelchair' && s.type !== 'companion').map((s) => ({ ...s })) : [];
  const fresh: LayoutRow = { label: '?', seats };
  const rows = at === 'back' ? [...layout.rows, fresh] : [fresh, ...layout.rows];
  return relabel(withRows(layout, rows));
}

export function removeRow(layout: TheaterLayout, idx: number): TheaterLayout {
  return relabel(withRows(layout, layout.rows.filter((_, i) => i !== idx)));
}

export function moveRow(layout: TheaterLayout, idx: number, dir: -1 | 1): TheaterLayout {
  const j = idx + dir;
  if (j < 0 || j >= layout.rows.length) return layout;
  const rows = [...layout.rows];
  [rows[idx], rows[j]] = [rows[j]!, rows[idx]!];
  return relabel(withRows(layout, rows));
}

export const toggleGap = (layout: TheaterLayout, idx: number): TheaterLayout =>
  withRows(layout, layout.rows.map((r, i) => (i === idx ? { ...r, gapBeforeM: r.gapBeforeM ? undefined : 1.2 } : r)));

/** Rename rows A, B, C… front to back and renumber their seats. */
export function relabel(layout: TheaterLayout): TheaterLayout {
  return withRows(layout, layout.rows.map((r, i) => renumberRow({ ...r, label: rowLabel(i) })));
}

export interface TemplateOptions {
  rows: number;
  seatsPerRow: number;
  /** Columns (0-based, in seat positions) after which a vertical aisle is inserted. */
  aisleAfter: number[];
  premiumRows: number;
  reclinerRows: number;
  wheelchairBays: boolean;
}

/** A sensible hall from a few numbers: standard at the front, premium behind a cross aisle, recliners at the back. */
export function generateLayout(opts: TemplateOptions, base?: Partial<TheaterLayout>): TheaterLayout {
  const rows: LayoutRow[] = [];
  const total = Math.max(1, opts.rows);
  for (let r = 0; r < total; r++) {
    const fromBack = total - 1 - r;
    const type: SeatType = fromBack < opts.reclinerRows ? 'recliner' : fromBack < opts.reclinerRows + opts.premiumRows ? 'premium' : 'standard';
    const seats: LayoutSeat[] = [];
    let col = 0;
    for (let s = 0; s < opts.seatsPerRow; s++) {
      if (s > 0 && opts.aisleAfter.includes(s - 1)) col += 1;
      seats.push({ id: '', number: '', col, type: opts.wheelchairBays && r === 0 && (s === 0 || s === opts.seatsPerRow - 1) ? 'wheelchair' : type });
      col += 1;
    }
    const row: LayoutRow = { label: rowLabel(r), seats };
    if (r > 0 && type !== 'standard' && rows[r - 1]!.seats[0]?.type === 'standard') row.gapBeforeM = 1.2;
    rows.push(renumberRow(row));
  }
  return {
    version: 1,
    gridUnitM: 0.56,
    firstRowDistanceM: 4.5,
    rakeStepM: 0.38,
    flatRows: 2,
    rowCurveRadiusM: 22,
    screen: { widthM: 12, aspect: 2.39, bottomM: 1.1, curveRadiusM: 30 },
    ...base,
    rows,
  };
}

export const countSeats = (layout: TheaterLayout): number => layout.rows.reduce((n, r) => n + r.seats.length, 0);

export function countByType(layout: TheaterLayout): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of layout.rows) for (const s of r.seats) out[s.type] = (out[s.type] ?? 0) + 1;
  return out;
}
