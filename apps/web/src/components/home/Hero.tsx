'use client';

import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { MovieSummary } from '@cinekart/contracts';
import { ArrowRight, Star } from '@/components/Icon';
import { Backdrop } from '../Poster';
import { Magnetic } from './Shell';

const EASE = [0.77, 0, 0.18, 1] as const;
const hours = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
const pad = (n: number) => String(n).padStart(2, '0');

/** True only for the server render and its hydration: the first hero animates with CSS, so it never waits for JS. */
let introDone = false;
export function useCssIntro(force = false) {
  const [intro] = useState(() => force || !introDone);
  useEffect(() => { introDone = true; }, []);
  return intro;
}

/**
 * Each letter rises out of its own mask, staggered; on exit they leave upward together. The first render uses a
 * CSS animation (visible as soon as the HTML lands); later titles use motion so they can also animate out.
 */
export function Kinetic({ text, css = false }: { text: string; css?: boolean }) {
  const intro = useCssIntro(css);
  const words = text.split(' ');
  let n = 0;
  return (
    <span aria-label={text} className="block">
      {words.map((w, wi) => (
        <span key={wi}>
          <span aria-hidden className="inline-block overflow-hidden pb-[0.08em] align-top">
            {[...w].map((c, ci) => {
              const delay = 0.25 + n++ * 0.028;
              return (
                <motion.span
                  key={ci}
                  className={`inline-block ${intro ? 'kin-intro' : ''}`}
                  style={intro ? { animationDelay: `${delay}s` } : undefined}
                  initial={intro ? false : { y: '112%' }}
                  animate={{ y: 0, transition: { duration: 0.85, ease: EASE, delay } }}
                  exit={{ y: '-112%', transition: { duration: 0.45, ease: EASE } }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 && ' '}
        </span>
      ))}
    </span>
  );
}

/** Corner-bracket link: the fox-lot style secondary button. */
export function BracketLink({ href, children, className = '' }: { href: string; children: React.ReactNode; className?: string }) {
  return <Link href={href} className={`bracket mono inline-flex items-center gap-2 px-5 py-3 text-xs uppercase tracking-[0.12em] ${className}`}>{children}</Link>;
}

/** Framed full-bleed hero: clip-path wipes between films, kinetic title, hairline progress. */
export function Hero({ movies, city, cityName }: { movies: MovieSummary[]; city: string; cityName: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion();
  const intro = useCssIntro();
  const frame = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: frame, offset: ['start start', 'end start'] });
  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', '14%']);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const n = movies.length;
  const m = movies[i];
  if (!m) return null;

  return (
    <section
      ref={frame}
      aria-roledescription="carousel"
      aria-label="Featured films"
      className="relative -mt-16 h-[100svh] min-h-[640px] p-2 sm:p-3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative h-full overflow-hidden rounded-[22px] bg-night sm:rounded-[30px]">
        {/* Backdrops wipe in from the top; the old one stays underneath until covered. */}
        <motion.div style={{ y: bgY }} className="absolute inset-x-0 -inset-y-[8%]">
          <AnimatePresence initial={false}>
            <motion.div
              key={m.id}
              className="absolute inset-0"
              initial={{ clipPath: 'inset(0 0 100% 0)' }}
              animate={{ clipPath: 'inset(0 0 0% 0)', transition: { duration: 1.1, ease: EASE } }}
              exit={{ opacity: 1, transition: { duration: 1.2 } }}
            >
              <motion.div className="h-full w-full" initial={{ scale: 1.28 }} animate={{ scale: 1.04, transition: { duration: 2.2, ease: [0.16, 1, 0.3, 1] } }}>
                <Backdrop title={m.title} url={m.backdropUrl} className="h-full w-full" />
              </motion.div>
            </motion.div>
          </AnimatePresence>
        </motion.div>
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-night via-night/30 to-night/55" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-night/70 via-transparent to-transparent" />

        <motion.div style={{ opacity: fade }} className="relative z-10 flex h-full flex-col justify-between px-5 pb-6 pt-24 sm:px-9 sm:pb-8 lg:px-12">
          <div className="mono flex items-start justify-between gap-6 text-[11px] uppercase tracking-[0.12em] text-white/80">
            <p>[ {pad(i + 1)} / {pad(n)} ]&nbsp;&nbsp;Now showing, {cityName}</p>
            {m.avgRating && <p className="hidden items-center gap-1.5 sm:flex"><Star size={12} fill="currentColor" aria-hidden className="text-gold" />{m.avgRating.toFixed(1)} from {m.ratingCount} ratings</p>}
          </div>

          <div>
            <AnimatePresence mode="wait" initial>
              <motion.div key={m.id} aria-live="polite" exit={{ opacity: 1 }}>
                <h1 className="display text-[clamp(4.1rem,12.5vw,12rem)]">
                  <Link href={`/movies/${m.slug}?city=${city}`} data-cursor="Book" className="block">
                    <Kinetic text={m.title} />
                  </Link>
                </h1>
                <motion.p
                  initial={intro ? false : { opacity: 0, y: 14 }}
                  style={intro ? { animationDelay: '0.85s' } : undefined}
                  animate={{ opacity: 1, y: 0, transition: { delay: 0.85, duration: 0.6 } }}
                  exit={{ opacity: 0, transition: { duration: 0.2 } }}
                  className={`mono mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] uppercase tracking-[0.12em] text-white/80 ${intro ? 'intro-fade' : ''}`}
                >
                  <span className="border border-white/50 px-1.5 py-0.5">{m.certificate}</span>
                  <span>{hours(m.runtimeMin)}</span>
                  <span>{m.genres.join(' / ')}</span>
                  <span>{m.languages.join(', ')}</span>
                </motion.p>
              </motion.div>
            </AnimatePresence>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Magnetic>
                <Link href={`/movies/${m.slug}?city=${city}`} className="group inline-flex items-center gap-2.5 rounded-full bg-brand px-7 py-3.5 text-sm font-bold uppercase tracking-wide text-white transition hover:bg-white hover:text-night">
                  Book tickets <ArrowRight size={17} aria-hidden className="transition group-hover:translate-x-1" />
                </Link>
              </Magnetic>
              <BracketLink href={`/movies/${m.slug}?city=${city}#about`} className="text-white">Details</BracketLink>
            </div>
          </div>

          <div className="grid items-end gap-6 border-t border-white/25 pt-5 md:grid-cols-[1fr_1.4fr_1fr]">
            <p className="hidden max-w-xs text-sm leading-relaxed text-white/75 md:block">{m.tagline}</p>
            <div role="tablist" aria-label="Choose a featured film" className="flex gap-2">
              {movies.map((f, k) => (
                <button key={f.id} role="tab" aria-selected={k === i} aria-label={f.title} onClick={() => setI(k)} className="group flex-1 text-left">
                  <span className={`mono block text-[10px] tracking-[0.12em] transition ${k === i ? 'text-white' : 'text-white/45 group-hover:text-white/80'}`}>{pad(k + 1)}</span>
                  <span className="mt-1.5 block h-px overflow-hidden bg-white/30">
                    <span
                      key={k === i ? `a${i}` : `b${k}`}
                      onAnimationEnd={() => k === i && n > 1 && setI((x) => (x + 1) % n)}
                      className={`keep-white block h-full bg-white ${k === i && !reduce ? 'animate-[grow_7s_linear_forwards]' : ''}`}
                      style={{ width: k < i || (k === i && reduce) ? '100%' : k === i ? undefined : '0%', animationPlayState: paused ? 'paused' : 'running' }}
                    />
                  </span>
                </button>
              ))}
            </div>
            <p className="mono hidden items-center justify-end gap-3 text-[11px] uppercase tracking-[0.12em] text-white/70 md:flex">
              Scroll <span aria-hidden className="relative block h-8 w-px overflow-hidden bg-white/30"><span className="absolute inset-x-0 top-0 h-3 keep-white animate-[drop_1.6s_ease-in-out_infinite] bg-white" /></span>
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
