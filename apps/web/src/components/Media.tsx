'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Images, LiveIcon, Maximize, Pause, Play, Volume2, VolumeX, X } from './Icon';
import { Backdrop } from './Poster';

export const openTrailer = () => window.dispatchEvent(new CustomEvent('ck:trailer'));

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

function useLock(active: boolean, onEsc: () => void) {
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onEsc();
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [active, onEsc]);
}

/** Trailer lightbox with its own controls, so it looks the same in every browser. Opened via openTrailer(). */
export function TrailerHost({ title, src }: { title: string; src: string | null }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useLock(open, close);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('ck:trailer', on);
    return () => window.removeEventListener('ck:trailer', on);
  }, []);
  return (
    <AnimatePresence>
      {open && src && (
        <motion.div key="trailer" role="dialog" aria-modal="true" aria-label={`${title} trailer`} className="fixed inset-0 z-[80] grid place-items-center bg-night/92 p-3 backdrop-blur sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div className="relative w-full max-w-5xl" initial={{ scale: 0.92, y: 24 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }} onClick={(e) => e.stopPropagation()}>
            <Player src={src} />
            <button onClick={close} aria-label="Close trailer" className="absolute -top-12 right-0 grid size-10 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25 sm:-right-12 sm:top-0"><X size={20} aria-hidden /></button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Player({ src }: { src: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const wake = () => { setIdle(false); clearTimeout(timer.current); timer.current = setTimeout(() => setIdle(true), 2500); };
  useEffect(() => { wake(); return () => clearTimeout(timer.current); }, []);
  const toggle = () => { const el = v.current; if (!el) return; void (el.paused ? el.play() : el.pause()); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowRight' && v.current) v.current.currentTime += 5; else if (e.key === 'ArrowLeft' && v.current) v.current.currentTime -= 5; else if (e.key.toLowerCase() === 'm') setMuted((m) => !m); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  return (
    <div ref={box} onMouseMove={wake} onTouchStart={wake} className="group relative aspect-video overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/15">
      <video ref={v} src={src} autoPlay playsInline muted={muted} className="size-full" onClick={toggle}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onDurationChange={(e) => setDur(e.currentTarget.duration)} onEnded={() => setPlaying(false)} />
      {!playing && (
        <button onClick={toggle} aria-label="Play" className="absolute inset-0 grid place-items-center bg-black/30">
          <motion.span initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="grid size-20 place-items-center rounded-full bg-brand text-white shadow-2xl"><Play size={34} fill="currentColor" aria-hidden /></motion.span>
        </button>
      )}
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-4 pb-3 pt-10 text-white transition-opacity ${idle && playing ? 'opacity-0' : 'opacity-100'}`}>
        <input type="range" data-bare aria-label="Seek" min={0} max={dur || 1} step={0.1} value={t} onChange={(e) => { if (v.current) v.current.currentTime = Number(e.target.value); }} className="h-1.5 w-full cursor-pointer accent-[#e2503a]" />
        <div className="mt-2 flex items-center gap-3 text-sm">
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid size-9 place-items-center rounded-full hover:bg-white/15">{playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}</button>
          <button onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Unmute' : 'Mute'} className="grid size-9 place-items-center rounded-full hover:bg-white/15">{muted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}</button>
          <span className="tabular-nums text-white/80">{fmt(t)} / {fmt(dur)}</span>
          <button onClick={() => void box.current?.requestFullscreen?.()} aria-label="Fullscreen" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-white/15"><Maximize size={19} aria-hidden /></button>
        </div>
      </div>
    </div>
  );
}

/** Trailer card plus photo gallery for a movie page. */
export function MediaSection({ title, trailer, backdropUrl, stills }: { title: string; trailer: string | null; backdropUrl: string | null; stills: string[] }) {
  const [at, setAt] = useState<number | null>(null);
  const close = useCallback(() => setAt(null), []);
  useLock(at !== null, close);
  const go = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + stills.length) % stills.length)), [stills.length]);
  useEffect(() => {
    if (at === null) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [at, go]);
  const touch = useRef(0);

  return (
    <>
      <div className={`grid gap-4 ${trailer && stills.length ? 'lg:grid-cols-[1.4fr_1fr]' : ''}`}>
        {trailer && (
          <button onClick={openTrailer} aria-label={`Play ${title} trailer`} className="group relative aspect-video overflow-hidden rounded-3xl bg-night shadow-xl ring-1 ring-line">
            <Backdrop title={title} url={backdropUrl ?? stills[0] ?? null} className="size-full transition duration-700 group-hover:scale-105" />
            <span className="absolute inset-0 bg-gradient-to-t from-night/80 via-night/10 to-transparent" />
            <span className="absolute left-5 top-5 rounded-full bg-black/55 px-3 py-1 text-xs font-bold uppercase tracking-widest text-white backdrop-blur">Official teaser</span>
            <span className="absolute inset-0 grid place-items-center">
              <motion.span className="relative grid size-20 place-items-center rounded-full bg-brand text-white shadow-2xl" whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.93 }}>
                <span className="absolute inset-0 animate-ping rounded-full bg-brand/50" aria-hidden />
                <Play size={34} fill="currentColor" className="relative ml-1" aria-hidden />
              </motion.span>
            </span>
            <span className="absolute bottom-4 left-5 font-display text-xl font-black text-white">{title}</span>
          </button>
        )}
        {stills.length > 0 && (
          <ul className={`grid gap-3 ${trailer ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
            {stills.slice(0, trailer ? 4 : 6).map((src, i, arr) => (
              <li key={src} className={!trailer && i === 0 ? 'col-span-2 row-span-2' : ''}>
                <button onClick={() => setAt(i)} aria-label={`Open photo ${i + 1} of ${stills.length}`} className="group relative block aspect-video size-full overflow-hidden rounded-2xl bg-fg/10 ring-1 ring-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`${title}, photo ${i + 1}`} loading="lazy" decoding="async" className="size-full object-cover transition duration-500 group-hover:scale-110" />
                  {i === arr.length - 1 && stills.length > arr.length && <span className="absolute inset-0 grid place-items-center bg-night/60 text-white"><span className="inline-flex items-center gap-1.5 font-semibold"><Images size={18} aria-hidden />+{stills.length - arr.length}</span></span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AnimatePresence>
        {at !== null && (
          <motion.div key="lightbox" role="dialog" aria-modal="true" aria-label={`${title} photos`} className="fixed inset-0 z-[80] flex flex-col bg-night/95 backdrop-blur"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}
            onTouchStart={(e) => { touch.current = e.touches[0]!.clientX; }} onTouchEnd={(e) => { const d = e.changedTouches[0]!.clientX - touch.current; if (Math.abs(d) > 50) go(d < 0 ? 1 : -1); }}>
            <div className="flex items-center justify-between px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
              <span className="text-sm tabular-nums text-white/70">{at + 1} / {stills.length}</span>
              <button onClick={close} aria-label="Close gallery" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/25"><X size={20} aria-hidden /></button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16">
              <AnimatePresence mode="wait">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <motion.img key={at} src={stills[at]} alt={`${title}, photo ${at + 1}`} className="max-h-full max-w-full rounded-xl object-contain shadow-2xl" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={(e) => e.stopPropagation()} />
              </AnimatePresence>
              <button onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Previous photo" className="absolute left-2 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/25 sm:grid"><LiveIcon icon={ChevronLeft} size={26} motion="nudge" /></button>
              <button onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Next photo" className="absolute right-2 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/25 sm:grid"><LiveIcon icon={ChevronRight} size={26} motion="nudge" /></button>
            </div>
            <ul className="no-scrollbar flex justify-center gap-2 overflow-x-auto px-4 py-3" onClick={(e) => e.stopPropagation()}>
              {stills.map((s, i) => (
                <li key={s}><button onClick={() => setAt(i)} aria-label={`Photo ${i + 1}`} aria-current={i === at} className={`block h-14 w-24 overflow-hidden rounded-lg ring-2 transition ${i === at ? 'ring-brand' : 'opacity-60 ring-transparent hover:opacity-100'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s} alt="" loading="lazy" className="size-full object-cover" /></button></li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
