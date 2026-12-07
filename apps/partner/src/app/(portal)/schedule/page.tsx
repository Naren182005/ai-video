'use client';

import { ArrowLeft, ArrowRight, SkeletonWeek } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import type { BulkShowsResult, SchedulableMovie, ScreenRow, ShowRow } from '@cinekart/contracts';
import { Alert, Badge, Button, ChipGroup, EmptyState, Field, Modal, PageHeader, Select, fmtTime, inr, istDay, istDayOf, istToIso, pct, useApi, useToast } from '@cinekart/ui';
import type { TheaterLayout } from '@cinekart/seat-geometry';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { messageOf } from '@/lib/errors';
import { SEAT_ORDER, SEAT_STYLE } from '@/lib/seat-style';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Monday of the week containing `day`. */
const weekStart = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return addDays(day, -((d.getUTCDay() + 6) % 7)); };
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function SchedulePage() {
  const { client, user } = useAuth();
  const [start, setStart] = useState(() => weekStart(istDay()));
  const [screenId, setScreenId] = useState('');
  const [single, setSingle] = useState(false);
  const [bulk, setBulk] = useState(false);
  const canEdit = user?.partner?.staffRole === 'owner' || user?.partner?.staffRole === 'manager';
  const isActive = user?.partner?.status === 'active';

  const screens = useApi(() => client.request<ScreenRow[]>('/partner/screens'), [client]);
  const movies = useApi(() => client.request<SchedulableMovie[]>('/partner/schedulable-movies'), [client]);
  const end = addDays(start, 6);
  const shows = useApi(() => client.request<ShowRow[]>(`/partner/shows?from=${start}&to=${end}${screenId ? `&screenId=${screenId}` : ''}`), [client, start, screenId]);

  const byDay = useMemo(() => {
    const map = new Map<string, ShowRow[]>();
    for (let i = 0; i < 7; i++) map.set(addDays(start, i), []);
    for (const s of shows.data ?? []) map.get(istDayOf(s.startsAt))?.push(s);
    return map;
  }, [shows.data, start]);

  const designed = (screens.data ?? []).filter((s) => s.isActive && s.seatCount);
  const today = istDay();

  return (
    <>
      <PageHeader title="Schedule" subtitle="What is playing, when. Click a show to manage its seats and prices."
        actions={canEdit && <><Button variant="secondary" disabled={!designed.length || !isActive} onClick={() => setBulk(true)}>Schedule many</Button><Button disabled={!designed.length || !isActive} onClick={() => setSingle(true)}>Add show</Button></>} />
      {canEdit && !isActive && <div className="mb-4"><Alert kind="warn">Scheduling unlocks once your company is verified and approved.</Alert></div>}
      {canEdit && isActive && screens.data && !designed.length && <div className="mb-4"><Alert kind="info">Design the seats of a screen first. <Link href="/screens" className="underline">Go to screens</Link></Alert></div>}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week"><ArrowLeft size={16} aria-hidden /></Button>
          <Button size="sm" variant="secondary" onClick={() => setStart(weekStart(istDay()))}>Today</Button>
          <Button size="sm" variant="secondary" onClick={() => setStart(addDays(start, 7))} aria-label="Next week"><ArrowRight size={16} aria-hidden /></Button>
        </div>
        <p className="text-sm font-medium">{dayLabel(start)} – {dayLabel(end)}</p>
        {(screens.data?.length ?? 0) > 1 && (
          <Select label="Screen" value={screenId} onChange={(e) => setScreenId(e.target.value)} className="ml-auto w-60"><option value="">All screens</option>{screens.data!.map((s) => <option key={s.id} value={s.id}>{s.cinemaName} · {s.name}</option>)}</Select>
        )}
      </div>

      {shows.error && <Alert>{messageOf(shows.error)}</Alert>}
      {!shows.data && shows.loading && <SkeletonWeek />}
      {shows.data && (
        <div className={`grid gap-2 md:grid-cols-7 ${shows.loading ? 'opacity-60' : ''}`}>
          {[...byDay.entries()].map(([day, list], i) => (
            <section key={day} aria-label={`${DAY_NAMES[i]} ${dayLabel(day)}`} className={`min-h-32 rounded-xl border p-2 ${day === today ? 'border-gold/50 bg-gold/[0.04]' : 'border-line bg-panel'}`}>
              <h3 className="mb-2 px-1 text-xs"><span className="font-medium text-fg/80">{DAY_NAMES[i]}</span> <span className="text-fg/40">{dayLabel(day)}</span></h3>
              <ul className="space-y-1.5">
                {list.map((s) => {
                  const fill = s.capacity ? s.sold / s.capacity : 0;
                  return (
                    <li key={s.id}>
                      <Link href={`/shows/${s.id}`} className={`block rounded-lg border border-line bg-ink p-2 text-xs transition hover:border-fg/30 ${s.status === 'cancelled' ? 'opacity-50' : ''}`}>
                        <p className="font-medium tabular-nums">{fmtTime(s.startsAt)} <span className="font-normal text-fg/40">– {fmtTime(s.endsAt)}</span></p>
                        <p className="mt-0.5 truncate text-fg/80">{s.movieTitle}</p>
                        <p className="truncate text-fg/40">{s.screenName} · {s.format}</p>
                        {s.status === 'cancelled' ? <Badge tone="warn">Cancelled</Badge> : (
                          <div className="mt-1.5" title={`${s.sold} of ${s.capacity} seats sold`}>
                            <div className="h-1.5 rounded-r-[3px] bg-fg/10"><div className="h-full rounded-r-[3px] bg-brand" style={{ width: `${Math.min(100, fill * 100)}%` }} /></div>
                            <p className="mt-0.5 text-[11px] text-fg/45">{s.sold}/{s.capacity} · {pct(fill)}</p>
                          </div>
                        )}
                      </Link>
                    </li>
                  );
                })}
                {!list.length && <li className="px-1 py-3 text-center text-[11px] text-fg/25">No shows</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
      {shows.data && !shows.data.length && <div className="mt-4"><EmptyState title="Nothing scheduled this week" hint={canEdit ? 'Add a show, or schedule a whole run in one go.' : undefined} /></div>}

      {(single || bulk) && screens.data && movies.data && (
        <ScheduleDialog mode={bulk ? 'bulk' : 'single'} screens={designed} movies={movies.data} onClose={() => { setSingle(false); setBulk(false); }} onDone={() => shows.reload()} defaultDay={start > today ? start : today} />
      )}
    </>
  );
}

function ScheduleDialog({ mode, screens, movies, onClose, onDone, defaultDay }: { mode: 'single' | 'bulk'; screens: ScreenRow[]; movies: SchedulableMovie[]; onClose: () => void; onDone: () => void; defaultDay: string }) {
  const { client } = useAuth();
  const toast = useToast();
  const [screenId, setScreenId] = useState(screens[0]?.id ?? '');
  const [movieId, setMovieId] = useState(movies[0]?.id ?? '');
  const [language, setLanguage] = useState('');
  const [format, setFormat] = useState('');
  const [adMinutes, setAdMinutes] = useState('15');
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState('18:00');
  const [toDay, setToDay] = useState(addDays(defaultDay, 6));
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [times, setTimes] = useState('10:00, 14:00, 18:00, 21:30');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [types, setTypes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<BulkShowsResult | null>(null);

  const screen = screens.find((s) => s.id === screenId);
  const movie = movies.find((m) => m.id === movieId);
  const formats = (screen?.formats ?? []).filter((f) => !movie?.formats.length || movie.formats.includes(f));

  useEffect(() => { if (movie && !movie.languages.includes(language)) setLanguage(movie.languages[0] ?? ''); }, [movie, language]);
  useEffect(() => { if (formats.length && !formats.includes(format)) setFormat(formats[0]!); }, [formats, format]);
  // The prices needed are the seat types actually in this screen's layout. Prefill from the screen's defaults.
  useEffect(() => {
    if (!screen) return;
    let live = true;
    client.request<{ layout: TheaterLayout | null }>(`/partner/screens/${screen.id}/layout`).then((r) => {
      if (!live || !r.layout) return;
      const present = SEAT_ORDER.filter((t) => r.layout!.rows.some((row) => row.seats.some((s) => s.type === t)));
      setTypes(present);
      setPrices(Object.fromEntries(present.map((t) => [t, screen.defaultPrices?.[t] ? String(screen.defaultPrices[t]! / 100) : ''])));
    }, () => undefined);
    return () => { live = false; };
  }, [client, screen]);

  const submit = async () => {
    setErr(null);
    const priceBody: Record<string, number> = {};
    for (const t of types) {
      const v = Number(prices[t]);
      if (!prices[t] || !Number.isFinite(v)) return setErr(`Set a ticket price for ${SEAT_STYLE[t as keyof typeof SEAT_STYLE].label} seats.`);
      priceBody[t] = Math.round(v * 100);
    }
    const common = { screenId, movieId, language, format, prices: priceBody, adMinutes: Number(adMinutes) };
    setBusy(true);
    try {
      if (mode === 'single') {
        await client.request('/partner/shows', { method: 'POST', body: JSON.stringify({ ...common, startsAt: istToIso(day, time) }) });
        toast.ok('Show added');
        onDone(); onClose();
      } else {
        const list = times.split(',').map((t) => t.trim()).filter(Boolean);
        if (list.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) throw new Error('Times must look like 10:00, 14:30 (24-hour).');
        const r = await client.request<BulkShowsResult>('/partner/shows/bulk', { method: 'POST', body: JSON.stringify({ ...common, fromDate: day, toDate: toDay, weekdays, times: list }) });
        setResult(r); onDone();
        if (!r.skipped.length) { toast.ok(`${r.created} shows added`); onClose(); }
      }
    } catch (e) { setErr(messageOf(e)); } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Modal open title="Scheduling finished" onClose={onClose}>
        <Alert kind={result.created ? 'ok' : 'warn'}>{result.created} added, {result.skipped.length} skipped.</Alert>
        {result.skipped.length > 0 && (
          <ul className="mt-3 max-h-56 space-y-1 overflow-auto text-sm text-fg/65">
            {result.skipped.map((s) => <li key={s.startsAt}>{new Date(s.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}: {s.reason}</li>)}
          </ul>
        )}
        <div className="mt-5 flex justify-end"><Button onClick={onClose}>Done</Button></div>
      </Modal>
    );
  }

  const runtime = movie ? movie.runtimeMin + Number(adMinutes || 0) : null;
  return (
    <Modal open title={mode === 'single' ? 'Add a show' : 'Schedule many shows'} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Screen" value={screenId} onChange={(e) => setScreenId(e.target.value)}>{screens.map((s) => <option key={s.id} value={s.id}>{s.cinemaName} · {s.name} ({s.seatCount} seats)</option>)}</Select>
        <Select label="Movie" value={movieId} onChange={(e) => setMovieId(e.target.value)}>{movies.map((m) => <option key={m.id} value={m.id}>{m.title}{m.status === 'coming_soon' ? ' (coming soon)' : ''}</option>)}</Select>
        <Select label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>{movie?.languages.map((l) => <option key={l}>{l}</option>)}</Select>
        <Select label="Format" value={format} onChange={(e) => setFormat(e.target.value)} hint={!formats.length ? 'This screen and movie share no format' : undefined}>{formats.map((f) => <option key={f} value={f}>{f.replace('_', ' ')}</option>)}</Select>
        {mode === 'single' ? (
          <><Field label="Date" type="date" min={istDay()} value={day} onChange={(e) => setDay(e.target.value)} /><Field label="Start time" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></>
        ) : (
          <>
            <Field label="From" type="date" min={istDay()} value={day} onChange={(e) => setDay(e.target.value)} />
            <Field label="To" type="date" min={day} value={toDay} onChange={(e) => setToDay(e.target.value)} hint="Up to 31 days" />
            <div className="sm:col-span-2"><ChipGroup label="On these days" options={DAY_NAMES.map((d, i) => ({ value: i, label: d }))} value={weekdays} onChange={setWeekdays} /></div>
            <Field className="sm:col-span-2" label="Start times (24-hour, IST)" value={times} onChange={(e) => setTimes(e.target.value)} hint="Comma separated. Times that clash with another show are skipped and listed." />
          </>
        )}
        <Field label="Ads and trailers before the film (min)" type="number" min={0} max={45} value={adMinutes} onChange={(e) => setAdMinutes(e.target.value)} hint={runtime ? `Each show blocks ${runtime} min plus ${screen?.cleaningBufferMin ?? 15} min cleaning` : undefined} />
      </div>
      <div className="mt-5">
        <p className="text-sm text-fg/70">Ticket prices (₹, before tax)</p>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {types.map((t) => <Field key={t} label={SEAT_STYLE[t as keyof typeof SEAT_STYLE].label} type="number" min={10} max={5000} value={prices[t] ?? ''} onChange={(e) => setPrices({ ...prices, [t]: e.target.value })} />)}
        </div>
        {types.length > 0 && Object.values(prices).some((p) => p) && <p className="mt-1 text-xs text-fg/40">Cheapest {inr(Math.min(...Object.values(prices).filter(Boolean).map((p) => Number(p) * 100)))}</p>}
      </div>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      <div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!formats.length || !types.length} onClick={submit}>{mode === 'single' ? 'Add show' : 'Schedule'}</Button></div>
    </Modal>
  );
}
