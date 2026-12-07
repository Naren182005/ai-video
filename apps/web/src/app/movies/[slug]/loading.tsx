import { Busy, LoadSweep, Sk } from '@/components/Skeletons';

/** Film page: the full-height dark hero (title, specs, poster card), then the film-strip showtimes. */
export default function Loading() {
  return (
    <Busy label="Loading film" className="home bg-night text-white">
      <LoadSweep />
      <section className="-mt-16 flex min-h-[max(100svh,720px)] flex-col justify-end">
        <div className="mx-auto grid w-full max-w-[1600px] items-end gap-10 px-5 pb-14 pt-32 sm:px-8 lg:grid-cols-[1fr_340px] lg:px-12 lg:pb-20">
          <div>
            <Sk className="h-3 w-56" />
            <Sk className="mt-6 h-[clamp(3rem,9vw,9rem)] w-[90%] !rounded-2xl" />
            <Sk className="mt-3 h-[clamp(3rem,9vw,9rem)] w-[55%] !rounded-2xl" />
            <div className="mt-8 flex flex-wrap items-end gap-8">
              <Sk className="h-20 w-36" />
              <div className="min-w-[16rem] flex-1 space-y-3"><Sk className="h-3 w-3/4" /><Sk className="h-4" /><Sk className="h-4 w-5/6" /></div>
            </div>
            <div className="mt-9 flex gap-3"><Sk className="h-14 w-48 !rounded-full" /><Sk className="h-14 w-36 !rounded-full" /></div>
          </div>
          <Sk className="mx-auto hidden aspect-[2/3] w-[300px] lg:block" />
        </div>
      </section>
      <div className="mx-auto max-w-[1600px] px-5 py-20 sm:px-8 lg:px-12">
        <div className="mb-10 flex items-end gap-6"><Sk className="h-20 w-24" /><Sk className="h-14 w-[min(30rem,60%)]" /></div>
        <div className="flex w-fit max-w-full gap-1 overflow-hidden rounded-xl bg-white/[0.04] p-3">{Array.from({ length: 7 }, (_, i) => <Sk key={i} className="h-24 w-[92px] sm:w-[112px]" />)}</div>
        {[0, 1].map((k) => <div key={k} className="mt-8 grid gap-5 border-t border-white/10 pt-7 lg:grid-cols-[22rem_1fr]"><div className="space-y-3"><Sk className="h-7 w-48" /><Sk className="h-3 w-64" /></div><div className="flex flex-wrap gap-3">{[0, 1, 2].map((s) => <Sk key={s} className="h-[88px] w-32" />)}</div></div>)}
      </div>
    </Busy>
  );
}
