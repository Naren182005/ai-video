import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { CatalogController } from './catalog/catalog.controller';
import { CatalogService } from './catalog/catalog.service';
import { EngagementController } from './catalog/engagement.controller';
import { ReviewsService } from './catalog/reviews.service';
import { DashboardsController } from './dashboards/dashboards.controller';
import { HealthController } from './health/health.controller';
import { InfraModule } from './infra/infra.module';
import { InventoryService } from './inventory/inventory.service';
import { ShowsController } from './shows/shows.controller';
import { ShowsService } from './shows/shows.service';
import { PublicVenuesController, VenuesController } from './venues/venues.controller';
import { PeopleController } from './catalog/people.controller';
import { AdminPartnersController } from './admin/admin-partners.controller';
import { AdminMoviesController } from './admin/admin-movies.controller';
import { AdminPeopleController } from './admin/admin-people.controller';
import { AdminConfigController } from './admin/admin-config.controller';
import { PartnerVenuesController } from './partner/partner-venues.controller';
import { PartnerShowsController } from './partner/partner-shows.controller';
import { PartnerAccountController } from './partner/partner-account.controller';
import { MediaController } from './admin/media.controller';
import { MetricsController } from './metrics/metrics.controller';
import { MetricsService } from './metrics/metrics.service';
import { DemoPaymentController } from './bookings/demo-payment.controller';
import { BookingsQueryService } from './bookings/bookings-query.service';

const isDev = process.env.NODE_ENV !== 'production';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'test' ? 'silent' : isDev ? 'debug' : 'info',
        transport: isDev && process.env.NODE_ENV !== 'test' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
      },
    }),
    // Baseline per-IP limit; sensitive routes set stricter @Throttle values.
    // TODO(scale): switch to Redis-backed storage when running multiple API replicas.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    InfraModule,
    CommonModule,
    AuthModule,
  ],
  controllers: [
    DemoPaymentController,
    HealthController,
    DashboardsController,
    VenuesController,
    PublicVenuesController,
    PeopleController,
    CatalogController,
    EngagementController,
    ShowsController,
    AdminPartnersController,
    AdminMoviesController,
    AdminPeopleController,
    AdminConfigController,
    MediaController,
    PartnerVenuesController,
    PartnerShowsController,
    PartnerAccountController,
    MetricsController,
  ],
  providers: [CatalogService, ReviewsService, ShowsService, InventoryService, MetricsService, BookingsQueryService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
