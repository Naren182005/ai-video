'use client';

import { useAuth } from '@cinekart/auth-client';
import type { SettingRow } from '@cinekart/contracts';
import { Alert, Button, Card, PageHeader, useApi, useToast, SkeletonDetail } from '@cinekart/ui';
import { useEffect, useState } from 'react';
import { messageOf } from '@/lib/errors';

/** Stored in paise / basis points; edited as rupees / percent. */
const toDisplay = (s: SettingRow) => (s.unit === 'paise' || s.unit === 'bps' ? s.value / 100 : s.value);
const fromDisplay = (s: SettingRow, v: number) => (s.unit === 'paise' || s.unit === 'bps' ? Math.round(v * 100) : Math.round(v));
const UNIT: Record<SettingRow['unit'], string> = { paise: '₹', bps: '%', minutes: 'minutes', count: 'seats' };

export default function SettingsPage() {
  const { client } = useAuth();
  const { data, error, setData } = useApi(() => client.request<SettingRow[]>('/admin/settings'), [client]);
  if (error) return <Alert>{messageOf(error)}</Alert>;
  if (!data) return <SkeletonDetail />;
  return (
    <>
      <PageHeader title="Platform settings" subtitle="Rules that apply across every theater. Changes affect new bookings only and are written to the audit log." />
      <div className="grid gap-4 md:grid-cols-2">
        {data.map((s) => <SettingCard key={s.key} s={s} onSaved={setData} />)}
      </div>
    </>
  );
}

function SettingCard({ s, onSaved }: { s: SettingRow; onSaved: (all: SettingRow[]) => void }) {
  const { client } = useAuth();
  const toast = useToast();
  const [v, setV] = useState(String(toDisplay(s)));
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(String(toDisplay(s))), [s]);
  const dirty = Number(v) !== toDisplay(s);
  const save = async () => {
    setBusy(true);
    try {
      onSaved(await client.request<SettingRow[]>(`/admin/settings/${s.key}`, { method: 'PUT', body: JSON.stringify({ value: fromDisplay(s, Number(v)) }) }));
      toast.ok(`${s.label} updated`);
    } catch (e) { toast.error(messageOf(e)); } finally { setBusy(false); }
  };
  const lo = toDisplay({ ...s, value: s.min }); const hi = toDisplay({ ...s, value: s.max });
  return (
    <Card>
      <h2 className="font-medium">{s.label}</h2>
      <p className="mt-1 text-sm text-fg/50">{s.description}</p>
      <div className="mt-4 flex items-center gap-3">
        <input aria-label={s.label} type="number" min={lo} max={hi} step={s.unit === 'paise' || s.unit === 'bps' ? 0.25 : 1} value={v} onChange={(e) => setV(e.target.value)}
          className="w-32 rounded-lg border border-line bg-ink px-3 py-2 text-sm tabular-nums outline-none focus:border-gold" />
        <span className="text-sm text-fg/50">{UNIT[s.unit]}</span>
        <Button size="sm" className="ml-auto" disabled={!dirty} loading={busy} onClick={save}>Save</Button>
      </div>
      <p className="mt-2 text-xs text-fg/35">Allowed: {lo}–{hi} {UNIT[s.unit]}</p>
    </Card>
  );
}
