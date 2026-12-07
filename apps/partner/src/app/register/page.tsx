'use client';

import { ApiRequestError, useAuth } from '@cinekart/auth-client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { AuthStage } from '@cinekart/ui';
import { Alert, Field, primaryButton } from '@/components/ui';

export default function RegisterPage() {
  const { client } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ brandName: '', legalName: '', name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await client.registerPartner({
        brandName: form.brandName,
        legalName: form.legalName,
        name: form.name,
        email: form.email,
        password: form.password,
        ...(form.phone ? { phone: form.phone } : {}),
      });
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not reach CineKart. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthStage brand="Partner" headline="Fill every seat." blurb="List your theatre on CineKart. Audiences pick their exact seat in a 3D model of your hall, so they book with confidence." title="Create your partner account" wide>
        <p className="mt-1 text-sm text-fg/60">Create your company account. You'll add GST and bank details for verification next.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Theatre / brand name" required minLength={2} maxLength={80} value={form.brandName} onChange={set('brandName')} />
          <Field label="Registered company name" required minLength={2} maxLength={120} value={form.legalName} onChange={set('legalName')} hint="As on your GST registration" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name" required autoComplete="name" value={form.name} onChange={set('name')} />
            <Field label="Mobile (optional)" type="tel" autoComplete="tel-national" inputMode="numeric" value={form.phone} onChange={set('phone')} />
          </div>
          <Field label="Work email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
          <Field label="Password" type="password" autoComplete="new-password" required minLength={10} maxLength={128}
            value={form.password} onChange={set('password')} hint="At least 10 characters. A passphrase works well." />
          {error && <Alert>{error}</Alert>}
          <button disabled={busy} className={primaryButton}>{busy ? 'Creating account…' : 'Create partner account'}</button>
        </form>
        <p className="mt-5 text-sm text-fg/60">Already registered? <Link href="/login" className="text-gold-ink hover:underline">Sign in</Link></p>
    </AuthStage>
  );
}
