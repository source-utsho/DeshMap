// Small geometry helpers for the map route. Isomorphic.

import type { BBox } from './config';

/** The bounding box of any GeoJSON geometry's coordinates (a pin, a road), or null when it has none. */
export function geometryBBox(geometry: { coordinates?: unknown; geometries?: { coordinates?: unknown }[] } | null | undefined): BBox | null {
  if (!geometry) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  const visit = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      w = Math.min(w, c[0]);
      e = Math.max(e, c[0]);
      s = Math.min(s, c[1]);
      n = Math.max(n, c[1]);
      return;
    }
    for (const inner of c) visit(inner);
  };
  visit(geometry.coordinates);
  for (const g of geometry.geometries ?? []) visit(g.coordinates);
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

/** Several boxes as one. */
export function unionBBox(boxes: (BBox | null)[]): BBox | null {
  const present = boxes.filter((b): b is BBox => b !== null);
  if (present.length === 0) return null;
  return [Math.min(...present.map((b) => b[0])), Math.min(...present.map((b) => b[1])), Math.max(...present.map((b) => b[2])), Math.max(...present.map((b) => b[3]))];
}
