'use client';

import { useAuth } from '@cinekart/auth-client';
import type { CinemaRow, FnbRow } from '@cinekart/contracts';
import { Alert, Badge, Button, ConfirmDialog, DataTable, EmptyState, Field, Modal, PageHeader, Select, Toggle, inr, useApi, useToast } from '@cinekart/ui';
import { type FormEvent, useEffect, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form { id?: string; name: string; description: string; price: string; isVeg: boolean; isAvailable: boolean }
const blank = (): Form => ({ name: '', description: '', price: '', isVeg: true, isAvailable: true });

export default function MenuPage() {
  const { client } = useAuth();
  const toast = useToast();
  const cinemas = useApi(() => client.request<CinemaRow[]>('/partner/cinemas'), [client]);
  const [cinemaId, setCinemaId] = useState('');
  useEffect(() => { if (!cinemaId && cinemas.data?.[0]) setCinemaId(cinemas.data[0].id); }, [cinemas.data, cinemaId]);
  const { data, error, loading, reload } = useApi(() => (cinemaId ? client.request<FnbRow[]>(`/partner/cinemas/${cinemaId}/fnb`) : Promise.resolve([])), [client, cinemaId]);
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<FnbRow | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const body = { name: form.name, description: form.description || null, pricePaise: Math.round(Number(form.price) * 100), isVeg: form.isVeg, isAvailable: form.isAvailable };
      await client.request(form.id ? `/partner/fnb/${form.id}` : `/partner/cinemas/${cinemaId}/fnb`, { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      toast.ok('Saved'); setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  if (cinemas.data && !cinemas.data.length) return <><PageHeader title="Food & drinks" /><Alert kind="info">Add a cinema first.</Alert></>;
  return (
    <>
      <PageHeader title="Food & drinks" subtitle="What customers can pre-order with their tickets." actions={<Button onClick={() => { setErr(null); setForm(blank()); }}>Add item</Button>} />
      {(cinemas.data?.length ?? 0) > 1 && <div className="mb-4 max-w-xs"><Select label="Cinema" value={cinemaId} onChange={(e) => setCinemaId(e.target.value)}>{cinemas.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>}
      <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id}
        onRowClick={(r) => { setErr(null); setForm({ id: r.id, name: r.name, description: r.description ?? '', price: String(r.pricePaise / 100), isVeg: r.isVeg, isAvailable: r.isAvailable }); }}
        empty={<EmptyState title="No menu items yet" hint="Add popcorn, drinks and combos." />}
        columns={[
          { header: 'Item', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-fg/45">{r.description}</p></div> },
          { header: 'Type', cell: (r) => <Badge tone={r.isVeg ? 'good' : 'bad'}>{r.isVeg ? 'Veg' : 'Non-veg'}</Badge> },
          { header: 'Price', align: 'right', cell: (r) => inr(r.pricePaise) },
          { header: 'Availability', cell: (r) => <Badge tone={r.isAvailable ? 'good' : 'neutral'}>{r.isAvailable ? 'Available' : 'Sold out'}</Badge> },
        ]} />
      <Modal open={!!form} title={form?.id ? 'Edit item' : 'Add item'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <Field label="Price (₹, before tax)" type="number" min={1} step={0.5} required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            <Toggle label="Vegetarian" checked={form.isVeg} onChange={(v) => setForm({ ...form, isVeg: v })} />
            <Toggle label="Available to order" checked={form.isAvailable} onChange={(v) => setForm({ ...form, isAvailable: v })} />
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-between gap-2">
              {form.id ? <Button type="button" variant="ghost" onClick={() => { const r = data?.find((x) => x.id === form.id); if (r) { setForm(null); setDel(r); } }}>Delete</Button> : <span />}
              <div className="flex gap-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
            </div>
          </form>
        )}
      </Modal>
      {del && <ConfirmDialog open title={`Delete ${del.name}?`} body="Items on past orders cannot be deleted. Mark them as sold out instead." confirmLabel="Delete" danger
        onConfirm={async () => { await client.request(`/partner/fnb/${del.id}`, { method: 'DELETE' }); toast.ok('Deleted'); reload(); }} onClose={() => setDel(null)} />}
    </>
  );
}
