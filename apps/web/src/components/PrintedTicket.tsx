'use client';

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatPaise } from '@/lib/api';
import { TicketQR } from './Ticket';

const EASE = [0.77, 0, 0.18, 1] as const;

/**
 * The booking confirmation as a physical object. The ticket feeds out of a slot line by line like a box-office
 * printer, then sits in your hand: it leans toward the pointer and a holographic foil slides across it.
 */
type Props = { title?: string; code: string; seats: string[]; totalPaise: number };

/** Rendered into <body>: the booking panel it is triggered from is transformed, which would trap a fixed overlay. */
export function PrintedTicket(props: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<TicketOverlay {...props} />, document.body) : null;
}

function TicketOverlay({ title, code, seats, totalPaise }: Props) {
  const reduce = useReducedMotion();
  const card = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLAnchorElement>(null);
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rx = useSpring(useTransform(py, [0, 1], [12, -12]), { stiffness: 150, damping: 16 });
  const ry = useSpring(useTransform(px, [0, 1], [-16, 16]), { stiffness: 150, damping: 16 });

  useEffect(() => {
    const t = setTimeout(() => done.current?.focus({ preventScroll: true }), reduce ? 0 : 2200);
    return () => clearTimeout(t);
  }, [reduce]);

  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    px.set(x);
    py.set(y);
    card.current?.style.setProperty('--fx', `${x * 100}%`);
    card.current?.style.setProperty('--fy', `${y * 100}%`);
  };

  // Printer judder: short feeds with tiny pauses between them.
  const feed = reduce ? { y: '0%' } : { y: ['-100%', '-78%', '-78%', '-52%', '-52%', '-24%', '-24%', '0%'] };

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[#050403]/85 p-4 backdrop-blur-md">
      <div role="dialog" aria-modal="true" aria-label="Booking confirmed" className="flex w-full max-w-[340px] flex-col items-center">
        <motion.p className="mb-5 text-center text-sm text-white/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
          <span className="block text-3xl font-extrabold uppercase tracking-tight text-white">You’re in.</span>
          Your ticket is printing.
        </motion.p>

        {/* Printer slot */}
        <div aria-hidden className="relative z-10 h-4 w-[calc(100%+28px)] rounded-full bg-gradient-to-b from-[#2a2420] to-[#0c0a09] shadow-[0_8px_18px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)]">
          <span className="absolute inset-x-5 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-black" />
        </div>

        <div className="-mt-2 w-full overflow-hidden pt-2" style={{ perspective: 1000 }}>
          <motion.div initial={{ y: '-100%' }} animate={feed} transition={{ duration: 1.9, times: [0, 0.18, 0.28, 0.46, 0.56, 0.74, 0.84, 1], ease: 'easeOut' }}>
            <motion.div
              ref={card}
              onPointerMove={reduce ? undefined : move}
              onPointerLeave={() => { px.set(0.5); py.set(0.5); }}
              style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
              className="relative overflow-hidden rounded-2xl bg-[#fbf7ef] text-night shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9)]"
            >
              <div className="relative p-6 pb-5">
                <div className="flex items-start justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-night/50">
                  <span>CineKart · Admit {seats.length}</span>
                  <span className="tabular-nums">No. {code.slice(-6)}</span>
                </div>
                <p className="mt-5 text-[2.6rem] font-extrabold uppercase leading-[0.85] tracking-[-0.04em]">{title ?? 'Your show'}</p>
                <dl className="mt-6 grid grid-cols-2 gap-4 text-sm">
                  <div><dt className="text-[10px] uppercase tracking-[0.14em] text-night/45">Seats</dt><dd className="mt-0.5 font-bold">{seats.join(', ')}</dd></div>
                  <div className="text-right"><dt className="text-[10px] uppercase tracking-[0.14em] text-night/45">Paid</dt><dd className="mt-0.5 font-bold tabular-nums">{formatPaise(totalPaise)}</dd></div>
                </dl>
              </div>

              {/* Tear line with notches */}
              <div aria-hidden className="relative h-6">
                <span className="absolute -left-3 top-1/2 z-10 size-6 -translate-y-1/2 rounded-full bg-[#050403]" />
                <span className="absolute -right-3 top-1/2 z-10 size-6 -translate-y-1/2 rounded-full bg-[#050403]" />
                <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-night/20" />
              </div>

              <div className="flex items-center gap-4 p-6 pt-4">
                <TicketQR code={code} size={92} />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-night/45">Booking code</p>
                  <p className="mt-1 break-all font-mono text-lg font-bold tracking-[0.14em]">{code}</p>
                  <p className="mt-1 text-xs text-night/55">Show this at the door.</p>
                </div>
              </div>

              <span aria-hidden className="foil pointer-events-none absolute inset-0" />
            </motion.div>
          </motion.div>
        </div>

        <motion.div className="mt-6 w-full space-y-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 2, duration: 0.6, ease: EASE }}>
          <Link ref={done} href="/account" className="block rounded-full bg-white py-3.5 text-center text-sm font-bold uppercase tracking-[0.08em] text-night transition hover:bg-brand hover:text-white">View my tickets</Link>
          <Link href="/movies" className="block py-2 text-center text-sm text-white/60 transition hover:text-white">Keep browsing</Link>
        </motion.div>
      </div>
    </div>
  );
}
