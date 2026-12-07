'use client';

import { useAuth } from '@cinekart/auth-client';
import type { PartnerProfile } from '@cinekart/contracts';
import { Alert, Badge, Button, Card, Field, PageHeader, fmtDate, useApi, useToast, SkeletonDetail } from '@cinekart/ui';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

export default function VerificationPage() {
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, setData } = useApi(() => client.request<PartnerProfile>('/partner/profile'), [client]);
  const [form, setForm] = useState({ gstin: '', pan: '', bankAccountHolder: '', bankIfsc: '', bankAccountNumber: '', confirmAccount: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (error) return <Alert>{messageOf(error)}</Alert>;
  if (!data) return <SkeletonDetail />;
  if (user?.partner?.staffRole !== 'owner') return <Alert kind="info">Only the company owner can manage verification.</Alert>;

  const editable = data.status === 'pending_kyc';
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (form.bankAccountNumber !== form.confirmAccount) return setErr('The two account numbers do not match.');
    setBusy(true);
    try {
      const { confirmAccount: _c, ...body } = form;
      setData(await client.request<PartnerProfile>('/partner/kyc', { method: 'POST', body: JSON.stringify(body) }));
      toast.ok('Submitted for review');
      // Refresh the session so the banner and status update.
      await client.refresh();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  const tone = { pending_kyc: 'warn', under_review: 'info', active: 'good', suspended: 'bad' } as const;
  const label = { pending_kyc: 'Not verified', under_review: 'Under review', active: 'Verified', suspended: 'Suspended' } as const;

  return (
    <>
      <PageHeader title="Company verification" subtitle={<>{data.legalName} · <Badge tone={tone[data.status]}>{label[data.status]}</Badge></>} />
      {data.statusReason && data.status === 'pending_kyc' && <div className="mb-5"><Alert kind="warn">We sent your details back: {data.statusReason}. Please correct them and submit again.</Alert></div>}
      {data.status === 'suspended' && <div className="mb-5"><Alert>Your company is suspended{data.statusReason ? `: ${data.statusReason}` : ''}. Contact CineKart support.</Alert></div>}

      {editable ? (
        <Card className="max-w-2xl">
          <p className="mb-5 text-sm text-fg/60">We need these to verify your company and pay out your ticket sales. Bank details are encrypted and never shown again in full.</p>
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label="GSTIN" required maxLength={15} placeholder="29ABCDE1234F1Z5" value={form.gstin} onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))} defaultValue={undefined} />
            <Field label="PAN" required maxLength={10} placeholder="ABCDE1234F" value={form.pan} onChange={(e) => setForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))} />
            <Field className="sm:col-span-2" label="Bank account holder name" required value={form.bankAccountHolder} onChange={set('bankAccountHolder')} hint="Exactly as on the bank account" />
            <Field label="IFSC" required maxLength={11} placeholder="HDFC0001234" value={form.bankIfsc} onChange={(e) => setForm((f) => ({ ...f, bankIfsc: e.target.value.toUpperCase() }))} />
            <span />
            <Field label="Account number" required inputMode="numeric" autoComplete="off" value={form.bankAccountNumber} onChange={(e) => setForm((f) => ({ ...f, bankAccountNumber: e.target.value.replace(/\D/g, '') }))} />
            <Field label="Confirm account number" required inputMode="numeric" autoComplete="off" value={form.confirmAccount} onChange={(e) => setForm((f) => ({ ...f, confirmAccount: e.target.value.replace(/\D/g, '') }))} />
            {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
            <div className="sm:col-span-2"><Button type="submit" loading={busy}>Submit for review</Button></div>
          </form>
        </Card>
      ) : (
        <Card className="max-w-2xl">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {[['GSTIN', data.gstin], ['PAN', data.pan], ['Account holder', data.bankAccountHolder], ['IFSC', data.bankIfsc], ['Bank account', data.bankAccountLast4 ? `•••• ${data.bankAccountLast4}` : null], ['Submitted', data.kycSubmittedAt ? fmtDate(data.kycSubmittedAt) : null]].map(([k, v]) => (
              <div key={k as string}><dt className="text-fg/45">{k}</dt><dd className="mt-0.5 font-medium">{v ?? '–'}</dd></div>
            ))}
          </dl>
          {data.status === 'under_review' && <p className="mt-5 text-sm text-fg/55">Our team is reviewing your details. You will see the status here once it changes. To correct a mistake, contact support.</p>}
        </Card>
      )}
    </>
  );
}
