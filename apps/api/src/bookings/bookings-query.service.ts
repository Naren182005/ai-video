import { Inject, Injectable } from '@nestjs/common';
import type { BookingRow, BookingsQuery, Page } from '@cinekart/contracts';
import { bookingFnb, bookingSeats, bookings, cinemas, fnbItems, movies, screens, shows, users, type Database } from '@cinekart/db';
import { and, count, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { containsPattern, offsetOf, toPage } from '../common/util';
import { istDayRange } from '../common/time';
import { DB } from '../infra/infra.module';

export interface BookingScope {
  partnerId: string;
  /** Empty = all cinemas of the partner. */
  cinemaIds: string[];
}

/** Read-only booking listing shared by the admin and partner portals. */
@Injectable()
export class BookingsQueryService {
  constructor(@Inject(DB) private readonly db: Database) {}

  private where(q: BookingsQuery, scope?: BookingScope) {
    return and(
      scope ? eq(cinemas.partnerId, scope.partnerId) : undefined,
      scope?.cinemaIds.length ? inArray(cinemas.id, scope.cinemaIds) : undefined,
      q.status ? eq(bookings.status, q.status) : undefined,
      q.showId ? eq(bookings.showId, q.showId) : undefined,
      q.from ? gte(bookings.createdAt, istDayRange(q.from).start) : undefined,
      q.to ? lt(bookings.createdAt, istDayRange(q.to).end) : undefined,
      q.q ? or(ilike(bookings.code, containsPattern(q.q)), ilike(users.phone, containsPattern(q.q)), ilike(users.email, containsPattern(q.q)), ilike(users.name, containsPattern(q.q))) : undefined,
    );
  }

  private base(where: ReturnType<BookingsQueryService['where']>) {
    return this.db
      .select({
        id: bookings.id,
        code: bookings.code,
        status: bookings.status,
        createdAt: bookings.createdAt,
        customerName: users.name,
        customerPhone: users.phone,
        movieTitle: movies.title,
        cinemaName: cinemas.name,
        showStartsAt: shows.startsAt,
        totalPaise: bookings.totalPaise,
        ticketSubtotalPaise: bookings.ticketSubtotalPaise,
      })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .leftJoin(users, eq(users.id, bookings.userId))
      .where(where)
      .orderBy(desc(bookings.createdAt));
  }

  async forCustomer(userId: string): Promise<BookingRow[]> {
    const rows = await this.withSeats(await this.base(eq(bookings.userId, userId)).limit(50));
    if (!rows.length) return rows;
    const ids = rows.map((r) => r.id);
    const [meta, items] = await Promise.all([
      this.db
        .select({ id: bookings.id, fnb: bookings.fnbSubtotalPaise, discount: bookings.discountPaise, coupon: bookings.couponCode, cutoff: cinemas.cancelCutoffHours, bps: cinemas.cancelRefundBps, total: bookings.totalPaise })
        .from(bookings)
        .innerJoin(shows, eq(shows.id, bookings.showId))
        .innerJoin(screens, eq(screens.id, shows.screenId))
        .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
        .where(inArray(bookings.id, ids)),
      this.db.select({ bookingId: bookingFnb.bookingId, name: fnbItems.name, qty: bookingFnb.quantity }).from(bookingFnb).innerJoin(fnbItems, eq(fnbItems.id, bookingFnb.fnbItemId)).where(inArray(bookingFnb.bookingId, ids)),
    ]);
    const by = new Map(meta.map((m) => [m.id, m]));
    return rows.map((r) => {
      const m = by.get(r.id)!;
      const cutoff = m.cutoff ?? 2;
      const refund = Math.round((m.total * (m.bps ?? 10000)) / 10000);
      const open = r.status === 'confirmed' && new Date(r.showStartsAt).getTime() - Date.now() >= cutoff * 3_600_000;
      return {
        ...r,
        extras: {
          fnbPaise: m.fnb,
          discountPaise: m.discount,
          couponCode: m.coupon,
          fnbItems: items.filter((i) => i.bookingId === r.id).map((i) => ({ name: i.name, qty: i.qty })),
          refundPaise: open ? refund : null,
          canCancel: open,
          cancelNote: `Cancel up to ${cutoff}h before the show for a ${Math.round((m.bps ?? 10000) / 100)}% refund.`,
        },
      };
    });
  }

  private async withSeats(rows: Awaited<ReturnType<BookingsQueryService['base']>>): Promise<BookingRow[]> {
    const ids = rows.map((r) => r.id);
    const seats = ids.length
      ? await this.db.select({ bookingId: bookingSeats.bookingId, seatKey: bookingSeats.seatKey }).from(bookingSeats).where(inArray(bookingSeats.bookingId, ids)) // released seats too: a cancelled ticket still says which seats it had
      : [];
    const by = new Map<string, string[]>();
    for (const s of seats) by.set(s.bookingId, [...(by.get(s.bookingId) ?? []), s.seatKey]);
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      customer: r.customerName ?? r.customerPhone ?? null,
      movieTitle: r.movieTitle,
      cinemaName: r.cinemaName,
      showStartsAt: r.showStartsAt.toISOString(),
      seats: (by.get(r.id) ?? []).sort(),
      totalPaise: r.totalPaise,
      ticketSubtotalPaise: r.ticketSubtotalPaise,
    }));
  }

  async list(q: BookingsQuery, scope?: BookingScope): Promise<Page<BookingRow>> {
    const where = this.where(q, scope);
    const [rows, [total]] = await Promise.all([
      this.base(where).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize)),
      this.db
        .select({ n: count() })
        .from(bookings)
        .innerJoin(shows, eq(shows.id, bookings.showId))
        .innerJoin(screens, eq(screens.id, shows.screenId))
        .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
        .leftJoin(users, eq(users.id, bookings.userId))
        .where(where),
    ]);
    return toPage(await this.withSeats(rows), total?.n ?? 0, q.page, q.pageSize);
  }

  /** Up to 5,000 rows as CSV. Cells that start with = + - @ are prefixed so a spreadsheet never runs them as formulas. */
  async csv(q: BookingsQuery, scope?: BookingScope): Promise<string> {
    const rows = await this.withSeats(await this.base(this.where(q, scope)).limit(5000));
    const cell = (v: string | number): string => {
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = ['Code', 'Status', 'Booked at (IST)', 'Customer', 'Movie', 'Cinema', 'Show time (IST)', 'Seats', 'Ticket total (INR)', 'Total paid (INR)'];
    const ist = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().replace('T', ' ').slice(0, 16);
    const lines = rows.map((r) =>
      [r.code, r.status, ist(r.createdAt), r.customer ?? '', r.movieTitle, r.cinemaName, ist(r.showStartsAt), r.seats.join(' '), (r.ticketSubtotalPaise / 100).toFixed(2), (r.totalPaise / 100).toFixed(2)].map(cell).join(','),
    );
    return [head.join(','), ...lines].join('\r\n');
  }
}
