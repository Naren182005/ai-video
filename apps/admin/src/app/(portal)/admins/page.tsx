'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AdminAccountRow, AdminCreated, Page } from '@cinekart/contracts';
import { Alert, Badge, Button, ConfirmDialog, DataTable, Field, Modal, PageHeader, Select, fmtDate, useApi, useToast } from '@cinekart/ui';
import QRCode from 'qrcode';
import { type FormEvent, useEffect, useState } from 'react';
import { messageOf } from '@/lib/errors';

const ROLES = [
  ['super_admin', 'Super admin: everything, including admin accounts'],
  ['ops', 'Operations: partners, movies, customers, bookings, cities'],
  ['finance', 'Finance: coupons, tax, settings, bookings, audit'],
  ['support', 'Support: customers and bookings'],
  ['content', 'Content: movie catalog and media'],
] as const;

export default function AdminsPage() {
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(() => client.request<Page<AdminAccountRow>>('/admin/admins?pageSize=100'), [client]);
  const [creating, setCreating] = useState(false);
  const [credentials, setCredentials] = useState<AdminCreated | null>(null);
  const [off, setOff] = useState<AdminAccountRow | null>(null);

  const act = async (row: AdminAccountRow, what: 'reset' | 'activate') => {
    try {
      if (what === 'reset') setCredentials(await client.request<AdminCreated>(`/admin/admins/${row.userId}/reset`, { method: 'POST' }));
      else { await client.request(`/admin/admins/${row.userId}/activate`, { method: 'POST' }); toast.ok('Reactivated'); }
      reload();
    } catch (e) { toast.error(messageOf(e)); }
  };

  return (
    <>
      <PageHeader title="Admin team" subtitle="Everyone who can sign in to this console. Each admin needs an authenticator app." actions={<Button onClick={() => setCreating(true)}>Add admin</Button>} />
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.userId}
        columns={[
          { header: 'Admin', cell: (r) => <div><p className="font-medium">{r.name}{r.userId === user?.id && <span className="ml-2 text-xs text-fg/40">(you)</span>}</p><p className="text-xs text-fg/45">{r.email}</p></div> },
          { header: 'Role', cell: (r) => <Badge tone={r.role === 'super_admin' ? 'info' : 'neutral'}>{r.role.replace('_', ' ')}</Badge> },
          { header: 'Status', cell: (r) => <Badge tone={r.active ? 'good' : 'bad'}>{r.active ? 'Active' : 'Deactivated'}</Badge> },
          { header: 'Last sign-in', cell: (r) => (r.lastLoginAt ? fmtDate(r.lastLoginAt) : 'Never') },
          { header: '', align: 'right', cell: (r) => r.userId === user?.id ? null : (
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => act(r, 'reset')}>Reset access</Button>
              {r.active ? <Button size="sm" variant="ghost" onClick={() => setOff(r)}>Deactivate</Button> : <Button size="sm" variant="secondary" onClick={() => act(r, 'activate')}>Reactivate</Button>}
            </div>) },
        ]} />

      <CreateAdmin open={creating} onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); setCredentials(c); reload(); }} />
      <Credentials data={credentials} onClose={() => setCredentials(null)} />
      {off && <ConfirmDialog open title={`Deactivate ${off.name}?`} body="They are signed out and can no longer sign in." confirmLabel="Deactivate" danger
        onConfirm={async () => { await client.request(`/admin/admins/${off.userId}/deactivate`, { method: 'POST' }); toast.ok('Deactivated'); reload(); }} onClose={() => setOff(null)} />}
    </>
  );
}

function CreateAdmin({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: AdminCreated) => void }) {
  const { client } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', role: 'ops' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onCreated(await client.request<AdminCreated>('/admin/admins', { method: 'POST', body: JSON.stringify(form) })); setForm({ name: '', email: '', role: 'ops' }); }
    catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title="Add an admin" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label="Work email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} hint={ROLES.find((r) => r[0] === form.role)?.[1]}>
          {ROLES.map(([v]) => <option key={v} value={v}>{v.replace('_', ' ')}</option>)}
        </Select>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Create</Button></div>
      </form>
    </Modal>
  );
}

/** Shown once. The server never stores or returns the plaintext password or authenticator secret again. */
function Credentials({ data, onClose }: { data: AdminCreated | null; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { setQr(null); if (data) QRCode.toDataURL(data.otpauthUri, { margin: 1, width: 200 }).then(setQr); }, [data]);
  if (!data) return null;
  return (
    <Modal open title={`Credentials for ${data.admin.name}`} onClose={onClose}>
      <Alert kind="warn">Copy these now. They are shown only once. Send them to {data.admin.email} over a secure channel.</Alert>
      <dl className="mt-4 space-y-3 text-sm">
        <div><dt className="text-fg/50">Email</dt><dd className="font-mono">{data.admin.email}</dd></div>
        <div><dt className="text-fg/50">Temporary password (must be changed at first sign-in)</dt><dd className="select-all break-all font-mono">{data.temporaryPassword}</dd></div>
        <div><dt className="text-fg/50">Authenticator secret</dt><dd className="select-all break-all font-mono">{data.totpSecret}</dd></div>
      </dl>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr && <img src={qr} alt="Authenticator QR code" className="mx-auto mt-4 rounded-lg bg-white p-2" width={200} height={200} />}
      <div className="mt-5 flex justify-end"><Button onClick={onClose}>I have saved these</Button></div>
    </Modal>
  );
}
