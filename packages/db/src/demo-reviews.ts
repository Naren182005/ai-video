/** Adds believable ratings and reviews from the demo customers. Safe to re-run: it only fills films that have none. */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { createDb } from './index';
import * as s from './schema';

const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
const { db, close } = createDb({ url, max: 1 });

const NAMES = ['Ananya Rao', 'Vikram Shetty', 'Meera Iyer', 'Rohan Das', 'Fatima Khan', 'Karthik Nair', 'Isha Patel', 'Arjun Menon', 'Sneha Kulkarni', 'Imran Sheikh', 'Divya Reddy', 'Neil Fernandes'];
const GOOD = [
  'Properly gripping from the first scene. The sound design in a good hall made it feel huge.',
  'Warm, funny and surprisingly moving. We laughed, and then the whole row went quiet at the end.',
  'Beautifully shot and paced just right. Would happily watch it a second time.',
  'The performances carry this. Saw it with family and everyone, from my niece to my dad, was hooked.',
  'A rare one that earns its runtime. Stay for the final ten minutes.',
];
const MID = [
  'Good ideas and a strong first half, but it loses steam near the end. Still worth a watch.',
  'Nice music and lovely visuals. The story is predictable, though the leads make it enjoyable.',
  'Decent weekend watch. Not a classic, but I did not check my phone once.',
];
const LOW = ['Loved the premise, but the second half drags and the ending felt rushed.', 'Expected more. A few great scenes, wrapped in a very familiar story.'];

const customers = await db.select().from(s.users).where(sql`${s.users.phone} like '+91900000%'`);
const films = await db.select().from(s.movies).where(inArray(s.movies.status, ['now_showing']));
const existing = new Set((await db.select({ id: s.reviews.movieId }).from(s.reviews)).map((r) => r.id));

let made = 0;
for (const [fi, movie] of films.entries()) {
  if (existing.has(movie.id)) continue;
  // Each film gets a different taste curve, so the lists don't all look the same.
  const bias = [0.8, 0.6, 0.9, 0.4, 0.7][fi % 5]!;
  const count = 5 + ((fi * 3) % 6);
  for (let i = 0; i < Math.min(count, customers.length); i++) {
    const c = customers[(i + fi * 5) % customers.length]!;
    const roll = ((i * 37 + fi * 11) % 100) / 100;
    const rating = roll < bias * 0.55 ? 5 : roll < bias ? 4 : roll < bias + 0.15 ? 3 : roll < 0.95 ? 2 : 1;
    const bank = rating >= 4 ? GOOD : rating === 3 ? MID : LOW;
    const body = (i + fi) % 4 === 3 ? null : bank[(i + fi) % bank.length]!;
    const [booking] = await db
      .select({ id: s.bookings.id })
      .from(s.bookings)
      .innerJoin(s.shows, eq(s.shows.id, s.bookings.showId))
      .where(and(eq(s.bookings.userId, c.id), eq(s.bookings.status, 'confirmed'), eq(s.shows.movieId, movie.id), sql`${s.shows.startsAt} < now()`))
      .limit(1);
    await db.update(s.users).set({ name: NAMES[(i + fi * 5) % NAMES.length]! }).where(eq(s.users.id, c.id));
    const ago = ((i * 5 + fi * 3) % 40) + 1;
    await db
      .insert(s.reviews)
      .values({
        movieId: movie.id, userId: c.id, bookingId: booking?.id ?? null, rating, body,
        spoiler: body !== null && (i + fi) % 7 === 4,
        helpfulCount: (i * 7 + fi * 3) % 19,
        createdAt: new Date(Date.now() - ago * 86_400_000),
      })
      .onConflictDoNothing();
    made++;
  }
  const [agg] = await db.select({ n: sql<number>`count(*)::int`, avg: sql<number>`avg(${s.reviews.rating})::float` }).from(s.reviews).where(eq(s.reviews.movieId, movie.id));
  await db.update(s.movies).set({ ratingCount: agg?.n ?? 0, avgRating: agg?.avg ? Math.round(agg.avg * 10) / 10 : null }).where(eq(s.movies.id, movie.id));
}
console.log(`Added ${made} demo reviews across ${films.length} films`);
await close();
