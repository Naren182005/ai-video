import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { listReviewsQuery, reviewInputSchema, type ListReviewsQuery, type ReviewInput, type ReviewItem, type ReviewsPage, type WatchlistItem } from '@cinekart/contracts';
import { movies, watchlist, type Database } from '@cinekart/db';
import { and, desc, eq } from 'drizzle-orm';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../infra/infra.module';
import { ReviewsService } from './reviews.service';

@Controller({ version: '1' })
export class EngagementController {
  constructor(
    private readonly reviews: ReviewsService,
    @Inject(DB) private readonly db: Database,
  ) {}

  // ── Reviews: reading is public, writing needs a customer account ──

  @Public()
  @Get('movies/:slug/reviews')
  list(@Param('slug') slug: string, @Query(new ZodPipe(listReviewsQuery)) q: ListReviewsQuery): Promise<ReviewsPage> {
    return this.reviews.list(slug, q);
  }

  @Roles('customer')
  @Get('movies/:slug/reviews/me')
  mine(@Param('slug') slug: string, @CurrentUser() user: RequestUser) {
    return this.reviews.mine(slug, user.id);
  }

  @Roles('customer')
  @Put('movies/:slug/review')
  save(@Param('slug') slug: string, @CurrentUser() user: RequestUser, @Body(new ZodPipe(reviewInputSchema)) body: ReviewInput): Promise<ReviewItem> {
    return this.reviews.upsert(slug, user.id, body);
  }

  @Roles('customer')
  @Delete('movies/:slug/review')
  @HttpCode(204)
  async remove(@Param('slug') slug: string, @CurrentUser() user: RequestUser): Promise<void> {
    await this.reviews.remove(slug, user.id);
  }

  @Roles('customer')
  @Post('reviews/:id/helpful')
  @HttpCode(200)
  helpful(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.reviews.toggleHelpful(id, user.id);
  }

  @Roles('customer')
  @Post('reviews/:id/report')
  @HttpCode(204)
  async report(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser): Promise<void> {
    await this.reviews.report(id, user.id);
  }

  // ── Watchlist ──

  @Roles('customer')
  @Get('account/watchlist')
  async watchlist(@CurrentUser() user: RequestUser): Promise<WatchlistItem[]> {
    const rows = await this.db
      .select({ movieId: movies.id, slug: movies.slug, title: movies.title, status: movies.status, releaseDate: movies.releaseDate, addedAt: watchlist.createdAt })
      .from(watchlist)
      .innerJoin(movies, eq(movies.id, watchlist.movieId))
      .where(eq(watchlist.userId, user.id))
      .orderBy(desc(watchlist.createdAt));
    return rows.map((r) => ({ ...r, posterUrl: null, addedAt: r.addedAt.toISOString() }));
  }

  @Roles('customer')
  @Put('account/watchlist/:slug')
  @HttpCode(204)
  async add(@Param('slug') slug: string, @CurrentUser() user: RequestUser): Promise<void> {
    const [m] = await this.db.select({ id: movies.id }).from(movies).where(eq(movies.slug, slug));
    if (!m) throw new NotFoundException({ code: 'MOVIE_NOT_FOUND', message: 'Movie not found' });
    await this.db.insert(watchlist).values({ userId: user.id, movieId: m.id }).onConflictDoNothing();
  }

  @Roles('customer')
  @Delete('account/watchlist/:slug')
  @HttpCode(204)
  async removeFromWatchlist(@Param('slug') slug: string, @CurrentUser() user: RequestUser): Promise<void> {
    const [m] = await this.db.select({ id: movies.id }).from(movies).where(eq(movies.slug, slug));
    if (m) await this.db.delete(watchlist).where(and(eq(watchlist.userId, user.id), eq(watchlist.movieId, m.id)));
  }
}
