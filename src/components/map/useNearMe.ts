'use client';

// "Near me" (docs/SPEC.md §1): asks for the position once, finds the upazila and union in the
// browser (src/lib/map/nearme.ts), and hands back a place. The position is used here and drawn as a
// dot on this screen; it is never sent to the server. The code that does it (./near-me-locate.ts),
// the lookup and the outline files load only when needed: the page fetches the first at idle
// (loadNearMe), the rest when the button is pressed, in parallel with the permission prompt.

import { useCallback, useRef, useState } from 'react';
import type { LngLat } from '@/lib/map/config';
import type { NearMeResult } from '@/lib/map/nearme';

export type NearMeOutcome =
  | { kind: 'found'; result: Extract<NearMeResult, { kind: 'found' }>; position: { lngLat: LngLat; accuracy: number } }
  | { kind: 'outside' }
  | { kind: 'denied' }
  | { kind: 'unsupported' }
  /** The outline files (or this code) could not be loaded (offline). */
  | { kind: 'failed' };

export const loadNearMe = () => import('./near-me-locate');

export function useNearMe(onOutcome: (outcome: NearMeOutcome) => void): { locate: () => void; locating: boolean } {
  const [locating, setLocating] = useState(false);
  const busy = useRef(false);

  const locate = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setLocating(true);
    const done = (outcome: NearMeOutcome) => {
      busy.current = false;
      setLocating(false);
      onOutcome(outcome);
    };
    loadNearMe().then(
      (m) => m.findNearMe(done),
      () => done({ kind: 'failed' }),
    );
  }, [onOutcome]);

  return { locate, locating };
}
