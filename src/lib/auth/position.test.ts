// A member's position (network step 2, B32; PLAN §2 m): which positions DeshMap takes at all. The
// points are made up (inside the country's box, or plainly outside it); no real person's place.

import { describe, expect, it, vi } from 'vitest';

// The checks touch no database: the modules that do are stood in for.
vi.mock('../db', () => ({ sql: undefined }));
vi.mock('./area', () => ({}));
vi.mock('../contrib/places', () => ({}));

import { COUNTRY } from '../map/nearme';
import { areaTargetOf, checkPosition, MAX_ACCURACY_M, MAX_SKEW_MS, POSITION_USES } from './position';

const NOW = Date.UTC(2026, 11, 25, 6, 0, 0);
const ok = { lat: 23.5, lng: 90.25, accuracy: 25, at: NOW - 5_000, use: 'area' };

describe('checkPosition', () => {
  it('takes a fresh, fine position inside the country', () => {
    expect(checkPosition(ok, NOW)).toEqual({ ok: true, use: 'area', position: { lat: 23.5, lng: 90.25, accuracy: 25, at: NOW - 5_000 } });
  });

  it('uses the same box as "Near me", and nothing outside it', () => {
    const [w, s, e, n] = COUNTRY;
    for (const [lng, lat] of [
      [w, s],
      [e, n],
      [(w + e) / 2, (s + n) / 2],
    ]) {
      expect(checkPosition({ ...ok, lng, lat }, NOW).ok, `${lng},${lat}`).toBe(true);
    }
    for (const [lng, lat] of [
      [w - 0.01, 23.5],
      [e + 0.01, 23.5],
      [90.25, s - 0.01],
      [90.25, n + 0.01],
      [0, 0],
      [-90.25, -23.5],
      [23.5, 90.25],
    ]) {
      expect(checkPosition({ ...ok, lng, lat }, NOW), `${lng},${lat}`).toEqual({ ok: false, reason: 'outside' });
    }
  });

  it('refuses a position coarser than 2,000 m', () => {
    expect(MAX_ACCURACY_M).toBe(2_000);
    expect(checkPosition({ ...ok, accuracy: 2_000 }, NOW).ok).toBe(true);
    expect(checkPosition({ ...ok, accuracy: 0 }, NOW).ok).toBe(true);
    expect(checkPosition({ ...ok, accuracy: 2_000.5 }, NOW)).toEqual({ ok: false, reason: 'too_coarse' });
    expect(checkPosition({ ...ok, accuracy: 15_000 }, NOW)).toEqual({ ok: false, reason: 'too_coarse' });
  });

  it('refuses a time more than ten minutes from the server clock, either way', () => {
    expect(MAX_SKEW_MS).toBe(10 * 60_000);
    expect(checkPosition({ ...ok, at: NOW - 10 * 60_000 }, NOW).ok).toBe(true);
    expect(checkPosition({ ...ok, at: NOW + 10 * 60_000 }, NOW).ok).toBe(true);
    expect(checkPosition({ ...ok, at: NOW - 60 * 60_000 }, NOW)).toEqual({ ok: false, reason: 'stale' });
    expect(checkPosition({ ...ok, at: NOW - 10 * 60_000 - 1 }, NOW)).toEqual({ ok: false, reason: 'stale' });
    expect(checkPosition({ ...ok, at: NOW + 11 * 60_000 }, NOW)).toEqual({ ok: false, reason: 'stale' });
  });

  it('refuses extra fields, missing fields and anything not a plain number', () => {
    const bad: unknown[] = [
      { ...ok, extra: 1 },
      { ...ok, accountId: 'someone-else' },
      { ...ok, placeId: 'U-1' },
      { lat: 23.5, lng: 90.25, accuracy: 25, at: NOW },
      { lat: 23.5, lng: 90.25, accuracy: 25, use: 'area' },
      { ...ok, lat: '23.5' },
      { ...ok, lng: null },
      { ...ok, lat: Number.NaN },
      { ...ok, lng: Number.POSITIVE_INFINITY },
      { ...ok, accuracy: -1 },
      { ...ok, at: 1.5 },
      { ...ok, at: -5 },
      null,
      'not an object',
      [ok],
    ];
    for (const input of bad) expect(checkPosition(input, NOW), JSON.stringify(input)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('takes the two uses: the area, and "here now" ("Keep my area where I am"), and nothing else', () => {
    expect([...POSITION_USES]).toEqual(['area', 'here']);
    expect(checkPosition({ ...ok, use: 'here' }, NOW)).toMatchObject({ ok: true, use: 'here' });
    expect(checkPosition({ ...ok, use: 'track' }, NOW)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('areaTargetOf', () => {
  it('is the upazila, else the district where no upazila holds the point, else nothing', () => {
    expect(areaTargetOf({ unionId: 'U-1', upazilaId: 'Z-1', districtId: 'D-1' })).toBe('Z-1');
    expect(areaTargetOf({ unionId: null, upazilaId: null, districtId: 'D-1' })).toBe('D-1');
    expect(areaTargetOf({ unionId: null, upazilaId: null, districtId: null })).toBeNull();
  });
});
