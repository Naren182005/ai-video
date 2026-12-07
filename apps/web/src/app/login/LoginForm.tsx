'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'signup';
type SignupRole = 'user' | 'creator';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next');

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<SignupRole>('user');
  const [bkashNumber, setBkashNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const supabase = createClient();

      if (mode === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;

        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .single();

        const userRole = profile?.role ?? 'user';
        const destination =
          next && next.startsWith('/') && !next.startsWith('//')
            ? next
            : userRole === 'admin'
              ? '/admin'
              : userRole === 'creator'
                ? '/creator'
                : '/';

        window.location.assign(destination);
        return;
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            name: name.trim() || email.split('@')[0],
            role,
            bkash_number: role === 'creator' ? bkashNumber.trim() || null : null,
          },
        },
      });
      if (signUpError) throw signUpError;

      if (signUpData.session) {
        window.location.assign(role === 'creator' ? '/creator' : '/');
      } else {
        setNotice(
          'Account created! If email confirmation is enabled in Supabase, check your inbox, then sign in.'
        );
        setMode('signin');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex gap-2 rounded-full bg-ink p-1">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setError(null);
          }}
          className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
            mode === 'signin'
              ? 'bg-night text-white shadow-sm'
              : 'text-fg/60 hover:text-fg'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
          }}
          className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
            mode === 'signup'
              ? 'bg-night text-white shadow-sm'
              : 'text-fg/60 hover:text-fg'
          }`}
        >
          Create account
        </button>
      </div>

      <h1 className="mt-6 font-display text-2xl font-black text-fg">
        {mode === 'signin' ? 'Welcome back' : 'Join CineKart'}
      </h1>
      <p className="mt-1 text-sm text-fg/60">
        {mode === 'signin'
          ? 'Sign in with your email and password.'
          : 'Watch short dramas in 3D or upload your own series as a creator.'}
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-brand"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {mode === 'signup' && (
          <>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-fg/60">
                I want to
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('user')}
                  className={`rounded-2xl border px-3 py-2.5 text-left text-sm transition ${
                    role === 'user'
                      ? 'border-brand bg-brand/10 font-semibold text-fg'
                      : 'border-line text-fg/70 hover:border-fg/30'
                  }`}
                >
                  <div className="font-semibold">Watch dramas</div>
                  <div className="text-xs text-fg/55">Viewer account</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('creator')}
                  className={`rounded-2xl border px-3 py-2.5 text-left text-sm transition ${
                    role === 'creator'
                      ? 'border-brand bg-brand/10 font-semibold text-fg'
                      : 'border-line text-fg/70 hover:border-fg/30'
                  }`}
                >
                  <div className="font-semibold">Upload series</div>
                  <div className="text-xs text-fg/55">Creator (20% share)</div>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold uppercase tracking-wider text-fg/60">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your display name"
                className="mt-1.5 w-full rounded-xl border border-line bg-ink/50 px-3.5 py-2.5 text-sm text-fg focus:border-brand focus:outline-none"
              />
            </div>

            {role === 'creator' && (
              <div>
                <label htmlFor="auth-bkash" className="block text-xs font-semibold uppercase tracking-wider text-fg/60">
                  bKash Number (for payouts)
                </label>
                <input
                  id="auth-bkash"
                  type="tel"
                  value={bkashNumber}
                  onChange={(e) => setBkashNumber(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="mt-1.5 w-full rounded-xl border border-line bg-ink/50 px-3.5 py-2.5 text-sm text-fg focus:border-brand focus:outline-none"
                />
              </div>
            )}
          </>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-semibold uppercase tracking-wider text-fg/60">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-xl border border-line bg-ink/50 px-3.5 py-2.5 text-sm text-fg focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-semibold uppercase tracking-wider text-fg/60">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="mt-1.5 w-full rounded-xl border border-line bg-ink/50 px-3.5 py-2.5 text-sm text-fg focus:border-brand focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand/90 disabled:opacity-50"
        >
          {busy
            ? 'Please wait...'
            : mode === 'signin'
              ? 'Sign in'
              : 'Create account'}
        </button>
      </form>
    </div>
  );
}
