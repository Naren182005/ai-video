'use client';

import { type CSSProperties, type ElementType, type ReactNode, useEffect, useRef, useState } from 'react';

/** Fades and lifts its children into view the first time they scroll on screen. */
export function Reveal({ children, delay = 0, as: Tag = 'div', className = '' }: { children: ReactNode; delay?: number; as?: ElementType; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return setShown(true);
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setShown(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={`reveal ${shown ? 'is-in' : ''} ${className}`} style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}>{children}</Tag>;
}

/** Tilts toward the pointer with a moving highlight. Touch and reduced-motion users get a still card. */
export function Tilt({ children, max = 9, className = '' }: { children: ReactNode; max?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(px - 0.5) * 2 * max}deg`);
    el.style.setProperty('--rx', `${(0.5 - py) * 2 * max}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
    el.classList.add('is-tilting');
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('is-tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  return (
    <div ref={ref} className={`tilt relative ${className}`} onPointerMove={move} onPointerLeave={leave}>
      {children}
      <span className="tilt-glare" aria-hidden />
    </div>
  );
}

const STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z';

/** Read-only stars with fractional fill (e.g. 4.3). */
export function Stars({ value, size = 16, className = '' }: { value: number; size?: number; className?: string }) {
  return (
    <span className={`inline-flex gap-0.5 ${className}`} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
            <defs><linearGradient id={`s${i}-${Math.round(value * 10)}`}><stop offset={`${fill * 100}%`} stopColor="#f2b134" /><stop offset={`${fill * 100}%`} stopColor="#e4d9c8" /></linearGradient></defs>
            <path d={STAR} fill={`url(#s${i}-${Math.round(value * 10)})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** Tap-to-rate stars that pop as you hover; arrow keys work too. */
export function StarInput({ value, onChange, size = 34 }: { value: number; onChange: (v: number) => void; size?: number }) {
  const [hover, setHover] = useState(0);
  const labels = ['', 'Poor', 'Fair', 'Good', 'Great', 'Loved it'];
  const shown = hover || value;
  return (
    <div>
      <div role="radiogroup" aria-label="Your rating" className="inline-flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(5, value + 1));
              if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, value - 1));
            }}
            className="transition-transform hover:scale-125 active:scale-95"
          >
            <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={n <= shown ? 'animate-pop' : ''}>
              <path d={STAR} fill={n <= shown ? '#f2b134' : '#e4d9c8'} stroke={n <= shown ? '#d99a1f' : 'none'} strokeWidth="1" />
            </svg>
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-sm font-medium text-gold-ink" aria-live="polite">{labels[shown]}</p>
    </div>
  );
}
