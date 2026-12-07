/** Admin + partner management: guards, KYC review, scheduling, isolation, metrics, config. Real dev Postgres/Redis/object storage. */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, inArray, like } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const rootEnv = resolve(__dirname, '../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
process.env.NODE_ENV = 'test';

const TAG = `m${Date.now()}`;
const DOMAIN = '@e2e.cinekart.test';
const PASSWORD = 'correct horse battery 42';
const NEW_PASSWORD = 'another long passphrase 77';

let app: INestApplication;
let http: ReturnType<typeof request>;
let db: import('@cinekart/db').Database;
let schema: typeof import('@cinekart/db');
let totpAt: typeof import('../src/auth/totp.service').totpAt;
let base32Decode: typeof import('../src/auth/totp.service').base32Decode;
let createSampleLayout: typeof import('@cinekart/seat-geometry').createSampleLayout;

const codeNow = (secret: string) => totpAt(base32Decode(secret), Math.floor(Date.now() / 1000 / 30));
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
/** YYYY-MM-DD in IST, `n` days from today. */
const istDay = (n: number) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const istTime = (n: number, hhmm: string) => new Date(Date.parse(`${istDay(n)}T${hhmm}:00+05:30`)).toISOString();

const tokens: Record<string, string> = {};
const created = { movieIds: [] as string[], partnerIds: [] as string[], couponCodes: [] as string[] };
const kyc = { gstin: '29ABCDE1234F1Z5', pan: 'ABCDE1234F', bankAccountHolder: 'E2E Cinemas', bankIfsc: 'HDFC0001234', bankAccountNumber: '123456789012' };
const prices = { standard: 20000, premium: 30000, recliner: 60000, couple: 55000, wheelchair: 20000, companion: 20000 };

async function makeAdmin(role: string, key: string) {
  const { PasswordService } = await import('../src/auth/password.service');
  const { TotpService } = await import('../src/auth/totp.service');
  const totp = app.get(TotpService);
  const secret = totp.generateSecret();
  const email = `${key}-${TAG}${DOMAIN}`;
  const [u] = await db
    .insert(schema.users)
    .values({ role: 'admin', email, name: `E2E ${key}`, passwordHash: await app.get(PasswordService).hash(PASSWORD), totpSecretEnc: totp.encrypt(secret) })
    .returning();
  await db.insert(schema.adminProfiles).values({ userId: u!.id, role: role as 'ops' });
  const res = await http.post('/v1/auth/staff/login').send({ portal: 'admin', email, password: PASSWORD, totp: codeNow(secret) }).expect(200);
  tokens[key] = res.body.accessToken;
}

async function registerPartner(key: string) {
  const email = `${key}-${TAG}${DOMAIN}`;
  const res = await http
    .post('/v1/auth/staff/register')
    .send({ brandName: `E2E ${TAG} ${key}`, legalName: `E2E ${key} Pvt Ltd`, name: `Owner ${key}`, email, password: PASSWORD })
    .expect(201);
  tokens[key] = res.body.accessToken;
  created.partnerIds.push(res.body.user.partner.id);
  return { partnerId: res.body.user.partner.id as string, email };
}

let partnerA: { partnerId: string; email: string };
let partnerB: { partnerId: string };
let cityId: string;
let movieId: string;
let movieLanguage: string;
let movieRuntime: number;

beforeAll(async () => {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/setup');
  const { DB } = await import('../src/infra/infra.module');
  const t = await import('../src/auth/totp.service');
  totpAt = t.totpAt;
  base32Decode = t.base32Decode;
  schema = await import('@cinekart/db');
  createSampleLayout = (await import('@cinekart/seat-geometry')).createSampleLayout;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(moduleRef.createNestApplication());
  await app.init();
  http = request(app.getHttpServer());
  db = app.get(DB);

  await makeAdmin('ops', 'ops');
  await makeAdmin('content', 'content');
  await makeAdmin('super_admin', 'super');
  await makeAdmin('finance', 'fin');
  partnerA = await registerPartner('alpha');
  partnerB = await registerPartner('beta');
  const [city] = await db.select().from(schema.cities).limit(1);
  cityId = city!.id;
  const [movie] = await db.select().from(schema.movies).where(eq(schema.movies.status, 'now_showing')).limit(1);
  movieId = movie!.id;
  movieLanguage = movie!.languages[0]!;
  movieRuntime = movie!.runtimeMin;
});

afterAll(async () => {
  const { bookings, bookingSeats, shows, screens, cinemas, partners, movies, coupons, users } = schema;
  if (created.partnerIds.length) {
    const cin = await db.select({ id: cinemas.id }).from(cinemas).where(inArray(cinemas.partnerId, created.partnerIds));
    const scr = cin.length ? await db.select({ id: screens.id }).from(screens).where(inArray(screens.cinemaId, cin.map((c) => c.id))) : [];
    if (scr.length) {
      const sh = await db.select({ id: shows.id }).from(shows).where(inArray(shows.screenId, scr.map((s) => s.id)));
      if (sh.length) {
        const ids = sh.map((s) => s.id);
        await db.delete(bookingSeats).where(inArray(bookingSeats.showId, ids));
        await db.delete(bookings).where(inArray(bookings.showId, ids));
        await db.delete(shows).where(inArray(shows.id, ids));
      }
    }
    if (cin.length) await db.delete(cinemas).where(inArray(cinemas.id, cin.map((c) => c.id)));
    await db.delete(partners).where(inArray(partners.id, created.partnerIds));
  }
  if (created.movieIds.length) await db.delete(movies).where(inArray(movies.id, created.movieIds));
  if (created.couponCodes.length) await db.delete(coupons).where(inArray(coupons.code, created.couponCodes));
  await db.delete(users).where(like(users.email, `%${DOMAIN}`));
  await app.close();
});

describe('guards run in the right order', () => {
  it('answers 401 (not 403 or 500) with no token', async () => {
    await http.get('/v1/admin/partners').expect(401);
    await http.get('/v1/partner/cinemas').expect(401);
    await http.get('/v1/partner/metrics').expect(401);
  });

  it('keeps portals apart', async () => {
    await http.get('/v1/admin/partners').set(bearer(tokens.alpha!)).expect(403);
    await http.get('/v1/admin/metrics').set(bearer(tokens.alpha!)).expect(403);
    await http.get('/v1/partner/cinemas').set(bearer(tokens.ops!)).expect(403);
  });

  it('enforces admin sub-roles', async () => {
    const denied = await http.get('/v1/admin/partners').set(bearer(tokens.content!)).expect(403);
    expect(denied.body.code).toBe('INSUFFICIENT_ROLE');
    await http.get('/v1/admin/movies').set(bearer(tokens.content!)).expect(200);
    await http.get('/v1/admin/admins').set(bearer(tokens.ops!)).expect(403);
    await http.get('/v1/admin/admins').set(bearer(tokens.super!)).expect(200);
    await http.get('/v1/admin/metrics').set(bearer(tokens.content!)).expect(200);
  });
});

describe('partner verification (KYC) and approval', () => {
  it('validates GSTIN and never returns the full account number', async () => {
    await http.post('/v1/partner/kyc').set(bearer(tokens.alpha!)).send({ ...kyc, gstin: 'nope' }).expect(400);
    const ok = await http.post('/v1/partner/kyc').set(bearer(tokens.alpha!)).send(kyc).expect(200);
    expect(ok.body).toMatchObject({ status: 'under_review', bankAccountLast4: '9012', gstin: kyc.gstin });
    expect(JSON.stringify(ok.body)).not.toContain(kyc.bankAccountNumber);
    const [row] = await db.select().from(schema.partners).where(eq(schema.partners.id, partnerA.partnerId));
    expect(row!.bankAccountEnc).toBeTruthy();
    expect(row!.bankAccountEnc).not.toContain(kyc.bankAccountNumber);
  });

  it('locks the details while under review', async () => {
    const res = await http.post('/v1/partner/kyc').set(bearer(tokens.alpha!)).send(kyc).expect(409);
    expect(res.body.code).toBe('KYC_LOCKED');
  });

  it('puts the review queue first, and admin can reject with a reason', async () => {
    const list = await http.get('/v1/admin/partners').query({ q: `E2E ${TAG}` }).set(bearer(tokens.ops!)).expect(200);
    expect(list.body.items[0].brandName).toContain('alpha');
    expect(list.body.items[0].status).toBe('under_review');

    await http.post(`/v1/admin/partners/${partnerA.partnerId}/reject`).set(bearer(tokens.ops!)).send({}).expect(400);
    const rej = await http.post(`/v1/admin/partners/${partnerA.partnerId}/reject`).set(bearer(tokens.ops!)).send({ reason: 'PAN does not match legal name' }).expect(200);
    expect(rej.body).toMatchObject({ status: 'pending_kyc', statusReason: 'PAN does not match legal name' });
    const profile = await http.get('/v1/partner/profile').set(bearer(tokens.alpha!)).expect(200);
    expect(profile.body.statusReason).toBe('PAN does not match legal name');
  });

  it('blocks scheduling until approved, then approval activates; stale actions are refused', async () => {
    await http.post('/v1/partner/kyc').set(bearer(tokens.alpha!)).send(kyc).expect(200);
    const early = await http
      .post('/v1/partner/shows')
      .set(bearer(tokens.alpha!))
      .send({ screenId: '00000000-0000-4000-8000-000000000000', movieId, language: movieLanguage, format: '2D', startsAt: istTime(3, '10:00'), prices })
      .expect(403);
    expect(early.body.code).toBe('PARTNER_NOT_ACTIVE');

    const ok = await http.post(`/v1/admin/partners/${partnerA.partnerId}/approve`).set(bearer(tokens.ops!)).expect(200);
    expect(ok.body.status).toBe('active');
    const again = await http.post(`/v1/admin/partners/${partnerA.partnerId}/approve`).set(bearer(tokens.ops!)).expect(409);
    expect(again.body.code).toBe('INVALID_TRANSITION');
    await http.post(`/v1/admin/partners/${partnerA.partnerId}/reactivate`).set(bearer(tokens.ops!)).expect(409);
  });

  it('will not approve a company that never submitted details', async () => {
    const res = await http.post(`/v1/admin/partners/${partnerB.partnerId}/approve`).set(bearer(tokens.ops!)).expect(400);
    expect(res.body.code).toBe('KYC_MISSING');
  });

  it('records every decision in the audit log', async () => {
    const res = await http.get('/v1/admin/audit').query({ entityType: 'partner', q: partnerA.partnerId }).set(bearer(tokens.ops!)).expect(200);
    const actions = res.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['partner.approve', 'partner.reject', 'partner.kyc_submit']));
  });

  it('commission can be set, within bounds', async () => {
    const r = await http.patch(`/v1/admin/partners/${partnerA.partnerId}/commission`).set(bearer(tokens.ops!)).send({ commissionBps: 950 }).expect(200);
    expect(r.body.commissionBps).toBe(950);
    await http.patch(`/v1/admin/partners/${partnerA.partnerId}/commission`).set(bearer(tokens.ops!)).send({ commissionBps: 9000 }).expect(400);
  });
});

describe('cinemas, screens, layouts and scheduling', () => {
  let cinemaId: string;
  let screenId: string;
  let showId: string;
  let showStart: string;

  it('creates a cinema and a screen', async () => {
    const c = await http.post('/v1/partner/cinemas').set(bearer(tokens.alpha!)).send({ name: `E2E ${TAG} Plaza`, cityId, address: '1 Test Road, Bengaluru', amenities: ['parking'] }).expect(201);
    cinemaId = c.body.id;
    const s = await http.post(`/v1/partner/cinemas/${cinemaId}/screens`).set(bearer(tokens.alpha!)).send({ name: 'Audi 1', formats: ['2D'], cleaningBufferMin: 15 }).expect(201);
    screenId = s.body.id;
    const dupe = await http.post(`/v1/partner/cinemas/${cinemaId}/screens`).set(bearer(tokens.alpha!)).send({ name: 'audi 1', formats: ['2D'] }).expect(409);
    expect(dupe.body.code).toBe('SCREEN_EXISTS');
  });

  it('refuses to schedule before a layout exists', async () => {
    const res = await http
      .post('/v1/partner/shows')
      .set(bearer(tokens.alpha!))
      .send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: istTime(3, '10:00'), prices })
      .expect(409);
    expect(res.body.code).toBe('NO_LAYOUT');
  });

  it('rejects an invalid layout and versions a valid one', async () => {
    const layout = createSampleLayout();
    const bad = structuredClone(layout);
    bad.rows[0]!.seats[1]!.col = bad.rows[0]!.seats[0]!.col;
    const rej = await http.post(`/v1/partner/screens/${screenId}/layout`).set(bearer(tokens.alpha!)).send({ layout: bad }).expect(400);
    expect(rej.body.code).toBe('LAYOUT_INVALID');

    const v1 = await http.post(`/v1/partner/screens/${screenId}/layout`).set(bearer(tokens.alpha!)).send({ layout }).expect(201);
    expect(v1.body).toEqual({ version: 1, seatCount: 178 });
    const v2 = await http.post(`/v1/partner/screens/${screenId}/layout`).set(bearer(tokens.alpha!)).send({ layout }).expect(201);
    expect(v2.body.version).toBe(2);
    const got = await http.get(`/v1/partner/screens/${screenId}/layout`).set(bearer(tokens.alpha!)).expect(200);
    expect(got.body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(got.body.versions[0].isActive).toBe(true);
  });

  it('requires a price for every seat type in the layout', async () => {
    const res = await http
      .post('/v1/partner/shows')
      .set(bearer(tokens.alpha!))
      .send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: istTime(3, '10:00'), prices: { standard: 20000 } })
      .expect(400);
    expect(res.body.code).toBe('PRICES_MISSING');
  });

  it('creates a show, computes its end, and refuses clashes, past times and wrong formats', async () => {
    showStart = istTime(3, '10:00');
    const ok = await http.post('/v1/partner/shows').set(bearer(tokens.alpha!)).send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: showStart, prices }).expect(201);
    showId = ok.body.id;
    expect(new Date(ok.body.endsAt).getTime() - new Date(showStart).getTime()).toBe((movieRuntime + 15) * 60_000);
    expect(ok.body.layout.rows.length).toBeGreaterThan(5);
    expect(ok.body.capacity).toBe(178);

    const clash = await http.post('/v1/partner/shows').set(bearer(tokens.alpha!)).send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: istTime(3, '11:00'), prices }).expect(409);
    expect(clash.body.code).toBe('SHOW_OVERLAP');
    const past = await http.post('/v1/partner/shows').set(bearer(tokens.alpha!)).send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: new Date(Date.now() - 3_600_000).toISOString(), prices }).expect(400);
    expect(past.body.code).toBe('BAD_START_TIME');
    const wrong = await http.post('/v1/partner/shows').set(bearer(tokens.alpha!)).send({ screenId, movieId, language: movieLanguage, format: 'IMAX', startsAt: istTime(4, '10:00'), prices }).expect(400);
    expect(wrong.body.code).toBe('BAD_FORMAT');
  });

  it('bulk-schedules, skipping slots that clash instead of failing', async () => {
    const body = { screenId, movieId, language: movieLanguage, format: '2D', prices, fromDate: istDay(5), toDate: istDay(7), weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['10:00', '15:00'] };
    const first = await http.post('/v1/partner/shows/bulk').set(bearer(tokens.alpha!)).send(body).expect(200);
    expect(first.body.created).toBe(6);
    const again = await http.post('/v1/partner/shows/bulk').set(bearer(tokens.alpha!)).send(body).expect(200);
    expect(again.body.created).toBe(0);
    expect(again.body.skipped).toHaveLength(6);
    const tooMany = await http.post('/v1/partner/shows/bulk').set(bearer(tokens.alpha!)).send({ ...body, fromDate: istDay(1), toDate: istDay(60) }).expect(400);
    expect(tooMany.body.code).toBe('RANGE_TOO_LARGE');
    const list = await http.get('/v1/partner/shows').query({ from: istDay(3), to: istDay(7) }).set(bearer(tokens.alpha!)).expect(200);
    expect(list.body).toHaveLength(7);
  });

  it('blocks seats but not sold ones, and refuses to cancel a show with bookings', async () => {
    const blocked = await http.post(`/v1/partner/shows/${showId}/blocks`).set(bearer(tokens.alpha!)).send({ seatKeys: ['A-1', 'A-2'], reason: 'House seats' }).expect(200);
    expect(blocked.body.seatStates['A-1']).toBe('blocked');
    await http.post(`/v1/partner/shows/${showId}/blocks`).set(bearer(tokens.alpha!)).send({ seatKeys: ['ZZ-99'] }).expect(400);

    const { bookings, bookingSeats } = schema;
    const [b] = await db
      .insert(bookings)
      .values({ code: `E${Date.now().toString(36).toUpperCase().slice(-7)}`, showId, status: 'confirmed', holdId: `e2e-${TAG}`, ticketSubtotalPaise: 40000, taxPaise: 7200, totalPaise: 47200, taxBreakdown: {}, expiresAt: new Date(), confirmedAt: new Date() })
      .returning();
    await db.insert(bookingSeats).values({ bookingId: b!.id, showId, seatKey: 'F-10', seatType: 'standard', pricePaise: 20000, status: 'confirmed' });

    const taken = await http.post(`/v1/partner/shows/${showId}/blocks`).set(bearer(tokens.alpha!)).send({ seatKeys: ['F-10'] }).expect(409);
    expect(taken.body.code).toBe('SEATS_TAKEN');
    const cancel = await http.post(`/v1/partner/shows/${showId}/cancel`).set(bearer(tokens.alpha!)).expect(409);
    expect(cancel.body.code).toBe('SHOW_HAS_BOOKINGS');
    const unblocked = await http.post(`/v1/partner/shows/${showId}/unblock`).set(bearer(tokens.alpha!)).send({ seatKeys: ['A-1'] }).expect(200);
    expect(unblocked.body.seatStates['A-1']).toBeUndefined();
  });

  it('cancels an empty show, freeing its slot', async () => {
    const day = await http.get('/v1/partner/shows').query({ from: istDay(5), to: istDay(5) }).set(bearer(tokens.alpha!)).expect(200);
    const target = day.body[0];
    await http.post(`/v1/partner/shows/${target.id}/cancel`).set(bearer(tokens.alpha!)).expect(200);
    const rebook = await http.post('/v1/partner/shows').set(bearer(tokens.alpha!)).send({ screenId, movieId, language: movieLanguage, format: '2D', startsAt: target.startsAt, prices }).expect(201);
    expect(rebook.body.id).not.toBe(target.id);
  });

  it('keeps companies isolated: another partner gets 404, never 403 or data', async () => {
    await http.get(`/v1/partner/shows/${showId}`).set(bearer(tokens.beta!)).expect(404);
    await http.post(`/v1/partner/shows/${showId}/cancel`).set(bearer(tokens.beta!)).expect(404);
    await http.patch(`/v1/partner/cinemas/${cinemaId}`).set(bearer(tokens.beta!)).send({ name: 'Hijacked' }).expect(404);
    await http.get(`/v1/partner/screens/${screenId}/layout`).set(bearer(tokens.beta!)).expect(404);
    await http.post(`/v1/partner/cinemas/${cinemaId}/fnb`).set(bearer(tokens.beta!)).send({ name: 'Popcorn', pricePaise: 10000 }).expect(404);
    const cin = await http.get('/v1/partner/cinemas').set(bearer(tokens.beta!)).expect(200);
    expect(cin.body).toHaveLength(0);
    const m = await http.get('/v1/partner/metrics').set(bearer(tokens.beta!)).expect(200);
    expect(m.body.kpis.tickets).toBe(0);
  });

  it('computes partner metrics from real bookings', async () => {
    const { shows, bookings, bookingSeats } = schema;
    const start = new Date(Date.now() - 2 * 86_400_000);
    const [past] = await db
      .insert(shows)
      .values({ screenId, movieId, layoutVersion: 2, language: movieLanguage, format: '2D', startsAt: start, endsAt: new Date(start.getTime() + 2 * 3_600_000), status: 'completed' })
      .returning();
    const [b] = await db
      .insert(bookings)
      .values({ code: `M${Date.now().toString(36).toUpperCase().slice(-7)}`, showId: past!.id, status: 'confirmed', holdId: `e2e-m-${TAG}`, ticketSubtotalPaise: 50000, fnbSubtotalPaise: 10000, taxPaise: 9000, totalPaise: 69000, taxBreakdown: {}, expiresAt: start, confirmedAt: start, createdAt: start })
      .returning();
    await db.insert(bookingSeats).values([
      { bookingId: b!.id, showId: past!.id, seatKey: 'B-1', seatType: 'standard', pricePaise: 25000, status: 'confirmed' },
      { bookingId: b!.id, showId: past!.id, seatKey: 'B-2', seatType: 'standard', pricePaise: 25000, status: 'confirmed' },
    ]);
    const res = await http.get('/v1/partner/metrics').query({ range: 7 }).set(bearer(tokens.alpha!)).expect(200);
    expect(res.body.kpis).toMatchObject({ revenuePaise: 100000, tickets: 3, bookings: 2, avgTicketPaise: 30000, showsHeld: 1 });
    expect(res.body.kpis.occupancy).toBeCloseTo(2 / 178, 4);
    expect(res.body.daily).toHaveLength(7);
    expect(res.body.daily.reduce((a: number, d: { revenuePaise: number }) => a + d.revenuePaise, 0)).toBe(100000);
    expect(res.body.topMovies[0].tickets).toBe(3);
    expect(res.body.heatmap).toHaveLength(7);
    await http.get('/v1/partner/metrics').query({ range: 5 }).set(bearer(tokens.alpha!)).expect(400);

    const csv = await http.get('/v1/partner/bookings/export').set(bearer(tokens.alpha!)).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('Code,Status');
  });
});

describe('staff accounts and forced password change', () => {
  let cashierToken: string;
  let cashierEmail: string;
  let temp: string;

  it('lets the owner create staff with a temporary password', async () => {
    cashierEmail = `cashier-${TAG}${DOMAIN}`;
    const res = await http.post('/v1/partner/staff').set(bearer(tokens.alpha!)).send({ name: 'Casey Cashier', email: cashierEmail, role: 'cashier' }).expect(201);
    temp = res.body.temporaryPassword;
    expect(temp.length).toBeGreaterThanOrEqual(12);
    await http.post('/v1/partner/staff').set(bearer(tokens.alpha!)).send({ name: 'Dup', email: cashierEmail, role: 'cashier' }).expect(409);
    await http.post('/v1/partner/staff').set(bearer(tokens.alpha!)).send({ name: 'Bad', email: `x-${TAG}${DOMAIN}`, role: 'cashier', cinemaIds: ['00000000-0000-4000-8000-000000000000'] }).expect(404);
  });

  it('flags the first sign-in for a password change, and limits the cashier role', async () => {
    const login = await http.post('/v1/auth/staff/login').send({ portal: 'partner', email: cashierEmail, password: temp }).expect(200);
    expect(login.body.user.mustChangePassword).toBe(true);
    cashierToken = login.body.accessToken;
    await http.get('/v1/partner/bookings').set(bearer(cashierToken)).expect(200);
    await http.get('/v1/partner/staff').set(bearer(cashierToken)).expect(403);
    await http.post('/v1/partner/cinemas').set(bearer(cashierToken)).send({}).expect(403);
    await http.get('/v1/partner/metrics').set(bearer(cashierToken)).expect(403);
  });

  it('changes the password, clears the flag and revokes old sessions', async () => {
    await http.post('/v1/auth/staff/password').set(bearer(cashierToken)).send({ currentPassword: 'wrong-password-here', newPassword: NEW_PASSWORD }).expect(401);
    const ok = await http.post('/v1/auth/staff/password').set(bearer(cashierToken)).send({ currentPassword: temp, newPassword: NEW_PASSWORD }).expect(200);
    expect(ok.body.user.mustChangePassword).toBe(false);
    await http.post('/v1/auth/staff/login').send({ portal: 'partner', email: cashierEmail, password: temp }).expect(401);
    await http.post('/v1/auth/staff/login').send({ portal: 'partner', email: cashierEmail, password: NEW_PASSWORD }).expect(200);
  });

  it('deactivating staff blocks them immediately; the owner is protected', async () => {
    const list = await http.get('/v1/partner/staff').set(bearer(tokens.alpha!)).expect(200);
    const cashier = list.body.find((s: { email: string }) => s.email === cashierEmail);
    await http.patch(`/v1/partner/staff/${cashier.userId}`).set(bearer(tokens.alpha!)).send({ active: false }).expect(200);
    await http.get('/v1/partner/bookings').set(bearer(cashierToken)).expect(403);
    const owner = list.body.find((s: { role: string }) => s.role === 'owner');
    await http.patch(`/v1/partner/staff/${owner.userId}`).set(bearer(tokens.alpha!)).send({ active: false }).expect(409);
  });
});

describe('movies and media', () => {
  let newMovie: string;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const raw = 'application/octet-stream';

  it('validates and creates a movie (content role only)', async () => {
    await http.post('/v1/admin/movies').set(bearer(tokens.content!)).send({ title: 'x' }).expect(400);
    await http.post('/v1/admin/movies').set(bearer(tokens.ops!)).send({ title: 'Nope', runtimeMin: 100, certificate: 'U', languages: ['Hindi'] }).expect(403);
    const res = await http.post('/v1/admin/movies').set(bearer(tokens.content!)).send({ title: `E2E ${TAG} Film`, runtimeMin: 100, certificate: 'U', languages: ['Hindi'], status: 'draft' }).expect(201);
    newMovie = res.body.id;
    created.movieIds.push(newMovie);
    expect(res.body.slug).toContain('e2e');
  });

  it('accepts real images only, whatever the Content-Type says, and serves them with Range', async () => {
    const bad = await http.put(`/v1/admin/movies/${newMovie}/media/poster`).set(bearer(tokens.content!)).set('Content-Type', raw).send(Buffer.from('<html>not an image</html>')).expect(415);
    expect(bad.body.code).toBe('BAD_MEDIA_TYPE');
    const video = await http.put(`/v1/admin/movies/${newMovie}/media/trailer`).set(bearer(tokens.content!)).set('Content-Type', raw).send(png).expect(415);
    expect(video.body.code).toBe('BAD_MEDIA_TYPE');
    const ok = await http.put(`/v1/admin/movies/${newMovie}/media/poster`).set(bearer(tokens.content!)).set('Content-Type', raw).send(png).expect(200);
    const poster = ok.body.media.find((m: { kind: string }) => m.kind === 'poster');
    expect(poster.url).toMatch(/\/v1\/media\/movies\//);

    const path = new URL(poster.url).pathname;
    const served = await http.get(path).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const part = await http.get(path).set('Range', 'bytes=0-7').expect(206);
    expect(part.headers['content-range']).toMatch(/^bytes 0-7\//);
  });

  it('replaces the poster on re-upload, accepts an MP4 trailer, and only serves movie media', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
    await http.put(`/v1/admin/movies/${newMovie}/media/poster`).set(bearer(tokens.content!)).set('Content-Type', raw).send(png).expect(200);
    const t = await http.put(`/v1/admin/movies/${newMovie}/media/trailer`).set(bearer(tokens.content!)).set('Content-Type', raw).send(mp4).expect(200);
    expect(t.body.media.filter((m: { kind: string }) => m.kind === 'poster')).toHaveLength(1);
    expect(t.body.media.filter((m: { kind: string }) => m.kind === 'trailer')).toHaveLength(1);
    await http.get('/v1/media/other/secret.txt').expect(404);
    for (const m of t.body.media) await http.delete(`/v1/admin/movies/${newMovie}/media/${m.id}`).set(bearer(tokens.content!)).expect(200);
  });

  it('will not hide a movie that has upcoming shows', async () => {
    const res = await http.patch(`/v1/admin/movies/${movieId}`).set(bearer(tokens.content!)).send({ status: 'archived' }).expect(409);
    expect(res.body.code).toBe('MOVIE_HAS_SHOWS');
  });
});

describe('platform configuration', () => {
  it('manages coupons with validation and conflict handling', async () => {
    const code = `E2E${Date.now().toString(36).toUpperCase().slice(-8)}`;
    created.couponCodes.push(code);
    const body = { code, discountType: 'percent', value: 1000, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString() };
    await http.post('/v1/admin/coupons').set(bearer(tokens.ops!)).send(body).expect(403);
    await http.post('/v1/admin/coupons').set(bearer(tokens.fin!)).send({ ...body, value: 20000 }).expect(400);
    await http.post('/v1/admin/coupons').set(bearer(tokens.fin!)).send(body).expect(201);
    const dupe = await http.post('/v1/admin/coupons').set(bearer(tokens.fin!)).send(body).expect(409);
    expect(dupe.body.code).toBe('COUPON_EXISTS');
  });

  it('bounds platform settings and audits changes', async () => {
    const before = await http.get('/v1/admin/settings').set(bearer(tokens.fin!)).expect(200);
    const hold = before.body.find((s: { key: string }) => s.key === 'seatHoldMinutes');
    await http.put('/v1/admin/settings/seatHoldMinutes').set(bearer(tokens.fin!)).send({ value: 999 }).expect(400);
    await http.put('/v1/admin/settings/nonsense').set(bearer(tokens.fin!)).send({ value: 1 }).expect(404);
    await http.put('/v1/admin/settings/seatHoldMinutes').set(bearer(tokens.fin!)).send({ value: 10 }).expect(200);
    await http.put('/v1/admin/settings/seatHoldMinutes').set(bearer(tokens.fin!)).send({ value: hold.value }).expect(200);
    const audit = await http.get('/v1/admin/audit').query({ entityType: 'setting' }).set(bearer(tokens.fin!)).expect(200);
    expect(audit.body.items[0].action).toBe('setting.update');
  });

  it('lets a super admin create admins with one-time credentials, but not deactivate themself', async () => {
    const email = `support-${TAG}${DOMAIN}`;
    const res = await http.post('/v1/admin/admins').set(bearer(tokens.super!)).send({ name: 'New Support', email, role: 'support' }).expect(201);
    expect(res.body.temporaryPassword.length).toBeGreaterThanOrEqual(15);
    expect(res.body.otpauthUri).toMatch(/^otpauth:\/\//);
    const me = (await http.get('/v1/auth/me').set(bearer(tokens.super!)).expect(200)).body.id;
    const self = await http.post(`/v1/admin/admins/${me}/deactivate`).set(bearer(tokens.super!)).expect(400);
    expect(self.body.code).toBe('CANNOT_DEACTIVATE_SELF');
    const login = await http.post('/v1/auth/staff/login').send({ portal: 'admin', email, password: res.body.temporaryPassword, totp: codeNow(res.body.totpSecret) }).expect(200);
    expect(login.body.user.mustChangePassword).toBe(true);
  });

  it('serves admin metrics', async () => {
    const res = await http.get('/v1/admin/metrics').query({ range: 30 }).set(bearer(tokens.ops!)).expect(200);
    expect(res.body.daily).toHaveLength(30);
    expect(res.body.kpis.gmvPaise).toBeGreaterThan(0);
    expect(res.body.kpis.commissionPaise).toBeGreaterThan(0);
    expect(res.body.topPartners.length).toBeGreaterThan(0);
  });
});
