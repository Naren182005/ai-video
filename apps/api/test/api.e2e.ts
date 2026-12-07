/**
 * End-to-end tests against the real dev Postgres + Redis (pnpm infra:up && pnpm db:seed).
 * They run the exact production app pipeline via configureApp().
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const rootEnv = resolve(__dirname, '../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
process.env.NODE_ENV = 'test';

let app: INestApplication;
let http: ReturnType<typeof request>;
let redis: Redis;
let holdKeys: typeof import('../src/inventory/inventory.keys').holdKeys;

// A fresh number per run so OTP throttles from earlier runs never interfere.
const phone10 = `9${String(Date.now()).slice(-9)}`;
const phone = `+91${phone10}`;

beforeAll(async () => {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/setup');
  const { REDIS } = await import('../src/infra/infra.module');
  holdKeys = (await import('../src/inventory/inventory.keys')).holdKeys;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(moduleRef.createNestApplication());
  await app.init();
  http = request(app.getHttpServer());
  redis = app.get(REDIS);
});

afterAll(async () => {
  await redis?.del(`otp:cooldown:${phone}`, `otp:sends:${phone}`, `otp:code:${phone}`, `otp:attempts:${phone}`);
  await app?.close();
});

const refreshCookie = (res: request.Response): string => {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = raw?.find((c) => c.startsWith('ck_rt_customer='));
  if (!cookie) throw new Error('no refresh cookie');
  return cookie.split(';')[0]!;
};

describe('health', () => {
  it('reports ready when Postgres and Redis are reachable', async () => {
    const res = await http.get('/health/ready').expect(200);
    expect(res.body.checks).toEqual({ postgres: true, redis: true });
  });
});

describe('auth: phone OTP + rotating refresh tokens', () => {
  let devCode: string;
  let cookie: string;
  let accessToken: string;

  it('rejects an invalid phone number with a structured error', async () => {
    const res = await http.post('/v1/auth/otp/request').send({ phone: '12345' }).expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, code: 'VALIDATION_FAILED' });
  });

  it('sends an OTP (accepting a bare 10-digit number) and enforces the resend cooldown', async () => {
    const res = await http.post('/v1/auth/otp/request').send({ phone: phone10 }).expect(202);
    expect(res.body.devCode).toMatch(/^\d{6}$/);
    devCode = res.body.devCode;

    const again = await http.post('/v1/auth/otp/request').send({ phone }).expect(429);
    expect(again.body.code).toBe('OTP_COOLDOWN');
  });

  it('rejects a wrong code without consuming the right one', async () => {
    const wrong = devCode === '000000' ? '111111' : '000000';
    const res = await http.post('/v1/auth/otp/verify').send({ phone, code: wrong }).expect(401);
    expect(res.body.code).toBe('OTP_INVALID');
  });

  it('signs in with the right code, creating the customer and setting an httpOnly refresh cookie', async () => {
    const res = await http.post('/v1/auth/otp/verify').send({ phone, code: devCode }).expect(200);
    expect(res.body.user).toMatchObject({ phone, role: 'customer' });
    expect(res.body.isNewUser).toBe(true);
    expect(res.body.accessToken).toBeTruthy();
    const raw = (res.headers['set-cookie'] as unknown as string[]).join(';');
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/v1\/auth/);
    accessToken = res.body.accessToken;
    cookie = refreshCookie(res);
  });

  it('does not accept the same OTP twice', async () => {
    const res = await http.post('/v1/auth/otp/verify').send({ phone, code: devCode }).expect(401);
    expect(res.body.code).toBe('OTP_EXPIRED');
  });

  it('protects /auth/me', async () => {
    await http.get('/v1/auth/me').expect(401);
    const res = await http.get('/v1/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(res.body.phone).toBe(phone);
  });

  it('rotates the refresh token, and treats reuse of an old token as theft', async () => {
    const first = await http.post('/v1/auth/refresh').set('Cookie', cookie).send({ audience: 'customer' }).expect(200);
    const rotated = refreshCookie(first);
    expect(rotated).not.toBe(cookie);

    // Replaying the old token revokes the whole family…
    const replay = await http.post('/v1/auth/refresh').set('Cookie', cookie).send({ audience: 'customer' }).expect(401);
    expect(replay.body.code).toBe('REFRESH_INVALID');
    // …so even the newest token is dead now.
    await http.post('/v1/auth/refresh').set('Cookie', rotated).send({ audience: 'customer' }).expect(401);
  });

  it('logs out by revoking the session', async () => {
    const code = await (async () => {
      await redis.del(`otp:cooldown:${phone}`);
      return (await http.post('/v1/auth/otp/request').send({ phone }).expect(202)).body.devCode as string;
    })();
    const login = await http.post('/v1/auth/otp/verify').send({ phone, code }).expect(200);
    const c = refreshCookie(login);
    await http.post('/v1/auth/logout').set('Cookie', c).send({ audience: 'customer' }).expect(204);
    await http.post('/v1/auth/refresh').set('Cookie', c).send({ audience: 'customer' }).expect(401);
  });
});

describe('catalog, showtimes and seat map', () => {
  let movieSlug: string;
  let showId: string;

  it('lists movies now showing in a city', async () => {
    const res = await http.get('/v1/movies').query({ city: 'bengaluru' }).expect(200);
    expect(res.body.length).toBeGreaterThan(0);
    movieSlug = 'orbit-of-ashes';
    expect(res.body).toContainEqual(expect.objectContaining({ slug: movieSlug }));
  });

  it('returns 404 in the standard error shape for an unknown movie', async () => {
    const res = await http.get('/v1/movies/does-not-exist').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, code: 'MOVIE_NOT_FOUND' });
  });

  it('lists showtimes grouped by cinema with prices and availability', async () => {
    // Seeded shows run for 7 days from today; tomorrow always has all four slots ahead of now.
    const tomorrow = new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
    const res = await http.get(`/v1/movies/${movieSlug}/shows`).query({ city: 'bengaluru', date: tomorrow }).expect(200);
    expect(res.body.length).toBe(1);
    const [{ cinema, shows }] = res.body;
    expect(cinema.name).toContain('Demo Cinemas');
    expect(shows.length).toBeGreaterThan(0);
    expect(shows[0].minPricePaise).toBeGreaterThan(0);
    expect(shows[0].maxPricePaise).toBeGreaterThanOrEqual(shows[0].minPricePaise);
    expect(shows[0].availability).toBe('available');
    showId = shows[0].id;
  });

  it('validates the date query', async () => {
    await http.get(`/v1/movies/${movieSlug}/shows`).query({ city: 'bengaluru', date: 'tomorrow' }).expect(400);
  });

  it('returns show detail', async () => {
    const res = await http.get(`/v1/shows/${showId}`).expect(200);
    expect(res.body.movie.slug).toBe(movieSlug);
    expect(res.body.screen.name).toBe('Audi 1');
  });

  it('serves the seat map with the layout, prices and live Redis holds', async () => {
    const key = holdKeys.seat(showId, 'F-10');
    await redis.set(key, 'test-hold', 'PX', 10_000);
    try {
      const res = await http.get(`/v1/shows/${showId}/seatmap`).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.layout.rows.length).toBeGreaterThan(5);
      expect(res.body.prices.standard).toBeGreaterThan(0);
      expect(res.body.prices.recliner).toBeGreaterThan(res.body.prices.standard);
      expect(res.body.unavailable['F-10']).toBe('held');
      expect(res.body.unavailable['F-11']).toBeUndefined();
    } finally {
      await redis.del(key);
    }
  });

  it('registers with an on-screen code and captures a demo payment exactly once', async () => {
    const { DB } = await import('../src/infra/infra.module');
    const { bookings, payments, users } = await import('@cinekart/db');
    const { eq } = await import('drizzle-orm');
    const db = app.get<import('@cinekart/db').Database>(DB);
    const number = '8' + String(Date.now()).slice(-9);
    const otp = await http.post('/v1/auth/otp/request').send({ phone: number }).expect(202);
    const login = await http.post('/v1/auth/otp/verify').send({ phone: number, code: otp.body.devCode }).expect(200);
    const auth = 'Bearer ' + login.body.accessToken;
    const url = '/v1/shows/' + showId + '/demo-payment';
    try {
      const map = (await http.get('/v1/shows/' + showId + '/seatmap').expect(200)).body as import('@cinekart/contracts').SeatMap;
      expect(map.demoCheckout).toBe(true);
      const seat = map.layout.rows.flatMap(row => row.seats).find(s => !map.unavailable[s.id])!;
      const body = { seatKeys: [seat.id], requestId: crypto.randomUUID(), expectedTotalPaise: map.prices[seat.type]! };
      await http.post(url).send(body).expect(401);
      await http.post(url).set('Authorization', auth).send({ ...body, expectedTotalPaise: body.expectedTotalPaise + 1 }).expect(409);
      const attempts = [body, { ...body, requestId: crypto.randomUUID() }];
      const results = await Promise.all(attempts.map(input => http.post(url).set('Authorization', auth).send(input)));
      expect(results.map(r => r.status).sort()).toEqual([201, 409]);
      const winner = results.findIndex(r => r.status === 201);
      const retry = await http.post(url).set('Authorization', auth).send(attempts[winner]).expect(201);
      expect(retry.body).toEqual(results[winner]!.body);
      const history = await http.get('/v1/account/bookings').set('Authorization', auth).expect(200);
      expect(history.body).toMatchObject([{ code: retry.body.code, seats: [seat.id], status: 'confirmed' }]);
      const sale = await db.select().from(payments).where(eq(payments.bookingId, history.body[0].id));
      expect(sale).toMatchObject([{ provider: 'demo', status: 'captured', amountPaise: body.expectedTotalPaise }]);
      const after = await http.get('/v1/shows/' + showId + '/seatmap').expect(200);
      expect(after.body.unavailable[seat.id]).toBe('sold');
    } finally {
      await db.transaction(async tx => {
        const owned = tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.userId, login.body.user.id));
        const { inArray } = await import('drizzle-orm');
        await tx.delete(payments).where(inArray(payments.bookingId, owned));
        await tx.delete(bookings).where(eq(bookings.userId, login.body.user.id));
        await tx.delete(users).where(eq(users.id, login.body.user.id));
      });
    }
  });

  it('rejects a malformed show id', async () => {
    await http.get('/v1/shows/not-a-uuid/seatmap').expect(400);
  });
});
