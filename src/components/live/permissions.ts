// What the live map asks of the browser, and remembers: kept out of the map route's first load
// (./start.ts has only what the round button needs before this code arrives).

import { LIVE_KEY } from './start';

export function setLiveAllowed(allowed: boolean): void {
  try {
    if (allowed) window.localStorage.setItem(LIVE_KEY, '1');
    else window.localStorage.removeItem(LIVE_KEY);
  } catch {
    // Storage refused: the next visit simply starts with the button.
  }
}

type OrientationWithPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * iPhone: the compass must be asked for inside the tap itself, before anything is awaited (WebKit
 * refuses a request that is not directly from a gesture). Null where no asking is needed. The shell
 * calls it from the live code once that has loaded (it loads at idle); a press before that does not
 * ask, and the next press, to turn with the visitor, does (follow.ts `headingAfterAsking`).
 */
export function askCompass(): Promise<boolean> | null {
  const ask = (globalThis as { DeviceOrientationEvent?: OrientationWithPermission }).DeviceOrientationEvent?.requestPermission;
  if (typeof ask !== 'function') return null;
  try {
    return ask.call(DeviceOrientationEvent).then(
      (answer) => answer === 'granted',
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}
