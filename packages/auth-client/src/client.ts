import type {
  ApiError,
  Audience,
  AuthSession,
  AuthUser,
  PartnerRegisterInput,
  TotpSetup,
  UpdateProfileInput,
} from '@cinekart/contracts';

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface AuthClientOptions {
  /** API origin, e.g. http://localhost:4000 */
  baseUrl: string;
  /** Which portal this app is. Decides which refresh cookie it uses. */
  audience: Audience;
}

type Listener = (session: AuthSession | null) => void;

/**
 * Browser-side auth for one portal.
 *  - The access token lives in memory only (never localStorage), so XSS cannot lift a long-lived credential.
 *  - The refresh token is an httpOnly cookie the browser sends on its own; a page reload silently restores the session.
 *  - Refreshes are de-duplicated in this tab and serialised across tabs with the Web Locks API. Refresh tokens rotate,
 *    so two simultaneous refreshes would look like token theft to the server and sign the user out.
 */
export class AuthClient {
  private token: string | null = null;
  private user: AuthUser | null = null;
  private inflight: Promise<AuthSession | null> | null = null;
  private listeners = new Set<Listener>();

  constructor(private readonly opts: AuthClientOptions) {}

  get currentUser(): AuthUser | null {
    return this.user;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(session: AuthSession | null): void {
    this.token = session?.accessToken ?? null;
    this.user = session?.user ?? null;
    this.listeners.forEach((fn) => fn(session));
  }

  /** Low-level fetch with JSON handling and API error mapping. No auth header. */
  private async send<T>(path: string, init: RequestInit = {}, withToken = false): Promise<T> {
    const headers = new Headers(init.headers);
    // Strings are JSON; binary bodies (uploads) keep the content type the caller set.
    if (typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json');
    if (withToken && this.token) headers.set('authorization', `Bearer ${this.token}`);
    const res = await fetch(`${this.opts.baseUrl}/v1${path}`, { ...init, headers, credentials: 'include' });
    if (res.status === 204) return undefined as T;
    const body = (await res.json().catch(() => null)) as (T & Partial<ApiError>) | null;
    if (!res.ok) {
      throw new ApiRequestError(res.status, body?.code ?? 'ERROR', body?.message ?? `Request failed (${res.status})`, body?.details);
    }
    return body as T;
  }

  /** Authenticated request. On an expired access token it refreshes once and retries. */
  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.token) await this.refresh();
    try {
      return await this.send<T>(path, init, true);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 401 && (await this.refresh())) return this.send<T>(path, init, true);
      throw e;
    }
  }

  /** Authenticated download (e.g. CSV export) returned as a Blob. */
  async download(path: string): Promise<Blob> {
    if (!this.token) await this.refresh();
    const get = () => fetch(`${this.opts.baseUrl}/v1${path}`, { headers: { authorization: `Bearer ${this.token}` }, credentials: 'include' });
    let res = await get();
    if (res.status === 401 && (await this.refresh())) res = await get();
    if (!res.ok) throw new ApiRequestError(res.status, 'DOWNLOAD_FAILED', `Download failed (${res.status})`);
    return res.blob();
  }

  /** Restores a session from the refresh cookie. Resolves null when signed out. */
  refresh(): Promise<AuthSession | null> {
    this.inflight ??= this.refreshOnce().finally(() => (this.inflight = null));
    return this.inflight;
  }

  private async refreshOnce(): Promise<AuthSession | null> {
    const run = async (): Promise<AuthSession | null> => {
      try {
        const session = await this.send<AuthSession>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ audience: this.opts.audience }),
        });
        this.set(session);
        return session;
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 401) {
          this.set(null);
          return null;
        }
        throw e; // network or server trouble: do not pretend the user signed out
      }
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return locks ? locks.request(`cinekart-refresh-${this.opts.audience}`, run) : run();
  }

  // ───────── Customer ─────────
  requestOtp(phone: string): Promise<{ sent: true; devCode?: string }> {
    return this.send('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone }) });
  }

  async verifyOtp(phone: string, code: string): Promise<AuthSession & { isNewUser: boolean }> {
    const s = await this.send<AuthSession & { isNewUser: boolean }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
    this.set(s);
    return s;
  }

  // ───────── Staff ─────────
  async staffLogin(input: { email: string; password: string; totp?: string }): Promise<AuthSession> {
    if (this.opts.audience === 'customer') throw new Error('staffLogin is for the partner and admin portals');
    const s = await this.send<AuthSession>('/auth/staff/login', {
      method: 'POST',
      body: JSON.stringify({ ...input, portal: this.opts.audience }),
    });
    this.set(s);
    return s;
  }

  async registerPartner(input: PartnerRegisterInput): Promise<AuthSession> {
    const s = await this.send<AuthSession>('/auth/staff/register', { method: 'POST', body: JSON.stringify(input) });
    this.set(s);
    return s;
  }

  // ───────── Account ─────────
  /** Staff password change. The server revokes old sessions and returns a fresh one. */
  async changePassword(currentPassword: string, newPassword: string): Promise<AuthSession> {
    const s = await this.request<AuthSession>('/auth/staff/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
    this.set(s);
    return s;
  }

  async updateProfile(input: UpdateProfileInput): Promise<AuthUser> {
    const user = await this.request<AuthUser>('/auth/me', { method: 'PATCH', body: JSON.stringify(input) });
    this.user = user;
    if (this.token) this.set({ accessToken: this.token, expiresIn: 0, user });
    return user;
  }

  totpSetup(): Promise<TotpSetup> {
    return this.request('/auth/totp/setup', { method: 'POST' });
  }

  async totpEnable(code: string): Promise<AuthUser> {
    const user = await this.request<AuthUser>('/auth/totp/enable', { method: 'POST', body: JSON.stringify({ code }) });
    if (this.token) this.set({ accessToken: this.token, expiresIn: 0, user });
    return user;
  }

  async totpDisable(code: string): Promise<AuthUser> {
    const user = await this.request<AuthUser>('/auth/totp', { method: 'DELETE', body: JSON.stringify({ code }) });
    if (this.token) this.set({ accessToken: this.token, expiresIn: 0, user });
    return user;
  }

  async logout(): Promise<void> {
    try {
      await this.send('/auth/logout', { method: 'POST', body: JSON.stringify({ audience: this.opts.audience }) });
    } finally {
      this.set(null);
    }
  }
}
