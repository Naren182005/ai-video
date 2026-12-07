'use client';

import { Check, SkeletonDashboard } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import type { PartnerMetrics } from '@cinekart/contracts';
import { Alert, AreaChart, BarList, Card, ChartCard, EmptyState, Heatmap, PageHeader, Segmented, Stat, change, fmtDateShort, fmtDateTime, inr, inrCompact, num, pct, useApi } from '@cinekart/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { messageOf } from '@/lib/errors';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BANDS = ['Morning', 'Afternoon', 'Evening', 'Night'];

export default function DashboardPage() {
  const { client, user } = useAuth();
  const router = useRouter();
  const allowed = user?.partner?.staffRole === 'owner' || user?.partner?.staffRole === 'manager';
  useEffect(() => { if (user && !allowed) router.replace('/schedule'); }, [user, allowed, router]);

  const [range, setRange] = useState(30);
  const { data, error, loading } = useApi(() => (allowed ? client.request<PartnerMetrics>(`/partner/metrics?range=${range}`) : Promise.resolve(null)), [client, range, allowed]);
  if (!allowed) return null;

  const setupDone = data && data.counts.cinemas > 0 && data.counts.screens > 0;
  return (
    <>
      <PageHeader title={`Welcome, ${user?.name?.split(' ')[0] ?? 'there'}`} subtitle={`How ${user?.partner?.brandName} is doing. Confirmed bookings, in IST.`}
        actions={<Segmented label="Time range" value={range} onChange={setRange} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />} />
      {error && <Alert>{messageOf(error)}</Alert>}
      {!data && loading && <SkeletonDashboard />}
      {data && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {!setupDone && (
            <Card className="mb-6">
              <h2 className="font-medium">Get ready to sell</h2>
              <ol className="mt-3 space-y-2 text-sm text-fg/70">
                <li>{data.counts.cinemas > 0 ? <Check size={14} className="inline text-emerald-600" aria-label="done" /> : '1.'} <Link className="text-gold-ink hover:underline" href="/cinemas">Add your cinema</Link></li>
                <li>{data.counts.screens > 0 ? <Check size={14} className="inline text-emerald-600" aria-label="done" /> : '2.'} <Link className="text-gold-ink hover:underline" href="/screens">Add a screen and design its seats</Link></li>
                <li>{user?.partner?.status === 'active' ? <Check size={14} className="inline text-emerald-600" aria-label="done" /> : '3.'} <Link className="text-gold-ink hover:underline" href="/verification">Submit verification details</Link></li>
                <li>4. <Link className="text-gold-ink hover:underline" href="/schedule">Schedule your first shows</Link></li>
              </ol>
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Sales" value={inrCompact(data.kpis.revenuePaise)} delta={change(data.kpis.revenuePaise, data.previous.revenuePaise)} />
            <Stat label="Tickets sold" value={num(data.kpis.tickets)} delta={change(data.kpis.tickets, data.previous.tickets)} />
            <Stat label="Occupancy" value={pct(data.kpis.occupancy)} delta={change(data.kpis.occupancy, data.previous.occupancy)} hint={`${num(data.kpis.showsHeld)} shows held`} />
            <Stat label="Average ticket" value={inr(data.kpis.avgTicketPaise)} hint={`${num(data.kpis.bookings)} bookings`} />
          </div>

          <ChartCard className="mt-6" title="Sales per day" subtitle={`Tickets and food, last ${data.range} days`}
            table={{ columns: ['Date', 'Sales', 'Tickets', 'Bookings'], rows: data.daily.map((d) => [d.date, inr(d.revenuePaise), d.tickets, d.bookings]) }}>
            <AreaChart ariaLabel="Sales per day" format={inr} formatAxis={inrCompact}
              data={data.daily.map((d) => { const l = fmtDateShort(`${d.date}T12:00:00+05:30`); return { label: l, detail: l, value: d.revenuePaise }; })} />
          </ChartCard>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <ChartCard title="Top movies" subtitle="By sales" table={{ columns: ['Movie', 'Sales', 'Tickets'], rows: data.topMovies.map((m) => [m.title, inr(m.revenuePaise), m.tickets]) }}>
              <BarList format={inrCompact} items={data.topMovies.map((m) => ({ label: m.title, value: m.revenuePaise, sub: `${num(m.tickets)} tickets` }))} />
            </ChartCard>
            <ChartCard title="Screens" subtitle="Sales, with how full they were" table={{ columns: ['Screen', 'Sales', 'Tickets', 'Occupancy'], rows: data.byScreen.map((s) => [`${s.cinemaName} · ${s.name}`, inr(s.revenuePaise), s.tickets, pct(s.occupancy)]) }}>
              <BarList format={inrCompact} items={data.byScreen.map((s) => ({ label: `${s.name} (${s.cinemaName})`, value: s.revenuePaise, sub: `${pct(s.occupancy)} full · ${num(s.tickets)} tickets` }))} />
            </ChartCard>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <ChartCard title="When people come" subtitle="Share of seats sold by weekday and show time"
              table={{ columns: ['Day', ...BANDS], rows: data.heatmap.map((row, i) => [DAYS[i]!, ...row.map((v) => (v === null ? '–' : pct(v)))]) }}>
              <Heatmap rowLabels={DAYS} colLabels={BANDS} values={data.heatmap} format={(v) => pct(v)} />
            </ChartCard>
            <Card>
              <div className="mb-3 flex items-center justify-between"><h3 className="font-medium">Next shows</h3><Link href="/schedule" className="text-xs text-gold-ink hover:underline">Open schedule</Link></div>
              {data.upcoming.length === 0 ? <EmptyState title="No upcoming shows" hint="Schedule shows to start selling." /> : (
                <ul className="divide-y divide-line text-sm">
                  {data.upcoming.map((s) => (
                    <li key={s.showId} className="flex items-center justify-between gap-3 py-2.5">
                      <Link href={`/shows/${s.showId}`} className="min-w-0 hover:underline"><p className="truncate font-medium">{s.movie}</p><p className="truncate text-xs text-fg/45">{fmtDateTime(s.startsAt)} · {s.screen}</p></Link>
                      <span className="shrink-0 text-xs tabular-nums text-fg/60">{s.sold}/{s.capacity} <span className="text-fg/35">sold</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
