// The few lines of the live map that load with the map route (its first load has a 170 KB budget):
// what the round button needs before the live code arrives. The rest is in ./LiveLayer.tsx, loaded
// on demand. Nothing here reads or keeps a position: only whether this device said yes before.

/** off → following → turning with you → off; `free` = still tracking, but the visitor moved the map away. */
export type LiveState = 'off' | 'locating' | 'following' | 'heading' | 'free';

/** What started following: the round button, a "near me" button elsewhere, or a visit on a device that allowed it before. */
export type LiveHow = 'tap' | 'start' | 'auto';

/** Why following could not start. `quiet`: a visit that started by itself falls back without a word. */
export type LiveTrouble = 'denied' | 'unavailable' | 'outside' | 'unsupported' | 'failed' | 'quiet';

/** A press that came before the live code had loaded: the layer acts on it when it arrives. */
export interface LivePending {
  how: LiveHow;
  /** The iPhone's compass question, asked inside that press (askCompass). */
  compass: Promise<boolean> | null;
}

/** What the map shell can ask of the live layer once it is there. */
export interface LiveHandle {
  /** The round button (`tap`: off → following → turning with you → off), or a start (`start`, `auto`). */
  press(how: LiveHow, compass: Promise<boolean> | null): void;
  /** Following lets go of the camera (a place was chosen and the map flies there). */
  release(): void;
}

export const LIVE_KEY = 'deshmap.live.v1';

/**
 * Whether location was allowed on this device before (set after the first fix it gave). Only then
 * does a later visit open following by itself, and only if the browser still says "granted"
 * (docs/DESIGN.md "Live map": the first tap asks, never page load).
 */
export function liveAllowed(): boolean {
  try {
    return window.localStorage.getItem(LIVE_KEY) === '1';
  } catch {
    return false;
  }
}
