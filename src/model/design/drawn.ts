import type { DesignPart } from './types';
import type { Part, Vec3 } from '../schema';

// The Workshop draws every board and batten FROM ITS ORDER LINE: its cut size (length × width × thickness, what the shop
// cuts / the cut list and sheet plans use) laid along the part's axes by `orient`. So the 3D cannot show a different
// size than the order list (Mark, 22 Dec). The house keeps a copy of the size in `geometry` (synced from the same cut).

/** Which cut dimension lies along x, y, z: indexes into `cut` (0 = length, 1 = width, 2 = thickness). */
export type Orient = [number, number, number];

/** The orientation of a box of this size, and its cut (largest first). */
export function cutOf(size: Vec3, round: (v: number) => number): { cut: [number, number, number]; orient: Orient } {
  const order = [0, 1, 2].sort((a, b) => size[b] - size[a] || a - b); // axes, largest first (stable)
  const orient = [0, 0, 0] as Orient;
  order.forEach((axis, k) => (orient[axis] = k));
  return { cut: order.map((axis) => round(size[axis])) as [number, number, number], orient };
}

/** The size the Workshop draws: from the order line (cut + orient) when the part has one, else its own geometry. */
export function drawnSize(p: DesignPart): Vec3 | null {
  if (p.cut && p.orient) return p.orient.map((k) => p.cut![k]) as Vec3;
  return p.geometry?.type === 'box' ? p.geometry.size : null;
}

/** The geometry the Workshop draws (boards + battens from their order line). */
export function drawnGeometry(p: DesignPart): NonNullable<Part['geometry']> {
  const g = p.geometry!; // callers check the part has one
  if (g.type === 'box' && p.cut && p.orient) return { ...g, size: drawnSize(p)! };
  return g;
}
