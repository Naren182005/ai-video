import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  bulkShowsSchema,
  createShowSchema,
  patchShowSchema,
  seatBlockSchema,
  showsQuery,
  type BulkShowsInput,
  type BulkShowsResult,
  type CreateShowInput,
  type PatchShowInput,
  type SchedulableMovie,
  type SeatBlockInput,
  type SeatPrices,
  type ShowDetailPartner,
  type ShowRow,
  type ShowsQuery,
} from '@cinekart/contracts';
import { bookingSeats, cinemas, movieMedia, movies, screenLayouts, screens, seatBlocks, shows, showSeatPrices, type Database } from '@cinekart/db';
import type { SeatType, TheaterLayout } from '@cinekart/seat-geometry';
import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { PartnerAccess, PartnerCtx, type PartnerContext } from '../common/access.guards';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { Roles } from '../common/auth.decorators';
import { isExclusionViolation } from '../common/db-errors';
import { PartnerScopeService } from '../common/partner-scope.service';
import { istDayRange } from '../common/time';
import { ZodPipe } from '../common/zod.pipe';
import { ENV, type Env } from '../config/env';
import { DB } from '../infra/infra.module';
import { InventoryService } from '../inventory/inventory.service';

const IST = 330 * 60_000;
const MAX_ADVANCE_DAYS = 90;
const MAX_BULK_CANDIDATES = 400;
const MAX_LIST_DAYS = 62;

type Screen = typeof screens.$inferSelect & { cinemaId: string };
type Movie = typeof movies.$inferSelect;

const typesIn = (layout: TheaterLayout): SeatType[] => [...new Set(layout.rows.flatMap((r) => r.seats.map((s) => s.type)))];

@Roles('partner_staff')
@Controller({ path: 'partner', version: '1' })
export class PartnerShowsController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly scope: PartnerScopeService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  @PartnerAccess()
  @Get('schedulable-movies')
  async schedulable(): Promise<SchedulableMovie[]> {
    const rows = await this.db.select().from(movies).where(inArray(movies.status, ['now_showing', 'coming_soon'])).orderBy(asc(movies.title));
    const posters = rows.length ? await this.db.select().from(movieMedia).where(and(inArray(movieMedia.movieId, rows.map((r) => r.id)), eq(movieMedia.kind, 'poster'))) : [];
    return rows.map((m) => {
      const p = posters.find((x) => x.movieId === m.id);
      return { id: m.id, title: m.title, runtimeMin: m.runtimeMin, languages: m.languages, formats: m.formats, status: m.status, posterUrl: p ? `${this.env.MEDIA_PUBLIC_URL}/${p.sourceKey}` : null };
    });
  }

  @PartnerAccess()
  @Get('shows')
  async list(@PartnerCtx() ctx: PartnerContext, @Query(new ZodPipe(showsQuery)) q: ShowsQuery): Promise<ShowRow[]> {
    const start = istDayRange(q.from).start;
    const end = istDayRange(q.to).end;
    if (end <= start) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'End date must be on or after the start date' });
    if (end.getTime() - start.getTime() > MAX_LIST_DAYS * 86_400_000) throw new BadRequestException({ code: 'RANGE_TOO_LARGE', message: `Pick at most ${MAX_LIST_DAYS} days` });
    const allowed = this.scope.allowedCinemaIds(ctx);
    const rows = await this.db
      .select({
        show: shows,
        screenName: screens.name,
        cinemaId: cinemas.id,
        cinemaName: cinemas.name,
        movieTitle: movies.title,
        capacity: screenLayouts.seatCount,
        sold: sql<number>`(select count(*)::int from ${bookingSeats} bs where bs.show_id = ${shows.id} and bs.status = 'confirmed')`,
      })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screenLayouts, and(eq(screenLayouts.screenId, shows.screenId), eq(screenLayouts.version, shows.layoutVersion)))
      .where(
        and(
          eq(cinemas.partnerId, ctx.partnerId),
          gte(shows.startsAt, start),
          lt(shows.startsAt, end),
          allowed ? inArray(cinemas.id, allowed) : undefined,
          q.screenId ? eq(shows.screenId, q.screenId) : undefined,
          q.cinemaId ? eq(cinemas.id, q.cinemaId) : undefined,
          q.movieId ? eq(shows.movieId, q.movieId) : undefined,
        ),
      )
      .orderBy(asc(shows.startsAt));
    const prices = rows.length ? await this.db.select().from(showSeatPrices).where(inArray(showSeatPrices.showId, rows.map((r) => r.show.id))) : [];
    return rows.map((r) => this.row(r, prices.filter((p) => p.showId === r.show.id)));
  }

  @PartnerAccess()
  @Get('shows/:id')
  async detail(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string): Promise<ShowDetailPartner> {
    await this.scope.show(ctx, id);
    return this.loadDetail(id);
  }

  @PartnerAccess('manager')
  @Post('shows')
  async create(@PartnerCtx() ctx: PartnerContext, @Body(new ZodPipe(createShowSchema)) body: CreateShowInput, @Actor() actor: ActorInfo): Promise<ShowDetailPartner> {
    const { screen, movie, layout } = await this.prepare(ctx, body);
    const startsAt = new Date(body.startsAt);
    const problem = this.timeProblem(startsAt);
    if (problem) throw new BadRequestException({ code: 'BAD_START_TIME', message: problem });
    const id = await this.insert(screen, movie, layout, body, startsAt, body.bookingOpensAt ? new Date(body.bookingOpensAt) : null);
    if (!id) throw new ConflictException({ code: 'SHOW_OVERLAP', message: 'This overlaps another show on the same screen (including the cleaning break). Pick a later time.' });
    await this.audit.log(actor, { action: 'show.create', entityType: 'show', entityId: id, after: { screenId: body.screenId, movieId: body.movieId, startsAt: body.startsAt } });
    return this.loadDetail(id);
  }

  /** Creates the same show at several times across a date range. Slots that clash are skipped and reported, not fatal. */
  @PartnerAccess('manager')
  @Post('shows/bulk')
  @HttpCode(200)
  async bulk(@PartnerCtx() ctx: PartnerContext, @Body(new ZodPipe(bulkShowsSchema)) body: BulkShowsInput, @Actor() actor: ActorInfo): Promise<BulkShowsResult> {
    const { screen, movie, layout } = await this.prepare(ctx, body);
    const from = Date.parse(`${body.fromDate}T00:00:00Z`);
    const to = Date.parse(`${body.toDate}T00:00:00Z`);
    const days = Math.round((to - from) / 86_400_000) + 1;
    if (days > 31) throw new BadRequestException({ code: 'RANGE_TOO_LARGE', message: 'Schedule at most 31 days at a time' });

    const times = [...new Set(body.times)].sort();
    const candidates: Date[] = [];
    for (let i = 0; i < days; i++) {
      const day = new Date(from + i * 86_400_000);
      const weekday = (day.getUTCDay() + 6) % 7; // Monday = 0
      if (!body.weekdays.includes(weekday)) continue;
      for (const t of times) {
        const [h, m] = t.split(':').map(Number) as [number, number];
        candidates.push(new Date(day.getTime() + (h * 60 + m) * 60_000 - IST));
      }
    }
    if (!candidates.length) throw new BadRequestException({ code: 'NOTHING_TO_SCHEDULE', message: 'No dates match the weekdays you chose' });
    if (candidates.length > MAX_BULK_CANDIDATES) throw new BadRequestException({ code: 'RANGE_TOO_LARGE', message: `That is ${candidates.length} shows. Schedule at most ${MAX_BULK_CANDIDATES} at once.` });

    const result: BulkShowsResult = { created: 0, skipped: [] };
    for (const startsAt of candidates) {
      const problem = this.timeProblem(startsAt);
      if (problem) {
        result.skipped.push({ startsAt: startsAt.toISOString(), reason: problem });
        continue;
      }
      const id = await this.insert(screen, movie, layout, body, startsAt, null);
      if (id) result.created += 1;
      else result.skipped.push({ startsAt: startsAt.toISOString(), reason: 'Overlaps another show on this screen' });
    }
    await this.audit.log(actor, { action: 'show.bulk', entityType: 'screen', entityId: screen.id, after: { movieId: body.movieId, from: body.fromDate, to: body.toDate, created: result.created, skipped: result.skipped.length } });
    return result;
  }

  @PartnerAccess('manager')
  @Patch('shows/:id')
  async patch(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchShowSchema)) body: PatchShowInput, @Actor() actor: ActorInfo): Promise<ShowDetailPartner> {
    const show = await this.scope.show(ctx, id);
    if (show.status === 'cancelled' || show.startsAt <= new Date()) throw new ConflictException({ code: 'SHOW_LOCKED', message: 'Shows that have started or been cancelled cannot be edited' });
    const layout = await this.layoutOf(show.screenId, show.layoutVersion);
    if (body.prices) this.assertPrices(body.prices, layout);
    await this.db.transaction(async (tx) => {
      const set: Partial<typeof shows.$inferInsert> = {};
      if (body.language) set.language = body.language;
      if (body.bookingOpensAt !== undefined) set.bookingOpensAt = body.bookingOpensAt ? new Date(body.bookingOpensAt) : null;
      if (Object.keys(set).length) await tx.update(shows).set(set).where(eq(shows.id, id));
      if (body.prices) {
        // Price changes affect only new bookings; confirmed bookings keep the price they paid (stored per booking seat).
        for (const t of typesIn(layout)) {
          await tx.insert(showSeatPrices).values({ showId: id, seatType: t, pricePaise: body.prices[t]! }).onConflictDoUpdate({ target: [showSeatPrices.showId, showSeatPrices.seatType], set: { pricePaise: body.prices[t]! } });
        }
      }
    });
    await this.audit.log(actor, { action: 'show.update', entityType: 'show', entityId: id, after: body });
    return this.loadDetail(id);
  }

  @PartnerAccess('manager')
  @Post('shows/:id/cancel')
  @HttpCode(200)
  async cancel(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo): Promise<ShowDetailPartner> {
    const show = await this.scope.show(ctx, id);
    if (show.status === 'cancelled') return this.loadDetail(id);
    await this.db.transaction(async (tx) => {
      await tx.select().from(shows).where(eq(shows.id, id)).for('update');
      const [live] = await tx.select({ n: sql<number>`count(*)::int` }).from(bookingSeats).where(and(eq(bookingSeats.showId, id), inArray(bookingSeats.status, ['pending', 'confirmed'])));
      if ((live?.n ?? 0) > 0) {
        // Refunds are issued by the platform; a partner cancelling under paying customers must go through support.
        throw new ConflictException({ code: 'SHOW_HAS_BOOKINGS', message: `${live!.n} seats are booked or being paid for. Contact CineKart support to cancel with refunds.` });
      }
      await tx.update(shows).set({ status: 'cancelled' }).where(and(eq(shows.id, id), sql`${shows.status} <> 'cancelled'`));
    });
    await this.audit.log(actor, { action: 'show.cancel', entityType: 'show', entityId: id, before: { status: show.status } });
    return this.loadDetail(id);
  }

  @PartnerAccess('manager')
  @Post('shows/:id/blocks')
  @HttpCode(200)
  async block(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(seatBlockSchema)) body: SeatBlockInput, @Actor() actor: ActorInfo): Promise<ShowDetailPartner> {
    const show = await this.scope.show(ctx, id);
    if (show.status === 'cancelled' || show.startsAt <= new Date()) throw new ConflictException({ code: 'SHOW_LOCKED', message: 'Seats cannot be changed on a show that has started or been cancelled' });
    const layout = await this.layoutOf(show.screenId, show.layoutVersion);
    const valid = new Set(layout.rows.flatMap((r) => r.seats.map((s) => s.id)));
    const keys = [...new Set(body.seatKeys)];
    const unknown = keys.filter((k) => !valid.has(k));
    if (unknown.length) throw new BadRequestException({ code: 'UNKNOWN_SEATS', message: `Not seats of this screen: ${unknown.slice(0, 5).join(', ')}` });
    await this.db.transaction(async (tx) => {
      const [locked] = await tx.select().from(shows).where(eq(shows.id, id)).for('update');
      if (!locked || locked.status === 'cancelled' || locked.startsAt <= new Date()) throw new ConflictException('This show is closed.');
      const taken = await tx
        .select({ seatKey: bookingSeats.seatKey })
        .from(bookingSeats)
        .where(and(eq(bookingSeats.showId, id), inArray(bookingSeats.seatKey, keys), inArray(bookingSeats.status, ['pending', 'confirmed'])));
      if (taken.length) throw new ConflictException({ code: 'SEATS_TAKEN', message: `Already booked or being paid for: ${taken.map((t) => t.seatKey).join(', ')}` });
      await tx.insert(seatBlocks).values(keys.map((seatKey) => ({ showId: id, seatKey, reason: body.reason, blockedBy: ctx.userId }))).onConflictDoUpdate({ target: [seatBlocks.showId, seatBlocks.seatKey], set: { reason: body.reason, blockedBy: ctx.userId } });
    });
    await this.audit.log(actor, { action: 'show.block', entityType: 'show', entityId: id, after: { seats: keys, reason: body.reason } });
    return this.loadDetail(id);
  }

  @PartnerAccess('manager')
  @Post('shows/:id/unblock')
  @HttpCode(200)
  async unblock(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: { seatKeys?: string[] }, @Actor() actor: ActorInfo): Promise<ShowDetailPartner> {
    await this.scope.show(ctx, id);
    const keys = Array.isArray(body?.seatKeys) ? body.seatKeys.filter((k): k is string => typeof k === 'string').slice(0, 200) : [];
    if (!keys.length) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Choose seats to release' });
    await this.db.delete(seatBlocks).where(and(eq(seatBlocks.showId, id), inArray(seatBlocks.seatKey, keys)));
    await this.audit.log(actor, { action: 'show.unblock', entityType: 'show', entityId: id, after: { seats: keys } });
    return this.loadDetail(id);
  }

  // ───────── helpers ─────────

  /** Everything that must be true before a show can be created, whether single or bulk. */
  private async prepare(ctx: PartnerContext, body: CreateShowInput | BulkShowsInput): Promise<{ screen: Screen; movie: Movie; layout: TheaterLayout }> {
    if (ctx.partnerStatus !== 'active') {
      throw new ForbiddenException({ code: 'PARTNER_NOT_ACTIVE', message: 'Your company must be approved before you can schedule shows. Complete verification first.' });
    }
    const screen = await this.scope.screen(ctx, body.screenId);
    const [cinema] = await this.db.select({ isActive: cinemas.isActive }).from(cinemas).where(eq(cinemas.id, screen.cinemaId));
    if (!screen.isActive || !cinema?.isActive) throw new ConflictException({ code: 'SCREEN_INACTIVE', message: 'This screen or its cinema is closed' });
    if (screen.activeLayoutVersion == null) throw new ConflictException({ code: 'NO_LAYOUT', message: 'Design the seat layout for this screen before scheduling shows' });

    const [movie] = await this.db.select().from(movies).where(eq(movies.id, body.movieId));
    if (!movie || !['now_showing', 'coming_soon'].includes(movie.status)) throw new BadRequestException({ code: 'MOVIE_NOT_SCHEDULABLE', message: 'This movie is not available for scheduling' });
    if (!movie.languages.includes(body.language)) throw new BadRequestException({ code: 'BAD_LANGUAGE', message: `${movie.title} is available in ${movie.languages.join(', ')}` });
    if (!screen.formats.includes(body.format)) throw new BadRequestException({ code: 'BAD_FORMAT', message: `This screen supports ${screen.formats.join(', ')}` });
    if (movie.formats.length && !movie.formats.includes(body.format)) throw new BadRequestException({ code: 'BAD_FORMAT', message: `${movie.title} is available in ${movie.formats.join(', ')}` });

    const layout = await this.layoutOf(screen.id, screen.activeLayoutVersion);
    this.assertPrices(body.prices, layout);
    return { screen, movie, layout };
  }

  private assertPrices(prices: SeatPrices, layout: TheaterLayout): void {
    const missing = typesIn(layout).filter((t) => prices[t] == null);
    if (missing.length) throw new BadRequestException({ code: 'PRICES_MISSING', message: `Set a price for: ${missing.join(', ')}` });
  }

  private timeProblem(startsAt: Date): string | null {
    const now = Date.now();
    if (startsAt.getTime() <= now + 15 * 60_000) return 'Start time must be at least 15 minutes from now';
    if (startsAt.getTime() > now + MAX_ADVANCE_DAYS * 86_400_000) return `Shows can be scheduled at most ${MAX_ADVANCE_DAYS} days ahead`;
    return null;
  }

  /** Returns the new show id, or null if it overlaps another show (enforced by the database, not by a racy pre-check). */
  private async insert(screen: Screen, movie: Movie, layout: TheaterLayout, input: { language: string; format: string; adMinutes: number; prices: SeatPrices }, startsAt: Date, opensAt: Date | null): Promise<string | null> {
    const endsAt = new Date(startsAt.getTime() + (movie.runtimeMin + input.adMinutes) * 60_000);
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(shows)
          .values({
            screenId: screen.id,
            movieId: movie.id,
            layoutVersion: screen.activeLayoutVersion!,
            language: input.language,
            format: input.format,
            startsAt,
            endsAt,
            bufferMin: screen.cleaningBufferMin,
            bookingOpensAt: opensAt,
            status: 'on_sale',
          })
          .returning({ id: shows.id });
        await tx.insert(showSeatPrices).values(typesIn(layout).map((t) => ({ showId: row!.id, seatType: t, pricePaise: input.prices[t]! })));
        return row!.id;
      });
    } catch (e) {
      if (isExclusionViolation(e)) return null;
      throw e;
    }
  }

  private async layoutOf(screenId: string, version: number): Promise<TheaterLayout> {
    const [row] = await this.db.select({ layout: screenLayouts.layout }).from(screenLayouts).where(and(eq(screenLayouts.screenId, screenId), eq(screenLayouts.version, version)));
    return row!.layout;
  }

  private row(
    r: { show: typeof shows.$inferSelect; screenName: string; cinemaId: string; cinemaName: string; movieTitle: string; capacity: number; sold: number },
    prices: { seatType: string; pricePaise: number }[],
  ): ShowRow {
    return {
      id: r.show.id,
      screenId: r.show.screenId,
      screenName: r.screenName,
      cinemaId: r.cinemaId,
      cinemaName: r.cinemaName,
      movieId: r.show.movieId,
      movieTitle: r.movieTitle,
      language: r.show.language,
      format: r.show.format,
      startsAt: r.show.startsAt.toISOString(),
      endsAt: r.show.endsAt.toISOString(),
      status: r.show.status,
      sold: r.sold,
      capacity: r.capacity,
      prices: Object.fromEntries(prices.map((p) => [p.seatType, p.pricePaise])) as SeatPrices,
    };
  }

  private async loadDetail(id: string): Promise<ShowDetailPartner> {
    const [r] = await this.db
      .select({
        show: shows,
        screenName: screens.name,
        cinemaId: cinemas.id,
        cinemaName: cinemas.name,
        movieTitle: movies.title,
        layout: screenLayouts.layout,
        capacity: screenLayouts.seatCount,
        sold: sql<number>`(select count(*)::int from ${bookingSeats} bs where bs.show_id = ${shows.id} and bs.status = 'confirmed')`,
      })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screenLayouts, and(eq(screenLayouts.screenId, shows.screenId), eq(screenLayouts.version, shows.layoutVersion)))
      .where(eq(shows.id, id));
    const [prices, blocks, states] = await Promise.all([
      this.db.select().from(showSeatPrices).where(eq(showSeatPrices.showId, id)),
      this.db.select({ seatKey: seatBlocks.seatKey, reason: seatBlocks.reason }).from(seatBlocks).where(eq(seatBlocks.showId, id)),
      this.inventory.unavailableSeats(id, r!.layout.rows.flatMap((x) => x.seats.map((s) => s.id))),
    ]);
    return { ...this.row(r!, prices), layout: r!.layout, seatStates: states, blocks };
  }
}
