import { NextResponse } from 'next/server';
import { computeRevenueSplit, getPaymentMode } from '@/lib/revenue';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      episodeId?: string;
      trxId?: string;
    };

    const episodeId = body.episodeId?.trim();
    if (!episodeId) {
      return NextResponse.json({ error: 'episodeId is required.' }, { status: 400 });
    }

    const admin = createAdminClient();

    // Load episode + parent series
    const { data: episode, error: epErr } = await admin
      .from('episodes')
      .select('id, episode_number, price_bdt, is_free, status, series:series_id(status)')
      .eq('id', episodeId)
      .single();

    if (epErr || !episode) {
      return NextResponse.json({ error: 'Episode not found.' }, { status: 404 });
    }

    const seriesStatus = Array.isArray(episode.series)
      ? episode.series[0]?.status
      : (episode.series as { status?: string } | null)?.status;

    if (episode.status !== 'approved' || seriesStatus !== 'approved') {
      return NextResponse.json({ error: 'Episode is not available.' }, { status: 400 });
    }

    if (episode.is_free || episode.episode_number <= 2) {
      return NextResponse.json({ status: 'verified', unlocked: true });
    }

    // Check if already unlocked
    const { data: existingUnlock } = await admin
      .from('unlocks')
      .select('id')
      .eq('user_id', user.id)
      .eq('episode_id', episode.id)
      .maybeSingle();

    if (existingUnlock) {
      return NextResponse.json({ status: 'verified', unlocked: true });
    }

    const mode = getPaymentMode();
    const amount = episode.price_bdt;

    if (mode === 'simulated') {
      const simTrx = `SIM-${Date.now().toString(36).toUpperCase()}`;
      const { data: payment, error: payErr } = await admin
        .from('payments')
        .insert({
          user_id: user.id,
          episode_id: episode.id,
          amount,
          method: 'simulated',
          trx_id: simTrx,
          status: 'verified',
        })
        .select('id')
        .single();

      if (payErr || !payment) {
        return NextResponse.json(
          { error: payErr?.message ?? 'Failed to record payment.' },
          { status: 500 }
        );
      }

      const { creatorShare, platformShare } = computeRevenueSplit(amount);
      const { error: unlockErr } = await admin.from('unlocks').insert({
        user_id: user.id,
        episode_id: episode.id,
        payment_id: payment.id,
        amount,
        creator_share: creatorShare,
        platform_share: platformShare,
      });

      if (unlockErr) {
        return NextResponse.json({ error: unlockErr.message }, { status: 500 });
      }

      return NextResponse.json({
        status: 'verified',
        unlocked: true,
        paymentId: payment.id,
      });
    }

    // bkash_manual mode (completed in Step 7)
    const trxId = body.trxId?.trim();
    if (!trxId) {
      return NextResponse.json(
        { error: 'Please enter your bKash TrxID.' },
        { status: 400 }
      );
    }

    const { data: payment, error: payErr } = await admin
      .from('payments')
      .insert({
        user_id: user.id,
        episode_id: episode.id,
        amount,
        method: 'bkash_manual',
        trx_id: trxId,
        status: 'pending',
      })
      .select('id')
      .single();

    if (payErr || !payment) {
      return NextResponse.json(
        { error: payErr?.message ?? 'Failed to submit bKash TrxID.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: 'pending',
      unlocked: false,
      paymentId: payment.id,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Payment error.' },
      { status: 500 }
    );
  }
}
