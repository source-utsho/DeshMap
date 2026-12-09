// What a moderator needs to judge an item quickly: does the pin (or the photo's own GPS) lie in the
// place the records name, how far out if not, and which union and upazila it falls in.

import 'server-only';
import { getPlace } from '../data';
import type { PlaceRef } from '../data/types';
import { placeAtPoint, pointVersusPlace, type PointCheck, type WorkSummary } from './places';
import type { QueueItem } from './store';

export interface ReviewFacts {
  /** For a pin: against the work's place, and the places it falls in (finest first). */
  pin: { check: PointCheck | null; fallsIn: PlaceRef[] } | null;
  /** For each photo with GPS: against the work's place. */
  photos: Record<string, PointCheck | null>;
}

export async function reviewFacts(items: QueueItem[], works: Map<string, WorkSummary>): Promise<Map<string, ReviewFacts>> {
  const out = new Map<string, ReviewFacts>();
  await Promise.all(
    items.map(async (item) => {
      const placeId = works.get(item.recordId)?.place?.placeId ?? null;
      let pin: ReviewFacts['pin'] = null;
      if (item.pin) {
        const [check, at] = await Promise.all([placeId ? pointVersusPlace(item.pin.lng, item.pin.lat, placeId) : Promise.resolve(null), placeAtPoint(item.pin.lng, item.pin.lat)]);
        const ids = [at.unionId, at.upazilaId, at.districtId].filter((id): id is string => id !== null);
        const fallsIn = (await Promise.all(ids.map((id) => getPlace(id)))).filter((p): p is NonNullable<typeof p> => p !== null);
        pin = { check, fallsIn };
      }
      const photos: Record<string, PointCheck | null> = {};
      for (const [mediaId, gps] of Object.entries(item.photoGps)) {
        photos[mediaId] = gps && placeId ? await pointVersusPlace(gps.lng, gps.lat, placeId) : null;
      }
      out.set(item.id, { pin, photos });
    }),
  );
  return out;
}
