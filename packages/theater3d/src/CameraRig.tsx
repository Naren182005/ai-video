import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { easing } from 'maath';
import { type ComponentRef, useEffect, useMemo, useRef } from 'react';
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Spherical, Vector3 } from 'three';
import type { Hall, PlacedSeat } from '@cinekart/seat-geometry';
import type { CameraPreset, NavCommand, ViewMode } from './types';

const MAX_YAW = MathUtils.degToRad(75);
const MAX_PITCH_UP = MathUtils.degToRad(35);
const MAX_PITCH_DOWN = MathUtils.degToRad(40);
const LOOK_SPEED = 0.0035;
/** Pointer-follow look range when not dragging: a few degrees, enough to feel like turning your head. */
const PARALLAX_YAW = MathUtils.degToRad(7);
const PARALLAX_PITCH = MathUtils.degToRad(4);
const SMOOTH = 0.3;
const FOV_OVERVIEW = 46;
const FOV_POV = 68;
const AZIMUTH = 0.62;

interface CameraRigProps {
  hall: Hall;
  mode: ViewMode;
  povSeat: PlacedSeat | null;
  preset: CameraPreset;
  nav?: NavCommand | null;
}

/**
 * Overview: damped orbit around the hall, with three framings to jump between.
 * POV: the camera glides to the seat's eye position facing the screen; the view follows the pointer a few
 * degrees (like turning your head) and dragging looks further. Everything is damped, so switching seats or
 * presets mid-flight never snaps.
 */
export function CameraRig({ hall, mode, povSeat, preset, nav }: CameraRigProps) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);

  const size = useThree((s) => s.size);
  const aspect = size.width / Math.max(1, size.height);
  const aspectKey = Math.round(aspect * 10) / 10;

  /** Each framing is computed to fit the whole hall on this screen: any window shape, phone or desktop. */
  const poses = useMemo(() => {
    const { min, max } = hall.bounds;
    const cx = (min.x + max.x) / 2;
    const depth = max.z;
    const topY = hall.rowFloors[hall.rowFloors.length - 1]?.y ?? 0;
    const screenTop = hall.screen.center.y + 2.6;
    const probe = new PerspectiveCamera(FOV_OVERVIEW, aspectKey, 0.1, 200);
    const corners: Vector3[] = [];
    for (const x of [min.x - 1.2, max.x + 1.2]) for (const y of [0, Math.max(topY + 1.6, screenTop)]) for (const z of [-1.2, depth + 1.2]) corners.push(new Vector3(x, y, z));
    const fit = (elevDeg: number, target: Vector3, limit: number) => {
      const el = MathUtils.degToRad(elevDeg);
      const dir = new Vector3(0, Math.sin(el), Math.cos(el));
      let lo = 4;
      let hi = 120;
      const p = new Vector3();
      for (let i = 0; i < 24; i++) {
        const d = (lo + hi) / 2;
        probe.position.copy(target).addScaledVector(dir, d);
        probe.lookAt(target);
        probe.updateMatrixWorld(true);
        probe.updateProjectionMatrix();
        let worst = 0;
        for (const c of corners) { p.copy(c).project(probe); worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y)); }
        if (worst > limit) lo = d; else hi = d;
      }
      const d = hi;
      return { position: target.clone().addScaledVector(dir, d), target, dist: d };
    };
    // The outside cut-away view (partner layout editor). The customer hall walks inside instead (WalkRig).
    const plan = fit(56, new Vector3(cx, 0.8, depth * 0.46), 0.86);
    return { plan, back: plan, front: plan, side: plan } satisfies Record<CameraPreset, { position: Vector3; target: Vector3; dist: number }>;
  }, [hall, aspectKey]);
  const pose = poses[preset];
  const planDist = poses.plan.dist;

  const look = useRef({ yaw: 0, pitch: 0, px: 0, py: 0 });
  const flying = useRef(true);
  const intro = useRef(true);
  const userMoved = useRef(false);
  const lastPreset = useRef<CameraPreset | null>(null);
  const goal = useRef<Spherical | null>(null);
  const cur = useMemo(() => new Spherical(), []);
  const scratch = useMemo(() => ({ q: new Quaternion(), e: new Euler(0, 0, 0, 'YXZ'), v: new Vector3() }), []);

  useEffect(() => {
    look.current.yaw = 0;
    look.current.pitch = 0;
    goal.current = null;
    const presetChanged = lastPreset.current !== preset;
    lastPreset.current = preset;
    // A window resize re-fits the view, but never yanks the camera away from where the user put it.
    if (!presetChanged && userMoved.current && mode === 'overview') return;
    userMoved.current = false;
    flying.current = true;
    if (controls.current) controls.current.enabled = false;
  }, [mode, povSeat?.id, preset, pose]);

  useEffect(() => {
    if (!nav || mode !== 'overview') return;
    if (nav.kind === 'reset') { userMoved.current = false; goal.current = null; flying.current = true; if (controls.current) controls.current.enabled = false; return; }
    const c = controls.current;
    if (!c || flying.current) return;
    const g = new Spherical().setFromVector3(camera.position.clone().sub(c.target));
    if (nav.kind === 'in') g.radius = Math.max(planDist * 0.45, g.radius * 0.72);
    if (nav.kind === 'out') g.radius = Math.min(planDist * 1.3, g.radius * 1.38);
    if (nav.kind === 'left') g.theta = Math.max(-AZIMUTH, g.theta - 0.32);
    if (nav.kind === 'right') g.theta = Math.min(AZIMUTH, g.theta + 0.32);
    cur.setFromVector3(camera.position.clone().sub(c.target));
    goal.current = g;
    userMoved.current = true;
  }, [nav]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode !== 'pov') return;
    const el = gl.domElement;
    let dragging = false;
    const down = (e: PointerEvent) => { dragging = true; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      look.current.px = ((e.clientX - r.left) / r.width - 0.5) * 2;
      look.current.py = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!dragging) return;
      const l = look.current;
      l.yaw = MathUtils.clamp(l.yaw + e.movementX * LOOK_SPEED, -MAX_YAW, MAX_YAW);
      l.pitch = MathUtils.clamp(l.pitch + e.movementY * LOOK_SPEED, -MAX_PITCH_DOWN, MAX_PITCH_UP);
    };
    const up = (e: PointerEvent) => { dragging = false; if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); };
    const leave = () => { look.current.px = 0; look.current.py = 0; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
    };
  }, [mode, gl]);

  useFrame(({ clock }, dt) => {
    const delta = Math.min(dt, 0.05);
    const wantFov = mode === 'pov' && povSeat ? FOV_POV : FOV_OVERVIEW;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      easing.damp(camera, 'fov', wantFov, SMOOTH, delta);
      camera.updateProjectionMatrix();
    }

    if (mode === 'pov' && povSeat) {
      const breath = Math.sin(clock.elapsedTime * 0.9) * 0.004;
      const eye = scratch.v.set(povSeat.eye.x, povSeat.eye.y + breath, povSeat.eye.z);
      easing.damp3(camera.position, eye, SMOOTH, delta);

      const c = hall.screen.center;
      const dx = c.x - povSeat.eye.x;
      const dy = c.y - povSeat.eye.y;
      const dz = c.z - povSeat.eye.z;
      const l = look.current;
      const yaw = Math.atan2(-dx, -dz) + l.yaw - l.px * PARALLAX_YAW;
      const pitch = Math.atan2(dy, Math.hypot(dx, dz)) + l.pitch - l.py * PARALLAX_PITCH;
      scratch.q.setFromEuler(scratch.e.set(pitch, yaw, 0, 'YXZ'));
      easing.dampQ(camera.quaternion, scratch.q, SMOOTH * 0.8, delta);
      return;
    }

    const c = controls.current;
    if (goal.current && c && !flying.current) {
      const g = goal.current;
      easing.damp(cur, 'radius', g.radius, 0.22, delta);
      easing.damp(cur, 'theta', g.theta, 0.22, delta);
      easing.damp(cur, 'phi', g.phi, 0.22, delta);
      camera.position.copy(c.target).add(scratch.v.setFromSpherical(cur));
      camera.lookAt(c.target);
      if (Math.abs(cur.radius - g.radius) < 0.02 && Math.abs(cur.theta - g.theta) < 0.002) goal.current = null;
    }

    if (flying.current) {
      // The opening sweep is slower and more deliberate than later camera moves.
      const smooth = intro.current ? 0.55 : SMOOTH;
      easing.damp3(camera.position, pose.position, smooth, delta);
      scratch.q.copy(camera.quaternion);
      camera.lookAt(pose.target);
      const goal = camera.quaternion.clone();
      camera.quaternion.copy(scratch.q);
      easing.dampQ(camera.quaternion, goal, smooth * 0.8, delta);
      if (camera.position.distanceTo(pose.position) < 0.05 && controls.current) {
        flying.current = false;
        intro.current = false;
        controls.current.target.copy(pose.target);
        controls.current.update();
        controls.current.enabled = true;
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.09}
      rotateSpeed={0.6}
      zoomSpeed={0.55}
      minDistance={planDist * 0.45}
      maxDistance={planDist * 1.3}
      minPolarAngle={0.1}
      maxPolarAngle={1.2}
      minAzimuthAngle={-AZIMUTH}
      maxAzimuthAngle={AZIMUTH}
      onStart={() => { userMoved.current = true; goal.current = null; }}
    />
  );
}
