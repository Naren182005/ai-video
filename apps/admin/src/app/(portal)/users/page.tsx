'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AdminUserRow, Page } from '@cinekart/contracts';
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, PageHeader, Pagination, SearchBox, Select, fmtDate, qs, useApi, useDebounced, useToast } from '@cinekart/ui';
import { useEffect, useState } from 'react';

export default function UsersPage() {
  const { client } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminUserRow | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status]);
  const { data, error, loading, reload } = useApi(() => client.request<Page<AdminUserRow>>(`/admin/users${qs({ q: dq, status, page, pageSize: 20 })}`), [client, dq, status, page]);

  const unblock = async (u: AdminUserRow) => {
    await client.request(`/admin/users/${u.id}/unblock`, { method: 'POST' });
    toast.ok(`${u.name ?? u.phone} can book again`);
    reload();
  };

  return (
    <>
      <PageHeader title="Customers" subtitle="People who book tickets. Block an account to stop abuse; they are signed out immediately." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Search name, phone or email" />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">All</option><option value="active">Active</option><option value="blocked">Blocked</option>
        </Select>
      </div>
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} empty={<EmptyState title="No customers found" />}
        columns={[
          { header: 'Customer', cell: (r) => <div><p className="font-medium">{r.name ?? 'No name yet'}</p><p className="text-xs text-fg/45">{r.phone ?? r.email}</p></div> },
          { header: 'Status', cell: (r) => <Badge tone={r.status === 'active' ? 'good' : 'bad'}>{r.status === 'active' ? 'Active' : 'Blocked'}</Badge> },
          { header: 'Bookings', align: 'right', cell: (r) => r.bookings },
          { header: 'Joined', cell: (r) => fmtDate(r.createdAt) },
          { header: 'Last seen', cell: (r) => (r.lastLoginAt ? fmtDate(r.lastLoginAt) : '–') },
          { header: '', align: 'right', cell: (r) => (r.status === 'active'
            ? <Button size="sm" variant="ghost" onClick={() => setTarget(r)}>Block</Button>
            : <Button size="sm" variant="secondary" onClick={() => unblock(r)}>Unblock</Button>) },
        ]} />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      {target && (
        <ConfirmDialog open title={`Block ${target.name ?? target.phone}?`} body="They are signed out now and cannot sign in or book. You can unblock them later." confirmLabel="Block" danger askReason
          onConfirm={async (reason) => { await client.request(`/admin/users/${target.id}/block`, { method: 'POST', body: JSON.stringify({ reason }) }); toast.ok('Customer blocked'); reload(); }}
          onClose={() => setTarget(null)} />
      )}
    </>
  );
}
