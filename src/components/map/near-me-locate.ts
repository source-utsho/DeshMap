// The work behind "near me" (src/components/map/useNearMe.ts): asks for the position once, finds
// the upazila and union in the browser (src/lib/map/nearme.ts), and says what came of it. Loaded
// when the page is idle or the button is pressed, not with the map route's first load (its
// budget). The position is used here and never sent anywhere.

import type { LngLat } from '@/lib/map/config';
import { GEO_DIR } from '@/lib/map/geo-files';
import type { NearMeLookup } from '@/lib/map/nearme';
import type { NearMeOutcome } from './useNearMe';

async function fetchGeo(file: string) {
  const response = await fetch(`${GEO_DIR}/${file}`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`geo ${file}: ${response.status}`);
  return response.json();
}

/** The lookup and its outline files, loaded once per page (and again after a failure). */
let lookup: Promise<NearMeLookup> | null = null;

export function findNearMe(done: (outcome: NearMeOutcome) => void): void {
  if (!('geolocation' in navigator)) {
    done({ kind: 'unsupported' });
    return;
  }
  // The lookup code and outlines load in parallel with the permission prompt.
  lookup ??= import('@/lib/map/nearme').then(({ NearMeLookup }) => new NearMeLookup(fetchGeo));
  lookup.then((near) => near.prefetch()).catch(() => undefined);

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const lngLat: LngLat = [position.coords.longitude, position.coords.latitude];
      lookup!
        .then((near) => near.locate(lngLat))
        .then((result) => {
          if (result.kind === 'outside') done({ kind: 'outside' });
          else done({ kind: 'found', result, position: { lngLat, accuracy: position.coords.accuracy } });
        })
        .catch(() => {
          lookup = null;
          done({ kind: 'failed' });
        });
    },
    // Refused, no fix in time, or no position at all: in every case the place picker takes over.
    () => done({ kind: 'denied' }),
    { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
  );
}
