'use client';

import { IconBadge, Popcorn } from '@/components/Icon';

import type { CinemaShowtimes } from '@cinekart/contracts';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatPaise, formatTime, nextDates } from '@/lib/api';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const AMENITY: Record<string, string> = { 'f&b': 'Food & drinks', wheelchair: 'Wheelchair access', 'm-ticket': 'M-ticket', parking: 'Parking', recliners: 'Recliners' };
const BANDS = [
  { id: 'morning', label: 'Morning', test: (h: number) => h < 12 },
  { id: 'afternoon', label: 'Afternoon', test: (h: number) => h >= 12 && h < 17 },
  { id: 'evening', label: 'Evening', test: (h: number) => h >= 17 && h < 21 },
  { id: 'night', label: 'Late night', test: (h: number) => h >= 21 },
];
const istHour = (iso: string) => (new Date(iso).getUTCHours() + 5 + (new Date(iso).getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;

const dayChip = (d: string, i: number) => {
  const dt = new Date(`${d}T12:00:00Z`);
  return { top: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }), num: dt.getUTCDate(), mon: dt.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }) };
};

const DOT = { available: '#34d399', filling_fast: '#fbbf24', sold_out: 'rgba(255,255,255,0.25)' } as const;

/** Date strip, filter chips, and cinemas with colour-coded time buttons. Updates in place, with no page reload. */
export function ShowtimesBoard({ slug, city, cityName, languages, formats }: { slug: string; city: string; cityName: string; languages: string[]; formats: string[] }) {
  const dates = useMemo(() => nextDates(7), []);
  const [date, setDate] = useState(dates[0]!);
  const [lang, setLang] = useState<string | null>(null);
  const [fmt, setFmt] = useState<string | null>(null);
  const [band, setBand] = useState<string | null>(null);
  const [data, setData] = useState<CinemaShowtimes[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setData(null); setError(false);
    const q = new URLSearchParams({ city, date, ...(lang && { language: lang }), ...(fmt && { format: fmt }) });
    fetch(`${API}/v1/movies/${encodeURIComponent(slug)}/shows?${q}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData, (e) => { if (e?.name !== 'AbortError') setError(true); });
    return () => ctl.abort();
  }, [slug, city, date, lang, fmt]);

  const visible = useMemo(() => {
    const test = BANDS.find((b) => b.id === band)?.test;
    return (data ?? []).map((c) => ({ ...c, shows: test ? c.shows.filter((s) => test(istHour(s.startsAt))) : c.shows })).filter((c) => c.shows.length);
  }, [data, band]);

  const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" aria-pressed={on} onClick={onClick} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${on ? 'border-white bg-white text-night' : 'border-white/15 text-white/75 hover:border-white/40 hover:text-white'}`}>{children}</button>
  );

  return (
    <div className="text-white">
      {/* Film strip: each day is a frame between sprocket holes. */}
      <div role="tablist" aria-label="Choose a date" className="filmstrip no-scrollbar flex w-fit max-w-full overflow-x-auto px-1.5">
        {dates.map((d, i) => {
          const c = dayChip(d, i);
          const on = d === date;
          return (
            <button key={d} role="tab" aria-selected={on} onClick={() => setDate(d)} className="group relative flex w-[92px] shrink-0 flex-col items-center justify-center gap-0.5 border-x border-black/60 py-4 transition sm:w-[112px]">
              {on && <motion.span layoutId="frame-on" className="absolute inset-1 rounded-md bg-[color:var(--amb)] shadow-[0_0_40px_-4px_var(--amb)]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
              <span className={`relative text-[11px] font-semibold uppercase tracking-[0.14em] ${on ? 'text-night/70' : 'text-white/45'}`}>{c.top}</span>
              <span className={`relative text-4xl font-extrabold tabular-nums tracking-tight transition group-hover:scale-110 ${on ? 'text-night' : 'text-white'}`}>{c.num}</span>
              <span className={`relative text-[11px] ${on ? 'text-night/70' : 'text-white/45'}`}>{c.mon}</span>
            </button>
          );
        })}
      </div>

      <div className="no-scrollbar -mx-5 mt-6 flex items-center gap-2 overflow-x-auto px-5 sm:mx-0 sm:px-0" role="group" aria-label="Filter showtimes">
        {languages.length > 1 && languages.map((l) => <Chip key={l} on={lang === l} onClick={() => setLang(lang === l ? null : l)}>{l}</Chip>)}
        {languages.length > 1 && <span aria-hidden className="h-5 w-px shrink-0 bg-white/15" />}
        {formats.length > 1 && formats.map((f) => <Chip key={f} on={fmt === f} onClick={() => setFmt(fmt === f ? null : f)}>{f}</Chip>)}
        {formats.length > 1 && <span aria-hidden className="h-5 w-px shrink-0 bg-white/15" />}
        {BANDS.map((b) => <Chip key={b.id} on={band === b.id} onClick={() => setBand(band === b.id ? null : b.id)}>{b.label}</Chip>)}
        <span className="ml-auto hidden shrink-0 items-center gap-4 pl-4 text-xs text-white/55 md:flex" aria-hidden>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: DOT.available }} />Available</span>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: DOT.filling_fast }} />Filling fast</span>
        </span>
      </div>

      <div className="mt-8 divide-y divide-white/10 border-y border-white/10" aria-live="polite" aria-busy={!data}>
        {!data && !error && [0, 1, 2].map((k) => (
          <div key={k} role="status" aria-label="Loading showtimes" className="grid gap-5 py-7 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-10" style={{ opacity: 1 - k * 0.25 }}>
            <div className="space-y-3"><span className="skeleton skeleton-dark block h-7 w-48" /><span className="skeleton skeleton-dark block h-3 w-64" /><span className="flex gap-1.5"><span className="skeleton skeleton-dark block h-5 w-16 !rounded-full" /><span className="skeleton skeleton-dark block h-5 w-20 !rounded-full" /></span></div>
            <div className="flex flex-wrap gap-3">{[0, 1, 2, 3].map((s) => <span key={s} className="skeleton skeleton-dark block h-[86px] w-32" />)}</div>
          </div>
        ))}
        {error && <p className="py-8 text-white/60">We couldn’t load showtimes. Check your connection and try again.</p>}
        {data && !visible.length && (
          <div className="py-12 text-center">
            <IconBadge icon={Popcorn} />
            <p className="mt-3 text-lg font-semibold">No shows match in {cityName} on this day</p>
            <p className="text-sm text-white/55">Try another date{(lang || fmt || band) && ', or clear a filter'}.</p>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {visible.map(({ cinema, shows }, ci) => (
            <motion.section key={cinema.id + date} layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0, transition: { delay: ci * 0.06, duration: 0.5, ease: [0.2, 0.7, 0.2, 1] } }} exit={{ opacity: 0 }} className="grid gap-5 py-7 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-10">
              <div>
                <h3 className="text-2xl font-extrabold uppercase leading-none tracking-tight">{cinema.name.replace('Demo Cinemas: ', '')}</h3>
                <p className="mt-2 text-sm text-white/55">{cinema.address}</p>
                <p className="mt-3 flex flex-wrap gap-1.5">{cinema.amenities.slice(0, 4).map((a) => <span key={a} className="rounded-full border border-white/12 px-2.5 py-0.5 text-[11px] text-white/60">{AMENITY[a] ?? a}</span>)}</p>
              </div>
              <ul className="flex flex-wrap content-start gap-3">
                {shows.map((s) => (
                  <li key={s.id}>
                    <Link href={`/shows/${s.id}`} aria-disabled={s.availability === 'sold_out'} className={`stub group ${s.availability === 'sold_out' ? 'pointer-events-none opacity-35' : ''}`}>
                      <span className="flex items-center gap-2 px-4 pt-3">
                        <i className="size-2 rounded-full" style={{ background: DOT[s.availability] }} aria-hidden />
                        <span className={`text-xl font-extrabold tabular-nums tracking-tight ${s.availability === 'sold_out' ? 'line-through' : ''}`}>{formatTime(s.startsAt)}</span>
                      </span>
                      <span className="block px-4 pb-1 text-[11px] text-white/55">{s.format} · {s.language}</span>
                      <span className="stub-perf" aria-hidden />
                      <span className="block px-4 pb-2.5 pt-1.5 text-[11px] font-semibold text-white/80 transition group-hover:text-night">
                        {s.availability === 'sold_out' ? 'Sold out' : s.availability === 'filling_fast' ? 'Filling fast' : `From ${formatPaise(s.minPricePaise)}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.section>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
