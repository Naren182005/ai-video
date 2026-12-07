import { Component, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { AdditiveBlending, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute, Matrix4, RepeatWrapping, SRGBColorSpace, ShaderMaterial, type InstancedMesh, type MeshBasicMaterial } from 'three';
import { MeshReflectorMaterial, Sparkles } from '@react-three/drei';
import type { Hall } from '@cinekart/seat-geometry';
import { useFrame } from '@react-three/fiber';

/** Optional models must never take the whole canvas down if a file is missing. */
export class ModelBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn('3D model failed to load, using a simple stand-in:', error); }
  render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}

/** Ceiling height: tall enough to stand at the back above the top row and still see the whole room. */
export function hallHeight(hall: Hall): number {
  const topY = hall.rowFloors[hall.rowFloors.length - 1]?.y ?? 0;
  return Math.max(hall.bounds.max.y, topY + 4.8, 7);
}

const C = {
  wall: '#0d0e12',
  panel: '#17181f',
  slat: '#1c1a1c',
  floor: '#23252e',
  riser: '#1b1d25',
  ceiling: '#0a0b0e',
  led: '#ffb25c',
} as const;

/* ---------- procedural textures (client only) ---------- */
function carpetTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a2c36';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 2;
  for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5); }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function pleatTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 8;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 128, 0);
  for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, i % 2 ? '#2a0a12' : '#5a1522');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 8);
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}
function washTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,178,92,0.55)');
  grad.addColorStop(0.35, 'rgba(255,178,92,0.12)');
  grad.addColorStop(1, 'rgba(255,178,92,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Many identical boxes in one draw call. Each item is [x, y, z, sx, sy, sz]. */
function Boxes({ items, color, emissive }: { items: [number, number, number, number, number, number][]; color: string; emissive?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    const m = new Matrix4();
    items.forEach(([x, y, z, sx, sy, sz], i) => im.setMatrixAt(i, m.makeScale(sx, sy, sz).setPosition(x, y, z)));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false} raycast={() => null}>
      <boxGeometry args={[1, 1, 1]} />
      {emissive ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={0.85} />}
    </instancedMesh>
  );
}

/**
 * A dark, premium auditorium: acoustic wall panels with a warm wash, LED-lit steps, pleated curtains, a projector
 * beam, and (from a seat) a ceiling of downlights. `cutaway` removes the back wall and ceiling for the overview.
 */
export function HallShell({ hall, cutaway = false, dim = false, reflections = false }: { hall: Hall; cutaway?: boolean; dim?: boolean; reflections?: boolean }) {
  const { min, max } = hall.bounds;
  const width = max.x - min.x;
  const depth = max.z;
  const cx = (min.x + max.x) / 2;
  const wallH = hallHeight(hall);
  const sw = hall.screen.widthM;

  const tex = useMemo(() => ({ carpet: carpetTexture(), pleat: pleatTexture(), wash: washTexture() }), []);
  const rowTextures = useMemo(
    () =>
      hall.rowFloors.map((row) => {
        const t = tex.carpet.clone();
        t.repeat.set(width / 1.6, (depth - row.zFront) / 1.6);
        t.needsUpdate = true;
        return t;
      }),
    [hall, tex, width, depth],
  );
  const frontFloor = useMemo(() => { const t = tex.carpet.clone(); t.repeat.set(width / 1.6, depth / 1.6); t.needsUpdate = true; return t; }, [tex, width, depth]);

  // Wall segments: in the cutaway they step down with the seating rake, so you can see over them.
  const segs = useMemo(() => {
    if (!cutaway) return [{ z0: 0, z1: depth, h: wallH }];
    return hall.rowFloors.map((r, i) => ({ z0: i === 0 ? 0 : r.zFront, z1: hall.rowFloors[i + 1]?.zFront ?? depth, h: Math.max(r.y + 3.4, 4) }));
  }, [cutaway, hall, depth, wallH]);
  const slats = useMemo(() => {
    const out: [number, number, number, number, number, number][] = [];
    for (const side of [0, 1]) {
      const x = side ? max.x - 0.2 : min.x + 0.2;
      for (const sg of segs) for (let z = sg.z0 + 0.3; z < sg.z1 - 0.1; z += 0.34) out.push([x, sg.h * 0.5, z, 0.07, sg.h * 0.7, 0.12]);
    }
    return out;
  }, [min.x, max.x, segs]);
  const stepLeds = useMemo(() => hall.rowFloors.filter((r) => r.y > 0).map((r) => [cx, r.y + 0.02, r.zFront + 0.03, width - 0.5, 0.025, 0.04] as [number, number, number, number, number, number]), [hall, cx, width]);
  const endLeds = useMemo(
    () => hall.rowFloors.flatMap((r) => [min.x + 0.32, max.x - 0.32].map((x) => [x, r.y + 0.05, r.zFront + 0.18, 0.07, 0.05, 0.07] as [number, number, number, number, number, number])),
    [hall, min.x, max.x],
  );
  const downlights = useMemo(() => {
    const out: [number, number, number, number, number, number][] = [];
    for (let z = 2; z < depth - 1; z += 3) for (let x = min.x + 1.6; x < max.x - 1; x += 2.8) out.push([x, wallH - 0.012, z, 0.24, 0.02, 0.24]);
    return out;
  }, [min.x, max.x, depth, wallH]);
  const coves = useMemo(() => {
    const out: [number, number, number, number, number, number][] = [];
    for (const x of [min.x + 0.12, max.x - 0.12]) {
      for (const sg of segs) out.push([x, sg.h - 0.06, (sg.z0 + sg.z1) / 2, 0.04, 0.04, sg.z1 - sg.z0]);
      out.push([x, 0.3, depth / 2, 0.04, 0.04, depth - 0.4]);
    }
    return out;
  }, [min.x, max.x, segs, depth]);

  // Back wall: acoustic slats across it, leaving room for the two entrance doors in the corners.
  const backSlats = useMemo(() => {
    const out: [number, number, number, number, number, number][] = [];
    for (let x = min.x + 2.4; x < max.x - 2.3; x += 0.34) out.push([x, wallH * 0.5, depth - 0.16, 0.12, wallH * 0.72, 0.07]);
    return out;
  }, [min.x, max.x, wallH, depth]);
  // Ceiling: warm light strips running front to back between the downlights.
  const ceilingStrips = useMemo(() => {
    const out: [number, number, number, number, number, number][] = [];
    for (let x = min.x + 3; x < max.x - 2.9; x += 2.8) out.push([x, wallH - 0.02, depth / 2, 0.06, 0.02, depth - 2.4]);
    return out;
  }, [min.x, max.x, wallH, depth]);
  const backTop = hall.rowFloors[hall.rowFloors.length - 1]?.y ?? 0;

  // Projector beam: a square frustum from the booth to the screen.
  const beam = useMemo(() => {
    const len = depth - 0.6;
    const g = new CylinderGeometry(Math.max(sw, 1) * 0.5 * Math.SQRT2 * 0.98, 0.12, len, 4, 1, true);
    g.rotateY(Math.PI / 4);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, len / 2 + 0.3);
    return g;
  }, [depth, sw]);
  const beamMat = useRef<MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    if (!beamMat.current) return;
    const to = dim ? 0.035 : 0;
    beamMat.current.opacity += (to - beamMat.current.opacity) * (1 - Math.exp(-dt * 2));
  });
  const beamTilt = -Math.atan2(wallH - 0.7 - hall.screen.center.y, depth);

  return (
    <group>
      {/* Front stage floor */}
      <mesh position={[cx, -0.05, depth / 2]}>
        <boxGeometry args={[width, 0.1, depth]} />
        <meshStandardMaterial map={frontFloor} roughness={1} />
      </mesh>

      {/* Glossy stage floor between the screen and the first row: the picture and its glow reflect in it. */}
      {reflections && (hall.rowFloors[0]?.zFront ?? 0) > 1.5 && (
        <mesh position={[cx, 0.004, (hall.rowFloors[0]!.zFront - 0.3) / 2 + 0.15]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width - 0.5, hall.rowFloors[0]!.zFront - 0.3]} />
          <MeshReflectorMaterial resolution={512} blur={[260, 80]} mixBlur={1} mixStrength={3.2} mirror={0.6} roughness={0.85} depthScale={1} minDepthThreshold={0.4} maxDepthThreshold={1.4} color="#14151c" metalness={0.5} />
        </mesh>
      )}

      {/* One riser per row; each platform extends from the row's front edge to the back wall. */}
      {hall.rowFloors.map((row, i) =>
        row.y > 0 ? (
          <mesh key={row.label} position={[cx, row.y / 2, (row.zFront + depth) / 2]}>
            <boxGeometry args={[width, row.y, depth - row.zFront]} />
            <meshStandardMaterial map={rowTextures[i]} color={i % 2 ? '#ffffff' : '#e8e8ee'} roughness={1} />
          </mesh>
        ) : null,
      )}
      <Boxes items={stepLeds} color={C.led} emissive />
      <Boxes items={endLeds} color="#ffd9a0" emissive />

      {/* Side walls: dark plaster in steps, acoustic slats over a faint warm wash, LED coves along the tops. */}
      {[min.x, max.x].map((x, side) =>
        segs.map((sg) => (
          <group key={`${side}-${sg.z0}`}>
            <mesh position={[x, sg.h / 2, (sg.z0 + sg.z1) / 2]}>
              <boxGeometry args={[0.2, sg.h, sg.z1 - sg.z0]} />
              <meshStandardMaterial color={C.wall} roughness={0.95} />
            </mesh>
            <mesh position={[x + (side ? -0.11 : 0.11), sg.h * 0.5, (sg.z0 + sg.z1) / 2]} rotation={[0, side ? -Math.PI / 2 : Math.PI / 2, 0]} renderOrder={1}>
              <planeGeometry args={[sg.z1 - sg.z0, sg.h * 0.92]} />
              <meshBasicMaterial map={tex.wash} transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false} opacity={dim ? 0.34 : 0.2} side={DoubleSide} />
            </mesh>
          </group>
        )),
      )}
      <Boxes items={slats} color={C.slat} />
      <Boxes items={coves} color={C.led} emissive />

      {/* Wall behind the screen, flanked by pleated velvet curtains. */}
      <mesh position={[cx, wallH / 2, -0.3]}>
        <boxGeometry args={[width, wallH, 0.2]} />
        <meshStandardMaterial color="#08090c" roughness={0.95} />
      </mesh>
      {[-1, 1].map((side) => {
        const half = (width - sw) / 2 - 0.4;
        const t = tex.pleat.clone();
        t.repeat.set(Math.max(2, half * 3), 1);
        t.needsUpdate = true;
        return (
          <mesh key={side} position={[cx + side * (sw / 2 + 0.4 + half / 2), wallH / 2, -0.2]}>
            <boxGeometry args={[Math.max(half, 0.5), wallH, 0.26]} />
            <meshStandardMaterial map={t} roughness={0.9} />
          </mesh>
        );
      })}
      {/* Valance across the top of the screen wall */}
      <mesh position={[cx, wallH - 0.35, -0.1]}>
        <boxGeometry args={[width, 0.7, 0.3]} />
        <meshStandardMaterial color="#12060a" roughness={0.9} />
      </mesh>

      {/* Exit signs over the side doors near the back */}
      {[min.x + 0.12, max.x - 0.12].map((x, side) => (
        <mesh key={x} position={[x + (side ? -0.03 : 0.03), 2.9, depth - 1.4]} rotation={[0, side ? -Math.PI / 2 : Math.PI / 2, 0]}>
          <boxGeometry args={[0.5, 0.2, 0.04]} />
          <meshBasicMaterial color="#2ee59d" toneMapped={false} />
        </mesh>
      ))}

      {/* Projector beam, tilted down from the booth to the screen centre */}
      <group position={[cx, wallH - 0.7, depth - 0.3]} rotation={[beamTilt, 0, 0]}>
        <mesh geometry={beam} rotation={[0, Math.PI, 0]} renderOrder={2}>
          <meshBasicMaterial ref={beamMat} color="#cfd8ff" transparent opacity={0.02} blending={AdditiveBlending} depthWrite={false} side={DoubleSide} toneMapped={false} fog={false} />
        </mesh>
      </group>

      {!cutaway && (
        <>
          <mesh position={[cx, wallH / 2, depth]}>
            <boxGeometry args={[width, wallH, 0.2]} />
            <meshStandardMaterial color={C.wall} roughness={0.95} />
          </mesh>
          {/* Projection booth window: dark glass with the lamp glowing behind it */}
          <mesh position={[cx, wallH - 0.9, depth - 0.13]}>
            <boxGeometry args={[2.6, 0.9, 0.04]} />
            <meshStandardMaterial color="#0c0f16" roughness={0.15} metalness={0.6} />
          </mesh>
          <mesh position={[cx, wallH - 0.9, depth - 0.15]}>
            <boxGeometry args={[0.5, 0.3, 0.02]} />
            <meshBasicMaterial color="#e6ecff" toneMapped={false} />
          </mesh>
          <Boxes items={backSlats} color={C.slat} />
          {/* Entrance doors in the back corners, each with a lit threshold and an exit sign */}
          {[min.x + 1.2, max.x - 1.2].map((x) => (
            <group key={x} position={[x, backTop, depth - 0.12]}>
              <mesh position={[0, 1.1, 0]}>
                <boxGeometry args={[1.5, 2.2, 0.06]} />
                <meshStandardMaterial color="#1a1310" roughness={0.6} />
              </mesh>
              <mesh position={[0, 1.1, -0.02]}>
                <boxGeometry args={[1.62, 2.32, 0.03]} />
                <meshBasicMaterial color={C.led} toneMapped={false} transparent opacity={0.55} />
              </mesh>
              <mesh position={[0.55, 1.05, -0.05]}>
                <boxGeometry args={[0.05, 0.3, 0.04]} />
                <meshStandardMaterial color="#c9a56a" metalness={0.8} roughness={0.3} />
              </mesh>
              <mesh position={[0, 2.62, -0.02]}>
                <boxGeometry args={[0.6, 0.22, 0.04]} />
                <meshBasicMaterial color="#2ee59d" toneMapped={false} />
              </mesh>
            </group>
          ))}
          <mesh position={[cx, wallH + 0.1, depth / 2]}>
            <boxGeometry args={[width, 0.2, depth]} />
            <meshStandardMaterial color={C.ceiling} roughness={1} />
          </mesh>
          <Boxes items={downlights} color="#ffe3b8" emissive />
          <Boxes items={ceilingStrips} color="#ffcf9a" emissive />
          <StarCeiling minX={min.x + 0.4} maxX={max.x - 0.4} depth={depth} y={wallH - 0.005} />
        </>
      )}

      {/* Dust drifting through the projector light, only once the house lights are down. */}
      {dim && <Sparkles count={70} scale={[Math.max(sw, 2) * 0.9, wallH * 0.55, depth * 0.85]} position={[cx, hall.screen.center.y + 0.6, depth * 0.5]} size={2.2} speed={0.18} opacity={0.45} color="#dfe6ff" noise={0.6} />}
    </group>
  );
}


/* ------------------------------------------------------------------ */

/** A fiber-optic star ceiling: a few hundred points that twinkle out of phase. Seen from the seats with the lights down. */
function StarCeiling({ minX, maxX, depth, y }: { minX: number; maxX: number; depth: number; y: number }) {
  const geo = useMemo(() => {
    const n = Math.round((maxX - minX) * depth * 1.6);
    const pos: number[] = [];
    const seed: number[] = [];
    let r = 7;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { pos.push(minX + rnd() * (maxX - minX), y, 0.6 + rnd() * (depth - 1.2)); seed.push(rnd()); }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new Float32BufferAttribute(seed, 1));
    return g;
  }, [minX, maxX, depth, y]);
  const mat = useMemo(() => new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `attribute float seed; uniform float time; varying float vGlow;
      void main() {
        vGlow = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * (0.6 + seed * 1.8) + seed * 40.0), 3.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (1.5 + seed * 2.5) * (12.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * vGlow * (1.0 - d * 2.0), 1.0);
      }`,
  }), []);
  useFrame(({ clock }) => { mat.uniforms.time!.value = clock.elapsedTime; });
  return <points geometry={geo} material={mat} renderOrder={3} />;
}
