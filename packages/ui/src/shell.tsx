'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { cx } from './primitives';
import { SkeletonDashboard, SkeletonHeader } from './skeleton';
import { RouteProgress } from './progress';

import { LogOut, Menu, Moon, Sun, X, Armchair, BadgeCheck, Building2, CalendarDays, Film, LayoutDashboard, LockKeyhole, MapPin, Popcorn, Receipt, ScrollText, Settings, Shield, Tag, Ticket, Users } from 'lucide-react';

const icons = { Armchair, BadgeCheck, Building2, CalendarDays, Film, LayoutDashboard, LockKeyhole, MapPin, Popcorn, Receipt, ScrollText, Settings, Shield, Tag, Ticket, Users };

export interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof icons;
  /** Section heading shown above the first item of a group. */
  group?: string;
  /** Hidden when the signed-in role is not in this list. */
  roles?: string[];
  /** Other path prefixes that belong to this section, e.g. a show's page under Schedule. */
  also?: string[];
}

/** Sidebar app frame shared by the partner and admin portals: the customer site's night-cinema look. */
export function AppShell({ brand, nav, role, userLabel, userSub, onSignOut, children, banner }: {
  brand: string; nav: NavItem[]; role: string | undefined; userLabel: string; userSub?: string; onSignOut: () => void; children: ReactNode; banner?: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<string>('');
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  const items = nav.filter((n) => !n.roles || (role && n.roles.includes(role)));
  const owns = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const current = items.find((n) => owns(n.href) || n.also?.some(owns));
  const initials = userLabel.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  const wordmark = (
    <span className="flex items-baseline gap-2">
      <span className="text-[22px] font-extrabold tracking-[-0.05em]">Cine<span className="text-brand">Kart</span></span>
      <span className="mono rounded-full border border-fg/20 px-2 py-0.5 text-[9px] uppercase tracking-[0.16em] text-fg/60">{brand}</span>
    </span>
  );

  const menu = (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
      {items.map((n, i) => {
        const Icon = icons[n.icon];
        const active = current?.href === n.href;
        const showGroup = n.group && items[i - 1]?.group !== n.group;
        return (
          <div key={n.href}>
            {showGroup && <p className="mono mb-1.5 mt-6 px-3 text-[10px] uppercase tracking-[0.16em] text-fg/35">{n.group}</p>}
            <Link href={n.href} aria-current={active ? 'page' : undefined}
              className={cx('group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition', active ? 'bg-white/[0.07] text-white' : 'text-fg/55 hover:bg-white/[0.04] hover:text-fg')}>
              {active && <span aria-hidden className="absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand shadow-[0_0_12px_#e2503a]" />}
              <Icon aria-hidden="true" size={17} strokeWidth={1.8} className={cx('transition', active ? 'text-brand' : 'group-hover:translate-x-0.5')} />
              {n.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );

  const userCard = (
    <div className="m-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">{initials}</span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{userLabel}</p>
          {userSub && <p className="truncate text-[11px] capitalize text-fg/45">{userSub}</p>}
        </div>
      </div>
      <button onClick={onSignOut} className="group mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 py-2 text-xs font-semibold text-fg/70 transition hover:border-red-400 hover:bg-red-100 hover:text-red-800">
        <LogOut size={13} aria-hidden className="transition group-hover:translate-x-0.5" />Sign out
      </button>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <RouteProgress />
      <aside className="portal-rail hidden w-64 shrink-0 flex-col border-r border-line lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="px-6 pb-3 pt-6">{wordmark}</div>
        {menu}
        {userCard}
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 bg-[radial-gradient(60%_100%_at_70%_0%,rgba(226,80,58,0.12),transparent_70%)]" />
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-ink/80 px-4 backdrop-blur-xl lg:px-8">
          <span className="lg:hidden">{wordmark}</span>
          <p className="mono hidden items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-fg/45 lg:flex">
            <span>{brand}</span><span aria-hidden>/</span><span className="text-fg">{current?.label ?? 'Overview'}</span>
          </p>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {now && <span className="mono hidden items-center gap-2 text-[11px] text-fg/45 sm:flex"><span className="size-1.5 animate-pulse rounded-full bg-emerald-600" aria-hidden />{now} IST</span>}
            <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Menu" className="flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-xs font-semibold lg:hidden">
              {open ? <X size={14} aria-hidden /> : <Menu size={14} aria-hidden />}{open ? 'Close' : 'Menu'}
            </button>
          </div>
        </header>
        {open && (
          <div className="portal-rail fixed inset-x-0 bottom-0 top-14 z-40 flex flex-col overflow-y-auto lg:hidden">
            {menu}
            {userCard}
          </div>
        )}
        <main key={path} className="portal-main portal-page relative mx-auto w-full max-w-[1400px] flex-1 px-4 py-10 lg:px-10">
          {banner}
          {children}
        </main>
      </div>
    </div>
  );
}

/**
 * Full-screen wait while the session loads: a coral hairline sweeps across the top, the wordmark breathes in the
 * dark rail, and the page area shows a shimmering outline of the app so the layout never jumps when it arrives.
 */
export function PortalLoading({ brand }: { brand: string }) {
  return (
    <div role="status" aria-label={`Loading CineKart ${brand}`} className="min-h-screen bg-ink lg:flex">
      <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-brand/15"><div className="h-full w-1/3 animate-[portal-sweep_1.1s_ease-in-out_infinite] bg-brand shadow-[0_0_12px_#e2503a]" /></div>
      <aside className="portal-rail hidden w-64 shrink-0 flex-col p-6 lg:flex lg:h-screen">
        <p className="animate-pulse text-[22px] font-extrabold tracking-[-0.05em]">Cine<span className="text-brand">Kart</span></p>
        <div className="mt-8 space-y-3">{Array.from({ length: 8 }, (_, i) => <span key={i} className="sk block h-8" style={{ opacity: 1 - i * 0.08 }} />)}</div>
      </aside>
      <div className="flex-1">
        <div className="flex h-14 items-center border-b border-line px-4 lg:px-8"><span className="sk block h-3 w-40" /><span className="ml-auto lg:hidden"><span className="text-xl font-extrabold tracking-[-0.05em]">Cine<span className="text-brand">Kart</span></span></span></div>
        <div className="mx-auto max-w-[1400px] px-4 py-10 lg:px-10">
          <SkeletonHeader />
          <SkeletonDashboard />
        </div>
      </div>
    </div>
  );
}

/**
 * Sign-in / sign-up frame for staff: a cinematic panel (projector beam, film-strip edge, big headline) beside
 * the form. On phones the panel shrinks to a header band above the form.
 */
export function AuthStage({ brand, headline, blurb, title, children, wide }: { brand: string; headline: string; blurb: string; title?: string; children: ReactNode; wide?: boolean }) {
  return (
    <main className="grid min-h-screen bg-ink lg:grid-cols-[1.1fr_1fr]">
      <section className="portal-stage relative isolate flex flex-col justify-between overflow-hidden px-6 py-8 lg:px-14 lg:py-12">
        <div aria-hidden className="absolute -right-40 -top-40 -z-10 size-[42rem] rounded-full bg-[radial-gradient(circle,rgba(226,80,58,0.28),transparent_62%)]" />
        <div aria-hidden className="absolute inset-y-0 left-0 -z-10 w-6 bg-[repeating-linear-gradient(180deg,transparent_0_10px,rgba(255,255,255,0.07)_10px_20px)] max-lg:hidden" />
        <div aria-hidden className="absolute left-1/2 top-0 -z-10 h-full w-[140%] -translate-x-1/2 bg-[conic-gradient(from_180deg_at_50%_0%,transparent_44%,rgba(255,236,200,0.06)_50%,transparent_56%)] max-lg:hidden" />
        <span className="flex items-baseline gap-2">
          <span className="text-[26px] font-extrabold tracking-[-0.05em]">Cine<span className="text-brand">Kart</span></span>
          <span className="mono rounded-full border border-fg/20 px-2 py-0.5 text-[9px] uppercase tracking-[0.16em] text-fg/60">{brand}</span>
        </span>
        <div className="mt-10 lg:mt-0">
          <h1 className="text-[clamp(2.6rem,6vw,5.6rem)] font-extrabold uppercase leading-[0.86] tracking-[-0.05em]">{headline}</h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-fg/60 sm:text-base">{blurb}</p>
        </div>
        <p className="mono mt-10 hidden text-[10px] uppercase tracking-[0.18em] text-fg/35 lg:block">CineKart · {brand} console</p>
      </section>
      <section className="relative flex items-center justify-center px-5 py-10 sm:px-10">
        <ThemeToggle className="absolute right-5 top-5" />
        <div className={cx('portal-page w-full', wide ? 'max-w-lg' : 'max-w-sm')}>
          {title && <h2 className="text-2xl font-bold tracking-tight">{title}</h2>}
          {children}
        </div>
      </section>
    </main>
  );
}


const THEME_KEY = 'ck-portal-theme';

/** Runs before first paint (in <head>) so a saved dark choice never flashes light. Light is the default. */
export function ThemeScript() {
  const js = `try{if(localStorage.getItem('${THEME_KEY}')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}

/** Light / dark switch, remembered on this device. */
export function ThemeToggle({ className }: { className?: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    // Follow the page itself, so every toggle (header, footer) shows the same state whichever one was pressed.
    const read = () => setDark(document.documentElement.dataset.theme === 'dark');
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  const flip = () => {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, next ? 'dark' : 'light'); } catch { /* storage blocked: still switches for this visit */ }
  };
  return (
    <button type="button" onClick={flip} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'}
      className={cx('group grid size-9 place-items-center overflow-hidden rounded-full border border-line text-fg/70 transition hover:border-fg/40 hover:text-fg', className?.includes('absolute') ? '' : 'relative', className)}>
      <Sun size={16} aria-hidden className={cx('absolute transition duration-500', dark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100')} />
      <Moon size={15} aria-hidden className={cx('absolute transition duration-500', dark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0')} />
    </button>
  );
}
