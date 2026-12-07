import { ArrowRight } from '@/components/Icon';
import Link from 'next/link';
import type { MovieSummary } from '@cinekart/contracts';
import { Poster } from './Poster';
import { Stars, Tilt } from './fx';
import { WatchlistButton } from './WatchlistButton';

const hours = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;

/** A tilting poster with quick info on hover: the unit of every browse view. */
export function PosterCard({ movie, city, soon = false, priority = false }: { movie: MovieSummary; city: string; soon?: boolean; priority?: boolean }) {
  const releases = movie.releaseDate ? new Date(movie.releaseDate + 'T00:00:00') : null;
  return (
    <article className="group relative w-full">
      <Link href={`/movies/${movie.slug}?city=${encodeURIComponent(city)}`} className="block" aria-label={`${movie.title}, ${movie.certificate}${movie.avgRating ? `, rated ${movie.avgRating} out of 5` : ''}`}>
        <Tilt max={7} className="rounded-2xl shadow-[0_10px_30px_-12px_rgba(43,33,24,0.45)] transition-shadow group-hover:shadow-[0_26px_44px_-14px_rgba(43,33,24,0.55)]">
          <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-line">
            <Poster title={movie.title} url={movie.posterUrl} genres={movie.genres} className="h-full w-full transition-transform duration-700 group-hover:scale-[1.06]" />
            <span className="absolute left-2.5 top-2.5 rounded-md bg-night/75 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-white backdrop-blur">{movie.certificate}</span>
            {movie.avgRating && !soon && (
              <span className="absolute left-2.5 top-10 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-xs font-semibold shadow">
                <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="#f2b134" /></svg>
                {movie.avgRating.toFixed(1)}
              </span>
            )}
            {soon && releases && (
              <span className="absolute left-2.5 top-10 rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold text-night shadow">
                {releases.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </span>
            )}
            {/* Slides up on hover or keyboard focus */}
            <div className="absolute inset-x-0 bottom-0 translate-y-full bg-gradient-to-t from-night/95 via-night/80 to-transparent p-3 pt-10 text-white transition-transform duration-300 group-focus-within:translate-y-0 group-hover:translate-y-0">
              {movie.tagline && <p className="line-clamp-3 text-xs leading-snug text-white/85">{movie.tagline}</p>}
              <p className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-gold">{soon ? 'See details' : 'Book tickets'} <ArrowRight size={15} aria-hidden /></p>
            </div>
          </div>
        </Tilt>
      </Link>
      <div className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-white/90 shadow backdrop-blur transition hover:scale-110">
        <WatchlistButton slug={movie.slug} />
      </div>
      <div className="mt-3 px-0.5">
        <h3 className="font-display text-lg font-semibold leading-tight">{movie.title}</h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-fg/55">
          <span>{movie.genres.slice(0, 2).join(' · ')}</span><span aria-hidden>•</span><span>{hours(movie.runtimeMin)}</span>
        </p>
        {movie.avgRating && !soon && <div className="mt-1 flex items-center gap-1.5 text-xs text-fg/55"><Stars value={movie.avgRating} size={13} /><span>{movie.ratingCount} ratings</span></div>}
        {priority && null}
      </div>
    </article>
  );
}
