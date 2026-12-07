import { LiveIcon, Film, Sparkles, Check, Ticket } from '@/components/Icon';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <main id="main-content" className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-5xl items-center gap-10 px-4 py-10 md:grid-cols-2">
      <aside className="relative hidden overflow-hidden rounded-3xl bg-night p-10 text-white shadow-2xl md:block" aria-hidden="true">
        <div className="absolute -right-16 -top-16 size-64 rounded-full bg-brand/40 blur-3xl" />
        <div className="absolute -bottom-20 -left-10 size-64 rounded-full bg-accent/40 blur-3xl" />
        <div className="relative">
          <p className="font-mono text-xs uppercase tracking-widest text-gold">Short Drama Platform</p>
          <h2 className="mt-4 font-display text-4xl font-black leading-tight">Binge local short dramas.</h2>
          <ul className="mt-8 space-y-4 text-white/80">
            <li className="flex gap-3"><LiveIcon icon={Film} size={20} className="shrink-0 text-gold" />Watch the first 2 episodes of every series free</li>
            <li className="flex gap-3"><LiveIcon icon={Ticket} size={20} className="shrink-0 text-gold" />Unlock remaining episodes in BDT via bKash or instant demo</li>
            <li className="flex gap-3"><LiveIcon icon={Sparkles} size={20} className="shrink-0 text-gold" />Creators earn 20% of every episode unlock</li>
            <li className="flex gap-3"><LiveIcon icon={Check} size={20} className="shrink-0 text-gold" />Simple upload for local creators &amp; admin approval</li>
          </ul>
        </div>
      </aside>
      <div className="rounded-3xl border border-line bg-white p-7 text-[#17110d] shadow-sm sm:p-9">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
