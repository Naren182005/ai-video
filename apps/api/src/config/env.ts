import { z } from 'zod';

const isProd = process.env.NODE_ENV === 'production';
/** In production, secrets must be real; in development, safe placeholders are allowed. */
const secret = (name: string) =>
  isProd ? z.string().min(32, `${name} must be at least 32 chars in production`) : z.string().min(8);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url(),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.string().url(),
  JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  OTP_SECRET: secret('OTP_SECRET').default('dev-otp-secret-change-me'),
  /** 32 random bytes, base64. Encrypts TOTP secrets at rest. Generate: openssl rand -base64 32 */
  TOTP_ENC_KEY: isProd
    ? z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'TOTP_ENC_KEY must be 32 bytes, base64')
    : z.string().default('ZGV2LW9ubHktdG90cC1rZXktMzItYnl0ZXMtbG9uZyE='),
  DEMO_CHECKOUT: z.enum(['true', 'false']).default('true').transform((v) => v === 'true' && !isProd),
  SMS_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:3001,http://localhost:3002')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  /** Public base URL for media objects (CDN in production). */
  MEDIA_PUBLIC_URL: z.string().url().default('http://localhost:4000/v1/media'),
  S3_ENDPOINT: z.string().url().default('http://localhost:8333'),
  S3_ACCESS_KEY: z.string().default('cinekart'),
  S3_SECRET_KEY: z.string().default('cinekart-secret'),
  S3_BUCKET_MEDIA: z.string().default('media'),
  SEAT_HOLD_TTL_MS: z.coerce.number().int().positive().default(480_000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  if (parsed.data.SMS_PROVIDER === 'msg91' && (!parsed.data.MSG91_AUTH_KEY || !parsed.data.MSG91_TEMPLATE_ID)) {
    throw new Error('SMS_PROVIDER=msg91 requires MSG91_AUTH_KEY and MSG91_TEMPLATE_ID');
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
