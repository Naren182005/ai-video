import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ListMoviesQuery, MovieDetail, MovieFacets, MovieSummary } from '@cinekart/contracts';
import { bookings, cinemas, cities, movieCredits, movieMedia, movies, people, screens, shows, type Database } from '@cinekart/db';
import { and, arrayContains, arrayOverlaps, asc, desc, eq, gt, gte, ilike, inArray, ne, sql } from 'drizzle-orm';
import { containsPattern } from '../common/util';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';

type MovieRow = typeof movies.$inferSelect;

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  mediaUrl(key: string | null | undefined): string | null {
    return key ? `${this.env.MEDIA_PUBLIC_URL}/${key}` : null;
  }

  async list(query: ListMoviesQuery): Promise<MovieSummary[]> {
    const filters = [eq(movies.status, query.status)];
    if (query.language) filters.push(arrayContains(movies.languages, [query.language]));
    if (query.genre) {
      // "Comedy,Family" matches either, so moods can span several genres.
      const genres = query.genre.split(',').map((g) => g.trim()).filter(Boolean);
      filters.push(genres.length > 1 ? arrayOverlaps(movies.genres, genres) : arrayContains(movies.genres, genres));
    }
    if (query.format) filters.push(arrayContains(movies.formats, [query.format]));
    if (query.certificate) filters.push(eq(movies.certificate, query.certificate));
    if (query.q) filters.push(ilike(movies.title, containsPattern(query.q)));
    if (query.minRating) filters.push(gte(movies.avgRating, query.minRating));

    if (query.city && query.status === 'now_showing') {
      // Only movies with an upcoming show in the city.
      const showing = this.db
        .selectDistinct({ id: shows.movieId })
        .from(shows)
        .innerJoin(screens, eq(screens.id, shows.screenId))
        .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
        .innerJoin(cities, eq(cities.id, cinemas.cityId))
        .where(and(eq(cities.slug, query.city), gt(shows.startsAt, sql`now()`), eq(shows.status, 'on_sale')));
      filters.push(inArray(movies.id, showing));
    }

    // "Popular" = confirmed bookings, with rating as the tie-break, so a brand-new film still ranks sensibly.
    const sales = sql<number>`(select count(*) from ${bookings} b join ${shows} s on s.id = b.show_id where s.movie_id = ${movies.id} and b.status = 'confirmed')`;
    const order = {
      popular: [desc(sales), desc(sql`coalesce(${movies.avgRating}, 0)`), asc(movies.title)],
      rating: [desc(sql`coalesce(${movies.avgRating}, 0)`), desc(movies.ratingCount), asc(movies.title)],
      newest: [desc(sql`coalesce(${movies.releaseDate}, '1970-01-01')`), asc(movies.title)],
      az: [asc(movies.title)],
    }[query.sort];
    const rows = await this.db.select().from(movies).where(and(...filters)).orderBy(...order);
    return this.summaries(rows);
  }

  /** Languages, genres, formats and certificates in use, for the filter bar. */
  async facets(): Promise<MovieFacets> {
    const rows = await this.db
      .select({ languages: movies.languages, genres: movies.genres, formats: movies.formats, certificate: movies.certificate })
      .from(movies)
      .where(ne(movies.status, 'draft'));
    const uniq = (xs: string[]) => [...new Set(xs)].sort();
    return {
      languages: uniq(rows.flatMap((r) => r.languages)),
      genres: uniq(rows.flatMap((r) => r.genres)),
      formats: uniq(rows.flatMap((r) => r.formats)),
      certificates: uniq(rows.map((r) => r.certificate)),
    };
  }

  /** Movies by id, in the order given (used for the watchlist and "more like this"). */
  async byIds(ids: string[]): Promise<MovieSummary[]> {
    if (!ids.length) return [];
    const rows = await this.db.select().from(movies).where(inArray(movies.id, ids));
    const order = new Map(ids.map((id, i) => [id, i]));
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return this.summaries(rows);
  }

  /** Films sharing the most genres with this one, best rated first. */
  async similar(slug: string, limit = 8): Promise<MovieSummary[]> {
    const [movie] = await this.db.select().from(movies).where(eq(movies.slug, slug));
    if (!movie) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
    // Each genre is its own bound parameter; an empty list still yields a valid (empty) text[].
    const mine = sql`array[${sql.join(movie.genres.map((g) => sql`${g}`), sql`, `)}]::text[]`;
    const overlap = sql<number>`cardinality(array(select unnest(${movies.genres}) intersect select unnest(${mine})))`;
    const rows = await this.db
      .select()
      .from(movies)
      .where(and(ne(movies.id, movie.id), inArray(movies.status, ['now_showing', 'coming_soon'])))
      .orderBy(desc(overlap), desc(sql`coalesce(${movies.avgRating}, 0)`))
      .limit(limit);
    return this.summaries(rows);
  }

  private async summaries(rows: MovieRow[]): Promise<MovieSummary[]> {
    const ids = rows.map((r) => r.id);
    const [posters, backdrops] = await Promise.all([this.mediaFor(ids, 'poster'), this.mediaFor(ids, 'backdrop')]);
    return rows.map((m) => this.summary(m, posters.get(m.id) ?? null, backdrops.get(m.id) ?? null));
  }

  async bySlug(slug: string): Promise<MovieDetail> {
    const [movie] = await this.db.select().from(movies).where(eq(movies.slug, slug));
    if (!movie || movie.status === 'draft') throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });

    const [media, credits] = await Promise.all([
      this.db.select().from(movieMedia).where(eq(movieMedia.movieId, movie.id)).orderBy(asc(movieMedia.sortOrder)),
      this.db
        .select({ personId: people.id, name: people.name, photoKey: people.photoUrl, role: movieCredits.role, character: movieCredits.character })
        .from(movieCredits)
        .innerJoin(people, eq(people.id, movieCredits.personId))
        .where(eq(movieCredits.movieId, movie.id))
        .orderBy(asc(movieCredits.order)),
    ]);
    const first = (kind: string) => media.find((m) => m.kind === kind);
    const trailer = media.find((m) => m.kind === 'trailer' && m.transcodeStatus === 'ready');

    return {
      ...this.summary(movie, first('poster')?.sourceKey ?? null, first('backdrop')?.sourceKey ?? null),
      status: movie.status,
      synopsis: movie.synopsis,
      backdropUrl: this.mediaUrl(first('backdrop')?.sourceKey),
      trailerHlsUrl: this.mediaUrl(trailer?.hlsKey),
      stills: media.filter((m) => m.kind === 'still').map((m) => this.mediaUrl(m.sourceKey)!).filter(Boolean),
      cast: credits
        .filter((c) => c.role === 'cast')
          .map((c) => ({ personId: c.personId, name: c.name, character: c.character, photoUrl: this.mediaUrl(c.photoKey) })),
      crew: credits.filter((c) => c.role !== 'cast').map((c) => ({ personId: c.personId, name: c.name, role: c.role })),
    };
  }

  /** First media key of a kind per movie (e.g. the main poster). */
  async mediaFor(movieIds: string[], kind: 'poster' | 'trailer' | 'backdrop'): Promise<Map<string, string>> {
    if (!movieIds.length) return new Map();
    const rows = await this.db
      .select({ movieId: movieMedia.movieId, sourceKey: movieMedia.sourceKey, hlsKey: movieMedia.hlsKey, sortOrder: movieMedia.sortOrder, status: movieMedia.transcodeStatus })
      .from(movieMedia)
      .where(and(inArray(movieMedia.movieId, movieIds), eq(movieMedia.kind, kind)))
      .orderBy(asc(movieMedia.sortOrder));
    const out = new Map<string, string>();
    for (const r of rows) {
      const key = kind === 'trailer' ? (r.status === 'ready' ? r.hlsKey : null) : r.sourceKey;
      if (key && !out.has(r.movieId)) out.set(r.movieId, key);
    }
    return out;
  }

  summary(m: MovieRow, posterKey: string | null, backdropKey: string | null = null): MovieSummary {
    return {
      id: m.id,
      slug: m.slug,
      title: m.title,
      certificate: m.certificate,
      runtimeMin: m.runtimeMin,
      languages: m.languages,
      genres: m.genres,
      formats: m.formats,
      releaseDate: m.releaseDate,
      avgRating: m.avgRating,
      ratingCount: m.ratingCount,
      posterUrl: this.mediaUrl(posterKey),
      backdropUrl: this.mediaUrl(backdropKey),
      tagline: m.synopsis ? (m.synopsis.match(/^.{20,150}?[.!?](s|$)/)?.[0].trim() ?? m.synopsis.slice(0, 140)) : null,
    };
  }
}
