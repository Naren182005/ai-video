'use client';

import { useAuth } from '@cinekart/auth-client';
import type { CinemaRow } from '@cinekart/contracts';
import { Alert, Badge, Button, DataTable, EmptyState, Field, Modal, PageHeader, Select, TextArea, Toggle, useApi, useToast } from '@cinekart/ui';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface City { id: string; name: string; state: string }
interface Form { id?: string; name: string; cityId: string; address: string; amenities: string; cutoff: string; refundPct: string; isActive: boolean }

export default function CinemasPage() {
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(() => client.request<CinemaRow[]>('/partner/cinemas'), [client]);
  const cities = useApi(() => client.request<City[]>('/partner/cities'), [client]);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canCreate = (user?.partner?.staffRole === 'owner' || user?.partner?.staffRole === 'manager');

  const blank = (): Form => ({ name: '', cityId: cities.data?.[0]?.id ?? '', address: '', amenities: 'parking, wheelchair access', cutoff: '2', refundPct: '75', isActive: true });
  const edit = (c: CinemaRow) => { setErr(null); setForm({ id: c.id, name: c.name, cityId: c.cityId, address: c.address, amenities: c.amenities.join(', '), cutoff: c.cancelCutoffHours === null ? '' : String(c.cancelCutoffHours), refundPct: c.cancelRefundBps === null ? '' : String(c.cancelRefundBps / 100), isActive: c.isActive }); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const body = {
        name: form.name, cityId: form.cityId, address: form.address, amenities: form.amenities.split(',').map((a) => a.trim()).filter(Boolean),
        cancelCutoffHours: form.cutoff === '' ? null : Number(form.cutoff), cancelRefundBps: form.refundPct === '' ? null : Math.round(Number(form.refundPct) * 100), isActive: form.isActive,
      };
      await client.request(form.id ? `/partner/cinemas/${form.id}` : '/partner/cinemas', { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      toast.ok(form.id ? 'Cinema updated' : 'Cinema added');
      setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Cinemas" subtitle="Each location you operate. Add screens to a cinema next." actions={canCreate && <Button onClick={() => { setErr(null); setForm(blank()); }}>Add cinema</Button>} />
      <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={edit}
        empty={<EmptyState title="No cinemas yet" hint="Add your first cinema to start setting up screens." action={<Button onClick={() => setForm(blank())}>Add cinema</Button>} />}
        columns={[
          { header: 'Cinema', cell: (c) => <div><p className="font-medium">{c.name}</p><p className="text-xs text-fg/45">{c.address}</p></div> },
          { header: 'City', cell: (c) => c.cityName },
          { header: 'Screens', align: 'right', cell: (c) => c.screenCount },
          { header: 'Refund policy', cell: (c) => (c.cancelCutoffHours === null ? <span className="text-fg/35">None</span> : `${(c.cancelRefundBps ?? 0) / 100}% until ${c.cancelCutoffHours}h before`) },
          { header: 'Status', cell: (c) => <Badge tone={c.isActive ? 'good' : 'neutral'}>{c.isActive ? 'Open' : 'Closed'}</Badge> },
        ]} />

      <Modal open={!!form} title={form?.id ? 'Edit cinema' : 'Add a cinema'} onClose={() => setForm(null)} wide>
        {form && (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label="Cinema name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label="City" required value={form.cityId} onChange={(e) => setForm({ ...form, cityId: e.target.value })}>{cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.state}</option>)}</Select>
            <TextArea className="sm:col-span-2" label="Address" required rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            <Field className="sm:col-span-2" label="Amenities" hint="Comma separated, e.g. parking, recliners, wheelchair access" value={form.amenities} onChange={(e) => setForm({ ...form, amenities: e.target.value })} />
            <Field label="Refund cutoff (hours before show)" type="number" min={0} max={72} hint="Blank = no refunds" value={form.cutoff} onChange={(e) => setForm({ ...form, cutoff: e.target.value })} />
            <Field label="Refund amount (% of ticket price)" type="number" min={0} max={100} value={form.refundPct} onChange={(e) => setForm({ ...form, refundPct: e.target.value })} />
            {form.id && <div className="sm:col-span-2"><Toggle label="Open for sales" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} /></div>}
            {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
            <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
