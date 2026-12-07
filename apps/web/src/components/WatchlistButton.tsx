'use client';

import { useWatchlist } from './Providers';

/** Heart toggle. On coming-soon films it reads as "Remind me". */
export function WatchlistButton({ slug, label, className = '' }: { slug: string; label?: 'remind' | 'save'; className?: string }) {
  const { has, toggle } = useWatchlist();
  const on = has(slug);
  const text = label === 'remind' ? (on ? 'Reminder set' : 'Remind me') : on ? 'Saved' : 'Save';
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label ? undefined : on ? 'Remove from your list' : 'Save to your list'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); void toggle(slug); }}
      className={`group/heart inline-flex items-center gap-2 transition active:scale-95 ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden className={`transition ${on ? 'animate-pop text-brand' : 'text-fg/60 group-hover/heart:text-brand'}`}>
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c1.9 0 3.3 1 4 2.3h4C14.7 6 16.1 5 18 5c3.3 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      {label && <span className="text-sm font-medium">{text}</span>}
    </button>
  );
}
