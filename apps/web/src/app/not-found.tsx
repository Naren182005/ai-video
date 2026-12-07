import Link from 'next/link';

export const metadata = { title: 'Page not found' };

/** 404: a dropped reel. Big outlined number, one line of copy, and the two places people usually meant to go. */
export default function NotFound() {
  return (
    <main id="main-content" className="relative isolate mx-auto flex min-h-[70vh] max-w-5xl flex-col items-start justify-center overflow-hidden px-5 py-20 sm:px-8">
      <div aria-hidden className="absolute -right-24 top-1/2 -z-10 size-[28rem] -translate-y-1/2 rounded-full border-[18px] border-dashed border-line opacity-70 [animation:reel-spin_40s_linear_infinite]" />
      <p className="mono text-[11px] uppercase tracking-[0.18em] text-brand-ink">[ Error 404 ]</p>
      <h1 className="display mt-4 text-[clamp(6rem,22vw,16rem)] bg-gradient-to-b from-fg to-fg/10 bg-clip-text text-transparent">404</h1>
      <p className="mt-4 text-3xl font-extrabold uppercase tracking-tight">This scene was cut.</p>
      <p className="mt-3 max-w-md text-fg/65">The page you were looking for isn’t in this reel. It may have moved, or the link may be old.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/movies" className="rounded-full bg-fg px-6 py-3 text-sm font-bold text-white transition hover:bg-brand">See what’s showing</Link>
        <Link href="/" className="rounded-full border border-line px-6 py-3 text-sm font-bold transition hover:border-fg/40">Back to home</Link>
      </div>
    </main>
  );
}
