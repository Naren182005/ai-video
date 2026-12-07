import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { computeRevenueSplit } from '@/lib/revenue';
import { createAdminClient } from '@/lib/supabase/server';

type AdminActionBody =
  | { action: 'update_series_status'; id: string; status: 'approved' | 'rejected' }
  | { action: 'update_episode_status'; id: string; status: 'approved' | 'rejected' }
  | { action: 'delete_series'; id: string }
  | { action: 'delete_episode'; id: string }
  | { action: 'verify_payment'; id: string }
  | { action: 'reject_payment'; id: string }
  | { action: 'mark_payout_paid'; creatorId: string; amount: number; note?: string };

export async function POST(request: Request) {
  try {
    const { user, profile } = await getCurrentUser();
    if (!user || !profile || profile.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as AdminActionBody | null;
    if (!body || !('action' in body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const admin = createAdminClient();

    if (body.action === 'update_series_status') {
      const { error } = await admin
        .from('series')
        .update({ status: body.status })
        .eq('id', body.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'update_episode_status') {
      const { error } = await admin
        .from('episodes')
        .update({ status: body.status })
        .eq('id', body.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'delete_series') {
      const { data: eps } = await admin
        .from('episodes')
        .select('video_url, video_source')
        .eq('series_id', body.id);

      const storagePaths = (eps ?? [])
        .filter((e) => e.video_source === 'storage' && e.video_url)
        .map((e) => e.video_url as string);

      if (storagePaths.length > 0) {
        await admin.storage.from('videos').remove(storagePaths);
      }

      const { error } = await admin.from('series').delete().eq('id', body.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'delete_episode') {
      const { data: ep } = await admin
        .from('episodes')
        .select('video_url, video_source')
        .eq('id', body.id)
        .single();

      if (ep?.video_source === 'storage' && ep.video_url) {
        await admin.storage.from('videos').remove([ep.video_url as string]);
      }

      const { error } = await admin.from('episodes').delete().eq('id', body.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'verify_payment') {
      const { data: payment, error: fetchErr } = await admin
        .from('payments')
        .select('*')
        .eq('id', body.id)
        .single();

      if (fetchErr || !payment) {
        return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
      }

      const { error: updErr } = await admin
        .from('payments')
        .update({ status: 'verified' })
        .eq('id', body.id);

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }

      // Create unlock row with 20/80 split if not already unlocked
      const { data: existingUnlock } = await admin
        .from('unlocks')
        .select('id')
        .eq('user_id', payment.user_id)
        .eq('episode_id', payment.episode_id)
        .maybeSingle();

      if (!existingUnlock) {
        const { creatorShare, platformShare } = computeRevenueSplit(payment.amount);
        const { error: unlockErr } = await admin.from('unlocks').insert({
          user_id: payment.user_id,
          episode_id: payment.episode_id,
          payment_id: payment.id,
          amount: payment.amount,
          creator_share: creatorShare,
          platform_share: platformShare,
        });
        if (unlockErr) {
          return NextResponse.json({ error: unlockErr.message }, { status: 500 });
        }
      }

      return NextResponse.json({ ok: true });
    }

    if (body.action === 'reject_payment') {
      const { error } = await admin
        .from('payments')
        .update({ status: 'rejected' })
        .eq('id', body.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'mark_payout_paid') {
      const amount = Math.round(Number(body.amount) || 0);
      if (amount <= 0) {
        return NextResponse.json({ error: 'Amount must be greater than 0.' }, { status: 400 });
      }

      const { error } = await admin.from('payouts').insert({
        creator_id: body.creatorId,
        amount,
        note: body.note?.trim() || 'Manual monthly payout',
        paid_by: user.id,
      });

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Admin action failed.' },
      { status: 500 }
    );
  }
}
