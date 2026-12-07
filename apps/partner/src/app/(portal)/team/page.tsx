'use client';

import { useAuth } from '@cinekart/auth-client';
import type { CinemaRow, StaffCreated, StaffRow } from '@cinekart/contracts';
import { Alert, Badge, Button, ChipGroup, ConfirmDialog, DataTable, Field, Modal, PageHeader, Select, fmtDate, useApi, useToast } from '@cinekart/ui';
import { type FormEvent, useState } from 'react';
import { messageOf } from '@/lib/errors';

const ROLE_HELP: Record<string, string> = {
  manager: 'Runs the cinema: shows, prices, seats, menu, bookings and reports. Cannot manage the team or verification.',
  cashier: 'Sees the schedule and bookings. Cannot change anything or see sales figures.',
  scanner: 'Scans tickets at the door (arrives with the scanner app).',
};

export default function TeamPage() {
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(() => client.request<StaffRow[]>('/partner/staff'), [client]);
  const cinemas = useApi(() => client.request<CinemaRow[]>('/partner/cinemas'), [client]);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<StaffCreated | null>(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'manager', cinemaIds: [] as string[] });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState<StaffRow | null>(null);

  if (user?.partner?.staffRole !== 'owner') return <Alert kind="info">Only the company owner can manage the team.</Alert>;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      setCreated(await client.request<StaffCreated>('/partner/staff', { method: 'POST', body: JSON.stringify(form) }));
      setAdding(false); setForm({ name: '', email: '', role: 'manager', cinemaIds: [] }); reload();
    } catch (x) { setErr(messageOf(x)); } finally { setBusy(false); }
  };
  const patch = async (row: StaffRow, body: object) => {
    try { setData(await client.request<StaffRow[]>(`/partner/staff/${row.userId}`, { method: 'PATCH', body: JSON.stringify(body) })); toast.ok('Updated'); } catch (x) { toast.error(messageOf(x)); }
  };

  return (
    <>
      <PageHeader title="Team" subtitle="People who can sign in to your company." actions={<Button onClick={() => { setErr(null); setAdding(true); }}>Add team member</Button>} />
      <DataTable rows={data ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.userId}
        columns={[
          { header: 'Person', cell: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-fg/45">{r.email}</p></div> },
          { header: 'Role', cell: (r) => r.role === 'owner' ? <Badge tone="info">Owner</Badge> : (
            <select aria-label={`Role of ${r.name}`} value={r.role} onChange={(e) => patch(r, { role: e.target.value })} className="rounded-lg border border-line bg-ink px-2 py-1 text-sm">
              <option value="manager">Manager</option><option value="cashier">Cashier</option><option value="scanner">Scanner</option>
            </select>) },
          { header: 'Access', cell: (r) => (r.cinemaIds?.length ? `${r.cinemaIds.length} cinema${r.cinemaIds.length > 1 ? 's' : ''}` : 'All cinemas') },
          { header: '2-step', cell: (r) => <Badge tone={r.totpEnabled ? 'good' : 'neutral'}>{r.totpEnabled ? 'On' : 'Off'}</Badge> },
          { header: 'Last sign-in', cell: (r) => (r.lastLoginAt ? fmtDate(r.lastLoginAt) : 'Not yet') },
          { header: 'Status', cell: (r) => <Badge tone={r.active ? 'good' : 'bad'}>{r.active ? 'Active' : 'Disabled'}</Badge> },
          { header: '', align: 'right', cell: (r) => r.role === 'owner' ? null : r.active ? <Button size="sm" variant="ghost" onClick={() => setOff(r)}>Disable</Button> : <Button size="sm" variant="secondary" onClick={() => patch(r, { active: true })}>Enable</Button> },
        ]} />

      <Modal open={adding} title="Add a team member" onClose={() => setAdding(false)}>
        <form onSubmit={add} className="space-y-4">
          <Field label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} hint={ROLE_HELP[form.role]}>
            <option value="manager">Manager</option><option value="cashier">Cashier</option><option value="scanner">Scanner</option>
          </Select>
          {(cinemas.data?.length ?? 0) > 1 && <ChipGroup label="Limit to cinemas (none selected = all)" options={cinemas.data!.map((c) => ({ value: c.id, label: c.name }))} value={form.cinemaIds} onChange={(v) => setForm({ ...form, cinemaIds: v })} />}
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" loading={busy}>Create account</Button></div>
        </form>
      </Modal>

      {created && (
        <Modal open title={`Account created for ${created.staff.name}`} onClose={() => setCreated(null)}>
          <Alert kind="warn">Share this temporary password securely. It is shown only once, and they must change it when they first sign in.</Alert>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-fg/50">Email</dt><dd className="font-mono">{created.staff.email}</dd></div>
            <div><dt className="text-fg/50">Temporary password</dt><dd className="flex items-center gap-2"><span className="select-all break-all font-mono">{created.temporaryPassword}</span><CopyButton text={`Email: ${created.staff.email}
Temporary password: ${created.temporaryPassword}`} /></dd></div>
          </dl>
          <div className="mt-5 flex justify-end"><Button onClick={() => setCreated(null)}>Done</Button></div>
        </Modal>
      )}
      {off && <ConfirmDialog open title={`Disable ${off.name}?`} body="They are signed out immediately and cannot sign in until you enable them again." confirmLabel="Disable" danger
        onConfirm={async () => { await patch(off, { active: false }); }} onClose={() => setOff(null)} />}
    </>
  );
}

/** Copies the sign-in details so the owner can paste them into a message. */
function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* clipboard blocked: the text is still selectable */ } }}
      className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold transition hover:border-fg/40">
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}
