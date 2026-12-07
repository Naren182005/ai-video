'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { cx } from './primitives';

/**
 * Charts follow the dataviz skill: one axis, a 2px line, 10% area wash, hairline recessive grid, 8px end dots with a
 * 2px surface ring, hover crosshair + tooltip, text in text tokens (never the series colour), and a table view for every
 * chart so the data never depends on colour or pointer. Series colour is the validated dark-surface categorical blue.
 */
const SERIES = '#e2503a';
const SURFACE = 'var(--color-panel)';
const GRID = 'var(--color-line)';
const TEXT2 = 'color-mix(in srgb, var(--color-fg) 55%, transparent)';

export interface Point {
  label: string;
  value: number;
  /** Longer label for the tooltip, e.g. a full date. */
  detail?: string;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Wraps a chart with a title and a "Table" toggle exposing the same numbers as text. */
export function ChartCard({ title, subtitle, children, table, actions, className }: {
  title: string; subtitle?: string; children: ReactNode; actions?: ReactNode; className?: string;
  table?: { columns: string[]; rows: (string | number)[][] };
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cx('rounded-2xl border border-line bg-panel p-5', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">{title}</h3>
          {subtitle && <p className="text-xs text-fg/45">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && <button onClick={() => setAsTable((v) => !v)} aria-pressed={asTable} className="rounded-md border border-line px-2 py-1 text-xs text-fg/55 hover:text-fg">{asTable ? 'Chart' : 'Table'}</button>}
        </div>
      </div>
      {asTable && table ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-fg/45"><tr>{table.columns.map((c, i) => <th key={c} className={cx('py-1.5 pr-4 font-medium', i > 0 && 'text-right')}>{c}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={cx('py-1.5 pr-4 tabular-nums', j > 0 && 'text-right')}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}

/** Single-series area/line over time with a hover crosshair, a tooltip and keyboard stepping (arrow keys). */
export function AreaChart({ data, format, formatAxis, height = 220, ariaLabel }: {
  data: Point[]; format: (v: number) => string; formatAxis?: (v: number) => string; height?: number; ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const M = { t: 12, r: 16, b: 26, l: 48 };
  const iw = width - M.l - M.r;
  const ih = height - M.t - M.b;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const x = (i: number) => M.l + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => M.t + ih - (v / max) * ih;
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ');
  const area = data.length ? `${line} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : '';
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 70))));
  const last = data.length - 1;
  const cur = hover ?? null;

  const onMove = (clientX: number, rect: DOMRect) => {
    if (data.length < 1) return;
    const rel = clientX - rect.left - M.l;
    setHover(Math.min(last, Math.max(0, Math.round((rel / iw) * last))));
  };

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setHover((h) => Math.min(last, (h ?? -1) + 1));
          else if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? 1) - 1));
          else if (e.key === 'Escape') setHover(null);
        }}
        onBlur={() => setHover(null)}
        onMouseMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())} onMouseLeave={() => setHover(null)}
        className="block touch-none outline-none focus-visible:ring-1 focus-visible:ring-fg/30">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={M.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={TEXT2}>{(formatAxis ?? format)(t)}</text>
          </g>
        ))}
        {data.map((d, i) => i % every === 0 && <text key={d.label + i} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={TEXT2}>{d.label}</text>)}
        <defs><linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={SERIES} stopOpacity={0.22} /><stop offset="1" stopColor={SERIES} stopOpacity={0.02} /></linearGradient></defs>
        {data.length > 1 && <path d={area} fill={`url(#${id}-g)`} />}
        {data.length > 1 && <path d={line} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {data.length > 0 && cur === null && <circle cx={x(last)} cy={y(data[last]!.value)} r={4} fill={SERIES} stroke={SURFACE} strokeWidth={2} />}
        {cur !== null && data[cur] && (
          <g>
            <line x1={x(cur)} x2={x(cur)} y1={M.t} y2={M.t + ih} stroke="color-mix(in srgb, var(--color-fg) 30%, transparent)" strokeWidth={1} />
            <circle cx={x(cur)} cy={y(data[cur]!.value)} r={5} fill={SERIES} stroke={SURFACE} strokeWidth={2} />
          </g>
        )}
      </svg>
      {cur !== null && data[cur] && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-ink px-3 py-2 text-xs shadow-xl"
          style={{ left: Math.min(width - 70, Math.max(70, x(cur))), top: 0 }}>
          <p className="text-fg/50">{data[cur]!.detail ?? data[cur]!.label}</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">{format(data[cur]!.value)}</p>
        </div>
      )}
    </div>
  );
}

/** Ranked horizontal bars: label left, value at the tip. Thin bars, rounded at the data end only. */
export function BarList({ items, format, empty = 'No data in this period' }: { items: { label: string; value: number; sub?: string }[]; format: (v: number) => string; empty?: string }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length) return <p className="py-8 text-center text-sm text-fg/40">{empty}</p>;
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.label} title={`${it.label}: ${format(it.value)}${it.sub ? ` (${it.sub})` : ''}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-fg/85">{it.label}</span>
            <span className="shrink-0 tabular-nums text-fg/85">{format(it.value)}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-r-[4px] bg-fg/[0.04]">
            <div className="h-full rounded-r-[4px]" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, background: SERIES }} />
          </div>
          {it.sub && <p className="mt-0.5 text-xs text-fg/40">{it.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Weekday x time-band grid. One hue, light to dark = low to high occupancy. Empty cells are visibly "no shows", not zero. */
export function Heatmap({ rowLabels, colLabels, values, format }: { rowLabels: string[]; colLabels: string[]; values: (number | null)[][]; format: (v: number) => string }) {
  const [tip, setTip] = useState<string | null>(null);
  return (
    <div>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `3rem repeat(${colLabels.length}, minmax(0, 1fr))` }}>
        <span />
        {colLabels.map((c) => <span key={c} className="pb-1 text-center text-xs text-fg/45">{c}</span>)}
        {rowLabels.map((r, i) => (
          <div key={r} className="contents">
            <span className="self-center pr-2 text-xs text-fg/45">{r}</span>
            {colLabels.map((c, j) => {
              const v = values[i]?.[j] ?? null;
              const label = v === null ? `${r} ${c}: no shows` : `${r} ${c}: ${format(v)} full`;
              return (
                <div key={c} role="img" aria-label={label} tabIndex={0} onMouseEnter={() => setTip(label)} onFocus={() => setTip(label)} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}
                  className="flex h-9 items-center justify-center rounded-[3px] text-[11px] tabular-nums outline-none focus-visible:ring-1 focus-visible:ring-fg/50"
                  style={v === null ? { background: 'transparent', border: `1px dashed ${GRID}` } : { background: `rgba(226,80,58,${0.08 + v * 0.82})`, color: v > 0.5 ? '#fff' : 'var(--color-fg)' }}>
                  {v === null ? '' : format(v)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 h-4 text-xs text-fg/45" aria-live="polite">{tip ?? 'Share of seats sold, by day and show time. Dashed cells had no shows.'}</p>
    </div>
  );
}
