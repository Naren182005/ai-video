import { Environment, Lightformer } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { type MutableRefObject, useMemo, useRef } from 'react';
import { Color, Object3D, type AmbientLight, type DirectionalLight, type HemisphereLight, type PointLight, type SpotLight } from 'three';
import type { Hall } from '@cinekart/seat-geometry';

/**
 * Cool, low house lights that fade almost out when you sit down (as before a film), with a spotlight
 * from the screen that takes on the colour of the picture and washes the rows in front of you.
 */
export function HouseLights({ hall, dim, ambilight }: { hall: Hall; dim: boolean; ambilight: MutableRefObject<{ color: Color; level: number }> }) {
  const amb = useRef<AmbientLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const key = useRef<DirectionalLight>(null);
  const spill = useRef<SpotLight>(null);
  const glow = useRef<PointLight>(null);
  const depth = hall.bounds.max.z;
  const target = useMemo(() => new Object3D(), []);
  const tint = useMemo(() => new Color(), []);

  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 2.4);
    const ease = (cur: number, to: number) => cur + (to - cur) * k;
    if (amb.current) amb.current.intensity = ease(amb.current.intensity, dim ? 0.09 : 1.0);
    if (hemi.current) hemi.current.intensity = ease(hemi.current.intensity, dim ? 0.07 : 0.95);
    if (key.current) key.current.intensity = ease(key.current.intensity, dim ? 0.0 : 1.5);
    const { color, level } = ambilight.current;
    tint.copy(color);
    if (spill.current) {
      spill.current.color.lerp(tint, k);
      spill.current.intensity = ease(spill.current.intensity, (dim ? 220 : 60) * (0.35 + level));
    }
    if (glow.current) {
      glow.current.color.lerp(tint, k);
      glow.current.intensity = ease(glow.current.intensity, (dim ? 16 : 6) * (0.4 + level));
    }
  });

  return (
    <>
      <ambientLight ref={amb} color="#9db0e0" intensity={0.7} />
      <hemisphereLight ref={hemi} args={['#b7c4ff', '#201915', 0.7]} />
      <directionalLight ref={key} color="#dfe6ff" position={[-5, 16, depth * 0.6]} intensity={1.1} />
      <primitive object={target} position={[0, 0.5, depth * 0.75]} />
      <spotLight ref={spill} position={[0, hall.screen.center.y, 1.2]} target={target} angle={0.78} penumbra={1} distance={depth * 1.7} decay={1.4} intensity={60} color="#8fa4d8" />
      <pointLight ref={glow} position={[hall.screen.center.x, hall.screen.center.y, 2.2]} distance={14} decay={1.8} intensity={6} color="#8fa4d8" />
      <Environment resolution={64} environmentIntensity={dim ? 0.08 : 0.65}>
        <Lightformer form="rect" intensity={1.6} position={[0, 7, depth / 2]} rotation-x={Math.PI / 2} scale={[14, 10, 1]} color="#dfe6ff" />
        <Lightformer form="rect" intensity={0.9} position={[-8, 3, depth / 2]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} color="#ffcf9a" />
        <Lightformer form="rect" intensity={0.9} position={[8, 3, depth / 2]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} color="#ffcf9a" />
      </Environment>
    </>
  );
}
