'use client';

import { useAuth } from '@cinekart/auth-client';
import Link from 'next/link';

export function HeaderAuth() {
  const { status, user } = useAuth();
  if (status === 'loading') return <span className="skeleton block h-8 w-20 !rounded-full" aria-hidden />;
  if (!user) {
    return (
      <Link href="/login" className="rounded-full bg-gold px-4 py-1.5 text-sm font-medium text-black hover:brightness-110">
        Sign in
      </Link>
    );
  }
  return (
    <Link href="/account" className="rounded-full border border-line px-3 py-1 text-fg/90 hover:border-fg/40">
      {user.name ?? user.phone ?? 'Account'}
    </Link>
  );
}
