import { adminProfiles, partners, partnerStaff, type Database, type users } from '@cinekart/db';
import type { Audience, AuthUser, UserRole } from '@cinekart/contracts';
import { eq } from 'drizzle-orm';

export type UserRow = typeof users.$inferSelect;

export const audienceOf = (role: UserRole): Audience =>
  role === 'admin' ? 'admin' : role === 'partner_staff' ? 'partner' : 'customer';

/** The user as sent to clients: never includes the password hash or TOTP secret. */
export async function loadAuthUser(db: Database, u: UserRow): Promise<AuthUser> {
  const base: AuthUser = {
    id: u.id,
    phone: u.phone,
    email: u.email,
    name: u.name,
    role: u.role,
    totpEnabled: u.totpSecretEnc !== null,
    mustChangePassword: u.passwordMustChange,
  };

  if (u.role === 'partner_staff') {
    const [row] = await db
      .select({ id: partners.id, brandName: partners.brandName, status: partners.status, staffRole: partnerStaff.role })
      .from(partnerStaff)
      .innerJoin(partners, eq(partners.id, partnerStaff.partnerId))
      .where(eq(partnerStaff.userId, u.id))
      .limit(1);
    if (row) base.partner = row;
  } else if (u.role === 'admin') {
    const [row] = await db.select({ role: adminProfiles.role }).from(adminProfiles).where(eq(adminProfiles.userId, u.id));
    if (row) base.adminRole = row.role;
  }
  return base;
}
