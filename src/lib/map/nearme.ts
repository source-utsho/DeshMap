// "Near me": which upazila (and union) a position is in, worked out in the browser from the small
// outline files in public/geo/ (docs/SPEC.md §1). The position is never sent anywhere: the files
// are the same for everyone, fetched by district at most, and the answer is a place id.
//
// Two steps keep the download small: the 64 districts (coarse outlines, wrong by up to about 1.5 km),
// then the one district's upazilas (55 m outlines) and unions. Because the district outlines are
// coarse, every district within 2 km of the point is read in detail.

import type { BBox, LngLat } from './config';
import { contains, decodePlace, distanceTo, type GeoFileJson, type GeoPlace } from './geo-codec';

/** Reads one file of the outline set: "districts.json", "d/D-10.json", "places.json". */
export type GeoFetcher = (file: string) => Promise<GeoFileJson>;

export interface NearPlace {
  placeId: string;
  tier: string;
  nameBn: string;
  nameEn: string;
  bbox: BBox | null;
}

export type NearMeResult =
  | {
      kind: 'found';
      /** What to select: the upazila or city corporation, or the district when no upazila holds the point. */
      place: NearPlace;
      district: NearPlace;
      /** The union or pourashava, when its outline holds the point (95% of unions have one). */
      union: NearPlace | null;
      /** The point was not inside any outline; this is the nearest place within a short distance. */
      approximate: boolean;
    }
  | { kind: 'outside' };

/** Bangladesh with a margin for the islands and the border rivers. */
export const COUNTRY: BBox = [87.95, 20.5, 92.75, 26.7];
/** A district whose coarse outline is this close is read in detail too. */
const DISTRICT_NEAR_M = 2000;
/** Nothing contains the point (a river on the border, a new char): the nearest place this close still counts. */
const DISTRICT_FALLBACK_M = 3000;
const UPAZILA_FALLBACK_M = 1500;

const UPAZILA_TIERS = new Set(['upazila', 'city_corporation']);
const UNION_TIERS = new Set(['union', 'pourashava']);

function nearPlace(p: GeoPlace): NearPlace {
  return { placeId: p.id, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, bbox: p.bbox };
}

export class NearMeLookup {
  private districtList: Promise<GeoPlace[]> | null = null;
  private readonly districtFiles = new Map<string, Promise<GeoPlace[]>>();

  constructor(private readonly fetchFile: GeoFetcher) {}

  private districts(): Promise<GeoPlace[]> {
    this.districtList ??= this.fetchFile('districts.json').then((f) => f.places.map(decodePlace));
    this.districtList.catch(() => (this.districtList = null));
    return this.districtList;
  }

  private district(id: string): Promise<GeoPlace[]> {
    let file = this.districtFiles.get(id);
    if (!file) {
      file = this.fetchFile(`d/${id}.json`).then((f) => f.places.map(decodePlace));
      this.districtFiles.set(id, file);
      file.catch(() => this.districtFiles.delete(id));
    }
    return file;
  }

  /**
   * The outline of a place found by `locate` (its district file is already here): the live map
   * measures how far inside it the visitor is (src/components/live). Null when it is not loaded.
   */
  async placeShape(districtId: string, placeId: string): Promise<GeoPlace | null> {
    const file = this.districtFiles.get(districtId);
    if (!file) return null;
    return (await file).find((p) => p.id === placeId) ?? null;
  }

  /** Starts the first download early (when the button is pressed, before the position is known). */
  prefetch(): void {
    void this.districts().catch(() => undefined);
  }

  async locate(point: LngLat): Promise<NearMeResult> {
    const [lng, lat] = point;
    const [w, s, e, n] = COUNTRY;
    if (!(lng >= w && lng <= e && lat >= s && lat <= n)) return { kind: 'outside' };

    const districts = await this.districts();
    const ranked = districts
      .map((d) => ({ d, m: distanceTo(d, point) }))
      .filter(({ m }) => m <= DISTRICT_FALLBACK_M)
      .sort((a, b) => a.m - b.m);
    const inside = ranked.filter(({ m }) => m === 0);
    const candidates = (inside.length ? ranked.filter(({ m }) => m <= DISTRICT_NEAR_M) : ranked).slice(0, 3);
    if (candidates.length === 0) return { kind: 'outside' };

    const files = await Promise.all(candidates.map(({ d }) => this.district(d.id)));
    let found: { upazila: GeoPlace; district: GeoPlace; places: GeoPlace[] } | null = null;
    for (let i = 0; i < candidates.length && !found; i++) {
      const upazila = files[i].find((p) => UPAZILA_TIERS.has(p.tier) && contains(p, point));
      if (upazila) found = { upazila, district: candidates[i].d, places: files[i] };
    }
    let approximate = false;
    if (!found) {
      let best: { upazila: GeoPlace; district: GeoPlace; places: GeoPlace[]; m: number } | null = null;
      files.forEach((places, i) => {
        for (const p of places) {
          if (!UPAZILA_TIERS.has(p.tier)) continue;
          const m = distanceTo(p, point);
          if (m <= UPAZILA_FALLBACK_M && (!best || m < best.m)) best = { upazila: p, district: candidates[i].d, places, m };
        }
      });
      if (best) {
        found = best;
        approximate = true;
      }
    }
    if (!found) {
      // A district with no upazila outline here (a new upazila): the district itself, honestly.
      const district = candidates[0].d;
      return { kind: 'found', place: nearPlace(district), district: nearPlace(district), union: null, approximate: candidates[0].m > 0 };
    }

    const { upazila, district, places } = found;
    const unions = places.filter((p) => UNION_TIERS.has(p.tier) && contains(p, point));
    // Union outlines come from another survey and can spill over their upazila's line: prefer a child of this upazila.
    const union = unions.find((u) => u.parentId === upazila.id) ?? null;
    return { kind: 'found', place: nearPlace(upazila), district: nearPlace(district), union: union ? nearPlace(union) : null, approximate };
  }
}
