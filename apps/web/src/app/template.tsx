'use client';

import { motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';

/** True until the first page has hydrated: a hard load must never sit behind a black gate waiting for JS. */
let firstPaint = true;

const EASE = [0.77, 0, 0.18, 1] as const;

/**
 * Every navigation opens like a projector shutter: two black gates part from the middle of the screen while a
 * thin beam of light flares across the seam, then the page settles in. Under 0.8s, never blocks input, and
 * skipped entirely for visitors who prefer reduced motion.
 */
export default function Template({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [play] = useState(() => !firstPaint);
  useEffect(() => { firstPaint = false; }, []);
  if (reduce || !play) return <>{children}</>;
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[95]">
        <motion.div className="absolute inset-x-0 top-0 h-1/2 origin-top bg-[#050403]" initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.12 }} />
        <motion.div className="absolute inset-x-0 bottom-0 h-1/2 origin-bottom bg-[#050403]" initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.12 }} />
        <motion.div
          className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-white to-transparent"
          style={{ boxShadow: '0 0 24px 4px rgba(255,236,200,0.55)' }}
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: [0, 1, 1], opacity: [1, 1, 0] }}
          transition={{ duration: 0.55, times: [0, 0.45, 1], ease: 'easeOut' }}
        />
      </div>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.22 }}>
        {children}
      </motion.div>
    </>
  );
}
