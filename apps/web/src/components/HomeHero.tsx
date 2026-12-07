'use client';

import { ArrowRight } from '@/components/Icon';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { MovieSummary } from '@cinekart/contracts';
import { Backdrop, Poster } from './Poster';
import { Stars, Tilt } from './fx';
import { WatchlistButton } from './WatchlistButton';

const hours = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;
const SLIDE_MS = 7000;

/** Full-bleed featured-film carousel: parallax backdrop, tilting poster, and a progress strip that doubles as navigation. */
export function HomeHero({ movies, city, cityName }: { movies: MovieSummary[]; city: string; cityName: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLElement>(null);
  const n = movies.length;

  useEffect(() => {
    if (paused || n < 2) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, paused, n]);

  // Backdrop drifts opposite the pointer for depth.
  const move = (e: React.PointerEvent) => {
    const r = root.current?.getBoundingClientRect();
    if (!r || e.pointerType !== 'mouse') return;
    root.current!.style.setProperty('--px', String((e.clientX - r.left) / r.width - 0.5));
    root.current!.style.setProperty('--py', String((e.clientY - r.top) / r.height - 0.5));
  };

  if (!n) return null;
  return (
    <section
      ref={root}
      aria-roledescription="carousel"
      aria-label="Featured films"
      onPointerMove={move}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative isolate -mt-16 overflow-hidden bg-night text-white"
      style={{ ['--px' as string]: 0, ['--py' as string]: 0 }}
    >
      {movies.map((m, k) => (
        <div key={m.id} aria-hidden={k !== i} className={`absolute inset-0 -z-10 transition-opacity duration-1000 ${k === i ? 'opacity-100' : 'opacity-0'}`}>
          <div className="absolute inset-[-4%] animate-kenburns" style={{ transform: 'translate3d(calc(var(--px) * -22px), calc(var(--py) * -14px), 0)' }}>
            <Backdrop title={m.title} url={m.backdropUrl} className="h-full w-full" />
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-night/90 via-night/55 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-night via-transparent to-night/40" />
        </div>
      ))}

      <div className="mx-auto grid min-h-[620px] max-w-7xl items-center gap-8 px-4 pb-28 pt-28 sm:px-6 md:grid-cols-[1.15fr_0.85fr] lg:min-h-[700px]">
        {movies.map((m, k) => k === i && (
          <div key={m.id} className="animate-slide-up" aria-live="polite">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold backdrop-blur">
              <span className="size-1.5 animate-pulse rounded-full bg-brand" />Now showing in {cityName}
            </p>
            <h1 className="font-display text-5xl font-black leading-[0.95] sm:text-6xl lg:text-7xl">{m.title}</h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
              <span className="rounded border border-white/40 px-1.5 text-xs font-semibold">{m.certificate}</span>
              <span>{hours(m.runtimeMin)}</span><span aria-hidden>•</span><span>{m.genres.join(' / ')}</span><span aria-hidden>•</span><span>{m.languages.join(', ')}</span>
            </p>
            {m.tagline && <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/85">{m.tagline}</p>}
            {m.avgRating && <p className="mt-4 flex items-center gap-2 text-sm"><Stars value={m.avgRating} size={18} /><strong className="text-base">{m.avgRating.toFixed(1)}</strong><span className="text-white/60">from {m.ratingCount} ratings</span></p>}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={`/movies/${m.slug}?city=${city}`} className="group inline-flex items-center gap-2 rounded-full bg-brand px-7 py-3.5 text-base font-bold text-white shadow-[0_10px_30px_-8px_rgba(226,80,58,0.8)] transition hover:-translate-y-0.5 hover:bg-[#ee5d46]">
                Book tickets <ArrowRight size={18} aria-hidden className="transition group-hover:translate-x-1" />
              </Link>
              <Link href={`/movies/${m.slug}?city=${city}#about`} className="rounded-full border border-white/35 px-6 py-3.5 text-base font-semibold backdrop-blur transition hover:bg-white/10">Details</Link>
              <span className="grid h-12 place-items-center rounded-full border border-white/35 px-4 backdrop-blur [&_*]:!text-white"><WatchlistButton slug={m.slug} label="save" /></span>
            </div>
          </div>
        ))}
        <div className="hidden justify-self-center md:block">
          {movies.map((m, k) => k === i && (
            <div key={m.id} className="animate-slide-up">
              <div className="animate-float" style={{ transform: 'translate3d(calc(var(--px) * 14px), calc(var(--py) * 10px), 0)' }}>
                <Tilt max={12} className="w-[300px] rounded-3xl shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)] lg:w-[340px]">
                  <Link href={`/movies/${m.slug}?city=${city}`} aria-label={`${m.title} details`} className="block aspect-[2/3] overflow-hidden rounded-3xl ring-1 ring-white/20">
                    <Poster title={m.title} url={m.posterUrl} genres={m.genres} className="h-full w-full" />
                  </Link>
                </Tilt>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Progress strip */}
      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-7xl items-end gap-2 px-4 pb-6 sm:px-6" role="tablist" aria-label="Choose a featured film">
        {movies.map((m, k) => (
          <button key={m.id} role="tab" aria-selected={k === i} onClick={() => setI(k)} className="group flex-1 text-left">
            <span className={`hidden truncate text-xs font-medium transition sm:block ${k === i ? 'text-white' : 'text-white/45 group-hover:text-white/80'}`}>{m.title}</span>
            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/20">
              <span className={`block h-full rounded-full bg-gold ${k === i && !paused ? 'animate-[grow_7s_linear_forwards]' : ''}`} style={{ width: k < i || (k === i && paused) ? '100%' : k === i ? undefined : '0%' }} />
            </span>
          </button>
        ))}
      </div>
      <style>{`@keyframes grow{from{width:0}to{width:100%}}`}</style>
    </section>
  );
}
