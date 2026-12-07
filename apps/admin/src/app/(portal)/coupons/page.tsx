'use client';

import { useAuth } from '@cinekart/auth-client';
import type { CouponRow, Page } from '@cinekart/contracts';
import { Alert, Badge, Button, ConfirmDialog, DataTable, EmptyState, Field, Modal, PageHeader, Pagination, SearchBox, Select, Toggle, bpsToPct, fmtDate, inr, qs, useApi, useDebounced, useToast } from '@cinekart/ui';
import { type FormEvent, useEffect, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form {
  id?: string; code: string; description: string; discountType: 'flat' | 'percent'; value: string; maxDiscount: string; minOrder: string;
  usageLimit: string; perUserLimit: string; fundedBy: string; startsAt: string; endsAt: string; isActive: boolean;
}
/** datetime-local value (IST wall clock) to/from ISO. */
const toLocal = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16);
const toIso = (local: string) => new Date(`${local}:00+05:30`).toISOString();
const blank = (): Form => ({ code: '', description: '', discountType: 'percent', value: '10', maxDiscount: '', minOrder: '0', usageLimit: '', perUserLimit: '1', fundedBy: 'platform', startsAt: toLocal(new Date().toISOString()), endsAt: toLocal(new Date(Date.now() + 30 * 86_400_000).toISOString()), isActive: true });

export default function CouponsPage() {
  const { client } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const { data, error, loading, reload } = useApi(() => client.request<Page<CouponRow>>(`/admin/coupons${qs({ q: dq, page, pageSize: 20 })}`), [client, dq, page]);
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<CouponRow | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (c: CouponRow) => { setErr(null); setForm({ id: c.id, code: c.code, description: c.description ?? '', discountType: c.discountType, value: String(c.discountType === 'percent' ? c.value / 100 : c.value / 100), maxDiscount: c.maxDiscountPaise === null ? '' : String(c.maxDiscountPaise / 100), minOrder: String(c.minOrderPaise / 100), usageLimit: c.usageLimit === null ? '' : String(c.usageLimit), perUserLimit: String(c.perUserLimit), fundedBy: c.fundedBy, startsAt: toLocal(c.startsAt), endsAt: toLocal(c.endsAt), isActive: c.isActive }); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const body = {
        code: form.code, description: form.description || null, discountType: form.discountType, value: Math.round(Number(form.value) * 100),
        maxDiscountPaise: form.maxDiscount === '' ? null : Math.round(Number(form.maxDiscount) * 100), minOrderPaise: Math.round(Number(form.minOrder || 0) * 100),
        usageLimit: form.usageLimit === '' ? null : Number(form.usageLimit), perUserLimit: Number(form.perUserLimit), fundedBy: form.fundedBy,
        startsAt: toIso(form.startsAt), endsAt: toIso(form.endsAt), isActive: form.isActive,
      };
      await client.request(form.id ? `/admin/coupons/${form.id}` : '/admin/coupons', { method: form.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      toast.ok('Coupon saved'); setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  const now = Date.now();
  const state = (c: CouponRow) => (!c.isActive ? ['Off', 'neutral'] as const : new Date(c.endsAt).getTime() < now ? ['Expired', 'warn'] as const : new Date(c.startsAt).getTime() > now ? ['Scheduled', 'info'] as const : ['Live', 'good'] as const);

  return (
    <>
      <PageHeader title="Coupons" subtitle="Discount codes customers enter at checkout." actions={<Button onClick={() => { setErr(null); setForm(blank()); }}>New coupon</Button>} />
      <div className="mb-4"><SearchBox value={q} onChange={setQ} placeholder="Search code" /></div>
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={edit} empty={<EmptyState title="No coupons yet" hint="Create a code to run a promotion." />}
        columns={[
          { header: 'Code', cell: (c) => <div><p className="font-mono font-medium">{c.code}</p><p className="text-xs text-fg/45">{c.description}</p></div> },
          { header: 'Discount', cell: (c) => (c.discountType === 'percent' ? `${bpsToPct(c.value)} off` : `${inr(c.value)} off`) + (c.maxDiscountPaise ? `, max ${inr(c.maxDiscountPaise)}` : '') },
          { header: 'Used', align: 'right', cell: (c) => `${c.usedCount}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
          { header: 'Valid', cell: (c) => `${fmtDate(c.startsAt)} – ${fmtDate(c.endsAt)}` },
          { header: 'Status', cell: (c) => { const [l, t] = state(c); return <Badge tone={t}>{l}</Badge>; } },
        ]} />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}

      <Modal open={!!form} title={form?.id ? 'Edit coupon' : 'New coupon'} onClose={() => setForm(null)} wide>
        {form && (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label="Code" required maxLength={20} hint="4–20 letters or digits" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            <Field label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <Select label="Type" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'flat' | 'percent' })}><option value="percent">Percent off</option><option value="flat">Flat amount off</option></Select>
            <Field label={form.discountType === 'percent' ? 'Percent (%)' : 'Amount (₹)'} type="number" min={0.01} max={form.discountType === 'percent' ? 100 : undefined} step={0.01} required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
            <Field label="Maximum discount (₹)" type="number" min={1} hint="Optional cap" value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })} />
            <Field label="Minimum order (₹)" type="number" min={0} value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} />
            <Field label="Total uses" type="number" min={1} hint="Blank = unlimited" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} />
            <Field label="Uses per customer" type="number" min={1} max={100} value={form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })} />
            <Field label="Starts (IST)" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Field label="Ends (IST)" type="datetime-local" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            <Select label="Funded by" value={form.fundedBy} onChange={(e) => setForm({ ...form, fundedBy: e.target.value })} hint="Who bears the cost in settlement"><option value="platform">CineKart</option><option value="partner">Theater partner</option></Select>
            <div className="self-end pb-2"><Toggle label="Active" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} /></div>
            {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
            <div className="flex justify-between gap-2 sm:col-span-2">
              {form.id ? <Button type="button" variant="ghost" onClick={() => { const c = data?.items.find((x) => x.id === form.id); if (c) { setForm(null); setDel(c); } }}>Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
      {del && <ConfirmDialog open title={`Delete ${del.code}?`} body="Coupons that were used cannot be deleted. Switch them off instead." confirmLabel="Delete" danger
        onConfirm={async () => { await client.request(`/admin/coupons/${del.id}`, { method: 'DELETE' }); toast.ok('Deleted'); reload(); }} onClose={() => setDel(null)} />}
    </>
  );
}
