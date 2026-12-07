import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { AdditiveBlending, CanvasTexture, Color, Euler, Matrix4, Quaternion, SRGBColorSpace, Vector3, type InstancedMesh, type MeshBasicMaterial } from 'three';
import type { PlacedSeat, SeatType } from '@cinekart/seat-geometry';
import { seatColor, STATE_COLORS } from './colors';
import { getSeatParts } from './seatParts';
import type { SeatInteraction, SeatVisualState } from './types';

export interface ProceduralSeatsProps extends SeatInteraction {
  seatType: SeatType;
  seats: PlacedSeat[];
  seatStates: Readonly<Record<string, SeatVisualState>>;
  selected: ReadonlySet<string>;
  heatmap: boolean;
  hoveredId: string | null;
  /** When set, every other tier fades back. */
  highlightType: SeatType | null;
  interactive: boolean;
  /** Seats a click would book right now (the ticket-count preview): they rise with the hovered seat. */
  previewIds?: ReadonlySet<string>;
}

const LIFT_HOVER = 0.09;
const LIFT_SELECTED = 0.035;

/**
 * One tier of seats as two instanced meshes: upholstery (tinted per seat) and a fixed dark frame.
 * Two draw calls per tier however many seats there are.
 */
export function ProceduralSeats({ seatType, seats, seatStates, selected, heatmap, hoveredId, highlightType, interactive, previewIds, onSeatHover, onSeatClick }: ProceduralSeatsProps) {
  const parts = useMemo(() => getSeatParts(seatType), [seatType]);
  const body = useRef<InstancedMesh>(null);
  const frame = useRef<InstancedMesh>(null);
  const hit = useRef<InstancedMesh>(null);
  const gl = useThree((st) => st.gl);
  /** Per-seat motion: lift (m) eases toward its target; pop is a damped spring on scale, kicked when a seat is picked. */
  const motion = useRef({ base: [] as { pos: Vector3; quat: Quaternion }[], lift: new Float32Array(0), pop: new Float32Array(0), vel: new Float32Array(0) });
  const scratch = useMemo(() => ({ m: new Matrix4(), p: new Vector3(), s: new Vector3() }), []);
  const prevSelected = useRef<ReadonlySet<string>>(selected);

  useLayoutEffect(() => {
    const m = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const one = new Vector3(1, 1, 1);
    const mo = motion.current;
    mo.base = seats.map((seat) => ({ pos: new Vector3(seat.position.x, seat.position.y, seat.position.z), quat: new Quaternion().setFromEuler(new Euler(0, -seat.rotationY, 0)) }));
    mo.lift = new Float32Array(seats.length);
    mo.pop = new Float32Array(seats.length);
    mo.vel = new Float32Array(seats.length);
    seats.forEach((seat, i) => {
      pos.set(seat.position.x, seat.position.y, seat.position.z);
      quat.setFromEuler(new Euler(0, -seat.rotationY, 0));
      m.compose(pos, quat, one);
      body.current?.setMatrixAt(i, m);
      frame.current?.setMatrixAt(i, m);
      // Invisible, generously sized target: covers the gaps between chairs so hover never flickers and clicks never miss.
      const q2 = new Quaternion().setFromEuler(new Euler(0, -seat.rotationY, 0));
      const centre = new Vector3(0, 0.55, 0).applyQuaternion(q2).add(pos);
      hit.current?.setMatrixAt(i, new Matrix4().compose(centre, q2, new Vector3(seat.span * 0.72 + 0.1, 1.1, seatType === 'recliner' ? 1.4 : 0.95)));
    });
    for (const im of [body.current, frame.current, hit.current]) {
      if (!im) continue;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }, [seats, seatType]);

  useEffect(() => {
    const im = body.current;
    if (!im) return;
    const dim = highlightType !== null && highlightType !== seatType;
    seats.forEach((seat, i) => {
      im.setColorAt(
        i,
        seatColor({
          type: seatType,
          state: seatStates[seat.id] ?? 'available',
          selected: selected.has(seat.id),
          hovered: hoveredId === seat.id || !!previewIds?.has(seat.id),
          heatScore: heatmap ? seat.score : null,
          dim,
        }),
      );
    });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [seats, seatType, seatStates, selected, heatmap, hoveredId, highlightType, previewIds]);

  // A newly picked seat gets a kick: it overshoots, squashes back and settles, like a cushion being sat on.
  useEffect(() => {
    const before = prevSelected.current;
    prevSelected.current = selected;
    const mo = motion.current;
    seats.forEach((seat, i) => { if (selected.has(seat.id) && !before.has(seat.id) && mo.vel.length > i) mo.vel[i] = 2.6; });
  }, [selected, seats]);

  useFrame((_, dt) => {
    const mo = motion.current;
    if (!mo.base.length || !body.current || !frame.current) return;
    const d = Math.min(dt, 0.05);
    const k = 1 - Math.exp(-d * 14);
    let dirty = false;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i]!;
      const free = !seatStates[seat.id];
      const target = free && (hoveredId === seat.id || previewIds?.has(seat.id)) ? LIFT_HOVER : selected.has(seat.id) ? LIFT_SELECTED : 0;
      const lift = mo.lift[i]!;
      const nextLift = Math.abs(target - lift) < 1e-4 ? target : lift + (target - lift) * k;
      let pop = mo.pop[i]!;
      let vel = mo.vel[i]!;
      if (vel !== 0 || pop !== 0) {
        vel += (-190 * pop - 13 * vel) * d;
        pop += vel * d;
        if (Math.abs(pop) < 1e-4 && Math.abs(vel) < 1e-3) { pop = 0; vel = 0; }
      }
      if (nextLift === lift && pop === mo.pop[i] && vel === mo.vel[i] && pop === 0) continue;
      mo.lift[i] = nextLift; mo.pop[i] = pop; mo.vel[i] = vel;
      const b = mo.base[i]!;
      scratch.p.copy(b.pos); scratch.p.y += nextLift;
      const sc = 1 + pop;
      scratch.s.set(sc, 1 + pop * 0.6, sc);
      scratch.m.compose(scratch.p, b.quat, scratch.s);
      body.current.setMatrixAt(i, scratch.m);
      frame.current.setMatrixAt(i, scratch.m);
      dirty = true;
    }
    if (dirty) { body.current.instanceMatrix.needsUpdate = true; frame.current.instanceMatrix.needsUpdate = true; }
  });

  const seatOf = (e: ThreeEvent<PointerEvent | MouseEvent>): PlacedSeat | null => (e.instanceId === undefined ? null : (seats[e.instanceId] ?? null));

  return (
    <group>
      <instancedMesh ref={body} args={[parts.body, undefined, seats.length]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial roughness={0.78} metalness={0.02} />
      </instancedMesh>
      <instancedMesh
        ref={hit}
        args={[undefined, undefined, seats.length]}
        frustumCulled={false}
        onPointerMove={interactive ? (e) => { e.stopPropagation(); const st = seatOf(e); gl.domElement.style.cursor = st && !seatStates[st.id] ? 'pointer' : 'not-allowed'; onSeatHover?.(st); } : undefined}
        onPointerOut={interactive ? () => { gl.domElement.style.cursor = ''; onSeatHover?.(null); } : undefined}
        // A drag to look around is not a click: only a near-still press picks a seat.
        onClick={interactive ? (e) => { e.stopPropagation(); if (e.delta > 8) return; const s = seatOf(e); if (s) onSeatClick?.(s); } : undefined}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>
      <instancedMesh ref={frame} args={[parts.frame, undefined, seats.length]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial color="#17181d" roughness={0.42} metalness={0.7} />
      </instancedMesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */

let glowTex: CanvasTexture | null = null;
/** A soft rounded-rectangle halo: bright rim, quiet centre. */
function glowTexture(): CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const g = c.getContext('2d')!;
  const rr = (inset: number, r: number) => { g.beginPath(); g.roundRect(inset, inset, 128 - inset * 2, 192 - inset * 2, r); };
  g.shadowColor = '#fff';
  g.shadowBlur = 16;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 5;
  rr(20, 22);
  g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,0.14)';
  rr(24, 20);
  g.fill();
  glowTex = new CanvasTexture(c);
  glowTex.colorSpace = SRGBColorSpace;
  return glowTex;
}

const MAX_MARKERS = 40;

/** Floor halos under selected seats (green, pulsing) and under the seat the pointer is on (white). */
export function SeatMarkers({ seats, selected, hoveredId, previewIds }: { seats: PlacedSeat[]; selected: ReadonlySet<string>; hoveredId: string | null; previewIds?: ReadonlySet<string> }) {
  const mesh = useRef<InstancedMesh>(null);
  const mat = useRef<MeshBasicMaterial>(null);
  const byId = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);

  useLayoutEffect(() => {
    const im = mesh.current;
    if (!im) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const s = new Vector3();
    const col = new Color();
    let n = 0;
    const put = (seat: PlacedSeat, color: string) => {
      if (n >= MAX_MARKERS) return;
      p.set(seat.position.x, seat.position.y + 0.012, seat.position.z - 0.02);
      q.setFromEuler(new Euler(-Math.PI / 2, -seat.rotationY, 0, 'YXZ'));
      s.set(0.64 * seat.span + 0.12, seat.type === 'recliner' ? 1.5 : 1.05, 1);
      im.setMatrixAt(n, m.compose(p, q, s));
      im.setColorAt(n, col.set(color));
      n++;
    };
    for (const id of selected) { const seat = byId.get(id); if (seat) put(seat, STATE_COLORS.selected); }
    const hov = hoveredId ? byId.get(hoveredId) : undefined;
    if (hov && !selected.has(hov.id)) put(hov, '#ffffff');
    if (previewIds) for (const id of previewIds) { const seat = byId.get(id); if (seat && seat.id !== hov?.id && !selected.has(id)) put(seat, '#cfd6ff'); }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [selected, hoveredId, previewIds, byId]);

  useFrame(({ clock }) => {
    if (mat.current) mat.current.opacity = 0.62 + Math.sin(clock.elapsedTime * 3.2) * 0.22;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_MARKERS]} frustumCulled={false} raycast={() => null} renderOrder={5}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial ref={mat} map={glowTexture()} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------------ */

const labelCache = new Map<string, CanvasTexture>();
function labelTexture(text: string): CanvasTexture {
  let t = labelCache.get(text);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(12,13,18,0.9)';
  g.beginPath(); g.arc(80, 80, 72, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 6;
  g.beginPath(); g.arc(80, 80, 68, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ffffff';
  g.font = '700 92px ui-monospace, "JetBrains Mono Variable", Menlo, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 80, 88);
  t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  labelCache.set(text, t);
  return t;
}

/** Row letters on the floor at both ends of every row, upright when seen from the back of the hall. */
export function RowLabels({ seats }: { seats: PlacedSeat[] }) {
  const labels = useMemo(() => {
    const rows = new Map<string, PlacedSeat[]>();
    for (const s of seats) rows.set(s.rowLabel, [...(rows.get(s.rowLabel) ?? []), s]);
    const out: { key: string; label: string; x: number; y: number; z: number }[] = [];
    for (const [label, list] of rows) {
      const sorted = [...list].sort((a, b) => a.position.x - b.position.x);
      const first = sorted[0]!;
      const last = sorted[sorted.length - 1]!;
      out.push({ key: `${label}-l`, label, x: first.position.x - first.span * 0.3 - 0.62, y: first.position.y + 0.02, z: first.position.z });
      out.push({ key: `${label}-r`, label, x: last.position.x + last.span * 0.3 + 0.62, y: last.position.y + 0.02, z: last.position.z });
    }
    return out;
  }, [seats]);
  return (
    <group>
      {labels.map((l) => (
        <mesh key={l.key} position={[l.x, l.y, l.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.72, 0.72]} />
          <meshBasicMaterial map={labelTexture(l.label)} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */

let shadowTex: CanvasTexture | null = null;
/** A soft elliptical contact shadow. */
function shadowTexture(): CanvasTexture {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new CanvasTexture(c);
  return shadowTex;
}

/** Contact shadows under every seat, one draw call: chairs sit on the floor instead of floating over it. */
export function SeatShadows({ seats }: { seats: PlacedSeat[] }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const im = mesh.current;
    if (!im) return;
    const m = new Matrix4();
    const q = new Quaternion();
    seats.forEach((seat, i) => {
      q.setFromEuler(new Euler(-Math.PI / 2, -seat.rotationY, 0, 'YXZ'));
      const deep = seat.type === 'recliner' ? 1.7 : 1.15;
      im.setMatrixAt(i, m.compose(new Vector3(seat.position.x, seat.position.y + 0.006, seat.position.z - 0.05), q, new Vector3(0.62 * seat.span + 0.35, deep, 1)));
    });
    im.instanceMatrix.needsUpdate = true;
  }, [seats]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, seats.length]} frustumCulled={false} raycast={() => null} renderOrder={1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={shadowTexture()} transparent depthWrite={false} opacity={0.75} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------------ */

let ringTex: CanvasTexture | null = null;
function ringTexture(): CanvasTexture {
  if (ringTex) return ringTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.shadowColor = '#fff';
  g.shadowBlur = 10;
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 64, 50, 0, Math.PI * 2);
  g.stroke();
  ringTex = new CanvasTexture(c);
  ringTex.colorSpace = SRGBColorSpace;
  return ringTex;
}

const BURSTS = 16;
const BURST_LIFE = 0.8;

/** A ring of light that ripples out across the floor from each seat the moment it is picked. */
export function SelectBursts({ seats, selected }: { seats: PlacedSeat[]; selected: ReadonlySet<string> }) {
  const mesh = useRef<InstancedMesh>(null);
  const byId = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);
  const prev = useRef<ReadonlySet<string>>(selected);
  const live = useRef<{ seat: PlacedSeat; t: number }[]>([]);
  const scratch = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), c: new Color(), green: new Color(STATE_COLORS.selected) }), []);
  useLayoutEffect(() => { if (mesh.current) mesh.current.count = 0; }, []);

  useEffect(() => {
    for (const id of selected) if (!prev.current.has(id)) { const seat = byId.get(id); if (seat) live.current.push({ seat, t: 0 }); }
    live.current = live.current.slice(-BURSTS);
    prev.current = selected;
  }, [selected, byId]);

  useFrame((_, dt) => {
    const im = mesh.current;
    if (!im) return;
    live.current = live.current.filter((b) => (b.t += dt) < BURST_LIFE);
    live.current.forEach((b, i) => {
      const k = b.t / BURST_LIFE;
      const size = (0.6 + k * 2.2) * Math.max(1, b.seat.span * 0.8);
      scratch.q.setFromEuler(new Euler(-Math.PI / 2, 0, 0));
      im.setMatrixAt(i, scratch.m.compose(new Vector3(b.seat.position.x, b.seat.position.y + 0.02, b.seat.position.z), scratch.q, new Vector3(size, size, 1)));
      im.setColorAt(i, scratch.c.copy(scratch.green).multiplyScalar((1 - k) * (1 - k) * 1.6));
    });
    im.count = live.current.length;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, BURSTS]} frustumCulled={false} raycast={() => null} renderOrder={6}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={ringTexture()} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  );
}
