import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UnlockCheckout } from '@/components/watch/UnlockCheckout';
import { getCurrentUser } from '@/lib/auth';
import { getPaymentMode } from '@/lib/revenue';
import { createClient } from '@/lib/supabase/server';
import { getPlayableUrl } from '@/lib/video';
import type { Episode, Series } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function WatchEpisodePage({
  params,
}: {
  params: Promise<{ episodeId: string }>;
}) {
  const { episodeId } = await params;
  const { user } = await getCurrentUser();
  const supabase = await createClient();

  const { data: epData } = await supabase
    .from('episodes')
    .select('*, series(*)')
    .eq('id', episodeId)
    .eq('status', 'approved')
    .single();

  if (!epData || !epData.series || epData.series.status !== 'approved') {
    notFound();
  }

  const episode = epData as Episode & { series: Series };
  const access = await getPlayableUrl(episode, user);
  const paymentMode = getPaymentMode();
  const platformBkashNumber =
    process.env.NEXT_PUBLIC_PLATFORM_BKASH_NUMBER ?? '01700000000';

  let hasPendingPayment = false;
  if (!access.unlocked && user) {
    const { data: pendingPay } = await supabase
      .from('payments')
      .select('id')
      .eq('user_id', user.id)
      .eq('episode_id', episode.id)
      .eq('status', 'pending')
      .maybeSingle();
    hasPendingPayment = Boolean(pendingPay);
  }

  // Fetch adjacent approved episodes for Next / Prev navigation
  const { data: siblingRows } = await supabase
    .from('episodes')
    .select('id, episode_number, title')
    .eq('series_id', episode.series_id)
    .eq('status', 'approved')
    .order('episode_number', { ascending: true });

  const siblings = siblingRows ?? [];
  const currentIdx = siblings.findIndex((s) => s.id === episode.id);
  const prevEp = currentIdx > 0 ? siblings[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < siblings.length - 1
      ? siblings[currentIdx + 1]
      : null;

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-night px-4 py-8 text-[#f4efe6] sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
        <Link href={`/series/${episode.series_id}`} className="hover:text-gold">
          ← {episode.series.title}
        </Link>
        <span className="font-mono uppercase tracking-wider text-gold">
          Episode {episode.episode_number}
        </span>
      </div>

      <h1 className="mt-3 font-display text-2xl font-black text-white sm:text-3xl">
        {episode.title}
      </h1>

      {/* Player or Locked Gate */}
      <div className="mt-5 overflow-hidden rounded-3xl border border-white/10 bg-black">
        {access.unlocked && access.playableUrl ? (
          access.embedKind === 'iframe' ? (
            <div className="aspect-video w-full">
              <iframe
                src={access.playableUrl}
                title={episode.title}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <video
              src={access.playableUrl}
              controls
              playsInline
              className="aspect-video w-full bg-black"
            />
          )
        ) : access.unlocked ? (
          <div className="flex aspect-video flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-semibold text-brand">
              Video URL could not be loaded.
            </p>
            <p className="mt-1 text-xs text-white/55">
              Please verify the storage file or video URL in Creator Studio.
            </p>
          </div>
        ) : (
          <div className="flex aspect-video flex-col items-center justify-center bg-gradient-to-b from-night to-black p-8 text-center">
            <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-300">
              Locked Episode
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-white">
              Unlock Episode {episode.episode_number} for ৳{episode.price_bdt}
            </h2>
            <p className="mt-2 max-w-md text-xs text-white/65">
              20% of your unlock payment goes directly to the creator of {episode.series.title}.
            </p>

            {!user ? (
              <Link
                href={`/login?next=/watch/${episode.id}`}
                className="mt-6 rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand/90"
              >
                Sign in to Unlock
              </Link>
            ) : (
              <UnlockCheckout
                episodeId={episode.id}
                priceBdt={episode.price_bdt}
                paymentMode={paymentMode}
                platformBkashNumber={platformBkashNumber}
                hasPendingPayment={hasPendingPayment}
              />
            )}
          </div>
        )}
      </div>

      {/* Prev / Next Episode Navigation */}
      <div className="mt-6 flex items-center justify-between gap-4">
        {prevEp ? (
          <Link
            href={`/watch/${prevEp.id}`}
            className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/80 hover:border-gold hover:text-gold"
          >
            ← Ep {prevEp.episode_number}: {prevEp.title}
          </Link>
        ) : (
          <span />
        )}
        {nextEp ? (
          <Link
            href={`/watch/${nextEp.id}`}
            className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/80 hover:border-gold hover:text-gold"
          >
            Ep {nextEp.episode_number}: {nextEp.title} →
          </Link>
        ) : (
          <span />
        )}
      </div>
    </main>
  );
}
