import { describe, expect, it } from 'vitest';
import { EVERY_MS, MOVE_M, shouldSend, usable } from './here-now';

// "Keep my area where I am" (SPEC B31, PLAN §2 n): one fix on each opening, then one only after the
// phone has moved 250 m from the last point sent and at most once a minute. Made-up points.
const A = { lng: 90.0, lat: 23.0 };
/** A point `m` metres north of A (one degree of latitude is about 111,195 m). */
const north = (m: number) => ({ lng: A.lng, lat: A.lat + m / 111_195 });
const T = 1_800_000_000_000;

describe('shouldSend(last, fix, now)', () => {
  it('sends the first fix of an opening', () => {
    expect(shouldSend(null, A, T)).toBe(true);
  });

  it('sends nothing under 250 m, however long it has been', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(100), T + 10 * EVERY_MS)).toBe(false);
    expect(shouldSend(last, north(MOVE_M - 5), T + 10 * EVERY_MS)).toBe(false);
  });

  it('sends nothing within a minute, however far the phone moved', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(5_000), T + EVERY_MS - 1)).toBe(false);
  });

  it('sends once both have passed', () => {
    const last = { ...A, at: T };
    expect(shouldSend(last, north(300), T + EVERY_MS)).toBe(true);
    expect(shouldSend(last, north(MOVE_M + 5), T + 2 * EVERY_MS)).toBe(true);
  });

  it('a clock set back counts as no time passed', () => {
    expect(shouldSend({ ...A, at: T }, north(5_000), T - 5 * EVERY_MS)).toBe(false);
  });
});

describe('usable(fix)', () => {
  it('takes a fix the server would take, and not one coarser than 2,000 m', () => {
    expect(usable({ ...A, accuracy: 30 })).toBe(true);
    expect(usable({ ...A, accuracy: 2_000 })).toBe(true);
    expect(usable({ ...A, accuracy: 2_001 })).toBe(false);
    expect(usable({ ...A, accuracy: Number.NaN })).toBe(false);
    expect(usable({ lng: Number.NaN, lat: A.lat, accuracy: 10 })).toBe(false);
  });
});
