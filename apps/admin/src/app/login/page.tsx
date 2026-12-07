'use client';

import { ApiRequestError, useAuth } from '@cinekart/auth-client';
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
      await client.staffLogin({ email, password, totp });
      router.replace('/dashboard');
    } catch (err) {
      setTotp('');
      setError(err instanceof ApiRequestError ? err.message : 'Could not reach CineKart. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage brand="Admin" headline="Mission control." blurb="The catalogue, partners, money and safety of the whole CineKart platform." title="Administrator sign-in">
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field label="Authenticator code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}
            value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))} />
          {error && <Alert>{error}</Alert>}
          <button disabled={busy || totp.length !== 6} className={primaryButton}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="mt-5 text-xs text-fg/40">Admin accounts are created by the platform owner. There is no public sign-up.</p>
      </AuthStage>
  );
}
