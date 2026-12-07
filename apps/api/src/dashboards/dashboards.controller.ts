import { Controller, ForbiddenException, Get, Inject } from '@nestjs/common';
import type { AdminDashboard, PartnerDashboard } from '@cinekart/contracts';
import { bookings, cinemas, movies, partnerStaff, partners, screens, shows, users, type Database } from '@cinekart/db';
import { and, count, eq, gt, gte, inArray, sql } from 'drizzle-orm';
import { CurrentUser, Roles, type RequestUser } from '../common/auth.decorators';
import { istDayRange, istToday } from '../common/time';
import { DB } from '../infra/infra.module';

/** Starter dashboards. They exist now to prove role scoping; real widgets arrive with the partner/admin portals. */
@Controller({ version: '1' })
export class DashboardsController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Roles('partner_staff')
  @Get('partner/dashboard')
  async partner(@CurrentUser() current: RequestUser): Promise<PartnerDashboard> {
    // Scoped by the caller's own membership — never by an id from the request.
    const [membership] = await this.db
      .select({ id: partners.id, brandName: partners.brandName, status: partners.status })
      .from(partnerStaff)
      .innerJoin(partners, eq(partners.id, partnerStaff.partnerId))
      .where(eq(partnerStaff.userId, current.id));
    if (!membership) throw new ForbiddenException({ code: 'NO_PARTNER', message: 'No theater company linked to this account' });

    const [cinemaCount] = await this.db.select({ n: count() }).from(cinemas).where(eq(cinemas.partnerId, membership.id));
    const [screenCount] = await this.db
      .select({ n: count() })
      .from(screens)
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(eq(cinemas.partnerId, membership.id));
    const [showCount] = await this.db
      .select({ n: count() })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(eq(cinemas.partnerId, membership.id), gt(shows.startsAt, sql`now()`)));

    return {
      partner: membership,
      counts: { cinemas: cinemaCount?.n ?? 0, screens: screenCount?.n ?? 0, upcomingShows: showCount?.n ?? 0 },
    };
  }

  @Roles('admin')
  @Get('admin/dashboard')
  async admin(): Promise<AdminDashboard> {
    const today = istDayRange(istToday());
    const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
    const [customers, partnerCount, pending, movieCount, bookingsToday] = await Promise.all([
      one(this.db.select({ n: count() }).from(users).where(eq(users.role, 'customer'))),
      one(this.db.select({ n: count() }).from(partners)),
      one(this.db.select({ n: count() }).from(partners).where(inArray(partners.status, ['pending_kyc', 'under_review']))),
      one(this.db.select({ n: count() }).from(movies)),
      one(this.db.select({ n: count() }).from(bookings).where(and(eq(bookings.status, 'confirmed'), gte(bookings.createdAt, today.start)))),
    ]);
    return { counts: { customers, partners: partnerCount, partnersPendingReview: pending, movies: movieCount, bookingsToday } };
  }
}
