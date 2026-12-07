import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { Episode, Series } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function SeriesDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await getCurrentUser();
  const supabase = await createClient();

  const { data: seriesData } = await supabase
    .from('series')
    .select('*, profiles(id, name)')
    .eq('id', id)
    .eq('status', 'approved')
    .single();

  if (!seriesData) {
    notFound();
  }

  const series = seriesData as Series;

  const { data: episodesData } = await supabase
    .from('episodes')
    .select('id, series_id, episode_number, title, price_bdt, is_free, status, created_at')
    .eq('series_id', series.id)
    .eq('status', 'approved')
    .order('episode_number', { ascending: true });

  const episodes = (episodesData ?? []) as Omit<Episode, 'video_url' | 'video_source'>[];

  let unlockedIds = new Set<string>();
  if (user && episodes.length > 0) {
    const { data: unlockRows } = await supabase
      .from('unlocks')
      .select('episode_id')
      .eq('user_id', user.id)
      .in(
        'episode_id',
        episodes.map((e) => e.id)
      );
    unlockedIds = new Set((unlockRows ?? []).map((u) => u.episode_id as string));
  }

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-night px-4 py-8 text-[#f4efe6] sm:px-6">
      <Link href="/" className="text-xs font-semibold text-gold hover:underline">
        ← Back to Series Feed
      </Link>

      {/* Series Header */}
      <div className="mt-5 grid gap-6 rounded-3xl border border-white/15 bg-white/[0.06] p-5 sm:grid-cols-[240px_1fr] sm:p-6">
        <div className="aspect-[16/10] overflow-hidden rounded-2xl bg-black/40 sm:aspect-[3/4]">
          {series.thumbnail_url ? (
            <img
              src={series.thumbnail_url}
              alt={series.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-white/40">
              No thumbnail
            </div>
          )}
        </div>
        <div className="flex flex-col justify-center">
          <p className="font-mono text-[11px] uppercase tracking-widest text-gold">
            Short Drama Series
          </p>
          <h1 className="mt-2 font-display text-3xl font-black text-white">
            {series.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/75">
            {series.description}
          </p>
          <p className="mt-4 text-xs text-white/50">
            By <span className="font-semibold text-white/80">{series.profiles?.name ?? 'Creator'}</span> · {episodes.length} approved episode{episodes.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Episode List */}
      <section className="mt-8">
        <h2 className="font-display text-xl font-bold text-white">Episodes</h2>
        {episodes.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/55">
            No approved episodes in this series yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {episodes.map((ep) => {
              const isFree = ep.is_free || ep.episode_number <= 2;
              const isUnlocked = isFree || unlockedIds.has(ep.id);

              return (
                <li key={ep.id}>
                  <Link
                    href={`/watch/${ep.id}`}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3.5 transition hover:border-gold hover:bg-white/10"
                  >
                    <div className="flex items-center gap-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand font-mono text-xs font-bold text-white">
                        {String(ep.episode_number).padStart(2, '0')}
                      </span>
                      <div>
                        <p className="font-semibold text-white">{ep.title}</p>
                        <p className="text-xs text-white/65">
                          Episode {ep.episode_number}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {isFree ? (
                        <span className="rounded-full bg-emerald-400 px-3 py-1 text-xs font-bold text-night">
                          Free
                        </span>
                      ) : isUnlocked ? (
                        <span className="rounded-full bg-sky-400 px-3 py-1 text-xs font-bold text-night">
                          Unlocked
                        </span>
                      ) : (
                        <span className="rounded-full bg-gold px-3 py-1 text-xs font-bold text-night">
                          Locked · ৳{ep.price_bdt}
                        </span>
                      )}
                      <span className="text-xs font-bold text-gold">
                        {isUnlocked ? 'Watch →' : 'Unlock →'}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
