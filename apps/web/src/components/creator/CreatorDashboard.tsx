import type { SeriesWithEpisodes } from './CreatorStudio';

export interface CreatorUnlockRow {
  id: string;
  episode_id: string;
  amount: number;
  creator_share: number;
  created_at: string;
}

interface CreatorDashboardProps {
  seriesList: SeriesWithEpisodes[];
  unlocks: CreatorUnlockRow[];
  totalPaidOut: number;
}

export function CreatorDashboard({
  seriesList,
  unlocks,
  totalPaidOut,
}: CreatorDashboardProps) {
  const episodeMap = new Map<
    string,
    {
      episodeNumber: number;
      episodeTitle: string;
      seriesId: string;
      seriesTitle: string;
    }
  >();

  for (const s of seriesList) {
    for (const ep of s.episodes) {
      episodeMap.set(ep.id, {
        episodeNumber: ep.episode_number,
        episodeTitle: ep.title,
        seriesId: s.id,
        seriesTitle: s.title,
      });
    }
  }

  const totalUnlocks = unlocks.length;
  const totalRevenue = unlocks.reduce((sum, u) => sum + u.amount, 0);
  const totalCreatorShare = unlocks.reduce((sum, u) => sum + u.creator_share, 0);
  const unpaidBalance = Math.max(0, totalCreatorShare - totalPaidOut);

  // Per-series breakdown
  const seriesStats = seriesList.map((s) => {
    const epIds = new Set(s.episodes.map((e) => e.id));
    const rows = unlocks.filter((u) => epIds.has(u.episode_id));
    return {
      id: s.id,
      title: s.title,
      unlocks: rows.length,
      revenue: rows.reduce((sum, r) => sum + r.amount, 0),
      creatorShare: rows.reduce((sum, r) => sum + r.creator_share, 0),
    };
  });

  // Per-episode breakdown (only episodes with unlocks or paid episodes)
  const episodeStats = seriesList.flatMap((s) =>
    s.episodes.map((ep) => {
      const rows = unlocks.filter((u) => u.episode_id === ep.id);
      return {
        id: ep.id,
        seriesTitle: s.title,
        episodeNumber: ep.episode_number,
        title: ep.title,
        isFree: ep.is_free || ep.episode_number <= 2,
        unlocks: rows.length,
        revenue: rows.reduce((sum, r) => sum + r.amount, 0),
        creatorShare: rows.reduce((sum, r) => sum + r.creator_share, 0),
      };
    })
  );

  const recentUnlocks = unlocks.slice(0, 20);

  return (
    <div className="space-y-8">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-xs uppercase tracking-wider text-white/50">Total Unlocks</p>
          <p className="mt-2 font-display text-3xl font-black text-white">{totalUnlocks}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-xs uppercase tracking-wider text-white/50">Gross Revenue</p>
          <p className="mt-2 font-display text-3xl font-black text-white">৳{totalRevenue}</p>
        </div>
        <div className="rounded-2xl border border-gold/30 bg-gold/10 p-5">
          <p className="text-xs uppercase tracking-wider text-gold">Your Share (20%)</p>
          <p className="mt-2 font-display text-3xl font-black text-gold">৳{totalCreatorShare}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-xs uppercase tracking-wider text-white/50">Unpaid Balance</p>
          <p className="mt-2 font-display text-3xl font-black text-emerald-300">৳{unpaidBalance}</p>
          <p className="mt-1 text-[11px] text-white/45">Paid out: ৳{totalPaidOut}</p>
        </div>
      </div>

      {/* Per-Series Breakdown */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
        <h2 className="font-display text-lg font-bold text-white">Per-Series Breakdown</h2>
        {seriesStats.length === 0 ? (
          <p className="mt-3 text-sm text-white/55">No series yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                  <th className="pb-2.5 pr-4">Series</th>
                  <th className="pb-2.5 pr-4">Unlocks</th>
                  <th className="pb-2.5 pr-4">Gross</th>
                  <th className="pb-2.5">Your Share (20%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {seriesStats.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 pr-4 font-medium text-white">{row.title}</td>
                    <td className="py-3 pr-4 text-white/80">{row.unlocks}</td>
                    <td className="py-3 pr-4 text-white/80">৳{row.revenue}</td>
                    <td className="py-3 font-semibold text-gold">৳{row.creatorShare}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Per-Episode Breakdown */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
        <h2 className="font-display text-lg font-bold text-white">Per-Episode Breakdown</h2>
        {episodeStats.length === 0 ? (
          <p className="mt-3 text-sm text-white/55">No episodes yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                  <th className="pb-2.5 pr-4">Series</th>
                  <th className="pb-2.5 pr-4">Episode</th>
                  <th className="pb-2.5 pr-4">Unlocks</th>
                  <th className="pb-2.5 pr-4">Gross</th>
                  <th className="pb-2.5">Your Share (20%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {episodeStats.map((ep) => (
                  <tr key={ep.id}>
                    <td className="py-2.5 pr-4 text-white/75">{ep.seriesTitle}</td>
                    <td className="py-2.5 pr-4 font-medium text-white">
                      Ep {ep.episodeNumber}: {ep.title}
                      {ep.isFree && (
                        <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                          Free
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-white/80">{ep.unlocks}</td>
                    <td className="py-2.5 pr-4 text-white/80">৳{ep.revenue}</td>
                    <td className="py-2.5 font-semibold text-gold">৳{ep.creatorShare}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Unlocks (no user personal data) */}
      <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
        <h2 className="font-display text-lg font-bold text-white">Recent Unlocks</h2>
        <p className="mt-1 text-xs text-white/50">
          Viewer personal details are hidden for privacy.
        </p>
        {recentUnlocks.length === 0 ? (
          <p className="mt-4 text-sm text-white/55">No paid unlocks recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase text-white/50">
                  <th className="pb-2.5 pr-4">Date</th>
                  <th className="pb-2.5 pr-4">Series</th>
                  <th className="pb-2.5 pr-4">Episode</th>
                  <th className="pb-2.5 pr-4">Amount</th>
                  <th className="pb-2.5">Creator Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {recentUnlocks.map((u) => {
                  const meta = episodeMap.get(u.episode_id);
                  return (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-white/60">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pr-4 text-white/80">
                        {meta?.seriesTitle ?? 'Series'}
                      </td>
                      <td className="py-2.5 pr-4 text-white">
                        {meta ? `Ep ${meta.episodeNumber}: ${meta.episodeTitle}` : 'Episode'}
                      </td>
                      <td className="py-2.5 pr-4 text-white/80">৳{u.amount}</td>
                      <td className="py-2.5 font-semibold text-gold">৳{u.creator_share}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
