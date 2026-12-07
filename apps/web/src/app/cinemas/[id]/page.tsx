import { AmenityIcon } from '@/components/Icon';
import { AMENITY_ICON } from '@/components/icon-maps';
import { MapPin } from '@/components/Icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Poster } from '@/components/Poster';
import { SectionTitle } from '@/components/Sections';
import { api, ApiError, formatPaise, formatDay, formatTime } from '@/lib/api';


async function load(id: string) {
  try { return await api.venue(id); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound(); throw e; }
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: (await load((await params).id)).name.replace(/^Demo Cinemas: /, '') };
}

export default async function CinemaPage({ params }: { params: Promise<{ id: string }> }) {
  const loaded = await load((await params).id);
  const now = Date.now();
  const v = { ...loaded, films: loaded.films.map((f) => ({ ...f, shows: f.shows.filter((s) => new Date(s.startsAt).getTime() > now) })).filter((f) => f.shows.length) };
  const days = [...new Set(v.films.flatMap((f) => f.shows.map((s) => formatDay(s.startsAt))))];
  return (
    <main id="main-content" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-fg/55"><Link href="/cinemas" className="hover:text-fg">Cinemas</Link> / {v.name.replace(/^Demo Cinemas: /, '')}</nav>
      <h1 className="font-display text-4xl font-black sm:text-5xl">{v.name.replace(/^Demo Cinemas: /, '')}</h1>
      <p className="mt-2 text-fg/65">{v.address}</p>
      <ul className="mt-4 flex flex-wrap gap-2">{v.amenities.map((a) => <li key={a} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm ring-1 ring-line"><AmenityIcon name={a} size={14} />{AMENITY_ICON[a]?.label ?? a}</li>)}</ul>
      <div className="mt-4 flex flex-wrap gap-3 text-sm">
        {v.lat != null && v.lng != null && <a href={`https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line bg-white px-4 py-2 font-semibold hover:border-fg/40"><MapPin size={15} aria-hidden className="mr-1.5 inline text-brand" />Open in Maps</a>}
        {v.cancelCutoffHours != null && <p className="rounded-full bg-emerald-50 px-4 py-2 text-emerald-800">Cancellation: {(v.cancelRefundBps ?? 0) / 100}% refund up to {v.cancelCutoffHours}h before the show</p>}
      </div>

      <section className="mt-12" aria-labelledby="playing">
        <SectionTitle kicker={days.length ? `Next ${days.length} day${days.length > 1 ? 's' : ''}` : undefined} title={<span id="playing">Now playing here</span>} />
        {!v.films.length ? <p className="rounded-3xl border border-dashed border-line bg-white/60 p-10 text-center text-fg/60">No upcoming shows. Check back soon.</p> : (
          <ul className="space-y-5">
            {v.films.map((f) => (
              <li key={f.slug} className="flex gap-5 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-5">
                <Link href={`/movies/${f.slug}`} className="hidden w-24 shrink-0 overflow-hidden rounded-xl shadow sm:block"><div className="aspect-[2/3]"><Poster title={f.title} url={f.posterUrl} genres={f.genres} className="h-full w-full" /></div></Link>
                <div className="min-w-0 flex-1">
                  <Link href={`/movies/${f.slug}`} className="font-display text-2xl font-black hover:text-brand-ink">{f.title}</Link>
                  <p className="text-sm text-fg/55">{f.certificate} · {f.genres.join(', ')}</p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {f.shows.slice(0, 12).map((s) => (
                      <li key={s.id}><Link href={`/shows/${s.id}`} className="block rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-center text-sm transition hover:-translate-y-0.5 hover:shadow">
                        <b className="block text-emerald-900">{formatTime(s.startsAt)}</b><span className="text-[11px] text-emerald-800/80">{formatDay(s.startsAt)} · {s.format.replace('_', ' ')} · {s.language}</span><span className="block text-[11px] font-semibold">{formatPaise(s.minPricePaise)}</span>
                      </Link></li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
