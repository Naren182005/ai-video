import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { cinemas, screens, shows, type Database } from '@cinekart/db';
import { and, eq } from 'drizzle-orm';
import { DB } from '../infra/infra.module';
import type { PartnerContext } from './access.guards';

type CinemaRow = typeof cinemas.$inferSelect;
type ScreenRow = typeof screens.$inferSelect;
type ShowRow = typeof shows.$inferSelect;

/**
 * Every partner-facing lookup of a cinema, screen or show goes through here. Each one is constrained to the
 * caller's own company (and their cinema scope, for restricted staff), and a miss is a 404, never a 403:
 * a partner must not be able to learn that another company's record exists.
 */
@Injectable()
export class PartnerScopeService {
  constructor(@Inject(DB) private readonly db: Database) {}

  private notFound(what: string): NotFoundException {
    return new NotFoundException({ code: `${what.toUpperCase()}_NOT_FOUND`, message: `${what} not found` });
  }

  /** Cinema ids this caller may touch, or null when unrestricted. */
  allowedCinemaIds(ctx: PartnerContext): string[] | null {
    return ctx.cinemaIds.length ? ctx.cinemaIds : null;
  }

  private allowed(ctx: PartnerContext, cinemaId: string): boolean {
    return !ctx.cinemaIds.length || ctx.cinemaIds.includes(cinemaId);
  }

  async cinema(ctx: PartnerContext, id: string): Promise<CinemaRow> {
    const [row] = await this.db.select().from(cinemas).where(and(eq(cinemas.id, id), eq(cinemas.partnerId, ctx.partnerId)));
    if (!row || !this.allowed(ctx, row.id)) throw this.notFound('Cinema');
    return row;
  }

  async screen(ctx: PartnerContext, id: string): Promise<ScreenRow & { cinemaId: string }> {
    const [row] = await this.db
      .select({ screen: screens })
      .from(screens)
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(eq(screens.id, id), eq(cinemas.partnerId, ctx.partnerId)));
    if (!row || !this.allowed(ctx, row.screen.cinemaId)) throw this.notFound('Screen');
    return row.screen;
  }

  async show(ctx: PartnerContext, id: string): Promise<ShowRow & { cinemaId: string }> {
    const [row] = await this.db
      .select({ show: shows, cinemaId: cinemas.id })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(eq(shows.id, id), eq(cinemas.partnerId, ctx.partnerId)));
    if (!row || !this.allowed(ctx, row.cinemaId)) throw this.notFound('Show');
    return { ...row.show, cinemaId: row.cinemaId };
  }
}
