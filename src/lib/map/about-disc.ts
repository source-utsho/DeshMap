// The soft disc round a chosen "about here" marker (docs/specs/about-here/SPEC.md §4): 1 km on the
// ground, so that at street zoom nothing points at one building. An outline, not a MapLibre circle:
// a circle layer cannot draw the dashed edge, and it goes when the marker's tile leaves the screen,
// which at zoom 17 is while the disc still fills it.

import { DISC_M } from '../loc/about';
import type { LngLat } from './config';
import type { GeoFeature } from './geojson';
import { WORK_PROPS } from './tile-schema';

export interface MarkPoint {
  at: LngLat;
  stage: string;
}

/** Metres in a degree of latitude (mean radius): the disc is a picture of "about", not a survey. */
const METRES_PER_DEGREE = (6_371_008.8 * Math.PI) / 180;
const STEPS = 72;
/** Two tiles, or two zooms, give one marker a metre or two apart; two parts of a work are far more. */
const SAME_M = 10;

export function aboutDisc([lon, lat]: LngLat, stage: string): GeoFeature {
  const dLat = DISC_M / METRES_PER_DEGREE;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: STEPS }, (_, i): LngLat => {
    const a = (i / STEPS) * 2 * Math.PI;
    return [lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  ring.push(ring[0]);
  return { type: 'Feature', properties: { [WORK_PROPS.stage]: stage }, geometry: { type: 'Polygon', coordinates: [ring] } } as GeoFeature;
}

/** Adds to `known` the points not there yet; true when there was one. */
export function addNewPoints(known: MarkPoint[], found: MarkPoint[]): boolean {
  const before = known.length;
  for (const mark of found) {
    const [lon, lat] = mark.at;
    const near = ({ at }: MarkPoint) => Math.hypot((at[0] - lon) * Math.cos((lat * Math.PI) / 180), at[1] - lat) * METRES_PER_DEGREE < SAME_M;
    if (!known.some(near)) known.push(mark);
  }
  return known.length > before;
}
