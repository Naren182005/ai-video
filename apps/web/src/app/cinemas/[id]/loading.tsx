import { Busy, LoadSweep, Sk } from '@/components/Skeletons';

export default function Loading() {
  return (
    <Busy label="Loading cinema" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <LoadSweep />
      <Sk className="h-3 w-40" />
      <Sk className="mt-4 h-12 w-[min(26rem,80vw)]" />
      <Sk className="mt-3 h-4 w-72" />
      <div className="mt-5 flex flex-wrap gap-2">{[0, 1, 2, 3].map((i) => <Sk key={i} className="h-8 w-28 !rounded-full" />)}</div>
      <div className="mt-12 space-y-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-5 rounded-3xl border border-line bg-white p-5">
            <Sk className="hidden aspect-[2/3] w-24 shrink-0 sm:block" />
            <div className="flex-1"><Sk className="h-7 w-1/2" /><Sk className="mt-2 h-3 w-1/3" /><div className="mt-4 flex flex-wrap gap-2">{[0, 1, 2, 3].map((s) => <Sk key={s} className="h-14 w-28" />)}</div></div>
          </div>
        ))}
      </div>
    </Busy>
  );
}
