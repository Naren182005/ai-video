import { Busy, HeadSk, LoadSweep, PosterGridSk, Sk } from '@/components/Skeletons';

export default function Loading() {
  return (
    <Busy label="Loading films" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <LoadSweep />
      <HeadSk wide />
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line p-2.5">
        <Sk className="h-9 w-56 !rounded-full" /><Sk className="h-9 flex-1 !rounded-full sm:max-w-xs" /><Sk className="h-9 w-24 !rounded-full" /><Sk className="ml-auto h-9 w-32 !rounded-full" />
      </div>
      <PosterGridSk />
    </Busy>
  );
}
