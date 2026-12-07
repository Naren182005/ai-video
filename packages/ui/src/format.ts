const IST = 'Asia/Kolkata';

/** Paise to rupees, Indian digit grouping. Whole rupees show no decimals. */
export const inr = (paise: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(paise / 100);

/** ₹1.2K / ₹3.4L / ₹1.1Cr, for axes and tiles. */
export const inrCompact = (paise: number): string => {
  const r = paise / 100;
  const a = Math.abs(r);
  const f = (n: number, s: string) => `₹${(n % 1 === 0 ? n : Math.round(n * 10) / 10).toString()}${s}`;
  if (a >= 1e7) return f(r / 1e7, 'Cr');
  if (a >= 1e5) return f(r / 1e5, 'L');
  if (a >= 1e3) return f(r / 1e3, 'K');
  return `₹${Math.round(r)}`;
};

export const num = (n: number): string => new Intl.NumberFormat('en-IN').format(n);
export const pct = (ratio: number, digits = 0): string => `${(ratio * 100).toFixed(digits)}%`;
export const bpsToPct = (bps: number): string => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;

export const fmtDate = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateShort = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short' });
export const fmtTime = (iso: string): string => new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });
export const fmtDateTime = (iso: string): string => `${fmtDateShort(iso)}, ${fmtTime(iso)}`;

/** Change vs the previous period as a ratio, or null when there is nothing to compare with. */
export const change = (current: number, previous: number): number | null => (previous > 0 ? (current - previous) / previous : null);

/** YYYY-MM-DD of today in IST, plus n days. */
export const istDay = (offsetDays = 0): string => new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
/** "10:30" on a YYYY-MM-DD IST day to a UTC ISO string. */
export const istToIso = (day: string, hhmm: string): string => new Date(`${day}T${hhmm}:00+05:30`).toISOString();
/** HH:mm of an instant, in IST. */
export const istHHmm = (iso: string): string => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(11, 16);
/** The IST calendar day of an instant. */
export const istDayOf = (iso: string): string => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Builds a query string, skipping empty values. */
export const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

/** Triggers a browser download of a Blob. */
export const saveBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
