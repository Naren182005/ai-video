import { Html, PerformanceMonitor } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { type ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import type { Hall, PlacedSeat, SeatType } from '@cinekart/seat-geometry';
import { CameraRig } from './CameraRig';
import { HallShell, ModelBoundary } from './HallShell';
import { HouseLights } from './HouseLights';
import { ModelSeats } from './ModelSeats';
import { SEAT_MODEL, type ModelKey } from './modelConfig';
import { ProceduralSeats, RowLabels, SeatMarkers, SeatShadows, SelectBursts } from './ProceduralSeats';
import { Screen } from './Screen';
import type { CameraPreset, NavCommand, QualityTier, SeatInteraction, SeatVisualState, ViewerStore, ViewMode, WalkInput } from './types';
import { WalkRig } from './WalkRig';
import { Audience, type AudienceMode } from './Audience';
import type { MutableRefObject } from 'react';
import { useAmbilight } from './useAmbilight';
import { useScreenTexture, type ScreenMedia } from './useScreenTexture';

export interface TheaterCanvasProps extends SeatInteraction {
  hall: Hall;
  /** Seats not listed are available. */
  seatStates?: Readonly<Record<string, SeatVisualState>>;
  selected?: ReadonlySet<string>;
  mode?: ViewMode;
  /** The seat to sit in when mode === 'pov'. */
  povSeatId?: string | null;
  /** Framing for the overview camera. */
  cameraPreset?: CameraPreset;
  /** One-shot step / turn / reset command for the walking camera. */
  nav?: NavCommand | null;
  /** Held movement from on-screen controls (walking camera). */
  walk?: MutableRefObject<WalkInput>;
  /** False while a dialog is open, so keys and drags don't move the camera. */
  controlsEnabled?: boolean;
  /** Receives the walking camera's position for a "you are here" map. */
  viewer?: ViewerStore;
  /** Who fills the other seats while you sit in one: everyone (a full house), only bought seats, or nobody. */
  audience?: AudienceMode;
  /** Fade every other tier back so one stands out. */
  highlightType?: SeatType | null;
  /** Seats a click would book right now (ticket-count preview); they rise and glow together. */
  previewIds?: ReadonlySet<string>;
  /** HLS (.m3u8) or MP4 URL of the trailer. Omit for the idle loop. */
  videoSrc?: string | null;
  muted?: boolean;
  onMediaStatus?: (status: ScreenMedia['status']) => void;
  /** Fired once the first frame has been drawn. */
  onReady?: () => void;
  heatmap?: boolean;
  /** Initial quality; the canvas adapts down (and back up) from measured frame rate. */
  quality?: QualityTier;
  /** Tooltip body for the hovered seat in overview mode. */
  renderTooltip?: (seat: PlacedSeat) => ReactNode;
  /** Use the scanned 3D chair/sofa models instead of the built-in seat family. */
  useModels?: boolean;
  className?: string;
}

const EMPTY_STATES: Readonly<Record<string, SeatVisualState>> = {};
const EMPTY_SET: ReadonlySet<string> = new Set();
const TIERS: QualityTier[] = ['low', 'medium', 'high'];
const BG = '#06070a';

/** The whole 3D auditorium: hall shell, screen with video, instanced seats, camera rig and post-processing. */
export function TheaterCanvas({
  hall,
  seatStates = EMPTY_STATES,
  selected = EMPTY_SET,
  mode = 'overview',
  povSeatId = null,
  cameraPreset = 'back',
  nav = null,
  walk,
  controlsEnabled = true,
  viewer,
  audience = 'full',
  highlightType = null,
  previewIds,
  videoSrc,
  muted = true,
  onMediaStatus,
  onReady,
  heatmap = false,
  quality = 'high',
  renderTooltip,
  useModels = false,
  onSeatHover,
  onSeatClick,
  className,
}: TheaterCanvasProps) {
  const media = useScreenTexture(videoSrc);
  const ambilight = useAmbilight(media.texture);
  const [tier, setTier] = useState<QualityTier>(quality);
  const [hovered, setHovered] = useState<PlacedSeat | null>(null);
  const [dpr, setDpr] = useState(1.5);

  useEffect(() => onMediaStatus?.(media.status), [media.status, onMediaStatus]);
  useEffect(() => media.setMuted(muted), [muted]); // eslint-disable-line react-hooks/exhaustive-deps

  const povSeat = useMemo(
    () => (mode === 'pov' && povSeatId ? (hall.seats.find((s) => s.id === povSeatId) ?? null) : null),
    [hall, mode, povSeatId],
  );
  const inPov = mode === 'pov' && povSeat !== null;
  const povExclude = useMemo(() => new Set(povSeat ? [povSeat.id] : []), [povSeat]);
  useEffect(() => setHovered(null), [mode, povSeatId]);
  const seatGroups = useMemo(() => {
    const by = new Map<SeatType, PlacedSeat[]>();
    for (const s of hall.seats) by.set(s.type, [...(by.get(s.type) ?? []), s]);
    return [...by.entries()];
  }, [hall]);

  const renderSeats = (withModels: boolean) =>
    seatGroups.map(([type, list]) => {
      const common = {
        seats: list,
        seatStates,
        selected,
        heatmap,
        hoveredId: hovered?.id ?? null,
        interactive: !inPov,
        onSeatHover: (seat: PlacedSeat | null) => { setHovered(seat); onSeatHover?.(seat); },
        onSeatClick,
      };
      const model: ModelKey | undefined = withModels ? SEAT_MODEL[type] : undefined;
      return model ? <ModelSeats key={type} modelKey={model} seatType={type} {...common} /> : <ProceduralSeats key={type} seatType={type} highlightType={highlightType} previewIds={inPov ? undefined : previewIds} {...common} />;
    });

  const stepTier = (dir: 1 | -1) => setTier((t) => TIERS[Math.min(TIERS.length - 1, Math.max(0, TIERS.indexOf(t) + dir))]!);

  return (
    <Canvas
      className={className}
      dpr={dpr}
      // Opening shot: high and off to one side, so the rig's first move is a sweep down into the hall.
      camera={{ fov: 46, near: 0.05, far: 160, position: cameraPreset === 'plan' ? [hall.bounds.max.x + 14, 22, hall.bounds.max.z + 18] : [0, 3, 3] }}
      gl={{ antialias: tier !== 'low', powerPreference: 'high-performance' }}
      onCreated={() => onReady?.()}
      onPointerMissed={() => setHovered(null)}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, cameraPreset === 'plan' ? 38 : 30, cameraPreset === 'plan' ? 110 : 90]} />
      <HouseLights hall={hall} dim={inPov} ambilight={ambilight} />

      <PerformanceMonitor
        onDecline={() => { stepTier(-1); setDpr((d) => Math.max(1, d - 0.25)); }}
        onIncline={() => { stepTier(1); setDpr((d) => Math.min(2, d + 0.25)); }}
      />

      <HallShell hall={hall} cutaway={cameraPreset === 'plan' && !inPov} dim={inPov} reflections={tier === 'high'} />
      <SeatShadows seats={hall.seats} />
      <Screen screen={hall.screen} texture={media.texture} ambilight={ambilight} />
      <ModelBoundary key={String(useModels)} fallback={<>{renderSeats(false)}</>}>
        <Suspense fallback={<>{renderSeats(false)}</>}>{renderSeats(useModels)}</Suspense>
      </ModelBoundary>
      <SeatMarkers seats={hall.seats} selected={selected} hoveredId={!inPov && hovered && !seatStates[hovered.id] ? hovered.id : null} previewIds={inPov ? undefined : previewIds} />
      <SelectBursts seats={hall.seats} selected={selected} />
      {inPov && povSeat && <Audience seats={hall.seats} seatStates={seatStates} exclude={povExclude} mode={audience} />}
      {!inPov && <RowLabels seats={hall.seats} />}
      {cameraPreset === 'plan'
        ? <CameraRig hall={hall} mode={mode} povSeat={povSeat} preset={cameraPreset} nav={nav} />
        : <WalkRig hall={hall} mode={mode} povSeat={povSeat} preset={cameraPreset} nav={nav} walk={walk} enabled={controlsEnabled} viewer={viewer} />}

      {hovered && !inPov && renderTooltip && (
        // Anchored at the seat but drawn up and to the right of it, so the seats being previewed stay in view.
        <Html position={[hovered.position.x, hovered.position.y + 0.9, hovered.position.z]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none', transform: 'translate(28px, calc(-100% - 28px))' }}>
          {renderTooltip(hovered)}
        </Html>
      )}

      {tier !== 'low' && (
        <EffectComposer multisampling={tier === 'high' ? 4 : 0}>
          <Bloom mipmapBlur intensity={tier === 'high' ? 0.85 : 0.55} luminanceThreshold={0.82} luminanceSmoothing={0.25} />
          <Vignette eskil={false} offset={0.18} darkness={inPov ? 0.75 : 0.55} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
