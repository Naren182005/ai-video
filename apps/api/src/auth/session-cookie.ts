import type { Audience } from '@cinekart/contracts';
import type { Request, Response } from 'express';
import type { Env } from '../config/env';
import type { IssuedSession } from './tokens.service';

/**
 * One refresh cookie per portal. The cookie lives on the API's host, so without separate names a partner
 * signing in on one tab would replace the admin session in another.
 */
export const cookieName = (audience: Audience) => `ck_rt_${audience}`;
const COOKIE_PATH = '/v1/auth';

export function setSessionCookie(res: Response, env: Env, audience: Audience, issued: IssuedSession): void {
  res.cookie(cookieName(audience), issued.refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: COOKIE_PATH,
    expires: issued.refreshExpiresAt,
  });
}

export function clearSessionCookie(res: Response, audience: Audience): void {
  res.clearCookie(cookieName(audience), { path: COOKIE_PATH });
}

export function readSessionCookie(req: Request, audience: Audience): string | undefined {
  return req.cookies?.[cookieName(audience)] as string | undefined;
}

export const clientInfo = (req: Request) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });
