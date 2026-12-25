// Which position a post's photo may come with (network step 3, SPEC C11; PLAN §2 f). The phone holds
// the shutter by the same rules; this is the server's check of what was sent. It cannot prove that
// the position is true, only that it is of the kind asked for.
//
// Coordinates must not reach a log: nothing is logged here, and a refusal carries a reason, never
// the values.

import 'server-only';
import { z } from 'zod';
import { MAX_SKEW_MS } from '../auth/position';
import { COUNTRY } from '../map/nearme';

/** An uploaded photo that is not attached to a post lives a day, so a photo is never older. */
export const MAX_PHOTO_AGE_MS = 24 * 60 * 60_000;

/** Strict: nothing else may come with a position. */
export const PhotoPositionBody = z
  .object({
    lat: z.number().finite(),
    lng: z.number().finite(),
    /** Metres. */
    accuracy: z.number().finite().nonnegative(),
    /** When the phone knew the position, and when the photo was taken (the phone's time, ms since 1970). */
    at: z.number().int().positive(),
    takenAt: z.number().int().positive(),
  })
  .strict();

export type PhotoPosition = z.infer<typeof PhotoPositionBody>;

export interface PhotoPositionLimits {
  maxAccuracyM: number;
  /** How far the position's time may lie from the photo's, before or after. */
  maxAgeSec: number;
  /** The server's time, ms since 1970. */
  now: number;
}

export type PhotoPositionRefusal = 'invalid' | 'outside' | 'too_coarse' | 'stale' | 'clock' | 'old';

export type PhotoPositionCheck = { ok: true; value: PhotoPosition } | { ok: false; reason: PhotoPositionRefusal };

export function checkPhotoPosition(input: unknown, { maxAccuracyM, maxAgeSec, now }: PhotoPositionLimits): PhotoPositionCheck {
  const parsed = PhotoPositionBody.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  const { lat, lng, accuracy, at, takenAt } = parsed.data;
  const [w, s, e, n] = COUNTRY;
  if (!(lng >= w && lng <= e && lat >= s && lat <= n)) return { ok: false, reason: 'outside' };
  // Written so that a limit that is not a number refuses.
  if (!(accuracy <= maxAccuracyM)) return { ok: false, reason: 'too_coarse' };
  // A clock that is wrong is named first: it is what the member can put right.
  if (!(Math.max(at, takenAt) <= now + MAX_SKEW_MS)) return { ok: false, reason: 'clock' };
  if (!(Math.abs(takenAt - at) <= maxAgeSec * 1000)) return { ok: false, reason: 'stale' };
  if (!(now - takenAt <= MAX_PHOTO_AGE_MS)) return { ok: false, reason: 'old' };
  // A phone a few minutes fast: no time in the future is kept, or everybody would read of a photo taken after its post.
  return { ok: true, value: { ...parsed.data, at: Math.min(at, now), takenAt: Math.min(takenAt, now) } };
}
