/** Partner and admin authentication, two-factor, lockout and role scoping, against the real dev stack. */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const rootEnv = resolve(__dirname, '../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
process.env.NODE_ENV = 'test';

const TAG = `e2e${Date.now()}`;
const DOMAIN = '@e2e.cinekart.test';
const PASSWORD = 'correct horse battery 42';

let app: INestApplication;
let http: ReturnType<typeof request>;
let totpAt: typeof import('../src/auth/totp.service').totpAt;
let base32Decode: typeof import('../src/auth/totp.service').base32Decode;
let close: () => Promise<void>;
let dbh: import('@cinekart/db').Database;
let schema: typeof import('@cinekart/db');
let redis: import('ioredis').default;

const adminEmail = `admin-${TAG}${DOMAIN}`;
let adminSecret: string;

const cookieOf = (res: request.Response, name: string): string => {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const c = raw?.find((x) => x.startsWith(`${name}=`));
  if (!c) throw new Error(`no ${name} cookie`);
  return c.split(';')[0]!;
};
const codeNow = (secret: string, stepOffset = 0) =>
  totpAt(base32Decode(secret), Math.floor(Date.now() / 1000 / 30) + stepOffset);

beforeAll(async () => {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/setup');
  const { DB, REDIS } = await import('../src/infra/infra.module');
  const { PasswordService } = await import('../src/auth/password.service');
  const { TotpService, totpAt: t, base32Decode: b } = await import('../src/auth/totp.service');
  schema = await import('@cinekart/db');
  totpAt = t;
  base32Decode = b;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(moduleRef.createNestApplication());
  await app.init();
  http = request(app.getHttpServer());
  dbh = app.get(DB);
  redis = app.get(REDIS);
  close = () => app.close();

  // Seed an admin the way the CLI does: password + enrolled authenticator.
  const totp = app.get(TotpService);
  adminSecret = totp.generateSecret();
  const [admin] = await dbh
    .insert(schema.users)
    .values({
      role: 'admin',
      email: adminEmail,
      name: 'E2E Admin',
      passwordHash: await app.get(PasswordService).hash(PASSWORD),
      totpSecretEnc: totp.encrypt(adminSecret),
    })
    .returning();
  await dbh.insert(schema.adminProfiles).values({ userId: admin!.id, role: 'ops' });
});

afterAll(async () => {
  const { like } = await import('drizzle-orm');
  await dbh.delete(schema.users).where(like(schema.users.email, `%${DOMAIN}`)); // cascades staff links + tokens
  await dbh.delete(schema.partners).where(like(schema.partners.brandName, `E2E ${TAG}%`));
  const keys = await redis.keys(`login:fail:*${DOMAIN}`);
  if (keys.length) await redis.del(...keys);
  await close();
});

describe('partner registration and sign-in', () => {
  const email = `owner-${TAG}${DOMAIN}`;
  let partnerCookie: string;
  let accessToken: string;

  it('rejects a weak password with a clear message', async () => {
    const res = await http
      .post('/v1/auth/staff/register')
      .send({ brandName: `E2E ${TAG} Weak`, legalName: 'Weak Pvt Ltd', name: 'Weak Owner', email: `weak-${TAG}${DOMAIN}`, password: 'aaaaaaaaaa' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('registers a theater company, creating a pending partner and its owner, and signs in', async () => {
    const res = await http
      .post('/v1/auth/staff/register')
      .send({ brandName: `E2E ${TAG} Cinemas`, legalName: 'E2E Cinemas Pvt Ltd', name: 'Pat Owner', email, password: PASSWORD })
      .expect(201);
    expect(res.body.user).toMatchObject({
      role: 'partner_staff',
      email,
      totpEnabled: false,
      partner: { brandName: `E2E ${TAG} Cinemas`, status: 'pending_kyc', staffRole: 'owner' },
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    partnerCookie = cookieOf(res, 'ck_rt_partner');
    accessToken = res.body.accessToken;
  });

  it('refuses a second registration with the same email', async () => {
    const res = await http
      .post('/v1/auth/staff/register')
      .send({ brandName: `E2E ${TAG} Dupe`, legalName: 'Dupe Pvt Ltd', name: 'Dupe Owner', email, password: PASSWORD })
      .expect(409);
    expect(res.body.code).toBe('ACCOUNT_EXISTS');
    const { like } = await import('drizzle-orm');
    // The failed attempt must not leave an orphan company behind.
    const orphans = await dbh.select().from(schema.partners).where(like(schema.partners.brandName, `E2E ${TAG} Dupe`));
    expect(orphans).toHaveLength(0);
  });

  it('signs in with the right password and gives the same error for a wrong password or an unknown email', async () => {
    await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD }).expect(200);
    const wrong = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: 'not the password' }).expect(401);
    const unknown = await http
      .post('/v1/auth/staff/login')
      .send({ portal: 'partner', email: `nobody-${TAG}${DOMAIN}`, password: PASSWORD })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('does not let a partner use the admin portal, or an admin use the partner portal', async () => {
    await http.post('/v1/auth/staff/login').send({ portal: 'admin', email, password: PASSWORD }).expect(401);
    await http
      .post('/v1/auth/staff/login')
      .send({ portal: 'partner', email: adminEmail, password: PASSWORD, totp: codeNow(adminSecret) })
      .expect(401);
  });

  it('serves the partner dashboard scoped to the caller’s own company', async () => {
    const res = await http.get('/v1/partner/dashboard').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(res.body.partner.brandName).toBe(`E2E ${TAG} Cinemas`);
    expect(res.body.counts).toEqual({ cinemas: 0, screens: 0, upcomingShows: 0 });
  });

  it('keeps portal sessions separate: the partner cookie cannot refresh an admin session', async () => {
    await http.post('/v1/auth/refresh').set('Cookie', partnerCookie).send({ audience: 'admin' }).expect(401);
    await http.post('/v1/auth/refresh').set('Cookie', partnerCookie).send({ audience: 'partner' }).expect(200);
  });

  it('enrols an authenticator, then requires and replay-protects the code at sign-in', async () => {
    const login = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD }).expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };

    const setup = await http.post('/v1/auth/totp/setup').set(auth).expect(200);
    expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    await http.post('/v1/auth/totp/enable').set(auth).send({ code: '000000' }).expect(401);
    const enabled = await http.post('/v1/auth/totp/enable').set(auth).send({ code: codeNow(setup.body.secret) }).expect(200);
    expect(enabled.body.totpEnabled).toBe(true);

    const noCode = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD }).expect(401);
    expect(noCode.body.code).toBe('TOTP_REQUIRED');
    const badCode = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD, totp: '123456' }).expect(401);
    expect(badCode.body.code).toBe('TOTP_INVALID');

    const next = codeNow(setup.body.secret, 1); // next 30 s window: valid, and not the one used at enrolment
    await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD, totp: next }).expect(200);
    const replay = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD, totp: next }).expect(401);
    expect(replay.body.code).toBe('TOTP_INVALID');
  });
});

describe('admin sign-in', () => {
  let adminToken: string;

  it('requires the authenticator code even with the right password', async () => {
    const res = await http.post('/v1/auth/staff/login').send({ portal: 'admin', email: adminEmail, password: PASSWORD }).expect(401);
    expect(res.body.code).toBe('TOTP_REQUIRED');
  });

  it('signs in with password + code and exposes the admin role', async () => {
    const res = await http
      .post('/v1/auth/staff/login')
      .send({ portal: 'admin', email: adminEmail, password: PASSWORD, totp: codeNow(adminSecret, -1) })
      .expect(200);
    expect(res.body.user).toMatchObject({ role: 'admin', adminRole: 'ops', totpEnabled: true });
    expect(cookieOf(res, 'ck_rt_admin')).toBeTruthy();
    adminToken = res.body.accessToken;
  });

  it('allows the admin dashboard for admins only', async () => {
    const ok = await http.get('/v1/admin/dashboard').set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(ok.body.counts.partners).toBeGreaterThan(0);
    await http.get('/v1/admin/dashboard').expect(401);

    // A customer and a partner both get 403, not data.
    const customer = await (async () => {
      const phone = `+919${String(Date.now()).slice(-9)}`;
      const { devCode } = (await http.post('/v1/auth/otp/request').send({ phone }).expect(202)).body;
      const s = await http.post('/v1/auth/otp/verify').send({ phone, code: devCode }).expect(200);
      await dbh.delete(schema.users).where((await import('drizzle-orm')).eq(schema.users.phone, phone));
      return s.body.accessToken as string;
    })();
    await http.get('/v1/admin/dashboard').set('Authorization', `Bearer ${customer}`).expect(403);
    await http.get('/v1/partner/dashboard').set('Authorization', `Bearer ${adminToken}`).expect(403);
  });

  it('locks the account after repeated wrong passwords, even for the right password afterwards', async () => {
    const email = `lock-${TAG}${DOMAIN}`;
    await http.post('/v1/auth/staff/register').send({ brandName: `E2E ${TAG} Lock`, legalName: 'Lock Pvt Ltd', name: 'Lock Owner', email, password: PASSWORD }).expect(201);
    for (let i = 0; i < 5; i++) {
      await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: 'wrong password!!' }).expect(401);
    }
    const locked = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email, password: PASSWORD }).expect(429);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
  });
});

describe('customer profile', () => {
  it('lets a new customer finish their profile, and blocks a duplicate email', async () => {
    const phone = `+919${String(Date.now() + 7).slice(-9)}`;
    const { devCode } = (await http.post('/v1/auth/otp/request').send({ phone }).expect(202)).body;
    const s = await http.post('/v1/auth/otp/verify').send({ phone, code: devCode }).expect(200);
    const auth = { Authorization: `Bearer ${s.body.accessToken}` };

    const email = `cust-${TAG}${DOMAIN}`;
    const updated = await http.patch('/v1/auth/me').set(auth).send({ name: 'Asha Rao', email }).expect(200);
    expect(updated.body).toMatchObject({ name: 'Asha Rao', email, role: 'customer' });
    await http.patch('/v1/auth/me').set(auth).send({}).expect(400);
    // The partner owner already uses a different email; reuse this customer's own email on the admin.
    const clash = await http.patch('/v1/auth/me').set(auth).send({ email: adminEmail }).expect(409);
    expect(clash.body.code).toBe('EMAIL_TAKEN');
    await http.post('/v1/auth/totp/setup').set(auth).expect(403); // customers have no two-factor
    const { eq } = await import('drizzle-orm');
    await dbh.delete(schema.users).where(eq(schema.users.phone, phone));
  });
});
