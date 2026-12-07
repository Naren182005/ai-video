import { MoodIcon } from '@/components/Icon';
import { ArrowRight, LiveIcon} from '@/components/Icon';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { TonightShow } from '@cinekart/contracts';
import { formatPaise, formatTime } from '@/lib/api';
import { Reveal } from './fx';

export function SectionTitle({ kicker, title, action }: { kicker?: string; title: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        {kicker && <p className="mb-1 text-xs font-bold uppercase tracking-[0.22em] text-brand-ink">{kicker}</p>}
        <h2 className="font-display text-3xl font-black sm:text-4xl">{title}</h2>
        <span aria-hidden className="bulbs mt-2 block w-28" />
      </div>
      {action && <Link href={action.href} className="shrink-0 text-sm font-semibold text-brand-ink hover:underline">{action.label} <ArrowRight size={15} aria-hidden className="ml-1 inline transition group-hover:translate-x-1" /></Link>}
    </div>
  );
}

export const MOODS = [
  { id: 'feel-good', label: 'Feel-good', icon: 'sun', genres: 'Comedy,Family,Musical', hue: 42 },
  { id: 'edge', label: 'Edge of your seat', icon: 'ghost', genres: 'Thriller,Mystery', hue: 8 },
  { id: 'date', label: 'Date night', icon: 'heart', genres: 'Romance,Drama', hue: 340 },
  { id: 'spectacle', label: 'Big-screen spectacle', icon: 'rocket', genres: 'Sci-Fi,Adventure', hue: 255 },
  { id: 'kids', label: 'For the little ones', icon: 'baby', genres: 'Animation,Family', hue: 160 },
  { id: 'game', label: 'Game on', icon: 'trophy', genres: 'Sports', hue: 120 },
];

export function MoodPicker({ city }: { city: string }) {
  return (
    <ul className="rail no-scrollbar -mx-4 px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Pick a mood">
      {MOODS.map((m, k) => (
        <li key={m.id}>
          <Reveal delay={k * 60}>
            <Link
              href={`/movies?genre=${encodeURIComponent(m.genres)}&mood=${m.id}&city=${city}`}
              className="group flex items-center gap-3 rounded-full border border-line bg-white py-2 pl-2 pr-5 text-sm font-semibold shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
              style={{ ['--h' as string]: m.hue }}
            >
              <span className="grid size-10 place-items-center rounded-full transition group-hover:rotate-12 group-hover:scale-110" style={{ background: `hsl(${m.hue} 90% 90%)` }}><MoodIcon name={m.icon} size={20} /></span>
              {m.label}
            </Link>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

/** Ticket-stub cards for shows starting soon: time first, because that's what people decide on. */
export function TonightRail({ shows }: { shows: TonightShow[] }) {
  if (!shows.length) return null;
  return (
    <ul className="rail no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
      {shows.map((s, k) => (
        <li key={s.showId} className="w-[250px]">
          <Reveal delay={k * 50}>
            <Link href={`/shows/${s.showId}`} className="ticket group block bg-white shadow-[0_8px_24px_-14px_rgba(43,33,24,0.5)] transition hover:-translate-y-1 hover:shadow-[0_18px_30px_-14px_rgba(43,33,24,0.55)]" style={{ borderRadius: 18 }}>
              <div className="flex items-start justify-between gap-2 border-b border-dashed border-line px-5 pb-3 pt-4">
                <div>
                  <p className="font-display text-3xl font-black leading-none tabular-nums">{formatTime(s.startsAt).replace(' ', ' ')}</p>
                  <p className="mt-1 text-xs text-fg/55">{s.format} · {s.language}</p>
                </div>
                {s.availability === 'filling_fast' ? <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand-ink">Filling fast</span> : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{s.seatsLeft} left</span>}
              </div>
              <div className="px-5 pb-4 pt-3">
                <p className="truncate font-semibold">{s.movie.title}</p>
                <p className="truncate text-xs text-fg/55">{s.cinema.name.replace('Demo Cinemas: ', '')}</p>
                <p className="mt-3 flex items-center justify-between text-sm"><span className="text-fg/55">from <b className="text-fg">{formatPaise(s.minPricePaise)}</b></span><span className="font-semibold text-brand-ink transition group-hover:translate-x-1">Pick seats <ArrowRight size={15} aria-hidden className="ml-0.5 inline" /></span></p>
              </div>
            </Link>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
