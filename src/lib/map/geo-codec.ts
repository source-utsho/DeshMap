// The compact place outlines "near me" reads in the browser (docs/SPEC.md §1: the visitor's union
// or upazila is found on the device; the coordinates never go to the server). Written by
// scripts/build-nearme.ts into public/geo/, read by src/lib/map/nearme.ts. Isomorphic, no imports,
// so the build script can run it with tsx.
//
// Format (JSON): coordinates quantised to 1/10,000 of a degree (about 11 m) from a fixed origin;
// each ring is [x0, y0, dx1, dy1, …] — the first point, then the step to each next point (the
// closing point left out). Steps along a simplified border are small numbers, which JSON writes in
// a few characters and gzip packs well. A place is a flat list of rings: with the even-odd rule a
// point in a hole is in two rings (outside), a point in a second part in one (inside), so a
// multipolygon needs no more structure than that.

export const GEO_FORMAT = 1;
/** Units per degree. */
export const GEO_SCALE = 10_000;
/** South-west of Bangladesh, so every coordinate is a small positive number. */
export const GEO_ORIGIN: readonly [number, number] = [88, 20.5];

export interface GeoPlaceJson {
  id: string;
  /** Tier: "district", "upazila", "city_corporation", "union", "pourashava", "division". */
  t: string;
  /** Parent place id. */
  p: string | null;
  bn: string;
  en: string;
  /** [w, s, e, n] in degrees, 4 decimals; null when the place has no outline. */
  b: [number, number, number, number] | null;
  /** Rings, delta-encoded (absent in the place list for the picker). */
  g?: number[][];
}

export interface GeoFileJson {
  v: number;
  places: GeoPlaceJson[];
}

/** A decoded place: rings as absolute quantised coordinates [x0, y0, x1, y1, …]. */
export interface GeoPlace {
  id: string;
  tier: string;
  parentId: string | null;
  nameBn: string;
  nameEn: string;
  bbox: [number, number, number, number] | null;
  rings: Int32Array[];
}

export function quantise([lng, lat]: readonly [number, number]): [number, number] {
  return [Math.round((lng - GEO_ORIGIN[0]) * GEO_SCALE), Math.round((lat - GEO_ORIGIN[1]) * GEO_SCALE)];
}

/** One ring of [lng, lat] points (closed or not) → delta-encoded integers. Repeated points are dropped. */
export function encodeRing(points: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  let px = 0;
  let py = 0;
  let first: [number, number] | null = null;
  for (const point of points) {
    const [x, y] = quantise(point);
    if (first && out.length > 0 && x === px && y === py) continue;
    if (!first) {
      first = [x, y];
      out.push(x, y);
    } else {
      out.push(x - px, y - py);
    }
    px = x;
    py = y;
  }
  // The closing point repeats the first: left out.
  if (first && out.length >= 4 && px === first[0] && py === first[1]) out.splice(out.length - 2, 2);
  return out;
}

export function decodeRing(encoded: readonly number[]): Int32Array {
  const out = new Int32Array(encoded.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < encoded.length; i += 2) {
    x = i === 0 ? encoded[0] : x + encoded[i];
    y = i === 0 ? encoded[1] : y + encoded[i + 1];
    out[i] = x;
    out[i + 1] = y;
  }
  return out;
}

/** Rings of a GeoJSON Polygon or MultiPolygon, as a flat list (see the note at the top). */
export function ringsOf(geometry: { type: string; coordinates: unknown }): number[][][] {
  if (geometry.type === 'Polygon') return geometry.coordinates as number[][][];
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).flat();
  return [];
}

export function decodePlace(json: GeoPlaceJson): GeoPlace {
  return { id: json.id, tier: json.t, parentId: json.p, nameBn: json.bn, nameEn: json.en, bbox: json.b, rings: (json.g ?? []).map(decodeRing) };
}

/** Even-odd ray casting over every ring, in quantised integers: exact, no rounding at the edges. */
export function containsQuantised(place: GeoPlace, x: number, y: number): boolean {
  let inside = false;
  for (const ring of place.rings) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[2 * i];
      const yi = ring[2 * i + 1];
      const xj = ring[2 * j];
      const yj = ring[2 * j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function contains(place: GeoPlace, point: readonly [number, number]): boolean {
  const [lng, lat] = point;
  if (place.bbox) {
    const [w, s, e, n] = place.bbox;
    if (lng < w || lng > e || lat < s || lat > n) return false;
  }
  const [x, y] = quantise(point);
  return containsQuantised(place, x, y);
}

const METRES_PER_DEGREE = 111_320;

/** Metres from the point to the place's nearest edge (0 when inside). */
export function distanceTo(place: GeoPlace, point: readonly [number, number]): number {
  if (contains(place, point)) return 0;
  const [px, py] = quantise(point);
  // A degree of longitude is shorter than one of latitude by cos(latitude).
  const kx = Math.cos((point[1] * Math.PI) / 180);
  let best = Infinity;
  for (const ring of place.rings) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = ring[2 * j] * kx;
      const ay = ring[2 * j + 1];
      const bx = ring[2 * i] * kx;
      const by = ring[2 * i + 1];
      const qx = px * kx;
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((qx - ax) * dx + (py - ay) * dy) / len));
      const ex = ax + t * dx - qx;
      const ey = ay + t * dy - py;
      best = Math.min(best, ex * ex + ey * ey);
    }
  }
  return (Math.sqrt(best) / GEO_SCALE) * METRES_PER_DEGREE;
}
