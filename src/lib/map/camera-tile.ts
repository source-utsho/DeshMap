// What the camera view reads (docs/DESIGN.md "Camera view"): one JSON tile of the tiles API,
// /api/tiles/cards/12/{x}/{y}, served only at zoom 12 (about 10 km a side), so a phone asks for the
// block of nine squares around the one it is in (tileBlock) and the server learns no more than
// which 10 km square that is. It holds every
// work with a pin (P1) or a road line (P2) in any stage but cancelled (CAMERA_STAGES), with what its card says,
// and the union-tier places of the square with their counts for the tray. Never a P3-P6 work's
// position: those have none. Isomorphic: the tile server and the camera share these names.

import { STAGE_KEYS, type StageKey, type ValueKind, type WorkType } from '../i18n/glossary';
import type { Basis } from '../loc/how';
import type { LngLat } from './config';
import { NOW_STAGES } from './metric';

/** The one zoom the camera's tiles exist at. */
export const CAMERA_ZOOM = 12;

/**
 * The stages the camera floats: every one but cancelled, not only the map's "works now" (19 Dec 2026,
 * owner: the camera "always says nothing in 1 km"). Only about 1,600 works in the country have an
 * exact site and a "now" stage; the past-due works whose completion is unpublished and the finished
 * ones are most of the ~39,000 with a site, and they are what a person standing there can check or
 * photograph. Each card carries its stage chip. An open tender still counts only until its closing date.
 */
export const CAMERA_STAGES: readonly StageKey[] = STAGE_KEYS.filter((s) => s !== 'cancelled');

/**
 * "Find it" (the live map's chip, the camera's tray and the list, src/lib/data/capture.ts) asks about
 * the works of a union with no exact site in these same stages, so a work someone pins from the list
 * then floats in the camera (19 Dec 2026). Listed nearest-stage first: the works now (open tender,
 * under way, overdue), then the others in the stages' own order.
 */
export const FIND_IT_ORDER: readonly StageKey[] = [...NOW_STAGES, ...CAMERA_STAGES.filter((s) => !NOW_STAGES.includes(s))];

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

/**
 * The tiles the camera asks for: the zoom-12 tile the phone is in and the eight around it, always
 * the same nine wherever in that tile it stands. Asking only for the tiles a kilometre around the
 * phone reaches into would tell the server it stands within a kilometre of their shared edge or
 * corner (X2 check); these nine tell it the 10 km square, as the help says. A tile is about 9 km a
 * side, so the block reaches past a kilometre from any point in the middle one.
 */
export function tileBlock(point: LngLat, z: number = CAMERA_ZOOM): [number, number][] {
  const [cx, cy] = tileOf(point, z);
  const n = 2 ** z;
  const out: [number, number][] = [];
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) if (x >= 0 && y >= 0 && x < n && y < n) out.push([x, y]);
  return out;
}
