import Link from 'next/link';
import { ThemeToggle } from './Theme';

/** Where the partner portal lives; set per environment. */
const PARTNER = process.env.NEXT_PUBLIC_PARTNER_URL ?? 'http://localhost:3001';

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-night pb-28 pt-14 text-white/70 md:pb-14">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div>
          <p className="font-display text-3xl font-black text-white">Cine<span className="text-brand">Kart</span></p>
          <span aria-hidden className="bulbs mt-2 block w-40" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed">Sit in the seat before you book it. Walk through the hall in 3D, watch the trailer from your row, then pay in a few taps.</p>
        </div>
        {[
          { h: 'Explore', l: [['Now showing', '/movies'], ['Coming soon', '/movies?status=coming_soon'], ['Cinemas', '/cinemas'], ['Offers', '/offers'], ['Try the 3D hall', '/demo']] },
          { h: 'You', l: [['Your tickets', '/account'], ['Your list', '/account?tab=watchlist'], ['Account & profile', '/account?tab=profile']] },
          { h: 'Help', l: [['Help & FAQ', '/help'], ['Terms of use', '/terms'], ['Privacy policy', '/privacy']] },
          { h: 'For cinemas', l: [['Partner portal', `${PARTNER}/login`], ['List your theatre', `${PARTNER}/register`]] },
        ].map((c) => (
          <nav key={c.h} aria-label={c.h}>
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-white/40">{c.h}</h2>
            <ul className="mt-3 space-y-2 text-sm">{c.l.map(([t, href]) => <li key={t}><Link href={href!} className="transition hover:text-gold">{t}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto mt-12 flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
        <p className="text-xs text-white/35">© {new Date().getFullYear()} CineKart. Prices include taxes at checkout.</p>
        <span className="flex items-center gap-2 text-xs text-white/50">Theme<ThemeToggle className="border border-white/15 text-white hover:!bg-white/10" /></span>
      </div>
    </footer>
  );
}
