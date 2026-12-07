const IST_OFFSET_MS = 330 * 60_000;

/** UTC instants bounding a calendar day in IST: [start, end). */
export function istDayRange(isoDate: string): { start: Date; end: Date } {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  const start = new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/** Today's date in IST as YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
