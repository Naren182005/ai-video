export { ApiRequestError, AuthClient, type AuthClientOptions } from './client';
export { AuthProvider, useAuth, type AuthStatus } from './react';

/** Only same-site relative paths are allowed as post-login redirects (blocks open-redirect via ?next=). */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\') ? raw : fallback;
}
