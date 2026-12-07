'use client';

import { Star } from '@/components/Icon';

import type { PersonReviewItem } from '@cinekart/contracts';
import { useAuth } from '@cinekart/auth-client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Stars } from './fx';

const ago = (iso: string) => {
  const d = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000));
  return d < 2 ? 'today' : d < 30 ? `${d} days ago` : `${Math.round(d / 30)} mo ago`;
};

export function PersonReviews({ personId, name, items }: { personId: string; name: string; items: PersonReviewItem[] }) {
  const { client, status } = useAuth();
  const router = useRouter();
  const [mine, setMine] = useState<PersonReviewItem | null>(null);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (status !== 'authenticated') return;
    client.request<PersonReviewItem | null>(`/people/${personId}/reviews/me`).then((m) => { if (m) { setMine(m); setRating(m.rating); setBody(m.body ?? ''); } }, () => {});
  }, [client, status, personId]);

  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      const saved = await client.request<PersonReviewItem>(`/people/${personId}/review`, { method: 'PUT', body: JSON.stringify({ rating, body: body.trim() || null }) });
      setMine(saved); setMsg('Thanks! Your review is up.'); router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save your review.'); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await client.request(`/people/${personId}/review`, { method: 'DELETE' }); setMine(null); setRating(0); setBody(''); setMsg('Review removed.'); router.refresh(); } finally { setBusy(false); }
  };

  const shown = items.filter((i) => i.id !== mine?.id);
  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <div className="h-fit rounded-3xl border border-dashed border-gold bg-gold/10 p-5">
        {status === 'authenticated' ? (
          <>
            <p className="font-display text-xl font-black">{mine ? 'Your review' : `Fan of ${name.split(' ')[0]}?`}</p>
            <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)} className="text-3xl leading-none transition hover:scale-125">
                  <span className={(hover || rating) >= n ? 'text-gold' : 'text-line'}><Star size={28} fill="currentColor" aria-hidden /></span>
                </button>
              ))}
            </div>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={3} placeholder="Say something about their work (optional)" className="mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
            <div className="mt-3 flex items-center gap-3">
              <button disabled={!rating || busy} onClick={submit} className="rounded-full bg-fg px-5 py-2 text-sm font-semibold text-white hover:bg-brand disabled:opacity-40">{mine ? 'Update' : 'Post review'}</button>
              {mine && <button disabled={busy} onClick={remove} className="text-sm text-fg/55 hover:text-brand-ink">Delete</button>}
            </div>
            {msg && <p role="status" className="mt-2 text-sm text-fg/70">{msg}</p>}
          </>
        ) : (
          <>
            <p className="font-display text-xl font-black">Seen their work?</p>
            <p className="mt-1 text-sm text-fg/65">Sign in to rate {name}.</p>
            <Link href={`/login?next=${encodeURIComponent(`/people/${personId}`)}`} className="mt-3 inline-block rounded-full bg-fg px-5 py-2 text-sm font-semibold text-white hover:bg-brand">Sign in to rate</Link>
          </>
        )}
      </div>
      <ul className="space-y-3">
        {!shown.length && !mine && <li className="rounded-2xl border border-dashed border-line bg-white/60 p-8 text-center text-fg/60">No reviews yet. Be the first.</li>}
        {mine && <li className="rounded-2xl border border-gold bg-white p-4 shadow-sm"><div className="flex items-center gap-2"><b>You</b><Stars value={mine.rating} size={14} /><span className="text-xs text-fg/45">{ago(mine.createdAt)}</span></div>{mine.body && <p className="mt-1.5 text-fg/80">{mine.body}</p>}</li>}
        {shown.map((r) => (
          <li key={r.id} className="rounded-2xl border border-line bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2"><b>{r.author}</b><Stars value={r.rating} size={14} /><span className="text-xs text-fg/45">{ago(r.createdAt)}</span></div>
            {r.body && <p className="mt-1.5 text-fg/80">{r.body}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
