import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type Redis from 'ioredis';
import { ENV, type Env } from '../config/env';
import { REDIS } from '../infra/infra.module';

const STEP_SEC = 30;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of input.replace(/=+$/, '').toUpperCase()) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** RFC 6238 (HMAC-SHA1, 30 s step, 6 digits) — compatible with Google Authenticator, Authy, 1Password. */
export function totpAt(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', secret).update(msg).digest();
  const offset = h[h.length - 1]! & 15;
  const bin = h.readUInt32BE(offset) & 0x7fffffff;
  return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

@Injectable()
export class TotpService {
  private readonly key: Buffer;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.key = Buffer.from(env.TOTP_ENC_KEY, 'base64');
  }

  generateSecret(): string {
    return base32Encode(randomBytes(20));
  }

  otpauthUri(secret: string, account: string): string {
    const label = encodeURIComponent(`CineKart:${account}`);
    return `otpauth://totp/${label}?secret=${secret}&issuer=CineKart&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SEC}`;
  }

  /**
   * Accepts the current code and one step either side (clock drift). Each code works once:
   * a used counter is remembered, so a shoulder-surfed or intercepted code cannot be replayed.
   */
  async verify(userId: string, secretBase32: string, code: string, now = Date.now()): Promise<boolean> {
    const secret = base32Decode(secretBase32);
    const current = Math.floor(now / 1000 / STEP_SEC);
    const given = Buffer.from(code);

    let matched: number | null = null;
    for (const counter of [current - 1, current, current + 1]) {
      const expected = Buffer.from(totpAt(secret, counter));
      if (expected.length === given.length && timingSafeEqual(expected, given)) matched = counter;
    }
    if (matched === null) return false;
    const fresh = await this.redis.set(`totp:used:${userId}:${matched}`, '1', 'EX', STEP_SEC * 4, 'NX');
    return fresh === 'OK';
  }

  /** AES-256-GCM: base64(iv | tag | ciphertext). */
  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
  }

  decrypt(payload: string): string {
    const raw = Buffer.from(payload, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }
}
