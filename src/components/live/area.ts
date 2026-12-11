// Which union (or pourashava, or city corporation) the phone is in, and how far inside it: the
// near-me lookup (src/lib/map/nearme.ts) over the same small outline files, run on the phone for
// every fix. The files are the same for everyone and fetched by district; the position is never
// sent. Between lookups, a fix well inside the place already found is answered from its outline.

import { GEO_DIR } from '@/lib/map/geo-files';
import type { GeoPlace } from '@/lib/map/geo-codec';
import type { NearMeLookup, NearMeResult, NearPlace } from '@/lib/map/nearme';
import { insideBy } from './crossing';
import type { LngLat } from './geo-math';

export type Found = Extract<NearMeResult, { kind: 'found' }>;

async function fetchGeo(file: string) {
  const response = await fetch(`${GEO_DIR}/${file}`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`geo ${file}: ${response.status}`);
  return response.json();
}

/** The places a visitor is told they are "in": the finest tier the outline files have there. */
const AREA_TIERS = new Set(['union', 'pourashava', 'city_corporation']);

export type AreaAnswer =
  | { kind: 'outside' }
  | {
      kind: 'found';
      /** The whole near-me answer (null when the fix was answered from the place already found). */
      result: Found | null;
      /** The union, pourashava or city corporation; null where no such outline holds the point. */
      area: NearPlace | null;
      /** The upazila (or city corporation, district) the point is in: the place "near me" selects. */
      upazilaId: string;
      /** Metres inside the area's edge (negative outside it, 0 when there is no area). */
      inside: number;
    };

/** One lookup per page: its outline files are fetched once, however often following starts and stops. */
let shared: Promise<NearMeLookup> | null = null;

export class AreaFinder {
  private held: { place: NearPlace; shape: GeoPlace; upazilaId: string } | null = null;

  private near(): Promise<NearMeLookup> {
    const lookup = (shared ??= import('@/lib/map/nearme').then(({ NearMeLookup }) => new NearMeLookup(fetchGeo)));
    lookup.catch(() => {
      if (shared === lookup) shared = null;
    });
    return lookup;
  }

  /** Starts the downloads while the phone is still finding itself. */
  prefetch(): void {
    this.near()
      .then((n) => n.prefetch())
      .catch(() => undefined);
  }

  /** Throws when the outline files cannot be fetched (offline). */
  async find(point: LngLat, full = false): Promise<AreaAnswer> {
    if (!full && this.held) {
      const inside = insideBy(this.held.shape, point);
      // Well inside the place already found: no lookup needed (most fixes while walking).
      if (inside > 0) return { kind: 'found', result: null, area: this.held.place, upazilaId: this.held.upazilaId, inside };
    }
    const near = await this.near();
    const result = await near.locate(point);
    if (result.kind === 'outside') {
      this.held = null;
      return result;
    }
    const area = result.union ?? (AREA_TIERS.has(result.place.tier) ? result.place : null);
    if (!area) {
      this.held = null;
      return { kind: 'found', result, area: null, upazilaId: result.place.placeId, inside: 0 };
    }
    const shape = await near.placeShape(result.district.placeId, area.placeId);
    this.held = shape ? { place: area, shape, upazilaId: result.place.placeId } : null;
    return { kind: 'found', result, area, upazilaId: result.place.placeId, inside: shape ? insideBy(shape, point) : 0 };
  }
}
