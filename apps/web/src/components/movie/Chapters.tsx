'use client';

import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import { useEffect, useState } from 'react';
import { ArrowRight } from '@/components/Icon';

export interface Chapter { id: string; label: string }

/** Which section is under the reading line (a third of the way down the screen). */
function useActive(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: '-33% 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

/**
 * A slim reel bar that docks under the header once the hero is gone: the film's chapters, a sliding marker on
 * the one you are reading, and a hairline in the film's colour that fills as you scroll the page.
 */
export function ChapterNav({ chapters, title }: { chapters: Chapter[]; title: string }) {
  const active = useActive(chapters.map((c) => c.id));
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 26 });
  return (
    <nav aria-label="On this page" className="sticky top-16 z-30 border-y border-white/10 bg-night/80 text-white backdrop-blur-xl">
      <div className="mx-auto flex h-12 max-w-[1600px] items-center gap-6 px-5 sm:px-8 lg:px-12">
        <span className="hidden max-w-[16rem] truncate text-sm font-bold uppercase tracking-tight lg:block">{title}</span>
        <ul className="no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto lg:justify-center">
          {chapters.map((c, i) => (
            <li key={c.id} className="shrink-0">
              <a href={`#${c.id}`} aria-current={active === c.id ? 'true' : undefined} className={`relative flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${active === c.id ? 'text-night' : 'text-white/65 hover:text-white'}`}>
                {active === c.id && <motion.span layoutId="chapter-pill" className="keep-white absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                <span className="relative tabular-nums opacity-50">{String(i + 1).padStart(2, '0')}</span>
                <span className="relative">{c.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <motion.span aria-hidden className="absolute inset-x-0 -bottom-px h-px origin-left bg-[color:var(--amb)]" style={{ scaleX: progress }} />
    </nav>
  );
}

/**
 * A floating booking pill. It rises once the hero has scrolled away and sinks again while the showtimes are on
 * screen (where it would be redundant), so the way to book is never more than one tap away.
 */
export function BookDock({ title, fromPaise }: { title: string; fromPaise?: string }) {
  const [heroGone, setHeroGone] = useState(false);
  const [atShows, setAtShows] = useState(false);
  useEffect(() => {
    const onScroll = () => setHeroGone(window.scrollY > window.innerHeight * 0.75);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const el = document.getElementById('showtimes');
    const io = el ? new IntersectionObserver(([e]) => setAtShows(!!e?.isIntersecting), { rootMargin: '-10% 0px -10% 0px' }) : null;
    if (el) io?.observe(el);
    return () => { window.removeEventListener('scroll', onScroll); io?.disconnect(); };
  }, []);
  const show = heroGone && !atShows;
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="dock"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          className="fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-6"
        >
          <a href="#showtimes" className="group flex items-center gap-4 rounded-full border border-white/15 bg-night/85 py-2 pl-5 pr-2 text-white shadow-[0_20px_60px_-15px_rgba(0,0,0,0.8)] backdrop-blur-xl" data-cursor="Book">
            <span className="size-2 animate-pulse rounded-full bg-[color:var(--amb)]" aria-hidden />
            <span className="min-w-0">
              <span className="block max-w-[11rem] truncate text-sm font-bold sm:max-w-xs">{title}</span>
              {fromPaise && <span className="block text-[11px] text-white/55">Tickets from {fromPaise}</span>}
            </span>
            <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-night transition group-hover:bg-[color:var(--amb)]">Book<ArrowRight size={14} aria-hidden className="transition group-hover:translate-x-0.5" /></span>
          </a>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
