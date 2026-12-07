'use client';

import { TriangleAlert, Check } from '@/components/Icon';

import { useAuth } from '@cinekart/auth-client';
import type { RatingSummary, ReviewItem, ReviewsPage } from '@cinekart/contracts';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Stars, StarInput } from './fx';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : d < 365 ? `${Math.floor(d / 30)} mo ago` : `${Math.floor(d / 365)} y ago`;
};

function Distribution({ s }: { s: RatingSummary }) {
  const max = Math.max(1, ...s.distribution);
  return (
    <ul className="space-y-1.5" aria-label="Rating breakdown">
      {[5, 4, 3, 2, 1].map((n) => {
        const c = s.distribution[n - 1] ?? 0;
        return (
          <li key={n} className="flex items-center gap-2 text-xs text-fg/60">
            <span className="w-3 text-right tabular-nums">{n}</span>
            <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="#f2b134" /></svg>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-fg/10"><span className="block h-full rounded-full bg-gold transition-all duration-700" style={{ width: `${(c / max) * 100}%` }} /></span>
            <span className="w-6 tabular-nums">{c}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ReviewCard({ r, voted, onVote, onReport, signedIn }: { r: ReviewItem; voted: boolean; onVote: (id: string) => void; onReport: (id: string) => void; signedIn: boolean }) {
  const [reveal, setReveal] = useState(false);
  const [reported, setReported] = useState(false);
  return (
    <li className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full font-display text-lg font-black text-white" style={{ background: `hsl(${(r.author.charCodeAt(0) * 37) % 360} 55% 48%)` }}>{r.author[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><strong>{r.author}</strong>
            {r.verified && <span title="Booked and watched through CineKart" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5L20 7" /></svg>Verified watcher</span>}
            {r.mine && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand-ink">You</span>}
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-xs text-fg/50"><Stars value={r.rating} size={13} />{ago(r.createdAt)}</p>
        </div>
      </div>
      {r.body && (
        <div className="relative mt-3">
          <p className={`leading-relaxed text-fg/85 transition ${r.spoiler && !reveal ? 'select-none blur-sm' : ''}`}>{r.body}</p>
          {r.spoiler && !reveal && (
            <button onClick={() => setReveal(true)} className="absolute inset-0 grid place-items-center">
              <span className="rounded-full bg-fg px-4 py-1.5 text-sm font-semibold text-white shadow"><TriangleAlert size={14} aria-hidden className="mr-1.5 inline" />Contains spoilers · tap to read</span>
            </button>
          )}
        </div>
      )}
      <div className="mt-4 flex items-center gap-3 text-sm">
        <button
          onClick={() => onVote(r.id)}
          disabled={r.mine}
          aria-pressed={voted}
          title={signedIn ? undefined : 'Sign in to vote'}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 transition active:scale-95 disabled:opacity-40 ${voted ? 'border-brand bg-brand/10 font-semibold text-brand-ink' : 'border-line hover:border-fg/40'}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill={voted ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 012 2.3l-1.2 7A2 2 0 0117.8 20H7" /></svg>
          Helpful{r.helpfulCount > 0 && ` · ${r.helpfulCount}`}
        </button>
        {!r.mine && (reported ? <span className="text-xs text-fg/45">Thanks, we’ll take a look</span> : <button onClick={() => { setReported(true); onReport(r.id); }} className="text-xs text-fg/45 hover:text-brand-ink hover:underline">Report</button>)}
      </div>
    </li>
  );
}

function Composer({ slug, mine, canVerify, onSaved }: { slug: string; mine: ReviewItem | null; canVerify: boolean; onSaved: () => void }) {
  const { client } = useAuth();
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? '');
  const [spoiler, setSpoiler] = useState(mine?.spoiler ?? false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setRating(mine?.rating ?? 0); setBody(mine?.body ?? ''); setSpoiler(mine?.spoiler ?? false); }, [mine]);

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await client.request(`/movies/${encodeURIComponent(slug)}/review`, { method: 'PUT', body: JSON.stringify({ rating, body: body.trim() || null, spoiler }) });
      setMsg(mine ? 'Review updated' : 'Thanks for rating!');
      onSaved();
    } catch (e) { setMsg((e as Error).message || 'Could not save your review'); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await client.request(`/movies/${encodeURIComponent(slug)}/review`, { method: 'DELETE' }); setRating(0); setBody(''); setMsg('Review removed'); onSaved(); } catch { setMsg('Could not remove your review'); } finally { setBusy(false); }
  };

  return (
    <div className="rounded-2xl border-2 border-dashed border-gold/70 bg-gold/10 p-5">
      <h3 className="font-display text-xl font-bold">{mine ? 'Your review' : 'How was it?'}</h3>
      <p className="mb-3 text-sm text-fg/60">{canVerify ? 'You watched this through CineKart, so your review gets a Verified watcher badge.' : 'Ratings from people who booked through CineKart are marked Verified.'}</p>
      <StarInput value={rating} onChange={setRating} />
      <label className="mt-3 block text-sm font-medium" htmlFor="review-body">Say more <span className="font-normal text-fg/45">(optional)</span></label>
      <textarea id="review-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} placeholder="What stood out? The story, the sound, the seats…" className="mt-1 w-full rounded-xl border border-line bg-white p-3 text-sm focus:border-fg/40 focus:outline-none" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="size-4 accent-brand" />Contains spoilers</label>
        <span className="text-xs text-fg/40">{body.length}/2000</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={!rating || busy} className="rounded-full bg-fg px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand disabled:opacity-40">{busy ? 'Saving…' : mine ? 'Update review' : 'Post review'}</button>
        {mine && <button onClick={remove} disabled={busy} className="text-sm text-fg/55 hover:text-brand-ink hover:underline">Delete</button>}
        {msg && <span role="status" className="text-sm text-fg/70">{msg}</span>}
      </div>
    </div>
  );
}

export function ReviewsSection({ slug, title, released }: { slug: string; title: string; released: boolean }) {
  const { client, user } = useAuth();
  const [sort, setSort] = useState<'helpful' | 'newest' | 'highest' | 'lowest'>('helpful');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ReviewsPage | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [me, setMe] = useState<{ mine: ReviewItem | null; votedIds: string[]; canVerify: boolean } | null>(null);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  const signedIn = !!user && user.role === 'customer';

  useEffect(() => { setPage(1); }, [sort, verifiedOnly, tick]);

  useEffect(() => {
    const q = new URLSearchParams({ sort, page: String(page), pageSize: '6', ...(verifiedOnly && { verified: '1' }) });
    const ctl = new AbortController();
    fetch(`${API}/v1/movies/${encodeURIComponent(slug)}/reviews?${q}`, { signal: ctl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<ReviewsPage>) : Promise.reject()))
      .then((d) => { setData(d); setItems((prev) => (page === 1 ? d.items : [...prev, ...d.items])); }, () => undefined);
    return () => ctl.abort();
  }, [slug, sort, verifiedOnly, page, tick]);

  useEffect(() => {
    if (!signedIn) { setMe(null); setVoted(new Set()); return; }
    client.request<{ mine: ReviewItem | null; votedIds: string[]; canVerify: boolean }>(`/movies/${encodeURIComponent(slug)}/reviews/me`).then((m) => { setMe(m); setVoted(new Set(m.votedIds)); }, () => undefined);
  }, [client, slug, signedIn, tick]);

  const vote = useCallback(async (id: string) => {
    if (!signedIn) return window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    const r = await client.request<{ helpfulCount: number; voted: boolean }>(`/reviews/${id}/helpful`, { method: 'POST' }).catch(() => null);
    if (!r) return;
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, helpfulCount: r.helpfulCount } : x)));
    setVoted((v) => { const n = new Set(v); r.voted ? n.add(id) : n.delete(id); return n; });
  }, [client, signedIn]);
  const report = useCallback((id: string) => { if (signedIn) void client.request(`/reviews/${id}/report`, { method: 'POST' }).catch(() => undefined); }, [client, signedIn]);

  const s = data?.summary;
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-32">
      <h2 id="reviews-title" className="display text-[clamp(2.2rem,5.5vw,5rem)]">Ratings &amp; reviews</h2>
      <span aria-hidden className="bulbs mt-2 block w-28" />

      <div className="mt-6 grid gap-8 lg:grid-cols-[320px_1fr]">
        <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            {s?.avg ? (
              <>
                <div className="flex items-end gap-3">
                  <span className="font-display text-6xl font-black leading-none">{s.avg.toFixed(1)}</span>
                  <span className="pb-1"><Stars value={s.avg} size={20} /><span className="mt-0.5 block text-xs text-fg/55">{s.count} rating{s.count === 1 ? '' : 's'}</span></span>
                </div>
                {s.verifiedCount > 0 && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800"><Check size={13} aria-hidden strokeWidth={3} /> {s.verifiedAvg?.toFixed(1)} from {s.verifiedCount} verified watchers</p>}
                <div className="mt-4"><Distribution s={s} /></div>
              </>
            ) : <p className="py-4 text-center text-fg/55">{data ? `No ratings yet. ${released ? `Be the first to rate ${title}.` : 'Ratings open when it releases.'}` : 'Loading…'}</p>}
          </div>
          {!released ? (
            <p className="rounded-2xl border border-line bg-white p-5 text-sm text-fg/60">Ratings open once {title} is in cinemas.</p>
          ) : signedIn ? (
            <Composer slug={slug} mine={me?.mine ?? null} canVerify={me?.canVerify ?? false} onSaved={() => setTick((t) => t + 1)} />
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-gold/70 bg-gold/10 p-5 text-center">
              <p className="font-display text-lg font-bold">Seen it? Tell everyone.</p>
              <Link href={`/login?next=${encodeURIComponent(`/movies/${slug}#reviews`)}`} className="mt-3 inline-block rounded-full bg-fg px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand">Sign in to rate</Link>
            </div>
          )}
        </div>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} className="size-4 accent-brand" />Verified watchers only</label>
            <label className="flex items-center gap-2 text-sm"><span className="text-fg/50">Sort</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="rounded-full border border-line bg-white px-3 py-1.5 font-medium">
                <option value="helpful">Most helpful</option><option value="newest">Newest</option><option value="highest">Highest rated</option><option value="lowest">Lowest rated</option>
              </select>
            </label>
          </div>
          {!data && <div className="space-y-3">{[0, 1, 2].map((k) => <div key={k} className="skeleton h-32" />)}</div>}
          <ul className="space-y-3" aria-live="polite">
            {items.map((r) => <ReviewCard key={r.id} r={r} voted={voted.has(r.id)} onVote={vote} onReport={report} signedIn={signedIn} />)}
          </ul>
          {data && !items.length && <p className="rounded-2xl border border-dashed border-line p-8 text-center text-fg/55">{verifiedOnly ? 'No verified reviews yet.' : 'No reviews yet.'}</p>}
          {data && items.length < data.total && <div className="mt-5 text-center"><button onClick={() => setPage((p) => p + 1)} className="rounded-full border border-fg/25 px-6 py-2.5 text-sm font-semibold transition hover:bg-fg hover:text-white">Show more reviews</button></div>}
        </div>
      </div>
    </section>
  );
}
