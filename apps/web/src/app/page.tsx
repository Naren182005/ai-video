import Link from 'next/link';
import { Hero } from '@/components/home/Hero';
import { ClosingCta, FilmTile, HallFrame, Head, MoodGrid, NowIndex, ScrollText, TitleMarquee } from '@/components/home/Sections';
import { HomeShell } from '@/components/home/Shell';
import { RecentlyViewed } from '@/components/RecentlyViewed';
import { MOODS, TonightRail } from '@/components/Sections';
import { api } from '@/lib/api';
import { citySelection } from '@/lib/city';

export const revalidate = 60;

const wrap = 'mx-auto w-full max-w-[1600px] px-5 sm:px-9 lg:px-12';
const soonDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase() : 'SOON');

const FEATURES = [
  ['Walk the real hall', 'Orbit the exact screen you will sit in, row by row, in full 3D.'],
  ['Watch from your seat', 'Click any seat and the trailer plays on the screen from that exact view.'],
  ['Let us find the best', 'Tell us the group size and we pick the seats with the best sightline.'],
] as const;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const city = await citySelection((await searchParams).city);
  const [movies, soon, tonight] = await Promise.all([
    api.movies(city.slug),
    api.comingSoon().catch(() => []),
    api.tonight(city.slug).catch(() => []),
  ]);
  const featured = movies.slice(0, 5);
  const topRated = [...movies].filter((m) => m.ratingCount >= 3).sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0)).slice(0, 6);

  return (
    <HomeShell>
      <main id="main-content" className="home bg-night text-[#f4efe6]">
        <Hero movies={featured} city={city.slug} cityName={city.name} />

        <div className="mt-16 sm:mt-24"><TitleMarquee titles={movies.slice(0, 8).map((m) => m.title)} /></div>

        <section id="now-showing" aria-labelledby="now-title" className={`${wrap} scroll-mt-24 py-24 sm:py-36`}>
          <Head kicker={`In cinemas / ${city.name}`} action={{ href: `/movies?city=${city.slug}`, label: 'Filter and sort' }}><span id="now-title">Now<br />showing.</span></Head>
          <div className="mt-14 sm:mt-20">
            {movies.length ? <NowIndex movies={movies.slice(0, 8)} city={city.slug} /> : <p className="border border-dashed border-white/25 p-10 text-center text-white/60">Nothing is scheduled in {city.name} right now. Try another city.</p>}
          </div>
          {movies.length > 8 && <div className="mt-10"><Link href={`/movies?city=${city.slug}`} className="mono border-b border-white/40 pb-1 text-xs uppercase tracking-[0.12em] hover:border-white">All {movies.length} films</Link></div>}
        </section>

        {tonight.length > 0 && (
          <section aria-labelledby="tonight-title" className="border-t border-white/15 py-24 sm:py-32">
            <div className={wrap}>
              <Head kicker={`Near you in ${city.name}`} align="center"><span id="tonight-title">Starting soon.</span></Head>
              <div className="mt-14 text-fg"><TonightRail shows={tonight} /></div>
            </div>
          </section>
        )}

        <section aria-labelledby="hall-title" className="border-t border-white/15 py-24 sm:py-36">
          <div className={`${wrap} grid gap-10 lg:grid-cols-[1fr_3.2fr]`}>
            <p className="mono pt-3 text-[11px] uppercase tracking-[0.14em] text-gold">[ Only on CineKart ]</p>
            <div>
              <h2 id="hall-title" className="sr-only">Sit in the seat before you book it</h2>
              <ScrollText text="Sit in the seat before you book it. Walk the real hall in three dimensions, watch the trailer from any row, and know exactly what your evening looks like." />
            </div>
          </div>
          <div className="mt-16 px-2 sm:mt-24 sm:px-3"><HallFrame /></div>
          <div className={`${wrap} mt-16 grid gap-px sm:grid-cols-3`}>
            {FEATURES.map(([t, d], k) => (
              <div key={t} className="border-t border-white/20 pr-8 pt-5">
                <p className="mono text-[11px] tracking-[0.12em] text-white/50">[ 0{k + 1} ]</p>
                <h3 className="display mt-6 text-3xl !tracking-[-0.03em]">{t}</h3>
                <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/65">{d}</p>
              </div>
            ))}
          </div>
          <div className={`${wrap} mt-12`}>
            <Link href="/demo" className="mono inline-flex items-center gap-2 border-b border-white/40 pb-1 text-xs uppercase tracking-[0.12em] hover:border-white">Open the full 3D hall</Link>
          </div>
        </section>

        <section aria-labelledby="mood-title" className="border-t border-white/15 py-24 sm:py-32">
          <div className={wrap}>
            <Head kicker="Not sure what to watch?"><span id="mood-title">Pick a<br />mood.</span></Head>
            <div className="mt-14"><MoodGrid moods={MOODS} city={city.slug} /></div>
          </div>
        </section>

        {topRated.length > 0 && (
          <section aria-labelledby="top-title" className="border-t border-white/15 py-24 sm:py-32">
            <div className={wrap}><Head kicker="Loved by audiences"><span id="top-title">Top rated.</span></Head></div>
            <ul className="rail no-scrollbar mt-14" style={{ paddingInline: 'clamp(1.25rem, 4vw, 3rem)' }}>
              {topRated.map((m) => <li key={m.id}><FilmTile movie={m} city={city.slug} tag={`${m.avgRating?.toFixed(1)} / 5`} /></li>)}
            </ul>
          </section>
        )}

        {soon.length > 0 && (
          <section aria-labelledby="soon-title" className="border-t border-white/15 py-24 sm:py-32">
            <div className={wrap}><Head kicker="Mark your calendar" action={{ href: '/movies?status=coming_soon', label: 'See all' }}><span id="soon-title">Coming soon.</span></Head></div>
            <ul className="rail no-scrollbar mt-14" style={{ paddingInline: 'clamp(1.25rem, 4vw, 3rem)' }}>
              {soon.map((m) => <li key={m.id}><FilmTile movie={m} city={city.slug} tag={soonDate(m.releaseDate)} soon /></li>)}
            </ul>
          </section>
        )}

        <section className={`${wrap} border-t border-white/15 py-28 sm:py-44`}><ClosingCta /></section>
      </main>
      <div className="bg-ink px-4 empty:hidden sm:px-6"><div className="mx-auto max-w-7xl py-14"><RecentlyViewed city={city.slug} /></div></div>
    </HomeShell>
  );
}
