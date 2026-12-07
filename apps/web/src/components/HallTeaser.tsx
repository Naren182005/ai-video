'use client';

import { ArrowRight } from '@/components/Icon';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildHall, createSampleLayout } from '@cinekart/seat-geometry';

const TheaterCanvas = dynamic(() => import('@cinekart/theater3d').then((m) => m.TheaterCanvas), { ssr: false });

/** A live 3D hall on the home page. It only loads (and downloads the models) once scrolled near. */
export function HallTeaser() {
  const hall = useMemo(() => buildHall(createSampleLayout()), []);
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative h-[460px] overflow-hidden bg-night sm:h-[620px]">
      {near ? <TheaterCanvas hall={hall} quality="medium" muted cameraPreset="back" controlsEnabled={false} /> : <div className="h-full w-full bg-night" />}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night/90 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-4 sm:p-7">
        <p className="mono rounded-full border border-white/10 bg-night/60 px-4 py-2 text-[10px] uppercase tracking-[0.12em] text-white/80 backdrop-blur-xl">Drag to look around · click a seat to sit in it</p>
        <Link href="/demo" data-cursor="Enter" className="pointer-events-auto group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-night transition hover:bg-brand hover:text-white">
          Open the full 3D hall <ArrowRight size={16} aria-hidden className="transition group-hover:translate-x-1" />
        </Link>
      </div>
    </div>
  );
}
