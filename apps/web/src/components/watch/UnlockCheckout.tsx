'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

interface UnlockCheckoutProps {
  episodeId: string;
  priceBdt: number;
  paymentMode: 'simulated' | 'bkash_manual';
  platformBkashNumber: string;
  hasPendingPayment?: boolean;
}

export function UnlockCheckout({
  episodeId,
  priceBdt,
  paymentMode,
  platformBkashNumber,
  hasPendingPayment = false,
}: UnlockCheckoutProps) {
  const router = useRouter();
  const [trxId, setTrxId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(hasPendingPayment);

  const handleSimulatedPay = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId }),
      });
      const json = (await res.json()) as { error?: string; unlocked?: boolean };
      if (!res.ok) throw new Error(json.error ?? 'Payment failed.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBkashSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId, trxId }),
      });
      const json = (await res.json()) as { error?: string; status?: string };
      if (!res.ok) throw new Error(json.error ?? 'Submission failed.');
      setPending(true);
      setTrxId('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="mt-5 w-full max-w-sm space-y-3">
        <p className="rounded-xl border border-brand/40 bg-brand/15 px-3 py-2 text-xs text-brand">
          {error}
        </p>
        <button
          type="button"
          onClick={() => setError(null)}
          className="text-xs text-white/70 underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (paymentMode === 'simulated') {
    return (
      <button
        type="button"
        onClick={handleSimulatedPay}
        disabled={busy}
        className="mt-6 rounded-full bg-gold px-7 py-3 text-sm font-bold text-night transition hover:bg-gold/90 disabled:opacity-50"
      >
        {busy ? 'Unlocking...' : `Pay ৳${priceBdt} (Instant Demo)`}
      </button>
    );
  }

  if (pending) {
    return (
      <div className="mt-5 max-w-sm rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
        Your bKash TrxID is <span className="font-semibold">pending admin verification</span>. Once verified, refresh this page to watch!
      </div>
    );
  }

  return (
    <form onSubmit={handleBkashSubmit} className="mt-5 w-full max-w-sm space-y-3 text-left">
      <div className="rounded-2xl border border-white/15 bg-white/5 p-3.5 text-xs text-white/80">
        <p>
          Send <span className="font-bold text-gold">৳{priceBdt}</span> via bKash Send Money to:
        </p>
        <p className="mt-1 font-mono text-base font-bold text-white">{platformBkashNumber}</p>
      </div>
      <input
        type="text"
        required
        value={trxId}
        onChange={(e) => setTrxId(e.target.value)}
        placeholder="Enter bKash TrxID (e.g. 9A7B6C5D)"
        className="w-full rounded-xl border border-white/20 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-gold focus:outline-none"
      />
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand/90 disabled:opacity-50"
      >
        {busy ? 'Submitting...' : 'Submit bKash TrxID'}
      </button>
    </form>
  );
}
