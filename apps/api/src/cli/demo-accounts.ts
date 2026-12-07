/**
 * DEVELOPMENT ONLY. Creates sign-in accounts for the seeded "Demo Cinemas" company, so the partner portal
 * has something to log into. Run after `pnpm db:seed`:   pnpm demo:accounts
 * Refuses to run when NODE_ENV=production.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

function loadLocalEnv(): void {
  for (let dir = __dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, '.env');
    if (existsSync(file)) return process.loadEnvFile(file);
  }
}
loadLocalEnv();

const PASSWORD = 'Demo-Pass-2026!';
const ACCOUNTS = [
  { email: 'owner@demo-cinemas.test', name: 'Demo Owner', role: 'owner' as const },
  { email: 'manager@demo-cinemas.test', name: 'Demo Manager', role: 'manager' as const },
  { email: 'cashier@demo-cinemas.test', name: 'Demo Cashier', role: 'cashier' as const },
];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts are for development only.');
  const { createDb, partners, partnerStaff, users } = await import('@cinekart/db');
  const { eq } = await import('drizzle-orm');
  const { loadEnv } = await import('../config/env');
  const { PasswordService } = await import('../auth/password.service');

  const env = loadEnv();
  const { db, close } = createDb({ url: env.DATABASE_URL, max: 1 });
  try {
    const [partner] = await db.select().from(partners).where(eq(partners.brandName, 'Demo Cinemas'));
    if (!partner) throw new Error('Run `pnpm db:seed` first: the Demo Cinemas company does not exist.');
    const passwordHash = await new PasswordService().hash(PASSWORD);

    for (const a of ACCOUNTS) {
      const [existing] = await db.select().from(users).where(eq(users.email, a.email));
      const userId =
        existing?.id ??
        (await db.insert(users).values({ role: 'partner_staff', email: a.email, name: a.name, passwordHash }).returning({ id: users.id }))[0]!.id;
      if (existing) await db.update(users).set({ passwordHash, status: 'active', passwordMustChange: false }).where(eq(users.id, userId));
      await db
        .insert(partnerStaff)
        .values({ partnerId: partner.id, userId, role: a.role })
        .onConflictDoUpdate({ target: [partnerStaff.partnerId, partnerStaff.userId], set: { role: a.role } });
    }
    console.log('\nDemo partner accounts (development only):');
    for (const a of ACCOUNTS) console.log(`  ${a.role.padEnd(8)} ${a.email}`);
    console.log(`  password for all: ${PASSWORD}\n`);
  } finally {
    await close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
