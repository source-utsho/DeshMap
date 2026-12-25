// How old the phone's position is, by one clock: the phone's own (docs/specs/network-3-posts, C10, C11).
// The shutter is held by the rules here, and the server checks what comes by the same ones
// (src/lib/posts/photo-position.ts). Pure; the watch that reads the positions is post-cam.ts.

import { COUNTRY } from '@/lib/map/nearme';
import type { PhotoLimits } from '@/lib/posts/types';

/** A position as the browser gives it. `timestamp` is the phone's time, or that of the satellites, which can be minutes away from it. */
export interface Reading {
  lat: number;
  lng: number;
  /** Metres. */
  accuracy: number;
  timestamp: number;
}

/** A position as it goes with a photo: `at` is in the phone's time, as the time of the photo is. */
export interface TimedPosition {
  lat: number;
  lng: number;
  accuracy: number;
  at: number;
}

/** What the readings so far say of the two clocks. */
export interface Clocks {
  /** The last reading whose time was no time of the phone's: when it came, its own time, and how far that was behind. */
  strange: { came: number; timestamp: number; behind: number } | null;
  /** So far is the reading's clock behind the phone's: two readings in a row said it. */
  behind: number | null;
}

export const NO_CLOCKS: Clocks = { strange: null, behind: null };

/** Two readings stand equally far off when they differ by no more: each was a moment on its way. */
const SAME_MS = 5_000;
/** Old ones can come all at once, and then stand equally far off too: only a reading that came this much later speaks for the clock. */
const APART_MS = 500;

/**
 * One reading, with its time in the phone's. A reading far from the phone's time is an old one, or the
 * clocks differ: it counts for nothing until the next one, and when that stands equally far off, it is
 * the clocks.
 */
export function inPhoneTime(clocks: Clocks, reading: Reading, now: number, { maxAgeSec }: PhotoLimits): { clocks: Clocks; position: TimedPosition | null } {
  const { lat, lng, accuracy, timestamp } = reading;
  if (![lat, lng, accuracy, timestamp].every(Number.isFinite) || accuracy < 0) return { clocks, position: null };
  const from = (at: number, now_: Clocks = clocks) => ({ clocks: now_, position: { lat, lng, accuracy, at: Math.round(Math.min(at, now)) } });
  const within = (ms: number) => Math.abs(ms) <= maxAgeSec * 1000;
  const behind = now - timestamp;
  if (within(behind)) return from(timestamp);
  if (clocks.behind !== null && within(behind - clocks.behind)) return from(timestamp + clocks.behind);
  const { strange } = clocks;
  if (!strange || Math.abs(behind - strange.behind) > SAME_MS) return { clocks: { ...clocks, strange: { came: now, timestamp, behind } }, position: null };
  if (now - strange.came < APART_MS || timestamp <= strange.timestamp) return { clocks, position: null };
  return from(now, { strange: null, behind });
}

/** The newest position, reading after reading. */
export interface Timed {
  clocks: Clocks;
  position: TimedPosition | null;
}
export const NO_POSITION: Timed = { clocks: NO_CLOCKS, position: null };
export function withReading(was: Timed, { reading, now, limits }: { reading: Reading; now: number; limits: PhotoLimits }): Timed {
  const { clocks, position } = inPhoneTime(was.clocks, reading, now, limits);
  return { clocks, position: position ?? was.position };
}

export type Wait = 'none' | 'old' | 'outside' | 'rough';

/** What the shutter waits for with this as the newest position; null when a photo can be taken now. Written so that a limit that is no number lets nothing through. A rough position does not say yet on which side of the border the phone is. */
export function waitsFor(position: TimedPosition | null, now: number, { maxAccuracyM, maxAgeSec }: PhotoLimits): Wait | null {
  if (!position) return 'none';
  if (!(Math.abs(now - position.at) <= maxAgeSec * 1000)) return 'old';
  if (!(position.accuracy <= maxAccuracyM)) return 'rough';
  const [w, s, e, n] = COUNTRY;
  return position.lng >= w && position.lng <= e && position.lat >= s && position.lat <= n ? null : 'outside';
}
