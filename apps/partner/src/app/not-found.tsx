import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink px-5">
      <div className="text-center">
        <p className="text-2xl font-extrabold tracking-[-0.05em]">Cine<span className="text-brand">Kart</span></p>
        <p className="mt-10 text-[clamp(5rem,16vw,10rem)] font-extrabold leading-none tracking-[-0.06em] bg-gradient-to-b from-fg to-fg/10 bg-clip-text text-transparent">404</p>
        <p className="mt-4 text-xl font-bold uppercase tracking-tight">This page doesn’t exist</p>
        <p className="mt-2 text-sm text-fg/60">Check the address, or head back to your dashboard.</p>
        <Link href="/dashboard" className="mt-7 inline-block rounded-full bg-fg px-6 py-3 text-sm font-semibold text-ink transition hover:bg-brand hover:text-white">Go to dashboard</Link>
      </div>
    </main>
  );
}
