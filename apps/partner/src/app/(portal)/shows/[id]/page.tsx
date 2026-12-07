'use client';

import { X, SkeletonDetail } from '@cinekart/ui';

import { useAuth } from '@cinekart/auth-client';
import type { ShowDetailPartner } from '@cinekart/contracts';
import { Alert, Badge, Button, Card, ConfirmDialog, Field, PageHeader, fmtDateTime, inr, useApi, useToast } from '@cinekart/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { messageOf } from '@/lib/errors';
import { gridCols, spanOf } from '@/lib/layout-tools';
import { SEAT_ORDER, SEAT_STYLE } from '@/lib/seat-style';

const CELL = 28;

export default function ShowDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { client, user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(() => client.request<ShowDetailPartner>(`/partner/shows/${id}`), [client, id]);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState('House seat');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [prices, setPrices] = useState<Record<string, string> | null>(null);

  const role = user?.partner?.staffRole;
  const canEdit = role === 'owner' || role === 'manager';

  if (error) return <Alert>{messageOf(error)} <Link className="underline" href="/schedule">Back to schedule</Link></Alert>;
  if (!data) return <SkeletonDetail />;

  const show = data;
  const started = new Date(show.startsAt) <= new Date();
  const locked = show.status === 'cancelled' || started;
  const blockReason = new Map(show.blocks.map((b) => [b.seatKey, b.reason]));
  const cols = gridCols(show.layout);
  const typesPresent = SEAT_ORDER.filter((t) => show.layout.rows.some((r) => r.seats.some((s) => s.type === t)));
  const counts = { sold: 0, held: 0, blocked: 0 };
  for (const s of Object.values(show.seatStates)) counts[s]++;
  const total = show.layout.rows.reduce((n, r) => n + r.seats.length, 0);
  const selectedBlocked = picked.filter((k) => show.seatStates[k] === 'blocked');
  const selectedFree = picked.filter((k) => !show.seatStates[k]);

  const toggle = (key: string) => {
    const st = show.seatStates[key];
    if (locked || !canEdit || st === 'sold' || st === 'held') return;
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  };

  const act = async (path: string, body?: unknown, ok?: string) => {
    setBusy(true);
    try {
      const next = await client.request<ShowDetailPartner>(`/partner/shows/${id}${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      setData(next); setPicked([]); if (ok) toast.ok(ok);
    } catch (e) { toast.error(messageOf(e)); } finally { setBusy(false); }
  };

  const savePrices = async () => {
    if (!prices) return;
    const body: Record<string, number> = {};
    for (const t of typesPresent) {
      const v = Number(prices[t]);
      if (!prices[t] || !Number.isFinite(v)) return toast.error(`Set a price for ${SEAT_STYLE[t].label}`);
      body[t] = Math.round(v * 100);
    }
    setBusy(true);
    try {
      setData(await client.request<ShowDetailPartner>(`/partner/shows/${id}`, { method: 'PATCH', body: JSON.stringify({ prices: body }) }));
      setPrices(null); toast.ok('Prices updated');
    } catch (e) { toast.error(messageOf(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={show.movieTitle} subtitle={`${show.cinemaName} · ${show.screenName} · ${fmtDateTime(show.startsAt)} · ${show.language} · ${show.format.replace('_', ' ')}`}
        actions={<><Link href="/schedule" className="text-sm text-fg/60 underline">Schedule</Link>{canEdit && !locked && <Button variant="danger" onClick={() => setCancelling(true)}>Cancel show</Button>}</>} />
      {show.status === 'cancelled' && <div className="mb-4"><Alert kind="warn">This show was cancelled.</Alert></div>}
      {started && show.status !== 'cancelled' && <div className="mb-4"><Alert kind="info">This show has started, so it can no longer be edited.</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <div className="overflow-auto">
            <div className="mx-auto w-fit">
              <div className="mx-auto mb-4 h-1.5 rounded-full bg-fg/50" style={{ width: Math.min(cols * CELL, 520) }} aria-hidden />
              <p className="mb-3 text-center text-[11px] uppercase tracking-widest text-fg/35">Screen</p>
              <div role="grid" aria-label="Seat map">
                {show.layout.rows.map((row) => (
                  <div key={row.label} role="row" className={`flex items-center ${row.gapBeforeM ? 'mt-3' : ''}`} style={{ height: CELL }}>
                    <span className="w-6 text-center text-[11px] text-fg/35">{row.label}</span>
                    <div className="relative" style={{ width: cols * CELL, height: CELL }}>
                      {row.seats.map((seat) => {
                        const st = show.seatStates[seat.id];
                        const style = SEAT_STYLE[seat.type];
                        const sel = picked.includes(seat.id);
                        const title = `${seat.id} · ${style.label}${st ? ` · ${st}${st === 'blocked' ? `: ${blockReason.get(seat.id) ?? ''}` : ''}` : ''}`;
                        return (
                          <button key={seat.id} type="button" role="gridcell" aria-label={title} aria-pressed={sel} title={title} disabled={locked || !canEdit || st === 'sold' || st === 'held'}
                            onClick={() => toggle(seat.id)}
                            className={`absolute top-0.5 flex items-center justify-center rounded-md text-[10px] font-medium text-black/70 transition disabled:cursor-default ${sel ? 'ring-2 ring-fg' : ''}`}
                            style={{
                              left: seat.col * CELL + 1, width: spanOf(seat.type) * CELL - 2, height: CELL - 4,
                              background: st === 'sold' ? '#4a4d59' : st === 'held' ? 'repeating-linear-gradient(45deg,#4a4d59,#4a4d59 3px,#33353e 3px,#33353e 6px)' : st === 'blocked' ? 'transparent' : style.color,
                              border: st === 'blocked' ? `1.5px dashed ${style.color}` : undefined,
                              color: st === 'sold' || st === 'blocked' || st === 'held' ? 'rgba(255,255,255,.6)' : undefined,
                            }}>
                            {st === 'sold' ? <X size={12} aria-hidden /> : st === 'blocked' ? 'B' : st === 'held' ? '…' : seat.number}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg/60">
            {typesPresent.map((t) => <li key={t} className="flex items-center gap-1.5"><span className="inline-block size-3 rounded" style={{ background: SEAT_STYLE[t].color }} />{SEAT_STYLE[t].label}</li>)}
            <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded bg-[#4a4d59]" />Sold</li>
            <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded border border-dashed border-fg/60" />Blocked (B)</li>
            <li className="flex items-center gap-1.5"><span className="inline-block size-3 rounded bg-[#33353e]" />Being paid for …</li>
          </ul>
        </Card>

        <div className="space-y-4">
          <Card title="Sales">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-fg/45">Sold</dt><dd className="text-lg font-semibold tabular-nums">{show.sold}<span className="text-sm font-normal text-fg/40"> / {total}</span></dd></div>
              <div><dt className="text-fg/45">In payment</dt><dd className="text-lg font-semibold tabular-nums">{counts.held}</dd></div>
              <div><dt className="text-fg/45">Blocked</dt><dd className="text-lg font-semibold tabular-nums">{counts.blocked}</dd></div>
              <div><dt className="text-fg/45">Status</dt><dd><Badge tone={show.status === 'cancelled' ? 'warn' : 'good'}>{show.status.replace('_', ' ')}</Badge></dd></div>
            </dl>
          </Card>

          {canEdit && !locked && (
            <Card title="Block seats">
              <p className="text-sm text-fg/55">Click free seats on the map to select them. Blocked seats cannot be sold online.</p>
              <p className="mt-2 text-sm">{picked.length ? `${picked.length} selected: ${picked.slice(0, 6).join(', ')}${picked.length > 6 ? '…' : ''}` : 'No seats selected'}</p>
              <Field className="mt-3" label="Reason" value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" loading={busy} disabled={!selectedFree.length || reason.trim().length < 2} onClick={() => act('/blocks', { seatKeys: selectedFree, reason: reason.trim() }, 'Seats blocked')}>Block {selectedFree.length || ''}</Button>
                <Button size="sm" variant="secondary" loading={busy} disabled={!selectedBlocked.length} onClick={() => act('/unblock', { seatKeys: selectedBlocked }, 'Seats released')}>Release {selectedBlocked.length || ''}</Button>
                {picked.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button>}
              </div>
            </Card>
          )}

          <Card title="Ticket prices">
            {prices ? (
              <div className="space-y-3">
                {typesPresent.map((t) => <Field key={t} label={SEAT_STYLE[t].label} type="number" min={10} max={5000} value={prices[t] ?? ''} onChange={(e) => setPrices({ ...prices, [t]: e.target.value })} />)}
                <p className="text-xs text-fg/40">Applies to seats sold from now on. Existing bookings keep the price they paid.</p>
                <div className="flex gap-2"><Button size="sm" loading={busy} onClick={savePrices}>Save</Button><Button size="sm" variant="ghost" onClick={() => setPrices(null)}>Cancel</Button></div>
              </div>
            ) : (
              <>
                <ul className="space-y-1.5 text-sm">
                  {typesPresent.map((t) => <li key={t} className="flex justify-between"><span className="text-fg/60">{SEAT_STYLE[t].label}</span><span className="tabular-nums">{show.prices[t] != null ? inr(show.prices[t]!) : '–'}</span></li>)}
                </ul>
                {canEdit && !locked && <Button className="mt-3" size="sm" variant="secondary" onClick={() => setPrices(Object.fromEntries(typesPresent.map((t) => [t, show.prices[t] != null ? String(show.prices[t]! / 100) : ''])))}>Change prices</Button>}
              </>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog open={cancelling} title="Cancel this show?" body={show.sold > 0 ? 'Seats have already been sold. Contact support to cancel shows with bookings so customers are refunded.' : 'The show is removed from sale. This cannot be undone.'} confirmLabel="Cancel show" danger
        onClose={() => setCancelling(false)} onConfirm={async () => { setCancelling(false); await act('/cancel', undefined, 'Show cancelled'); }} />
    </>
  );
}
