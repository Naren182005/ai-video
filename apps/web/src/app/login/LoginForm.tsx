'use client';

import { ApiRequestError, safeNext, useAuth } from '@cinekart/auth-client';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';

export function LoginForm() {
  const { client, status } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Visitors who arrive already signed in are sent on. Not applied to a sign-in this form just performed:
  // that one decides its own destination (new customers go to the profile step first).
  const signingIn = useRef(false);
  useEffect(() => {
    if (status === 'authenticated' && !signingIn.current) router.replace(next);
  }, [status, next, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Could not reach CineKart. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      const res = await client.requestOtp(phone);
      setDevCode(res.devCode ?? null);
      setStep('code');
      setCooldown(30);
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      signingIn.current = true;
      let session;
      try {
        session = await client.verifyOtp(phone, code);
      } catch (e) {
        signingIn.current = false;
        throw e;
      }
      // First-time customers (no name yet) finish their profile before browsing on.
      router.replace(session.isNewUser || !session.user.name ? `/account?welcome=1&next=${encodeURIComponent(next)}` : next);
    });
  };

  return (
    <>
      <h1 className="font-display text-3xl font-black">Sign in or create account</h1>
      <p className="mt-1 text-sm text-fg/60">Use your mobile number. Enter the one-time code to continue.</p>

      {step === 'phone' ? (
        <form onSubmit={sendCode} className="mt-6 space-y-4">
          <label className="block text-sm">
            <span className="text-fg/70">Mobile number</span>
            <div className="mt-1 flex">
              <span className="grid place-items-center rounded-l-lg border border-r-0 border-line bg-ink px-3 text-fg/60">+91</span>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                autoFocus
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                placeholder="98765 43210"
                className="w-full rounded-r-lg border border-line bg-paper px-3 py-3 outline-none focus:border-fg/50"
              />
            </div>
          </label>
          <ErrorLine message={error} />
          <button disabled={busy || phone.length !== 10} className="w-full rounded-full bg-brand py-3 font-semibold text-white transition hover:bg-brand-ink disabled:opacity-50">
            {busy ? 'Sending…' : 'Send code'}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-6 space-y-4">
          <label className="block text-sm">
            <span className="text-fg/70">Enter the 6-digit code for +91 {phone}</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              placeholder="••••••"
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-3 text-center text-xl tracking-[0.5em] outline-none focus:border-fg/50"
            />
          </label>
          {devCode && <p className="rounded-md bg-amber-100 px-3 py-2 text-xs text-amber-800">Your demo code is <strong>{devCode}</strong>. Enter it above to continue.</p>}
          <ErrorLine message={error} />
          <button disabled={busy || code.length !== 6} className="w-full rounded-full bg-brand py-3 font-semibold text-white transition hover:bg-brand-ink disabled:opacity-50">
            {busy ? 'Checking…' : 'Verify and continue'}
          </button>
          <div className="flex justify-between text-sm text-fg/60">
            <button type="button" onClick={() => { setStep('phone'); setCode(''); setError(null); }} className="hover:text-fg">
              Change number
            </button>
            <button type="button" disabled={cooldown > 0 || busy} onClick={() => sendCode()} className="hover:text-fg disabled:opacity-50">
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function ErrorLine({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
      {message}
    </p>
  ) : null;
}
