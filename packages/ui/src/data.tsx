'use client';

import { type DependencyList, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button, EmptyState, cx } from './primitives';
import { SkeletonTable } from './skeleton';

/** Loads data with loading/error state and a manual reload. Stale responses from older requests are ignored. */
export function useApi<T>(fetcher: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => {
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetcher().then(
      (data) => mine === seq.current && setState({ data, error: null, loading: false }),
      (e: unknown) => mine === seq.current && setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : 'Something went wrong' })),
    );
  }, deps);
  useEffect(run, [run]);
  return { ...state, reload: run, setData: (data: T) => setState({ data, error: null, loading: false }) };
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="search" aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-64 max-w-full rounded-full border border-line bg-ink px-4 py-2 text-sm outline-none transition placeholder:text-fg/35 focus:border-brand focus:ring-4 focus:ring-brand/15" />;
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  align?: 'right';
}

export function DataTable<T>({ columns, rows, rowKey, onRowClick, loading, error, empty, onRetry }: {
  columns: Column<T>[]; rows: T[] | null; rowKey: (r: T) => string; onRowClick?: (r: T) => void;
  loading?: boolean; error?: string | null; empty?: ReactNode; onRetry?: () => void;
}) {
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-red-300 bg-red-100 p-6 text-center text-sm text-red-800">
        {error}
        {onRetry && <div className="mt-3"><Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button></div>}
      </div>
    );
  }
  if (!rows) return <SkeletonTable cols={Math.min(columns.length, 6)} />;
  if (!rows.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;
  return (
    <div className={cx('overflow-x-auto rounded-2xl border border-line bg-panel transition-opacity', loading && 'opacity-60')}>
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="mono bg-fg/[0.03] text-[10px] uppercase tracking-[0.14em] text-fg/45">
          <tr>{columns.map((c) => <th key={c.header} scope="col" className={cx('px-4 py-3 font-medium', c.align === 'right' && 'text-right')}>{c.header}</th>)}{onRowClick && <th aria-hidden className="w-10" />}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined} tabIndex={onRowClick ? 0 : undefined}
              className={cx(onRowClick && 'group cursor-pointer transition hover:bg-fg/[0.04] focus:bg-fg/[0.06] focus:outline-none')}>
              {columns.map((c) => <td key={c.header} className={cx('px-4 py-3 align-middle', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.cell(r)}</td>)}
              {onRowClick && <td aria-hidden className="pr-4 text-right text-fg/25 transition group-hover:text-brand"><ChevronRight size={16} className="inline" /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return total ? <p className="mt-3 text-xs text-fg/40">{total} {total === 1 ? 'result' : 'results'}</p> : null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-fg/50">
      <span>{from}–{to} of {total}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span className="self-center tabular-nums">{page} / {pages}</span>
        <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}
