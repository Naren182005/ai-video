'use client';

import { ChevronDown, ArrowRight } from '@/components/Icon';

import { useAuth } from '@cinekart/auth-client';
import type { City, MovieSummary } from '@cinekart/contracts';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useWatchlist } from './Providers';
import { ThemeToggle } from './Theme';
import { Poster } from './Poster';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** City switcher: a pill that opens a searchable list. Arrow keys move, Enter picks, Escape closes. */
function CityMenu({ cities }: { cities: City[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [cookieCity, setCookieCity] = useState('');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setCookieCity(decodeURIComponent(document.cookie.match(/cinema-city=([^;]+)/)?.[1] ?? '')), []);
  const current = cities.find((c) => c.slug === (params.get('city') ?? cookieCity)) ?? cities.find((c) => c.slug === 'bengaluru') ?? cities[0];
  const list = cities.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    setQ('');
    setActive(Math.max(0, cities.findIndex((c) => c.slug === current?.slug)));
    const t = setTimeout(() => input.current?.focus(), 30);
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', away); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (c: City) => {
    setOpen(false);
    setCookieCity(c.slug);
    document.cookie = `cinema-city=${encodeURIComponent(c.slug)}; Path=/; SameSite=Lax; Max-Age=2592000`;
    const next = new URLSearchParams(params.toString());
    next.set('city', c.slug);
    router.push(`${path}?${next.toString()}`, { scroll: false });
    router.refresh();
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`City: ${current?.name ?? 'choose'}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full border py-1.5 pl-3 pr-2.5 text-sm font-medium transition ${open ? 'border-fg/40 bg-white text-fg shadow-md' : 'border-line bg-white/85 text-fg hover:border-fg/30'}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden className="text-brand"><path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z" fill="currentColor" /><circle cx="12" cy="10" r="2.6" fill="#fff" /></svg>
        <span className="max-w-[7rem] truncate">{current?.name ?? 'City'}</span>
        <ChevronDown size={13} aria-hidden className={`text-fg/50 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-64 origin-top-left animate-[pop_.18s_ease-out] overflow-hidden rounded-2xl border border-line bg-white text-fg shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]">
          <div className="border-b border-line p-2">
            <label className="sr-only" htmlFor="city-q">Find a city</label>
            <input
              ref={input}
              id="city-q"
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(list.length - 1, i + 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
                else if (e.key === 'Enter' && list[active]) { e.preventDefault(); pick(list[active]!); }
                else if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="Find your city"
              autoComplete="off"
              role="combobox"
              aria-expanded
              aria-controls="city-list"
              aria-activedescendant={list[active] ? `city-${list[active]!.slug}` : undefined}
              className="w-full rounded-xl bg-ink px-3 py-2 text-sm placeholder:text-fg/40 focus:outline-none"
            />
          </div>
          <ul id="city-list" role="listbox" aria-label="Cities" className="max-h-72 overflow-y-auto p-1.5">
            {list.length === 0 && <li className="px-3 py-3 text-sm text-fg/50">No city matches “{q}”. More cities soon.</li>}
            {list.map((c, i) => {
              const on = c.slug === current?.slug;
              return (
                <li
                  key={c.id}
                  id={`city-${c.slug}`}
                  role="option"
                  aria-selected={on}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(c)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-sm transition ${i === active ? 'bg-fg text-white' : 'hover:bg-ink'}`}
                >
                  <span className={on ? 'font-bold' : ''}>{c.name}</span>
                  {on && <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Search-as-you-type with the best matches and their posters' colours; Enter opens the full browse view. */
function Search() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<MovieSummary[]>([]);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setHits([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      Promise.all(['now_showing', 'coming_soon'].map((status) => fetch(`${API}/v1/movies?status=${status}&q=${encodeURIComponent(term)}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : []))))
        .then(([a, b]) => { setHits([...(a as MovieSummary[]), ...(b as MovieSummary[])].slice(0, 6)); setActive(-1); })
        .catch(() => undefined);
    }, 180);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  const go = (slug?: string) => {
    setOpen(false);
    router.push(slug ? `/movies/${slug}` : `/movies?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div ref={box} className="relative">
      <div className={`flex items-center overflow-hidden rounded-full border bg-white/85 text-fg transition-all ${open ? 'w-64 border-fg/30 shadow-md sm:w-80' : 'w-10 border-line sm:w-48'}`}>
        <button type="button" aria-label="Search films" onClick={() => { setOpen(true); input.current?.focus(); }} className="grid size-10 shrink-0 place-items-center text-fg/60 sm:size-9">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        </button>
        <input
          ref={input}
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
            else if (e.key === 'Enter') go(active >= 0 ? hits[active]?.slug : undefined);
            else if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
          }}
          placeholder="Search films"
          aria-label="Search films"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="search-results"
          data-bare className="min-w-0 flex-1 bg-transparent pr-3 text-sm placeholder:text-fg/40 focus:outline-none"
        />
      </div>
      {open && q.trim().length >= 2 && (
        <ul id="search-results" role="listbox" className="absolute right-0 top-12 z-50 w-80 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
          {hits.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button onClick={() => go(m.slug)} onMouseEnter={() => setActive(i)} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? 'bg-ink' : ''}`}>
                <span className="block h-12 w-8 shrink-0 overflow-hidden rounded-md ring-1 ring-line"><Poster title={m.title} url={m.posterUrl} genres={m.genres} className="h-full w-full [&_span]:!text-[6px]" /></span>
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{m.title}</span><span className="block truncate text-xs text-fg/50">{m.genres.slice(0, 2).join(' · ')} · {m.languages[0]}</span></span>
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-4 py-3 text-sm text-fg/50">No films match “{q}”.</li>}
          <li><button onClick={() => go()} className="w-full border-t border-line px-4 py-2 text-left text-sm font-medium text-brand-ink hover:bg-ink">See all results for “{q}” <ArrowRight size={14} aria-hidden className="ml-1 inline" /></button></li>
        </ul>
      )}
    </div>
  );
}

function Account() {
  const { status, user } = useAuth();
  if (status === 'loading') return <span className="skeleton block size-9 !rounded-full sm:h-9 sm:w-20" aria-hidden />;
  if (!user) return <Link href="/login" className="rounded-full bg-fg px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand">Sign in</Link>;
  const label = user.name?.split(' ')[0] ?? 'Account';
  return (
    <Link href="/account" aria-label="Your account" className="flex items-center gap-2 rounded-full border border-line bg-white/90 p-1 text-sm sm:pr-3 text-fg hover:border-fg/30">
      <span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-bold text-white">{label[0]?.toUpperCase()}</span><span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

const NAV = [
  { href: '/movies', label: 'Movies' },
  { href: '/movies?status=coming_soon', label: 'Coming soon' },
  { href: '/cinemas', label: 'Cinemas' },
  { href: '/offers', label: 'Offers' },
  { href: '/demo', label: '3D hall' },
];

function Header({ cities }: { cities: City[] }) {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  // Pages that open with a dark hero need light header text until you scroll past it.
  const isHome = path === '/';
  const isSeat = path === '/demo' || path.startsWith('/shows/');
  const isFilm = path.startsWith('/movies/') && path !== '/movies';
  const wide = isHome || isFilm || path === '/account';
  const onDark = wide || isSeat;
  const { count } = useWatchlist();
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <>
      <header className={`sticky top-0 z-40 transition-all ${isSeat ? 'border-b border-white/10 bg-night' : scrolled ? (wide ? 'border-b border-white/10 bg-night/70 backdrop-blur-md' : 'border-b border-line bg-ink/85 shadow-sm backdrop-blur-md') : 'bg-transparent'} ${onDark ? 'text-white' : 'text-fg'}`}>
        <div className={`mx-auto flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-6 ${wide ? 'max-w-[1600px] lg:px-12' : 'max-w-7xl'}`}>
          <Link href="/" aria-label="CineKart home" className="group flex flex-col">
            <span className="font-display text-2xl font-black leading-none tracking-tight">Cine<span className="text-brand">Kart</span></span>
            <span aria-hidden className="bulbs mt-1 w-full" />
          </Link>
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${onDark ? 'hover:bg-white/15' : 'hover:bg-fg/5'}`}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <Suspense fallback={null}><CityMenu cities={cities} /></Suspense>
            <Search />
            <ThemeToggle className={`!hidden sm:!grid ${onDark ? 'hover:!bg-white/15' : ''}`} />
            <Link href="/account?tab=watchlist" aria-label={`Your list${count ? `, ${count} ${count === 1 ? 'film' : 'films'}` : ''}`} className="relative hidden size-10 place-items-center rounded-full hover:bg-fg/10 sm:grid">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c1.9 0 3.3 1 4 2.3h4C14.7 6 16.1 5 18 5c3.3 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
              {count > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">{count}</span>}
            </Link>
            <Account />
          </div>
        </div>
      </header>
      {/* Phone: thumb-reach navigation */}
      <nav aria-label="Quick" className={`fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-2xl border border-line bg-white/90 p-1.5 shadow-lg backdrop-blur md:hidden ${isSeat ? 'hidden' : ''}`}>
        {[{ href: '/', label: 'Home', d: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z' }, { href: '/movies', label: 'Movies', d: 'M4 5h16v14H4zM4 9h16M9 5v14' }, { href: '/demo', label: '3D hall', d: 'M12 3l9 5v8l-9 5-9-5V8zM12 12l9-4M12 12v9M12 12L3 8' }, { href: '/account', label: 'You', d: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0' }].map((t) => (
          <Link key={t.href} href={t.href} className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium ${path === t.href ? 'bg-brand/10 text-brand-ink' : 'text-fg/60'}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={t.d} /></svg>{t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function SiteHeader({ cities }: { cities: City[] }) {
  return <Header cities={cities} />;
}
