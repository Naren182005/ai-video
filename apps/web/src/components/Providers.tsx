'use client';

import { AuthProvider, useAuth } from '@cinekart/auth-client';
import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const OPTIONS = { baseUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000', audience: 'customer' as const };

interface WatchlistCtx {
  has: (slug: string) => boolean;
  toggle: (slug: string) => Promise<void>;
  count: number;
}
const Watchlist = createContext<WatchlistCtx>({ has: () => false, toggle: async () => undefined, count: 0 });
export const useWatchlist = () => useContext(Watchlist);

/** Keeps the signed-in customer's saved films in memory so every heart on the site stays in step. */
function WatchlistProvider({ children }: { children: ReactNode }) {
  const { client, user } = useAuth();
  const router = useRouter();
  const [slugs, setSlugs] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user || user.role !== 'customer') return setSlugs(new Set());
    client.request<{ slug: string }[]>('/account/watchlist').then((rows) => setSlugs(new Set(rows.map((r) => r.slug))), () => undefined);
  }, [client, user]);

  const toggle = useCallback(
    async (slug: string) => {
      if (!user) return router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      const had = slugs.has(slug);
      setSlugs((s) => { const n = new Set(s); had ? n.delete(slug) : n.add(slug); return n; }); // optimistic
      try {
        await client.request(`/account/watchlist/${encodeURIComponent(slug)}`, { method: had ? 'DELETE' : 'PUT' });
      } catch {
        setSlugs((s) => { const n = new Set(s); had ? n.add(slug) : n.delete(slug); return n; });
      }
    },
    [client, router, slugs, user],
  );
  const value = useMemo(() => ({ has: (s: string) => slugs.has(s), toggle, count: slugs.size }), [slugs, toggle]);
  return <Watchlist.Provider value={value}>{children}</Watchlist.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider options={OPTIONS}>
      <WatchlistProvider>{children}</WatchlistProvider>
    </AuthProvider>
  );
}
