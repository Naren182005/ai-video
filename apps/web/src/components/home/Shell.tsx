'use client';

import Lenis from 'lenis';
import { MotionConfig, motion, useMotionValue, useSpring } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** Inertial smooth scrolling for the home page. Skipped for visitors who prefer reduced motion. */
function useSmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 });
    let raf = 0;
    const tick = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    document.documentElement.classList.add('lenis');
    return () => { cancelAnimationFrame(raf); lenis.destroy(); document.documentElement.classList.remove('lenis'); };
  }, []);
}

/** A soft follower that swells into a labelled bubble over anything marked data-cursor="Label". Mouse only. */
function Cursor() {
  const [label, setLabel] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 520, damping: 42, mass: 0.35 });
  const sy = useSpring(y, { stiffness: 520, damping: 42, mass: 0.35 });
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    setOn(true);
    const move = (e: PointerEvent) => { x.set(e.clientX); y.set(e.clientY); };
    const over = (e: PointerEvent) => setLabel((e.target as Element | null)?.closest?.('[data-cursor]')?.getAttribute('data-cursor') ?? null);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerover', over, { passive: true });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerover', over); };
  }, [x, y]);
  if (!on) return null;
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[90] grid place-items-center rounded-full"
      style={{ x: sx, y: sy, translateX: '-50%', translateY: '-50%', mixBlendMode: label ? 'normal' : 'difference' }}
      animate={{ width: label ? 92 : 14, height: label ? 92 : 14, backgroundColor: label ? '#e2503a' : '#ffffff' }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
    >
      {label && <span className="mono text-[11px] font-medium text-white">{label}</span>}
    </motion.div>
  );
}

export function HomeShell({ children }: { children: ReactNode }) {
  useSmoothScroll();
  return (
    <MotionConfig reducedMotion="user">
      <Cursor />
      {children}
    </MotionConfig>
  );
}

/** Pulls its child toward the pointer, like a button with its own gravity. */
export function Magnetic({ children, strength = 0.3, className = '' }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 220, damping: 14, mass: 0.3 });
  const y = useSpring(my, { stiffness: 220, damping: 14, mass: 0.3 });
  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      className={`inline-block ${className}`}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set((e.clientX - (r.left + r.width / 2)) * strength);
        my.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => { mx.set(0); my.set(0); }}
    >
      {children}
    </motion.div>
  );
}
