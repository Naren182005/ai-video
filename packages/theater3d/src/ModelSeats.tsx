import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Euler, Matrix4, Mesh, Quaternion, Vector3, type InstancedMesh } from 'three';
import type { PlacedSeat, SeatType } from '@cinekart/seat-geometry';
import { seatColor } from './colors';
import { CELL_M, useNormalizedModel, type ModelKey } from './modelConfig';
import type { SeatInteraction, SeatVisualState } from './types';

export interface ModelSeatsProps extends SeatInteraction {
  modelKey: ModelKey;
  seatType: SeatType;
  /** Seats of this type only. */
  seats: PlacedSeat[];
  seatStates: Readonly<Record<string, SeatVisualState>>;
  selected: ReadonlySet<string>;
  heatmap: boolean;
  hoveredId: string | null;
  interactive: boolean;
}

/**
 * Draws every seat of one type from a real 3D model. A model can have several meshes (frame, cushions…),
 * so each mesh becomes one InstancedMesh and they all share the seats' transforms.
 */
export function ModelSeats({ modelKey, seatType, seats, seatStates, selected, heatmap, hoveredId, interactive, onSeatHover, onSeatClick }: ModelSeatsProps) {
  const { root, size } = useNormalizedModel(modelKey);
  const refs = useRef<(InstancedMesh | null)[]>([]);

  const parts = useMemo(() => {
    const out: { mesh: Mesh; matrix: Matrix4 }[] = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if ((o as Mesh).isMesh) out.push({ mesh: o as Mesh, matrix: o.matrixWorld.clone() });
    });
    return out;
  }, [root]);

  // Instance transforms change only with the seat list.
  useLayoutEffect(() => {
    const m = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const scale = new Vector3();
    const local = new Matrix4();
    seats.forEach((seat, i) => {
      // Fit the model into this seat's cell; never scale up.
      const fit = Math.min(1, (seat.span * CELL_M * 1.1) / size.x);
      pos.set(seat.position.x, seat.position.y, seat.position.z);
      quat.setFromEuler(new Euler(0, -seat.rotationY, 0));
      scale.setScalar(fit);
      m.compose(pos, quat, scale);
      parts.forEach((p, k) => {
        local.multiplyMatrices(m, p.matrix);
        const im = refs.current[k];
        if (im) im.setMatrixAt(i, local);
      });
    });
    refs.current.forEach((im) => {
      if (!im) return;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    });
  }, [seats, parts, size.x]);

  useEffect(() => {
    seats.forEach((seat, i) => {
      const c = seatColor({
        type: seatType,
        natural: seatType !== 'wheelchair',
        state: seatStates[seat.id] ?? 'available',
        selected: selected.has(seat.id),
        hovered: hoveredId === seat.id,
        heatScore: heatmap ? seat.score : null,
      });
      refs.current.forEach((im) => im?.setColorAt(i, c));
    });
    refs.current.forEach((im) => {
      if (im?.instanceColor) im.instanceColor.needsUpdate = true;
    });
  }, [seats, seatType, seatStates, selected, heatmap, hoveredId]);

  const seatOf = (e: ThreeEvent<PointerEvent | MouseEvent>): PlacedSeat | null => (e.instanceId === undefined ? null : (seats[e.instanceId] ?? null));

  return (
    <group>
      {parts.map((p, k) => (
        <instancedMesh
          key={`${modelKey}-${p.mesh.uuid}`}
          ref={(el) => { refs.current[k] = el; }}
          args={[p.mesh.geometry, p.mesh.material, seats.length]}
          frustumCulled={false}
          onPointerMove={interactive ? (e) => { e.stopPropagation(); onSeatHover?.(seatOf(e)); } : undefined}
          onPointerOut={interactive ? () => onSeatHover?.(null) : undefined}
          onClick={interactive ? (e) => { e.stopPropagation(); const s = seatOf(e); if (s) onSeatClick?.(s); } : undefined}
        />
      ))}
    </group>
  );
}
