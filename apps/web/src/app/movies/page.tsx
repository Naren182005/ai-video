import { MoodIcon } from '@/components/Icon';
import { IconBadge, Film, LiveIcon} from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { FilterBar } from '@/components/FilterBar';
import { PosterCard } from '@/components/PosterCard';
import { Reveal } from '@/components/fx';
import { MOODS } from '@/components/Sections';
import { api } from '@/lib/api';
import { citySelection } from '@/lib/city';

export const metadata: Metadata = { title: 'Movies' };

type Search = Record<'city' | 'status' | 'language' | 'format' | 'certificate' | 'genre' | 'q' | 'minRating' | 'sort' | 'mood', string | undefined>;

export default async function MoviesPage({ searchParams }: { searchParams: Promise<Partial<Search>> }) {
  const sp = await searchParams;
  const city = await citySelection(sp.city);
  const soon = sp.status === 'coming_soon';
  const filters: Record<string, string> = {};
  for (const k of ['language', 'format', 'certificate', 'genre', 'q', 'minRating', 'sort'] as const) if (sp[k]) filters[k] = sp[k]!;
  const [movies, facets] = await Promise.all([
    soon ? api.movies('', { ...filters, status: 'coming_soon' }) : api.movies(city.slug, filters),
    api.facets().catch(() => ({ languages: [], genres: [], formats: [], certificates: [] })),
  ]);
  const mood = MOODS.find((m) => m.id === sp.mood);

  return (
    <main id="main-content" className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6">
      <header className="mb-6">
        {mood ? (
          <div className="grain relative overflow-hidden rounded-3xl p-6 sm:p-9" style={{ background: `linear-gradient(120deg, hsl(${mood.hue} 90% 88%), hsl(${(mood.hue + 40) % 360} 85% 80%))` }}>
            <span className="grid size-14 place-items-center rounded-2xl bg-white/70 shadow"><MoodIcon name={mood.icon} size={30} motion="float" /></span>
            <h1 className="mt-2 font-display text-4xl font-black sm:text-5xl">{mood.label} picks</h1>
            <p className="mt-1 text-fg/70">Hand-sorted by what you’re in the mood for. <Link href="/movies" className="font-semibold underline">Browse everything</Link></p>
          </div>
        ) : (
          <>
            <h1 className="font-display text-4xl font-black sm:text-5xl">{soon ? 'Coming soon' : `Now showing in ${city.name}`}</h1>
            <span aria-hidden className="bulbs mt-3 block w-32" />
          </>
        )}
      </header>

      <Suspense fallback={<div className="skeleton h-28" />}>
        <FilterBar facets={facets} total={movies.length} />
      </Suspense>

      {movies.length ? (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {movies.map((m, k) => <li key={m.id}><Reveal delay={(k % 5) * 60}><PosterCard movie={m} city={city.slug} soon={soon} /></Reveal></li>)}
        </ul>
      ) : (
        <div className="mt-12 rounded-3xl border border-dashed border-line bg-white/60 p-12 text-center">
          <IconBadge icon={Film} />
          <h2 className="mt-3 font-display text-2xl font-bold">No films match those filters</h2>
          <p className="mt-1 text-fg/60">Try removing a filter, or check what’s coming soon.</p>
          <Link href="/movies" className="mt-5 inline-block rounded-full bg-fg px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand">Reset filters</Link>
        </div>
      )}
    </main>
  );
}
