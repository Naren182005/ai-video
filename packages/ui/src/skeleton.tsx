'use client';

import { cx } from './primitives';

/** One shimmering placeholder block. Size it with classes (h-4 w-32, aspect-video, …). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('sk block', className)} />;
}

/** Announces loading once for screen readers while the skeleton shows. */
function Busy({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div role="status" aria-busy="true" aria-label={label} className={className}>{children}</div>;
}

/** Placeholder for a page title and its subtitle. */
export function SkeletonHeader({ actions = 1 }: { actions?: number }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div className="space-y-3"><Skeleton className="h-11 w-72 max-w-[70vw]" /><Skeleton className="h-4 w-96 max-w-[80vw]" /></div>
      <div className="flex gap-2">{Array.from({ length: actions }, (_, i) => <Skeleton key={i} className="h-10 w-28 rounded-full" />)}</div>
    </div>
  );
}

/** Rows shaped like a DataTable while its data loads. */
export function SkeletonTable({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <Busy label="Loading" className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex gap-6 border-b border-line bg-fg/[0.03] px-4 py-3">{Array.from({ length: cols }, (_, i) => <Skeleton key={i} className="h-3 flex-1" />)}</div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-6 border-b border-line px-4 py-4 last:border-0">
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} className={cx('h-4 flex-1', c === 0 && 'max-w-[40%]')} />)}
        </div>
      ))}
    </Busy>
  );
}

/** KPI tiles, a big chart and two cards: the shape of both dashboards. */
export function SkeletonDashboard() {
  return (
    <Busy label="Loading dashboard" className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-line bg-panel p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-9 w-32" /><Skeleton className="mt-3 h-3 w-20" /></div>
        ))}
      </div>
      <div className="rounded-2xl border border-line bg-panel p-5"><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-3 w-56" /><Skeleton className="mt-6 h-56 w-full" /></div>
      <div className="grid gap-5 md:grid-cols-2">
        {[0, 1].map((k) => <div key={k} className="space-y-3 rounded-2xl border border-line bg-panel p-5"><Skeleton className="h-4 w-32" />{[0, 1, 2, 3].map((r) => <Skeleton key={r} className="h-3" />)}</div>)}
      </div>
    </Busy>
  );
}

/** A week of show cards, for the schedule. */
export function SkeletonWeek() {
  return (
    <Busy label="Loading schedule" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
      {Array.from({ length: 7 }, (_, d) => (
        <div key={d} className="space-y-2 rounded-xl border border-line bg-panel p-2">
          <Skeleton className="h-3 w-16" />
          {Array.from({ length: 4 }, (_, s) => <Skeleton key={s} className="h-[72px] rounded-lg" />)}
        </div>
      ))}
    </Busy>
  );
}

/** A detail page: title, a wide main card and a side column. */
export function SkeletonDetail() {
  return (
    <Busy label="Loading">
      <SkeletonHeader />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="rounded-2xl border border-line bg-panel p-5"><Skeleton className="h-4 w-40" /><Skeleton className="mt-5 h-72 w-full" /></div>
        <div className="space-y-5">
          {[0, 1].map((k) => <div key={k} className="space-y-3 rounded-2xl border border-line bg-panel p-5"><Skeleton className="h-3 w-24" /><Skeleton className="h-8 w-28" /><Skeleton className="h-3" /><Skeleton className="h-3 w-2/3" /></div>)}
        </div>
      </div>
    </Busy>
  );
}
