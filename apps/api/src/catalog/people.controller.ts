import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { personReviewInputSchema, type PersonDetail, type PersonReviewInput, type PersonReviewItem, type PersonReviewsPage } from '@cinekart/contracts';
import { movieCredits, movies, people, personReviews, users, type Database } from '@cinekart/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../infra/infra.module';
import { CatalogService } from './catalog.service';

const display = (name: string | null) => {
  const p = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return !p.length ? 'A CineKart fan' : p.length === 1 ? p[0]! : `${p[0]} ${p[p.length - 1]![0]}.`;
};

@Controller({ version: '1' })
export class PeopleController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly catalog: CatalogService,
  ) {}

  private async ensure(id: string) {
    const [p] = await this.db.select().from(people).where(eq(people.id, id));
    if (!p) throw new NotFoundException({ code: 'PERSON_NOT_FOUND', message: 'Person not found' });
    return p;
  }

  @Public()
  @Get('people/:id')
  async detail(@Param('id', ParseUUIDPipe) id: string): Promise<PersonDetail> {
    const p = await this.ensure(id);
    const credits = await this.db
      .select({ movieId: movieCredits.movieId, role: movieCredits.role, character: movieCredits.character })
      .from(movieCredits)
      .innerJoin(movies, eq(movies.id, movieCredits.movieId))
      .where(and(eq(movieCredits.personId, id), inArray(movies.status, ['now_showing', 'coming_soon'])));
    const summaries = credits.length ? await this.catalog.byIds([...new Set(credits.map((c) => c.movieId))]) : [];
    const dist = await this.db
      .select({ rating: personReviews.rating, n: sql<number>`count(*)::int` })
      .from(personReviews)
      .where(eq(personReviews.personId, id))
      .groupBy(personReviews.rating);
    const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    let count = 0, sum = 0;
    for (const d of dist) { distribution[d.rating - 1] = d.n; count += d.n; sum += d.rating * d.n; }
    const status = new Map((await this.db.select({ id: movies.id, status: movies.status }).from(movies).where(inArray(movies.id, credits.map((c) => c.movieId).concat('00000000-0000-0000-0000-000000000000')))).map((m) => [m.id, m.status]));
    return {
      id: p.id,
      name: p.name,
      photoUrl: this.catalog.mediaUrl(p.photoUrl),
      bio: p.bio,
      birthDate: p.birthDate,
      birthPlace: p.birthPlace,
      roles: [...new Set(credits.map((c) => c.role))],
      rating: { avg: count ? Math.round((sum / count) * 10) / 10 : null, count, distribution },
      filmography: credits.flatMap((c) => {
        const m = summaries.find((s) => s.id === c.movieId);
        return m ? [{ ...m, role: c.role, character: c.character, status: status.get(m.id) ?? 'now_showing' }] : [];
      }),
    };
  }

  @Public()
  @Get('people/:id/reviews')
  async reviews(@Param('id', ParseUUIDPipe) id: string): Promise<PersonReviewsPage> {
    await this.ensure(id);
    const rows = await this.db
      .select({ r: personReviews, name: users.name })
      .from(personReviews)
      .innerJoin(users, eq(users.id, personReviews.userId))
      .where(eq(personReviews.personId, id))
      .orderBy(desc(personReviews.createdAt))
      .limit(50);
    return { items: rows.map((x) => this.item(x.r, x.name)), total: rows.length, mine: null };
  }

  @Roles('customer')
  @Get('people/:id/reviews/me')
  async mine(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser): Promise<PersonReviewItem | null> {
    const [x] = await this.db
      .select({ r: personReviews, name: users.name })
      .from(personReviews)
      .innerJoin(users, eq(users.id, personReviews.userId))
      .where(and(eq(personReviews.personId, id), eq(personReviews.userId, user.id)));
    return x ? this.item(x.r, x.name) : null;
  }

  @Roles('customer')
  @Put('people/:id/review')
  async save(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser, @Body(new ZodPipe(personReviewInputSchema)) body: PersonReviewInput): Promise<PersonReviewItem> {
    await this.ensure(id);
    const [row] = await this.db
      .insert(personReviews)
      .values({ personId: id, userId: user.id, rating: body.rating, body: body.body || null })
      .onConflictDoUpdate({ target: [personReviews.userId, personReviews.personId], set: { rating: body.rating, body: body.body || null, updatedAt: new Date() } })
      .returning();
    const [u] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, user.id));
    return this.item(row!, u?.name ?? null);
  }

  @Roles('customer')
  @Delete('people/:id/review')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser): Promise<void> {
    await this.db.delete(personReviews).where(and(eq(personReviews.personId, id), eq(personReviews.userId, user.id)));
  }

  private item(r: typeof personReviews.$inferSelect, name: string | null): PersonReviewItem {
    return { id: r.id, rating: r.rating, body: r.body, author: display(name), createdAt: r.createdAt.toISOString() };
  }
}
