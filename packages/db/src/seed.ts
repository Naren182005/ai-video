/**
 * Development seed: one city, one partner with a cinema and a 3D-ready screen,
 * three movies, a week of shows, prices and GST rules. Idempotent: wipes demo data first.
 */
import { buildHall, createSampleLayout } from '@cinekart/seat-geometry';
import { sql } from 'drizzle-orm';
import { createDb } from './index';
import * as s from './schema/index';

const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
const { db, close } = createDb({ url, max: 1 });

const IST_OFFSET_MIN = 330;
/** A Date for `daysFromToday` at hh:mm IST. */
function istAt(daysFromToday: number, hh: number, mm: number): Date {
  const now = new Date();
  const istNow = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  const d = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + daysFromToday, hh, mm);
  return new Date(d - IST_OFFSET_MIN * 60_000);
}

try {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      truncate table booking_events, booking_seats, booking_fnb, coupon_redemptions, refunds, payments,
        bookings, seat_blocks, show_seat_prices, shows, seats, screen_layouts, screens, fnb_items,
        cinemas, partner_staff, partners, cities, movie_credits, people, movie_media, movies,
        tax_rules, coupons cascade`);

    const [city] = await tx
      .insert(s.cities)
      .values({ name: 'Bengaluru', slug: 'bengaluru', state: 'Karnataka', stateCode: 'KA' })
      .returning();
    const [partner] = await tx
      .insert(s.partners)
      .values({ legalName: 'Demo Cinemas Pvt Ltd', brandName: 'Demo Cinemas', status: 'active', commissionBps: 800 })
      .returning();
    const [cinema] = await tx
      .insert(s.cinemas)
      .values({
        partnerId: partner!.id,
        cityId: city!.id,
        name: 'Demo Cinemas: Orion Mall',
        slug: 'demo-orion',
        address: 'Dr Rajkumar Rd, Rajajinagar, Bengaluru 560055',
        lat: 13.0108,
        lng: 77.5551,
        amenities: ['parking', 'f&b', 'wheelchair', 'm-ticket', 'recliners'],
        cancelCutoffHours: 2,
        cancelRefundBps: 7500,
      })
      .returning();
    const [screen] = await tx
      .insert(s.screens)
      .values({ cinemaId: cinema!.id, name: 'Audi 1', formats: ['2D', '3D', 'DOLBY_ATMOS'], activeLayoutVersion: 1 })
      .returning();

    const layout = createSampleLayout();
    const hall = buildHall(layout);
    await tx.insert(s.screenLayouts).values({
      screenId: screen!.id,
      version: layout.version,
      layout,
      seatCount: hall.seats.length,
      publishedAt: new Date(),
    });
    await tx.insert(s.seats).values(
      hall.seats.map((seat) => ({
        screenId: screen!.id,
        layoutVersion: layout.version,
        seatKey: seat.id,
        rowLabel: seat.rowLabel,
        number: seat.number,
        type: seat.type,
        x: seat.position.x,
        y: seat.position.y,
        z: seat.position.z,
        viewScore: seat.score.toFixed(1),
      })),
    );

    const movies = await tx
      .insert(s.movies)
      .values([
        {
          slug: 'orbit-of-ashes',
          title: 'Orbit of Ashes',
          synopsis: 'A salvage crew finds a derelict ship broadcasting their own voices.',
          runtimeMin: 142,
          certificate: 'UA 13+',
          languages: ['English', 'Hindi'],
          genres: ['Sci-Fi', 'Thriller'],
          formats: ['2D', '3D'],
          status: 'now_showing',
        },
        {
          slug: 'monsoon-letters',
          title: 'Monsoon Letters',
          synopsis: 'Two strangers in Kochi trade letters through a library book.',
          runtimeMin: 128,
          certificate: 'U',
          languages: ['Malayalam', 'Tamil'],
          genres: ['Romance', 'Drama'],
          formats: ['2D'],
          status: 'now_showing',
        },
        {
          slug: 'the-last-over',
          title: 'The Last Over',
          synopsis: 'A small-town team chases one final shot at the national league.',
          runtimeMin: 151,
          certificate: 'UA 7+',
          languages: ['Hindi', 'Kannada'],
          genres: ['Sports', 'Drama'],
          formats: ['2D'],
          status: 'now_showing',
        },
      ])
      .returning();

    // Four shows a day for seven days, rotating movies; 20-minute ad block before each film.
    const slots: [number, number][] = [
      [10, 0],
      [13, 30],
      [17, 0],
      [21, 0],
    ];
    const showRows = [];
    // 28 days of history (so dashboards have data) plus a week ahead.
    for (let day = -28; day < 7; day++) {
      for (const [i, [hh, mm]] of slots.entries()) {
        const movie = movies[(((day + i) % movies.length) + movies.length) % movies.length]!;
        const startsAt = istAt(day, hh, mm);
        showRows.push({
          screenId: screen!.id,
          movieId: movie.id,
          layoutVersion: layout.version,
          language: movie.languages[0]!,
          format: '2D',
          startsAt,
          endsAt: new Date(startsAt.getTime() + (movie.runtimeMin + 20) * 60_000),
          status: startsAt.getTime() < Date.now() ? ('completed' as const) : ('on_sale' as const),
        });
      }
    }
    const shows = await tx.insert(s.shows).values(showRows).returning({ id: s.shows.id, startsAt: s.shows.startsAt, movieId: s.shows.movieId });

    const basePrices = { standard: 220_00, premium: 320_00, recliner: 650_00, couple: 600_00, wheelchair: 220_00, companion: 220_00 } as const;
    await tx.insert(s.showSeatPrices).values(
      shows.flatMap((show) => {
        const evening = new Date(show.startsAt.getTime() + IST_OFFSET_MIN * 60_000).getUTCHours() >= 17;
        return Object.entries(basePrices).map(([seatType, price]) => ({
          showId: show.id,
          seatType: seatType as keyof typeof basePrices,
          pricePaise: evening ? Math.round(price * 1.15) : price,
        }));
      }),
    );

    // ---- Demo sales history: deterministic, weekend/evening-weighted, so dashboards look alive. ----
    let seed = 20260101;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const demoCustomers = Array.from({ length: 12 }, (_, i) => ({
      phone: `+91900000${String(i).padStart(4, '0')}`,
      name: ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Arjun', 'Nisha', 'Sanjay', 'Priya'][i]!,
      role: 'customer' as const,
    }));
    await tx.insert(s.users).values(demoCustomers).onConflictDoNothing();
    const customerIds = (await tx.select({ id: s.users.id, phone: s.users.phone }).from(s.users).where(sql`phone like '+91900000%'`)).map((u) => u.id);

    const priceOf = (type: keyof typeof basePrices, evening: boolean) => (evening ? Math.round(basePrices[type] * 1.15) : basePrices[type]);
    const now = Date.now();
    const bookingRows: (typeof s.bookings.$inferInsert)[] = [];
    const seatRows: (typeof s.bookingSeats.$inferInsert)[] = [];
    let n = 0;
    for (const show of shows) {
      if (show.startsAt.getTime() > now) continue;
      const ist = new Date(show.startsAt.getTime() + IST_OFFSET_MIN * 60_000);
      const weekend = [0, 5, 6].includes(ist.getUTCDay());
      const evening = ist.getUTCHours() >= 17;
      const target = Math.min(0.95, (weekend ? 0.55 : 0.3) + (evening ? 0.2 : 0) + (rand() - 0.5) * 0.22);
      const free = hall.seats.map((x) => x).sort(() => rand() - 0.5);
      let wanted = Math.round(hall.seats.length * Math.max(target, 0.05));
      while (wanted > 0 && free.length) {
        const size = Math.min(wanted, 1 + Math.floor(rand() * 5), free.length);
        const picked = free.splice(0, size);
        wanted -= size;
        const ticket = picked.reduce((a, p) => a + priceOf(p.type, evening), 0);
        const fnb = rand() < 0.35 ? 340_00 + (rand() < 0.5 ? 180_00 : 0) : 0;
        const fee = 30_00 * size;
        const tax = Math.round(ticket * 0.18 + fee * 0.18 + fnb * 0.05);
        const createdAt = new Date(show.startsAt.getTime() - Math.floor(rand() * 40 * 3_600_000) - 3_600_000);
        const roll = rand();
        const status = roll < 0.05 ? ('cancelled' as const) : ('confirmed' as const);
        n += 1;
        const id = crypto.randomUUID();
        bookingRows.push({
          id,
          code: `D${n.toString(36).toUpperCase().padStart(7, '0')}`,
          userId: customerIds[Math.floor(rand() * customerIds.length)] ?? null,
          showId: show.id,
          status,
          holdId: `seed-${n}`,
          ticketSubtotalPaise: ticket,
          fnbSubtotalPaise: fnb,
          convenienceFeePaise: fee,
          discountPaise: 0,
          taxPaise: tax,
          totalPaise: ticket + fnb + fee + tax,
          taxBreakdown: { note: 'demo data' },
          expiresAt: new Date(createdAt.getTime() + 8 * 60_000),
          confirmedAt: new Date(createdAt.getTime() + 2 * 60_000),
          createdAt,
        });
        for (const p of picked) {
          seatRows.push({ bookingId: id, showId: show.id, seatKey: p.id, seatType: p.type, pricePaise: priceOf(p.type, evening), status: status === 'confirmed' ? 'confirmed' : 'released' });
        }
      }
    }
    for (let i = 0; i < bookingRows.length; i += 500) await tx.insert(s.bookings).values(bookingRows.slice(i, i + 500));
    for (let i = 0; i < seatRows.length; i += 2000) await tx.insert(s.bookingSeats).values(seatRows.slice(i, i + 2000));

    // GST per current rules (verify with a CA before go-live). Intra-state is split into CGST + SGST at billing.
    await tx.insert(s.taxRules).values([
      { name: 'GST on cinema ticket (≤ ₹100)', appliesTo: 'ticket', minUnitPaise: 0, maxUnitPaise: 100_00, rateBps: 1200, effectiveFrom: '2019-01-01' },
      { name: 'GST on cinema ticket (> ₹100)', appliesTo: 'ticket', minUnitPaise: 100_01, rateBps: 1800, effectiveFrom: '2019-01-01' },
      { name: 'GST on convenience fee', appliesTo: 'convenience_fee', rateBps: 1800, effectiveFrom: '2017-07-01' },
      { name: 'GST on F&B in cinema', appliesTo: 'fnb', rateBps: 500, effectiveFrom: '2023-07-11' },
    ]);

    await tx.insert(s.fnbItems).values([
      { cinemaId: cinema!.id, name: 'Salted Popcorn (Large)', pricePaise: 340_00 },
      { cinemaId: cinema!.id, name: 'Caramel Popcorn (Regular)', pricePaise: 290_00 },
      { cinemaId: cinema!.id, name: 'Chicken Nuggets', pricePaise: 310_00, isVeg: false },
      { cinemaId: cinema!.id, name: 'Cold Drink (500 ml)', pricePaise: 180_00 },
    ]);

    console.log(
      `Seeded: 1 cinema, 1 screen (${hall.seats.length} seats), ${movies.length} movies, ${shows.length} shows, ${bookingRows.length} demo bookings`,
    );
  });
} finally {
  await close();
}
