import { date, index, integer, jsonb, pgTable, primaryKey, real, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { mediaKind, movieStatus, transcodeStatus } from './enums';
import { id, timestamps } from './_shared';

export const movies = pgTable(
  'movies',
  {
    id: id(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    synopsis: text('synopsis'),
    runtimeMin: integer('runtime_min').notNull(),
    /** CBFC certificate: U, UA 7+, UA 13+, UA 16+, A, S */
    certificate: text('certificate').notNull(),
    languages: text('languages').array().notNull(),
    genres: text('genres').array().notNull().default([]),
    formats: text('formats').array().notNull().default([]),
    releaseDate: date('release_date'),
    status: movieStatus('status').notNull().default('draft'),
    tmdbId: integer('tmdb_id'),
    avgRating: real('avg_rating'),
    ratingCount: integer('rating_count').notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('movies_slug_uq').on(t.slug), index('movies_status_idx').on(t.status)],
);

export const people = pgTable('people', {
  id: id(),
  name: text('name').notNull(),
  photoUrl: text('photo_url'),
  tmdbId: integer('tmdb_id'),
  bio: text('bio'),
  birthDate: date('birth_date'),
  birthPlace: text('birth_place'),
});

export const movieCredits = pgTable(
  'movie_credits',
  {
    movieId: uuid('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    /** "cast" | "director" | "music" | ... */
    role: text('role').notNull(),
    character: text('character'),
    order: integer('order').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.movieId, t.personId, t.role] })],
);

/**
 * Posters, backdrops and trailers stored in MinIO. Trailers are transcoded to HLS
 * so the 3D screen can play them as a WebGL VideoTexture (YouTube embeds cannot be textured).
 */
export const movieMedia = pgTable(
  'movie_media',
  {
    id: id(),
    movieId: uuid('movie_id')
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    kind: mediaKind('kind').notNull(),
    /** Original upload object key. */
    sourceKey: text('source_key').notNull(),
    /** HLS master playlist key, set once transcoding is ready (trailers only). */
    hlsKey: text('hls_key'),
    transcodeStatus: transcodeStatus('transcode_status'),
    width: integer('width'),
    height: integer('height'),
    durationSec: real('duration_sec'),
    /** Low-res blurred placeholder (base64) or dominant colour, for instant rendering. */
    placeholder: text('placeholder'),
    meta: jsonb('meta'),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('movie_media_movie_idx').on(t.movieId, t.kind)],
);
