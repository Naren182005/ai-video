import { Busy, Sk } from './Skeletons';

/** Seat page while the hall data loads: the same "preparing your hall" curtain the 3D stage uses, plus the panel. */
export function HallLoading() {
  return (
    <Busy label="Preparing your hall" className="relative h-[calc(100dvh-4rem)] min-h-[640px] overflow-hidden bg-night text-white">
      <div className="absolute inset-0 grid place-items-center lg:right-[370px]">
        <div className="text-center">
          <svg width="120" height="64" viewBox="0 0 120 64" aria-hidden className="mx-auto opacity-80">
            <path d="M10 8 Q60 -2 110 8" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2.5" strokeLinecap="round" />
            {Array.from({ length: 5 }, (_, r) => Array.from({ length: 9 - r % 2 }, (_, c) => (
              <rect key={`${r}-${c}`} x={14 + c * 11 + (r % 2) * 5.5} y={20 + r * 8.5} width="7" height="5" rx="1.5" fill="#ff6a4d" opacity="0.25">
                <animate attributeName="opacity" values="0.2;0.9;0.2" dur="1.6s" begin={`${(r * 9 + c) * 0.035}s`} repeatCount="indefinite" />
              </rect>
            )))}
          </svg>
          <p className="mono mt-5 text-[11px] uppercase tracking-[0.2em] text-white/60">[ Preparing your hall ]</p>
          <div className="mx-auto mt-5 h-px w-48 overflow-hidden bg-white/15"><div className="keep-white h-full w-1/3 animate-[sweep_1.2s_ease-in-out_infinite] bg-white" /></div>
        </div>
      </div>
      <div className="absolute left-5 top-5 space-y-3"><Sk className="h-3 w-16" /><Sk className="h-10 w-[min(22rem,70vw)]" /><Sk className="h-3 w-64" /></div>
      <div className="absolute bottom-5 right-5 top-5 hidden w-[350px] space-y-4 rounded-3xl bg-white/[0.04] p-5 lg:block">
        <Sk className="h-10 w-40" /><Sk className="h-28" /><Sk className="h-20" /><Sk className="h-20" /><div className="pt-10"><Sk className="h-12 !rounded-full" /></div>
      </div>
    </Busy>
  );
}
