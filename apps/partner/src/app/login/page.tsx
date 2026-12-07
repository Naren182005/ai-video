'use client';

import { ApiRequestError, useAuth } from '@cinekart/auth-client';
import { AUTH_ERROR } from '@cinekart/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { AuthStage } from '@cinekart/ui';
import { Alert, Field, primaryButton } from '@/components/ui';

export default function LoginPage() {
  const { client, status } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'authenticated') router.replace('/dashboard');
  }, [status, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await client.staffLogin({ email, password, ...(needTotp ? { totp } : {}) });
      router.replace('/dashboard');
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === AUTH_ERROR.TOTP_REQUIRED) setNeedTotp(true);
      else setError(err instanceof ApiRequestError ? err.message : 'Could not reach CineKart. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage brand="Partner" headline="Run the house." blurb="Schedules, seats, prices, box office and payouts for every screen you run, in one place." title="Sign in">
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Work email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {needTotp && (
            <Field label="Authenticator code" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={6}
              value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))} hint="From your authenticator app" />
          )}
          {error && <Alert>{error}</Alert>}
          <button disabled={busy} className={primaryButton}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="mt-5 text-sm text-fg/60">
          New theater company? <Link href="/register" className="text-gold-ink hover:underline">Create a partner account</Link>
        </p>
      </AuthStage>
  );
}
