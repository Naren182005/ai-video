/** Gives demo cast and crew a short bio, birth details and a few fan reviews. All invented. Safe to re-run. */
import { eq, isNull, sql } from 'drizzle-orm';
import { createDb } from './index';
import * as s from './schema';

const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
const { db, close } = createDb({ url, max: 1 });

const PLACES = ['Bengaluru', 'Chennai', 'Kochi', 'Hyderabad', 'Mumbai', 'Pune', 'Kolkata', 'Mysuru', 'Thiruvananthapuram', 'Delhi'];
const ACT_BIO = ['began on the stage before moving to the screen', 'is known for quiet, observant performances', 'came to film after a decade in television', 'is a fan favourite for comic timing', 'trained in classical dance and brings that physicality to every role'];
const CREW_BIO: Record<string, string> = {
  director: 'is a filmmaker known for warm, character-driven stories shot on real locations',
  writer: 'writes dialogue that sounds like people actually talk',
  music: 'blends folk instruments with modern production',
  cinematography: 'shoots with natural light wherever possible',
  editor: 'is known for patient, rhythmic cutting',
};
const GOOD = ['Always brings something fresh to the screen.', 'One of my favourites. Never a dull moment.', 'Consistently excellent work, and so underrated.', 'Whatever they are in, I will watch it.', 'Real craft. You can tell they care about the work.'];
const MID = ['Good, though I have seen better from them.', 'Solid work, a little predictable.'];

const rows = await db
  .select({ id: s.people.id, name: s.people.name, role: s.movieCredits.role })
  .from(s.people)
  .innerJoin(s.movieCredits, eq(s.movieCredits.personId, s.people.id))
  .where(isNull(s.people.bio));
const byPerson = new Map<string, { name: string; roles: Set<string> }>();
for (const r of rows) (byPerson.get(r.id) ?? byPerson.set(r.id, { name: r.name, roles: new Set() }).get(r.id)!).roles.add(r.role);

let i = 0;
for (const [pid, p] of byPerson) {
  const role = [...p.roles][0]!;
  const first = p.name.split(' ')[0]!;
  const bio = role === 'cast' ? `${first} ${ACT_BIO[i % ACT_BIO.length]}. Audiences remember ${first} for characters who feel lived-in rather than performed.` : `${first} ${CREW_BIO[role] ?? 'is a respected craftsperson'}. Collaborators describe the work as precise, generous and deeply prepared.`;
  const born = new Date(Date.UTC(1968 + ((i * 7) % 34), (i * 5) % 12, 1 + ((i * 11) % 27)));
  await db.update(s.people).set({ bio, birthDate: born.toISOString().slice(0, 10), birthPlace: PLACES[i % PLACES.length]! }).where(eq(s.people.id, pid));
  i++;
}

const customers = await db.select().from(s.users).where(sql`${s.users.phone} like '+91900000%'`);
const have = new Set((await db.select({ id: s.personReviews.personId }).from(s.personReviews)).map((r) => r.id));
let made = 0;
for (const [k, [pid]] of [...byPerson.entries()].entries()) {
  if (have.has(pid) || !customers.length) continue;
  const n = 1 + (k % 4);
  for (let j = 0; j < n; j++) {
    const u = customers[(k + j) % customers.length]!;
    const good = (k + j) % 5 !== 0;
    await db.insert(s.personReviews).values({ personId: pid, userId: u.id, rating: good ? 4 + ((k + j) % 2) : 3, body: good ? GOOD[(k + j) % GOOD.length] : MID[j % MID.length] }).onConflictDoNothing();
    made++;
  }
}
console.log(`Updated ${i} people, added ${made} reviews`);
await close();
