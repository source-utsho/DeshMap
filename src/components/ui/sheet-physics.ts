// The rules of the bottom sheet's movement, kept free of the DOM so they can be tested.
// Positions are the sheet's translateY in pixels: 0 is the full stop, larger is lower.

export const SHEET_STOPS = ['peek', 'half', 'full'] as const;
export type SheetStop = (typeof SHEET_STOPS)[number];

/** Angular frequency of the spring. Critically damped, it is within 1% of the target in ~300 ms. */
const OMEGA = 22;
/** How far ahead (seconds) a release is projected: a flick travels on, a slow drag stays put. */
const PROJECTION = 0.18;
/** Faster than this (px/s) a release always moves at least one stop in its direction. */
const FLICK = 500;
const MAX_VELOCITY = 4000;

export interface SpringSample {
  position: number;
  settled: boolean;
}

/**
 * Where a critically damped spring released at `from` with `velocity` (px/s) is after `seconds`.
 * It never passes the target: a hard flick arrives sooner instead of bouncing (docs/DESIGN.md
 * "Motion": springs are critically damped, nothing bounces).
 */
export function springPosition(from: number, to: number, velocity: number, seconds: number): SpringSample {
  const d0 = from - to;
  if (d0 === 0) return { position: to, settled: true };
  const v0 = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, velocity));
  const t = Math.max(seconds, 0);
  const d = (d0 + (v0 + OMEGA * d0) * t) * Math.exp(-OMEGA * t);
  const crossed = d !== 0 && Math.sign(d) !== Math.sign(d0);
  if (crossed || Math.abs(d) < 0.5 || t > 1) return { position: to, settled: true };
  return { position: to + d, settled: false };
}

/**
 * The stop a released sheet goes to: the one nearest to where its momentum would carry it, and for
 * a flick at least one stop away from where the drag began.
 */
export function nextStopAfterDrag(
  position: number,
  velocity: number,
  offsets: Record<SheetStop, number>,
  current: SheetStop,
): SheetStop {
  const projected = position + velocity * PROJECTION;
  let nearest: SheetStop = current;
  let best = Number.POSITIVE_INFINITY;
  for (const stop of SHEET_STOPS) {
    const distance = Math.abs(offsets[stop] - projected);
    if (distance < best) {
      best = distance;
      nearest = stop;
    }
  }
  if (nearest === current && Math.abs(velocity) > FLICK) {
    const index = SHEET_STOPS.indexOf(current);
    // Positive velocity is downwards, towards the peek stop at index 0.
    const moved = velocity > 0 ? index - 1 : index + 1;
    return SHEET_STOPS[Math.max(0, Math.min(SHEET_STOPS.length - 1, moved))];
  }
  return nearest;
}
