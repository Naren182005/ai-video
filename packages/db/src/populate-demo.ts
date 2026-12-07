import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { buildHall, createSampleLayout } from '@cinekart/seat-geometry';
import { circuits, features } from './demo-catalog';
import { createDb, schema as s } from './index';

const envPath = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
if (
  process.env.NODE_ENV === 'production' ||
  !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
) {
  throw new Error('Demo population requires a local development database.');
}
function id(key: string) {
  const h = createHash('sha256')
    .update('cinekart-showcase-v1/' + key)
    .digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '8' + h.slice(13, 16),
    'a' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-');
}
const slug = (value: string) => value.toLowerCase().replaceAll(' ', '-');
const first = [
  'Aditi',
  'Ishan',
  'Tara',
  'Dev',
  'Riya',
  'Nila',
  'Arun',
  'Ira',
  'Mira',
  'Ravi',
  'Leela',
  'Kiran',
  'Nikhil',
  'Anika',
  'Veena',
  'Uma',
];
const last = [
  'Menon',
  'Bose',
  'Rao',
  'Joshi',
  'Kumar',
  'Das',
  'Shah',
  'Naik',
  'Roy',
  'Nair',
  'Sen',
  'Patil',
  'Pal',
  'Devi',
  'Sethi',
  'Varma',
];
const names = (i: number) =>
  first[i % first.length] + ' ' + last[Math.floor(i / first.length) % last.length];
const films = features.map(([title, language, genre, synopsis], i) => ({
  id: id('movie/' + title),
  slug: 'showcase-' + slug(title),
  title,
  synopsis,
  genres: [genre],
  languages: [...new Set([language, i % 2 ? 'English' : 'Hindi'])],
  runtimeMin: 92 + ((i * 7) % 54),
  certificate: ['Animation', 'Family', 'Comedy'].includes(genre) ? 'U' : 'UA 13+',
  formats: ['Sci-Fi', 'Animation', 'Adventure'].includes(genre) ? ['2D', '3D'] : ['2D'],
  status: 'now_showing' as const,
}));
const customers = Array.from({ length: 256 }, (_, i) => ({
  id: id('customer/' + i),
  name: names(i),
  email: 'viewer-' + i + '@showcase.invalid',
  preferredCity: slug(circuits[i % circuits.length]![0]),
  role: 'customer' as const,
}));
const layout = createSampleLayout();
const hall = buildHall(layout);
const prices = {
  standard: 18000,
  premium: 26000,
  recliner: 42000,
  couple: 44000,
  wheelchair: 18000,
  companion: 18000,
};
const now = new Date();
const dayMs = 86400000;
const offset = 330 * 60000;
const today = Math.floor((+now + offset) / dayMs);
const { db, close } = createDb({ url });
try {
  const inserted = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('cinekart-showcase-v1'))`);
    await tx.insert(s.movies).values(films).onConflictDoNothing({ target: s.movies.id });
    await tx.insert(s.users).values(customers).onConflictDoNothing({ target: s.users.id });
    const partnerId = id('circuit');
    await tx
      .insert(s.partners)
      .values({
        id: partnerId,
        legalName: 'Lantern Picture Houses Demo',
        brandName: 'Lantern Picture Houses',
        status: 'active',
      })
      .onConflictDoNothing();
    let addedShows = 0,
      addedBookings = 0;
    for (const [ci, [city, state, stateCode, west, east, language]] of circuits.entries()) {
      const citySlug = slug(city);
      await tx
        .insert(s.cities)
        .values({ name: city, slug: citySlug, state, stateCode })
        .onConflictDoNothing();
      const [location] = await tx.select().from(s.cities).where(eq(s.cities.slug, citySlug));
      const slate = [
        ...films.filter((f) => f.languages[0] === language),
        ...films.filter((f, i) => f.languages[0] !== language && (i + ci) % 3 === 0),
      ];
      for (const [vi, district] of [west, east].entries()) {
        const venue = citySlug + '/' + vi;
        const cinemaId = id(venue);
        await tx
          .insert(s.cinemas)
          .values({
            id: cinemaId,
            partnerId,
            cityId: location!.id,
            name: 'Lantern ' + district,
            address: district + ', ' + city,
            slug: 'lantern-' + slug(district),
            amenities: vi ? ['wheelchair', 'recliners', 'f&b'] : ['parking', 'wheelchair', 'f&b'],
          })
          .onConflictDoNothing({ target: s.cinemas.id });
        await tx
          .insert(s.fnbItems)
          .values(
            ['Masala popcorn', 'Lime soda', 'Sweet corn', 'Classic popcorn'].map((name, i) => ({
              id: id(venue + '/snack/' + i),
              cinemaId,
              name,
              pricePaise: [18000, 9000, 12000, 15000][i]!,
            })),
          )
          .onConflictDoNothing();
        for (let ai = 0; ai < 2; ai++) {
          const screenId = id(venue + '/hall/' + ai);
          await tx
            .insert(s.screens)
            .values({
              id: screenId,
              cinemaId,
              name: 'Audi ' + (ai + 1),
              formats: ai ? ['2D', '3D'] : ['2D'],
              activeLayoutVersion: 1,
              defaultPrices: prices,
            })
            .onConflictDoNothing();
          const [screen] = await tx.select().from(s.screens).where(eq(s.screens.id, screenId));
          if (!screen?.isActive || screen.activeLayoutVersion !== 1 || !location!.isActive)
            continue;
          const createdLayout = await tx
            .insert(s.screenLayouts)
            .values({
              screenId,
              version: 1,
              layout,
              seatCount: hall.seats.length,
              publishedAt: now,
            })
            .onConflictDoNothing()
            .returning();
          if (createdLayout.length)
            await tx.insert(s.seats).values(
              hall.seats.map((seat) => ({
                screenId,
                layoutVersion: 1,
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
          const slots: (typeof s.shows.$inferInsert)[] = [];
          for (let day = today - 7; day < today + 14; day++) {
            for (const [slot, hour] of [10, 14, 18, 21].entries()) {
              const film = slate[(day + slot + ai * 4 + vi * 8) % slate.length]!;
              const startsAt = new Date(
                day * dayMs - offset + (hour * 60 + ai * 15 + vi * 10) * 60000,
              );
              const endsAt = new Date(+startsAt + (film.runtimeMin + 10) * 60000);
              slots.push({
                id: id(screenId + startsAt.toISOString()),
                movieId: film.id,
                screenId,
                layoutVersion: 1,
                language: film.languages[(day + vi + slot) % film.languages.length]!,
                format: ai && film.formats.includes('3D') ? '3D' : '2D',
                startsAt,
                endsAt,
                status: endsAt < now ? 'completed' : 'on_sale',
              });
            }
          }
          // Only newly inserted shows receive inventory and simulated purchases.
          const shows = await tx.insert(s.shows).values(slots).onConflictDoNothing().returning();
          if (!shows.length) continue;
          addedShows += shows.length;
          await tx.insert(s.showSeatPrices).values(
            shows.flatMap((show) =>
              Object.entries(prices).map(([type, pricePaise]) => ({
                showId: show.id,
                seatType: type as keyof typeof prices,
                pricePaise,
              })),
            ),
          );
          const orders: (typeof s.bookings.$inferInsert)[] = [];
          const tickets: (typeof s.bookingSeats.$inferInsert)[] = [];
          const charges: (typeof s.payments.$inferInsert)[] = [];
          const events: (typeof s.bookingEvents.$inferInsert)[] = [];
          for (const show of shows) {
            const n = parseInt(show.id.slice(0, 8), 16);
            const groups = 1 + (n % 5);
            const start = n % (hall.seats.length - groups * 2);
            for (let g = 0; g < groups; g++) {
              const chosen = hall.seats.slice(start + g * 2, start + g * 2 + 2);
              const bookingId = id(show.id + '/booking/' + g);
              const amount = chosen.reduce((sum, seat) => sum + prices[seat.type], 0);
              const createdAt = new Date(Math.min(+now, +show.startsAt) - (1 + g) * 3600000);
              const userId = customers[(n + g) % customers.length]!.id;
              orders.push({
                id: bookingId,
                code: 'LX-' + bookingId,
                holdId: bookingId,
                userId,
                showId: show.id,
                status: 'confirmed',
                ticketSubtotalPaise: amount,
                taxPaise: 0,
                totalPaise: amount,
                taxBreakdown: { demo: true },
                createdAt,
                updatedAt: createdAt,
                confirmedAt: createdAt,
                expiresAt: createdAt,
              });
              tickets.push(
                ...chosen.map((seat) => ({
                  bookingId,
                  showId: show.id,
                  seatKey: seat.id,
                  seatType: seat.type,
                  pricePaise: prices[seat.type],
                  status: 'confirmed' as const,
                })),
              );
              charges.push({
                bookingId,
                provider: 'demo',
                providerOrderId: bookingId,
                providerPaymentId: 'LX-' + bookingId,
                amountPaise: amount,
                method: 'simulated',
                status: 'captured',
                createdAt,
                updatedAt: createdAt,
              });
              events.push({
                bookingId,
                actorId: userId,
                toStatus: 'confirmed',
                reason: 'demo_population',
                createdAt,
              });
            }
          }
          await tx.insert(s.bookings).values(orders);
          await tx.insert(s.bookingSeats).values(tickets);
          await tx.insert(s.payments).values(charges);
          await tx.insert(s.bookingEvents).values(events);
          addedBookings += orders.length;
        }
      }
    }
    return { addedShows, addedBookings };
  });
  console.log('Demo population committed', inserted);
} finally {
  await close();
}
