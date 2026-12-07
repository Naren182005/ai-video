'use client';

import { useAuth } from '@cinekart/auth-client';
import type { CityRow } from '@cinekart/contracts';
import { Alert, Badge, Button, DataTable, Field, Modal, PageHeader, Toggle, useApi, useToast } from '@cinekart/ui';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

interface Form { id?: string; name: string; state: string; stateCode: string; isActive: boolean }
const BLANK: Form = { name: '', state: '', stateCode: '', isActive: true };

export default function CitiesPage() {
  const { client } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(() => client.request<CityRow[]>('/admin/cities'), [client]);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setErr(null);
    try {
      const { id, ...body } = form;
      await client.request(id ? `/admin/cities/${id}` : '/admin/cities', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      toast.ok(id ? 'City updated' : 'City added');
      setForm(null); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Cities" subtitle="Where cinemas can be listed. The state code decides which tax rules apply." actions={<Button onClick={() => { setErr(null); setForm(BLANK); }}>Add city</Button>} />
      <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={(r) => { setErr(null); setForm({ id: r.id, name: r.name, state: r.state, stateCode: r.stateCode, isActive: r.isActive }); }}
        columns={[
          { header: 'City', cell: (r) => <span className="font-medium">{r.name}</span> },
          { header: 'State', cell: (r) => `${r.state} (${r.stateCode})` },
          { header: 'Cinemas', align: 'right', cell: (r) => r.cinemas },
          { header: 'Status', cell: (r) => <Badge tone={r.isActive ? 'good' : 'neutral'}>{r.isActive ? 'Active' : 'Hidden'}</Badge> },
        ]} />
      <Modal open={!!form} title={form?.id ? 'Edit city' : 'Add a city'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="City" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="State" required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            <Field label="State code" required maxLength={2} hint="Two letters, like KA or MH" value={form.stateCode} onChange={(e) => setForm({ ...form, stateCode: e.target.value.toUpperCase() })} />
            <Toggle label="Active (visible to customers and partners)" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button type="submit" loading={busy}>Save</Button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
