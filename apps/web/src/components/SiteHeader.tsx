'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/lib/types';

interface SiteHeaderProps {
  user: { id: string; email?: string } | null;
  profile: Profile | null;
}

export function SiteHeader({ user, profile }: SiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push('/');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const navLinks = [
    { href: '/', label: 'Series Feed' },
    ...(profile?.role === 'creator' || profile?.role === 'admin'
      ? [{ href: '/creator', label: 'Creator Studio' }]
      : []),
    ...(profile?.role === 'admin' ? [{ href: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-night/95 text-[#f4efe6] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="font-display text-lg font-black tracking-tight text-white">
            Cine<span className="text-brand">Kart</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-5 sm:flex">
            {navLinks.map((item) => {
              const active =
                item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`text-sm font-medium transition ${
                    active ? 'text-gold' : 'text-white/75 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user && profile ? (
            <>
              <span className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/80 sm:inline-flex">
                <span className="font-medium text-white">{profile.name || user.email}</span>
                <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
                  {profile.role}
                </span>
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="rounded-full border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
              >
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-brand/90"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>

      {navLinks.length > 1 && (
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-4 overflow-x-auto border-t border-white/10 px-4 py-2 text-xs sm:hidden"
        >
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap font-medium ${
                pathname === item.href ? 'text-gold' : 'text-white/70'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
