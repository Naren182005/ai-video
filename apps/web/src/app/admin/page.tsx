import {
  AdminConsole,
  type AdminCreatorSummary,
  type AdminEpisodeRow,
  type AdminPaymentRow,
  type AdminSeriesRow,
} from '@/components/admin/AdminConsole';
import { getCurrentUser } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const { user, profile } = await getCurrentUser();
  if (!user || !profile) {
    redirect('/login?next=/admin');
  }

  if (profile.role !== 'admin') {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-[#f4efe6] sm:px-6">
        <div className="rounded-3xl border border-white/15 bg-white/5 p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-gold">Admin Access Required</p>
          <h1 className="mt-2 font-display text-2xl font-black text-white">
            Your role is &ldquo;{profile.role}&rdquo;
          </h1>
          <p className="mt-2 text-sm text-white/70">
            To promote this account to Admin, run this SQL in your Supabase SQL Editor and refresh:
          </p>
          <pre className="mt-4 overflow-x-auto rounded-2xl border border-white/15 bg-black/50 p-4 font-mono text-xs text-gold">
            {`update public.profiles set role = 'admin' where id = '${user.id}';`}
          </pre>
          <div className="mt-6">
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
  const admin = createAdminClient();

  const [
    { data: allSeries },
    { data: allEpisodes },
    { data: payments },
    { data: creators },
    { data: seriesCreators },
    { data: unlocks },
    { data: payouts },
  ] = await Promise.all([
    admin
      .from('series')
      .select('*, profiles(id, name)')
      .order('created_at', { ascending: false }),
    admin
      .from('episodes')
      .select('*, series:series_id(id, title)')
      .order('created_at', { ascending: false }),
    admin
      .from('payments')
      .select('*, profiles(id, name), episodes:episode_id(id, episode_number, title, series:series_id(title))')
      .order('created_at', { ascending: false }),
    admin
      .from('profiles')
      .select('id, name, bkash_number')
      .eq('role', 'creator')
      .order('created_at', { ascending: false }),
    admin.from('series').select('id, creator_id, episodes(id)'),
    admin.from('unlocks').select('id, episode_id, amount, creator_share, platform_share'),
    admin.from('payouts').select('creator_id, amount'),
  ]);

  // Map episodeId -> creatorId
  const episodeToCreator = new Map<string, string>();
  for (const s of seriesCreators ?? []) {
    const eps = (s.episodes as { id: string }[] | null) ?? [];
    for (const ep of eps) {
      episodeToCreator.set(ep.id, s.creator_id as string);
    }
  }

  const earnedByCreator = new Map<string, number>();
  for (const u of unlocks ?? []) {
    const cId = episodeToCreator.get(u.episode_id as string);
    if (cId) {
      earnedByCreator.set(
        cId,
        (earnedByCreator.get(cId) ?? 0) + ((u.creator_share as number) ?? 0)
      );
    }
  }

  const paidByCreator = new Map<string, number>();
  for (const p of payouts ?? []) {
    const cId = p.creator_id as string;
    paidByCreator.set(cId, (paidByCreator.get(cId) ?? 0) + ((p.amount as number) ?? 0));
  }

  const creatorSummaries: AdminCreatorSummary[] = (creators ?? []).map((c) => {
    const totalEarned = earnedByCreator.get(c.id as string) ?? 0;
    const totalPaid = paidByCreator.get(c.id as string) ?? 0;
    return {
      id: c.id as string,
      name: (c.name as string) || 'Creator',
      bkash_number: (c.bkash_number as string | null) ?? null,
      totalEarned,
      totalPaid,
      unpaidBalance: Math.max(0, totalEarned - totalPaid),
    };
  });

  const unlockRows = unlocks ?? [];
  const revenueSummary = {
    totalUnlocks: unlockRows.length,
    grossRevenue: unlockRows.reduce((s, u) => s + ((u.amount as number) ?? 0), 0),
    creatorShareTotal: unlockRows.reduce((s, u) => s + ((u.creator_share as number) ?? 0), 0),
    platformShareTotal: unlockRows.reduce((s, u) => s + ((u.platform_share as number) ?? 0), 0),
    totalPaidOut: (payouts ?? []).reduce((s, p) => s + ((p.amount as number) ?? 0), 0),
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 text-[#f4efe6] sm:px-6">
      <div className="mb-8 border-b border-white/10 pb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-gold">Admin Panel</p>
        <h1 className="mt-1 font-display text-3xl font-black text-white">
          Platform Operations ({profile.name})
        </h1>
        <p className="mt-1 text-sm text-white/65">
          Approve content, verify bKash TrxIDs, and manage monthly creator payouts.
        </p>
      </div>

      <AdminConsole
        allSeries={(allSeries as AdminSeriesRow[]) ?? []}
        allEpisodes={(allEpisodes as AdminEpisodeRow[]) ?? []}
        payments={(payments as AdminPaymentRow[]) ?? []}
        creators={creatorSummaries}
        revenueSummary={revenueSummary}
      />
    </main>
  );
}
