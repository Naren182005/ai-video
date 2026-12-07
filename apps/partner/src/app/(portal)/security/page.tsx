'use client';

import { ApiRequestError, useAuth } from '@cinekart/auth-client';
import type { TotpSetup } from '@cinekart/contracts';
import QRCode from 'qrcode';
import { type FormEvent, useState } from 'react';
import { Alert, Card, Field, primaryButton } from '@/components/ui';
import { ChangePasswordForm } from '@cinekart/ui';

export default function Security() {
  const { client, user } = useAuth();
  const [setup, setSetup] = useState<(TotpSetup & { qr: string }) | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof ApiRequestError ? e.message : 'Something went wrong. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      const s = await client.totpSetup();
      setSetup({ ...s, qr: await QRCode.toDataURL(s.otpauthUri, { margin: 1, width: 192 }) });
    });

  const confirm = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await client.totpEnable(code);
      setSetup(null);
      setCode('');
      setMsg({ kind: 'ok', text: 'Two-factor sign-in is on. You will need a code each time you sign in.' });
    });
  };

  const disable = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await client.totpDisable(code);
      setCode('');
      setMsg({ kind: 'ok', text: 'Two-factor sign-in is off.' });
    });
  };

  return (
    <div className="space-y-8">
    <ChangePasswordForm onSubmit={async (c, n) => void (await client.changePassword(c, n))} />
    <Card className="max-w-xl">
      <h1 className="text-xl font-semibold">Two-factor sign-in</h1>
      <p className="mt-1 text-sm text-fg/60">
        A code from an authenticator app (Google Authenticator, 1Password, Authy) protects your company's ticket sales and payouts, even if your password leaks.
      </p>
      {msg && <div className="mt-4"><Alert kind={msg.kind}>{msg.text}</Alert></div>}

      {user?.totpEnabled ? (
        <form onSubmit={disable} className="mt-6 space-y-4">
          <p className="text-sm text-emerald-700">Two-factor is on.</p>
          <Field label="Enter a current code to turn it off" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button disabled={busy || code.length !== 6} className="w-full rounded-lg border border-line py-2.5 hover:bg-fg/5 disabled:opacity-50">Turn off two-factor</button>
        </form>
      ) : setup ? (
        <form onSubmit={confirm} className="mt-6 space-y-4">
          <p className="text-sm text-fg/70">1. Scan this QR code with your authenticator app.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="Authenticator QR code" width={192} height={192} className="rounded-lg bg-white p-2" />
          <p className="text-xs text-fg/50">Can't scan? Enter this key manually: <code className="select-all break-all text-fg/80">{setup.secret}</code></p>
          <p className="text-sm text-fg/70">2. Enter the 6-digit code it shows.</p>
          <Field label="Authenticator code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button disabled={busy || code.length !== 6} className={primaryButton}>Turn on two-factor</button>
        </form>
      ) : (
        <button onClick={start} disabled={busy} className={`mt-6 ${primaryButton}`}>Set up two-factor</button>
      )}
    </Card>
    </div>
  );
}
