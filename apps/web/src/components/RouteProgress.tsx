'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

/**
 * A thin coral bar across the top while a page loads. It starts when an in-app link is clicked, creeps toward
 * 90% (fast at first, then slower), and completes when the new URL lands. Hash links, new tabs, modified clicks
 * and external links are ignored. Hidden from assistive tech: the page's own skeletons announce loading.
 */
function Bar() {
  const path = usePathname();
  const query = useSearchParams().toString();
  const [p, setP] = useState(0);
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stuckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      setOn(true);
      setP(8);
      if (timer.current) clearInterval(timer.current);
      if (stuckTimer.current) clearTimeout(stuckTimer.current);
      timer.current = setInterval(() => setP((v) => (v < 90 ? v + (90 - v) * 0.08 : v)), 200);
      stuckTimer.current = setTimeout(() => {
        if (timer.current) clearInterval(timer.current);
        setOn(false);
        setP(0);
      }, 2500);
    };
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('click', click, true);
      if (timer.current) clearInterval(timer.current);
      if (stuckTimer.current) clearTimeout(stuckTimer.current);
    };
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (timer.current) clearInterval(timer.current);
    if (stuckTimer.current) clearTimeout(stuckTimer.current);
    setP(100);
    const t = setTimeout(() => { setOn(false); setP(0); }, 350);
    return () => clearTimeout(t);
  }, [path, query]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3px]" style={{ opacity: on ? 1 : 0, transition: 'opacity .3s' }}>
      <div className="h-full bg-[#e2503a] shadow-[0_0_10px_#e2503a,0_0_4px_#e2503a]" style={{ width: `${p}%`, transition: p === 0 ? 'none' : 'width .25s ease-out' }} />
    </div>
  );
}

export function RouteProgress() {
  return <Suspense fallback={null}><Bar /></Suspense>;
}
