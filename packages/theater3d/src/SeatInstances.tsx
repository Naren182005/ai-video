import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Matrix4, Euler, Quaternion, Vector3, type InstancedMesh } from 'three';
import type { Hall, PlacedSeat } from '@cinekart/seat-geometry';
import { seatColor } from './colors';
import { getSeatGeometry, SEAT_SCALE } from './seatGeometry3d';
import type { SeatInteraction, SeatVisualState } from './types';

export interface SeatInstancesProps extends SeatInteraction {
  hall: Hall;
  /** The seats this instance set draws (a subset of hall.seats). */
  seats: PlacedSeat[];
  /** Seats not listed are 'available'. */
  seatStates: Readonly<Record<string, SeatVisualState>>;
  selected: ReadonlySet<string>;
  heatmap: boolean;
  hoveredId: string | null;
  /** Pointer picking is off while the camera sits inside a seat. */
  interactive: boolean;
}

/** Every seat of the hall in one InstancedMesh: a single draw call for 500+ seats. */
export function SeatInstances({
  hall,
  seats,
  seatStates,
  selected,
  heatmap,
  hoveredId,
  interactive,
  onSeatHover,
  onSeatClick,
}: SeatInstancesProps) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => getSeatGeometry(), []);

  // Transforms only change when the layout does.
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const matrix = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const scale = new Vector3();
    seats.forEach((seat, i) => {
      const s = SEAT_SCALE[seat.type];
      pos.set(seat.position.x, seat.position.y, seat.position.z);
      // seat-geometry's rotationY is measured the other way round from three's Y rotation
      // (it assumes a seat facing the screen), so negate it for our -Z-facing model.
      quat.setFromEuler(new Euler(0, -seat.rotationY, 0));
      scale.set(seat.span, s.h, s.d);
      m.setMatrixAt(i, matrix.compose(pos, quat, scale));
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [seats]);

  // Colours change with availability, selection, hover and the heatmap toggle.
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    seats.forEach((seat, i) => {
      m.setColorAt(
        i,
        seatColor({
          type: seat.type,
          state: seatStates[seat.id] ?? 'available',
          selected: selected.has(seat.id),
          hovered: hoveredId === seat.id,
          heatScore: heatmap ? seat.score : null,
        }),
      );
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [seats, seatStates, selected, heatmap, hoveredId]);

  const seatAt = (e: ThreeEvent<PointerEvent | MouseEvent>): PlacedSeat | null =>
    e.instanceId === undefined ? null : (seats[e.instanceId] ?? null);

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, seats.length]}
      frustumCulled={false}
      castShadow={false}
      onPointerMove={
        interactive
          ? (e) => {
              e.stopPropagation();
              onSeatHover?.(seatAt(e));
            }
          : undefined
      }
      onPointerOut={interactive ? () => onSeatHover?.(null) : undefined}
      onClick={
        interactive
          ? (e) => {
              e.stopPropagation();
              const seat = seatAt(e);
              if (seat) onSeatClick?.(seat);
            }
          : undefined
      }
    >
      <meshStandardMaterial roughness={0.7} metalness={0.05} />
    </instancedMesh>
  );
}

