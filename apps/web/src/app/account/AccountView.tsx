'use client';

import { IconBadge, Ticket, Popcorn, Star, Heart, LogOut } from '@/components/Icon';
import { motion } from 'motion/react';

import type { BookingRow, WatchlistItem } from '@cinekart/contracts';
import { ApiRequestError, safeNext, useAuth } from '@cinekart/auth-client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Poster } from '@/components/Poster';
import { useWatchlist } from '@/components/Providers';
import { TicketQR, calendarHref } from '@/components/Ticket';
import { WatchlistButton } from '@/components/WatchlistButton';
import { formatDay, formatPaise, formatTime } from '@/lib/api';
import AccountLoading from './loading';

type Tab = 'tickets' | 'watchlist' | 'profile';

function Tickets() {
  const { client } = useAuth();
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = () => client.request<BookingRow[]>('/account/bookings').then(setRows, () => setRows([]));
  useEffect(() => { void load(); }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = async (id: string) => {
    try { const r = await client.request<{ refundPaise: number }>(`/account/bookings/${id}/cancel`, { method: 'POST' }); setNote(r.refundPaise ? `Cancelled. ${formatPaise(r.refundPaise)} will be refunded to your original payment method.` : 'Cancelled.'); } catch (e) { setNote(e instanceof Error ? e.message : 'Could not cancel.'); }
    setConfirming(null); await load();
  };
  if (!rows) return <div className="space-y-3">{[0, 1].map((k) => <div key={k} className="skeleton h-32" />)}</div>;
  if (!rows.length) return (
    <div className="rounded-3xl border border-dashed border-line bg-white/60 p-12 text-center">
      <IconBadge icon={Ticket} />
      <h2 className="mt-3 font-display text-2xl font-bold">No tickets yet</h2>
      <p className="text-fg/60">Your bookings will show up here, ready to scan at the door.</p>
      <Link href="/movies" className="mt-5 inline-block rounded-full bg-brand px-6 py-2.5 font-semibold text-white hover:bg-brand-ink">Find a film</Link>
    </div>
  );
  const now = Date.now();
  return (
    <>
    {note && <p role="status" className="mb-4 rounded-xl bg-emerald-100 px-4 py-3 text-sm text-emerald-900">{note}</p>}
    <ul className="grid items-start gap-5 sm:grid-cols-2">
      {rows.map((t) => {
        const past = new Date(t.showStartsAt).getTime() < now;
        return (
          <li key={t.id} className={`ticket bg-white shadow-[0_10px_24px_-14px_rgba(43,33,24,0.5)] ${past ? 'opacity-80' : ''}`} style={{ borderRadius: 20 }}>
            <div className="flex items-start justify-between gap-3 border-b border-dashed border-line px-6 pb-4 pt-5">
              <div><p className="font-display text-xl font-black leading-tight">{t.movieTitle}</p><p className="text-sm text-fg/55">{t.cinemaName}</p></div>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${t.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-fg/10 text-fg/60'}`}>{t.status.replace('_', ' ')}</span>
            </div>
            <div className="grid grid-cols-3 gap-3 px-6 py-4 text-sm">
              <div><p className="text-[11px] uppercase tracking-wider text-fg/45">When</p><p className="font-semibold">{formatDay(t.showStartsAt)}</p><p>{formatTime(t.showStartsAt)}</p></div>
              <div><p className="text-[11px] uppercase tracking-wider text-fg/45">Seats</p><p className={`font-semibold ${t.status === 'confirmed' ? '' : 'text-fg/45 line-through'}`}>{t.seats.join(', ') || '–'}</p></div>
              <div><p className="text-[11px] uppercase tracking-wider text-fg/45">Paid</p><p className="font-semibold">{formatPaise(t.totalPaise)}</p></div>
            </div>
            {t.extras && (t.extras.fnbItems.length > 0 || t.extras.couponCode) && (
              <p className="px-6 pb-3 text-xs text-fg/60">{t.extras.fnbItems.length > 0 && <><Popcorn size={13} className="mr-1 inline" aria-hidden />{t.extras.fnbItems.map((i) => `${i.qty}× ${i.name}`).join(', ')}</>}{t.extras.couponCode && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 font-mono font-bold text-emerald-800">{t.extras.couponCode} −{formatPaise(t.extras.discountPaise)}</span>}</p>
            )}
            <div className="flex items-center justify-between gap-3 border-t border-dashed border-line bg-ink/60 px-6 py-3">
              <div>
                <p className="font-mono text-sm font-bold tracking-[0.2em]">{t.code}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 text-sm font-semibold text-brand-ink">
                  {!past && t.status === "confirmed" && <a href={calendarHref(t.movieTitle, t.cinemaName, t.showStartsAt)} download={`${t.movieTitle}.ics`} className="hover:underline">Add to calendar</a>}
                  {past && t.status === "confirmed" && <Link href={`/movies?q=${encodeURIComponent(t.movieTitle)}`} className="hover:underline">Rate it <Star size={13} className="inline" aria-hidden fill="currentColor" /></Link>}
                </div>
              </div>
              {t.status === "confirmed" && <TicketQR code={t.code} size={72} />}
            </div>
            {t.extras?.canCancel && (
              <div className="border-t border-dashed border-line px-6 py-2.5 text-xs">
                {confirming === t.id ? (
                  <span className="flex flex-wrap items-center gap-2"><span>Refund {formatPaise(t.extras.refundPaise ?? 0)}. Cancel this booking?</span><button onClick={() => cancel(t.id)} className="rounded-full bg-red-600 px-3 py-1 font-semibold text-white">Yes, cancel</button><button onClick={() => setConfirming(null)} className="text-fg/60 hover:text-fg">Keep</button></span>
                ) : (
                  <span className="flex items-center justify-between gap-2 text-fg/55"><span>{t.extras.cancelNote}</span><button onClick={() => setConfirming(t.id)} className="font-semibold text-red-700 hover:underline">Cancel</button></span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
    </>
  );
}

function Saved() {
  const { client } = useAuth();
  const { has } = useWatchlist();
  const [rows, setRows] = useState<WatchlistItem[] | null>(null);
  useEffect(() => { client.request<WatchlistItem[]>('/account/watchlist').then(setRows, () => setRows([])); }, [client]);
  if (!rows) return <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((k) => <div key={k} className="skeleton aspect-[2/3]" />)}</div>;
  const shown = rows.filter((r) => has(r.slug));
  if (!shown.length) return (
    <div className="rounded-3xl border border-dashed border-line bg-white/60 p-12 text-center">
      <IconBadge icon={Heart} tone="gold" />
      <h2 className="mt-3 font-display text-2xl font-bold">Your list is empty</h2>
      <p className="text-fg/60">Tap the heart on any film to save it, or “Remind me” on coming-soon ones.</p>
      <Link href="/movies" className="mt-5 inline-block rounded-full bg-fg px-6 py-2.5 font-semibold text-white hover:bg-brand">Browse films</Link>
    </div>
  );
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4">
      {shown.map((m) => (
        <li key={m.movieId} className="relative">
          <Link href={`/movies/${m.slug}`} className="block overflow-hidden rounded-2xl shadow-md transition hover:-translate-y-1 hover:shadow-xl"><div className="aspect-[2/3]"><Poster title={m.title} url={m.posterUrl} className="h-full w-full" /></div></Link>
          <div className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-white/90 shadow"><WatchlistButton slug={m.slug} /></div>
          <p className="mt-2 font-display font-bold leading-tight">{m.title}</p>
          <p className="text-xs text-fg/55">{m.status === 'coming_soon' ? `Releases ${m.releaseDate ?? 'soon'}` : 'Now showing'}</p>
        </li>
      ))}
    </ul>
  );
}

export function AccountView() {
  const { client, status, user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const next = safeNext(params.get('next'));
  const tab: Tab = (['tickets', 'watchlist', 'profile'] as const).find((t) => t === params.get('tab')) ?? 'tickets';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent('/account')}`); }, [status, router]);
  useEffect(() => { if (user) { setName(user.name ?? ''); setEmail(user.email ?? ''); } }, [user]);

  if (!user) return <AccountLoading />;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      await client.updateProfile({ name, ...(email ? { email } : {}) });
      if (welcome) return router.replace(next);
      setMessage({ kind: 'ok', text: 'Saved' });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof ApiRequestError ? err.message : 'Could not save. Try again.' });
    } finally { setBusy(false); }
  };
  const signOut = async () => { await client.logout(); router.replace('/'); };

  const form = (
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm"><span className="font-medium">Full name</span>
        <input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2.5 outline-none focus:border-fg/50" /></label>
      <label className="block text-sm"><span className="font-medium">Email <span className="font-normal text-fg/45">(for tickets and receipts)</span></span>
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2.5 outline-none focus:border-fg/50" /></label>
      {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${message.kind === 'error' ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>{message.text}</p>}
      <button disabled={busy} className="w-full rounded-full bg-fg py-3 font-semibold text-white transition hover:bg-brand disabled:opacity-50">{busy ? 'Saving…' : welcome ? 'Continue' : 'Save changes'}</button>
      {welcome && <button type="button" onClick={() => router.replace(next)} className="w-full text-sm text-fg/55 hover:text-fg">Skip for now</button>}
    </form>
  );

  if (welcome) {
    return (
      <div className="home -mt-16 bg-night px-4 pb-20 pt-28">
      <div className="mx-auto max-w-md rounded-3xl border border-line bg-white p-8 shadow-sm">
        <h1 className="display text-4xl">Welcome to CineKart</h1>
        <p className="mb-6 mt-1 text-fg/60">Tell us who you are so your tickets carry your name.</p>
        {form}
      </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [{ id: 'tickets', label: 'My tickets' }, { id: 'watchlist', label: 'Your list' }, { id: 'profile', label: 'Profile' }];
  const initials = (user.name ?? user.phone ?? '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <>
      <header className="home relative isolate -mt-16 overflow-hidden bg-night pb-0 pt-28 text-white">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_90%_at_85%_0%,rgba(226,80,58,0.35),transparent_65%)]" />
        <div className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-6 px-4 pb-8 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-brand text-xl font-extrabold tracking-tight shadow-[0_10px_40px_-8px_rgba(226,80,58,0.8)] sm:size-20 sm:text-2xl">{initials}</span>
            <div className="min-w-0">
              <p className="text-sm text-white/55">Your account</p>
              <h1 className="display truncate text-[clamp(2.4rem,6vw,4.5rem)]">Hi, {user.name?.split(' ')[0] ?? 'there'}</h1>
              <p className="mt-2 text-sm text-white/60">{[user.phone, user.email].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <button onClick={signOut} className="group inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/85 transition hover:border-red-400 hover:bg-red-500/10 hover:text-red-300">
            <LogOut size={16} aria-hidden className="transition group-hover:translate-x-0.5" />Sign out
          </button>
        </div>
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div role="tablist" aria-label="Account" className="flex gap-1">
            {tabs.map((t) => (
              <Link key={t.id} role="tab" aria-selected={tab === t.id} href={`/account?tab=${t.id}`} replace scroll={false} className={`relative rounded-t-2xl px-5 py-3 text-sm font-semibold transition ${tab === t.id ? 'text-fg' : 'text-white/60 hover:text-white'}`}>
                {tab === t.id && <motion.span layoutId="acct-tab" className="absolute inset-0 rounded-t-2xl bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                <span className="relative">{t.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {tab === 'tickets' && <Tickets />}
        {tab === 'watchlist' && <Saved />}
        {tab === 'profile' && <div className="max-w-md rounded-3xl border border-line bg-white p-8 shadow-sm">{form}</div>}
      </div>
    </>
  );
}
