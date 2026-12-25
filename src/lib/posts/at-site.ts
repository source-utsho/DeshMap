// "Taken at the work's site, by the phone's position" (network step 3, SPEC C13). Decided once, when
// the post is made, and kept as yes or no: the distance itself is never stored, shown or logged.

import { distanceToSite, PHOTO_YES_METRES, type SiteShape } from '../contrib/confirm';
import type { WorkPlace } from '../data/works';
import type { LngLat } from '../map/config';

/** A rougher position does not say that the phone was at the site. */
export const AT_SITE_MAX_ACCURACY_M = 100;

/** The drawn site of one place of a work, or null: a shaded place, an office, a delivery address, no shape. */
function siteShape(place: WorkPlace): SiteShape | null {
  if (place.precision !== 1 && place.precision !== 2) return null;
  // No role: a row from before the location engine, or an approved citizen pin. Both are sites.
  if (place.role != null && place.role !== 'site') return null;
  const { type, coordinates } = place.geometry ?? {};
  if (!Array.isArray(coordinates) || !coordinates.length) return null;
  if (type === 'Point') return { kind: 'pin', at: coordinates as unknown as LngLat };
  if (type === 'LineString') return { kind: 'line', path: [coordinates as LngLat[]] };
  if (type === 'MultiLineString') return { kind: 'line', path: coordinates as LngLat[][] };
  return null;
}

export function takenAtSite(position: { lat: number; lng: number; accuracy: number }, places: readonly WorkPlace[]): boolean {
  if (!(position.accuracy <= AT_SITE_MAX_ACCURACY_M)) return false;
  return places.some((place) => {
    const shape = siteShape(place);
    return shape !== null && distanceToSite([position.lng, position.lat], shape) <= PHOTO_YES_METRES;
  });
}
