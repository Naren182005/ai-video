import type { Metadata } from 'next';
import { SectionTitle } from '@/components/Sections';

export const metadata: Metadata = { title: 'Privacy policy' };

export default function Page() {
  return (
    <main id="main-content" className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <SectionTitle title="Privacy policy" />
      <div className="space-y-4 text-fg/75">
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Placeholder text for the demo build. Replace with reviewed legal copy before launch.</p>
        <p>This page describes how CineKart handles this topic. Tickets are issued for the selected show only, prices include applicable taxes, and personal data (phone number, name, email, booking history) is used only to run your bookings and is never sold.</p>
      </div>
    </main>
  );
}
