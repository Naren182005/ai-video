import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CinemaShowtimes, MovieShowsQuery, SeatMap, ShowDetail, ShowtimeSummary, TonightShow } from '@cinekart/contracts';
import {
  bookingSeats,
  cinemas,
  cities,
  movies,
  screenLayouts,
  screens,
  shows,
  showSeatPrices,
  type Database,
} from '@cinekart/db';
import type { SeatType } from '@cinekart/seat-geometry';
import { and, asc, count, eq, gt, gte, inArray, isNull, lt, lte, max, min, ne, or, sql } from 'drizzle-orm';
import { CatalogService } from '../catalog/catalog.service';
import { istDayRange } from '../common/time';
import { DB } from '../infra/infra.module';
import { ENV, type Env } from '../config/env';
import { InventoryService } from '../inventory/inventory.service';

const FILLING_FAST_RATIO = 0.7;

@Injectable()
export class ShowsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly catalog: CatalogService,
    private readonly inventory: InventoryService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The next bookable shows in a city (next ~12 hours), soonest first, one per movie and cinema. */
  async tonight(citySlug: string, limit = 12): Promise<TonightShow[]> {
    const rows = await this.db
      .select({
        showId: shows.id,
        startsAt: shows.startsAt,
        language: shows.language,
        format: shows.format,
        status: shows.status,
        seatCount: screenLayouts.seatCount,
        movie: movies,
        cinemaName: cinemas.name,
      })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(screenLayouts, and(eq(screenLayouts.screenId, shows.screenId), eq(screenLayouts.version, shows.layoutVersion)))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(
        and(
          eq(cities.slug, citySlug),
          gt(shows.startsAt, sql`now() + interval '20 minutes'`),
          lt(shows.startsAt, sql`now() + interval '12 hours'`),
          eq(shows.status, 'on_sale'),
          or(isNull(shows.bookingOpensAt), lte(shows.bookingOpensAt, sql`now()`)),
        ),
      )
      .orderBy(asc(shows.startsAt))
      .limit(120);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.showId);
    const [prices, sold, posters] = await Promise.all([
      this.db.select({ showId: showSeatPrices.showId, lo: min(showSeatPrices.pricePaise) }).from(showSeatPrices).where(inArray(showSeatPrices.showId, ids)).groupBy(showSeatPrices.showId),
      this.db.select({ showId: bookingSeats.showId, n: count() }).from(bookingSeats).where(and(inArray(bookingSeats.showId, ids), ne(bookingSeats.status, 'released'))).groupBy(bookingSeats.showId),
      this.catalog.mediaFor([...new Set(rows.map((r) => r.movie.id))], 'poster'),
    ]);
    const priceBy = new Map(prices.map((p) => [p.showId, p.lo ?? 0]));
    const soldBy = new Map(sold.map((x) => [x.showId, x.n]));
    const seen = new Set<string>();
    const out: TonightShow[] = [];
    for (const r of rows) {
      const key = r.movie.id + r.cinemaName;
      if (seen.has(key)) continue;
      const taken = soldBy.get(r.showId) ?? 0;
      const ratio = taken / Math.max(r.seatCount, 1);
      if (ratio >= 1) continue;
      seen.add(key);
      out.push({
        showId: r.showId,
        startsAt: r.startsAt.toISOString(),
        format: r.format,
        language: r.language,
        minPricePaise: priceBy.get(r.showId) ?? 0,
        availability: ratio >= FILLING_FAST_RATIO ? 'filling_fast' : 'available',
        seatsLeft: Math.max(r.seatCount - taken, 0),
        movie: { slug: r.movie.slug, title: r.movie.title, certificate: r.movie.certificate, posterUrl: this.catalog.mediaUrl(posters.get(r.movie.id)), avgRating: r.movie.avgRating },
        cinema: { name: r.cinemaName },
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  /** Upcoming showtimes of a movie in a city on one IST day, grouped by cinema. */
  async showtimesForMovie(slug: string, q: MovieShowsQuery): Promise<CinemaShowtimes[]> {
    const { start, end } = istDayRange(q.date);
    const filters = [
      eq(movies.slug, slug),
      eq(cities.slug, q.city),
      gte(shows.startsAt, start),
      lt(shows.startsAt, end),
      gt(shows.startsAt, sql`now()`),
      inArray(shows.status, ['on_sale', 'sold_out']),
      // Booking can open later than the listing (partner sets an on-sale time).
      or(isNull(shows.bookingOpensAt), lte(shows.bookingOpensAt, sql`now()`)),
    ];
    if (q.language) filters.push(eq(shows.language, q.language));
    if (q.format) filters.push(eq(shows.format, q.format));

    const rows = await this.db
      .select({
        showId: shows.id,
        startsAt: shows.startsAt,
        language: shows.language,
        format: shows.format,
        status: shows.status,
        seatCount: screenLayouts.seatCount,
        cinema: {
          id: cinemas.id,
          name: cinemas.name,
          address: cinemas.address,
          amenities: cinemas.amenities,
          lat: cinemas.lat,
          lng: cinemas.lng,
        },
      })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(screenLayouts, and(eq(screenLayouts.screenId, shows.screenId), eq(screenLayouts.version, shows.layoutVersion)))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .innerJoin(cities, eq(cities.id, cinemas.cityId))
      .where(and(...filters))
      .orderBy(asc(cinemas.name), asc(shows.startsAt));
    if (!rows.length) return [];

    const showIds = rows.map((r) => r.showId);
    const [prices, sold] = await Promise.all([
      this.db
        .select({ showId: showSeatPrices.showId, lo: min(showSeatPrices.pricePaise), hi: max(showSeatPrices.pricePaise) })
        .from(showSeatPrices)
        .where(inArray(showSeatPrices.showId, showIds))
        .groupBy(showSeatPrices.showId),
      this.db
        .select({ showId: bookingSeats.showId, n: count() })
        .from(bookingSeats)
        .where(and(inArray(bookingSeats.showId, showIds), ne(bookingSeats.status, 'released')))
        .groupBy(bookingSeats.showId),
    ]);
    const priceBy = new Map(prices.map((p) => [p.showId, p]));
    const soldBy = new Map(sold.map((s) => [s.showId, s.n]));

    const byCinema = new Map<string, CinemaShowtimes>();
    for (const r of rows) {
      const ratio = (soldBy.get(r.showId) ?? 0) / Math.max(r.seatCount, 1);
      const availability: ShowtimeSummary['availability'] =
        r.status === 'sold_out' || ratio >= 1 ? 'sold_out' : ratio >= FILLING_FAST_RATIO ? 'filling_fast' : 'available';
      const entry = byCinema.get(r.cinema.id) ?? { cinema: r.cinema, shows: [] };
      entry.shows.push({
        id: r.showId,
        startsAt: r.startsAt.toISOString(),
        language: r.language,
        format: r.format,
        minPricePaise: priceBy.get(r.showId)?.lo ?? 0,
        maxPricePaise: priceBy.get(r.showId)?.hi ?? 0,
        availability,
      });
      byCinema.set(r.cinema.id, entry);
    }
    return [...byCinema.values()];
  }

  async detail(showId: string): Promise<ShowDetail> {
    const [row] = await this.db
      .select({ show: shows, movie: movies, screen: { id: screens.id, name: screens.name }, cinema: { id: cinemas.id, name: cinemas.name, address: cinemas.address } })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(eq(shows.id, showId));
    if (!row) throw new NotFoundException({ code: 'SHOW_NOT_FOUND', message: 'Show not found' });

    const [posters, trailers] = await Promise.all([
      this.catalog.mediaFor([row.movie.id], 'poster'),
      this.catalog.mediaFor([row.movie.id], 'trailer'),
    ]);
    return {
      id: row.show.id,
      startsAt: row.show.startsAt.toISOString(),
      endsAt: row.show.endsAt.toISOString(),
      language: row.show.language,
      format: row.show.format,
      status: row.show.status,
      movie: {
        ...this.catalog.summary(row.movie, posters.get(row.movie.id) ?? null),
        trailerHlsUrl: this.catalog.mediaUrl(trailers.get(row.movie.id)),
      },
      cinema: row.cinema,
      screen: row.screen,
    };
  }

  /** Layout + prices + live availability: everything the 3D seat view needs. */
  async seatMap(showId: string): Promise<SeatMap> {
    const [row] = await this.db
      .select({ layout: screenLayouts.layout, status: shows.status, startsAt: shows.startsAt, opens: shows.bookingOpensAt })
      .from(shows)
      .innerJoin(screenLayouts, and(eq(screenLayouts.screenId, shows.screenId), eq(screenLayouts.version, shows.layoutVersion)))
      .where(eq(shows.id, showId));
    if (!row) throw new NotFoundException({ code: 'SHOW_NOT_FOUND', message: 'Show not found' });

    const seatKeys = row.layout.rows.flatMap((r) => r.seats.map((s) => s.id));
    const [priceRows, unavailable] = await Promise.all([
      this.db.select().from(showSeatPrices).where(eq(showSeatPrices.showId, showId)),
      this.inventory.unavailableSeats(showId, seatKeys),
    ]);
    const prices: Partial<Record<SeatType, number>> = {};
    for (const p of priceRows) prices[p.seatType] = p.pricePaise;

    const now = new Date();
    const demoCheckout = this.env.DEMO_CHECKOUT && row.status === 'on_sale' && row.startsAt > now && (!row.opens || row.opens <= now);
    return { demoCheckout, showId, layout: row.layout, prices, unavailable, serverTime: new Date().toISOString() };
  }
}
