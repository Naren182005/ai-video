'use client';

import { LiveIcon, Popcorn, ChevronDown } from '@/components/Icon';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@cinekart/auth-client';
import type { CheckoutQuote, DemoReceipt, FnbItem, Offer } from '@cinekart/contracts';
import { formatPaise } from '@/lib/api';
import { PrintedTicket } from './PrintedTicket';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function DemoCheckout({ showId, seatKeys, total, available, title }: {
  showId: string; seatKeys: string[]; total: number; available: boolean; title?: string;
}) {
  const { client, status } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<(DemoReceipt & { seats: string[] }) | null>(null);
  const [fnb, setFnb] = useState<FnbItem[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [snacks, setSnacks] = useState(false);
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState('');
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);

  useEffect(() => {
    fetch(`${API}/v1/shows/${showId}/extras`).then((r) => (r.ok ? r.json() : { fnb: [] })).then((d) => setFnb(d.fnb), () => {});
    fetch(`${API}/v1/offers`).then((r) => (r.ok ? r.json() : [])).then(setOffers, () => {});
  }, [showId]);

  const keys = useMemo(() => [...seatKeys].sort(), [seatKeys]);
  const lines = useMemo(() => Object.entries(qty).filter(([, n]) => n > 0).map(([itemId, n]) => ({ itemId, qty: n })), [qty]);
  const fnbLocal = lines.reduce((s, l) => s + (fnb.find((f) => f.id === l.itemId)?.pricePaise ?? 0) * l.qty, 0);
  const linesKey = JSON.stringify(lines);

  // Server-side quote: the total we show is the total we charge.
  useEffect(() => {
    if (status !== 'authenticated' || !keys.length) { setQuote(null); return; }
    let live = true;
    const t = setTimeout(() => {
      client.request<CheckoutQuote>(`/shows/${showId}/quote`, { method: 'POST', body: JSON.stringify({ seatKeys: keys, fnb: lines, couponCode: applied || undefined }) })
        .then((q) => live && setQuote(q), () => live && setQuote(null));
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [client, status, showId, keys, linesKey, applied]); // eslint-disable-line react-hooks/exhaustive-deps

  const payable = quote ? quote.totalPaise : total + fnbLocal;
  const set = (id: string, d: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(10, (q[id] ?? 0) + d)) }));
  const apply = (c: string) => { setCode(c); setApplied(c.trim().toUpperCase()); };

  async function pay() {
    if (status === 'anonymous') {
      const query = new URLSearchParams();
      keys.forEach((key) => query.append('seat', key));
      router.push('/login?next=' + encodeURIComponent('/shows/' + showId + '?' + query));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const attempt = JSON.stringify(['demo-payment', showId, keys, payable, linesKey, applied]);
      const requestId = sessionStorage.getItem(attempt) ?? crypto.randomUUID();
      sessionStorage.setItem(attempt, requestId);
      const result = await client.request<DemoReceipt>('/shows/' + showId + '/demo-payment', {
        method: 'POST', body: JSON.stringify({ seatKeys: keys, fnb: lines, couponCode: applied || undefined, requestId, expectedTotalPaise: payable }),
      });
      setReceipt({ ...result, seats: keys });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm the payment.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (receipt) return <PrintedTicket title={title} code={receipt.code} seats={receipt.seats} totalPaise={receipt.totalPaise} />;

  return (
    <div className="space-y-3">
      {fnb.length > 0 && keys.length > 0 && (
        <div className="rounded-2xl border border-line">
          <button type="button" aria-expanded={snacks} onClick={() => setSnacks((s) => !s)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold">
            <span className="inline-flex items-center gap-2"><LiveIcon icon={Popcorn} size={17} />Add snacks{fnbLocal > 0 && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs text-white">{formatPaise(fnbLocal)}</span>}</span>
            <ChevronDown size={16} aria-hidden className={`transition ${snacks ? 'rotate-180' : ''}`} />
          </button>
          {snacks && (
            <ul className="max-h-56 divide-y divide-line overflow-y-auto border-t border-line">
              {fnb.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span className="min-w-0"><span className={`mr-1.5 inline-block size-2.5 rounded-sm border ${f.isVeg ? 'border-emerald-600 bg-emerald-500' : 'border-red-700 bg-red-600'}`} aria-label={f.isVeg ? 'Veg' : 'Non-veg'} />{f.name}<span className="block text-xs text-fg/50">{formatPaise(f.pricePaise)}</span></span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <button aria-label={`Remove one ${f.name}`} disabled={!((qty[f.id] ?? 0) > 0)} onClick={() => set(f.id, -1)} className="grid size-7 place-items-center rounded-full border border-line disabled:opacity-30">−</button>
                    <span className="w-4 text-center tabular-nums">{qty[f.id] ?? 0}</span>
                    <button aria-label={`Add one ${f.name}`} onClick={() => set(f.id, 1)} className="grid size-7 place-items-center rounded-full border border-line hover:border-fg/50">+</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {keys.length > 0 && (
        <div>
          <form onSubmit={(e) => { e.preventDefault(); apply(code); }} className="flex gap-2">
            <label className="sr-only" htmlFor="coupon">Coupon code</label>
            <input id="coupon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Coupon code" disabled={status !== 'authenticated'} className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm tracking-wider disabled:opacity-50" />
            <button disabled={!code.trim() || status !== 'authenticated'} className="rounded-xl bg-fg px-4 text-sm font-semibold text-white disabled:opacity-40">Apply</button>
          </form>
          {status !== 'authenticated' && <p className="mt-1 text-xs text-fg/50">Sign in to use a coupon.</p>}
          {quote?.coupon && <p role="status" className={`mt-1.5 text-xs font-medium ${quote.coupon.ok ? 'text-emerald-700' : 'text-red-700'}`}>{quote.coupon.message}</p>}
          {!applied && offers.length > 0 && status === 'authenticated' && (
            <div className="mt-2 flex flex-wrap gap-1.5">{offers.slice(0, 3).map((o) => <button key={o.code} type="button" onClick={() => apply(o.code)} title={o.description ?? ''} className="rounded-full border border-dashed border-fg/30 px-2.5 py-0.5 font-mono text-[11px] font-bold hover:border-brand hover:text-brand-ink">{o.code}</button>)}</div>
          )}
        </div>
      )}

      {keys.length > 0 && (
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-fg/60">Tickets</dt><dd>{formatPaise(quote?.ticketPaise ?? total)}</dd></div>
          {(quote?.fnbPaise ?? fnbLocal) > 0 && <div className="flex justify-between"><dt className="text-fg/60">Snacks</dt><dd>{formatPaise(quote?.fnbPaise ?? fnbLocal)}</dd></div>}
          {(quote?.discountPaise ?? 0) > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon</dt><dd>−{formatPaise(quote!.discountPaise)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-1.5 text-lg font-bold"><dt>Total</dt><dd>{formatPaise(payable)}</dd></div>
        </dl>
      )}

      <p className="text-xs text-fg/55">Demo checkout: payment is simulated and nothing is charged.</p>
      <button disabled={busy || !seatKeys.length || !available || status === 'loading' || (!!applied && quote?.coupon?.ok === false)} onClick={pay}
        className="w-full rounded-full bg-brand py-3.5 font-bold text-white shadow-[0_10px_24px_-10px_rgba(226,80,58,0.9)] transition hover:bg-brand-ink disabled:opacity-40 disabled:shadow-none">
        {busy ? 'Confirming…' : !seatKeys.length ? 'Select seats to continue' : status === 'anonymous' ? 'Sign in to book' : `Pay ${formatPaise(payable)}`}
      </button>
      {error && <p role="alert" className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
