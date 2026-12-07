import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  cinemaPatchSchema,
  cinemaSchema,
  fnbPatchSchema,
  fnbSchema,
  saveLayoutSchema,
  screenPatchSchema,
  screenSchema,
  type CinemaInput,
  type CinemaRow,
  type FnbInput,
  type FnbRow,
  type LayoutVersionRow,
  type SaveLayoutInput,
  type ScreenInput,
  type ScreenRow,
} from '@cinekart/contracts';
import { bookingFnb, cinemas, cities, fnbItems, screenLayouts, screens, seats, shows, type Database } from '@cinekart/db';
import { LayoutValidationError, buildHall, validateLayout } from '@cinekart/seat-geometry';
import type { TheaterLayout } from '@cinekart/seat-geometry';
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { PartnerAccess, PartnerCtx, type PartnerContext } from '../common/access.guards';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { Roles } from '../common/auth.decorators';
import { PartnerScopeService } from '../common/partner-scope.service';
import { isUniqueViolation } from '../common/db-errors';
import { slugify } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../infra/infra.module';

const MAX_SEATS = 1500;
const MAX_ROWS = 60;

@Roles('partner_staff')
@Controller({ path: 'partner', version: '1' })
export class PartnerVenuesController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly scope: PartnerScopeService,
    private readonly audit: AuditService,
  ) {}

  // ───────── Cinemas ─────────

  @PartnerAccess()
  @Get('cities')
  async cityOptions() {
    return this.db.select({ id: cities.id, name: cities.name, state: cities.state }).from(cities).where(eq(cities.isActive, true)).orderBy(cities.name);
  }

  @PartnerAccess()
  @Get('cinemas')
  async cinemas(@PartnerCtx() ctx: PartnerContext): Promise<CinemaRow[]> {
    const allowed = this.scope.allowedCinemaIds(ctx);
    const rows = await this.db
      .select({ c: cinemas, cityName: cities.name, screenCount: sql<number>`(select count(*)::int from ${screens} where ${screens.cinemaId} = ${cinemas.id})` })
      .from(cinemas)
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(and(eq(cinemas.partnerId, ctx.partnerId), allowed ? inArray(cinemas.id, allowed) : undefined))
      .orderBy(asc(cinemas.name));
    return rows.map(({ c, cityName, screenCount }) => this.cinemaRow(c, cityName, screenCount));
  }

  @PartnerAccess('manager')
  @Post('cinemas')
  async createCinema(@PartnerCtx() ctx: PartnerContext, @Body(new ZodPipe(cinemaSchema)) body: CinemaInput, @Actor() actor: ActorInfo): Promise<CinemaRow> {
    // A staff member limited to some cinemas cannot add new ones.
    if (ctx.cinemaIds.length) throw new BadRequestException({ code: 'FORBIDDEN', message: 'Your access is limited to specific cinemas' });
    const city = await this.city(body.cityId);
    const base = slugify(body.name);
    for (let i = 0; i < 6; i++) {
      try {
        const [row] = await this.db
          .insert(cinemas)
          .values({ ...body, partnerId: ctx.partnerId, slug: i === 0 ? base : `${base}-${i + 1}`, lat: body.lat ?? null, lng: body.lng ?? null, cancelCutoffHours: body.cancelCutoffHours ?? null, cancelRefundBps: body.cancelRefundBps ?? null })
          .returning();
        await this.audit.log(actor, { action: 'cinema.create', entityType: 'cinema', entityId: row!.id, after: body });
        return this.cinemaRow(row!, city.name, 0);
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new ConflictException({ code: 'CINEMA_EXISTS', message: 'A cinema with this name already exists in that city' });
  }

  @PartnerAccess('manager')
  @Patch('cinemas/:id')
  async updateCinema(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(cinemaPatchSchema)) body: Partial<CinemaInput>, @Actor() actor: ActorInfo): Promise<CinemaRow> {
    const before = await this.scope.cinema(ctx, id);
    if (body.cityId && body.cityId !== before.cityId) await this.city(body.cityId);
    if (body.isActive === false) await this.assertNoUpcomingShows(inArray(screens.cinemaId, [id]), 'Cancel its upcoming shows before closing this cinema');
    const set: Partial<typeof cinemas.$inferInsert> = {};
    for (const k of ['name', 'cityId', 'address', 'lat', 'lng', 'amenities', 'cancelCutoffHours', 'cancelRefundBps', 'isActive'] as const) {
      if (body[k] !== undefined) (set as Record<string, unknown>)[k] = body[k];
    }
    // The slug is part of public URLs; it never changes after creation.
    if (Object.keys(set).length) await this.db.update(cinemas).set(set).where(eq(cinemas.id, id));
    await this.audit.log(actor, { action: 'cinema.update', entityType: 'cinema', entityId: id, before: { name: before.name, isActive: before.isActive }, after: body });
    const [row] = await this.db
      .select({ c: cinemas, cityName: cities.name, screenCount: sql<number>`(select count(*)::int from ${screens} where ${screens.cinemaId} = ${cinemas.id})` })
      .from(cinemas)
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(eq(cinemas.id, id));
    return this.cinemaRow(row!.c, row!.cityName, row!.screenCount);
  }

  private async city(id: string) {
    const [c] = await this.db.select().from(cities).where(and(eq(cities.id, id), eq(cities.isActive, true)));
    if (!c) throw new BadRequestException({ code: 'CITY_NOT_FOUND', message: 'Choose a valid city' });
    return c;
  }

  private cinemaRow(c: typeof cinemas.$inferSelect, cityName: string, screenCount: number): CinemaRow {
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      cityId: c.cityId,
      cityName,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      amenities: c.amenities,
      cancelCutoffHours: c.cancelCutoffHours,
      cancelRefundBps: c.cancelRefundBps,
      isActive: c.isActive,
      screenCount,
    };
  }

  private async assertNoUpcomingShows(where: ReturnType<typeof eq>, message: string): Promise<void> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .where(and(where, gt(shows.startsAt, sql`now()`), sql`${shows.status} <> 'cancelled'`));
    if ((row?.n ?? 0) > 0) throw new ConflictException({ code: 'HAS_UPCOMING_SHOWS', message: `${row!.n} upcoming shows exist. ${message}.` });
  }

  // ───────── Screens ─────────

  @PartnerAccess()
  @Get('screens')
  async screens(@PartnerCtx() ctx: PartnerContext, @Query('cinemaId') cinemaId?: string): Promise<ScreenRow[]> {
    const allowed = this.scope.allowedCinemaIds(ctx);
    const rows = await this.db
      .select({ s: screens, cinemaName: cinemas.name, seatCount: screenLayouts.seatCount })
      .from(screens)
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .leftJoin(screenLayouts, and(eq(screenLayouts.screenId, screens.id), eq(screenLayouts.version, screens.activeLayoutVersion)))
      .where(and(eq(cinemas.partnerId, ctx.partnerId), allowed ? inArray(cinemas.id, allowed) : undefined, cinemaId && /^[0-9a-f-]{36}$/.test(cinemaId) ? eq(cinemas.id, cinemaId) : undefined))
      .orderBy(asc(cinemas.name), asc(screens.name));
    return rows.map((r) => this.screenRow(r.s, r.cinemaName, r.seatCount));
  }

  @PartnerAccess('manager')
  @Post('cinemas/:cinemaId/screens')
  async createScreen(@PartnerCtx() ctx: PartnerContext, @Param('cinemaId', ParseUUIDPipe) cinemaId: string, @Body(new ZodPipe(screenSchema)) body: ScreenInput, @Actor() actor: ActorInfo): Promise<ScreenRow> {
    const cinema = await this.scope.cinema(ctx, cinemaId);
    const [dupe] = await this.db.select({ id: screens.id }).from(screens).where(and(eq(screens.cinemaId, cinemaId), sql`lower(${screens.name}) = lower(${body.name})`));
    if (dupe) throw new ConflictException({ code: 'SCREEN_EXISTS', message: 'This cinema already has a screen with that name' });
    const [row] = await this.db.insert(screens).values({ ...body, cinemaId, defaultPrices: body.defaultPrices ?? null }).returning();
    await this.audit.log(actor, { action: 'screen.create', entityType: 'screen', entityId: row!.id, after: body });
    return this.screenRow(row!, cinema.name, null);
  }

  @PartnerAccess('manager')
  @Patch('screens/:id')
  async updateScreen(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(screenPatchSchema)) body: Partial<ScreenInput>, @Actor() actor: ActorInfo): Promise<ScreenRow> {
    const before = await this.scope.screen(ctx, id);
    if (body.name && body.name.toLowerCase() !== before.name.toLowerCase()) {
      const [dupe] = await this.db.select({ id: screens.id }).from(screens).where(and(eq(screens.cinemaId, before.cinemaId), sql`lower(${screens.name}) = lower(${body.name})`));
      if (dupe) throw new ConflictException({ code: 'SCREEN_EXISTS', message: 'This cinema already has a screen with that name' });
    }
    if (body.isActive === false) await this.assertNoUpcomingShows(eq(screens.id, id), 'Cancel them before closing this screen');
    const set: Partial<typeof screens.$inferInsert> = {};
    for (const k of ['name', 'formats', 'cleaningBufferMin', 'defaultPrices', 'isActive'] as const) {
      if (body[k] !== undefined) (set as Record<string, unknown>)[k] = body[k];
    }
    if (Object.keys(set).length) await this.db.update(screens).set(set).where(eq(screens.id, id));
    await this.audit.log(actor, { action: 'screen.update', entityType: 'screen', entityId: id, before: { name: before.name, isActive: before.isActive }, after: body });
    return this.screenById(ctx, id);
  }

  private async screenById(ctx: PartnerContext, id: string): Promise<ScreenRow> {
    await this.scope.screen(ctx, id);
    const [r] = await this.db
      .select({ s: screens, cinemaName: cinemas.name, seatCount: screenLayouts.seatCount })
      .from(screens)
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .leftJoin(screenLayouts, and(eq(screenLayouts.screenId, screens.id), eq(screenLayouts.version, screens.activeLayoutVersion)))
      .where(eq(screens.id, id));
    return this.screenRow(r!.s, r!.cinemaName, r!.seatCount);
  }

  private screenRow(s: typeof screens.$inferSelect, cinemaName: string, seatCount: number | null): ScreenRow {
    return {
      id: s.id,
      cinemaId: s.cinemaId,
      cinemaName,
      name: s.name,
      formats: s.formats,
      cleaningBufferMin: s.cleaningBufferMin,
      defaultPrices: s.defaultPrices as ScreenRow['defaultPrices'],
      isActive: s.isActive,
      activeLayoutVersion: s.activeLayoutVersion,
      seatCount,
    };
  }

  // ───────── Seat layouts ─────────

  @PartnerAccess()
  @Get('screens/:id/layout')
  async getLayout(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Query('version') version?: string): Promise<{ layout: TheaterLayout | null; version: number | null; versions: LayoutVersionRow[] }> {
    const screen = await this.scope.screen(ctx, id);
    const versions = await this.db.select().from(screenLayouts).where(eq(screenLayouts.screenId, id)).orderBy(desc(screenLayouts.version));
    const wanted = version ? Number(version) : screen.activeLayoutVersion;
    const found = versions.find((v) => v.version === wanted);
    return {
      layout: found?.layout ?? null,
      version: found?.version ?? null,
      versions: versions.map((v) => ({ version: v.version, seatCount: v.seatCount, createdAt: v.createdAt.toISOString(), isActive: v.version === screen.activeLayoutVersion })),
    };
  }

  /**
   * Saves a new immutable layout version and makes it current. Existing shows keep the version they were
   * scheduled with, so sold seats never move; only shows scheduled afterwards use the new layout.
   */
  @PartnerAccess('manager')
  @Post('screens/:id/layout')
  async saveLayout(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(saveLayoutSchema)) body: SaveLayoutInput, @Actor() actor: ActorInfo): Promise<{ version: number; seatCount: number }> {
    await this.scope.screen(ctx, id);
    const draft = body.layout;
    if (!Array.isArray(draft.rows) || draft.rows.length > MAX_ROWS) throw new BadRequestException({ code: 'LAYOUT_INVALID', message: `A layout can have at most ${MAX_ROWS} rows` });
    for (const row of draft.rows) {
      if (!Array.isArray(row.seats)) throw new BadRequestException({ code: 'LAYOUT_INVALID', message: 'Each row needs a seats list' });
      for (const seat of row.seats) {
        if (!Number.isInteger(seat.col) || seat.col < 0 || seat.col > 200) throw new BadRequestException({ code: 'LAYOUT_INVALID', message: `Seat ${seat.id} has an invalid column` });
      }
    }
    const total = draft.rows.reduce((n, r) => n + r.seats.length, 0);
    if (total < 1 || total > MAX_SEATS) throw new BadRequestException({ code: 'LAYOUT_INVALID', message: `A screen needs between 1 and ${MAX_SEATS} seats` });

    // Retry once if two saves race for the same version number.
    for (let attempt = 0; attempt < 2; attempt++) {
      const [{ v } = { v: 0 }] = await this.db.select({ v: sql<number>`coalesce(max(${screenLayouts.version}), 0)::int` }).from(screenLayouts).where(eq(screenLayouts.screenId, id));
      const version = v + 1;
      const layout: TheaterLayout = { ...draft, version };
      try {
        validateLayout(layout);
      } catch (e) {
        if (e instanceof LayoutValidationError) throw new BadRequestException({ code: 'LAYOUT_INVALID', message: e.issues[0] ?? 'Invalid layout', details: e.issues });
        throw e;
      }
      const hall = buildHall(layout);
      try {
        await this.db.transaction(async (tx) => {
          await tx.insert(screenLayouts).values({ screenId: id, version, layout, seatCount: hall.seats.length, publishedAt: new Date(), createdBy: actor.id });
          await tx.insert(seats).values(
            hall.seats.map((s) => ({
              screenId: id,
              layoutVersion: version,
              seatKey: s.id,
              rowLabel: s.rowLabel,
              number: s.number,
              type: s.type,
              x: s.position.x,
              y: s.position.y,
              z: s.position.z,
              viewScore: s.score.toFixed(1),
            })),
          );
          await tx.update(screens).set({ activeLayoutVersion: version }).where(eq(screens.id, id));
        });
      } catch (e) {
        if (isUniqueViolation(e) && attempt === 0) continue;
        throw e;
      }
      await this.audit.log(actor, { action: 'screen.layout', entityType: 'screen', entityId: id, after: { version, seats: hall.seats.length } });
      return { version, seatCount: hall.seats.length };
    }
    throw new ConflictException({ code: 'LAYOUT_CONFLICT', message: 'Someone else saved a layout at the same time. Reload and try again.' });
  }

  // ───────── Food & beverage ─────────

  @PartnerAccess()
  @Get('cinemas/:cinemaId/fnb')
  async listFnb(@PartnerCtx() ctx: PartnerContext, @Param('cinemaId', ParseUUIDPipe) cinemaId: string): Promise<FnbRow[]> {
    await this.scope.cinema(ctx, cinemaId);
    const rows = await this.db.select().from(fnbItems).where(eq(fnbItems.cinemaId, cinemaId)).orderBy(asc(fnbItems.name));
    return rows.map(this.fnbRow);
  }

  @PartnerAccess('manager')
  @Post('cinemas/:cinemaId/fnb')
  async createFnb(@PartnerCtx() ctx: PartnerContext, @Param('cinemaId', ParseUUIDPipe) cinemaId: string, @Body(new ZodPipe(fnbSchema)) body: FnbInput, @Actor() actor: ActorInfo): Promise<FnbRow> {
    await this.scope.cinema(ctx, cinemaId);
    const [row] = await this.db.insert(fnbItems).values({ ...body, cinemaId, description: body.description ?? null }).returning();
    await this.audit.log(actor, { action: 'fnb.create', entityType: 'fnb_item', entityId: row!.id, after: body });
    return this.fnbRow(row!);
  }

  @PartnerAccess('manager')
  @Patch('fnb/:id')
  async updateFnb(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(fnbPatchSchema)) body: Partial<FnbInput>, @Actor() actor: ActorInfo): Promise<FnbRow> {
    await this.fnbItem(ctx, id);
    const set: Partial<typeof fnbItems.$inferInsert> = {};
    for (const k of ['name', 'description', 'pricePaise', 'isVeg', 'isAvailable'] as const) {
      if (body[k] !== undefined) (set as Record<string, unknown>)[k] = body[k];
    }
    if (Object.keys(set).length) await this.db.update(fnbItems).set(set).where(eq(fnbItems.id, id));
    await this.audit.log(actor, { action: 'fnb.update', entityType: 'fnb_item', entityId: id, after: body });
    return this.fnbRow((await this.fnbItem(ctx, id)));
  }

  @PartnerAccess('manager')
  @Delete('fnb/:id')
  @HttpCode(200)
  async deleteFnb(@PartnerCtx() ctx: PartnerContext, @Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    const item = await this.fnbItem(ctx, id);
    const [used] = await this.db.select({ n: sql<number>`count(*)::int` }).from(bookingFnb).where(eq(bookingFnb.fnbItemId, id));
    if ((used?.n ?? 0) > 0) throw new ConflictException({ code: 'FNB_USED', message: 'This item is on past orders. Mark it unavailable instead of deleting it.' });
    await this.db.delete(fnbItems).where(eq(fnbItems.id, id));
    await this.audit.log(actor, { action: 'fnb.delete', entityType: 'fnb_item', entityId: id, before: { name: item.name } });
    return { ok: true };
  }

  private async fnbItem(ctx: PartnerContext, id: string) {
    const [row] = await this.db.select({ item: fnbItems, cinemaId: cinemas.id }).from(fnbItems).innerJoin(cinemas, eq(cinemas.id, fnbItems.cinemaId)).where(and(eq(fnbItems.id, id), eq(cinemas.partnerId, ctx.partnerId)));
    if (!row || (ctx.cinemaIds.length && !ctx.cinemaIds.includes(row.cinemaId))) throw new NotFoundException({ code: 'FNB_NOT_FOUND', message: 'Menu item not found' });
    return row.item;
  }

  private fnbRow = (f: typeof fnbItems.$inferSelect): FnbRow => ({ id: f.id, cinemaId: f.cinemaId, name: f.name, description: f.description, pricePaise: f.pricePaise, isVeg: f.isVeg, isAvailable: f.isAvailable });
}
