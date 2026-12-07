import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminRole, PartnerStaffRole, PartnerStatus } from '@cinekart/contracts';
import { adminProfiles, partners, partnerStaff, users, type Database } from '@cinekart/db';
import { eq } from 'drizzle-orm';
import type { RequestUser } from './auth.decorators';
import { DB } from '../infra/infra.module';

// ───────── Admin sub-roles ─────────
const ADMIN_ACCESS = 'adminAccess';
/** Limit an admin route to these admin roles. super_admin always passes. No arguments = any admin. */
export const AdminAccess = (...roles: AdminRole[]) => SetMetadata(ADMIN_ACCESS, roles);

// ───────── Partner staff roles ─────────
const PARTNER_ACCESS = 'partnerAccess';
/** Limit a partner route to these staff roles. owner always passes. No arguments = any staff member. */
export const PartnerAccess = (...roles: PartnerStaffRole[]) => SetMetadata(PARTNER_ACCESS, roles);

export interface PartnerContext {
  userId: string;
  partnerId: string;
  staffRole: PartnerStaffRole;
  /** Empty = all cinemas of the company. */
  cinemaIds: string[];
  partnerStatus: PartnerStatus;
}
export interface AdminContext {
  userId: string;
  adminRole: AdminRole;
}

export const PartnerCtx = createParamDecorator((_: unknown, ctx: ExecutionContext): PartnerContext => ctx.switchToHttp().getRequest().partner);
export const AdminCtx = createParamDecorator((_: unknown, ctx: ExecutionContext): AdminContext => ctx.switchToHttp().getRequest().admin);

@Injectable()
export class AdminAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: Database,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ADMIN_ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (!roles) return true;
    const req = ctx.switchToHttp().getRequest<{ user?: RequestUser; admin?: AdminContext }>();
    if (!req.user) throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Sign in required' });
    if (req.user.role !== 'admin') throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Not allowed' });

    // Read from the database on every request, so a blocked or demoted admin loses access immediately
    // rather than when their 15-minute token expires.
    const [row] = await this.db
      .select({ role: adminProfiles.role, status: users.status })
      .from(adminProfiles)
      .innerJoin(users, eq(users.id, adminProfiles.userId))
      .where(eq(adminProfiles.userId, req.user.id));
    if (!row || row.status !== 'active') throw new ForbiddenException({ code: 'ACCOUNT_DISABLED', message: 'This account is disabled' });
    if (roles.length && row.role !== 'super_admin' && !roles.includes(row.role)) {
      throw new ForbiddenException({ code: 'INSUFFICIENT_ROLE', message: `Your admin role (${row.role}) cannot do this` });
    }
    req.admin = { userId: req.user.id, adminRole: row.role };
    return true;
  }
}

@Injectable()
export class PartnerGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: Database,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<PartnerStaffRole[] | undefined>(PARTNER_ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (!roles) return true;
    const req = ctx.switchToHttp().getRequest<{ user?: RequestUser; partner?: PartnerContext }>();
    if (!req.user) throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Sign in required' });
    if (req.user.role !== 'partner_staff') throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Not allowed' });

    const [row] = await this.db
      .select({
        partnerId: partnerStaff.partnerId,
        staffRole: partnerStaff.role,
        cinemaIds: partnerStaff.cinemaIds,
        partnerStatus: partners.status,
        userStatus: users.status,
      })
      .from(partnerStaff)
      .innerJoin(partners, eq(partners.id, partnerStaff.partnerId))
      .innerJoin(users, eq(users.id, partnerStaff.userId))
      .where(eq(partnerStaff.userId, req.user.id));
    if (!row || row.userStatus !== 'active') throw new ForbiddenException({ code: 'ACCOUNT_DISABLED', message: 'This account is disabled' });
    if (row.partnerStatus === 'suspended') throw new ForbiddenException({ code: 'PARTNER_SUSPENDED', message: 'This company is suspended. Contact CineKart support.' });
    if (roles.length && row.staffRole !== 'owner' && !roles.includes(row.staffRole)) {
      throw new ForbiddenException({ code: 'INSUFFICIENT_ROLE', message: `Your role (${row.staffRole}) cannot do this` });
    }
    req.partner = {
      userId: req.user.id,
      partnerId: row.partnerId,
      staffRole: row.staffRole,
      cinemaIds: row.cinemaIds ?? [],
      partnerStatus: row.partnerStatus,
    };
    return true;
  }
}
