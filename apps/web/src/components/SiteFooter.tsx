import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-white/10 bg-night py-10 text-white/70">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-display text-xl font-black text-white">
            Cine<span className="text-brand">Kart</span>
          </p>
          <p className="mt-1 text-xs text-white/55">
            Serialized short dramas. First 2 episodes free, 20% revenue share to creators.
          </p>
        </div>

        <nav aria-label="Footer links" className="flex flex-wrap gap-5 text-xs">
          <Link href="/" className="transition hover:text-gold">Series Feed</Link>
          <Link href="/login" className="transition hover:text-gold">Sign in</Link>
          <Link href="/creator" className="transition hover:text-gold">Creator Studio</Link>
          <Link href="/admin" className="transition hover:text-gold">Admin Panel</Link>
        </nav>
      </div>
    </footer>
  );
}
