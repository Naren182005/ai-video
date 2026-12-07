import { Controller, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { City, Offer, VenueDetail, VenueSummary } from '@cinekart/contracts';
import { cinemas, cities, coupons, movies, screens, showSeatPrices, shows, type Database } from '@cinekart/db';
import { and, asc, eq, gt, inArray, isNull, lte, min, or, sql } from 'drizzle-orm';
import { CatalogService } from '../catalog/catalog.service';
import { Public } from '../common/auth.decorators';
import { DB } from '../infra/infra.module';

@Public()
@Controller({ path: 'cities', version: '1' })
export class VenuesController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=3600')
  list(): Promise<City[]> {
    return this.db
      .select({ id: cities.id, name: cities.name, slug: cities.slug, state: cities.state })
      .from(cities)
      .where(eq(cities.isActive, true))
      .orderBy(asc(cities.name));
  }
}

/** Public cinema directory and promotions. */
@Public()
@Controller({ version: '1' })
export class PublicVenuesController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly catalog: CatalogService,
  ) {}

  private summaryCols() {
    return {
      id: cinemas.id,
      name: cinemas.name,
      address: cinemas.address,
      citySlug: cities.slug,
      amenities: cinemas.amenities,
      lat: cinemas.lat,
      lng: cinemas.lng,
      cancelCutoffHours: cinemas.cancelCutoffHours,
      cancelRefundBps: cinemas.cancelRefundBps,
    };
  }

  @Get('venues')
  @Header('Cache-Control', 'public, max-age=60')
  async venues(@Query('city') city?: string): Promise<VenueSummary[]> {
    const rows = await this.db
      .select(this.summaryCols())
      .from(cinemas)
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(and(eq(cinemas.isActive, true), city ? eq(cities.slug, city) : undefined))
      .orderBy(asc(cinemas.name));
    if (!rows.length) return [];
    const counts = await this.db
      .select({ cinemaId: screens.cinemaId, n: sql<number>`count(distinct ${shows.movieId})::int` })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .where(and(inArray(screens.cinemaId, rows.map((r) => r.id)), inArray(shows.status, ['scheduled', 'on_sale']), gt(shows.startsAt, new Date())))
      .groupBy(screens.cinemaId);
    const by = new Map(counts.map((c) => [c.cinemaId, c.n]));
    return rows.map((r) => ({ ...r, filmsNow: by.get(r.id) ?? 0 }));
  }

  @Get('venues/:id')
  @Header('Cache-Control', 'public, max-age=30')
  async venue(@Param('id', ParseUUIDPipe) id: string): Promise<VenueDetail> {
    const [row] = await this.db
      .select(this.summaryCols())
      .from(cinemas)
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(and(eq(cinemas.id, id), eq(cinemas.isActive, true)));
    if (!row) throw new NotFoundException('Cinema not found');
    const now = new Date();
    const horizon = new Date(now.getTime() + 3 * 86_400_000);
    const list = await this.db
      .select({
        id: shows.id,
        movieId: shows.movieId,
        startsAt: shows.startsAt,
        format: shows.format,
        language: shows.language,
        screen: screens.name,
        minPrice: min(showSeatPrices.pricePaise),
      })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .leftJoin(showSeatPrices, eq(showSeatPrices.showId, shows.id))
      .where(and(eq(screens.cinemaId, id), inArray(shows.status, ['scheduled', 'on_sale']), gt(shows.startsAt, now), lte(shows.startsAt, horizon)))
      .groupBy(shows.id, screens.name)
      .orderBy(asc(shows.startsAt));
    const movieIds = [...new Set(list.map((s) => s.movieId))];
    const summaries = movieIds.length ? await this.catalog.byIds(movieIds) : [];
    const films = summaries.map((m) => ({
      slug: m.slug,
      title: m.title,
      certificate: m.certificate,
      posterUrl: m.posterUrl,
      genres: m.genres,
      shows: list
        .filter((s) => s.movieId === m.id)
        .map((s) => ({ id: s.id, startsAt: s.startsAt.toISOString(), format: String(s.format), language: s.language, screen: s.screen, minPricePaise: s.minPrice ?? 0 })),
    }));
    return { ...row, filmsNow: films.length, films };
  }

  /** Currently valid coupons. Targeting rules stay private; checkout enforces them. */
  @Get('offers')
  @Header('Cache-Control', 'public, max-age=60')
  async offers(): Promise<Offer[]> {
    const now = new Date();
    const rows = await this.db
      .select()
      .from(coupons)
      .where(and(eq(coupons.isActive, true), lte(coupons.startsAt, now), gt(coupons.endsAt, now), or(isNull(coupons.usageLimit), sql`${coupons.usedCount} < ${coupons.usageLimit}`)))
      .orderBy(asc(coupons.endsAt));
    return rows.map((c) => ({
      code: c.code,
      description: c.description,
      discountType: String(c.discountType),
      value: c.value,
      maxDiscountPaise: c.maxDiscountPaise,
      minOrderPaise: c.minOrderPaise,
      endsAt: c.endsAt.toISOString(),
    }));
  }
}
