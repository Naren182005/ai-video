import type { Metadata } from 'next';
import { OpenHash } from '@/components/OpenHash';
import { SectionTitle } from '@/components/Sections';

export const metadata: Metadata = { title: 'Help & FAQ' };

const FAQ: [string, string][] = [
  ['How do I book tickets?', 'Pick a film, choose a showtime, then select your seats in the 3D hall (or switch to the 2D map). Pay and your ticket appears under Account, then My tickets, with a QR code.'],
  ['How long are my seats held?', 'Seats are held for a few minutes while you pay. A countdown shows the time left; when it ends the seats are released for others.'],
  ['Can I book for a group of more than 10?', 'One booking holds up to 10 seats, so seats stay fair for everyone and can’t be bulk-bought. For a bigger group, book 10, then make a second booking right away: in the 3D hall, pick seats next to your first block. For 30 or more people, or a whole screen for an event, contact the cinema about a group or private screening.'],
  ['Can I cancel a booking?', 'Each cinema sets its own cancellation window and refund percentage. You can see it on the cinema’s page before you book. Refunds go back to the original payment method.'],
  ['What is a “Verified watcher” review?', 'It means the reviewer booked and attended a show of that film through CineKart. Verified ratings are shown separately so they are harder to game.'],
  ['What does the 3D hall show?', 'A model of the actual hall generated from the cinema’s seat layout. Click a seat to see roughly how the screen looks from there. It’s an approximation, not a guarantee.'],
  ['Which payment methods are accepted?', 'UPI, cards, netbanking and wallets via Razorpay. This demo build uses a test checkout that doesn’t charge you.'],
  ['I didn’t get my ticket.', 'Open Account, then My tickets. If a paid booking is missing there, contact support with your phone number and booking time.'],
  ['How do I list my cinema?', 'Use the Partner portal link in the footer to register your theatre, design your seat layout and schedule shows.'],
];

export default function HelpPage() {
  return (
    <main id="main-content" className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <OpenHash />
      <SectionTitle kicker="We’re here to help" title="Help & FAQ" />
      <div className="space-y-3">
        {FAQ.map(([q, a]) => (
          <details key={q} id={q.startsWith('Can I book for a group') ? 'groups' : undefined} className="group rounded-2xl border border-line bg-white px-5 py-4 shadow-sm open:shadow-md">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">{q}<span aria-hidden className="text-xl text-brand transition group-open:rotate-45">+</span></summary>
            <p className="mt-3 text-fg/70">{a}</p>
          </details>
        ))}
      </div>
    </main>
  );
}
