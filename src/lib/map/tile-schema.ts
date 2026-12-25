// What DeshMap's own vector tiles hold (/api/tiles/[layer]/[z]/[x]/[y]), shared by the tile server
// and the map in the browser so the two can never read different names. Isomorphic.
//
//   /api/tiles/places/{z}/{x}/{y}  layer "places": the outlines of the places of the zoom's tier
//                                   layer "labels": one point per place at its label point (inside it)
//   /api/tiles/works/{z}/{x}/{y}   layer "pins": P1 works (exact point)
//                                   layer "roads": P2 works (the road's line)
//                                   layer "about": "about here" markers, from ABOUT_MIN_ZOOM, only
//                                   while their switch and gate are on (src/lib/data/about.ts)
// Both take the filters of the map route as query parameters (src/lib/map/home-url.ts) and `v`,
// the data version, so a new build never comes out of a browser's cache. Place tiles also take
// `lang`: their names and chip words are in that language only (half the bytes; a language change
// restyles the map anyway).

import { parseLang, type Lang } from '../i18n/lang';
import type { Metric } from './metric';

export const TILE_LAYERS = ['places', 'works'] as const;
export type TileLayer = (typeof TILE_LAYERS)[number];

export function isTileLayer(value: unknown): value is TileLayer {
  return typeof value === 'string' && (TILE_LAYERS as readonly string[]).includes(value);
}

export const SOURCE_LAYER = { places: 'places', labels: 'labels', pins: 'pins', roads: 'roads', about: 'about' } as const;

/**
 * Properties of a place feature:
 *   id  place id · t  tier · nm  name (in the tile's language) · bb  "w,s,e,n" (for the camera)
 *   cw / ct / cp  ramp step (0–4, -1 = no data) for works / taka / taka per person
 *   nw / nx  at the union tier only (zoom 10 and up): the works the chip counts, and the works in any
 *            stage but cancelled (CAMERA_STAGES, whatever the filters) with a site still to find (no
 *            pin, no road line, not a purchase), for the live map's notice and "Find it" chip
 *            (src/components/live; docs/DESIGN.md "Live map"), read on the phone
 * and of a label point: id, t, the ramp steps (to put the larger chips first), and
 *   lw / lt / lp  the chip's words for each metric, formatted by src/lib/format on the server
 */
export const PLACE_PROPS = { id: 'id', tier: 't', name: 'nm', bbox: 'bb', works: 'nw', siteUnknown: 'nx' } as const;

const METRIC_LETTER: Record<Metric, string> = { works: 'w', taka: 't', per_person: 'p' };

/** The property with a place's ramp step for a metric. */
export function rampProp(metric: Metric): string {
  return `c${METRIC_LETTER[metric]}`;
}

/** The property with a count chip's words for a metric ('' = no chip). */
export function labelProp(metric: Metric): string {
  return `l${METRIC_LETTER[metric]}`;
}

/** The language of a place tile (`?lang=`), Bangla unless English is asked for. */
export function tileLang(value: string | null | undefined): Lang {
  return parseLang(value) ?? 'bn';
}

/**
 * Properties of a work feature (pin or road): its address, chip stage and work type, and how DeshMap
 * knows where it is (typed | matched | agent | citizen | confirmed; src/lib/loc/how.ts). Feature id = work id.
 */
export const WORK_PROPS = { recordId: 'rid', stage: 'st', workType: 'wt', basis: 'bs' } as const;

/**
 * Properties of an "about here" marker: `rid`, `st` and `wt` as a work feature's, and the short code
 * of the list whose point it is (src/lib/loc/about.ts ABOUT_LISTS). Nothing else: no institution
 * name, no feature id (a work with two institutions has two markers).
 */
export const ABOUT_PROPS = { recordId: WORK_PROPS.recordId, stage: WORK_PROPS.stage, workType: WORK_PROPS.workType, list: 'ls' } as const;

/** "w,s,e,n" with 4 decimals (about 10 m): enough to frame a place. */
export function encodeBBox(bbox: readonly [number, number, number, number] | null): string {
  return bbox ? bbox.map((v) => v.toFixed(4)).join(',') : '';
}

export function decodeBBox(text: unknown): [number, number, number, number] | null {
  if (typeof text !== 'string' || !text) return null;
  const parts = text.split(',').map(Number);
  return parts.length === 4 && parts.every(Number.isFinite) ? (parts as [number, number, number, number]) : null;
}
