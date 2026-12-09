// Which places the map shades at which zoom (docs/SPEC.md §1: "zoom decides the place tier shown:
// country → divisions/districts → upazilas → unions"), and the tile pyramid of DeshMap's own layers.
// Isomorphic: the tile server and the map in the browser decide the tier with the same function, so
// the legend always describes the places that are drawn.

import type { PlaceTier } from '../i18n/glossary';
import type { BBox } from './config';

/** What the map shades at a zoom: one tier of the place tree. */
export const ZOOM_TIERS = ['division', 'district', 'upazila', 'union'] as const;
export type ZoomTier = (typeof ZOOM_TIERS)[number];

/**
 * The places drawn for each zoom tier. A city corporation is beside the upazilas, and it stays on
 * the map at union zoom too: its wards are not in the place list, so it is the finest place there is.
 */
export const ZOOM_TIER_PLACES: Record<ZoomTier, readonly PlaceTier[]> = {
  division: ['division'],
  district: ['district'],
  upazila: ['upazila', 'city_corporation'],
  union: ['union', 'pourashava', 'city_corporation'],
};

/**
 * The tier for a zoom. Tiles are 512 px, so MapLibre draws zoom 6.7 with zoom-6 tiles: the tier is
 * decided on the whole zoom, the same way, so a tile never holds another tier than the legend says.
 * A phone sees the whole country at about 5.6 (divisions), a desktop at about 6.4 (districts); a
 * district chosen fills the map at about 8–9 (its upazilas), an upazila at about 9–10 (its unions on
 * a desktop). Unions start at 10, where one is about 70 px across and its chip has room.
 */
export function zoomTier(zoom: number): ZoomTier {
  const z = Math.floor(zoom);
  if (z <= 5) return 'division';
  if (z === 6) return 'district';
  if (z <= 9) return 'upazila';
  return 'union';
}

/**
 * How close the camera may frame a chosen place. An upazila is framed inside its own tier (below
 * zoom 10): most of its works are known only as "somewhere in this upazila" and count in none of
 * its unions, so at union zoom its own area was shaded "none" while the sheet said 74 works
 * (review round 2, 9 Dec 2026: a desktop framed Kapasia at 10.9, a phone at 8.9). Smaller places
 * fill the screen at about 12; closer than that they would be cropped.
 */
export function frameMaxZoom(tier: string | null | undefined): number {
  if (tier === 'upazila') return 9.99;
  return 12.5;
}

export function isZoomTier(value: unknown): value is ZoomTier {
  return typeof value === 'string' && (ZOOM_TIERS as readonly string[]).includes(value);
}

/** Place shading and count chips: from the country view; beyond zoom 12 the zoom-12 tiles are enlarged. */
export const PLACES_MIN_ZOOM = 5;
export const PLACES_MAX_ZOOM = 12;

/**
 * Pins (P1) and road lines (P2) from zoom 10: below that a tile holds thousands of them and the
 * shaded places with their counts say more (docs/DATA.md "Search and indexes": z8 = 24,000 rows).
 */
export const WORKS_MIN_ZOOM = 10;
export const WORKS_MAX_ZOOM = 14;

/**
 * Which outline to cut a tile from: pre-simplified for low zooms (docs/DATA.md "Places as built":
 * `geom_z6` about 440 m, `geom_z9` about 55 m), the full outline from zoom 11.
 */
export function outlineColumn(z: number): 'geom_z6' | 'geom_z9' | 'geom' {
  // Zoom 7 too: 440 m is a pixel and a half there, and the tile is half the size (26 KB, not 46).
  if (z <= 7) return 'geom_z6';
  if (z <= 10) return 'geom_z9';
  return 'geom';
}

/**
 * How much more to simplify the outline for a tile, in degrees: about half a pixel at the largest
 * zoom the tile is drawn at (a zoom-8 tile serves zoom 8 to 8.99, where a pixel is about 150 m).
 * Fewer points to cut halves the time of the busiest tiles; half a pixel cannot be seen.
 * 0 = use the outline as stored.
 */
export function simplifyTolerance(z: number): number {
  if (z <= 7) return 0;
  return 0.0016 / 2 ** (z - 7);
}

/** True for a tile address that exists at that zoom. */
export function validTile(z: number, x: number, y: number): boolean {
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 22) return false;
  const n = 2 ** z;
  return x >= 0 && x < n && y >= 0 && y < n;
}

/** The longitude/latitude box of a Web Mercator tile. */
export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lng = (i: number) => (i / n) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [lng(x), lat(y + 1), lng(x + 1), lat(y)];
}

/** `box` grown by `fraction` of its size on every side. */
export function growBBox([w, s, e, n]: BBox, fraction: number): BBox {
  const dx = (e - w) * fraction;
  const dy = (n - s) * fraction;
  return [w - dx, s - dy, e + dx, n + dy];
}

export function bboxesIntersect(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}
