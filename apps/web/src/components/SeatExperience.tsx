'use client';

import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  blockAround,
  buildHall,
  SEAT_TYPE_SPECS,
  findBestBlock,
  findOrphanedSeats,
  neighborSeat,
  scoreLabel,
  type Direction,
  type PlacedSeat,
  type SeatType,
  type TheaterLayout,
} from '@cinekart/seat-geometry';
import { MAX_SEATS_PER_BOOKING, type SeatStatus } from '@cinekart/contracts';
import { createViewerStore, type AudienceMode, type CameraPreset, type NavCommand, type ScreenMedia, type SeatVisualState, type ViewMode, type WalkInput } from '@cinekart/theater3d';
import { formatPaise } from '@/lib/api';
import { DemoCheckout } from './DemoCheckout';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Armchair, ChevronUp, ChevronDown, Eye, Flame, LayoutGrid, Box, Maximize, Minimize, Minus, Plus, RotateCcw, RotateCw, LocateFixed, CircleHelp, Sparkles, Users, Volume2, VolumeX, X } from './Icon';
import { Meter, MiniMap, ScoreRing, scoreTone, TIER_LABEL, tierColor } from './seats/parts';
import { TicketCount } from './seats/TicketCount';
import { WalkPad } from './seats/WalkPad';

// The 3D bundle (three.js, R3F, hls.js) loads only on this page, never on browse pages.
const TheaterCanvas = dynamic(() => import('@cinekart/theater3d').then((m) => m.TheaterCanvas), { ssr: false });

export interface SeatExperienceProps {
  showId?: string;
  demoCheckout?: boolean;
  initialSeats?: string[];
  title: string;
  subtitle: string;
  layout: TheaterLayout;
  /** Price per seat type in paise. */
  prices: Partial<Record<SeatType, number>>;
  /** Seats that cannot be picked; absent = available. */
  unavailable: Record<string, Exclude<SeatStatus, 'available'>>;
  /** HLS or MP4 trailer URL for the screen; omit for the idle loop. */
  videoSrc?: string | null;
}

const HOP_KEYS: Record<string, Direction> = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'front', w: 'front', ArrowDown: 'back', s: 'back' };
const PRESETS: { id: CameraPreset; label: string }[] = [{ id: 'back', label: 'Rear' }, { id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }];
const COACH = [
  { title: 'Pick your seats', body: 'Click any bright seat and we pick that many seats together, right there. Hover first to see which ones. Grey seats are sold.' },
  { title: 'Fly around inside', body: 'You are inside the hall. Drag to look, then press W (or scroll) to fly where you are looking: look down at a seat and W takes you right to it. A / D slide sideways. The pad on the right does the same.' },
  { title: 'Check the view, then pay', body: 'After picking a seat, press See the view to sit in it. When you are happy, pay from the panel on the right.' },
] as const;
const GLASS = 'border border-white/10 bg-night/60 backdrop-blur-xl';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function SeatExperience({ title, subtitle, layout, prices, unavailable, videoSrc, showId, demoCheckout, initialSeats = [] }: SeatExperienceProps) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const hall = useMemo(() => buildHall(layout), [layout]);
  const seatsById = useMemo(() => new Map(hall.seats.map((s) => [s.id, s])), [hall]);
  const available = useMemo(() => new Set(hall.seats.filter((s) => !unavailable[s.id]).map((s) => s.id)), [hall, unavailable]);
  const tiers = useMemo(() => ([...new Set(hall.seats.map((s) => s.type))].filter((t) => t !== 'companion') as SeatType[]).sort((a, b) => (prices[a] ?? 0) - (prices[b] ?? 0)), [hall, prices]);

  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(initialSeats.filter((key) => available.has(key)).slice(0, MAX_SEATS_PER_BOOKING)));
  const [mode, setMode] = useState<ViewMode>('overview');
  const [povId, setPovId] = useState<string | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('back');
  const [heatmap, setHeatmap] = useState(false);
  const [muted, setMuted] = useState(true);
  const [media, setMedia] = useState<ScreenMedia['status']>('idle');
  /** Tickets wanted. Asked up front, so one click books the whole group together. */
  const [count, setCount] = useState<number | null>(() => (initialSeats.length ? Math.min(initialSeats.length, MAX_SEATS_PER_BOOKING) : null));
  const [askCount, setAskCount] = useState(false);
  const [hoverSeat, setHoverSeat] = useState<PlacedSeat | null>(null);
  const groupSize = count ?? 2;
  const [notice, setNotice] = useState<string | null>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [simpleMap, setSimpleMap] = useState(false);
  const [ready, setReady] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [nav, setNav] = useState<NavCommand | null>(null);
  /** Who fills the other seats in the seat view. */
  const [audience, setAudience] = useState<AudienceMode>('full');
  /** Held moves from the on-screen pad, read by the 3D camera every frame. */
  const walk = useRef<WalkInput>({ forward: 0, strafe: 0, turn: 0, lift: 0 });
  /** Where you are standing, for the hall plan; updates without re-rendering this page. */
  const viewer = useMemo(() => createViewerStore(), []);
  const [coach, setCoach] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [hoverTier, setHoverTier] = useState<SeatType | null>(null);
  const [lockTier, setLockTier] = useState<SeatType | null>(null);

  useEffect(() => {
    setSimpleMap(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setWebgl(hasWebGL());
    try { if (!localStorage.getItem('ck-hall-coach')) setCoach(0); } catch { /* storage blocked: skip the tour */ }
    const fs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', fs);
    return () => { document.removeEventListener('fullscreenchange', fs); };
  }, []);
  useEffect(() => { if (count === null && (ready || webgl === false || simpleMap)) setAskCount(true); }, [count, ready, webgl, simpleMap]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  const povSeat = povId ? (seatsById.get(povId) ?? null) : null;
  const inPov = mode === 'pov' && povSeat !== null;
  const priceOf = useCallback((seat: PlacedSeat) => prices[seat.type] ?? 0, [prices]);
  const seatStates = useMemo(() => {
    const out: Record<string, SeatVisualState> = {};
    for (const [key, status] of Object.entries(unavailable)) out[key] = status;
    return out;
  }, [unavailable]);

  const enterPov = useCallback((seat: PlacedSeat) => { setPovId(seat.id); setMode('pov'); }, []);
  const sendNav = useCallback((kind: NavCommand['kind']) => setNav((n) => ({ kind, id: (n?.id ?? 0) + 1 })), []);
  const endCoach = useCallback(() => { setCoach(null); try { localStorage.setItem('ck-hall-coach', '1'); } catch { /* ignore */ } }, []);
  const exitPov = useCallback(() => setMode('overview'), []);

  const toggle = useCallback((seat: PlacedSeat) => {
    if (!available.has(seat.id)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(seat.id)) next.delete(seat.id);
      else if (next.size >= MAX_SEATS_PER_BOOKING) { setNotice(`You can book up to ${MAX_SEATS_PER_BOOKING} seats at a time`); return prev; }
      else next.add(seat.id);
      return next;
    });
  }, [available]);

  /** Free seats not already in the basket: where a click can place new tickets. */
  const freeNow = useMemo(() => new Set([...available].filter((id) => !selected.has(id))), [available, selected]);

  /**
   * What one click on `seat` would book. Empty basket or a full one: a fresh block of `count` seats around it.
   * Part-filled basket: just the seats still missing, next to the click.
   */
  const blockFor = useCallback((seat: PlacedSeat): string[] => {
    if (!available.has(seat.id) || selected.has(seat.id)) return [];
    const want = count ?? 1;
    const filling = selected.size > 0 && selected.size < want;
    return blockAround(hall, filling ? freeNow : available, seat.id, filling ? want - selected.size : want);
  }, [available, selected, count, hall, freeNow]);

  const previewIds = useMemo(() => {
    if (!hoverSeat || (count ?? 1) < 2) return undefined;
    const ids = blockFor(hoverSeat);
    return ids.length > 1 ? new Set(ids) : undefined;
  }, [hoverSeat, blockFor, count]);

  /** Clicking a seat books a whole block for the group; clicking a picked seat gives it back. */
  const pick = useCallback((seat: PlacedSeat) => {
    if (!available.has(seat.id)) { setNotice('That seat is taken'); return; }
    if (count === null) { setAskCount(true); return; }
    if (selected.has(seat.id)) { setSelected((prev) => new Set([...prev].filter((k) => k !== seat.id))); return; }
    const filling = selected.size > 0 && selected.size < count;
    const block = blockFor(seat);
    const next = filling ? new Set([...selected, ...block]) : new Set(block);
    setSelected(next);
    setLastId(seat.id);
    setCoach((c) => (c === 0 ? 1 : c));
    const missing = count - next.size;
    setNotice(missing > 0
      ? `Row ${seat.rowLabel}: ${next.size} of ${count} picked. Click another seat for the other ${missing}.`
      : `${count === 1 ? 'Seat' : `${count} seats`} picked in row ${seat.rowLabel}`);
  }, [available, count, selected, blockFor]);

  const hop = useCallback((dir: Direction) => {
    if (!povId) return;
    const next = neighborSeat(hall, povId, dir);
    if (next) setPovId(next.id);
  }, [hall, povId]);

  useEffect(() => {
    if (!inPov) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      const dir = HOP_KEYS[e.key];
      if (dir) { e.preventDefault(); hop(dir); }
      else if (e.key === 'Escape') exitPov();
      else if ((e.key === 'Enter' || e.key === ' ') && povSeat) { e.preventDefault(); toggle(povSeat); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inPov, hop, exitPov, toggle, povSeat]);

  useEffect(() => {
    if (inPov || !webgl || simpleMap || askCount) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;
      // Walking keys (WASD, arrows, Q/E) are handled by the 3D camera itself; these are the extras.
      const map: Record<string, NavCommand['kind']> = { '+': 'in', '=': 'in', '-': 'out', '0': 'reset', Home: 'reset' };
      const k = map[e.key];
      if (k) { e.preventDefault(); sendNav(k); }
      else if (e.key === '?' || e.key === 'h') setHelpOpen((v) => !v);
      else if (e.key === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inPov, webgl, simpleMap, sendNav, askCount]);

  const suggestBest = () => {
    const block = findBestBlock(hall, available, groupSize);
    if (!block) { setNotice(`No ${groupSize} seats are free together`); return; }
    setSelected(new Set(block));
    const middle = seatsById.get(block[Math.floor(block.length / 2)]!);
    if (middle && webgl && !simpleMap) enterPov(middle);
    setSheet(true);
  };

  const chosen = useMemo(() => [...selected].map((id) => seatsById.get(id)!).filter(Boolean), [selected, seatsById]);
  const total = chosen.reduce((sum, s) => sum + priceOf(s), 0);
  const orphans = useMemo(() => findOrphanedSeats(hall, available, selected), [hall, available, selected]);
  const highlight = lockTier ?? hoverTier;
  const showStage = webgl === true && !simpleMap;

  const toggleFullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.(); };

  return (
    <div ref={root} className="relative isolate h-[calc(100dvh-4rem)] min-h-[640px] overflow-hidden bg-night text-white">
      {/* ── Stage ── */}
      {showStage ? (
        <div className="absolute inset-0 lg:right-[370px]">
          <TheaterCanvas
            className="!absolute inset-0"
            hall={hall}
            seatStates={seatStates}
            selected={selected}
            mode={mode}
            povSeatId={povId}
            cameraPreset={preset}
            nav={nav}
            walk={walk}
            viewer={viewer}
            controlsEnabled={!askCount && !helpOpen}
            audience={audience}
            highlightType={highlight}
            videoSrc={videoSrc}
            muted={muted}
            onMediaStatus={setMedia}
            onReady={() => setTimeout(() => setReady(true), 500)}
            heatmap={heatmap}
            onSeatClick={pick}
            onSeatHover={setHoverSeat}
            previewIds={previewIds}
            renderTooltip={(seat) => <SeatTip seat={seat} price={priceOf(seat)} taken={unavailable[seat.id]} picks={previewIds && hoverSeat?.id === seat.id ? previewIds.size : selected.has(seat.id) ? -1 : 1} />}
          />
        </div>
      ) : webgl === false || simpleMap ? (
        <FlatMap layout={layout} prices={prices} unavailable={unavailable} selected={selected} onToggle={(id) => pick(seatsById.get(id)!)} seatsById={seatsById} available={available} />
      ) : null}

      {/* Curtain while the hall builds */}
      <AnimatePresence>
        {showStage && !ready && (
          <motion.div key="curtain" exit={{ opacity: 0 }} transition={{ duration: 0.7 }} className="absolute inset-0 z-40 grid place-items-center bg-night">
            <div className="text-center">
              <p className="mono text-[11px] uppercase tracking-[0.2em] text-white/60">[ Preparing your hall ]</p>
              <div className="mx-auto mt-5 h-px w-48 overflow-hidden bg-white/15"><div className="keep-white h-full w-1/3 animate-[sweep_1.2s_ease-in-out_infinite] bg-white" /></div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {inPov && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-black/60 to-transparent" />}

      {/* Step 1: how many tickets */}
      <AnimatePresence>
        {askCount && (
          <TicketCount key="count" value={count} max={MAX_SEATS_PER_BOOKING} tiers={tiers} prices={prices}
            onClose={count !== null ? () => setAskCount(false) : undefined}
            onDone={(n) => {
              setAskCount(false);
              setCount(n);
              // Fewer tickets than seats already picked: keep the first n.
              setSelected((prev) => (prev.size > n ? new Set([...prev].slice(0, n)) : prev));
            }} />
        )}
      </AnimatePresence>

      {/* ── Top bar ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-3 p-3 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="pointer-events-auto min-w-0">
          <button onClick={() => (inPov ? exitPov() : router.back())} className="mono group mb-2 inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-white/70 transition hover:text-white">
            <ArrowLeft size={14} aria-hidden className="transition group-hover:-translate-x-1" />{inPov ? 'Back to hall' : 'Back'}
          </button>
          <h1 className="display truncate text-[clamp(1.6rem,3.2vw,2.8rem)]">{title}</h1>
          <p className="mono mt-1.5 truncate text-[11px] uppercase tracking-[0.1em] text-white/60">{subtitle}</p>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2 lg:mr-[370px]">
          {webgl && (
            <Segmented label="Seat view" value={simpleMap ? 'map' : '3d'} onChange={(v) => { if (v === 'map') exitPov(); setSimpleMap(v === 'map'); }} options={[{ id: '3d', label: '3D hall', icon: <Box size={14} aria-hidden /> }, { id: 'map', label: 'Seat map', icon: <LayoutGrid size={14} aria-hidden /> }]} />
          )}
          {showStage && inPov && <Segmented label="Audience" value={audience} onChange={(v) => setAudience(v as AudienceMode)} options={[{ id: 'full', label: 'Full house' }, { id: 'sold', label: 'Sold only' }, { id: 'off', label: 'Off' }]} />}
          {showStage && !inPov && <div className="hidden sm:block"><Segmented label="Camera" value={preset} onChange={(v) => setPreset(v as CameraPreset)} options={PRESETS.map((p) => ({ id: p.id, label: p.label }))} /></div>}
          {showStage && (
            <div className={`flex items-center gap-1 rounded-full p-1 ${GLASS}`}>
              <ToolButton label={heatmap ? 'Hide best-view heatmap' : 'Show best-view heatmap'} active={heatmap} onClick={() => setHeatmap((v) => !v)}><Flame size={16} aria-hidden /></ToolButton>
              <ToolButton label={muted ? 'Unmute trailer' : 'Mute trailer'} active={!muted} onClick={() => setMuted((m) => !m)}>{muted ? <VolumeX size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />}</ToolButton>
              <ToolButton label="How to use the hall" active={helpOpen} onClick={() => setHelpOpen((v) => !v)}><CircleHelp size={16} aria-hidden /></ToolButton>
              <ToolButton label={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={16} aria-hidden /> : <Maximize size={16} aria-hidden />}</ToolButton>
            </div>
          )}
        </div>
      </div>

      {/* ── Toasts and hints ── */}
      <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex flex-col items-center gap-2 sm:top-20">
        <AnimatePresence>
          {notice && <motion.p key="n" role="status" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`rounded-full px-5 py-2 text-sm ${GLASS}`}>{notice}</motion.p>}
          {media === 'blocked' && <motion.p key="b" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`mono rounded-full px-4 py-1.5 text-[11px] uppercase tracking-[0.1em] ${GLASS}`}>Tap the speaker to start the trailer</motion.p>}
          {media === 'error' && <motion.p key="e" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mono rounded-full bg-red-500/80 px-4 py-1.5 text-[11px] uppercase tracking-[0.1em]">The trailer could not be loaded</motion.p>}
        </AnimatePresence>
      </div>
      {/* Preview chip: appears after you pick a seat */}
      <AnimatePresence>
        {showStage && ready && !inPov && lastId && selected.has(lastId) && seatsById.get(lastId) && (
          <motion.div key={lastId} initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} className="absolute inset-x-0 bottom-[132px] z-20 flex justify-center px-3 lg:bottom-[68px] lg:right-[370px]">
            <div className={`flex max-w-full items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 ${GLASS}`}>
              <span className="min-w-0 truncate text-sm"><span className="font-bold">Row {seatsById.get(lastId)!.rowLabel} · {selected.size > 1 ? `${selected.size} seats` : `Seat ${seatsById.get(lastId)!.number}`}</span> <span className="text-white/60">{count && selected.size < count ? `${count - selected.size} more to pick` : selected.size > 1 ? 'together' : 'added'}</span></span>
              <button onClick={() => enterPov(seatsById.get(lastId)!)} className="flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-night transition hover:bg-brand hover:text-white"><Eye size={15} aria-hidden />See the view</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Walking controls */}
      {showStage && !inPov && ready && (
        <WalkPad walk={walk} onHome={() => sendNav('reset')} className="absolute bottom-[190px] right-3 z-20 lg:bottom-[72px] lg:right-[390px]" />
      )}

      {/* You are here */}
      {showStage && !inPov && ready && (
        <aside className={`absolute bottom-[72px] left-5 z-20 hidden h-[210px] w-[180px] rounded-2xl p-3 lg:block ${GLASS}`} aria-label="Hall plan, you are here">
          <p className="mono mb-2 flex justify-between text-[10px] uppercase tracking-[0.14em] text-white/55"><span>[ You are here ]</span></p>
          <div className="h-[calc(100%-1.5rem)]"><MiniMap hall={hall} current={null} selected={selected} unavailable={unavailable} onPick={pick} viewer={viewer} /></div>
        </aside>
      )}

      {/* First-time guide */}
      <AnimatePresence>
        {showStage && ready && !inPov && !askCount && coach !== null && (
          <motion.div key="coach" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="absolute inset-x-3 top-1/2 z-30 mx-auto w-auto max-w-sm -translate-y-1/2 lg:right-[390px] lg:left-5">
            <div className={`rounded-3xl p-5 shadow-2xl ${GLASS} !bg-night/85`}>
              <p className="mono text-[10px] uppercase tracking-[0.16em] text-white/55">[ Step {coach + 1} of 3 ]</p>
              <h2 className="display mt-2 text-2xl">{COACH[coach]!.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/75">{COACH[coach]!.body}</p>
              <div className="mt-5 flex items-center justify-between">
                <button onClick={endCoach} className="mono text-[11px] uppercase tracking-[0.12em] text-white/55 transition hover:text-white">Skip</button>
                <button onClick={() => (coach >= 2 ? endCoach() : setCoach(coach + 1))} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-night transition hover:bg-brand hover:text-white">{coach >= 2 ? 'Got it' : 'Next'}</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Help card */}
      <AnimatePresence>
        {showStage && helpOpen && !inPov && (
          <motion.div key="help" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute right-16 top-[132px] z-30 w-[min(20rem,calc(100vw-5.5rem))] sm:top-[148px] lg:right-[450px]">
            <div className={`rounded-2xl p-4 text-sm ${GLASS} !bg-night/90`}>
              <div className="mb-2 flex items-center justify-between"><p className="mono text-[10px] uppercase tracking-[0.16em] text-white/55">[ How it works ]</p><button aria-label="Close help" onClick={() => setHelpOpen(false)} className="text-white/60 hover:text-white"><X size={14} aria-hidden /></button></div>
              <ul className="space-y-2 text-white/80">
                <li><b className="text-white">Pick:</b> click a seat; we pick your whole group around it. Click a picked seat to remove it.</li>
                <li><b className="text-white">Look:</b> drag anywhere in the hall.</li>
                <li><b className="text-white">Fly:</b> W / ↑ moves toward where you look, even up or down; S / ↓ backs away. A / D slide sideways, ← / → turn, Shift hurries. Scroll or pinch works too, and Q / E go straight down / up. Or hold the pad buttons.</li>
                <li><b className="text-white">Viewpoints:</b> Rear, Front and Side jump to a spot; 0 brings you back.</li>
                <li><b className="text-white">Preview:</b> after picking, press See the view to sit in that seat.</li>
                <li><b className="text-white">Colours:</b> bright seats are free, grey are sold, green are yours.</li>
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Tier legend (spotlights a tier in 3D) ── */}
      {showStage && !inPov && (
        <div className="absolute inset-x-3 bottom-[76px] z-20 flex gap-2 overflow-x-auto pb-1 no-scrollbar lg:bottom-5 lg:left-5 lg:right-[390px] lg:flex-wrap lg:overflow-visible">
          {tiers.map((t) => (
            <button
              key={t}
              aria-pressed={lockTier === t}
              onPointerEnter={() => setHoverTier(t)}
              onPointerLeave={() => setHoverTier(null)}
              onFocus={() => setHoverTier(t)}
              onBlur={() => setHoverTier(null)}
              onClick={() => setLockTier((c) => (c === t ? null : t))}
              className={`flex shrink-0 items-center gap-2.5 rounded-full py-1.5 pl-2.5 pr-4 text-xs transition ${GLASS} ${lockTier === t ? '!border-white/60 !bg-white/15' : 'hover:bg-white/10'}`}
            >
              <span className="size-3 rounded-full" style={{ background: tierColor(t), boxShadow: `0 0 12px ${tierColor(t)}` }} />
              <span className="font-semibold">{TIER_LABEL[t]}</span>
              <span className="mono text-white/60">{formatPaise(prices[t] ?? 0)}</span>
            </button>
          ))}
          <span className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-xs ${GLASS}`}><span className="size-3 rounded-full bg-emerald-400" />Selected</span>
          <span className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-xs ${GLASS}`}><span className="size-3 rounded-full bg-[#4a4d59] ring-1 ring-white/25" />Sold</span>
        </div>
      )}

      {/* ── Seat view HUD ── */}
      <AnimatePresence>
        {inPov && povSeat && showStage && (
          <>
            <motion.aside key="map" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className={`absolute bottom-5 left-5 z-20 hidden h-[260px] w-[210px] rounded-2xl p-3 lg:block ${GLASS}`} aria-label="Hall plan">
              <p className="mono mb-2 text-[10px] uppercase tracking-[0.14em] text-white/55">[ Hall plan ]</p>
              <div className="h-[calc(100%-1.5rem)]"><MiniMap hall={hall} current={povSeat} selected={selected} unavailable={unavailable} onPick={enterPov} /></div>
            </motion.aside>
            <SeatHud
              key="hud"
              seat={povSeat}
              price={priceOf(povSeat)}
              taken={!available.has(povSeat.id)}
              picked={selected.has(povSeat.id)}
              onHop={hop}
              onToggle={() => toggle(povSeat)}
              onExit={exitPov}
            />
          </>
        )}
      </AnimatePresence>

      {/* ── Booking panel ── */}
      <aside
        aria-label="Your booking"
        className={`absolute inset-x-0 bottom-0 z-30 flex max-h-[82%] flex-col rounded-t-3xl bg-paper text-fg shadow-[0_-20px_60px_-10px_rgba(0,0,0,0.6)] transition-transform duration-500 [transition-timing-function:cubic-bezier(.2,.7,.2,1)] lg:inset-x-auto lg:bottom-5 lg:right-5 lg:top-[84px] lg:max-h-none lg:w-[350px] lg:translate-y-0 lg:rounded-3xl ${sheet ? 'translate-y-0' : 'translate-y-[calc(100%-68px)]'}`}
      >
        <button onClick={() => setSheet((v) => !v)} aria-expanded={sheet} className="flex h-[68px] shrink-0 items-center justify-between gap-3 px-5 text-left lg:pointer-events-none">
          <span className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-night text-white"><Armchair size={17} aria-hidden /></span>
            <span>
              <span className="mono block text-[10px] uppercase tracking-[0.14em] text-fg/50">[ Your seats ]</span>
              <span className="block text-sm font-bold">{chosen.length ? `${chosen.length} seat${chosen.length > 1 ? 's' : ''}, ${formatPaise(total)}` : 'None selected yet'}</span>
            </span>
          </span>
          <ChevronUp size={20} aria-hidden className={`transition lg:hidden ${sheet ? 'rotate-180' : ''}`} />
        </button>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5">
          <BookingSteps step={chosen.length && chosen.length >= groupSize ? 2 : 1} />

          <section aria-labelledby="best-title" className="rounded-2xl bg-ink p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 id="best-title" className="text-sm font-bold">{count ? `${count} ticket${count > 1 ? 's' : ''}` : 'How many tickets?'}</h2>
              <button onClick={() => setAskCount(true)} className="rounded-full border border-line px-3 py-1 text-xs font-semibold transition hover:border-fg/40">{count ? 'Change' : 'Choose'}</button>
            </div>
            {count ? (
              <>
                <div className="mt-3 flex gap-1" aria-label={`${chosen.length} of ${count} seats picked`}>
                  {Array.from({ length: count }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i < chosen.length ? 'bg-emerald-500' : 'bg-fg/10'}`} />)}
                </div>
                <p className="mt-2 text-xs text-fg/55">{chosen.length >= count ? 'All seats picked. Check the view, then pay.' : `${chosen.length} of ${count} picked. Click a seat in the hall, or let us choose.`}</p>
                <button onClick={suggestBest} className="group mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-night px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand">
                  <Sparkles size={15} aria-hidden className="transition group-hover:rotate-12" />Best {count === 1 ? 'seat' : `${count} together`}
                </button>
              </>
            ) : null}
          </section>

          <section aria-label="Selected seats">
            {chosen.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-fg/55">Hover over the hall to see the seats a click would pick, then click. You can sit in each seat and check the view before you pay.</p>
            ) : (
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {chosen.map((s) => (
                    <motion.li key={s.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex items-stretch overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-line">
                      <span className="w-1.5 shrink-0" style={{ background: tierColor(s.type) }} />
                      <button className="flex-1 px-3 py-2.5 text-left" onClick={() => { if (showStage) enterPov(s); else setSimpleMap(false); }} aria-label={`See the view from row ${s.rowLabel} seat ${s.number}`}>
                        <span className="block text-sm font-bold">Row {s.rowLabel} · Seat {s.number}</span>
                        <span className="mono block text-[10px] uppercase tracking-[0.08em] text-fg/50">{TIER_LABEL[s.type]} · {scoreTone(s.score).word}</span>
                      </button>
                      <span className="flex items-center gap-1 pr-2 text-sm font-semibold">
                        {formatPaise(priceOf(s))}
                        <button aria-label={`Remove row ${s.rowLabel} seat ${s.number}`} className="grid size-8 place-items-center rounded-full text-fg/40 transition hover:bg-fg/5 hover:text-fg" onClick={() => setSelected((prev) => new Set([...prev].filter((k) => k !== s.id)))}><X size={14} aria-hidden /></button>
                      </span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
            {orphans.length > 0 && <p className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-xs leading-relaxed text-amber-900">This would leave seat {orphans.join(', ')} alone and hard to sell. Shift your pick by one seat if you can.</p>}
          </section>

          <section className="border-t border-line pt-4">
            <div className="flex items-baseline justify-between">
              <span className="mono text-[10px] uppercase tracking-[0.14em] text-fg/50">[ Total ]</span>
              <span className="font-display text-3xl font-black tabular-nums">{formatPaise(total)}</span>
            </div>
            <div className="mt-3">
              {demoCheckout && showId ? (
                <DemoCheckout title={title} showId={showId} seatKeys={chosen.map((s) => s.id)} total={total} available={chosen.every((s) => available.has(s.id))} />
              ) : showId ? (
                <p className="rounded-xl bg-ink p-3 text-sm text-fg/70">Checkout is closed for this show.</p>
              ) : (
                <Link href="/movies" className="group flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-ink">Pick a showtime to book <ArrowRight size={16} aria-hidden className="transition group-hover:translate-x-1" /></Link>
              )}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (id: string) => void; options: { id: string; label: string; icon?: ReactNode }[] }) {
  return (
    <div role="group" aria-label={label} className={`relative flex rounded-full p-1 text-xs font-semibold ${GLASS}`}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${value === o.id ? 'text-night' : 'text-white/75 hover:text-white'}`}>
          {value === o.id && <motion.span layoutId={`seg-${label}`} className="keep-white absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span className="relative flex items-center gap-1.5">{o.icon}{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function ToolButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} aria-pressed={active} onClick={onClick} className={`grid size-9 place-items-center rounded-full transition ${active ? 'bg-white text-night' : 'text-white/80 hover:bg-white/12 hover:text-white'}`}>
      {children}
    </button>
  );
}

function SeatTip({ seat, price, taken, picks }: { seat: PlacedSeat; price: number; taken?: string; picks: number }) {
  const tone = scoreTone(seat.score);
  return (
    <div className="-translate-y-1 whitespace-nowrap rounded-xl border border-white/15 bg-night/90 px-3.5 py-2.5 text-xs text-white shadow-2xl backdrop-blur-xl">
      <p className="mono text-[10px] uppercase tracking-[0.14em] text-white/55">Row {seat.rowLabel} · Seat {seat.number}</p>
      <p className="mt-1 flex items-center gap-2 text-sm font-bold"><span className="size-2.5 rounded-full" style={{ background: tierColor(seat.type) }} />{TIER_LABEL[seat.type]}<span className="font-medium text-white/60">{formatPaise(price)}{picks > 1 ? ` × ${picks}` : ''}</span></p>
      <p className="mt-1 text-white/60">{taken ? `Unavailable (${taken})` : <><span style={{ color: tone.color }}>{scoreLabel(seat.score)}</span> view · {picks === -1 ? 'click to remove' : picks > 1 ? `click to pick these ${picks}` : 'click to pick'}</>}</p>
    </div>
  );
}

/** Seats, then snacks, then pay: where you are in booking, at a glance. */
function BookingSteps({ step }: { step: 1 | 2 | 3 }) {
  const steps = ['Seats', 'Snacks & offers', 'Pay'];
  return (
    <ol className="flex items-center gap-2 text-[11px] font-semibold" aria-label="Booking steps">
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'now' : 'next';
        return (
          <li key={label} aria-current={state === 'now' ? 'step' : undefined} className="flex flex-1 items-center gap-2">
            <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] transition ${state === 'done' ? 'bg-emerald-500 text-white' : state === 'now' ? 'bg-fg text-white' : 'bg-fg/10 text-fg/45'}`}>{state === 'done' ? '✓' : n}</span>
            <span className={`truncate ${state === 'next' ? 'text-fg/40' : ''}`}>{label}</span>
            {n < steps.length && <span aria-hidden className={`h-px flex-1 ${state === 'done' ? 'bg-emerald-500' : 'bg-line'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Bottom card shown while sitting in a seat: view quality, what makes it good, and moving around. */
function SeatHud({ seat, price, taken, picked, onHop, onToggle, onExit }: { seat: PlacedSeat; price: number; taken: boolean; picked: boolean; onHop: (d: Direction) => void; onToggle: () => void; onExit: () => void }) {
  const b = seat.breakdown;
  const tone = scoreTone(seat.score);
  // Folded down to a slim bar, so the rows in front (and whose head is in the way) are in full view.
  const [small, setSmall] = useState(false);
  if (small) {
    return (
      <motion.section key="hud-small" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
        aria-label={`Seat view, row ${seat.rowLabel} seat ${seat.number}`}
        className={`absolute bottom-[76px] left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pl-2 pr-1.5 lg:bottom-5 lg:left-[calc(50%-185px)] ${GLASS}`}>
        <ScoreRing score={seat.score} size={40} />
        <span className="whitespace-nowrap text-sm"><b>Row {seat.rowLabel} · {seat.number}</b> <span className="text-white/60">{tone.word}</span></span>
        <button onClick={onToggle} disabled={taken} className={`rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-40 ${picked ? 'bg-white text-night' : 'bg-brand text-white hover:bg-white hover:text-night'}`}>{taken ? 'Taken' : picked ? 'Deselect' : 'Select'}</button>
        <button onClick={() => setSmall(false)} aria-label="Show seat details" title="Show seat details" className="grid size-9 place-items-center rounded-full border border-white/20 transition hover:bg-white hover:text-night"><ChevronUp size={16} aria-hidden /></button>
      </motion.section>
    );
  }
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: 'spring', stiffness: 260, damping: 28 }}
      aria-label={`Seat view, row ${seat.rowLabel} seat ${seat.number}`}
      className={`absolute inset-x-3 bottom-[76px] z-20 rounded-3xl p-4 sm:p-5 lg:bottom-5 lg:left-[250px] lg:right-[390px] lg:bottom-5 ${GLASS}`}
    >
      <button onClick={() => setSmall(true)} aria-label="Hide seat details" title="Hide details to see the rows in front" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"><ChevronDown size={16} aria-hidden /></button>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 pr-8">
        <div className="flex items-center gap-4">
          <ScoreRing score={seat.score} />
          <div>
            <p className="mono text-[10px] uppercase tracking-[0.14em] text-white/55">Row {seat.rowLabel} · Seat {seat.number}</p>
            <p className="display mt-1 text-2xl" style={{ lineHeight: 1 }}>{tone.word}</p>
            <p className="mt-1.5 flex items-center gap-2 text-xs text-white/70"><span className="size-2.5 rounded-full" style={{ background: tierColor(seat.type) }} />{TIER_LABEL[seat.type]} · {formatPaise(price)}</p>
          </div>
        </div>

        <div className="hidden min-w-[240px] flex-1 grid-cols-2 gap-x-5 gap-y-3 md:grid">
          <Meter label="Screen size" value={b.components.fov} hint={`${Math.round(b.horizontalFovDeg)}° wide`} />
          <Meter label="Neck angle" value={b.components.vertical} hint={`${Math.abs(Math.round(b.verticalAngleDeg))}° ${b.verticalAngleDeg >= 0 ? 'up' : 'down'}`} />
          <Meter label="Centred" value={b.components.offAxis} hint={`${Math.abs(Math.round(b.offAxisDeg))}° off`} />
          <Meter label="Sound" value={b.components.acoustic} hint={`${Math.round(b.depthRatio * 100)}% back`} />
        </div>

        <div className="ml-auto flex items-center gap-3">
          <div className="grid grid-cols-3 gap-1" aria-label="Move to another seat">
            <span />
            <Hop label="Row ahead" onClick={() => onHop('front')}><ArrowUp size={15} aria-hidden /></Hop>
            <span />
            <Hop label="Seat to the left" onClick={() => onHop('left')}><ArrowLeft size={15} aria-hidden /></Hop>
            <Hop label="Row behind" onClick={() => onHop('back')}><ArrowDown size={15} aria-hidden /></Hop>
            <Hop label="Seat to the right" onClick={() => onHop('right')}><ArrowRight size={15} aria-hidden /></Hop>
          </div>
          <div className="flex flex-col gap-2">
            <button onClick={onToggle} disabled={taken} className={`rounded-full px-6 py-2.5 text-sm font-bold transition disabled:opacity-40 ${picked ? 'bg-white text-night hover:bg-white/85' : 'bg-brand text-white hover:bg-white hover:text-night'}`}>
              {taken ? 'Taken' : picked ? 'Deselect' : 'Select seat'}
            </button>
            <button onClick={onExit} className="mono rounded-full border border-white/25 px-6 py-2 text-[11px] uppercase tracking-[0.1em] text-white/80 transition hover:bg-white/10">Esc · Hall</button>
          </div>
        </div>
      </div>
      <p className="mono mt-4 hidden items-center gap-2 border-t border-white/10 pt-3 text-[10px] uppercase tracking-[0.12em] text-white/45 sm:flex"><Eye size={12} aria-hidden />Move the mouse to look around · arrow keys change seat · Enter selects</p>
    </motion.section>
  );
}

function Hop({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button aria-label={label} title={label} onClick={onClick} className="grid size-9 place-items-center rounded-full border border-white/20 transition hover:bg-white hover:text-night">{children}</button>;
}

/** Accessible 2D plan: used without WebGL, with reduced motion, or when chosen. */
function FlatMap({ layout, prices, unavailable, selected, onToggle, seatsById, available }: {
  layout: TheaterLayout;
  prices: Partial<Record<SeatType, number>>;
  unavailable: Record<string, string>;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  seatsById: Map<string, PlacedSeat>;
  available: Set<string>;
}) {
  return (
    <div className="absolute inset-0 overflow-auto bg-ink px-4 pb-32 pt-44 text-fg sm:px-8 lg:pb-8 lg:pr-[390px] lg:pt-36">
      <h2 className="font-display text-2xl font-black">Choose seats</h2>
      <p className="mb-5 text-sm text-fg/65">Select a seat number to add it to your booking.</p>
      <div className="overflow-x-auto rounded-3xl bg-paper p-5 shadow-sm ring-1 ring-line">
        <div className="seat-rows">
          <p className="screen-edge">Screen</p>
          {layout.rows.map((row) => (
            <div className="seat-row" key={row.label}>
              <b>{row.label}</b>
              {row.seats.map((seat) => (
                <button
                  key={seat.id}
                  disabled={!available.has(seat.id)}
                  style={{ gridColumn: `${seat.col + 2} / span ${SEAT_TYPE_SPECS[seat.type].span}`, borderBottom: `3px solid ${tierColor(seat.type)}` }}
                  aria-label={['Row ' + row.label, 'seat ' + seat.number, TIER_LABEL[seat.type], unavailable[seat.id] ?? formatPaise(prices[seat.type] ?? 0)].join(', ')}
                  aria-pressed={selected.has(seat.id)}
                  onClick={() => seatsById.has(seat.id) && onToggle(seat.id)}
                >{seat.number}</button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
