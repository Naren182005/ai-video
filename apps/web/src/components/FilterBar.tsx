'use client';

import { ChevronDown, X } from '@/components/Icon';

import type { MovieFacets } from '@cinekart/contracts';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

const SORTS = [
  { v: 'popular', l: 'Most popular' },
  { v: 'rating', l: 'Highest rated' },
  { v: 'newest', l: 'Newest' },
  { v: 'az', l: 'A to Z' },
];

function Pills({ label, options, value, onPick }: { label: string; options: string[]; value: string | null; onPick: (v: string | null) => void }) {
  if (!options.length) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="hidden w-20 shrink-0 text-xs font-semibold uppercase tracking-wider text-fg/45 sm:block">{label}</span>
      <div role="group" aria-label={label} className="no-scrollbar flex gap-1.5 overflow-x-auto py-1">
        {options.map((o) => {
          const on = value === o;
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => onPick(on ? null : o)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-95 ${on ? 'border-fg bg-fg text-white shadow' : 'border-line bg-white hover:border-fg/40'}`}>
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** All browse state lives in the URL, so a filtered view can be shared, bookmarked, and survives refresh. */
export function FilterBar({ facets, total }: { facets: MovieFacets; total: number }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.get('q') ?? '');

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('mood' in patch) && ('genre' in patch)) next.delete('mood');
    start(() => router.replace(`${path}?${next.toString()}`, { scroll: false }));
  };

  useEffect(() => {
    if (q === (params.get('q') ?? '')) return;
    const t = setTimeout(() => set({ q: q.trim() || null }), 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = params.get('status') === 'coming_soon' ? 'coming_soon' : 'now_showing';
  const active = ['language', 'format', 'certificate', 'genre', 'minRating', 'q'].filter((k) => params.get(k));

  const [open, setOpen] = useState(false);
  const clear = () => { setQ(""); set({ language: null, format: null, certificate: null, genre: null, minRating: null, q: null, mood: null }); };
  const chips = [["language", params.get("language")], ["format", params.get("format")], ["certificate", params.get("certificate")], ["genre", params.get("genre")], ["minRating", params.get("minRating") ? params.get("minRating") + "+ stars" : null]] as const;

  return (
    <div>
      <div className="sticky top-16 z-30 -mx-4 border-b border-line bg-ink/90 px-4 py-2.5 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border sm:bg-white/90 sm:px-4 sm:shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="tablist" aria-label="Status" className="flex rounded-full bg-fg/5 p-1">
            {([["now_showing", "Now showing"], ["coming_soon", "Coming soon"]] as const).map(([v, l]) => (
              <button key={v} role="tab" aria-selected={status === v} onClick={() => set({ status: v === "now_showing" ? null : v })}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${status === v ? "bg-white shadow" : "text-fg/60 hover:text-fg"}`}>{l}</button>
            ))}
          </div>
          <label className="relative min-w-[140px] flex-1 sm:max-w-xs">
            <span className="sr-only">Search by title</span>
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-fg/40" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Search by title" className="w-full rounded-full border border-line bg-white py-2 pl-9 pr-3 text-sm focus:border-fg/40 focus:outline-none" />
          </label>
          <button type="button" aria-expanded={open} aria-controls="filter-panel" onClick={() => setOpen((o) => !o)} className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${open ? "border-fg bg-fg text-white" : "border-line bg-white hover:border-fg/40"}`}>
            Filters{active.length > 0 && <span className="rounded-full bg-brand px-1.5 text-xs text-white">{active.length}</span>}<ChevronDown size={15} aria-hidden className={`transition ${open ? "rotate-180" : ""}`} />
          </button>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <span className="hidden text-fg/50 sm:inline">Sort</span>
            <select value={params.get("sort") ?? "popular"} onChange={(e) => set({ sort: e.target.value === "popular" ? null : e.target.value })} className="rounded-full border border-line bg-white px-3 py-1.5 font-medium focus:outline-none">
              {SORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </select>
          </label>
        </div>
        {open && (
          <div id="filter-panel" className="mt-2 max-h-[55vh] space-y-1 overflow-y-auto border-t border-line pt-2">
            <Pills label="Language" options={facets.languages} value={params.get("language")} onPick={(v) => set({ language: v })} />
            <Pills label="Genre" options={facets.genres} value={params.get("genre")?.includes(",") ? null : params.get("genre")} onPick={(v) => set({ genre: v, mood: null })} />
            <Pills label="Format" options={facets.formats} value={params.get("format")} onPick={(v) => set({ format: v })} />
            <Pills label="Rated" options={facets.certificates} value={params.get("certificate")} onPick={(v) => set({ certificate: v })} />
            <Pills label="Rating" options={["3+", "4+"]} value={params.get("minRating") ? `${params.get("minRating")}+` : null} onPick={(v) => set({ minRating: v ? v.replace("+", "") : null })} />
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-fg/60" aria-live="polite">
        <span className={pending ? "animate-pulse" : ""}>{pending ? "Updating…" : `${total} film${total === 1 ? "" : "s"}`}</span>
        {chips.filter(([, v]) => v).map(([k, v]) => (
          <button key={k} onClick={() => set({ [k]: null })} className="rounded-full bg-fg/8 bg-white px-2.5 py-0.5 font-medium text-fg ring-1 ring-line hover:ring-fg/40" aria-label={`Remove filter ${v}`}>{v} <X size={12} aria-hidden className="ml-0.5 inline" /></button>
        ))}
        {active.length > 0 && <button onClick={clear} className="font-semibold text-brand-ink hover:underline">Clear all</button>}
      </div>
    </div>
  );
}
