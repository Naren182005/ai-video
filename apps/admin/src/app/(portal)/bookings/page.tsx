'use client';

import { useAuth } from '@cinekart/auth-client';
import type { BookingRow, Page } from '@cinekart/contracts';
import { Badge, DataTable, EmptyState, Field, PageHeader, Pagination, SearchBox, Select, fmtDateTime, inr, qs, useApi, useDebounced, type Tone } from '@cinekart/ui';
import { useEffect, useState } from 'react';

const TONE: Record<string, Tone> = { confirmed: 'good', pending_payment: 'info', cancelled: 'warn', refunded: 'warn', expired: 'neutral', failed: 'bad' };

export default function BookingsPage() {
  const { client } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status, from, to]);
  const { data, error, loading, reload } = useApi(() => client.request<Page<BookingRow>>(`/admin/bookings${qs({ q: dq, status, from, to, page, pageSize: 25 })}`), [client, dq, status, from, to, page]);

  return (
    <>
      <PageHeader title="Bookings" subtitle="Look up a booking by code, customer name, phone or email." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Booking code, name, phone, email" />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
          <option value="">All</option>
          {Object.keys(TONE).map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </Select>
        <Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} empty={<EmptyState title="No bookings match" />}
        columns={[
          { header: 'Code', cell: (r) => <span className="font-mono">{r.code}</span> },
          { header: 'Customer', cell: (r) => r.customer ?? <span className="text-fg/35">Guest</span> },
          { header: 'Show', cell: (r) => <div><p>{r.movieTitle}</p><p className="text-xs text-fg/45">{r.cinemaName} · {fmtDateTime(r.showStartsAt)}</p></div> },
          { header: 'Seats', cell: (r) => <span className="text-xs">{r.seats.join(', ') || '–'}</span> },
          { header: 'Status', cell: (r) => <Badge tone={TONE[r.status]}>{r.status.replace('_', ' ')}</Badge> },
          { header: 'Total', align: 'right', cell: (r) => inr(r.totalPaise) },
          { header: 'Booked', cell: (r) => fmtDateTime(r.createdAt) },
        ]} />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
