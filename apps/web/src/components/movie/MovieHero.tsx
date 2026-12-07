'use client';

import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { type ReactNode, useRef } from 'react';
import { ArrowDown } from '@/components/Icon';
import { Backdrop, Poster } from '@/components/Poster';
import { Kinetic } from '@/components/home/Hero';
import { Magnetic } from '@/components/home/Shell';

const EASE = [0.77, 0, 0.18, 1] as const;
const hours = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;

export interface HeroMovie {
  title: string;
  tagline: string | null;
  synopsis: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  certificate: string;
  runtimeMin: number;
  genres: string[];
  languages: string[];
  formats: string[];
  avgRating: number | null;
  ratingCount: number;
  releaseDate: string | null;
  director: string | null;
  soon: boolean;
}

/**
 * Full-height film opener. The backdrop drifts and sinks as you scroll, the title rises letter by letter, and
 * the poster floats as a physical card: it leans toward the pointer with a holographic sheen and tips back
 * into the page as you scroll away. Its colour is the film's own (var(--amb)).
 */
export function MovieHero({ movie, actions }: { movie: HeroMovie; actions: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', '22%']);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1.08, 1.2]);
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', '-18%']);
  const fade = useTransform(scrollYProgress, [0, 0.75], [1, 0]);
  const cardTip = useTransform(scrollYProgress, [0, 1], [0, 26]);
  const cardY = useTransform(scrollYProgress, [0, 1], ['0%', '-30%']);

  // Pointer tilt for the poster card.
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rx = useSpring(useTransform(py, [0, 1], [10, -10]), { stiffness: 160, damping: 18 });
  const ry = useSpring(useTransform(px, [0, 1], [-14, 14]), { stiffness: 160, damping: 18 });
  const rotX = useTransform([rx, cardTip] as const, ([a, b]: number[]) => (a ?? 0) + (b ?? 0));
  const sheenX = useTransform(px, [0, 1], ['0%', '100%']);
  const sheenY = useTransform(py, [0, 1], ['0%', '100%']);
  const sheen = useMotionTemplate`radial-gradient(circle at ${sheenX} ${sheenY}, rgba(255,255,255,0.35), transparent 45%), linear-gradient(115deg, transparent 20%, hsla(180,100%,70%,0.16) 38%, hsla(300,100%,70%,0.16) 52%, hsla(50,100%,70%,0.14) 66%, transparent 80%)`;
  const sheenPos = useTransform(px, [0, 1], ['30% 0%', '70% 100%']);

  const specs = [movie.certificate, hours(movie.runtimeMin), movie.genres.join(' / '), movie.languages.join(', ')];

  return (
    <section ref={ref} className="relative isolate -mt-16 flex min-h-[max(100svh,720px)] flex-col justify-end overflow-hidden bg-night text-white">
      {/* Backdrop */}
      <motion.div aria-hidden className="absolute inset-0 -z-20" style={reduce ? undefined : { y: bgY, scale: bgScale }}>
        <Backdrop title={movie.title} url={movie.backdropUrl} className="h-full w-full" />
      </motion.div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(90%_70%_at_15%_100%,var(--amb-soft),transparent_60%)]" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-night via-night/70 to-night/30" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-night/90 via-night/40 to-transparent" />
      <div aria-hidden className="grain pointer-events-none absolute inset-0 -z-10 opacity-40 mix-blend-overlay" />

      <div className="mx-auto grid w-full max-w-[1600px] items-end gap-10 px-5 pb-14 pt-32 sm:px-8 lg:grid-cols-[1fr_340px] lg:px-12 lg:pb-20">
        <motion.div style={reduce ? undefined : { y: copyY, opacity: fade }}>
          <p className="intro-fade mono flex flex-wrap items-center gap-3 text-[11px] uppercase tracking-[0.16em]" style={{ animationDelay: '0.3s' }}>
            <span className="inline-flex items-center gap-2 text-[color:var(--amb)]"><span className="size-1.5 animate-pulse rounded-full bg-[color:var(--amb)]" />{movie.soon ? 'Coming soon' : 'Now showing'}</span>
            {movie.soon && movie.releaseDate && <span className="text-white/60">[ {new Date(movie.releaseDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })} ]</span>}
            {movie.tagline && <span className="hidden text-white/55 md:inline">{movie.tagline}</span>}
          </p>

          <h1 className="display mt-5 text-[clamp(3.4rem,10.5vw,10.5rem)]"><Kinetic text={movie.title} css /></h1>

          <div className="intro-fade mt-8 grid gap-8 md:grid-cols-[auto_1fr] md:items-end" style={{ animationDelay: '0.75s' }}>
            {movie.avgRating ? (
              <a href="#reviews" className="group flex items-end gap-3" data-cursor="Reviews">
                <span className="display text-[clamp(4rem,7vw,6rem)] tabular-nums text-[color:var(--amb)]" style={{ lineHeight: 0.8 }}>{movie.avgRating.toFixed(1)}</span>
                <span className="mono pb-1 text-[11px] uppercase leading-relaxed tracking-[0.12em] text-white/60">/ 5<br />{movie.ratingCount} ratings<span className="keep-white block h-px w-0 bg-white transition-all duration-500 group-hover:w-full" /></span>
              </a>
            ) : null}
            <div className="max-w-2xl">
              <p className="mono flex flex-wrap gap-x-3 gap-y-1 text-[11px] uppercase tracking-[0.12em] text-white/70">
                {specs.map((s, i) => <span key={i} className={i === 0 ? 'rounded-sm border border-white/40 px-1.5' : ''}>{s}</span>)}
                {movie.formats.map((f) => <span key={f} className="rounded-sm bg-white/15 px-1.5">{f}</span>)}
              </p>
              {movie.synopsis && <p className="mt-4 text-base leading-relaxed text-white/80 sm:text-lg">{movie.synopsis}</p>}
              {movie.director && <p className="mono mt-3 text-[11px] uppercase tracking-[0.12em] text-white/50">Directed by <span className="text-white">{movie.director}</span></p>}
            </div>
          </div>

          <div className="intro-fade mt-9 flex flex-wrap items-center gap-4" style={{ animationDelay: '1s' }}>
            {!movie.soon && (
              <Magnetic>
                <a href="#showtimes" className="group relative inline-flex h-14 items-center gap-3 overflow-hidden rounded-full bg-white pl-7 pr-2 text-sm font-bold uppercase tracking-[0.08em] text-night" data-cursor="Book">
                  <span className="absolute inset-0 origin-left scale-x-0 bg-[color:var(--amb)] transition-transform duration-500 [transition-timing-function:cubic-bezier(.77,0,.18,1)] group-hover:scale-x-100" />
                  <span className="relative">Book tickets</span>
                  <span className="relative grid size-10 place-items-center rounded-full bg-night text-white transition group-hover:rotate-[-45deg]"><ArrowDown size={17} aria-hidden /></span>
                </a>
              </Magnetic>
            )}
            {actions}
          </div>
        </motion.div>

        {/* Poster card */}
        <motion.div
          className="intro-card relative mx-auto hidden w-[300px] lg:block"
          style={{ perspective: 1100, y: reduce ? undefined : cardY, animationDelay: '0.45s' }}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return;
            const r = e.currentTarget.getBoundingClientRect();
            px.set((e.clientX - r.left) / r.width);
            py.set((e.clientY - r.top) / r.height);
          }}
          onPointerLeave={() => { px.set(0.5); py.set(0.5); }}
        >
          <div aria-hidden className="absolute -inset-10 -z-10 rounded-full bg-[color:var(--amb-soft)] blur-3xl" />
          <motion.div className="relative aspect-[2/3] overflow-hidden rounded-xl shadow-[0_50px_80px_-30px_rgba(0,0,0,0.9)] ring-1 ring-white/20" style={reduce ? undefined : { rotateX: rotX, rotateY: ry, transformStyle: 'preserve-3d' }}>
            <Poster title={movie.title} url={movie.posterUrl} genres={movie.genres} className="h-full w-full" />
            <motion.span aria-hidden className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: sheen, backgroundSize: '200% 200%', backgroundPosition: sheenPos }} />
          </motion.div>
          <p className="mono mt-4 flex justify-between text-[10px] uppercase tracking-[0.14em] text-white/45"><span>[ Poster ]</span><span>Hover to tilt</span></p>
        </motion.div>
      </div>

      {/* Scroll cue */}
      <div aria-hidden className="absolute bottom-6 right-6 hidden flex-col items-center gap-3 lg:flex">
        <span className="mono text-[10px] uppercase tracking-[0.2em] text-white/50 [writing-mode:vertical-rl]">Scroll</span>
        <span className="relative h-14 w-px overflow-hidden bg-white/15"><span className="absolute inset-x-0 top-0 h-1/3 keep-white animate-[drop_1.8s_ease-in-out_infinite] bg-white" /></span>
      </div>
    </section>
  );
}
