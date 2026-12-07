import type { ReactNode } from 'react';

/** One shimmering block. The .skeleton class picks light or dark shimmer from its surroundings. */
export function Sk({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`skeleton block ${className}`} />;
}

/** Wraps a skeleton so screen readers hear "Loading" once. */
export function Busy({ label = 'Loading', className = '', children }: { label?: string; className?: string; children: ReactNode }) {
  return <div role="status" aria-busy="true" aria-label={label} className={className}>{children}</div>;
}

/** The coral sweep under the header: shown on every loading screen so the wait reads as progress. */
export function LoadSweep() {
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-16 z-30 h-0.5 overflow-hidden bg-brand/10"><div className="h-full w-1/3 animate-[sweep_1.1s_ease-in-out_infinite] bg-brand" /></div>;
}

/** Page heading placeholder: small label, big title, bulb row. */
export function HeadSk({ wide = false }: { wide?: boolean }) {
  return (
    <div className="mb-8">
      <Sk className="h-3 w-24" />
      <Sk className={`mt-3 h-11 ${wide ? 'w-[min(36rem,85vw)]' : 'w-[min(22rem,70vw)]'}`} />
      <Sk className="mt-3 h-2 w-28" />
    </div>
  );
}

/** A grid of poster cards with title and meta lines. */
export function PosterGridSk({ count = 10 }: { count?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} style={{ opacity: 1 - (i % 5) * 0.06 }}>
          <Sk className="aspect-[2/3] !rounded-2xl" />
          <Sk className="mt-3 h-4 w-4/5" />
          <Sk className="mt-2 h-3 w-1/2" />
        </li>
      ))}
    </ul>
  );
}

/** A plain light page: heading plus a few content cards. */
export function PageSk({ cards = 4 }: { cards?: number }) {
  return (
    <Busy className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <LoadSweep />
      <HeadSk />
      <div className="grid gap-5 md:grid-cols-2">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="rounded-3xl border border-line bg-white p-6">
            <Sk className="h-6 w-2/3" />
            <Sk className="mt-3 h-3 w-1/2" />
            <div className="mt-5 flex gap-2"><Sk className="h-7 w-20 !rounded-full" /><Sk className="h-7 w-24 !rounded-full" /><Sk className="h-7 w-16 !rounded-full" /></div>
          </div>
        ))}
      </div>
    </Busy>
  );
}
