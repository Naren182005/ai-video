import { Environment, Html, OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';
import { MODEL_CONFIG, useNormalizedModel, type ModelKey } from './modelConfig';

const KEYS = Object.keys(MODEL_CONFIG) as ModelKey[];

function Item({ k, x }: { k: ModelKey; x: number }) {
  const { root, size } = useNormalizedModel(k);
  return (
    <group position={[x, 0, 0]}>
      <primitive object={root} />
      <Html position={[0, -0.15, 0.9]} center style={{ pointerEvents: 'none', whiteSpace: 'nowrap', font: '11px system-ui', color: '#333' }}>
        {k}<br />{size.x.toFixed(2)} x {size.y.toFixed(2)} x {size.z.toFixed(2)} m
      </Html>
    </group>
  );
}

/** Dev tool: every model normalised side by side, with a grid and an arrow pointing toward the screen (-Z). */
export function ModelPreview() {
  return (
    <Canvas camera={{ position: [0, 3.2, 7], fov: 45 }} style={{ background: '#f4efe8' }}>
      <ambientLight intensity={0.8} />
      <directionalLight position={[4, 6, 4]} intensity={1.6} />
      <Suspense fallback={null}>
        <Environment preset="apartment" />
        {KEYS.map((k, i) => <Item key={k} k={k} x={(i - (KEYS.length - 1) / 2) * 1.5} />)}
      </Suspense>
      <gridHelper args={[20, 40, '#999', '#ccc']} />
      <mesh position={[0, 0.01, -2.2]} rotation={[-Math.PI / 2, 0, 0]}><coneGeometry args={[0.25, 0.6, 3]} /><meshBasicMaterial color="#e11d48" /></mesh>
      <Html position={[0, 0.2, -2.8]} center style={{ font: '12px system-ui', color: '#e11d48' }}>SCREEN (-Z)</Html>
      <OrbitControls target={[0, 0.5, 0]} />
    </Canvas>
  );
}
