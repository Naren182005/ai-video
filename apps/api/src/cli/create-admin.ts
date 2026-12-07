/**
 * Creates (or resets) a platform admin: password + authenticator enrolled in one step.
 *
 *   pnpm admin:create --email you@company.com --name "Your Name" [--role super_admin|ops|finance|support|content]
 *
 * Set ADMIN_PASSWORD to choose the password; otherwise a strong one is generated.
 * Credentials are printed once, here, and never stored in plain text. Pass --reset to rotate the
 * password and authenticator of an existing admin (all of their sessions are revoked).
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

function loadLocalEnv(): void {
  for (let dir = __dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, '.env');
    if (existsSync(file)) return process.loadEnvFile(file);
  }
}
loadLocalEnv();

const ROLES = ['super_admin', 'ops', 'finance', 'support', 'content'] as const;
type Role = (typeof ROLES)[number];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const { adminProfiles, createDb, refreshTokens, users } = await import('@cinekart/db');
  const { eq } = await import('drizzle-orm');
  const { passwordSchema } = await import('@cinekart/contracts');
  const { loadEnv } = await import('../config/env');
  const { PasswordService } = await import('../auth/password.service');
  const { TotpService } = await import('../auth/totp.service');

  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim();
  const role = (arg('role') ?? 'super_admin') as Role;
  const reset = process.argv.includes('--reset');
  if (!email || !/^\S+@\S+\.\S+$/.test(email) || !name) {
    throw new Error('Usage: pnpm admin:create --email <email> --name "<name>" [--role <role>] [--reset]');
  }
  if (!ROLES.includes(role)) throw new Error(`--role must be one of: ${ROLES.join(', ')}`);

  const env = loadEnv();
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(15).toString('base64url');
  const policy = passwordSchema.safeParse(password);
  if (!policy.success) throw new Error(`ADMIN_PASSWORD: ${policy.error.issues[0]?.message}`);

  const passwords = new PasswordService();
  // TotpService only touches Redis when verifying codes; generating/encrypting a secret does not need it.
  const totp = new TotpService(null as never, env);
  const secret = totp.generateSecret();
  const passwordHash = await passwords.hash(password);

  const { db, close } = createDb({ url: env.DATABASE_URL, max: 1 });
  try {
    const [existing] = await db.select().from(users).where(eq(users.email, email));
    if (existing && !reset) throw new Error(`${email} already exists. Pass --reset to rotate its password and authenticator.`);
    if (existing && existing.role !== 'admin') throw new Error(`${email} belongs to a non-admin account; refusing to convert it.`);

    await db.transaction(async (tx) => {
      let userId: string;
      if (existing) {
        userId = existing.id;
        await tx.update(users).set({ name, passwordHash, totpSecretEnc: totp.encrypt(secret), status: 'active' }).where(eq(users.id, userId));
        await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, userId));
      } else {
        const [created] = await tx
          .insert(users)
          .values({ role: 'admin', email, name, passwordHash, totpSecretEnc: totp.encrypt(secret) })
          .returning({ id: users.id });
        userId = created!.id;
      }
      await tx
        .insert(adminProfiles)
        .values({ userId, role })
        .onConflictDoUpdate({ target: adminProfiles.userId, set: { role } });
    });

    console.log(`\n${existing ? 'Reset' : 'Created'} admin ${email} (${role})\n`);
    if (generated) console.log(`  Password:       ${password}   (shown once: store it in your password manager)`);
    console.log(`  Authenticator:  ${secret}`);
    console.log(`  Scan or open:   ${totp.otpauthUri(secret, email)}\n`);
    console.log('Add the authenticator secret to an app (Google Authenticator, 1Password, Authy) before signing in.\n');
  } finally {
    await close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
