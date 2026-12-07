'use client';

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import type { AuthUser } from '@cinekart/contracts';
import { AuthClient, type AuthClientOptions } from './client';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  client: AuthClient;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Creates the client once per mount and restores any existing session from the refresh cookie. */
export function AuthProvider({ options, children }: { options: AuthClientOptions; children: ReactNode }) {
  const client = useMemo(() => new AuthClient(options), [options.baseUrl, options.audience]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<{ status: AuthStatus; user: AuthUser | null }>({ status: 'loading', user: null });

  useEffect(() => {
    let alive = true;
    const unsubscribe = client.subscribe((session) => {
      if (alive) setState(session ? { status: 'authenticated', user: session.user } : { status: 'anonymous', user: null });
    });
    client.refresh().then(
      (session) => alive && setState(session ? { status: 'authenticated', user: session.user } : { status: 'anonymous', user: null }),
      () => alive && setState({ status: 'anonymous', user: null }), // API unreachable: show signed-out UI rather than a spinner forever
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [client]);

  const value = useMemo(() => ({ ...state, client }), [state, client]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
