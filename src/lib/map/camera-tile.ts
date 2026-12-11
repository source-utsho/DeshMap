// What the camera view reads (docs/DESIGN.md "Camera view"): one JSON tile of the tiles API,
// /api/tiles/cards/12/{x}/{y}, served only at zoom 12 (about 10 km a side), so a phone asks for the
// works of a 10 km square and the server learns no more than map browsing tells it. It holds every
// work drawn as a pin (P1) or a road line (P2) that the map shows now, with what its card says,
// and the union-tier places of the square with their counts for the tray. Never a P3-P6 work's
// position: those have none. Isomorphic: the tile server and the camera share these names.

import type { StageKey, ValueKind, WorkType } from '../i18n/glossary';
import type { Basis } from '../loc/how';
import type { LngLat } from './config';

/** The one zoom the camera's tiles exist at. */
export const CAMERA_ZOOM = 12;

export interface CameraWork {
  /** Record id (the story's address). */
  rid: string;
  st: StageKey;
  wt: WorkType;
  /** How DeshMap knows where (the pin's ring). */
  bs: Basis;
  hb: string | null;
  he: string | null;
  /** The source's own title (cut at a word near 140 characters): tells apart works with one headline. */
  ti: string | null;
  /** Taka, as text (bigint-safe), and what the amount is. */
  v: string | null;
  vk: ValueKind | null;
  /** The key date of its stage (src/lib/data/key-date.ts). */
  d: string | null;
  /** Exact sites (P1), 5 decimals. */
  pts?: LngLat[];
  /** Road lines (P2), simplified to a few metres, 5 decimals. */
  lines?: LngLat[][];
}

/** A union, pourashava or city corporation reaching into the tile: its works now, and those with no site known. */
export interface CameraArea {
  id: string;
  nw: number;
  nx: number;
}

export interface CameraTile {
  works: CameraWork[];
  areas: CameraArea[];
}

/** The official title tells apart works with the same headline (six repairs by one office); a card shows one line of it. */
const TITLE_MAX = 140;

export function shortTitle(title: string | null): string | null {
  if (!title) return null;
  const text = title.replace(/\s+/g, ' ').trim();
  if (text.length <= TITLE_MAX) return text;
  // Cut at a space, never inside a word (or a Bangla letter cluster).
  const cut = text.lastIndexOf(' ', TITLE_MAX);
  return `${text.slice(0, cut > 40 ? cut : TITLE_MAX)}…`;
}

export function cameraTilePath(x: number, y: number, version: string | null | undefined): string {
  return `/api/tiles/cards/${CAMERA_ZOOM}/${x}/${y}${version ? `?v=${encodeURIComponent(version)}` : ''}`;
}

/** The Web Mercator tile holding a point. */
export function tileOf([lng, lat]: LngLat, z: number = CAMERA_ZOOM): [x: number, y: number] {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  const clamp = (v: number) => Math.min(n - 1, Math.max(0, v));
  return [clamp(x), clamp(y)];
}

/** The zoom-12 tiles a circle of `radiusM` around a point reaches into (1 to 4 for a kilometre). */
export function tilesAround(point: LngLat, radiusM: number, z: number = CAMERA_ZOOM): [number, number][] {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((point[1] * Math.PI) / 180));
  const [x0, y0] = tileOf([point[0] - dLng, point[1] + dLat], z);
  const [x1, y1] = tileOf([point[0] + dLng, point[1] - dLat], z);
  const out: [number, number][] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([x, y]);
  return out;
}
