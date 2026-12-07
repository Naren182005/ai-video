import { Busy, LoadSweep, PosterGridSk, Sk } from '@/components/Skeletons';

export default function Loading() {
  return (
    <Busy label="Loading profile" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <LoadSweep />
      <div className="flex flex-wrap items-center gap-6">
        <Sk className="size-32 !rounded-full" />
        <div className="flex-1 space-y-3"><Sk className="h-3 w-24" /><Sk className="h-12 w-[min(24rem,70vw)]" /><Sk className="h-4 w-2/3" /></div>
      </div>
      <Sk className="mb-6 mt-14 h-8 w-48" />
      <PosterGridSk count={5} />
    </Busy>
  );
}
