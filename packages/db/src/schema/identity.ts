import { boolean, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { adminRole, userRole, userStatus } from './enums';
import { id, timestamps } from './_shared';

export const users = pgTable(
  'users',
  {
    id: id(),
    phone: text('phone'), // E.164, e.g. +919876543210
    email: text('email'),
    name: text('name'),
    role: userRole('role').notNull().default('customer'),
    status: userStatus('status').notNull().default('active'),
    /** Argon2id hash — staff and admins only; customers sign in with OTP or Google. */
    passwordHash: text('password_hash'),
    googleSub: text('google_sub'),
    totpSecretEnc: text('totp_secret_enc'),
    /** Set when an owner creates a staff account with a temporary password. */
    passwordMustChange: boolean('password_must_change').notNull().default(false),
    preferredCity: text('preferred_city'),
    preferredLanguage: text('preferred_language').default('en'),
    marketingConsent: boolean('marketing_consent').notNull().default(false),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_phone_uq').on(t.phone),
    uniqueIndex('users_email_uq').on(t.email),
    uniqueIndex('users_google_sub_uq').on(t.googleSub),
  ],
);

export const adminProfiles = pgTable('admin_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  role: adminRole('role').notNull(),
  ipAllowlist: text('ip_allowlist').array(),
  ...timestamps,
});

/** Rotating refresh tokens; a reused (already-rotated) token revokes the whole family. */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    userAgent: text('user_agent'),
    ip: text('ip'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash), index('refresh_tokens_family_idx').on(t.familyId)],
);
