'use client';

import { useAuth } from '@cinekart/auth-client';
import type { AdminMetrics } from '@cinekart/contracts';
import { AreaChart, BarList, Card, ChartCard, PageHeader, Segmented, Stat, Alert, change, fmtDateShort, inr, inrCompact, num, useApi, SkeletonDashboard } from '@cinekart/ui';
import Link from 'next/link';
import { useState } from 'react';
import { messageOf } from '@/lib/errors';

export default function DashboardPage() {
  const { client, user } = useAuth();
  const [range, setRange] = useState(30);
  const { data, error, loading } = useApi(() => client.request<AdminMetrics>(`/admin/metrics?range=${range}`), [client, range]);

  return (
    <>
      <PageHeader
        title="Platform overview"
        subtitle={`Welcome back, ${user?.name?.split(' ')[0] ?? 'there'}. Figures are for confirmed bookings, in IST.`}
        actions={<Segmented label="Time range" value={range} onChange={setRange} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />}
      />
      {error && <Alert>{messageOf(error)}</Alert>}
      {!data && loading && <SkeletonDashboard />}
      {data && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {data.kpis.partnersAwaitingReview > 0 && (
            <Link href="/partners?status=under_review" className="mb-5 block rounded-xl border border-amber-300 bg-amber-100 px-4 py-3 text-sm text-amber-800 hover:bg-amber-100">
              {data.kpis.partnersAwaitingReview} {data.kpis.partnersAwaitingReview === 1 ? 'company is' : 'companies are'} waiting for verification review
            </Link>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Gross sales (GMV)" value={inrCompact(data.kpis.gmvPaise)} delta={change(data.kpis.gmvPaise, data.previous.gmvPaise)} />
            <Stat label="Platform commission" value={inrCompact(data.kpis.commissionPaise)} hint="On ticket price" />
            <Stat label="Tickets sold" value={num(data.kpis.tickets)} delta={change(data.kpis.tickets, data.previous.tickets)} />
            <Stat label="Bookings" value={num(data.kpis.bookings)} delta={change(data.kpis.bookings, data.previous.bookings)} />
            <Stat label="New customers" value={num(data.kpis.newCustomers)} delta={change(data.kpis.newCustomers, data.previous.newCustomers)} />
            <Stat label="Active partners" value={num(data.kpis.activePartners)} />
            <Stat label="Movies live" value={num(data.kpis.movies)} hint="Now showing + coming soon" />
          </div>

          <ChartCard className="mt-6" title="Gross sales per day" subtitle={`Last ${data.range} days, including taxes and fees`}
            table={{ columns: ['Date', 'Sales', 'Tickets', 'Bookings'], rows: data.daily.map((d) => [d.date, inr(d.revenuePaise), d.tickets, d.bookings]) }}>
            <AreaChart ariaLabel="Gross sales per day" format={inr} formatAxis={inrCompact}
              data={data.daily.map((d) => ({ label: fmtDateShort(`${d.date}T12:00:00+05:30`), detail: fmtDateShort(`${d.date}T12:00:00+05:30`), value: d.revenuePaise }))} />
          </ChartCard>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <ChartCard title="Top movies" subtitle="By sales" table={{ columns: ['Movie', 'Sales', 'Tickets'], rows: data.topMovies.map((m) => [m.title, inr(m.revenuePaise), m.tickets]) }}>
              <BarList format={inrCompact} items={data.topMovies.map((m) => ({ label: m.title, value: m.revenuePaise, sub: `${num(m.tickets)} tickets` }))} />
            </ChartCard>
            <ChartCard title="Top partners" subtitle="By sales" table={{ columns: ['Partner', 'Sales', 'Tickets'], rows: data.topPartners.map((m) => [m.name, inr(m.revenuePaise), m.tickets]) }}>
              <BarList format={inrCompact} items={data.topPartners.map((m) => ({ label: m.name, value: m.revenuePaise, sub: `${num(m.tickets)} tickets` }))} />
            </ChartCard>
            <ChartCard title="Top cities" subtitle="By sales" table={{ columns: ['City', 'Sales', 'Tickets'], rows: data.topCities.map((m) => [m.city, inr(m.revenuePaise), m.tickets]) }}>
              <BarList format={inrCompact} items={data.topCities.map((m) => ({ label: m.city, value: m.revenuePaise, sub: `${num(m.tickets)} tickets` }))} />
            </ChartCard>
          </div>
          <Card className="mt-6 text-sm text-fg/50">Commission is estimated from each partner&apos;s rate (or the platform default) applied to the ticket price of confirmed bookings. Settlement and payout reports arrive with payments.</Card>
        </div>
      )}
    </>
  );
}
