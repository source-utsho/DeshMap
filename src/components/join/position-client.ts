// What "Where I am now" and "Keep my area where I am" share in the browser (cards C8 b, C9 b): one
// fix read because the member pressed a button, and the plain line for each way it can go wrong.
// Pure but for the one read, so position-client.test.ts covers the lines.

import type { Line } from './join-client';

/** The line for an answer of POST /api/auth/position that set nothing. */
export function positionProblemLine(type: string): Line {
  switch (type) {
    case 'outside':
    case 'too_coarse':
    case 'stale':
    case 'rate_limited':
      return { key: `contrib.position.${type}` };
    case 'offline':
      return { key: 'contrib.position.offline' };
    case 'signed_out':
      return { key: 'contrib.position.signedOut' };
    case 'blocked':
      return { key: 'contrib.position.blocked' };
    default:
      return { key: 'contrib.position.failed' };
  }
}

/** The browser's refusal as a line: leave not given, or no fix found in time. */
export function geolocationLine(error: GeolocationPositionError | null, here: boolean): Line {
  const denied = error?.code === 1; // PERMISSION_DENIED
  return { key: `contrib.position.${denied ? 'denied' : 'unavailable'}${here ? '.here' : ''}` };
}

/** One fix, read now, because the member pressed a button (the only place a prompt may come from). */
export function readPositionOnce(): Promise<{ position: GeolocationPosition } | { error: GeolocationPositionError | null }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve({ error: null });
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ position }),
      (error) => resolve({ error }),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    );
  });
}
