import { useFrame } from '@react-three/fiber';
import { type MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, CanvasTexture, Color, CylinderGeometry, DoubleSide, RepeatWrapping, SRGBColorSpace, type MeshBasicMaterial, type Texture } from 'three';
import type { PlacedScreen } from '@cinekart/seat-geometry';

let haloTex: CanvasTexture | null = null;
function haloTexture(): CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  haloTex = new CanvasTexture(c);
  haloTex.colorSpace = SRGBColorSpace;
  return haloTex;
}

/**
 * The screen: a curved picture inside a thin black bezel, with a halo behind it and a pool of light
 * on the floor in front, both tinted by whatever is playing.
 */
export function Screen({ screen, texture, ambilight }: { screen: PlacedScreen; texture: Texture; ambilight: MutableRefObject<{ color: Color; level: number }> }) {
  const radius = screen.curveRadiusM;
  const halo = useRef<MeshBasicMaterial>(null);
  const pool = useRef<MeshBasicMaterial>(null);

  const geometry = useMemo(() => {
    if (!radius) return null;
    // Cylinder centred on the audience side so the surface bows toward the viewer at the edges.
    const angle = screen.widthM / radius;
    return new CylinderGeometry(radius, radius, screen.heightM, 64, 1, true, Math.PI - angle / 2, angle);
  }, [radius, screen.widthM, screen.heightM]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  // On the cylinder, u runs right-to-left as seen from inside, so mirror the texture horizontally.
  useEffect(() => {
    if (!radius) return;
    texture.wrapS = RepeatWrapping;
    texture.repeat.x = -1;
    texture.offset.x = 1;
    texture.needsUpdate = true;
    return () => { texture.repeat.x = 1; texture.offset.x = 0; };
  }, [radius, texture]);

  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 3);
    const { color, level } = ambilight.current;
    for (const m of [halo.current, pool.current]) {
      if (!m) continue;
      m.color.lerp(color, k);
      m.opacity += ((m === halo.current ? 0.22 : 0.3) * (0.3 + level) - m.opacity) * k;
    }
  });

  const { center } = screen;
  const w = screen.widthM;
  const h = screen.heightM;
  return (
    <group>
      {geometry ? (
        <mesh geometry={geometry} position={[0, center.y, radius ?? 0]}>
          <meshBasicMaterial map={texture} toneMapped={false} side={DoubleSide} />
        </mesh>
      ) : (
        <mesh position={[0, center.y, 0]}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      )}
      {/* Bezel */}
      <mesh position={[0, center.y, -0.14]}>
        <planeGeometry args={[w + 0.7, h + 0.5]} />
        <meshBasicMaterial color="#020203" />
      </mesh>
      {/* Halo on the wall behind the picture */}
      <mesh position={[0, center.y, -0.1]} renderOrder={1}>
        <planeGeometry args={[w * 1.7, h * 2.6]} />
        <meshBasicMaterial ref={halo} map={haloTexture()} transparent opacity={0.15} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Pool of light on the stage floor */}
      <mesh position={[0, 0.02, 2.2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[w * 1.3, 5]} />
        <meshBasicMaterial ref={pool} map={haloTexture()} transparent opacity={0.2} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
