'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { SeatType } from '@cinekart/seat-geometry';
import { formatPaise } from '@/lib/api';
import { TIER_LABEL, tierColor } from './parts';

const WORDS = ['', 'Just me', 'Date night', 'Three of us', 'Family of four', 'Five friends', 'Six together', 'Big group', 'Big group', 'Big group', 'The whole gang'];

/** A little cinema seat drawn in SVG; lit seats rise and glow in the tier colour. */
function SeatGlyph({ on, i }: { on: boolean; i: number }) {
  return (
    <motion.svg viewBox="0 0 40 40" className="h-8 w-8 sm:h-10 sm:w-10" initial={false}
      animate={{ y: on ? -4 : 0, opacity: on ? 1 : 0.28, scale: on ? 1 : 0.9 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22, delay: i * 0.025 }}>
      <rect x="9" y="6" width="22" height="18" rx="5" fill={on ? '#ff6a4d' : '#ffffff'} />
      <rect x="6" y="20" width="28" height="9" rx="4" fill={on ? '#e2503a' : '#ffffff'} opacity={on ? 1 : 0.8} />
      <rect x="4" y="16" width="5" height="16" rx="2.5" fill={on ? '#b83a27' : '#ffffff'} opacity={0.9} />
      <rect x="31" y="16" width="5" height="16" rx="2.5" fill={on ? '#b83a27' : '#ffffff'} opacity={0.9} />
      <rect x="12" y="31" width="3" height="5" rx="1" fill="#ffffff" opacity={0.5} />
      <rect x="25" y="31" width="3" height="5" rx="1" fill="#ffffff" opacity={0.5} />
    </motion.svg>
  );
}

/**
 * Asked before anything else, the way people book at a counter: "how many?". The answer makes every click in the
 * hall pick that many seats together. Number keys 1–9 (0 = 10) and Enter work too.
 */
export function TicketCount({ value, max = 10, tiers, prices, onDone, onClose }: {
  value: number | null;
  max?: number;
  tiers: SeatType[];
  prices: Partial<Record<SeatType, number>>;
  onDone: (n: number) => void;
  onClose?: () => void;
}) {
  const [n, setN] = useState(value ?? 2);
  /** The customer needs more than one booking allows: explain, and offer the two real ways forward. */
  const [big, setBig] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) { const v = e.key === '0' ? 10 : Number(e.key); if (v <= max) { setN(v); setBig(false); } }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setN((v) => Math.min(max, v + 1));
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setN((v) => Math.max(1, v - 1));
      else if (e.key === 'Enter') { e.preventDefault(); onDone(big ? max : n); }
      else if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [n, max, big, onDone, onClose]);

  return (
    <motion.div className="absolute inset-0 z-40 grid place-items-center bg-night/70 p-3 backdrop-blur-sm sm:p-4 lg:right-[370px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="count-title"
        className="max-h-full w-full max-w-lg overflow-y-auto overscroll-contain rounded-[28px] border border-white/10 bg-[#120d0a]/95 p-6 text-white shadow-[0_40px_120px_-20px_rgba(0,0,0,0.9)] sm:p-8"
        initial={{ y: 30, scale: 0.96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
        <p className="mono text-[10px] uppercase tracking-[0.18em] text-white/50">[ Step 1 · Tickets ]</p>
        <h2 id="count-title" className="display mt-2 text-[clamp(2rem,6vh,3rem)]">How many seats?</h2>

        <div className="mt-6 flex h-14 items-end justify-center gap-0.5 sm:gap-1" aria-hidden>
          {Array.from({ length: max }, (_, i) => <SeatGlyph key={i} on={big || i < n} i={i} />)}
        </div>
        <p className="mt-2 h-5 text-center text-sm text-white/60" aria-live="polite">{big ? 'A big group' : (WORDS[n] ?? `${n} people`)}</p>

        <div className="mt-5 grid grid-cols-6 gap-2" role="radiogroup" aria-label="Number of tickets">
          {Array.from({ length: max }, (_, i) => i + 1).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={!big && n === v} onClick={() => { setN(v); setBig(false); }}
              className={`relative h-12 rounded-2xl text-lg font-extrabold tabular-nums transition active:scale-95 ${!big && n === v ? 'text-night' : 'border border-white/12 text-white/80 hover:border-white/40 hover:text-white'}`}>
              {!big && n === v && <motion.span layoutId="count-pick" className="absolute inset-0 rounded-2xl bg-white" transition={{ type: 'spring', stiffness: 480, damping: 34 }} />}
              <span className="relative">{v}</span>
            </button>
          ))}
          <button type="button" role="radio" aria-checked={big} onClick={() => setBig(true)}
            className={`relative h-12 rounded-2xl text-base font-extrabold transition active:scale-95 ${big ? 'text-night' : 'border border-dashed border-white/25 text-white/80 hover:border-white/50 hover:text-white'}`}>
            {big && <motion.span layoutId="count-pick" className="absolute inset-0 rounded-2xl bg-white" transition={{ type: 'spring', stiffness: 480, damping: 34 }} />}
            <span className="relative">{max}+</span>
          </button>
        </div>

        {big && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden">
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-relaxed text-white/75">
              <p className="font-bold text-white">Booking for more than {max}?</p>
              <p className="mt-1">One booking holds up to {max} seats, so seats stay fair for everyone. Book {max} now, then make a second booking straight after: pick seats right next to your first block in the hall.</p>
              <p className="mt-2">For 30 or more, or a whole screen for an event, ask the cinema about a <Link href="/help#groups" className="font-semibold text-white underline underline-offset-2">group or private screening</Link>.</p>
            </div>
          </motion.div>
        )}

        <ul className="mt-6 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/10 pt-4 text-xs text-white/60">
          {tiers.map((t) => <li key={t} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: tierColor(t) }} />{TIER_LABEL[t]} <b className="font-semibold text-white">{formatPaise(prices[t] ?? 0)}</b></li>)}
        </ul>

        <div className="sticky -bottom-6 -mx-6 mt-6 flex items-center gap-3 bg-gradient-to-t from-[#120d0a] from-70% to-transparent px-6 pb-6 pt-4 sm:-bottom-8 sm:-mx-8 sm:px-8 sm:pb-8">
          {onClose && <button type="button" onClick={onClose} className="rounded-full px-5 py-3 text-sm font-semibold text-white/60 transition hover:text-white">Cancel</button>}
          <button type="button" autoFocus onClick={() => onDone(big ? max : n)} className="flex-1 rounded-full bg-brand py-3.5 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_12px_30px_-10px_rgba(226,80,58,0.9)] transition hover:bg-white hover:text-night">
            {big ? `Book ${max} now` : `Pick ${n === 1 ? 'my seat' : `${n} seats`}`}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
