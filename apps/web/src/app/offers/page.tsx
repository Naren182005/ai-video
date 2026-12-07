import { ArrowRight } from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionTitle } from '@/components/Sections';
import { api, formatPaise } from '@/lib/api';

export const metadata: Metadata = { title: 'Offers', description: 'Coupons and deals on movie tickets.' };

export default async function OffersPage() {
  const offers = await api.offers().catch(() => []);
  const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <main id="main-content" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <SectionTitle kicker="Save on tickets" title="Offers & coupons" />
      {!offers.length ? <p className="rounded-3xl border border-dashed border-line bg-white/60 p-10 text-center text-fg/60">No active offers right now.</p> : (
        <ul className="grid gap-5 sm:grid-cols-2">
          {offers.map((o) => (
            <li key={o.code} className="ticket relative bg-white shadow-[0_10px_24px_-14px_rgba(43,33,24,0.5)]" style={{ borderRadius: 20 }}>
              <div className="bg-gradient-to-br from-brand to-[#f2873a] px-6 py-5 text-white">
                <p className="font-display text-4xl font-black">{o.discountType === 'percent' ? `${o.value / 100}% OFF` : `${formatPaise(o.value)} OFF`}</p>
                {o.maxDiscountPaise && <p className="text-sm text-white/85">up to {formatPaise(o.maxDiscountPaise)}</p>}
              </div>
              <div className="border-t border-dashed border-line px-6 py-4">
                <p className="text-sm text-fg/75">{o.description}</p>
                <p className="mt-1 text-xs text-fg/50">{o.minOrderPaise > 0 ? `Min. order ${formatPaise(o.minOrderPaise)} · ` : ''}Valid till {fmt(o.endsAt)}</p>
                <p className="mt-3 inline-block rounded-lg border-2 border-dashed border-fg/30 px-3 py-1 font-mono font-bold tracking-widest">{o.code}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-sm text-fg/55">Apply a code at checkout. Offers can’t be combined. <Link href="/movies" className="font-semibold text-brand-ink hover:underline">Find a film <ArrowRight size={14} aria-hidden className="inline" /></Link></p>
    </main>
  );
}
