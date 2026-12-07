/** Fills demo films with an invented cast and crew (all names are fictional). Safe to re-run: it only fills films that have none. */
import { sql } from 'drizzle-orm';
import { createDb } from './index';
import * as s from './schema';

const url = process.env.DATABASE_URL ?? 'postgres://cinekart:cinekart@localhost:5432/cinekart';
const { db, close } = createDb({ url, max: 1 });

const ACTORS = ['Aarav Menon', 'Diya Varma', 'Kabir Sethi', 'Lakshmi Narayan', 'Rhea Kapoor', 'Tanmay Joshi', 'Zoya Qureshi', 'Harish Gowda', 'Nandini Bhat', 'Samar Dutta', 'Pooja Hegde Rao', 'Vihaan Pillai', 'Aditi Sharma', 'Ravi Teja Naidu', 'Mira Fernandes', 'Dev Malhotra'];
const CHARS = ['Lead', 'Arjun', 'Meera', 'Inspector Rao', 'Grandmother', 'Best friend', 'The stranger', 'Captain', 'Doctor', 'Neighbour'];
const DIRECTORS = ['Anjali Deshmukh', 'Rohit Venkat', 'Sameera Nair', 'Kiran Bedi Rao', 'Farhan Lodhi'];
const WRITERS = ['Neel Banerjee', 'Priya Chandran', 'Ishaan Roy', 'Tara Mehta'];
const MUSIC = ['Ilan Raghavan', 'Sahana Murthy', 'Vikram Dev'];
const DOP = ['Omar Siddiqui', 'Leela Pai', 'Gautam Krishnan'];
const EDITORS = ['Jaya Prakash', 'Mohan Lal Iyer'];

const films = await db.select().from(s.movies);
const have = new Set((await db.select({ id: s.movieCredits.movieId }).from(s.movieCredits)).map((r) => r.id));
let n = 0;
for (const [fi, m] of films.entries()) {
  if (have.has(m.id)) continue;
  const person = async (name: string) => {
    const [found] = await db.select({ id: s.people.id }).from(s.people).where(sql`${s.people.name} = ${name}`).limit(1);
    if (found) return found.id;
    const [p] = await db.insert(s.people).values({ name }).returning({ id: s.people.id });
    return p!.id;
  };
  const pick = (arr: string[], k: number) => arr[(fi + k) % arr.length]!;
  const rows: { personId: string; role: string; character: string | null; order: number }[] = [];
  for (let k = 0; k < 7; k++) rows.push({ personId: await person(ACTORS[(fi * 3 + k) % ACTORS.length]!), role: 'cast', character: CHARS[(fi + k) % CHARS.length]!, order: k });
  rows.push({ personId: await person(pick(DIRECTORS, 0)), role: 'director', character: null, order: 0 });
  rows.push({ personId: await person(pick(WRITERS, 1)), role: 'writer', character: null, order: 1 });
  rows.push({ personId: await person(pick(MUSIC, 2)), role: 'music', character: null, order: 2 });
  rows.push({ personId: await person(pick(DOP, 0)), role: 'cinematography', character: null, order: 3 });
  rows.push({ personId: await person(pick(EDITORS, 1)), role: 'editor', character: null, order: 4 });
  await db.insert(s.movieCredits).values(rows.map((r) => ({ ...r, movieId: m.id })));
  n++;
}
console.log(`Added credits to ${n} film(s)`);
await close();
