import { ArrowRight, IconBadge, Clapperboard } from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MediaSection, TrailerHost } from '@/components/Media';
import { MovieActions } from '@/components/MovieActions';
import { PosterCard } from '@/components/PosterCard';
import { TrackView } from '@/components/RecentlyViewed';
import { ReviewsSection } from '@/components/ReviewsSection';
import { ShowtimesBoard } from '@/components/ShowtimesBoard';
import { Reveal } from '@/components/fx';
import { AmbientRoot } from '@/components/movie/Ambient';
import { BookDock, ChapterNav } from '@/components/movie/Chapters';
import { MovieHero } from '@/components/movie/MovieHero';
import { HomeShell } from '@/components/home/Shell';
import { api, ApiError } from '@/lib/api';
import { citySelection } from '@/lib/city';

type Params = { slug: string };

async function loadMovie(slug: string) {
  try {
    return await api.movie(slug);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const movie = await loadMovie((await params).slug);
  return { title: movie.title, description: movie.synopsis ?? undefined };
}

const hours = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;
const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export default async function MoviePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ city?: string }> }) {
  const { slug } = await params;
  const [city, movie, similar] = await Promise.all([citySelection((await searchParams).city), loadMovie(slug), api.similar(slug).catch(() => [])]);
  const stills = movie.stills ?? [];
  const soon = movie.status === 'coming_soon';
  const director = movie.crew.find((c) => c.role === 'director');
  const trailer = movie.trailerHlsUrl && !movie.trailerHlsUrl.endsWith('.m3u8') ? movie.trailerHlsUrl : null;

  const chapters = [
    { id: 'showtimes', label: soon ? 'Tickets' : 'Showtimes' },
    ...(trailer || stills.length ? [{ id: 'media', label: 'Trailer' }] : []),
    ...(movie.cast.length ? [{ id: 'about', label: 'Cast' }] : []),
    { id: 'info', label: 'Info' },
    { id: 'reviews', label: 'Reviews' },
    ...(similar.length ? [{ id: 'similar', label: 'More like this' }] : []),
  ];

  return (
    <main id="main-content" className="home bg-night text-white">
      <TrailerHost title={movie.title} src={trailer} />
      <TrackView movie={{ id: movie.id, slug: movie.slug, title: movie.title, certificate: movie.certificate, runtimeMin: movie.runtimeMin, languages: movie.languages, genres: movie.genres, formats: movie.formats, releaseDate: movie.releaseDate, avgRating: movie.avgRating, ratingCount: movie.ratingCount, posterUrl: movie.posterUrl, backdropUrl: movie.backdropUrl, tagline: movie.tagline }} />
      <HomeShell>
      <AmbientRoot title={movie.title} posterUrl={movie.posterUrl}>
        <MovieHero
          movie={{ title: movie.title, tagline: movie.tagline, synopsis: movie.synopsis, posterUrl: movie.posterUrl, backdropUrl: movie.backdropUrl, certificate: movie.certificate, runtimeMin: movie.runtimeMin, genres: movie.genres, languages: movie.languages, formats: movie.formats, avgRating: movie.avgRating, ratingCount: movie.ratingCount, releaseDate: movie.releaseDate, director: director?.name ?? null, soon }}
          actions={<div className="[&_button]:!border-white/30 [&_button]:!bg-white/5 [&_button]:!text-white [&_a]:!text-white"><MovieActions slug={movie.slug} title={movie.title} trailerUrl={trailer} soon={soon} /></div>}
        />
        <ChapterNav chapters={chapters} title={movie.title} />

        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[60vh] bg-[radial-gradient(70%_60%_at_80%_0%,var(--amb-soft),transparent_70%)] opacity-60" />
          <div className="relative mx-auto max-w-[1600px] space-y-28 px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
            {/* Showtimes */}
            <section id="showtimes" aria-labelledby="show-title" className="scroll-mt-32">
              <ChapterHead n={1} kicker={city.name} id="show-title">{soon ? 'Not on sale yet' : 'Pick a showtime'}</ChapterHead>
              {soon ? (
                <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
                  <IconBadge icon={Clapperboard} />
                  <p className="mt-3 text-2xl font-extrabold uppercase tracking-tight">Tickets aren’t on sale yet</p>
                  <p className="text-white/60">Tap “Remind me” and we’ll keep it on your list.</p>
                </div>
              ) : (
                <ShowtimesBoard slug={movie.slug} city={city.slug} cityName={city.name} languages={movie.languages} formats={movie.formats} />
              )}
              <Link href="/demo" className="group mt-8 flex items-center justify-between gap-4 rounded-2xl border border-white/10 p-5 transition hover:border-white/30 hover:bg-white/[0.03]" data-cursor="Try it">
                <span className="text-sm text-white/70"><b className="text-white">Every hall is in 3D.</b> After you choose a time, sit in any seat and see the screen from it before you pay.</span>
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-white/20 transition group-hover:bg-[color:var(--amb)] group-hover:text-night"><ArrowRight size={16} aria-hidden /></span>
              </Link>
            </section>

            {(trailer || stills.length > 0) && (
              <section id="media" aria-labelledby="media-title" className="scroll-mt-32 [&_.ring-line]:ring-white/10">
                <ChapterHead n={chapters.findIndex((c) => c.id === 'media') + 1} kicker="Watch and look" id="media-title">Trailer &amp; stills</ChapterHead>
                <MediaSection title={movie.title} trailer={trailer} backdropUrl={movie.backdropUrl} stills={stills} />
              </section>
            )}

            {movie.cast.length > 0 && (
              <section id="about" aria-labelledby="cast-title" className="scroll-mt-32">
                <ChapterHead n={chapters.findIndex((c) => c.id === 'about') + 1} kicker="In front of the camera" id="cast-title">The cast</ChapterHead>
                <ul className="no-scrollbar -mx-5 flex snap-x gap-5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0">
                  {movie.cast.map((c, k) => (
                    <li key={c.personId} className="w-[180px] shrink-0 snap-start sm:w-[210px]">
                      <Reveal delay={k * 60}>
                        <Link href={`/people/${c.personId}`} className="group block" data-cursor="Profile">
                          <span className="relative block aspect-[3/4] overflow-hidden rounded-2xl" style={{ background: `linear-gradient(160deg, hsl(${hue(c.name)} 35% 30%), hsl(${(hue(c.name) + 50) % 360} 30% 12%))` }}>
                            {c.photoUrl
                              ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.photoUrl} alt="" className="size-full object-cover grayscale transition duration-700 group-hover:scale-105 group-hover:grayscale-0" />
                              : <span className="absolute inset-0 grid place-items-center text-6xl font-extrabold uppercase tracking-tighter text-white/80 transition duration-700 group-hover:scale-110">{c.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>}
                            <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night/90 to-transparent" />
                            <span className="absolute left-3 top-3 text-xs font-semibold tabular-nums text-white/60">{String(k + 1).padStart(2, '0')}</span>
                            <span className="absolute bottom-0 left-0 h-1 w-0 bg-[color:var(--amb)] transition-all duration-500 group-hover:w-full" />
                          </span>
                          <p className="mt-3 text-base font-bold leading-tight">{c.name}</p>
                          {c.character && <p className="text-sm text-white/50">as {c.character}</p>}
                        </Link>
                      </Reveal>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>

        {/* Paper band: the reading part of the page */}
        <div className="relative rounded-t-[2.5rem] bg-ink text-fg">
          <div className="mx-auto max-w-[1600px] space-y-24 px-5 py-20 sm:px-8 lg:px-12 lg:py-24">
            <section id="info" aria-labelledby="facts-title" className="grid scroll-mt-32 gap-12 lg:grid-cols-[1.1fr_1fr]">
              <div>
                <ChapterHead n={chapters.findIndex((c) => c.id === 'info') + 1} kicker="At a glance" id="facts-title" light>The details</ChapterHead>
                <dl className="divide-y divide-line border-y border-line">
                  {([['Certificate', movie.certificate], ['Runtime', hours(movie.runtimeMin)], ['Genres', movie.genres.join(', ')], ['Languages', movie.languages.join(', ')], ['Formats', movie.formats.join(', ') || '2D'], ['Release', movie.releaseDate ? new Date(movie.releaseDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Now in cinemas']] as const).map(([k, v]) => (
                    <div key={k} className="group grid grid-cols-[9rem_1fr] items-baseline gap-4 py-4 transition hover:bg-white/60 sm:grid-cols-[12rem_1fr]"><dt className="text-sm text-fg/50">{k}</dt><dd className="text-lg font-semibold transition group-hover:translate-x-1">{v}</dd></div>
                  ))}
                </dl>
              </div>
              {movie.crew.length > 0 && (
                <div className="lg:pt-[7.5rem]">
                  <p className="mb-4 text-sm text-fg/50">Behind the camera</p>
                  <ul className="divide-y divide-line border-y border-line">
                    {movie.crew.map((c) => (
                      <li key={c.role + c.personId}>
                        <Link href={`/people/${c.personId}`} className="group flex items-baseline justify-between gap-4 py-4">
                          <span className="text-2xl font-extrabold uppercase tracking-tight transition group-hover:translate-x-1 group-hover:text-brand-ink">{c.name}</span>
                          <span className="text-sm capitalize text-fg/50">{c.role}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <ReviewsSection slug={movie.slug} title={movie.title} released={!soon} />

            {similar.length > 0 && (
              <section id="similar" aria-labelledby="similar-title" className="scroll-mt-32">
                <ChapterHead n={chapters.findIndex((c) => c.id === 'similar') + 1} kicker="If you liked this" id="similar-title" light>More like it</ChapterHead>
                <ul className="rail no-scrollbar -mx-5 sm:mx-0" style={{ paddingInline: 0 }}>
                  {similar.map((m, k) => <li key={m.id} className="w-[170px] sm:w-[200px]"><Reveal delay={k * 60}><PosterCard movie={m} city={city.slug} soon={m.releaseDate !== null && m.avgRating === null} /></Reveal></li>)}
                </ul>
              </section>
            )}
          </div>
        </div>
        {!soon && <BookDock title={movie.title} />}
      </AmbientRoot>
      </HomeShell>
    </main>
  );
}

/** Chapter opener: number, a small label, and a big uppercase line. */
function ChapterHead({ n, kicker, id, light, children }: { n: number; kicker: string; id: string; light?: boolean; children: React.ReactNode }) {
  return (
    <div className="mb-10 grid grid-cols-[auto_1fr] items-end gap-x-5 gap-y-2 sm:gap-x-8">
      <span className={`row-span-2 text-[clamp(3rem,7vw,6rem)] font-extrabold leading-[0.8] tabular-nums tracking-tighter ${light ? 'text-fg/15' : 'text-[color:var(--amb)]'}`}>{String(n).padStart(2, '0')}</span>
      <p className={`text-sm ${light ? 'text-fg/55' : 'text-white/55'}`}>{kicker}</p>
      <h2 id={id} className="display text-[clamp(2.2rem,5.5vw,5rem)]">{children}</h2>
    </div>
  );
}
