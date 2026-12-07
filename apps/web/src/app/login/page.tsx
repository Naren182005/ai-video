import { LiveIcon, Ticket, Armchair, Star, Heart } from '@/components/Icon';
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
          <p className="bulbs w-40" />
          <h2 className="mt-6 font-display text-4xl font-black leading-tight">Your seat is waiting.</h2>
          <ul className="mt-8 space-y-4 text-white/80">
            <li className="flex gap-3"><LiveIcon icon={Ticket} size={20} className="shrink-0 text-gold" />Tickets and QR codes, always in your pocket</li>
            <li className="flex gap-3"><LiveIcon icon={Armchair} size={20} className="shrink-0 text-gold" />Walk the hall in 3D and preview the view from your seat</li>
            <li className="flex gap-3"><LiveIcon icon={Star} size={20} className="shrink-0 text-gold" />Rate films and read reviews from verified watchers</li>
            <li className="flex gap-3"><LiveIcon icon={Heart} size={20} className="shrink-0 text-gold" />Save films and get reminded when they open</li>
          </ul>
        </div>
      </aside>
      <div className="rounded-3xl border border-line bg-white p-7 shadow-sm sm:p-9">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
