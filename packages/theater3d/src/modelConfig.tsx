import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import type { SeatType } from '@cinekart/seat-geometry';
import { Box3, Group, Vector3, type Object3D } from 'three';

export type ModelKey = 'couple' | 'premium' | 'recliner' | 'wheelchair' | 'exitSign' | 'sconce' | 'speaker';

/**
 * heightM: real-world height the model is scaled to. yaw: radians to turn it so its FRONT faces -Z (the screen).
 * The Sketchfab files come in arbitrary units and orientations, so both are normalised here.
 */
export const MODEL_CONFIG: Record<ModelKey, { file: string; heightM: number; yaw: number }> = {
  couple: { file: 'seats/couple', heightM: 0.95, yaw: Math.PI },
  premium: { file: 'seats/premium', heightM: 1.05, yaw: Math.PI },
  recliner: { file: 'seats/recliner', heightM: 1.1, yaw: Math.PI },
  wheelchair: { file: 'seats/wheelchair', heightM: 0.95, yaw: Math.PI },
  exitSign: { file: 'props/exit-sign', heightM: 0.25, yaw: 0 },
  sconce: { file: 'props/wall-sconce', heightM: 0.3, yaw: 0 },
  speaker: { file: 'props/speaker', heightM: 0.9, yaw: 0 },
};

/** Which model draws each seat type. Types without one (standard, companion) use the built-in simple seat. */
export const SEAT_MODEL: Partial<Record<SeatType, ModelKey>> = { couple: 'couple', premium: 'premium', recliner: 'recliner', wheelchair: 'wheelchair' };

export const MODEL_BASE = '/models';
/** Width of one seat cell in metres (the editor's default grid unit). */
export const CELL_M = 0.56;
export const modelUrl = (key: ModelKey): string => `${MODEL_BASE}/${MODEL_CONFIG[key].file}.glb`;

export interface NormalizedModel {
  /** Scene wrapped so that: origin = bottom centre, scaled to heightM, front toward -Z. */
  root: Group;
  size: Vector3;
}

/** Loads a model and returns it scaled, centred on the floor and turned to face the screen. Cloned per call. */
export function useNormalizedModel(key: ModelKey): NormalizedModel {
  const cfg = MODEL_CONFIG[key];
  const { scene } = useGLTF(modelUrl(key));
  return useMemo(() => normalize(scene, cfg.heightM, cfg.yaw), [scene, cfg.heightM, cfg.yaw]);
}

export function normalize(scene: Object3D, heightM: number, yaw: number): NormalizedModel {
  const inner = scene.clone(true);
  const rotated = new Group();
  rotated.rotation.y = yaw;
  rotated.add(inner);
  rotated.updateMatrixWorld(true);
  const box = new Box3().setFromObject(rotated);
  const size = box.getSize(new Vector3());
  const s = heightM / Math.max(size.y, 1e-6);
  const c = box.getCenter(new Vector3());
  inner.position.set(-c.x, -box.min.y, -c.z); // rotate/scale about the model's own centre
  const wrapper = new Group();
  wrapper.add(rotated);
  wrapper.scale.setScalar(s);
  wrapper.updateMatrixWorld(true);
  return { root: wrapper, size: size.multiplyScalar(s) };
}

export const preloadModels = (keys: ModelKey[]): void => keys.forEach((k) => useGLTF.preload(modelUrl(k)));
