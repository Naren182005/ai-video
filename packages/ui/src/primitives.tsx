'use client';

import { TrendingDown, TrendingUp } from 'lucide-react';

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ───────── Buttons ─────────
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-fg text-ink hover:bg-brand hover:text-white shadow-[0_8px_24px_-12px_rgba(226,80,58,0.6)]',
  secondary: 'border border-line bg-raised text-fg/90 hover:border-fg/40 hover:text-fg',
  danger: 'bg-[#b4412f] text-white hover:bg-brand',
  ghost: 'text-fg/70 hover:bg-fg/5 hover:text-fg',
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-full font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40', size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-5 py-2.5 text-sm', VARIANT[variant], className)}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <span role="status" aria-label="Loading" className={cx('inline-block animate-spin rounded-full border-2 border-fg/20 border-t-gold', className)} />;
}

// ───────── Form fields ─────────
const INPUT = 'mt-1.5 w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-fg outline-none transition placeholder:text-fg/35 hover:border-fg/25 focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:opacity-50';

export function Field({ label, hint, error, className, ...props }: { label: string; hint?: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={cx('text-sm', className)}>
      <label htmlFor={id} className="text-fg/70">{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={hint || error ? `${id}-d` : undefined} {...props} className={cx(INPUT, error && 'border-red-500')} />
      {(error || hint) && <p id={`${id}-d`} className={cx('mt-1 text-xs', error ? 'text-red-700' : 'text-fg/40')}>{error ?? hint}</p>}
    </div>
  );
}

export function TextArea({ label, hint, className, ...props }: { label: string; hint?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className={cx('text-sm', className)}>
      <label htmlFor={id} className="text-fg/70">{label}</label>
      <textarea id={id} rows={3} {...props} className={INPUT} />
      {hint && <p className="mt-1 text-xs text-fg/40">{hint}</p>}
    </div>
  );
}

export function Select({ label, hint, className, children, ...props }: { label: string; hint?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={cx('text-sm', className)}>
      <label htmlFor={id} className="text-fg/70">{label}</label>
      <select id={id} {...props} className={INPUT}>{children}</select>
      {hint && <p className="mt-1 text-xs text-fg/40">{hint}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm text-fg/80">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative h-5 w-9 rounded-full bg-fg/15 transition peer-checked:bg-gold peer-focus-visible:ring-2 peer-focus-visible:ring-gold/60 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
      {label}
    </label>
  );
}

/** Multi-choice chips, e.g. formats or weekdays. */
export function ChipGroup<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <fieldset className="text-sm">
      <legend className="text-fg/70">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button key={String(o.value)} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className={cx('rounded-full border px-3 py-1 text-xs transition', on ? 'border-gold bg-gold/15 text-gold-ink' : 'border-line text-fg/60 hover:border-fg/30')}>
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// ───────── Display ─────────
export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
const TONE: Record<Tone, string> = {
  neutral: 'bg-fg/10 text-fg/70',
  good: 'bg-emerald-100 text-emerald-800',
  warn: 'bg-amber-100 text-amber-800',
  bad: 'bg-red-100 text-red-800',
  info: 'bg-sky-100 text-sky-800',
};
/** Status badges always carry text, never colour alone. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', TONE[tone])}>{children}</span>;
}

export function Card({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-panel p-5', className)}>
      {title && <h2 className="mono mb-4 text-[11px] uppercase tracking-[0.14em] text-fg/55">{title}</h2>}
      {children}
    </section>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'ok' | 'info' | 'warn'; children: ReactNode }) {
  const tone = { error: 'bg-red-100 text-red-800', ok: 'bg-emerald-100 text-emerald-800', info: 'bg-sky-100 text-sky-800', warn: 'bg-amber-100 text-amber-800' }[kind];
  return <p role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-xl px-4 py-3 text-sm', tone)}>{children}</p>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div>
        <h1 className="text-[clamp(2.2rem,4.5vw,3.6rem)]">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-sm text-fg/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <p className="text-lg font-bold uppercase tracking-tight text-fg/85">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-fg/40">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** KPI tile: a headline number, with the change vs the previous period when there is one. */
export function Stat({ label, value, delta, hint }: { label: string; value: ReactNode; delta?: number | null; hint?: string }) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-line bg-panel p-5 transition hover:border-fg/20">
      <span aria-hidden className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-brand transition-transform duration-500 group-hover:scale-x-100" />
      <p className="mono text-[11px] uppercase tracking-[0.14em] text-fg/50">{label}</p>
      <p className="mt-3 text-4xl font-extrabold tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 h-5 text-xs text-fg/40">
        {delta != null && Number.isFinite(delta) ? (
          <span className={delta >= 0 ? 'text-emerald-700' : 'text-red-700'}>
            {delta >= 0 ? <TrendingUp size={13} className="inline" aria-label="up" /> : <TrendingDown size={13} className="inline" aria-label="down" />} {delta >= 1 ? `${(delta + 1).toFixed(delta >= 9 ? 0 : 1)}×` : `${Math.abs(delta * 100).toFixed(0)}%`} <span className="text-fg/40">{delta >= 1 ? 'the previous period' : 'vs previous'}</span>
          </span>
        ) : (
          hint
        )}
      </p>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('-mb-px border-b-2 px-4 py-2 text-sm transition', value === t.id ? 'border-brand text-fg' : 'border-transparent text-fg/50 hover:text-fg')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Segmented control, e.g. the 7 / 30 / 90 day range. */
export function Segmented<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-line bg-panel p-1">
      {options.map((o) => (
        <button key={String(o.value)} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx('rounded-full px-3.5 py-1.5 text-xs font-semibold transition', value === o.value ? 'bg-fg text-ink' : 'text-fg/55 hover:text-fg')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export { cx };
