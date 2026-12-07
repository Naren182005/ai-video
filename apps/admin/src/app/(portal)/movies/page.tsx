'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AdminMovieRow, Page } from '@cinekart/contracts';
import { Badge, Button, DataTable, EmptyState, PageHeader, Pagination, SearchBox, Select, fmtDate, qs, useApi, useDebounced, type Tone } from '@cinekart/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const STATUS: Record<string, { tone: Tone; label: string }> = {
  draft: { tone: 'neutral', label: 'Draft' },
  coming_soon: { tone: 'info', label: 'Coming soon' },
  now_showing: { tone: 'good', label: 'Now showing' },
  archived: { tone: 'warn', label: 'Archived' },
};

export default function MoviesPage() {
  const { client, user } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status]);
  const { data, error, loading, reload } = useApi(() => client.request<Page<AdminMovieRow>>(`/admin/movies${qs({ q: dq, status, page, pageSize: 20 })}`), [client, dq, status, page]);
  const canEdit = user?.adminRole === 'content' || user?.adminRole === 'super_admin';

  return (
    <>
      <PageHeader title="Movies" subtitle="The catalog theaters schedule from. Add a poster and trailer so the 3D screen has something to play."
        actions={canEdit && <Link href="/movies/new"><Button>Add movie</Button></Link>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Search by title" />
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-48">
          <option value="">All</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </div>
      <DataTable rows={data?.items ?? null} loading={loading} error={error} onRetry={reload} rowKey={(r) => r.id} onRowClick={(r) => router.push(`/movies/${r.id}`)}
        empty={<EmptyState title="No movies yet" hint="Add your first movie to start scheduling shows." />}
        columns={[
          { header: 'Movie', cell: (r) => (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.posterUrl ? <img src={r.posterUrl} alt="" className="h-14 w-10 rounded object-cover" /> : <span className="flex h-14 w-10 items-center justify-center rounded bg-fg/5 text-xs text-fg/30">No art</span>}
              <div><p className="font-medium">{r.title}</p><p className="text-xs text-fg/45">{r.certificate} · {r.runtimeMin} min · {r.languages.join(', ')}</p></div>
            </div>
          ) },
          { header: 'Status', cell: (r) => <Badge tone={STATUS[r.status]?.tone}>{STATUS[r.status]?.label ?? r.status}</Badge> },
          { header: 'Trailer', cell: (r) => (r.hasTrailer ? <Badge tone="good">Uploaded</Badge> : <Badge tone="warn">Missing</Badge>) },
          { header: 'Upcoming shows', align: 'right', cell: (r) => r.upcomingShows },
          { header: 'Release', cell: (r) => (r.releaseDate ? fmtDate(`${r.releaseDate}T12:00:00+05:30`) : '–') },
        ]} />
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}
