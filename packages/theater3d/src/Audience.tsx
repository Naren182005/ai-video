import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { CapsuleGeometry, Color, Euler, Matrix4, Quaternion, SphereGeometry, Vector3, type InstancedMesh } from 'three';
import type { PlacedSeat } from '@cinekart/seat-geometry';
import type { SeatVisualState } from './types';

export type AudienceMode = 'full' | 'sold' | 'off';

const SKIN = ['#f1c7a5', '#e0ac85', '#c68863', '#a26a45', '#7d4c2f', '#5a3522'];
const HAIR = ['#1b1512', '#2c1d14', '#3b2717', '#5b3a22', '#7a5a3a', '#14110f', '#8b8580'];
const SHIRT = ['#e2503a', '#2f4b7c', '#f2b134', '#3d7a5c', '#6d4aff', '#d9d4cc', '#24242a', '#8a2d4b', '#3a6ea5', '#b8763b', '#4f5a65', '#c94f7c'];

/** Small deterministic random per seat, so the crowd is the same every time you sit down. */
const rand = (seed: number) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };

interface Person { pos: Vector3; quat: Quaternion; scale: number; recline: number; phase: number; shirt: Color; skin: Color; hair: Color; bald: boolean }

/**
 * A seated audience for the seat view: one draw call each for torsos, heads and hair (instanced).
 * People sit back in the chair facing the screen, vary in height, skin, hair and clothes, and breathe and shift
 * their heads a little, so the hall in front of you looks like a real show, including whose head is in the way.
 */
export function Audience({ seats, seatStates, exclude, mode }: {
  seats: PlacedSeat[];
  seatStates: Readonly<Record<string, SeatVisualState>>;
  /** Seats left empty: the one you are sitting in. */
  exclude: ReadonlySet<string>;
  mode: AudienceMode;
}) {
  const torsoRef = useRef<InstancedMesh>(null);
  const headRef = useRef<InstancedMesh>(null);
  const hairRef = useRef<InstancedMesh>(null);
  const geo = useMemo(() => ({
    torso: new CapsuleGeometry(0.16, 0.34, 4, 10).scale(1.25, 1, 0.8),
    head: new SphereGeometry(0.105, 14, 10).scale(1, 1.15, 1.05),
    hair: new SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.1, 1.08),
  }), []);

  const people = useMemo<Person[]>(() => {
    if (mode === 'off') return [];
    const out: Person[] = [];
    seats.forEach((seat, i) => {
      if (exclude.has(seat.id)) return;
      const state = seatStates[seat.id];
      const taken = state === 'sold' || state === 'held';
      // Full house fills everything; "sold" shows only seats that are really bought.
      if (mode === 'sold' && !taken) return;
      if (seat.type === 'wheelchair') return; // an empty bay reads better than a floating person
      const per = seat.type === 'couple' ? 2 : 1;
      const yaw = -seat.rotationY;
      const quat = new Quaternion().setFromEuler(new Euler(0, yaw, 0));
      for (let k = 0; k < per; k++) {
        const r = (n: number) => rand(i * 7.31 + k * 3.17 + n);
        const side = per === 2 ? (k === 0 ? -0.33 : 0.33) * seat.span * 0.5 : 0;
        const deep = seat.type === 'recliner' ? 0.22 : 0.1;
        const local = new Vector3(side + (r(1) - 0.5) * 0.05, 0, deep + (r(2) - 0.5) * 0.04).applyQuaternion(quat);
        out.push({
          pos: new Vector3(seat.position.x, seat.position.y, seat.position.z).add(local),
          quat,
          scale: 0.9 + r(3) * 0.22,
          recline: seat.type === 'recliner' ? 0.38 : 0.08 + r(4) * 0.08,
          phase: r(5) * Math.PI * 2,
          shirt: new Color(SHIRT[Math.floor(r(6) * SHIRT.length)]!),
          skin: new Color(SKIN[Math.floor(r(7) * SKIN.length)]!),
          hair: new Color(HAIR[Math.floor(r(8) * HAIR.length)]!),
          bald: r(9) < 0.08,
        });
      }
    });
    return out;
  }, [seats, seatStates, exclude, mode]);

  const scratch = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), tilt: new Quaternion(), p: new Vector3(), s: new Vector3(), off: new Vector3(), e: new Euler() }), []);

  useLayoutEffect(() => {
    const [t, h, hr] = [torsoRef.current, headRef.current, hairRef.current];
    if (!t || !h || !hr) return;
    people.forEach((p, i) => {
      t.setColorAt(i, p.shirt);
      h.setColorAt(i, p.skin);
      hr.setColorAt(i, p.hair);
    });
    for (const im of [t, h, hr]) { im.count = people.length; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }, [people]);

  useFrame(({ clock }) => {
    const [t, h, hr] = [torsoRef.current, headRef.current, hairRef.current];
    if (!t || !h || !hr || !people.length) return;
    const time = clock.elapsedTime;
    const { m, q, tilt, p, s, off, e } = scratch;
    people.forEach((pp, i) => {
      const breathe = Math.sin(time * 1.3 + pp.phase) * 0.006;
      // Lean back into the chair; recliners lean far back.
      tilt.setFromEuler(e.set(-pp.recline, 0, 0));
      q.copy(pp.quat).multiply(tilt);
      // Torso: centre a little above the cushion.
      off.set(0, (0.66 + breathe) * pp.scale, 0).applyQuaternion(q);
      p.copy(pp.pos).add(off);
      t.setMatrixAt(i, m.compose(p, q, s.set(pp.scale, pp.scale, pp.scale)));
      // Head: on top of the torso, with a slow, small turn and nod of its own.
      const turn = Math.sin(time * 0.31 + pp.phase * 1.7) * 0.18;
      const nod = Math.sin(time * 0.23 + pp.phase) * 0.05;
      off.set(0, (1.05 + breathe) * pp.scale, 0).applyQuaternion(q);
      p.copy(pp.pos).add(off);
      tilt.setFromEuler(e.set(nod + pp.recline * 0.6, turn, 0));
      const hq = q.clone().multiply(tilt);
      h.setMatrixAt(i, m.compose(p, hq, s.set(pp.scale, pp.scale, pp.scale)));
      hr.setMatrixAt(i, m.compose(p, hq, pp.bald ? s.set(0, 0, 0) : s.set(pp.scale, pp.scale, pp.scale)));
    });
    t.instanceMatrix.needsUpdate = true;
    h.instanceMatrix.needsUpdate = true;
    hr.instanceMatrix.needsUpdate = true;
  });

  const cap = Math.max(1, seats.length * 2);
  return (
    <group>
      <instancedMesh ref={torsoRef} args={[geo.torso, undefined, cap]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[geo.head, undefined, cap]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={hairRef} args={[geo.hair, undefined, cap]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>
    </group>
  );
}
