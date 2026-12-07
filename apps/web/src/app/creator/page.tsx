import {
  CreatorDashboard,
  type CreatorUnlockRow,
} from '@/components/creator/CreatorDashboard';
import { CreatorStudio, type SeriesWithEpisodes } from '@/components/creator/CreatorStudio';
import { getCurrentUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function CreatorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const activeTab = tab === 'dashboard' ? 'dashboard' : 'upload';

  const { user, profile } = await getCurrentUser();
  if (!user || !profile) {
    redirect('/login?next=/creator');
  }

  if (profile.role !== 'creator' && profile.role !== 'admin') {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-[#f4efe6] sm:px-6">
        <div className="rounded-3xl border border-white/15 bg-white/5 p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-gold">Creator Access Required</p>
          <h1 className="mt-2 font-display text-2xl font-black text-white">
            You are signed in as a Viewer ({profile.role})
          </h1>
          <p className="mt-2 text-sm text-white/70">
            Only <span className="font-semibold text-white">Creator</span> or{' '}
            <span className="font-semibold text-white">Admin</span> accounts can upload series and view the Creator Studio.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="rounded-full bg-brand px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand/90"
            >
              Sign in / Create Creator Account
            </Link>
            <Link
              href="/"
              className="rounded-full border border-white/20 px-5 py-2.5 text-xs font-semibold text-white/80 hover:text-white"
            >
              ← Back to Series Feed
            </Link>
          </div>
        </div>
      </main>
    );
  }
  const supabase = await createClient();

  const { data: seriesData } = await supabase
    .from('series')
    .select('*, episodes(*)')
    .eq('creator_id', profile.id)
    .order('created_at', { ascending: false });

  const initialSeries: SeriesWithEpisodes[] = ((seriesData as SeriesWithEpisodes[]) ?? []).map(
    (s) => ({
      ...s,
      episodes: [...(s.episodes ?? [])].sort((a, b) => a.episode_number - b.episode_number),
    })
  );

  const episodeIds = initialSeries.flatMap((s) => s.episodes.map((e) => e.id));

  let unlocks: CreatorUnlockRow[] = [];
  if (episodeIds.length > 0) {
    const { data: unlockRows } = await supabase
      .from('unlocks')
      .select('id, episode_id, amount, creator_share, created_at')
      .in('episode_id', episodeIds)
      .order('created_at', { ascending: false });

    unlocks = (unlockRows as CreatorUnlockRow[]) ?? [];
  }

  const { data: payoutRows } = await supabase
    .from('payouts')
    .select('amount')
    .eq('creator_id', profile.id);

  const totalPaidOut = (payoutRows ?? []).reduce(
    (sum, p) => sum + ((p.amount as number) ?? 0),
    0
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 text-[#f4efe6] sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-gold">Creator Studio</p>
          <h1 className="mt-1 font-display text-3xl font-black text-white">
            Welcome, {profile.name}
          </h1>
          <p className="mt-1 text-sm text-white/65">
            Upload short dramas and track your 20% revenue share.
          </p>
        </div>

        <div className="flex gap-2 rounded-full border border-white/15 bg-white/5 p-1">
          <Link
            href="/creator?tab=upload"
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'upload'
                ? 'bg-gold text-night'
                : 'text-white/75 hover:text-white'
            }`}
          >
            Upload &amp; Series
          </Link>
          <Link
            href="/creator?tab=dashboard"
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'dashboard'
                ? 'bg-gold text-night'
                : 'text-white/75 hover:text-white'
            }`}
          >
            Revenue Dashboard
          </Link>
        </div>
      </div>

      {activeTab === 'dashboard' ? (
        <CreatorDashboard
          seriesList={initialSeries}
          unlocks={unlocks}
          totalPaidOut={totalPaidOut}
        />
      ) : (
        <CreatorStudio profile={profile} initialSeries={initialSeries} />
      )}
    </main>
  );
}
