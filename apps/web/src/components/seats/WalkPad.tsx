'use client';

import type { MutableRefObject, ReactNode } from 'react';
import type { WalkInput } from '@cinekart/theater3d';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, LocateFixed, RotateCcw, RotateCw } from '../Icon';

type Axis = keyof WalkInput;

/** A press-and-hold button: sets one movement axis while held (mouse, touch or keyboard Space/Enter). */
function Hold({ walk, axis, value, label, children, className = '' }: { walk: MutableRefObject<WalkInput>; axis: Axis; value: number; label: string; children: ReactNode; className?: string }) {
  const on = () => { walk.current[axis] = value; };
  const off = () => { if (walk.current[axis] === value) walk.current[axis] = 0; };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); on(); }}
      onPointerUp={off}
      onPointerCancel={off}
      onLostPointerCapture={off}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); on(); } }}
      onKeyUp={off}
      onBlur={off}
      onContextMenu={(e) => e.preventDefault()}
      className={`grid size-10 touch-none select-none place-items-center rounded-xl text-white/85 transition active:scale-90 active:bg-white active:text-night hover:bg-white/12 hover:text-white ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * On-screen walking controls for the 3D hall: a D-pad (walk forward / back, turn left / right), rise and lower,
 * and a home button back to the current viewpoint. Mirrors W/S, ←/→, E/Q and 0 on the keyboard.
 */
export function WalkPad({ walk, onHome, className = '' }: { walk: MutableRefObject<WalkInput>; onHome: () => void; className?: string }) {
  return (
    <div role="group" aria-label="Walk around the hall" className={`flex items-center gap-2 rounded-2xl border border-white/10 bg-night/60 p-1.5 backdrop-blur-xl ${className}`}>
      <div className="grid grid-cols-3 grid-rows-2 gap-0.5">
        <span />
        <Hold walk={walk} axis="forward" value={1} label="Fly toward where you look (W)"><ArrowUp size={17} aria-hidden /></Hold>
        <span />
        <Hold walk={walk} axis="turn" value={1} label="Turn left (←)"><RotateCcw size={16} aria-hidden /></Hold>
        <Hold walk={walk} axis="forward" value={-1} label="Back away (S)"><ArrowDown size={17} aria-hidden /></Hold>
        <Hold walk={walk} axis="turn" value={-1} label="Turn right (→)"><RotateCw size={16} aria-hidden /></Hold>
      </div>
      <span aria-hidden className="h-16 w-px bg-white/12" />
      <div className="flex flex-col gap-0.5">
        <Hold walk={walk} axis="lift" value={1} label="Straight up (E)"><ChevronUp size={18} aria-hidden /></Hold>
        <Hold walk={walk} axis="lift" value={-1} label="Straight down (Q)"><ChevronDown size={18} aria-hidden /></Hold>
      </div>
      <button type="button" onClick={onHome} aria-label="Back to viewpoint (0)" title="Back to viewpoint (0)" className="grid size-10 place-items-center self-center rounded-xl text-white/85 transition hover:bg-white/12 hover:text-white active:scale-90">
        <LocateFixed size={16} aria-hidden />
      </button>
    </div>
  );
}
