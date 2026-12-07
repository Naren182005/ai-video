'use client';

import type { MovieSummary } from '@cinekart/contracts';
import { useEffect, useState } from 'react';
import { PosterCard } from './PosterCard';
import { Reveal } from './fx';
import { SectionTitle } from './Sections';

const KEY = 'ck-recent';
const read = (): MovieSummary[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as MovieSummary[]; } catch { return []; } };

/** Remembers the film being viewed (kept on this device only). */
export function TrackView({ movie }: { movie: MovieSummary }) {
  useEffect(() => {
    const next = [movie, ...read().filter((m) => m.slug !== movie.slug)].slice(0, 10);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
  }, [movie]);
  return null;
}

export function RecentlyViewed({ city }: { city: string }) {
  const [items, setItems] = useState<MovieSummary[]>([]);
  useEffect(() => setItems(read()), []);
  if (!items.length) return null;
  return (
    <section aria-labelledby="recent-title">
      <SectionTitle kicker="Pick up where you left off" title={<span id="recent-title">Recently viewed</span>} />
      <ul className="rail no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
        {items.map((m, k) => <li key={m.slug} className="w-[170px] sm:w-[190px]"><Reveal delay={k * 50}><PosterCard movie={m} city={city} soon={m.avgRating === null && m.releaseDate !== null} /></Reveal></li>)}
      </ul>
    </section>
  );
}
