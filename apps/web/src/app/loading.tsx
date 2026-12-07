import { Busy, LoadSweep, Sk } from '@/components/Skeletons';

/** Home (and any page without its own skeleton): the dark framed hero, then a rail of titles. */
export default function Loading() {
  return (
    <Busy label="Loading CineKart" className="home -mt-16 min-h-screen bg-night px-3 pb-16 pt-20 text-white sm:px-5">
      <LoadSweep />
      <div className="relative overflow-hidden rounded-[28px] bg-white/[0.03] px-6 pb-12 pt-[38vh] sm:px-12">
        <Sk className="h-3 w-40" />
        <Sk className="mt-5 h-[clamp(3.5rem,11vw,10rem)] w-[min(70rem,85%)] !rounded-2xl" />
        <div className="mt-6 flex gap-3"><Sk className="h-5 w-16" /><Sk className="h-5 w-20" /><Sk className="h-5 w-28" /></div>
        <div className="mt-8 flex gap-3"><Sk className="h-12 w-44 !rounded-full" /><Sk className="h-12 w-36 !rounded-full" /></div>
      </div>
      <div className="mt-16 grid grid-cols-2 gap-4 px-2 sm:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => <Sk key={i} className="aspect-[2/3] !rounded-2xl" />)}
      </div>
    </Busy>
  );
}
