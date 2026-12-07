'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AdminPartnerRow, Page } from '@cinekart/contracts';
import { Badge, DataTable, EmptyState, PageHeader, Pagination, SearchBox, Select, fmtDate, qs, useApi, useDebounced } from '@cinekart/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { STATUS_TONE } from '@/lib/status';

export default function PartnersPage() {
  return (
    <Suspense>
      <Partners />
    </Suspense>
  );
}

function Partners() {
  const { client } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status]);

  const { data, error, loading, reload } = useApi(() => client.request<Page<AdminPartnerRow>>(`/admin/partners${qs({ q: dq, status, page, pageSize: 20 })}`), [client, dq, status, page]);

  return (
    <>
      <PageHeader title="Theater partners" subtitle="Companies that list cinemas and sell tickets on CineKart. Companies waiting for review come first." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Search company or owner email" />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-48">
          <option value="">All statuses</option>
          {Object.entries(STATUS_TONE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </div>
      <DataTable
        rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={(r) => router.push(`/partners/${r.id}`)}
        empty={<EmptyState title="No partners match" hint="Try a different search or status." />}
        columns={[
          { header: 'Company', cell: (r) => <div><p className="font-medium">{r.brandName}</p><p className="text-xs text-fg/45">{r.legalName}</p></div> },
          { header: 'Owner', cell: (r) => <div><p>{r.ownerName ?? '–'}</p><p className="text-xs text-fg/45">{r.ownerEmail}</p></div> },
          { header: 'Status', cell: (r) => <Badge tone={STATUS_TONE[r.status].tone}>{STATUS_TONE[r.status].label}</Badge> },
          { header: 'Cinemas', align: 'right', cell: (r) => r.cinemas },
          { header: 'Submitted', cell: (r) => (r.kycSubmittedAt ? fmtDate(r.kycSubmittedAt) : <span className="text-fg/35">Not yet</span>) },
          { header: 'Joined', cell: (r) => fmtDate(r.createdAt) },
        ]}
      />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
