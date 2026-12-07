'use client';

import { useAuth } from '@cinekart/auth-client';
import { FORMATS, SEAT_TYPES, type CinemaRow, type ScreenRow } from '@cinekart/contracts';
import { Alert, Badge, Button, ChipGroup, DataTable, EmptyState, Field, Modal, PageHeader, Select, Toggle, useApi, useToast } from '@cinekart/ui';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form { id?: string; cinemaId: string; name: string; formats: string[]; buffer: string; prices: Record<string, string>; isActive: boolean }
const TYPE_LABEL: Record<string, string> = { standard: 'Standard', premium: 'Premium', recliner: 'Recliner', couple: 'Couple', wheelchair: 'Wheelchair', companion: 'Companion' };

export default function ScreensPage() {
  const { client } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(() => client.request<ScreenRow[]>('/partner/screens'), [client]);
  const cinemas = useApi(() => client.request<CinemaRow[]>('/partner/cinemas'), [client]);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const blank = (): Form => ({ cinemaId: cinemas.data?.[0]?.id ?? '', name: '', formats: ['2D'], buffer: '15', prices: {}, isActive: true });
  const edit = (s: ScreenRow) => {
    setErr(null);
    setForm({ id: s.id, cinemaId: s.cinemaId, name: s.name, formats: s.formats, buffer: String(s.cleaningBufferMin), isActive: s.isActive, prices: Object.fromEntries(Object.entries(s.defaultPrices ?? {}).map(([k, v]) => [k, String((v as number) / 100)])) });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const prices = Object.fromEntries(Object.entries(form.prices).filter(([, v]) => v !== '').map(([k, v]) => [k, Math.round(Number(v) * 100)]));
      const body = { name: form.name, formats: form.formats, cleaningBufferMin: Number(form.buffer), defaultPrices: Object.keys(prices).length ? prices : null, isActive: form.isActive };
      await client.request(form.id ? `/partner/screens/${form.id}` : `/partner/cinemas/${form.cinemaId}/screens`, { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      toast.ok(form.id ? 'Screen updated' : 'Screen added. Now design its seats.');
      setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  const noCinemas = cinemas.data && cinemas.data.length === 0;
  return (
    <>
      <PageHeader title="Screens & seats" subtitle="Each auditorium, its formats and its seat layout. The layout also builds the 3D hall customers walk through."
        actions={!noCinemas && <Button onClick={() => { setErr(null); setForm(blank()); }}>Add screen</Button>} />
      {noCinemas && <Alert kind="info">Add a cinema first, then you can add its screens. <Link href="/cinemas" className="underline">Go to cinemas</Link></Alert>}
      {!noCinemas && (
        <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id}
          empty={<EmptyState title="No screens yet" hint="Add a screen, then draw its seats." />}
          columns={[
            { header: 'Screen', cell: (s) => <div><p className="font-medium">{s.name}</p><p className="text-xs text-fg/45">{s.cinemaName}</p></div> },
            { header: 'Formats', cell: (s) => s.formats.map((f) => f.replace('_', ' ')).join(', ') },
            { header: 'Seats', align: 'right', cell: (s) => (s.seatCount ?? <Badge tone="warn">Not designed</Badge>) },
            { header: 'Status', cell: (s) => <Badge tone={s.isActive ? 'good' : 'neutral'}>{s.isActive ? 'In use' : 'Closed'}</Badge> },
            { header: '', align: 'right', cell: (s) => (
              <div className="flex justify-end gap-2">
                <Link href={`/screens/${s.id}/layout`}><Button size="sm">{s.seatCount ? 'Edit seats' : 'Design seats'}</Button></Link>
                <Button size="sm" variant="secondary" onClick={() => edit(s)}>Settings</Button>
              </div>) },
          ]} />
      )}

      <Modal open={!!form} title={form?.id ? 'Screen settings' : 'Add a screen'} onClose={() => setForm(null)} wide>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {!form.id && <Select label="Cinema" value={form.cinemaId} onChange={(e) => setForm({ ...form, cinemaId: e.target.value })}>{cinemas.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
              <Field label="Screen name" required placeholder="Audi 1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Field label="Cleaning break between shows (min)" type="number" min={0} max={60} value={form.buffer} onChange={(e) => setForm({ ...form, buffer: e.target.value })} />
            </div>
            <ChipGroup label="Formats this screen can show" options={FORMATS.map((f) => ({ value: f, label: f.replace('_', ' ') }))} value={form.formats} onChange={(v) => setForm({ ...form, formats: v })} />
            <div>
              <p className="text-sm text-fg/70">Default ticket prices (₹)</p>
              <p className="mb-2 text-xs text-fg/40">Prefilled when you schedule shows on this screen. You can change them per show.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {SEAT_TYPES.map((t) => <Field key={t} label={TYPE_LABEL[t]!} type="number" min={10} max={5000} value={form.prices[t] ?? ''} onChange={(e) => setForm({ ...form, prices: { ...form.prices, [t]: e.target.value } })} />)}
              </div>
            </div>
            {form.id && <Toggle label="In use (turn off to close the screen)" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />}
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
