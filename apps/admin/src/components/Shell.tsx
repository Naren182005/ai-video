'use client';

import { useAuth } from '@cinekart/auth-client';
import { AppShell, AuthStage, PortalLoading, ChangePasswordForm, ToastProvider, type NavItem } from '@cinekart/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

const OPS = ['super_admin', 'ops'];
const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { href: '/partners', label: 'Partners', icon: 'Building2', group: 'Operations', roles: OPS },
  { href: '/movies', label: 'Movies', icon: 'Film', group: 'Operations', roles: [...OPS, 'content'] },
  { href: '/bookings', label: 'Bookings', icon: 'Ticket', group: 'Operations', roles: [...OPS, 'finance', 'support'] },
  { href: '/users', label: 'Customers', icon: 'Users', group: 'Operations', roles: [...OPS, 'support'] },
  { href: '/coupons', label: 'Coupons', icon: 'Tag', group: 'Finance', roles: ['super_admin', 'finance'] },
  { href: '/tax-rules', label: 'Tax rules', icon: 'Receipt', group: 'Finance', roles: ['super_admin', 'finance'] },
  { href: '/settings', label: 'Platform settings', icon: 'Settings', group: 'Finance', roles: ['super_admin', 'finance'] },
  { href: '/cities', label: 'Cities', icon: 'MapPin', group: 'Platform', roles: OPS },
  { href: '/admins', label: 'Admin team', icon: 'Shield', group: 'Platform', roles: ['super_admin'] },
  { href: '/audit', label: 'Audit log', icon: 'ScrollText', group: 'Platform', roles: [...OPS, 'finance'] },
  { href: '/security', label: 'My security', icon: 'LockKeyhole', group: 'Account' },
];

/** Signed-in frame. Sends anonymous visitors to /login, and holds back admins who still have a temporary password. */
export function Shell({ children }: { children: ReactNode }) {
  const { status, user, client } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'anonymous') router.replace('/login');
  }, [status, router]);

  if (status === 'loading' || status === 'anonymous' || !user) return <PortalLoading brand="Admin" />;
  if (user.role !== 'admin') return <p className="p-10 text-red-800">This area is for CineKart administrators.</p>;

  if (user.mustChangePassword) {
    return (
      <AuthStage brand="Admin" headline="Make it yours." blurb="You signed in with a temporary password. Choose your own to open the console; nobody else will ever see it.">
        <ChangePasswordForm forced onSubmit={async (c, n) => void (await client.changePassword(c, n))} />
      </AuthStage>
    );
  }

  return (
    <ToastProvider>
      <AppShell brand="Admin" nav={NAV} role={user.adminRole} userLabel={user.name ?? user.email ?? 'Admin'} userSub={user.adminRole?.replace('_', ' ')}
        onSignOut={async () => { await client.logout(); router.replace('/login'); }}>
        {children}
      </AppShell>
    </ToastProvider>
  );
}
