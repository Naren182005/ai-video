'use client';

import { motion, useAnimationFrame, useMotionValue, useScroll, useSpring, useTransform, useVelocity, type MotionValue } from 'motion/react';
import Link from 'next/link';
import { type ReactNode, useRef, useState } from 'react';
import type { MovieSummary } from '@cinekart/contracts';
import { ArrowRight, MoodIcon } from '@/components/Icon';
import { HallTeaser } from '@/components/HallTeaser';
import { Poster } from '../Poster';
import { Magnetic } from './Shell';

const pad = (n: number) => String(n).padStart(2, '0');
const wrap = (min: number, max: number, v: number) => { const r = max - min; return ((((v - min) % r) + r) % r) + min; };

/* ------------------------------------------------------------------ */
/** Section opener: tiny gold label over a huge uppercase line. */
export function Head({ kicker, children, action, align = 'left' }: { kicker: string; children: ReactNode; action?: { href: string; label: string }; align?: 'left' | 'center' }) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-6 ${align === 'center' ? 'flex-col !items-center text-center' : ''}`}>
      <div>
        <p className="mono mb-5 text-[11px] uppercase tracking-[0.14em] text-gold">[ {kicker} ]</p>
        <h2 className="display text-[clamp(2.6rem,8vw,7.5rem)]">{children}</h2>
      </div>
      {action && <Link href={action.href} className="mono group inline-flex items-center gap-2 border-b border-white/40 pb-1 text-xs uppercase tracking-[0.12em] transition hover:border-white">{action.label}<ArrowRight size={15} aria-hidden className="transition group-hover:translate-x-1" /></Link>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/** Endless title strip. Drifts on its own and surges with scroll speed, reversing when you scroll up. */
export function TitleMarquee({ titles }: { titles: string[] }) {
  const base = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [-1500, 0, 1500], [-6, 0, 6], { clamp: false });
  const dir = useRef(1);
  useAnimationFrame((_, delta) => {
    const b = boost.get();
    if (b < -0.2) dir.current = -1; else if (b > 0.2) dir.current = 1;
    base.set(wrap(-25, 0, base.get() + dir.current * (1.1 + Math.abs(b)) * (delta / 1000)));
  });
  const x = useTransform(base, (v) => `${v}%`);
  const run = titles.length ? titles : ['CineKart'];
  return (
    <div aria-hidden className="overflow-hidden border-y border-white/15 py-5 sm:py-8">
      <motion.div style={{ x }} className="flex w-max whitespace-nowrap">
        {[0, 1, 2, 3].map((c) => (
          <div key={c} className="flex shrink-0 items-center">
            {run.map((t, k) => (
              <span key={`${c}-${k}`} className="flex items-center">
                <span className={`display px-5 text-[clamp(3rem,9vw,8.5rem)] sm:px-9 ${k % 2 ? 'text-transparent [-webkit-text-stroke:1.5px_#f4efe6]' : ''}`}>{t}</span>
                <span className="size-3 shrink-0 rounded-full bg-brand sm:size-4" />
              </span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/** The now-showing line-up as a typographic index. Hovering a row summons its poster to the cursor. */
export function NowIndex({ movies, city }: { movies: MovieSummary[]; city: string }) {
  const [active, setActive] = useState<number | null>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 200, damping: 24, mass: 0.5 });
  const sy = useSpring(py, { stiffness: 200, damping: 24, mass: 0.5 });
  return (
    <div
      onPointerMove={(e) => { if (e.pointerType === 'mouse') { px.set(e.clientX); py.set(e.clientY); } }}
      onPointerLeave={() => setActive(null)}
    >
      <ul>
        {movies.map((m, k) => (
          <li key={m.id} className="border-t border-white/15 transition-opacity duration-300 last:border-b" style={{ opacity: active !== null && active !== k ? 0.28 : 1 }}>
            <Link
              href={`/movies/${m.slug}?city=${city}`}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(k)}
              onFocus={() => setActive(k)}
              onBlur={() => setActive(null)}
              className="group flex items-center gap-4 py-4 sm:gap-8 sm:py-6"
            >
              <span className="w-14 shrink-0 overflow-hidden rounded-md sm:hidden"><Poster title={m.title} url={m.posterUrl} genres={m.genres} className="aspect-[2/3] w-full" /></span>
              <span className="mono hidden w-10 shrink-0 text-xs text-white/50 sm:block">{pad(k + 1)}</span>
              <span className="display min-w-0 flex-1 text-[clamp(1.9rem,6.4vw,6rem)] transition-transform duration-500 [transition-timing-function:cubic-bezier(.2,.7,.2,1)] group-hover:translate-x-4 group-focus-visible:translate-x-4">{m.title}</span>
              <span className="mono hidden shrink-0 text-right text-[11px] uppercase leading-relaxed tracking-[0.1em] text-white/60 md:block">
                {m.genres.slice(0, 2).join(' / ')}<br />{m.avgRating ? `${m.avgRating.toFixed(1)} / 5` : m.certificate}
              </span>
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full border border-white/30 transition group-hover:border-brand group-hover:bg-brand sm:size-14"><ArrowRight size={20} className="-rotate-45 transition group-hover:rotate-0" /></span>
            </Link>
          </li>
        ))}
      </ul>
      <motion.div
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-30 hidden aspect-[2/3] w-[230px] overflow-hidden rounded-xl shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)] md:block"
        style={{ x: sx, y: sy, translateX: '28px', translateY: '-50%' }}
        animate={{ opacity: active === null ? 0 : 1, scale: active === null ? 0.7 : 1, rotate: active === null ? -6 : 3 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      >
        {movies.map((m, k) => (
          <div key={m.id} className="absolute inset-0 transition-opacity duration-300" style={{ opacity: active === k ? 1 : 0 }}>
            <Poster title={m.title} url={m.posterUrl} genres={m.genres} className="h-full w-full" />
          </div>
        ))}
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Word({ word, p, range }: { word: string; p: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(p, range, [0.16, 1]);
  return <><motion.span style={{ opacity }}>{word}</motion.span>{' '}</>;
}

/** Big statement whose words light up one by one as you scroll through it. */
export function ScrollText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.55'] });
  const words = text.split(' ');
  return (
    <p ref={ref} className="text-[clamp(1.7rem,4.4vw,4rem)] font-medium leading-[1.08] tracking-[-0.03em]">
      {words.map((w, k) => <Word key={k} word={w} p={scrollYProgress} range={[k / words.length, Math.min(1, (k + 1.5) / words.length)]} />)}
    </p>
  );
}

/** The 3D hall opens up like a screen: its frame is cropped small and widens to full bleed as it scrolls into place. */
export function HallFrame() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.2'] });
  const clipPath = useTransform(scrollYProgress, [0, 1], ['inset(14% 10% 14% 10% round 48px)', 'inset(0% 0% 0% 0% round 28px)']);
  return (
    <motion.div ref={ref} style={{ clipPath }} className="overflow-hidden">
      <HallTeaser />
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/** Tall poster tile with a mono tag. Greyscale until you hover it. */
export function FilmTile({ movie, city, tag, soon }: { movie: MovieSummary; city: string; tag: string; soon?: boolean }) {
  return (
    <Link href={`/movies/${movie.slug}?city=${city}`} data-cursor={soon ? 'Open' : 'Book'} className="group relative block aspect-[3/4] w-[min(72vw,320px)] overflow-hidden rounded-2xl bg-white/5">
      <Poster title={movie.title} url={movie.posterUrl} genres={movie.genres} className="h-full w-full scale-105 grayscale transition duration-700 [transition-timing-function:cubic-bezier(.2,.7,.2,1)] group-hover:scale-100 group-hover:grayscale-0" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30" />
      <p className="mono absolute left-4 top-4 bg-night/70 px-2 py-1 text-[11px] uppercase tracking-[0.1em] backdrop-blur">{tag}</p>
      <div className="absolute inset-x-4 bottom-4">
        <p className="display text-[1.9rem]">{movie.title}</p>
        <p className="mono mt-2 text-[11px] uppercase tracking-[0.1em] text-white/65">{movie.genres.slice(0, 2).join(' / ')}</p>
      </div>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
export function ClosingCta() {
  return (
    <div className="relative text-center">
      <p className="mono mb-6 text-[11px] uppercase tracking-[0.14em] text-gold">[ the big screen is waiting ]</p>
      <h2 className="display text-[clamp(3rem,11vw,10rem)]">See it<br />together.</h2>
      <div className="mt-12">
        <Magnetic strength={0.4}>
          <Link href="/movies" data-cursor="Go" className="group grid size-40 place-items-center rounded-full bg-brand text-sm font-bold uppercase tracking-wide text-white transition hover:bg-white hover:text-night sm:size-48">
            <span className="flex flex-col items-center gap-2">Browse films <ArrowRight size={22} aria-hidden className="-rotate-45 transition group-hover:rotate-0" /></span>
          </Link>
        </Magnetic>
      </div>
    </div>
  );
}

/** Mood grid: hairline cells that flood with colour on hover. */
export function MoodGrid({ moods, city }: { moods: { id: string; label: string; icon: string; genres: string; hue: number }[]; city: string }) {
  return (
    <ul className="grid border-l border-t border-white/15 sm:grid-cols-2 lg:grid-cols-3">
      {moods.map((m, k) => (
        <li key={m.id} className="border-b border-r border-white/15">
          <Link
            href={`/movies?genre=${encodeURIComponent(m.genres)}&mood=${m.id}&city=${city}`}
            className="group relative flex h-44 flex-col justify-between overflow-hidden p-6 transition-colors duration-500 hover:text-night sm:h-56"
            style={{ ['--h' as string]: m.hue }}
          >
            <span aria-hidden className="absolute inset-0 origin-bottom scale-y-0 transition-transform duration-500 [transition-timing-function:cubic-bezier(.77,0,.18,1)] group-hover:scale-y-100" style={{ background: `hsl(${m.hue} 90% 72%)` }} />
            <span className="relative flex items-center justify-between"><span className="mono text-[11px] tracking-[0.12em]">{pad(k + 1)}</span><MoodIcon name={m.icon} size={26} /></span>
            <span className="display relative text-[clamp(1.8rem,3.4vw,3rem)]">{m.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
