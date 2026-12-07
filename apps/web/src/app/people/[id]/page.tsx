import { ArrowLeft } from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PersonReviews } from '@/components/PersonReviews';
import { PosterCard } from '@/components/PosterCard';
import { Stars } from '@/components/fx';
import { SectionTitle } from '@/components/Sections';
import { api, ApiError } from '@/lib/api';

const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const ROLE: Record<string, string> = { cast: 'Actor', director: 'Director', writer: 'Writer', music: 'Music director', cinematography: 'Cinematographer', editor: 'Editor' };

async function load(id: string) {
  try { return await Promise.all([api.person(id), api.personReviews(id)]); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound(); throw e; }
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [p] = await load((await params).id);
  return { title: p.name, description: p.bio ?? undefined };
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const [p, reviews] = await load((await params).id);
  const total = Math.max(1, p.rating.count);
  const born = p.birthDate ? new Date(p.birthDate + 'T00:00:00') : null;
  const age = born ? Math.floor((Date.now() - born.getTime()) / 31_557_600_000) : null;
  const films = [...new Map(p.filmography.map((f) => [f.slug, f])).values()];
  return (
    <main id="main-content" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="flex flex-col items-center gap-6 sm:flex-row sm:items-end">
        <span className="grid size-36 shrink-0 place-items-center overflow-hidden rounded-full font-display text-5xl font-black text-white shadow-xl ring-4 ring-white" style={{ background: `linear-gradient(140deg, hsl(${hue(p.name)} 60% 55%), hsl(${(hue(p.name) + 50) % 360} 55% 35%))` }}>
          {p.photoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.photoUrl} alt="" className="size-full object-cover" /> : p.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
        </span>
        <div className="text-center sm:text-left">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-ink">{p.roles.map((r) => ROLE[r] ?? r).join(' · ') || 'Film'}</p>
          <h1 className="font-display text-4xl font-black sm:text-6xl">{p.name}</h1>
          {p.rating.avg && <p className="mt-2 flex items-center justify-center gap-2 sm:justify-start"><Stars value={p.rating.avg} size={18} /><b>{p.rating.avg.toFixed(1)}</b><span className="text-sm text-fg/55">{p.rating.count} fan rating{p.rating.count === 1 ? '' : 's'}</span></p>}
        </div>
      </header>

      <section className="mt-10 grid gap-8 md:grid-cols-[1.4fr_1fr]" aria-labelledby="about">
        <div>
          <h2 id="about" className="font-display text-2xl font-black">About</h2>
          <p className="mt-2 text-lg leading-relaxed text-fg/80">{p.bio ?? 'No biography yet.'}</p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line text-sm">
          {born && <div className="bg-white px-4 py-3"><dt className="text-xs uppercase tracking-wider text-fg/45">Born</dt><dd className="mt-0.5 font-semibold">{born.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{age ? ` (${age})` : ''}</dd></div>}
          {p.birthPlace && <div className="bg-white px-4 py-3"><dt className="text-xs uppercase tracking-wider text-fg/45">Birthplace</dt><dd className="mt-0.5 font-semibold">{p.birthPlace}</dd></div>}
          <div className="bg-white px-4 py-3"><dt className="text-xs uppercase tracking-wider text-fg/45">Films here</dt><dd className="mt-0.5 font-semibold">{films.length}</dd></div>
          <div className="bg-white px-4 py-3"><dt className="text-xs uppercase tracking-wider text-fg/45">Known as</dt><dd className="mt-0.5 font-semibold">{p.roles.map((r) => ROLE[r] ?? r).join(', ') || '–'}</dd></div>
        </dl>
      </section>

      {films.length > 0 && (
        <section className="mt-14" aria-labelledby="films">
          <SectionTitle kicker="Filmography" title={<span id="films">In cinemas</span>} />
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {films.map((f) => (
              <li key={f.slug}>
                <PosterCard movie={f} city="bengaluru" soon={f.status === 'coming_soon'} />
                <p className="mt-1 text-xs text-fg/55">{ROLE[f.role] ?? f.role}{f.character ? ` · as ${f.character}` : ''}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-16" aria-labelledby="fans">
        <SectionTitle kicker="Fan ratings" title={<span id="fans">What fans say</span>} />
        {p.rating.count > 0 && (
          <div className="mb-6 max-w-sm space-y-1.5 text-sm">
            {[5, 4, 3, 2, 1].map((n) => <div key={n} className="flex items-center gap-2"><span className="w-3">{n}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-fg/10"><span className="block h-full rounded-full bg-gold" style={{ width: `${(p.rating.distribution[n - 1]! / total) * 100}%` }} /></span><span className="w-5 text-right text-fg/50">{p.rating.distribution[n - 1]}</span></div>)}
          </div>
        )}
        <PersonReviews personId={p.id} name={p.name} items={reviews.items} />
      </section>
      <p className="mt-10 text-sm text-fg/50"><Link href="/movies" className="hover:underline"><ArrowLeft size={14} aria-hidden className="mr-1 inline" />Back to films</Link></p>
    </main>
  );
}
