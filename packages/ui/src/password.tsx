'use client';

import { type FormEvent, useState } from 'react';
import { Alert, Button, Card, Field } from './primitives';

/** Used on the forced "choose a new password" gate and in account settings. */
export function ChangePasswordForm({ onSubmit, forced, onDone }: { onSubmit: (current: string, next: string) => Promise<void>; forced?: boolean; onDone?: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (next !== again) return setErr('The new passwords do not match.');
    setBusy(true);
    try {
      await onSubmit(current, next);
      setDone(true);
      setCurrent(''); setNext(''); setAgain('');
      onDone?.();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not change the password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-md">
      <h2 className="text-lg font-semibold">{forced ? 'Choose a new password' : 'Change password'}</h2>
      {forced && <p className="mt-1 text-sm text-fg/55">You signed in with a temporary password. Set your own to continue.</p>}
      <form onSubmit={submit} className="mt-4 space-y-4">
        <Field label={forced ? 'Temporary password' : 'Current password'} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label="New password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." value={next} onChange={(e) => setNext(e.target.value)} />
        <Field label="Repeat new password" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        {err && <Alert>{err}</Alert>}
        {done && <Alert kind="ok">Password changed. Your other sessions were signed out.</Alert>}
        <Button type="submit" loading={busy} className="w-full">Save password</Button>
      </form>
    </Card>
  );
}
