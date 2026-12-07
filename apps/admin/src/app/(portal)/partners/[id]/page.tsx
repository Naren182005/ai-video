'use client';

import { ArrowLeft, SkeletonDetail } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import type { AdminPartnerDetail } from '@cinekart/contracts';
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, Field, PageHeader, bpsToPct, fmtDate, inr, num, useApi, useToast } from '@cinekart/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { messageOf } from '@/lib/errors';
import { STATUS_TONE } from '@/lib/status';

type Action = 'approve' | 'reject' | 'suspend' | 'reactivate';
const COPY: Record<Action, { title: string; body: string; label: string; danger?: boolean; reason?: boolean }> = {
  approve: { title: 'Approve this company?', body: 'They will be able to schedule shows and sell tickets right away. Check the GSTIN, PAN and bank details first.', label: 'Approve' },
  reject: { title: 'Send back for corrections?', body: 'The company is asked to fix their details and submit again. Your reason is shown to them.', label: 'Send back', reason: true },
  suspend: { title: 'Suspend this company?', body: 'Their staff are signed out of selling, and no new shows can be scheduled. Existing bookings are not cancelled.', label: 'Suspend', danger: true, reason: true },
  reactivate: { title: 'Reactivate this company?', body: 'They can sign in and sell tickets again.', label: 'Reactivate' },
};

export default function PartnerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, reload, setData } = useApi(() => client.request<AdminPartnerDetail>(`/admin/partners/${id}`), [client, id]);
  const [action, setAction] = useState<Action | null>(null);
  const [bps, setBps] = useState<string | null>(null);
  const [savingBps, setSavingBps] = useState(false);

  if (error) return <Alert>{messageOf(error)}</Alert>;
  if (!data) return <SkeletonDetail />;
  const s = STATUS_TONE[data.status];
  const canAct = user?.adminRole === 'ops' || user?.adminRole === 'super_admin';

  const run = async (reason: string) => {
    if (!action) return;
    const next = await client.request<AdminPartnerDetail>(`/admin/partners/${id}/${action}`, { method: 'POST', body: JSON.stringify(reason ? { reason } : {}) });
    setData(next);
    toast.ok(`${COPY[action].label} done`);
  };

  const saveBps = async () => {
    setSavingBps(true);
    try {
      const value = bps === '' || bps === null ? null : Math.round(Number(bps) * 100);
      if (value !== null && (!Number.isFinite(value) || value < 0 || value > 5000)) throw new Error('Enter a percentage between 0 and 50');
      setData(await client.request<AdminPartnerDetail>(`/admin/partners/${id}/commission`, { method: 'PATCH', body: JSON.stringify({ commissionBps: value }) }));
      setBps(null);
      toast.ok('Commission updated');
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      setSavingBps(false);
    }
  };

  const bpsShown = bps ?? (data.commissionBps === null ? '' : String(data.commissionBps / 100));

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/partners" className="text-fg/50 hover:text-fg"><ArrowLeft size={14} aria-hidden className="mr-1 inline" />Partners</Link></p>
      <PageHeader
        title={data.brandName}
        subtitle={<><span>{data.legalName}</span> · <Badge tone={s.tone}>{s.label}</Badge></>}
        actions={canAct && (
          <>
            {data.status === 'under_review' && <><Button onClick={() => setAction('approve')}>Approve</Button><Button variant="secondary" onClick={() => setAction('reject')}>Send back</Button></>}
            {data.status === 'active' && <Button variant="danger" onClick={() => setAction('suspend')}>Suspend</Button>}
            {data.status === 'suspended' && <Button onClick={() => setAction('reactivate')}>Reactivate</Button>}
          </>
        )}
      />
      {data.statusReason && <div className="mb-5"><Alert kind="warn">Last note: {data.statusReason}</Alert></div>}
      {data.status === 'pending_kyc' && <div className="mb-5"><Alert kind="info">This company has not submitted verification details yet.</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-medium">Verification details</h2>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ['GSTIN', data.gstin], ['PAN', data.pan], ['Account holder', data.bankAccountHolder], ['IFSC', data.bankIfsc],
              ['Bank account', data.bankAccountLast4 ? `•••• ${data.bankAccountLast4}` : null], ['Submitted', data.kycSubmittedAt ? fmtDate(data.kycSubmittedAt) : null],
            ].map(([k, v]) => (
              <div key={k as string}><dt className="text-fg/45">{k}</dt><dd className="mt-0.5 font-medium">{v ?? <span className="font-normal text-fg/30">Not provided</span>}</dd></div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-fg/40">The full bank account number is stored encrypted and is never shown here. Payouts use it directly.</p>
        </Card>
        <Card>
          <h2 className="mb-3 font-medium">Owner</h2>
          <p className="font-medium">{data.owner?.name ?? '–'}</p>
          <p className="text-sm text-fg/60">{data.owner?.email}</p>
          <p className="text-sm text-fg/60">{data.owner?.phone}</p>
          <p className="mt-3 text-xs text-fg/40">{num(data.staffCount)} team {data.staffCount === 1 ? 'member' : 'members'} · joined {fmtDate(data.createdAt)}</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card><p className="text-sm text-fg/55">Sales to date</p><p className="mt-1 text-2xl font-semibold">{inr(data.stats.revenuePaise)}</p></Card>
        <Card><p className="text-sm text-fg/55">Tickets sold</p><p className="mt-1 text-2xl font-semibold">{num(data.stats.tickets)}</p></Card>
        <Card><p className="text-sm text-fg/55">Upcoming shows</p><p className="mt-1 text-2xl font-semibold">{num(data.stats.upcomingShows)}</p></Card>
      </div>

      <Card className="mt-6">
        <h2 className="mb-1 font-medium">Commission</h2>
        <p className="mb-3 text-sm text-fg/50">Share of the ticket price CineKart keeps. Leave blank to use the platform default. Currently {data.commissionBps === null ? 'the default' : bpsToPct(data.commissionBps)}.</p>
        {canAct ? (
          <div className="flex max-w-xs items-end gap-3">
            <Field label="Percent" type="number" min={0} max={50} step={0.25} value={bpsShown} onChange={(e) => setBps(e.target.value)} placeholder="Platform default" />
            <Button onClick={saveBps} loading={savingBps} disabled={bps === null}>Save</Button>
          </div>
        ) : <p className="text-sm text-fg/40">Only ops admins can change this.</p>}
      </Card>

      <h2 className="mb-3 mt-8 font-medium">Cinemas</h2>
      <DataTable rows={data.cinemas} rowKey={(c) => c.id} onRetry={reload}
        columns={[
          { header: 'Cinema', cell: (c) => c.name },
          { header: 'City', cell: (c) => c.city },
          { header: 'Screens', align: 'right', cell: (c) => c.screens },
          { header: 'Status', cell: (c) => <Badge tone={c.isActive ? 'good' : 'neutral'}>{c.isActive ? 'Open' : 'Closed'}</Badge> },
        ]} />

      {action && (
        <ConfirmDialog open title={COPY[action].title} body={COPY[action].body} confirmLabel={COPY[action].label} danger={COPY[action].danger} askReason={COPY[action].reason}
          onConfirm={run} onClose={() => setAction(null)} />
      )}
    </>
  );
}
