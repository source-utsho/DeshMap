// What a moderator needs to judge an item quickly: does the pin (or the photo's own GPS) lie in the
// place the records name, how far out if not, and which union and upazila it falls in. For an open
// report the place is its own union, pourashava or city corporation, and the position checked is the
// one its author chose to attach.

import 'server-only';
import { getPlace, getWork } from '../data';
import { PHOTO_YES_METRES } from './confirm';
import { distanceMeters } from './rules';
import type { PlaceRef } from '../data/types';
import { roadNames, type RoadName } from '../data/open-reports';
import { placeAtPoint, pointVersusPlace, type PointCheck, type WorkSummary } from './places';
import type { QueueItem } from './store';

export interface ReviewFacts {
  /** For a pin: against the work's place, and the places it falls in (finest first). */
  pin: { check: PointCheck | null; fallsIn: PlaceRef[] } | null;
  /** For each photo with GPS: against the work's place. */
  photos: Record<string, PointCheck | null>;
  /** For each photo with GPS within 300 m of one of the work's pins: metres to the nearest (an approval counts as a yes). */
  photoYes: Record<string, number>;
  /** For an answer to "Is this the site?": whether the site is still on the work's page, and the approved answers so far. */
  confirm: { siteExists: boolean; tally: { yes: number; no: number; notSure: number } | null } | null;
  /** For an open report: its place, and the attached position (if any) against it. */
  open: { place: PlaceRef | null; road: RoadName | null; position: PointCheck | null } | null;
}

export async function reviewFacts(items: QueueItem[], works: Map<string, WorkSummary>): Promise<Map<string, ReviewFacts>> {
  const out = new Map<string, ReviewFacts>();
  await Promise.all(
    items.map(async (item) => {
      const placeId = item.open ? item.open.placeId : item.recordId ? (works.get(item.recordId)?.place?.placeId ?? null) : null;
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
      const needsWork = item.kind === 'confirm' || Object.values(item.photoGps).some(Boolean);
      const full = needsWork && item.recordId ? await getWork(item.recordId) : null;
      const pins = (full?.places ?? []).flatMap((p) => (p.precision === 1 && p.placeKey && p.geometry?.type === 'Point' ? [p.geometry.coordinates as [number, number]] : []));
      const photoYes: Record<string, number> = {};
      for (const [mediaId, gps] of Object.entries(item.photoGps)) {
        if (!gps || !pins.length) continue;
        const d = Math.min(...pins.map((at) => distanceMeters([gps.lng, gps.lat], at)));
        if (d <= PHOTO_YES_METRES) photoYes[mediaId] = Math.round(d);
      }
      let confirm: ReviewFacts['confirm'] = null;
      if (item.confirm) {
        const site = full?.places.find((p) => p.placeKey === item.confirm!.placeKey) ?? null;
        confirm = { siteExists: site !== null, tally: site?.confirm ? { yes: site.confirm.yes, no: site.confirm.no, notSure: site.confirm.notSure } : null };
      }
      let open: ReviewFacts['open'] = null;
      if (item.open) {
        const [place, roads, position] = await Promise.all([
          getPlace(item.open.placeId),
          roadNames(item.open.roadCode ? [item.open.roadCode] : []),
          item.openPosition ? pointVersusPlace(item.openPosition.lng, item.openPosition.lat, item.open.placeId) : Promise.resolve(null),
        ]);
        open = { place, road: item.open.roadCode ? (roads.get(item.open.roadCode) ?? { code: item.open.roadCode, name: null }) : null, position };
      }
      out.set(item.id, { pin, photos, photoYes, confirm, open });
    }),
  );
  return out;
}
