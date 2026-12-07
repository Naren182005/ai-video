import { Inject, Injectable } from '@nestjs/common';
import type { AdminMetrics, DailyPoint, MovieStat, PartnerMetrics } from '@cinekart/contracts';
import type { Database } from '@cinekart/db';
import { sql, type SQL } from 'drizzle-orm';
import type { PartnerContext } from '../common/access.guards';
import { SettingsService } from '../common/settings.service';
import { istToday } from '../common/time';
import { DB } from '../infra/infra.module';

const IST = 330 * 60_000;
const DAY = 86_400_000;
const istDate = (d: Date): string => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const addDays = (isoDay: string, n: number): string => new Date(Date.parse(`${isoDay}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** Start instant of an IST calendar day. */
const dayStart = (isoDay: string): Date => new Date(Date.parse(`${isoDay}T00:00:00Z`) - IST);
const idList = (ids: string[]): SQL => sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);

/** drizzle's raw execute() returns timestamps as strings, so normalise them once at the edge. */
const asDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));
const pct = (n: number, d: number): number => (d > 0 ? n / d : 0);
const BANDS = [
  (h: number) => h < 12,
  (h: number) => h >= 12 && h < 16,
  (h: number) => h >= 16 && h < 21,
  (h: number) => h >= 21,
];

interface BookingRow extends Record<string, unknown> {
  at: Date;
  status: string;
  ticket: number;
  fnb: number;
  seats: number;
  movie_id: string;
  title: string;
  screen_id: string;
}
interface ShowRow extends Record<string, unknown> {
  id: string;
  starts_at: Date;
  movie: string;
  screen_id: string;
  screen: string;
  cinema: string;
  capacity: number;
  sold: number;
}

@Injectable()
export class MetricsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
  ) {}

  private window(range: number) {
    const today = istToday();
    const from = addDays(today, -(range - 1));
    const prevFrom = addDays(from, -range);
    return { today, from, prevFrom, fromAt: dayStart(from), prevFromAt: dayStart(prevFrom), endAt: dayStart(addDays(today, 1)) };
  }

  /** Dense series: every day in the range appears, with zeros when nothing sold. */
  private daily(rows: BookingRow[], from: string, range: number): DailyPoint[] {
    const out = new Map<string, DailyPoint>();
    for (let i = 0; i < range; i++) {
      const date = addDays(from, i);
      out.set(date, { date, revenuePaise: 0, tickets: 0, bookings: 0 });
    }
    for (const r of rows) {
      if (r.status !== 'confirmed') continue;
      const p = out.get(istDate(r.at));
      if (!p) continue;
      p.revenuePaise += r.ticket + r.fnb;
      p.tickets += r.seats;
      p.bookings += 1;
    }
    return [...out.values()];
  }

  private topMovies(rows: BookingRow[]): MovieStat[] {
    const by = new Map<string, MovieStat>();
    for (const r of rows) {
      if (r.status !== 'confirmed') continue;
      const s = by.get(r.movie_id) ?? { movieId: r.movie_id, title: r.title, revenuePaise: 0, tickets: 0 };
      s.revenuePaise += r.ticket + r.fnb;
      s.tickets += r.seats;
      by.set(r.movie_id, s);
    }
    return [...by.values()].sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, 6);
  }

  // ───────────── Partner ─────────────

  async partner(ctx: PartnerContext, range: number): Promise<PartnerMetrics> {
    const w = this.window(range);
    const scope = ctx.cinemaIds.length ? sql`and c.id in (${idList(ctx.cinemaIds)})` : sql``;

    const [bookingRows, showRows, counts, upcoming] = await Promise.all([
      this.db.execute<BookingRow>(sql`
        select coalesce(b.confirmed_at, b.created_at) as at, b.status, b.ticket_subtotal_paise::int as ticket, b.fnb_subtotal_paise::int as fnb,
               (select count(*)::int from booking_seats bs where bs.booking_id = b.id and bs.status = 'confirmed') as seats,
               s.movie_id, m.title, s.screen_id
        from bookings b
        join shows s on s.id = b.show_id
        join movies m on m.id = s.movie_id
        join screens sc on sc.id = s.screen_id
        join cinemas c on c.id = sc.cinema_id
        where c.partner_id = ${ctx.partnerId} ${scope}
          and b.status in ('confirmed', 'cancelled', 'refunded')
          and coalesce(b.confirmed_at, b.created_at) >= ${w.prevFromAt.toISOString()}::timestamptz and coalesce(b.confirmed_at, b.created_at) < ${w.endAt.toISOString()}::timestamptz`),
      // Shows that have started (past + today so far), with how many seats they offered and sold.
      this.db.execute<ShowRow>(sql`
        select s.id, s.starts_at, m.title as movie, sc.id as screen_id, sc.name as screen, c.name as cinema,
               coalesce((select l.seat_count from screen_layouts l where l.screen_id = s.screen_id and l.version = s.layout_version), 0)::int as capacity,
               (select count(*)::int from booking_seats bs where bs.show_id = s.id and bs.status = 'confirmed') as sold
        from shows s
        join movies m on m.id = s.movie_id
        join screens sc on sc.id = s.screen_id
        join cinemas c on c.id = sc.cinema_id
        where c.partner_id = ${ctx.partnerId} ${scope}
          and s.status <> 'cancelled' and s.starts_at >= ${w.prevFromAt.toISOString()}::timestamptz and s.starts_at < now()`),
      this.db.execute<{ cinemas: number; screens: number; upcoming: number }>(sql`
        select (select count(*)::int from cinemas c where c.partner_id = ${ctx.partnerId} ${scope}) as cinemas,
               (select count(*)::int from screens sc join cinemas c on c.id = sc.cinema_id where c.partner_id = ${ctx.partnerId} ${scope}) as screens,
               (select count(*)::int from shows s join screens sc on sc.id = s.screen_id join cinemas c on c.id = sc.cinema_id
                 where c.partner_id = ${ctx.partnerId} ${scope} and s.starts_at > now() and s.status <> 'cancelled') as upcoming`),
      this.db.execute<ShowRow>(sql`
        select s.id, s.starts_at, m.title as movie, sc.id as screen_id, sc.name as screen, c.name as cinema,
               coalesce((select l.seat_count from screen_layouts l where l.screen_id = s.screen_id and l.version = s.layout_version), 0)::int as capacity,
               (select count(*)::int from booking_seats bs where bs.show_id = s.id and bs.status in ('confirmed', 'pending')) as sold
        from shows s
        join movies m on m.id = s.movie_id
        join screens sc on sc.id = s.screen_id
        join cinemas c on c.id = sc.cinema_id
        where c.partner_id = ${ctx.partnerId} ${scope} and s.starts_at > now() and s.status <> 'cancelled'
        order by s.starts_at asc limit 8`),
    ]);

    const bookingList = [...bookingRows].map((r) => ({ ...r, at: asDate(r.at) }));
    const showList = [...showRows].map((r) => ({ ...r, starts_at: asDate(r.starts_at) }));
    const inRange = (d: Date) => d >= w.fromAt;
    const cur = bookingList.filter((r) => inRange(r.at));
    const prev = bookingList.filter((r) => !inRange(r.at));
    const curShows = showList.filter((s) => inRange(s.starts_at));
    const prevShows = showList.filter((s) => !inRange(s.starts_at));

    const sum = (rows: BookingRow[]) => {
      const confirmed = rows.filter((r) => r.status === 'confirmed');
      return {
        revenuePaise: confirmed.reduce((a, r) => a + r.ticket + r.fnb, 0),
        tickets: confirmed.reduce((a, r) => a + r.seats, 0),
        bookings: confirmed.length,
        ticketRevenue: confirmed.reduce((a, r) => a + r.ticket, 0),
      };
    };
    const occ = (rows: ShowRow[]) => pct(rows.reduce((a, s) => a + s.sold, 0), rows.reduce((a, s) => a + s.capacity, 0));
    const c = sum(cur);
    const p = sum(prev);

    const screensMap = new Map<string, PartnerMetrics['byScreen'][number] & { cap: number }>();
    for (const s of curShows) {
      const e = screensMap.get(s.screen_id) ?? { screenId: s.screen_id, name: s.screen, cinemaName: s.cinema, tickets: 0, occupancy: 0, revenuePaise: 0, cap: 0 };
      e.tickets += s.sold;
      e.cap += s.capacity;
      screensMap.set(s.screen_id, e);
    }
    for (const r of cur) {
      if (r.status !== 'confirmed') continue;
      const e = screensMap.get(r.screen_id);
      if (e) e.revenuePaise += r.ticket + r.fnb;
    }

    // Heatmap: weekday (Mon=0) x time band, average occupancy of the shows in each cell.
    const cells = Array.from({ length: 7 }, () => Array.from({ length: 4 }, () => ({ sold: 0, cap: 0 })));
    for (const s of curShows) {
      const ist = new Date(s.starts_at.getTime() + IST);
      const wd = (ist.getUTCDay() + 6) % 7;
      const band = BANDS.findIndex((f) => f(ist.getUTCHours()));
      cells[wd]![band]!.sold += s.sold;
      cells[wd]![band]!.cap += s.capacity;
    }

    return {
      range,
      kpis: {
        revenuePaise: c.revenuePaise,
        tickets: c.tickets,
        bookings: c.bookings,
        avgTicketPaise: c.tickets ? Math.round(c.ticketRevenue / c.tickets) : 0,
        occupancy: occ(curShows),
        showsHeld: curShows.length,
        cancelledBookings: cur.filter((r) => r.status !== 'confirmed').length,
      },
      previous: { revenuePaise: p.revenuePaise, tickets: p.tickets, bookings: p.bookings, occupancy: occ(prevShows) },
      daily: this.daily(cur, w.from, range),
      topMovies: this.topMovies(cur),
      byScreen: [...screensMap.values()]
        .map(({ cap, ...e }) => ({ ...e, occupancy: pct(e.tickets, cap) }))
        .sort((a, b) => b.revenuePaise - a.revenuePaise),
      heatmap: cells.map((row) => row.map((x) => (x.cap > 0 ? x.sold / x.cap : null))),
      upcoming: [...upcoming].map((s) => ({ showId: s.id, startsAt: asDate(s.starts_at).toISOString(), movie: s.movie, screen: s.screen, cinema: s.cinema, sold: s.sold, capacity: s.capacity })),
      counts: { cinemas: counts[0]?.cinemas ?? 0, screens: counts[0]?.screens ?? 0, upcomingShows: counts[0]?.upcoming ?? 0 },
    };
  }

  // ───────────── Admin ─────────────

  async admin(range: number): Promise<AdminMetrics> {
    const w = this.window(range);
    const defaultBps = await this.settings.get('defaultCommissionBps');

    interface Row extends BookingRow {
      total: number;
      commission_bps: number;
      partner_id: string;
      partner: string;
      city: string;
    }
    const [rows, customers, partnerCounts, movieCount] = await Promise.all([
      this.db.execute<Row>(sql`
        select coalesce(b.confirmed_at, b.created_at) as at, b.status, b.ticket_subtotal_paise::int as ticket, b.fnb_subtotal_paise::int as fnb,
               b.total_paise::int as total,
               (select count(*)::int from booking_seats bs where bs.booking_id = b.id and bs.status = 'confirmed') as seats,
               s.movie_id, m.title, s.screen_id,
               coalesce(p.commission_bps, ${defaultBps})::int as commission_bps, p.id as partner_id, p.brand_name as partner, ci.name as city
        from bookings b
        join shows s on s.id = b.show_id
        join movies m on m.id = s.movie_id
        join screens sc on sc.id = s.screen_id
        join cinemas c on c.id = sc.cinema_id
        join partners p on p.id = c.partner_id
        join cities ci on ci.id = c.city_id
        where b.status = 'confirmed'
          and coalesce(b.confirmed_at, b.created_at) >= ${w.prevFromAt.toISOString()}::timestamptz and coalesce(b.confirmed_at, b.created_at) < ${w.endAt.toISOString()}::timestamptz`),
      this.db.execute<{ created_at: Date }>(sql`select created_at from users where role = 'customer' and created_at >= ${w.prevFromAt.toISOString()}::timestamptz`),
      this.db.execute<{ active: number; review: number }>(sql`
        select count(*) filter (where status = 'active')::int as active, count(*) filter (where status = 'under_review')::int as review from partners`),
      this.db.execute<{ n: number }>(sql`select count(*)::int as n from movies where status in ('now_showing', 'coming_soon')`),
    ]);

    const all = [...rows].map((r) => ({ ...r, at: asDate(r.at) }));
    const cur = all.filter((r) => r.at >= w.fromAt);
    const prev = all.filter((r) => r.at < w.fromAt);
    const gmv = (rs: Row[]) => rs.reduce((a, r) => a + r.total, 0);
    const tickets = (rs: Row[]) => rs.reduce((a, r) => a + r.seats, 0);

    const partnersMap = new Map<string, { partnerId: string; name: string; revenuePaise: number; tickets: number }>();
    const cityMap = new Map<string, { city: string; revenuePaise: number; tickets: number }>();
    for (const r of cur) {
      const pe = partnersMap.get(r.partner_id) ?? { partnerId: r.partner_id, name: r.partner, revenuePaise: 0, tickets: 0 };
      pe.revenuePaise += r.total;
      pe.tickets += r.seats;
      partnersMap.set(r.partner_id, pe);
      const ce = cityMap.get(r.city) ?? { city: r.city, revenuePaise: 0, tickets: 0 };
      ce.revenuePaise += r.total;
      ce.tickets += r.seats;
      cityMap.set(r.city, ce);
    }
    const byRevenue = <T extends { revenuePaise: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, 6);
    const newCust = (rs: { created_at: Date }[]) => rs.length;

    return {
      range,
      kpis: {
        gmvPaise: gmv(cur),
        // Commission applies to the ticket price only (not F&B, fees or tax).
        commissionPaise: cur.reduce((a, r) => a + Math.round((r.ticket * r.commission_bps) / 10_000), 0),
        tickets: tickets(cur),
        bookings: cur.length,
        newCustomers: newCust([...customers].filter((u) => asDate(u.created_at) >= w.fromAt)),
        activePartners: partnerCounts[0]?.active ?? 0,
        partnersAwaitingReview: partnerCounts[0]?.review ?? 0,
        movies: movieCount[0]?.n ?? 0,
      },
      previous: { gmvPaise: gmv(prev), tickets: tickets(prev), bookings: prev.length, newCustomers: newCust([...customers].filter((u) => asDate(u.created_at) < w.fromAt)) },
      daily: this.daily(cur.map((r) => ({ ...r, ticket: r.total, fnb: 0 })), w.from, range),
      topMovies: this.topMovies(cur),
      topPartners: byRevenue(partnersMap),
      topCities: byRevenue(cityMap),
    };
  }
}
