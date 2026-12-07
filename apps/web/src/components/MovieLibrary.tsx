'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { MovieSummary } from '@cinekart/contracts';
import { Poster } from './Poster';

export function MovieLibrary({ movies, city }: { movies: MovieSummary[]; city: { name: string; slug: string } }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const visible = movies.filter(m => [m.title, ...m.genres, ...m.languages].some(value => value.toLowerCase().includes(query)));
  return (
    <section id="now-showing" className="movie-library" aria-labelledby="movies-title">
      <header className="library-head">
        <div><h2 id="movies-title">Now showing<span>.</span></h2>
          <p>Choose a film to see showtimes in {city.name}.</p></div>
        {movies.length > 0 && <label className="movie-search"><span aria-hidden="true" className="search-glyph" />
          <span className="sr-only">Search by title, genre or language</span>
          <input type="search" placeholder="Title, genre or language" value={search} onChange={e => setSearch(e.target.value)} />
        </label>}
      </header>
      <span className="sr-only" role="status">{visible.length} films</span>
      {visible.length ? <ul className="film-grid">
        {visible.map(m => <li key={m.id}><Link className="film-card" href={'/movies/' + m.slug + '?city=' + encodeURIComponent(city.slug)}>
          <Poster title={m.title} url={m.posterUrl} className="film-art" />
          <div className="movie-info"><div><p className="film-meta">{m.certificate} &middot; {m.genres.slice(0, 2).join(' / ')}</p>
            <h3>{m.title}</h3><p className="film-languages">{m.languages.join(' / ')}</p></div>
            <span className="film-arrow" aria-hidden="true">&#8599;</span>
          </div></Link></li>)}
      </ul> : <div className="empty-program"><p>{movies.length ? 'No films match your search.' : `There are no scheduled films in ${city.name} right now.`}</p>
        {movies.length > 0 && <button onClick={() => setSearch('')} className="underline">Clear search</button>}</div>}
    </section>
  );
}
