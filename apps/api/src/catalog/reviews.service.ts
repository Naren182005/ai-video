import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ListReviewsQuery, RatingSummary, ReviewInput, ReviewItem, ReviewsPage } from '@cinekart/contracts';
import { bookings, movies, reviewReports, reviews, reviewVotes, shows, users, type Database } from '@cinekart/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { DB } from '../infra/infra.module';

/** Reports from this many different people hide a review until a moderator looks at it. */
const HIDE_AT_REPORTS = 3;

@Injectable()
export class ReviewsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  private async movieId(slug: string): Promise<string> {
    const [m] = await this.db.select({ id: movies.id }).from(movies).where(eq(movies.slug, slug));
    if (!m) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
    return m.id;
  }

  /** "Ananya R." style: enough to feel human without exposing a phone number. */
  private display(name: string | null): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'A CineKart fan';
    return parts.length === 1 ? parts[0]! : `${parts[0]} ${parts[parts.length - 1]![0]}.`;
  }

  async summary(movieId: string): Promise<RatingSummary> {
    const rows = await this.db
      .select({
        rating: reviews.rating,
        n: sql<number>`count(*)::int`,
        verified: sql<number>`count(${reviews.bookingId})::int`,
      })
      .from(reviews)
      .where(and(eq(reviews.movieId, movieId), eq(reviews.isHidden, false)))
      .groupBy(reviews.rating);
    const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    let count = 0, sum = 0;
    for (const r of rows) {
      dist[r.rating - 1] = r.n;
      count += r.n;
      sum += r.rating * r.n;
    }
    const [v] = await this.db
      .select({ n: sql<number>`count(*)::int`, avg: sql<number | null>`avg(${reviews.rating})::float` })
      .from(reviews)
      .where(and(eq(reviews.movieId, movieId), eq(reviews.isHidden, false), sql`${reviews.bookingId} is not null`));
    return { avg: count ? Math.round((sum / count) * 10) / 10 : null, count, verifiedAvg: v?.avg ? Math.round(v.avg * 10) / 10 : null, verifiedCount: v?.n ?? 0, distribution: dist };
  }

  async list(slug: string, q: ListReviewsQuery): Promise<ReviewsPage> {
    const movieId = await this.movieId(slug);
    const where = and(eq(reviews.movieId, movieId), eq(reviews.isHidden, false), q.verified === '1' ? sql`${reviews.bookingId} is not null` : undefined);
    const order = {
      helpful: [desc(reviews.helpfulCount), desc(reviews.createdAt)],
      newest: [desc(reviews.createdAt)],
      highest: [desc(reviews.rating), desc(reviews.createdAt)],
      lowest: [asc(reviews.rating), desc(reviews.createdAt)],
    }[q.sort];
    const [rows, [total], summary] = await Promise.all([
      this.db
        .select({ r: reviews, name: users.name })
        .from(reviews)
        .innerJoin(users, eq(users.id, reviews.userId))
        .where(where)
        .orderBy(...order)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
      this.db.select({ n: sql<number>`count(*)::int` }).from(reviews).where(where),
      this.summary(movieId),
    ]);
    return { summary, items: rows.map((x) => this.item(x.r, x.name, null, new Set())), total: total?.n ?? 0, page: q.page, pageSize: q.pageSize, mine: null, canVerify: false };
  }

  /** What only a signed-in caller can know: their own review, which ones they found helpful, whether they can be "verified". */
  async mine(slug: string, userId: string): Promise<{ mine: ReviewItem | null; votedIds: string[]; canVerify: boolean }> {
    const movieId = await this.movieId(slug);
    const [own] = await this.db.select({ r: reviews, name: users.name }).from(reviews).innerJoin(users, eq(users.id, reviews.userId)).where(and(eq(reviews.movieId, movieId), eq(reviews.userId, userId)));
    const voted = await this.db
      .select({ id: reviewVotes.reviewId })
      .from(reviewVotes)
      .innerJoin(reviews, eq(reviews.id, reviewVotes.reviewId))
      .where(and(eq(reviewVotes.userId, userId), eq(reviews.movieId, movieId)));
    const canVerify = !!(await this.watchedBooking(movieId, userId));
    return { mine: own ? this.item(own.r, own.name, userId, new Set(voted.map((v) => v.id))) : null, votedIds: voted.map((v) => v.id), canVerify };
  }

  /** A confirmed booking for any show of this movie that has already started. */
  private async watchedBooking(movieId: string, userId: string): Promise<string | null> {
    const [b] = await this.db
      .select({ id: bookings.id })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .where(and(eq(bookings.userId, userId), eq(bookings.status, 'confirmed'), eq(shows.movieId, movieId), sql`${shows.startsAt} < now()`))
      .orderBy(desc(shows.startsAt))
      .limit(1);
    return b?.id ?? null;
  }

  async upsert(slug: string, userId: string, input: ReviewInput): Promise<ReviewItem> {
    const movieId = await this.movieId(slug);
    const [movie] = await this.db.select({ status: movies.status }).from(movies).where(eq(movies.id, movieId));
    if (movie?.status === 'coming_soon') throw new ConflictException({ code: 'NOT_RELEASED', message: 'You can rate a film once it is in cinemas' });
    const bookingId = await this.watchedBooking(movieId, userId);
    const body = input.body?.trim() || null;
    const [row] = await this.db
      .insert(reviews)
      .values({ movieId, userId, bookingId, rating: input.rating, body, spoiler: input.spoiler && !!body })
      .onConflictDoUpdate({ target: [reviews.userId, reviews.movieId], set: { rating: input.rating, body, spoiler: input.spoiler && !!body, bookingId, updatedAt: new Date() } })
      .returning();
    await this.refreshAggregate(movieId);
    const [u] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, userId));
    return this.item(row!, u?.name ?? null, userId, new Set());
  }

  async remove(slug: string, userId: string): Promise<void> {
    const movieId = await this.movieId(slug);
    await this.db.delete(reviews).where(and(eq(reviews.movieId, movieId), eq(reviews.userId, userId)));
    await this.refreshAggregate(movieId);
  }

  async toggleHelpful(reviewId: string, userId: string): Promise<{ helpfulCount: number; voted: boolean }> {
    const [r] = await this.db.select().from(reviews).where(eq(reviews.id, reviewId));
    if (!r || r.isHidden) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    if (r.userId === userId) throw new ForbiddenException({ code: 'OWN_REVIEW', message: "You can't mark your own review helpful" });
    const removed = await this.db.delete(reviewVotes).where(and(eq(reviewVotes.reviewId, reviewId), eq(reviewVotes.userId, userId))).returning();
    if (!removed.length) await this.db.insert(reviewVotes).values({ reviewId, userId }).onConflictDoNothing();
    const [{ n } = { n: 0 }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(reviewVotes).where(eq(reviewVotes.reviewId, reviewId));
    await this.db.update(reviews).set({ helpfulCount: n }).where(eq(reviews.id, reviewId));
    return { helpfulCount: n, voted: !removed.length };
  }

  async report(reviewId: string, userId: string): Promise<void> {
    const [r] = await this.db.select().from(reviews).where(eq(reviews.id, reviewId));
    if (!r) throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    if (r.userId === userId) throw new BadRequestException({ code: 'OWN_REVIEW', message: "That's your own review" });
    await this.db.insert(reviewReports).values({ reviewId, userId }).onConflictDoNothing();
    const [{ n } = { n: 0 }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(reviewReports).where(eq(reviewReports.reviewId, reviewId));
    await this.db.update(reviews).set({ reportCount: n, isHidden: n >= HIDE_AT_REPORTS }).where(eq(reviews.id, reviewId));
    if (n >= HIDE_AT_REPORTS) await this.refreshAggregate(r.movieId);
  }

  /** Keeps the cached average on the movie row (used by lists and sorting) in step with its visible reviews. */
  async refreshAggregate(movieId: string): Promise<void> {
    const [agg] = await this.db
      .select({ n: sql<number>`count(*)::int`, avg: sql<number | null>`avg(${reviews.rating})::float` })
      .from(reviews)
      .where(and(eq(reviews.movieId, movieId), eq(reviews.isHidden, false)));
    await this.db.update(movies).set({ ratingCount: agg?.n ?? 0, avgRating: agg?.avg ? Math.round(agg.avg * 10) / 10 : null }).where(eq(movies.id, movieId));
  }

  private item(r: typeof reviews.$inferSelect, name: string | null, viewer: string | null, voted: Set<string>): ReviewItem {
    return {
      id: r.id,
      rating: r.rating,
      body: r.body,
      spoiler: r.spoiler,
      verified: r.bookingId !== null,
      author: this.display(name),
      helpfulCount: r.helpfulCount,
      createdAt: r.createdAt.toISOString(),
      mine: viewer !== null && r.userId === viewer,
      votedHelpful: voted.has(r.id),
    };
  }
}
