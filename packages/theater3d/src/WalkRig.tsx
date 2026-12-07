import { useFrame, useThree } from '@react-three/fiber';
import { easing } from 'maath';
import { type MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Hall, PlacedSeat } from '@cinekart/seat-geometry';
import { hallHeight } from './HallShell';
import type { CameraPreset, NavCommand, ViewerStore, ViewMode, WalkInput } from './types';

const FOV_WALK = 62;
const FOV_POV = 68;
const LOOK_SPEED = 0.0032;
const MAX_PITCH = MathUtils.degToRad(72);
const WALK_SPEED = 3.2; // m/s
const TURN_SPEED = 1.6; // rad/s
const LIFT_SPEED = 1.8; // m/s
const SMOOTH = 0.32;
/** POV: how far you can turn your head from facing the screen. */
const POV_YAW = MathUtils.degToRad(75);
const POV_PITCH_UP = MathUtils.degToRad(35);
const POV_PITCH_DOWN = MathUtils.degToRad(40);
const PARALLAX_YAW = MathUtils.degToRad(7);
const PARALLAX_PITCH = MathUtils.degToRad(4);

interface Pose { pos: Vector3; yaw: number; pitch: number }

/** Yaw/pitch that point the camera from `from` toward `to` (camera looks down -Z at yaw 0). */
function aim(from: Vector3, to: Vector3): { yaw: number; pitch: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(to.y - from.y, Math.hypot(dx, dz)) };
}

/**
 * First-person camera inside the auditorium, flying freely with the lights up.
 *
 * Look: drag (mouse or one finger). Move: W/S or ↑/↓ fly toward / away from where you are looking (look down
 * and press W to swoop down to the seats), A/D slide sideways, ←/→ turn, Shift hurries, Q/E rise and lower
 * straight up and down, the mouse wheel or a pinch steps along the look direction, or the on-screen pad (`walk`). You can't pass
 * through the walls, the ceiling or the raked floor. Presets glide you to a vantage point; any input takes over.
 * POV: glides to the seat's eye position facing the screen; drag turns your head, arrows hop seats (host).
 */
export function WalkRig({ hall, mode, povSeat, preset, nav, walk, enabled = true, viewer }: {
  hall: Hall;
  mode: ViewMode;
  povSeat: PlacedSeat | null;
  preset: CameraPreset;
  nav?: NavCommand | null;
  walk?: MutableRefObject<WalkInput>;
  enabled?: boolean;
  viewer?: ViewerStore;
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const { min, max } = hall.bounds;
  const depth = max.z;
  const ceil = hallHeight(hall);
  const cx = (min.x + max.x) / 2;

  /** Floor height under a point: the highest riser that starts in front of it. */
  const floorAt = useMemo(() => {
    const rows = [...hall.rowFloors].sort((a, b) => a.zFront - b.zFront);
    return (z: number) => { let y = 0; for (const r of rows) if (z >= r.zFront - 0.05) y = Math.max(y, r.y); return y; };
  }, [hall]);

  const poses = useMemo(() => {
    const topY = hall.rowFloors[hall.rowFloors.length - 1]?.y ?? 0;
    const midSeats = new Vector3(cx, 0.6, depth * 0.42);
    const make = (pos: Vector3, look: Vector3): Pose => ({ pos, ...aim(pos, look) });
    return {
      // Up in the back of the hall near the ceiling: the whole room and the screen in one view.
      back: make(new Vector3(cx, ceil - 0.55, depth - 0.35), midSeats),
      // In front of the first row, looking back up the rake at every seat.
      front: make(new Vector3(cx, 2.4, Math.min(2.2, (hall.rowFloors[0]?.zFront ?? 3) - 0.6)), new Vector3(cx, topY + 0.6, depth * 0.62)),
      // On the side aisle, halfway back: the curve of the rows and the screen together.
      side: make(new Vector3(max.x - 0.7, Math.min(ceil - 1, floorAt(depth * 0.6) + 2.6), depth * 0.6), new Vector3(cx - (max.x - min.x) * 0.15, 0.8, depth * 0.38)),
      plan: make(new Vector3(cx, ceil - 0.55, depth - 0.35), midSeats),
    } satisfies Record<CameraPreset, Pose>;
  }, [hall, cx, depth, ceil, min.x, max.x, floorAt]);

  // Live walking state (what the user controls) and an optional glide target (presets, nav buttons).
  // Opening shot: start close to the screen and pull back through the hall to the back-row view.
  const state = useRef<Pose>({ pos: new Vector3(cx, Math.min(ceil - 1.2, hall.screen.center.y + 0.6), Math.min(3, depth * 0.2)), yaw: 0, pitch: -0.05 });
  const goal = useRef<Pose | null>({ pos: poses.back.pos.clone(), yaw: poses.back.yaw, pitch: poses.back.pitch });
  const roamReturn = useRef<Pose | null>(null);
  const keys = useRef(new Set<string>());
  const wheel = useRef(0);
  const look = useRef({ yaw: 0, pitch: 0, px: 0, py: 0 }); // POV head turn
  const intro = useRef(true);
  const scratch = useMemo(() => ({ q: new Quaternion(), e: new Euler(0, 0, 0, 'YXZ'), v: new Vector3(), f: new Vector3() }), []);
  const lastEmit = useRef(0);

  const clampPos = (p: Vector3) => {
    p.x = MathUtils.clamp(p.x, min.x + 0.45, max.x - 0.45);
    p.z = MathUtils.clamp(p.z, 0.7, depth - 0.3);
    p.y = MathUtils.clamp(p.y, floorAt(p.z) + 1.1, ceil - 0.3);
  };

  // Presets: glide there.
  useEffect(() => {
    const p = poses[preset];
    goal.current = { pos: p.pos.clone(), yaw: p.yaw, pitch: p.pitch };
  }, [preset, poses]);

  // POV in/out: remember where you were standing, come back to it on exit.
  useEffect(() => {
    if (mode === 'pov') {
      if (!roamReturn.current) roamReturn.current = { pos: state.current.pos.clone(), yaw: state.current.yaw, pitch: state.current.pitch };
      look.current.yaw = 0;
      look.current.pitch = 0;
    } else if (roamReturn.current) {
      goal.current = roamReturn.current;
      state.current.pos.copy(camera.position);
      roamReturn.current = null;
    }
  }, [mode, povSeat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // One-shot buttons: step, turn, home.
  useEffect(() => {
    if (!nav || mode !== 'overview') return;
    const s = state.current;
    const base = goal.current ?? s;
    const next: Pose = { pos: base.pos.clone(), yaw: base.yaw, pitch: base.pitch };
    const cp = Math.cos(next.pitch);
    const fwd = scratch.f.set(-Math.sin(next.yaw) * cp, Math.sin(next.pitch), -Math.cos(next.yaw) * cp);
    if (nav.kind === 'in') next.pos.addScaledVector(fwd, 2);
    if (nav.kind === 'out') next.pos.addScaledVector(fwd, -2);
    if (nav.kind === 'left') next.yaw += 0.45;
    if (nav.kind === 'right') next.yaw -= 0.45;
    if (nav.kind === 'reset') { const p = poses[preset]; next.pos.copy(p.pos); next.yaw = p.yaw; next.pitch = p.pitch; }
    clampPos(next.pos);
    goal.current = next;
  }, [nav]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer, wheel, pinch and keyboard.
  useEffect(() => {
    const el = gl.domElement;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let dragging = false;
    const down = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragging = true;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y); }
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      look.current.px = ((e.clientX - r.left) / r.width - 0.5) * 2;
      look.current.py = ((e.clientY - r.top) / r.height - 0.5) * 2;
      const prev = pts.get(e.pointerId);
      if (!prev || !enabled) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        wheel.current += (d - pinch) * 0.02;
        pinch = d;
        return;
      }
      if (!dragging) return;
      // The view follows the drag, like a game: drag down to look down, drag right to look right.
      if (mode === 'pov') {
        const l = look.current;
        l.yaw = MathUtils.clamp(l.yaw - dx * LOOK_SPEED, -POV_YAW, POV_YAW);
        l.pitch = MathUtils.clamp(l.pitch - dy * LOOK_SPEED, -POV_PITCH_DOWN, POV_PITCH_UP);
      } else {
        goal.current = null; // the user is driving now
        const s = state.current;
        s.yaw -= dx * LOOK_SPEED;
        s.pitch = MathUtils.clamp(s.pitch - dy * LOOK_SPEED, -MAX_PITCH, MAX_PITCH);
      }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (!pts.size) dragging = false; };
    const leave = () => { look.current.px = 0; look.current.py = 0; };
    const onWheel = (e: WheelEvent) => {
      if (mode !== 'overview' || !enabled) return;
      e.preventDefault();
      wheel.current += -Math.sign(e.deltaY) * Math.min(1.2, Math.abs(e.deltaY) / 120) * 0.9;
    };
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
    const kd = (e: KeyboardEvent) => {
      if (!enabled || mode !== 'overview' || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (['w', 'a', 's', 'd', 'q', 'e', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Shift'].includes(k)) {
        if (k.startsWith('Arrow') || k.startsWith('Page')) e.preventDefault();
        keys.current.add(k);
        goal.current = null;
      }
    };
    const ku = (e: KeyboardEvent) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys.current.delete(k); };
    const blur = () => keys.current.clear();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    el.style.touchAction = 'none';
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      keys.current.clear();
    };
  }, [gl, mode, enabled]);

  useFrame(({ clock }, dt) => {
    const d = Math.min(dt, 0.05);
    const wantFov = mode === 'pov' && povSeat ? FOV_POV : FOV_WALK;
    if (Math.abs(camera.fov - wantFov) > 0.05) { easing.damp(camera, 'fov', wantFov, SMOOTH, d); camera.updateProjectionMatrix(); }

    // ── Sitting in a seat ──
    if (mode === 'pov' && povSeat) {
      const breath = Math.sin(clock.elapsedTime * 0.9) * 0.004;
      easing.damp3(camera.position, scratch.v.set(povSeat.eye.x, povSeat.eye.y + breath, povSeat.eye.z), SMOOTH, d);
      const c = hall.screen.center;
      const base = aim(scratch.v.set(povSeat.eye.x, povSeat.eye.y, povSeat.eye.z), new Vector3(c.x, c.y, c.z));
      const l = look.current;
      scratch.q.setFromEuler(scratch.e.set(base.pitch + l.pitch - l.py * PARALLAX_PITCH, base.yaw + l.yaw - l.px * PARALLAX_YAW, 0, 'YXZ'));
      easing.dampQ(camera.quaternion, scratch.q, SMOOTH * 0.8, d);
      return;
    }

    // ── Walking ──
    const s = state.current;
    const k = keys.current;
    const w = walk?.current;
    const hurry = k.has('Shift') ? 2 : 1;
    const fwdIn = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0) + (w?.forward ?? 0);
    const strafeIn = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + (w?.strafe ?? 0);
    const turnIn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0) + (w?.turn ?? 0);
    const liftIn = (k.has('e') || k.has('PageUp') ? 1 : 0) - (k.has('q') || k.has('PageDown') ? 1 : 0) + (w?.lift ?? 0);
    if (fwdIn || strafeIn || turnIn || liftIn) goal.current = null;

    const g = goal.current;
    if (g) {
      // Gliding to a preset or a button target; the first arrival is the slow opening sweep.
      const smooth = intro.current ? 0.75 : SMOOTH;
      easing.damp3(s.pos, g.pos, smooth, d);
      // Turn the short way round.
      const dyaw = Math.atan2(Math.sin(g.yaw - s.yaw), Math.cos(g.yaw - s.yaw));
      s.yaw += dyaw * (1 - Math.exp(-d / (smooth * 0.35)));
      s.pitch += (g.pitch - s.pitch) * (1 - Math.exp(-d / (smooth * 0.35)));
      if (s.pos.distanceTo(g.pos) < 0.02 && Math.abs(dyaw) < 0.002) { goal.current = null; intro.current = false; }
    } else {
      s.yaw += turnIn * TURN_SPEED * d;
      // Free flight: forward is exactly where you are looking, so looking down and pressing W flies you down
      // toward that spot. Strafing stays level. Walls, ceiling and the raked floor still stop you (clampPos).
      const cp = Math.cos(s.pitch);
      const fwd = scratch.f.set(-Math.sin(s.yaw) * cp, Math.sin(s.pitch), -Math.cos(s.yaw) * cp);
      const right = scratch.v.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
      const step = (fwdIn * WALK_SPEED * hurry) * d;
      s.pos.addScaledVector(fwd, step + wheel.current * Math.min(1, d * 8));
      s.pos.addScaledVector(right, strafeIn * WALK_SPEED * hurry * d);
      s.pos.y += liftIn * LIFT_SPEED * d;
      wheel.current *= Math.exp(-d * 8);
      if (Math.abs(wheel.current) < 0.001) wheel.current = 0;
      clampPos(s.pos);
    }

    // Leaving a seat: ease from wherever the camera is back to the walking pose.
    if (camera.position.distanceTo(s.pos) > 0.01) easing.damp3(camera.position, s.pos, goal.current ? 0.001 : 0.12, d);
    if (goal.current) camera.position.copy(s.pos);
    scratch.q.setFromEuler(scratch.e.set(s.pitch, s.yaw, 0, 'YXZ'));
    easing.dampQ(camera.quaternion, scratch.q, 0.06, d);

    if (viewer && clock.elapsedTime - lastEmit.current > 0.08) {
      lastEmit.current = clock.elapsedTime;
      viewer.set({ x: camera.position.x, z: camera.position.z, yaw: s.yaw });
    }
  });

  return null;
}
