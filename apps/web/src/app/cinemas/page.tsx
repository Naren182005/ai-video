import { AmenityIcon } from '@/components/Icon';
import { AMENITY_ICON } from '@/components/icon-maps';
import { ArrowRight } from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionTitle } from '@/components/Sections';
import { api } from '@/lib/api';
import { citySelection } from '@/lib/city';

export const metadata: Metadata = { title: 'Cinemas', description: 'Cinemas near you, with amenities and what is playing.' };


export default async function CinemasPage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const city = await citySelection((await searchParams).city);
  const venues = await api.venues(city.slug);
  return (
    <main id="main-content" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <SectionTitle kicker={city.name} title="Cinemas" />
      {!venues.length ? (
        <p className="rounded-3xl border border-dashed border-line bg-white/60 p-10 text-center text-fg/60">No cinemas listed in {city.name} yet.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2">
          {venues.map((v) => (
            <li key={v.id}>
              <Link href={`/cinemas/${v.id}`} className="group block h-full rounded-3xl border border-line bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-2xl font-black group-hover:text-brand-ink">{v.name.replace(/^Demo Cinemas: /, '')}</h2>
                  <span className="shrink-0 rounded-full bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand-ink">{v.filmsNow} film{v.filmsNow === 1 ? '' : 's'}</span>
                </div>
                <p className="mt-1 text-sm text-fg/60">{v.address}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5">{v.amenities.map((a) => <li key={a} className="inline-flex items-center gap-1 rounded-full bg-fg/5 px-2.5 py-1 text-xs"><AmenityIcon name={a} size={13} />{AMENITY_ICON[a]?.label ?? a}</li>)}</ul>
                <p className="mt-4 text-sm font-semibold text-brand-ink">See showtimes <ArrowRight size={16} aria-hidden className="inline transition group-hover:translate-x-1" /></p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
