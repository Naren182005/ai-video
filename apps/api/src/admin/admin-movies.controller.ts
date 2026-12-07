import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
  Post,
  Put,
  Query,
  Req,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  adminMoviesQuery,
  creditsSchema,
  movieSchema,
  moviePatchSchema,
  type AdminMovieDetail,
  type AdminMovieMedia,
  type AdminMovieRow,
  type AdminMoviesQuery,
  type CreditsInput,
  type MovieInput,
  type Page,
} from '@cinekart/contracts';
import { movieCredits, movieMedia, movies, people, shows, type Database } from '@cinekart/db';
import { randomUUID } from 'node:crypto';
import { and, asc, count, eq, gt, ilike, inArray, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { AdminAccess } from '../common/access.guards';
import { Roles } from '../common/auth.decorators';
import { StorageService } from '../common/storage.service';
import { and2, containsPattern, offsetOf, orConflict, slugify, toPage } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';

type Kind = 'poster' | 'backdrop' | 'trailer' | 'still';
const LIMITS: Record<Kind, number> = { poster: 5 * 1024 * 1024, backdrop: 8 * 1024 * 1024, still: 8 * 1024 * 1024, trailer: 150 * 1024 * 1024 };

/** Identifies the real file type from its first bytes. The client-sent Content-Type is never trusted. */
export function sniff(head: Buffer): { mime: string; ext: string; video: boolean } | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg', video: false };
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png', video: false };
  if (head.length >= 12 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', video: false };
  // ISO base media (MP4): "ftyp" box at offset 4.
  if (head.length >= 12 && head.toString('ascii', 4, 8) === 'ftyp') return { mime: 'video/mp4', ext: 'mp4', video: true };
  return null;
}

@Roles('admin')
@Controller({ path: 'admin/movies', version: '1' })
export class AdminMoviesController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  private url(key: string): string {
    return `${this.env.MEDIA_PUBLIC_URL}/${key}`;
  }

  @AdminAccess('ops', 'content')
  @Get()
  async list(@Query(new ZodPipe(adminMoviesQuery)) q: AdminMoviesQuery): Promise<Page<AdminMovieRow>> {
    const where = and2([q.status ? eq(movies.status, q.status) : undefined, q.q ? ilike(movies.title, containsPattern(q.q)) : undefined]);
    const [rows, [total]] = await Promise.all([
      this.db
        .select()
        .from(movies)
        .where(where)
        .orderBy(sql`${movies.updatedAt} desc`)
        .limit(q.pageSize)
        .offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(movies).where(where),
    ]);
    const ids = rows.map((r) => r.id);
    const media = ids.length ? await this.db.select().from(movieMedia).where(inArray(movieMedia.movieId, ids)).orderBy(asc(movieMedia.sortOrder)) : [];
    const upcoming = ids.length
      ? await this.db
          .select({ movieId: shows.movieId, n: count() })
          .from(shows)
          .where(and(inArray(shows.movieId, ids), gt(shows.startsAt, sql`now()`), sql`${shows.status} <> 'cancelled'`))
          .groupBy(shows.movieId)
      : [];
    const upcomingBy = new Map(upcoming.map((u) => [u.movieId, u.n]));
    return toPage(
      rows.map((m) => {
        const poster = media.find((x) => x.movieId === m.id && x.kind === 'poster');
        return {
          id: m.id,
          slug: m.slug,
          title: m.title,
          status: m.status,
          certificate: m.certificate,
          runtimeMin: m.runtimeMin,
          languages: m.languages,
          releaseDate: m.releaseDate,
          posterUrl: poster ? this.url(poster.sourceKey) : null,
          hasTrailer: media.some((x) => x.movieId === m.id && x.kind === 'trailer'),
          upcomingShows: upcomingBy.get(m.id) ?? 0,
        };
      }),
      total?.n ?? 0,
      q.page,
      q.pageSize,
    );
  }

  @AdminAccess('ops', 'content')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<AdminMovieDetail> {
    return this.load(id);
  }

  @AdminAccess('content')
  @Post()
  async create(@Body(new ZodPipe(movieSchema)) body: MovieInput, @Actor() actor: ActorInfo): Promise<AdminMovieDetail> {
    const base = slugify(body.title);
    const [created] = await this.insertWithUniqueSlug(base, body);
    await this.audit.log(actor, { action: 'movie.create', entityType: 'movie', entityId: created!.id, after: body });
    return this.load(created!.id);
  }

  private async insertWithUniqueSlug(base: string, body: MovieInput) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const [dupe] = await this.db.select({ id: movies.id }).from(movies).where(eq(movies.slug, slug));
      if (dupe) continue;
      return orConflict(
        () =>
          this.db
            .insert(movies)
            .values({
              slug,
              title: body.title,
              synopsis: body.synopsis ?? null,
              runtimeMin: body.runtimeMin,
              certificate: body.certificate,
              languages: body.languages,
              genres: body.genres,
              formats: body.formats,
              releaseDate: body.releaseDate ?? null,
              status: body.status,
            })
            .returning({ id: movies.id }),
        'MOVIE_EXISTS',
        'A movie with this title already exists',
      );
    }
    throw new ConflictException({ code: 'MOVIE_EXISTS', message: 'A movie with this title already exists' });
  }

  @AdminAccess('content')
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(moviePatchSchema)) body: Partial<MovieInput>, @Actor() actor: ActorInfo): Promise<AdminMovieDetail> {
    const [before] = await this.db.select().from(movies).where(eq(movies.id, id));
    if (!before) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
    if (body.status === 'draft' || body.status === 'archived') {
      const [live] = await this.db
        .select({ n: count() })
        .from(shows)
        .where(and(eq(shows.movieId, id), gt(shows.startsAt, sql`now()`), sql`${shows.status} <> 'cancelled'`));
      if ((live?.n ?? 0) > 0) {
        throw new ConflictException({ code: 'MOVIE_HAS_SHOWS', message: `${live!.n} upcoming shows use this movie. Cancel them before hiding or archiving it.` });
      }
    }
    // Shows were scheduled against the old runtime; changing it would silently make their end times wrong.
    const set: Partial<typeof movies.$inferInsert> = {};
    for (const k of ['title', 'synopsis', 'runtimeMin', 'certificate', 'languages', 'genres', 'formats', 'releaseDate', 'status'] as const) {
      if (body[k] !== undefined) (set as Record<string, unknown>)[k] = body[k];
    }
    if (Object.keys(set).length) await this.db.update(movies).set(set).where(eq(movies.id, id));
    await this.audit.log(actor, { action: 'movie.update', entityType: 'movie', entityId: id, before: { status: before.status, title: before.title }, after: body });
    return this.load(id);
  }

  @AdminAccess('content')
  @Put(':id/credits')
  async setCredits(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(creditsSchema)) body: CreditsInput, @Actor() actor: ActorInfo): Promise<AdminMovieDetail> {
    await this.exists(id);
    await this.db.transaction(async (tx) => {
      await tx.delete(movieCredits).where(eq(movieCredits.movieId, id));
      let order = 0;
      const seen = new Set<string>();
      for (const c of body.credits) {
        const [existing] = await tx.select({ id: people.id }).from(people).where(sql`lower(${people.name}) = lower(${c.name})`).limit(1);
        const personId = existing?.id ?? (await tx.insert(people).values({ name: c.name }).returning({ id: people.id }))[0]!.id;
        const key = `${personId}:${c.role}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await tx.insert(movieCredits).values({ movieId: id, personId, role: c.role, character: c.character ?? null, order: order++ });
      }
    });
    await this.audit.log(actor, { action: 'movie.credits', entityType: 'movie', entityId: id, after: { count: body.credits.length } });
    return this.load(id);
  }

  /**
   * Raw-body upload: `PUT /admin/movies/:id/media/:kind` with the file as the request body.
   * Poster/backdrop replace the existing one; trailers replace the previous trailer.
   */
  @AdminAccess('content')
  @Put(':id/media/:kind')
  async upload(@Param('id', ParseUUIDPipe) id: string, @Param('kind') kindParam: string, @Req() req: Request, @Actor() actor: ActorInfo): Promise<AdminMovieDetail> {
    const kind = kindParam as Kind;
    if (!(kind in LIMITS)) throw new BadRequestException({ code: 'BAD_MEDIA_KIND', message: 'Media kind must be poster, backdrop, trailer or still' });
    await this.exists(id);

    const limit = LIMITS[kind];
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > limit) throw new PayloadTooLargeException({ code: 'FILE_TOO_LARGE', message: `Max size for a ${kind} is ${limit / 1024 / 1024} MB` });

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > limit) throw new PayloadTooLargeException({ code: 'FILE_TOO_LARGE', message: `Max size for a ${kind} is ${limit / 1024 / 1024} MB` });
      chunks.push(chunk as Buffer);
    }
    const body = Buffer.concat(chunks);
    const type = sniff(body.subarray(0, 16));
    if (!type || (kind === 'trailer') !== type.video) {
      throw new UnsupportedMediaTypeException({
        code: 'BAD_MEDIA_TYPE',
        message: kind === 'trailer' ? 'Trailers must be MP4 (H.264) video files' : 'Images must be JPEG, PNG or WebP',
      });
    }

    const key = `movies/${id}/${kind}-${randomUUID().slice(0, 8)}.${type.ext}`;
    await this.storage.put(key, body, type.mime, body.length);

    // Single-valued kinds replace the old file (and its object).
    const replaced = kind === 'still' ? [] : await this.db.select().from(movieMedia).where(and(eq(movieMedia.movieId, id), eq(movieMedia.kind, kind)));
    await this.db.transaction(async (tx) => {
      if (replaced.length) await tx.delete(movieMedia).where(inArray(movieMedia.id, replaced.map((r) => r.id)));
      await tx.insert(movieMedia).values({
        movieId: id,
        kind,
        sourceKey: key,
        // MP4 trailers are streamed directly (the 3D screen plays progressive MP4). HLS transcoding is a later upgrade.
        ...(kind === 'trailer' ? { hlsKey: key, transcodeStatus: 'ready' as const } : {}),
        meta: { sizeBytes: body.length, mime: type.mime },
      });
    });
    await Promise.allSettled(replaced.map((r) => this.storage.delete(r.sourceKey)));
    await this.audit.log(actor, { action: 'movie.media.upload', entityType: 'movie', entityId: id, after: { kind, bytes: body.length } });
    return this.load(id);
  }

  @AdminAccess('content')
  @Delete(':id/media/:mediaId')
  @HttpCode(200)
  async removeMedia(@Param('id', ParseUUIDPipe) id: string, @Param('mediaId', ParseUUIDPipe) mediaId: string, @Actor() actor: ActorInfo): Promise<AdminMovieDetail> {
    const [row] = await this.db.select().from(movieMedia).where(and(eq(movieMedia.id, mediaId), eq(movieMedia.movieId, id)));
    if (!row) throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media not found' });
    await this.db.delete(movieMedia).where(eq(movieMedia.id, mediaId));
    await this.storage.delete(row.sourceKey).catch(() => undefined);
    await this.audit.log(actor, { action: 'movie.media.delete', entityType: 'movie', entityId: id, before: { kind: row.kind } });
    return this.load(id);
  }

  private async exists(id: string): Promise<void> {
    const [row] = await this.db.select({ id: movies.id }).from(movies).where(eq(movies.id, id));
    if (!row) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
  }

  private async load(id: string): Promise<AdminMovieDetail> {
    const [m] = await this.db.select().from(movies).where(eq(movies.id, id));
    if (!m) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
    const [media, credits] = await Promise.all([
      this.db.select().from(movieMedia).where(eq(movieMedia.movieId, id)).orderBy(asc(movieMedia.sortOrder), asc(movieMedia.createdAt)),
      this.db
        .select({ name: people.name, role: movieCredits.role, character: movieCredits.character })
        .from(movieCredits)
        .innerJoin(people, eq(people.id, movieCredits.personId))
        .where(eq(movieCredits.movieId, id))
        .orderBy(asc(movieCredits.order)),
    ]);
    return {
      id: m.id,
      slug: m.slug,
      title: m.title,
      status: m.status,
      certificate: m.certificate,
      runtimeMin: m.runtimeMin,
      languages: m.languages,
      releaseDate: m.releaseDate,
      synopsis: m.synopsis,
      genres: m.genres,
      formats: m.formats,
      media: media.map<AdminMovieMedia>((x) => ({
        id: x.id,
        kind: x.kind,
        url: this.url(x.sourceKey),
        sizeBytes: (x.meta as { sizeBytes?: number } | null)?.sizeBytes,
      })),
      credits,
    };
  }
}
