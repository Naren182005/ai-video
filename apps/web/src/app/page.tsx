import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import type { Series } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  let seriesList: Series[] = [];
  let dbError: string | null = null;

  if (configured) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from('series')
        .select('*, profiles(id, name)')
        .eq('status', 'approved')
        .order('created_at', { ascending: false });

      if (error) {
        dbError = error.message;
      } else {
        seriesList = (data as Series[]) ?? [];
      }
    } catch (e) {
      dbError = e instanceof Error ? e.message : 'Failed to load series.';
    }
  }

  return (
    <main id="main-content" className="min-h-screen bg-night text-[#f4efe6]">
      {/* Mobile-first Hero */}
      <section className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-gold">
          Serialized Short Dramas
        </p>
        <h1 className="mt-3 max-w-2xl font-display text-3xl font-black leading-tight text-white sm:text-5xl">
          Watch bite-sized dramas. Support local creators.
        </h1>
        <p className="mt-3 max-w-xl text-sm text-white/70 sm:text-base">
          First 2 episodes of every series are free. Unlock the rest per episode — 20% goes directly to the creator.
        </p>
      </section>

      {/* Approved Series Feed */}
      <section id="series-feed" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="mb-6 flex items-center justify-between border-b border-white/10 pb-4">
          <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
            Now Streaming
          </h2>
          <Link
            href="/creator"
            className="text-xs font-semibold text-gold hover:underline"
          >
            Creator? Upload a series →
          </Link>
        </div>

        {!configured && (
          <div className="rounded-2xl border border-gold/30 bg-gold/10 p-5 text-sm text-gold">
            Supabase is not configured yet. Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{' '}
            <code className="font-mono">apps/web/.env.local</code> and run{' '}
            <code className="font-mono">supabase/schema.sql</code>.
          </div>
        )}

        {dbError && (
          <div className="rounded-2xl border border-brand/30 bg-brand/10 p-5 text-sm text-brand">
            Database note: {dbError}
          </div>
        )}

        {configured && !dbError && seriesList.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/20 p-10 text-center text-sm text-white/60">
            No approved series yet. Sign up as a creator to upload your first short drama!
          </div>
        )}

        {seriesList.length > 0 && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {seriesList.map((item) => (
              <Link
                key={item.id}
                href={`/series/${item.id}`}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition hover:border-gold/40"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-black/40">
                  {item.thumbnail_url ? (
                    <img
                      src={item.thumbnail_url}
                      alt={item.title}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-white/40">
                      No thumbnail
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-white group-hover:text-gold">
                      {item.title}
                    </h3>
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      Ep 1–2 Free
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-white/65">
                    {item.description}
                  </p>
                  <p className="mt-3 text-xs text-white/45">
                    By {item.profiles?.name ?? 'Creator'}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
