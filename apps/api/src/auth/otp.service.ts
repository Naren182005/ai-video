import { HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type Redis from 'ioredis';
import { ENV, type Env } from '../config/env';
import { REDIS } from '../infra/infra.module';
import { SMS_PROVIDER, type SmsProvider } from './sms.provider';

const OTP_TTL_SEC = 300;
const RESEND_COOLDOWN_SEC = 30;
const MAX_SENDS_PER_HOUR = 5;
const MAX_VERIFY_ATTEMPTS = 5;

/**
 * Phone OTP: 6 digits, stored only as an HMAC in Redis with a 5-minute TTL.
 * Throttled per phone (30 s cooldown, 5 sends/hour) and locked after 5 wrong attempts.
 */
@Injectable()
export class OtpService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.env.OTP_SECRET).update(`${phone}:${code}`).digest('hex');
  }

  /** Returns the code only in development/test so the flow can be exercised without SMS. */
  async request(phone: string): Promise<{ devCode?: string }> {
    const cooldownKey = `otp:cooldown:${phone}`;
    const hourKey = `otp:sends:${phone}`;

    if (!(await this.redis.set(cooldownKey, '1', 'EX', RESEND_COOLDOWN_SEC, 'NX'))) {
      throw new HttpException(
        { code: 'OTP_COOLDOWN', message: `Please wait ${RESEND_COOLDOWN_SEC} seconds before requesting another OTP` },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const sends = await this.redis.incr(hourKey);
    if (sends === 1) await this.redis.expire(hourKey, 3600);
    if (sends > MAX_SENDS_PER_HOUR) {
      throw new HttpException(
        { code: 'OTP_LIMIT', message: 'Too many OTP requests. Try again in an hour.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis
      .multi()
      .set(`otp:code:${phone}`, this.hash(phone, code), 'EX', OTP_TTL_SEC)
      .del(`otp:attempts:${phone}`)
      .exec();
    await this.sms.sendOtp(phone, code);

    return this.env.NODE_ENV !== 'production' && this.env.SMS_PROVIDER === 'console' ? { devCode: code } : {};
  }

  /** Verifies and consumes the OTP. Throws 401 on a wrong, expired or locked code. */
  async verify(phone: string, code: string): Promise<void> {
    const codeKey = `otp:code:${phone}`;
    const attemptsKey = `otp:attempts:${phone}`;

    const stored = await this.redis.get(codeKey);
    if (!stored) throw new UnauthorizedException({ code: 'OTP_EXPIRED', message: 'OTP expired. Request a new one.' });

    const attempts = await this.redis.incr(attemptsKey);
    await this.redis.expire(attemptsKey, OTP_TTL_SEC);
    if (attempts > MAX_VERIFY_ATTEMPTS) {
      await this.redis.del(codeKey);
      throw new UnauthorizedException({ code: 'OTP_LOCKED', message: 'Too many attempts. Request a new OTP.' });
    }

    const expected = Buffer.from(stored, 'hex');
    const actual = Buffer.from(this.hash(phone, code), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new UnauthorizedException({ code: 'OTP_INVALID', message: 'Incorrect OTP' });
    }
    await this.redis.del(codeKey, attemptsKey);
  }
}
