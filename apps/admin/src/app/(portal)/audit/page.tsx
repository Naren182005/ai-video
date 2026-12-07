'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AuditRow, Page } from '@cinekart/contracts';
import { Badge, DataTable, EmptyState, PageHeader, Pagination, SearchBox, Select, fmtDateTime, qs, useApi, useDebounced } from '@cinekart/ui';
import { useEffect, useState } from 'react';

const ENTITIES = ['partner', 'movie', 'user', 'admin', 'city', 'tax_rule', 'coupon', 'setting', 'cinema', 'screen', 'show', 'staff'];

export default function AuditPage() {
  const { client } = useAuth();
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, entityType]);
  const { data, error, loading, reload } = useApi(() => client.request<Page<AuditRow>>(`/admin/audit${qs({ q: dq, entityType, page, pageSize: 30 })}`), [client, dq, entityType, page]);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Who changed what, and when. Every admin and partner change is recorded. Passwords and account numbers are never stored here." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Action or record id" />
        <Select label="Record type" value={entityType} onChange={(e) => setEntityType(e.target.value)} className="w-44">
          <option value="">All</option>{ENTITIES.map((e) => <option key={e}>{e}</option>)}
        </Select>
      </div>
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => String(r.id)} onRowClick={(r) => setOpen(open === r.id ? null : r.id)} empty={<EmptyState title="Nothing logged yet" />}
        columns={[
          { header: 'When', cell: (r) => fmtDateTime(r.createdAt) },
          { header: 'Who', cell: (r) => <div><p>{r.actorName ?? 'System'}</p><p className="text-xs text-fg/45">{r.actorRole.replace('_', ' ')}</p></div> },
          { header: 'Action', cell: (r) => (
            <div>
              <Badge tone="neutral">{r.action}</Badge>
              {open === r.id && <pre className="mt-2 max-w-md overflow-x-auto whitespace-pre-wrap rounded bg-ink p-2 text-xs text-fg/70">{JSON.stringify(r.summary, null, 2)}</pre>}
            </div>) },
          { header: 'Record', cell: (r) => <span className="text-xs text-fg/55">{r.entityType}{r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ''}</span> },
          { header: 'IP', cell: (r) => <span className="text-xs text-fg/45">{r.ip ?? '–'}</span> },
        ]} />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
