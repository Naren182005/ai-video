import type { InputHTMLAttributes, ReactNode } from 'react';

export function Field({ label, hint, ...props }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm">
      <span className="text-fg/70">{label}</span>
      <input {...props} className="mt-1.5 w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 outline-none transition placeholder:text-fg/35 focus:border-brand focus:ring-4 focus:ring-brand/15" />
      {hint && <span className="mt-1 block text-xs text-fg/40">{hint}</span>}
    </label>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'ok'; children: ReactNode }) {
  return (
    <p role={kind === 'error' ? 'alert' : 'status'}
      className={`rounded-xl px-3.5 py-2.5 text-sm ${kind === 'error' ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
      {children}
    </p>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-panel p-8 ${className}`}>{children}</div>;
}

export const primaryButton = 'w-full rounded-full bg-fg py-3 font-semibold text-ink transition hover:bg-brand hover:text-white disabled:opacity-40';
