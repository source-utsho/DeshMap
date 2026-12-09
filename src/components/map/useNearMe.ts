'use client';

// "Near me" (docs/SPEC.md §1): asks for the position once, finds the upazila and union in the
// browser (src/lib/map/nearme.ts), and hands back a place. The position is used here and drawn as a
// dot on this screen; it is never sent to the server. The lookup code and the outline files are
// loaded only when the button is pressed — in parallel with the permission prompt.

import { useCallback, useRef, useState } from 'react';
import type { LngLat } from '@/lib/map/config';
import { GEO_DIR } from '@/lib/map/geo-files';
import type { NearMeLookup, NearMeResult } from '@/lib/map/nearme';

export type NearMeOutcome =
  | { kind: 'found'; result: Extract<NearMeResult, { kind: 'found' }>; position: { lngLat: LngLat; accuracy: number } }
  | { kind: 'outside' }
  | { kind: 'denied' }
  | { kind: 'unsupported' }
  /** The outline files could not be loaded (offline). */
  | { kind: 'failed' };

async function fetchGeo(file: string) {
  const response = await fetch(`${GEO_DIR}/${file}`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`geo ${file}: ${response.status}`);
  return response.json();
}

export function useNearMe(onOutcome: (outcome: NearMeOutcome) => void): { locate: () => void; locating: boolean } {
  const [locating, setLocating] = useState(false);
  const lookup = useRef<Promise<NearMeLookup> | null>(null);
  const busy = useRef(false);

  const locate = useCallback(() => {
    if (busy.current) return;
    if (!('geolocation' in navigator)) {
      onOutcome({ kind: 'unsupported' });
      return;
    }
    busy.current = true;
    setLocating(true);
    const done = (outcome: NearMeOutcome) => {
      busy.current = false;
      setLocating(false);
      onOutcome(outcome);
    };
    lookup.current ??= import('@/lib/map/nearme').then(({ NearMeLookup }) => new NearMeLookup(fetchGeo));
    lookup.current.then((near) => near.prefetch()).catch(() => undefined);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lngLat: LngLat = [position.coords.longitude, position.coords.latitude];
        lookup
          .current!.then((near) => near.locate(lngLat))
          .then((result) => {
            if (result.kind === 'outside') done({ kind: 'outside' });
            else done({ kind: 'found', result, position: { lngLat, accuracy: position.coords.accuracy } });
          })
          .catch(() => {
            lookup.current = null;
            done({ kind: 'failed' });
          });
      },
      // Refused, no fix in time, or no position at all: in every case the place picker takes over.
      () => done({ kind: 'denied' }),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  }, [onOutcome]);

  return { locate, locating };
}
