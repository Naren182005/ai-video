import { Controller, Get, Query } from '@nestjs/common';
import { rangeQuery, type AdminMetrics, type PartnerMetrics, type RangeQuery } from '@cinekart/contracts';
import { AdminAccess, PartnerAccess, PartnerCtx, type PartnerContext } from '../common/access.guards';
import { Roles } from '../common/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { MetricsService } from './metrics.service';

@Controller({ version: '1' })
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  /** Owner and manager see money; cashiers and scanners do not get the dashboard. */
  @Roles('partner_staff')
  @PartnerAccess('manager')
  @Get('partner/metrics')
  partner(@PartnerCtx() ctx: PartnerContext, @Query(new ZodPipe(rangeQuery)) q: RangeQuery): Promise<PartnerMetrics> {
    return this.metrics.partner(ctx, q.range);
  }

  @Roles('admin')
  @AdminAccess()
  @Get('admin/metrics')
  admin(@Query(new ZodPipe(rangeQuery)) q: RangeQuery): Promise<AdminMetrics> {
    return this.metrics.admin(q.range);
  }
}
