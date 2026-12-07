'use client';

import { useAuth } from '@cinekart/auth-client';
import type { TaxRuleRow } from '@cinekart/contracts';
import { Alert, Badge, Button, ConfirmDialog, DataTable, Field, Modal, PageHeader, Select, bpsToPct, inr, istDay, useApi, useToast } from '@cinekart/ui';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form { id?: string; name: string; appliesTo: string; stateCode: string; minRupees: string; maxRupees: string; ratePct: string; effectiveFrom: string; effectiveTo: string }
const blank = (): Form => ({ name: '', appliesTo: 'ticket', stateCode: '', minRupees: '0', maxRupees: '', ratePct: '18', effectiveFrom: istDay(), effectiveTo: '' });
const APPLIES: Record<string, string> = { ticket: 'Ticket price', convenience_fee: 'Convenience fee', fnb: 'Food & beverage' };

export default function TaxRulesPage() {
  const { client } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(() => client.request<TaxRuleRow[]>('/admin/tax-rules'), [client]);
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<TaxRuleRow | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (r: TaxRuleRow) => { setErr(null); setForm({ id: r.id, name: r.name, appliesTo: r.appliesTo, stateCode: r.stateCode ?? '', minRupees: String(r.minUnitPaise / 100), maxRupees: r.maxUnitPaise === null ? '' : String(r.maxUnitPaise / 100), ratePct: String(r.rateBps / 100), effectiveFrom: r.effectiveFrom, effectiveTo: r.effectiveTo ?? '' }); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const body = {
        name: form.name, appliesTo: form.appliesTo, stateCode: form.stateCode || null, minUnitPaise: Math.round(Number(form.minRupees) * 100),
        maxUnitPaise: form.maxRupees === '' ? null : Math.round(Number(form.maxRupees) * 100), rateBps: Math.round(Number(form.ratePct) * 100),
        effectiveFrom: form.effectiveFrom, effectiveTo: form.effectiveTo || null,
      };
      await client.request(form.id ? `/admin/tax-rules/${form.id}` : '/admin/tax-rules', { method: form.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      toast.ok('Tax rule saved'); setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Tax rules" subtitle="GST rates are data, not code. A rule applies when the unit price is in its range, for its state and dates." actions={<Button onClick={() => { setErr(null); setForm(blank()); }}>Add rule</Button>} />
      <div className="mb-4"><Alert kind="warn">Confirm every rate with your chartered accountant before going live. Changing a rule affects new bookings only.</Alert></div>
      <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={edit}
        columns={[
          { header: 'Rule', cell: (r) => <span className="font-medium">{r.name}</span> },
          { header: 'Applies to', cell: (r) => APPLIES[r.appliesTo] },
          { header: 'State', cell: (r) => r.stateCode ?? <span className="text-fg/40">All</span> },
          { header: 'Unit price', cell: (r) => `${inr(r.minUnitPaise)} – ${r.maxUnitPaise === null ? 'no limit' : inr(r.maxUnitPaise)}` },
          { header: 'Rate', align: 'right', cell: (r) => <Badge tone="info">{bpsToPct(r.rateBps)}</Badge> },
          { header: 'From', cell: (r) => r.effectiveFrom },
          { header: 'To', cell: (r) => r.effectiveTo ?? '–' },
        ]} />
      <Modal open={!!form} title={form?.id ? 'Edit tax rule' : 'Add tax rule'} onClose={() => setForm(null)} wide>
        {form && (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field className="sm:col-span-2" label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label="Applies to" value={form.appliesTo} onChange={(e) => setForm({ ...form, appliesTo: e.target.value })}>{Object.entries(APPLIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            <Field label="State code" maxLength={2} hint="Blank = all states" value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value.toUpperCase() })} />
            <Field label="From unit price (₹)" type="number" min={0} value={form.minRupees} onChange={(e) => setForm({ ...form, minRupees: e.target.value })} />
            <Field label="Up to unit price (₹)" type="number" min={0} hint="Blank = no upper limit" value={form.maxRupees} onChange={(e) => setForm({ ...form, maxRupees: e.target.value })} />
            <Field label="Rate (%)" type="number" min={0} max={100} step={0.01} required value={form.ratePct} onChange={(e) => setForm({ ...form, ratePct: e.target.value })} />
            <span />
            <Field label="Effective from" type="date" required value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            <Field label="Effective to" type="date" hint="Blank = open-ended" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
            {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
            <div className="flex justify-between gap-2 sm:col-span-2">
              {form.id ? <Button type="button" variant="ghost" onClick={() => { const r = data?.find((x) => x.id === form.id); if (r) { setForm(null); setDel(r); } }}>Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
      {del && <ConfirmDialog open title="Delete this tax rule?" body={`"${del.name}" will stop applying to new bookings.`} confirmLabel="Delete" danger
        onConfirm={async () => { await client.request(`/admin/tax-rules/${del.id}`, { method: 'DELETE' }); toast.ok('Deleted'); reload(); }} onClose={() => setDel(null)} />}
    </>
  );
}
