import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  adminUsersQuery,
  createAdminSchema,
  paginationQuery,
  reasonSchema,
  type AdminAccountRow,
  type AdminCreated,
  type AdminUserRow,
  type AdminUsersQuery,
  type CreateAdminInput,
  type Page,
  type PaginationQuery,
  type ReasonInput,
} from '@cinekart/contracts';
import { adminProfiles, bookings, refreshTokens, users, type Database } from '@cinekart/db';
import { randomBytes } from 'node:crypto';
import { and, count, eq, ilike, or, sql } from 'drizzle-orm';
import { AdminAccess, AdminCtx, type AdminContext } from '../common/access.guards';
import { Actor, AuditService, type ActorInfo } from '../common/audit.service';
import { Roles } from '../common/auth.decorators';
import { and2, containsPattern, iso, offsetOf, orConflict, toPage } from '../common/util';
import { ZodPipe } from '../common/zod.pipe';
import { PasswordService } from '../auth/password.service';
import { TotpService } from '../auth/totp.service';
import { DB } from '../infra/infra.module';

@Roles('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminPeopleController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly totp: TotpService,
  ) {}

  // ───────── Customers ─────────

  @AdminAccess('ops', 'support')
  @Get('users')
  async users(@Query(new ZodPipe(adminUsersQuery)) q: AdminUsersQuery): Promise<Page<AdminUserRow>> {
    const where = and2([
      eq(users.role, 'customer') as never,
      q.status ? (eq(users.status, q.status) as never) : undefined,
      q.q ? (or(ilike(users.name, containsPattern(q.q)), ilike(users.phone, containsPattern(q.q)), ilike(users.email, containsPattern(q.q))) as never) : undefined,
    ]);
    const [rows, [total]] = await Promise.all([
      this.db
        .select({
          id: users.id,
          name: users.name,
          phone: users.phone,
          email: users.email,
          status: users.status,
          createdAt: users.createdAt,
          lastLoginAt: users.lastLoginAt,
          bookings: sql<number>`(select count(*)::int from ${bookings} where ${bookings.userId} = ${users.id} and ${bookings.status} = 'confirmed')`,
        })
        .from(users)
        .where(where)
        .orderBy(sql`${users.createdAt} desc`)
        .limit(q.pageSize)
        .offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(users).where(where),
    ]);
    return toPage(rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)!, lastLoginAt: iso(r.lastLoginAt) })), total?.n ?? 0, q.page, q.pageSize);
  }

  @AdminAccess('ops', 'support')
  @Post('users/:id/block')
  @HttpCode(200)
  async block(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reasonSchema)) body: ReasonInput, @Actor() actor: ActorInfo) {
    await this.setCustomerStatus(id, 'blocked');
    // Kill live sessions now; the access token (15 min) is also rejected where status is re-checked.
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
    await this.audit.log(actor, { action: 'user.block', entityType: 'user', entityId: id, after: body });
    return { ok: true };
  }

  @AdminAccess('ops', 'support')
  @Post('users/:id/unblock')
  @HttpCode(200)
  async unblock(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    await this.setCustomerStatus(id, 'active');
    await this.audit.log(actor, { action: 'user.unblock', entityType: 'user', entityId: id });
    return { ok: true };
  }

  private async setCustomerStatus(id: string, status: 'active' | 'blocked'): Promise<void> {
    const res = await this.db
      .update(users)
      .set({ status })
      .where(and(eq(users.id, id), eq(users.role, 'customer')))
      .returning({ id: users.id });
    if (!res.length) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Customer not found' });
  }

  // ───────── Admin accounts (super_admin only) ─────────

  @AdminAccess('super_admin')
  @Get('admins')
  async admins(@Query(new ZodPipe(paginationQuery)) q: PaginationQuery): Promise<Page<AdminAccountRow>> {
    const where = q.q ? or(ilike(users.name, containsPattern(q.q)), ilike(users.email, containsPattern(q.q))) : undefined;
    const [rows, [total]] = await Promise.all([
      this.db
        .select({ userId: users.id, name: users.name, email: users.email, role: adminProfiles.role, status: users.status, lastLoginAt: users.lastLoginAt })
        .from(adminProfiles)
        .innerJoin(users, eq(users.id, adminProfiles.userId))
        .where(where)
        .orderBy(users.createdAt)
        .limit(q.pageSize)
        .offset(offsetOf(q.page, q.pageSize)),
      this.db.select({ n: count() }).from(adminProfiles).innerJoin(users, eq(users.id, adminProfiles.userId)).where(where),
    ]);
    return toPage(rows.map(({ status, lastLoginAt, ...r }) => ({ ...r, active: status === 'active', lastLoginAt: iso(lastLoginAt) })), total?.n ?? 0, q.page, q.pageSize);
  }

  @AdminAccess('super_admin')
  @Post('admins')
  async createAdmin(@Body(new ZodPipe(createAdminSchema)) body: CreateAdminInput, @Actor() actor: ActorInfo): Promise<AdminCreated> {
    const password = randomBytes(15).toString('base64url');
    const secret = this.totp.generateSecret();
    const passwordHash = await this.passwords.hash(password);
    const [created] = await orConflict(
      () =>
        this.db.transaction(async (tx) => {
          const [u] = await tx
            .insert(users)
            .values({ role: 'admin', email: body.email, name: body.name, passwordHash, totpSecretEnc: this.totp.encrypt(secret), passwordMustChange: true })
            .returning({ id: users.id });
          await tx.insert(adminProfiles).values({ userId: u!.id, role: body.role });
          return [u!];
        }),
      'EMAIL_TAKEN',
      'An account with this email already exists',
    );
    await this.audit.log(actor, { action: 'admin.create', entityType: 'admin', entityId: created!.id, after: { email: body.email, role: body.role } });
    return {
      admin: { userId: created!.id, name: body.name, email: body.email, role: body.role, active: true, lastLoginAt: null },
      temporaryPassword: password,
      totpSecret: secret,
      otpauthUri: this.totp.otpauthUri(secret, body.email),
    };
  }

  /** New password and new authenticator for an admin who lost theirs. */
  @AdminAccess('super_admin')
  @Post('admins/:id/reset')
  @HttpCode(200)
  async resetAdmin(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo): Promise<AdminCreated> {
    const row = await this.adminRow(id);
    const password = randomBytes(15).toString('base64url');
    const secret = this.totp.generateSecret();
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash: await this.passwords.hash(password), totpSecretEnc: this.totp.encrypt(secret), passwordMustChange: true }).where(eq(users.id, id));
      await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
    });
    await this.audit.log(actor, { action: 'admin.reset', entityType: 'admin', entityId: id });
    return {
      admin: { userId: id, name: row.name, email: row.email, role: row.role, active: row.status === 'active', lastLoginAt: iso(row.lastLoginAt) },
      temporaryPassword: password,
      totpSecret: secret,
      otpauthUri: this.totp.otpauthUri(secret, row.email ?? 'admin'),
    };
  }

  @AdminAccess('super_admin')
  @Post('admins/:id/deactivate')
  @HttpCode(200)
  async deactivate(@Param('id', ParseUUIDPipe) id: string, @AdminCtx() me: AdminContext, @Actor() actor: ActorInfo) {
    if (id === me.userId) throw new BadRequestException({ code: 'CANNOT_DEACTIVATE_SELF', message: 'You cannot deactivate your own account' });
    const row = await this.adminRow(id);
    if (row.role === 'super_admin' && row.status === 'active') {
      const [others] = await this.db
        .select({ n: count() })
        .from(adminProfiles)
        .innerJoin(users, eq(users.id, adminProfiles.userId))
        .where(and(eq(adminProfiles.role, 'super_admin'), eq(users.status, 'active')));
      if ((others?.n ?? 0) <= 1) throw new ConflictException({ code: 'LAST_SUPER_ADMIN', message: 'There must be at least one active super admin' });
    }
    await this.db.update(users).set({ status: 'blocked' }).where(eq(users.id, id));
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, id));
    await this.audit.log(actor, { action: 'admin.deactivate', entityType: 'admin', entityId: id });
    return { ok: true };
  }

  @AdminAccess('super_admin')
  @Post('admins/:id/activate')
  @HttpCode(200)
  async activate(@Param('id', ParseUUIDPipe) id: string, @Actor() actor: ActorInfo) {
    await this.adminRow(id);
    await this.db.update(users).set({ status: 'active' }).where(eq(users.id, id));
    await this.audit.log(actor, { action: 'admin.activate', entityType: 'admin', entityId: id });
    return { ok: true };
  }

  private async adminRow(id: string) {
    const [row] = await this.db
      .select({ name: users.name, email: users.email, status: users.status, lastLoginAt: users.lastLoginAt, role: adminProfiles.role })
      .from(adminProfiles)
      .innerJoin(users, eq(users.id, adminProfiles.userId))
      .where(eq(adminProfiles.userId, id));
    if (!row) throw new NotFoundException({ code: 'ADMIN_NOT_FOUND', message: 'Admin not found' });
    return row;
  }
}
