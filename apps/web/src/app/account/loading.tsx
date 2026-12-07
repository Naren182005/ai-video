import { Busy, LoadSweep, Sk } from '@/components/Skeletons';

/** Account: the dark greeting band with tabs, then ticket cards. */
export default function Loading() {
  return (
    <Busy label="Loading your account">
      <LoadSweep />
      <div className="home -mt-16 bg-night pt-28 text-white">
        <div className="mx-auto flex max-w-5xl items-end gap-5 px-4 pb-8 sm:px-6">
          <Sk className="size-16 shrink-0 !rounded-full sm:size-20" />
          <div className="flex-1 space-y-3"><Sk className="h-3 w-24" /><Sk className="h-12 w-[min(22rem,60vw)]" /><Sk className="h-3 w-48" /></div>
        </div>
        <div className="mx-auto flex max-w-5xl gap-2 px-4 sm:px-6">{[0, 1, 2].map((i) => <Sk key={i} className="h-10 w-28 !rounded-b-none" />)}</div>
      </div>
      <div className="mx-auto grid max-w-5xl gap-5 px-4 py-10 sm:grid-cols-2 sm:px-6">
        {[0, 1].map((i) => <div key={i} className="space-y-4 rounded-[20px] bg-white p-6"><Sk className="h-6 w-2/3" /><Sk className="h-3 w-1/2" /><div className="grid grid-cols-3 gap-3"><Sk className="h-10" /><Sk className="h-10" /><Sk className="h-10" /></div><div className="flex justify-between"><Sk className="h-4 w-28" /><Sk className="size-16" /></div></div>)}
      </div>
    </Busy>
  );
}
