'use client';

import { useAuth } from '@cinekart/auth-client';
import { AppShell, AuthStage, PortalLoading, Alert, ChangePasswordForm, ToastProvider, type NavItem } from '@cinekart/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

const MGR = ['owner', 'manager'];
const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'LayoutDashboard', roles: MGR },
  { href: '/schedule', label: 'Schedule', icon: 'CalendarDays', group: 'Run the cinema', roles: [...MGR, 'cashier'], also: ['/shows'] },
  { href: '/bookings', label: 'Bookings', icon: 'Ticket', group: 'Run the cinema', roles: [...MGR, 'cashier'] },
  { href: '/cinemas', label: 'Cinemas', icon: 'Building2', group: 'Set up', roles: MGR },
  { href: '/screens', label: 'Screens & seats', icon: 'Armchair', group: 'Set up', roles: MGR },
  { href: '/menu', label: 'Food & drinks', icon: 'Popcorn', group: 'Set up', roles: MGR },
  { href: '/team', label: 'Team', icon: 'Users', group: 'Company', roles: ['owner'] },
  { href: '/verification', label: 'Verification', icon: 'BadgeCheck', group: 'Company', roles: ['owner'] },
  { href: '/security', label: 'My security', icon: 'LockKeyhole', group: 'Account' },
];

/** Signed-in frame: gates on sign-in, partner role and a forced password change. */
export function Shell({ children }: { children: ReactNode }) {
  const { status, user, client } = useAuth();
  const router = useRouter();

  const path = usePathname();
  const role = user?.partner?.staffRole;
  // A page this role cannot use (e.g. a cashier landing on the dashboard after sign-in) sends them to the first one they can.
  const blocked = !!role && NAV.some((n) => n.roles && !n.roles.includes(role) && (path === n.href || path.startsWith(`${n.href}/`)));
  useEffect(() => {
    if (status === 'anonymous') router.replace('/login');
  }, [status, router]);
  useEffect(() => {
    if (!blocked || !role) return;
    const home = NAV.find((n) => !n.roles || n.roles.includes(role));
    if (home) router.replace(home.href);
  }, [blocked, role, router]);

  if (status === 'loading' || status === 'anonymous' || !user) return <PortalLoading brand="Partner" />;
  if (user.role !== 'partner_staff') return <p className="p-10 text-red-800">This area is for theater partners.</p>;

  if (user.mustChangePassword) {
    return (
      <AuthStage brand="Partner" headline="Make it yours." blurb="You signed in with a temporary password. Choose your own to open the console; nobody else will ever see it.">
        <ChangePasswordForm forced onSubmit={async (c, n) => void (await client.changePassword(c, n))} />
      </AuthStage>
    );
  }

  if (blocked) return <PortalLoading brand="Partner" />;

  const st = user.partner?.status;
  const isOwner = role === 'owner';
  const banner =
    st === 'pending_kyc' ? <div className="mb-6"><Alert kind="warn">{isOwner ? <>Add your company verification details to start selling tickets. <Link href="/verification" className="font-medium underline">Verify now</Link>. You can set up cinemas and seats meanwhile.</> : <>Ticket sales start once your company owner completes verification.</>}</Alert></div>
    : st === 'under_review' ? <div className="mb-6"><Alert kind="info">Your details are under review (usually within 2 working days). You can keep setting up cinemas and seats.</Alert></div>
    : null;

  return (
    <ToastProvider>
      <AppShell brand="Partner" nav={NAV} role={user.partner?.staffRole} userLabel={user.name ?? user.email ?? 'You'} userSub={`${user.partner?.brandName} · ${user.partner?.staffRole}`} banner={banner}
        onSignOut={async () => { await client.logout(); router.replace('/login'); }}>
        {children}
      </AppShell>
    </ToastProvider>
  );
}
